/**
 * One reply, run against the conversation its host stores: the history goes
 * to the model from the store, never from the browser, and what the reply
 * leaves (its transcript, its history, a paused reply) is written back.
 *
 * Every host runs replies through here: `createTheoremHandler` with the
 * kernel's `runTurn`, the studio with its own scope. Each run streams its
 * events, then one `conversation` line with the ref the store issued, then
 * the run's error when it failed.
 *
 * The conversation owns the transcript, the history, and the paused reply's
 * events. Which paused calls may run, and with what input, stays the host's
 * session store's: a call is answered there first, and its events settle it here.
 *
 * @module
 */

import type { RefText } from '@theoremjs/agents';
import {
  attachmentsRefused,
  type CompactedTurn,
  type CompactionResult,
  defaultKernelScope,
  type GateReference,
  type LabelOverrides,
  labelText,
  type Profile,
  type ProviderCheckpoint,
  TheoremError,
  type ToolCallEvent,
  type TurnEvent,
  type TurnHistoryMessage,
  type TurnInput,
  toErrorEvent,
} from '@theoremjs/agents';
import { sanitizeTurnRequestWithEvents, withPublicLabels } from '@theoremjs/agents/guardrails';
import { type ClientTurnOptions, forClient } from '@theoremjs/agents/host';
import {
  type AwaitingToolContext,
  answersDraft,
  appendAssistantEventsToHistory,
  appendUserDraftToHistory,
  applyTurnEventsToSession,
  type ComposerProfileInterface,
  emptyInterfaceTurnSession,
  foldTurnEvents,
  gatedToolsFromEvents,
  historyFromTranscriptBlocks,
  type PendingAttachment,
  prepareUserTurn,
  type RenderableTools,
  type ReplyCarried,
  replyCarriedFromEvents,
  settlesToolCall,
  streamThoughtsEnabled,
  type ToolCall,
  type TranscriptBlock,
  type UserTurnDraft,
  type UserTurnHistoryMedia,
  userMessageRefused,
  withClientRenderables,
  withoutClientRenderables,
} from '@theoremjs/agents/interface';
import { base64ToBytes, type JsonObject } from '@theoremjs/agents/kernel';
import { stampWorked, stoppedReply } from '../client/run-commit.ts';
import { withoutHost } from '../client/transcript-schema.ts';
import type {
  ConversationLine,
  ConversationView,
  EncodedBlob,
  RunningReply,
  StatedTurn,
  TheoremTurnInput,
} from '../client/transport.ts';
import { readerOf } from './conversation-inbox.ts';
import {
  type ConversationSnapshot,
  type ConversationState,
  type ConversationStateSnapshot,
  emptyConversation,
  type PausedReply,
  type ReplyEnd,
  type StoredConversation,
  type TheoremConversationStore,
  type TranscriptWindow,
  type UncompactedBase,
  unknownConversation,
  type WriteContext,
} from './conversation-store.ts';
import { kernelTurnInput } from './turn-input.ts';
import type { ReplyRefusal } from './turn-wiring.ts';

/** One walked-away call: its id, and the run that settles it (`invokeTool` with the abandoned resume). */
export type WalkedAwayCall = { callId: string; events: AsyncIterable<TurnEvent> };

/** A walked-away call as the session issued it: the operation names the one call, since a model reuses call ids. */
export type IssuedWalkAway = WalkedAwayCall & GateReference;

/** The paused call a reference names, when its call id and its operation both match. */
function waitingOn(conversation: ConversationState, reference: GateReference): boolean {
  return gatedToolsFromEvents(conversation.paused?.events ?? []).some(
    (call) => call.callId === reference.callId && call.operationId === reference.operationId,
  );
}

/** A turn's failure, as a run ends on it. */
export type ErrorEvent = Extract<TurnEvent, { type: 'error' }>;

/** What a run needs from the host that runs it. */
export type ConversationHost = {
  sessionId: string;
  store: TheoremConversationStore;
  /** Whether the profile shows the model's thoughts (`streamThoughtsEnabled`). */
  showThoughts: boolean;
  /** An event as the host's reader may have it (`forClient`). */
  forReader(event: TurnEvent): TurnEvent;
  /** The app's own values on a saved block, as the host's reader may have them (`redactHost`). */
  hostForReader(values: JsonObject): JsonObject | undefined;
  /** A failure as the host's reader reads it: the profile's wording, by `forClient`'s rule. */
  failureText(failure: ErrorEvent): string;
  /** The registry of the profile's tools: what a saved call made for the person is read by it. */
  tools: RenderableTools;
};

/**
 * The conversation host for a profile as `forClient` shows it to `clientEvents`:
 * its thoughts as its outputs allow, its failures in its own wording.
 */
export function readerConversationHost(args: {
  sessionId: string;
  store: TheoremConversationStore;
  profile: { outputs?: Parameters<typeof streamThoughtsEnabled>[0]; labels?: LabelOverrides };
  clientEvents: ClientTurnOptions | undefined;
  /** The registry the profile's runs take their tools from. Default: the default scope's. */
  tools?: RenderableTools;
}): ConversationHost {
  const { profile, clientEvents, tools = defaultKernelScope.tools } = args;
  return {
    tools,
    sessionId: args.sessionId,
    store: args.store,
    showThoughts: streamThoughtsEnabled(profile.outputs),
    forReader: readerOf({ clientEvents, labels: profile.labels }),
    hostForReader: clientEvents?.redactHost ?? ((values) => values),
    failureText(failure) {
      const worded = forClient(withPublicLabels(failure, profile.labels), clientEvents);
      return worded.type === 'error' && worded.error
        ? worded.error
        : labelText(`error.${failure.errorKind}`, {}, profile.labels);
    },
  };
}

/** A conversation read for a request: its ref and revision, or neither for a new one. */
export type OpenedConversation = {
  ref: string | null;
  revision: string | null;
  conversation: StoredConversation;
  /**
   * How many of the transcript's blocks the store holds, when `conversation` has blocks the store
   * has not heard of yet: a message the app saved itself, a walked-away reply not yet written.
   */
  stored?: number;
  /** What the guardrails decided reading a restored transcript, for the reply to stream first. */
  events?: TurnEvent[];
  /** The reply the store says runs on the conversation now (`ConversationSnapshot.running`). */
  running?: RunningReply;
  /**
   * The app's own value from this read (`ConversationSnapshot.host`), for the turn of a reply that
   * runs on it. A save does not carry it: the next copy is read again.
   */
  host?: unknown;
};

/** A conversation read for a request that runs no reply: it has no history, so it is never written. */
export type OpenedState = {
  ref: string;
  revision: string;
  conversation: ConversationState;
  /** The reply the store says runs on the conversation now (`ConversationSnapshot.running`). */
  running?: RunningReply;
};

/**
 * The conversation under `ref` without its history, or undefined when the store has none: a store
 * without `readState` is read with `read`.
 */
export function readState(
  host: ConversationHost,
  ref: string,
  window: TranscriptWindow,
): Promise<ConversationStateSnapshot | undefined> {
  const { store, sessionId } = host;
  return store.readState
    ? store.readState(sessionId, ref, window)
    : store.read(sessionId, ref, window);
}

/**
 * The conversation under `ref` without its history, for a request that runs no reply: the page, a
 * check, a stop.
 */
export async function openState(
  host: ConversationHost,
  ref: string,
  window: TranscriptWindow,
): Promise<OpenedState> {
  const snapshot = await readState(host, ref, window);
  if (!snapshot) throw unknownConversation();
  const { revision, conversation, running } = snapshot;
  return { ref, revision, conversation, ...(running ? { running } : {}) };
}

/**
 * What a request opens a conversation for, checked as it opens, before the host starts any run:
 * - `read`: to read the part of its transcript `window` names with its history, for a reply that
 *   runs on it; `none` for its history and paused reply alone. A read that runs no reply opens
 *   with `openState`, without the history.
 * - `message`: to post a message (`messageReply`). A reply that waits on gates must be walked
 *   away from: `abandon` names exactly the calls it waits on. A reply only appends to the
 *   transcript, so it reads none of it.
 * - `answer`: to answer `call`, one the reply waits on (`answerReply`). It reads no transcript.
 * - `rewind`: to cut it after the transcript block with id `after`, which it must hold; null
 *   empties it (`rewindConversation`). It reads the whole transcript: the history is rebuilt from it.
 */
export type ConversationUse =
  | { kind: 'read'; window: TranscriptWindow }
  | { kind: 'message'; abandon?: readonly GateReference[] }
  | { kind: 'answer'; call: GateReference }
  | { kind: 'rewind'; after: string | null };

/** The part of the transcript a use reads. */
function windowOf(use: ConversationUse): TranscriptWindow {
  if (use.kind === 'read') return use.window;
  return use.kind === 'rewind' ? { kind: 'whole' } : { kind: 'none' };
}

/**
 * The conversation under `ref`, or a new one when the browser has none, refused when it does not
 * allow `use`.
 */
export async function openConversation(
  host: ConversationHost,
  ref: string | undefined,
  use: ConversationUse,
  restore?: ConversationRestore,
): Promise<OpenedConversation> {
  const opened = await openedAt(host, ref, windowOf(use), restore);
  if (use.kind === 'message') requireWalkAway(opened.conversation, use.abandon);
  if (use.kind === 'answer') requireWaitingOn(opened.conversation, use.call);
  if (use.kind === 'rewind') rewindPoint(host, opened.conversation, use.after);
  return opened;
}

async function openedAt(
  host: ConversationHost,
  ref: string | undefined,
  window: TranscriptWindow,
  restore: ConversationRestore | undefined,
): Promise<OpenedConversation> {
  if (ref === undefined) {
    if (restore)
      // labels-exempt: internal diagnostic; the user reads error.request
      throw new TheoremError(
        'request',
        'a transcript restores a conversation the host lost, and this message names none',
      );
    return { ref: null, revision: null, conversation: emptyConversation() };
  }
  const snapshot = await host.store.read(host.sessionId, ref, window);
  if (snapshot) return openedFrom(ref, snapshot);
  if (!restore) throw unknownConversation();
  // why: A null ref makes the reply's write a new conversation, whose ref the `conversation` line hands the page.
  // invariant: A page cannot state a block's host values; only the app's own save sets them.
  const { conversation, events } = conversationFromBlocks(
    restore.profile,
    restore.blocks.map(withoutHost),
  );
  return { ref: null, revision: null, conversation, events };
}

/**
 * The page's own transcript, for a conversation the host can no longer open (its key changed, or
 * its store forgot it): the message goes on from it rather than failing. The host's copy is the
 * truth while it opens; this is read only when it does not.
 */
export type ConversationRestore = { profile: Profile; blocks: readonly TranscriptBlock[] };

/**
 * A conversation from transcript blocks, read as history by the profile's guardrails at the
 * `history` boundary, as every turn's history is. A match set to `block` refuses them. Returns it
 * with the guardrail events for what matched.
 */
/**
 * `blocks` with each id its own: a block whose id an earlier one holds takes a new one. Blocks a
 * host folded turn by turn repeat ids, since each fold numbers from one.
 */
function withOwnIds(blocks: readonly TranscriptBlock[]): TranscriptBlock[] {
  const seen = new Set<string>();
  return blocks.map((block) => {
    const own = seen.has(block.id) ? { ...block, id: crypto.randomUUID() } : block;
    seen.add(own.id);
    return own;
  });
}

function conversationFromBlocks(
  profile: Profile,
  blocks: readonly TranscriptBlock[],
): { conversation: StoredConversation; events: TurnEvent[] } {
  const { request, events, refusal } = sanitizeTurnRequestWithEvents(
    { profile: profile.id, input: { history: historyFromTranscriptBlocks(blocks) } },
    profile,
  );
  if (refusal) throw refusal;
  return {
    conversation: {
      ...emptyConversation(),
      transcript: withOwnIds(withoutClientRenderables(blocks)),
      history: request.input?.history ?? [],
    },
    events,
  };
}

/**
 * Starts a conversation from blocks the host wrote, not ran: a chat that opens on an exchange
 * already under way. The model reads them as history on the next turn, read first by the
 * profile's guardrails at the `history` boundary, as every turn's history is. A match set to
 * `block` refuses them, and nothing is stored. Returns the new conversation's ref, its view for
 * the chat's `conversationView`, and the guardrail events for what matched.
 */
export async function startConversation(
  host: Pick<ConversationHost, 'sessionId' | 'store'> &
    Partial<Pick<ConversationHost, 'tools' | 'forReader' | 'hostForReader'>>,
  profile: Profile,
  blocks: readonly TranscriptBlock[],
): Promise<{ ref: string; view: ConversationView; events: TurnEvent[] }> {
  const { conversation, events } = conversationFromBlocks(profile, blocks);
  const result = await host.store.write(host.sessionId, null, null, conversation);
  if (!result.written) {
    // labels-exempt: internal diagnostic; the user reads error.unavailable
    throw new TheoremError(
      'unavailable',
      'the conversation store did not keep the new conversation',
    );
  }
  const reader: BlockReader = {
    forReader: host.forReader ?? readerOf({ labels: profile.labels }),
    hostForReader: host.hostForReader ?? ((values) => values),
  };
  // why: A new conversation has no paused reply, so its view is the transcript alone.
  const transcript = withClientRenderables(
    conversation.transcript.map((block) => readerBlock(reader, block)),
    host.tools ?? defaultKernelScope.tools,
  );
  return { ref: result.ref, view: { transcript }, events };
}

/**
 * A reply's `events` folded into blocks as the host's reader reads them. A fold numbers its blocks
 * from one, so each reply folds under its own `idPrefix`: every block id stays its own.
 */
function foldedFor(
  host: ConversationHost,
  events: readonly TurnEvent[],
  idPrefix: string,
): TranscriptBlock[] {
  return foldTurnEvents(
    events.map((event) => host.forReader(event)),
    { showThoughts: host.showThoughts, idPrefix },
  );
}

/**
 * A reply's `events` folded into the blocks the store keeps: as the host's reader reads them, with
 * the signed thinking each call was made with.
 *
 * why: A rewind rebuilds the model's history from these blocks, and the model reads its thinking
 * back with the call. A page reads them through `readerBlock`, which takes it out for a visitor.
 */
function foldedToKeep(
  host: ConversationHost,
  events: readonly TurnEvent[],
  idPrefix: string,
): TranscriptBlock[] {
  return foldTurnEvents(
    events.map((event) => withReasoningOf(event, host.forReader(event))),
    { showThoughts: host.showThoughts, idPrefix },
  );
}

/** `read`, a reader's copy of `event`, with the signed thinking of the call `event` makes. */
function withReasoningOf(event: TurnEvent, read: TurnEvent): TurnEvent {
  if (event.type !== 'tool' || event.tool.phase !== undefined || !event.tool.reasoning) return read;
  if (read.type !== 'tool' || read.tool.phase !== undefined) return read;
  return { ...read, tool: { ...read.tool, reasoning: event.tool.reasoning } };
}

type CallState = NonNullable<ToolCall['state']>;

/** How a host's reader reads a saved block. */
export type BlockReader = Pick<ConversationHost, 'forReader' | 'hostForReader'>;

/**
 * A saved call as the host's reader reads it: the call as made, where it stands, and its agent's
 * own calls, each by the rule its live event went by.
 */
function readerCall(host: BlockReader, call: ToolCall): ToolCall {
  const { reasoning, activity, state, steps, ...rest } = call;
  const { name, callId } = call;
  const made = host.forReader({
    type: 'tool',
    tool: {
      name,
      callId,
      arguments: call.arguments,
      ...(activity === undefined ? {} : { activity }),
      ...(reasoning ? { reasoning } : {}),
    },
  });
  const request = made.type === 'tool' && made.tool.phase === undefined ? made.tool : undefined;
  return {
    ...rest,
    arguments: request?.arguments ?? {},
    ...(request?.activity === undefined ? {} : { activity: request.activity }),
    ...(request?.reasoning ? { reasoning: request.reasoning } : {}),
    ...(state ? { state: readerState(host, state) } : {}),
    ...(steps ? { steps: steps.map((step) => readerCall(host, step)) } : {}),
  };
}

/**
 * Where a saved call stands, as the host's reader reads it. A failure saved without the profile's
 * wording (saved before the chat worded every end it saves) gets that wording here.
 */
function readerState(host: BlockReader, state: CallState): CallState {
  // why: A state the host set has the fields of the phase it names that `forClient` reads.
  const event = host.forReader({ type: 'tool', tool: state as ToolCallEvent });
  return event.type === 'tool' ? (event.tool as CallState) : state;
}

/** What a saved block says, as the host's reader reads it: by the rule its live event went by. */
function readerContent(host: BlockReader, block: TranscriptBlock): TranscriptBlock {
  switch (block.kind) {
    case 'tool':
    case 'tool-end':
      return { ...block, tool: readerCall(host, block.tool) };
    case 'evidence': {
      const event = host.forReader({ type: 'evidence', evidence: block.evidence });
      return event.type === 'evidence' ? { ...block, evidence: event.evidence } : block;
    }
    case 'guardrail': {
      const event = host.forReader({ type: 'guardrail', guardrail: block.guardrail });
      return event.type === 'guardrail' ? { ...block, guardrail: event.guardrail } : block;
    }
    case 'turn-done': {
      const { tokens, ...rest } = block;
      if (!tokens) return block;
      const event = host.forReader({ type: 'done', stop: { kind: 'completed' }, tokens });
      return event.type === 'done' && event.tokens ? { ...rest, tokens: event.tokens } : rest;
    }
    default:
      return block;
  }
}

/**
 * A saved block as the host's reader reads it. The store keeps the whole block: history replays a
 * call with the thinking it was made with, and a save writes the app's own values back.
 */
export function readerBlock(host: BlockReader, block: TranscriptBlock): TranscriptBlock {
  const read = readerContent(host, block);
  if (read.host === undefined) return read;
  const { host: values, ...rest } = read;
  const shown = host.hostForReader(values);
  return shown === undefined ? rest : { ...rest, host: shown };
}

/** The conversation as the browser draws it. */
export function conversationView(
  host: ConversationHost,
  conversation: ConversationState,
): ConversationView {
  const { paused } = conversation;
  return {
    transcript: withClientRenderables(
      conversation.transcript.map((block) => readerBlock(host, block)),
      host.tools,
    ),
    ...(conversation.earlier === undefined ? {} : { earlier: conversation.earlier }),
    ...(paused
      ? {
          paused: {
            events: paused.events.map((event) => host.forReader(event)),
            blocks: stampWorked(foldedFor(host, paused.events, paused.idPrefix), {
              workedMs: paused.workedMs,
              endedAt: paused.endedAt,
            }),
          },
        }
      : {}),
  };
}

const CONFLICT = { code: 'conversation_conflict' } as const;

/** Writes `next` over what the request read; a write another request beat is refused. */
async function save(
  host: ConversationHost,
  opened: OpenedConversation,
  next: StoredConversation,
): Promise<OpenedConversation> {
  const result = await host.store.write(host.sessionId, opened.ref, opened.revision, next);
  if (!result.written) {
    // labels-exempt: internal diagnostic; the user reads error.unavailable
    throw new TheoremError('unavailable', 'the conversation changed while this reply ran', {
      cause: CONFLICT,
    });
  }
  return { ref: result.ref, revision: result.revision, conversation: next };
}

/** A refused reply's blocks: the app's values go on the block of its line, the last text. */
function refusalBlocks(
  blocks: TranscriptBlock[],
  refusal: ReplyRefusal['refuse'],
): TranscriptBlock[] {
  const { host } = refusal;
  const line = blocks.findLastIndex((block) => block.kind === 'text');
  if (host === undefined || line < 0) return blocks;
  return blocks.map((block, index) => (index === line ? { ...block, host } : block));
}

/** The ids of the named injects that landed in `events`, in order. */
function landedIn(events: readonly TurnEvent[]): string[] {
  return events.flatMap((event) =>
    event.type === 'stage' ? (event.injected ?? []).map((inject) => inject.id) : [],
  );
}

/** A reply's save: how it ended, the conversation as it leaves it, and what it read. */
type ReplySave = {
  ended: ReplyEnd;
  next: StoredConversation;
  events: readonly TurnEvent[];
  failure?: ErrorEvent;
};

/** `saving.next` as the app's `before` step shapes it, with what the store is told beside it. */
async function shaped(
  opened: OpenedConversation,
  runner: Pick<ReplyRunner, 'hold' | 'reply' | 'saving'>,
  saving: ReplySave,
): Promise<{ next: StoredConversation; context: WriteContext }> {
  const stored = opened.stored ?? opened.conversation.transcript.length;
  const appended = saving.next.transcript.slice(stored);
  const before = runner.saving?.before;
  const reply = before
    ? await before({
        ...(runner.reply ? { reply: runner.reply } : {}),
        ended: saving.ended,
        blocks: appended,
        ...(saving.failure ? { failure: saving.failure } : {}),
        landed: landedIn(saving.events),
      })
    : { blocks: appended, told: [] };
  return {
    next: before
      ? {
          ...saving.next,
          transcript: [...saving.next.transcript.slice(0, stored), ...reply.blocks],
        }
      : saving.next,
    context: {
      ...(runner.hold ? { hold: runner.hold } : {}),
      ...(runner.reply ? { reply: runner.reply } : {}),
      ...(reply.host === undefined ? {} : { host: reply.host }),
      ended: saving.ended,
      // invariant: A reply whose hold lost the conversation tells nothing.
      told: saving.ended === 'lost' ? [] : reply.told,
      appended: reply.blocks,
    },
  };
}

/**
 * Saves a reply: the app shapes it, the store writes it with its context, then the app's `after`
 * step runs. Undefined when the app's `before` step threw on a reply that failed or was stopped:
 * nothing is saved, the throw is reported, and the reply ends with its own failure.
 */
async function saveReply(
  host: ConversationHost,
  opened: OpenedConversation,
  runner: Pick<ReplyRunner, 'hold' | 'reply' | 'saving'>,
  saving: ReplySave,
): Promise<OpenedConversation | undefined> {
  let reply: Awaited<ReturnType<typeof shaped>>;
  try {
    reply = await shaped(opened, runner, saving);
  } catch (err) {
    if (saving.ended !== 'failed' && saving.ended !== 'stopped') throw err;
    runner.saving?.report(err);
    return undefined;
  }
  const result = await host.store.write(
    host.sessionId,
    opened.ref,
    opened.revision,
    reply.next,
    reply.context,
  );
  if (!result.written) {
    // labels-exempt: internal diagnostic; the user reads error.unavailable
    throw new TheoremError('unavailable', 'the conversation changed while this reply ran', {
      cause: CONFLICT,
    });
  }
  // invariant: The save is written; a step after it cannot fail the reply.
  try {
    await runner.saving?.written?.(reply.context.appended);
  } catch (err) {
    runner.saving?.report(err);
  }
  try {
    await runner.saving?.after?.({
      ended: saving.ended,
      told: reply.context.told,
      landed: landedIn(saving.events),
    });
  } catch (err) {
    runner.saving?.report(err);
  }
  return { ref: result.ref, revision: result.revision, conversation: reply.next };
}

/**
 * A reply to a message whose hold lost the conversation: the app's store hears what the person
 * saw of it, and marks nothing told. Only with the app's `before` step, since a store that keeps
 * no holds takes no write from a lost hold. It throws nothing: the reply is over.
 */
async function saveLost(
  host: ConversationHost,
  opened: OpenedConversation,
  runner: Pick<ReplyRunner, 'hold' | 'reply' | 'saving'>,
  saving: Omit<ReplySave, 'ended'>,
): Promise<void> {
  if (!runner.saving?.before) return;
  try {
    const reply = await shaped(opened, runner, { ...saving, ended: 'lost' });
    const result = await host.store.write(
      host.sessionId,
      opened.ref,
      opened.revision,
      reply.next,
      reply.context,
    );
    if (result.written) await runner.saving.written?.(reply.context.appended);
  } catch (err) {
    runner.saving.report(err);
  }
}

/** The failure a reply to a message ends on when its hold lost the conversation before its save. */
function lostFailure(): ErrorEvent {
  return toErrorEvent(
    new TheoremError('conflict', labelText('session.reply_lost'), {
      copy: { key: 'session.reply_lost' },
    }),
  );
}

/** The runner's hold and steps for the save of the paused reply it walks away from. */
function walkedAway(
  runner: ReplyRunner,
  paused: PausedReply,
): Pick<ReplyRunner, 'hold' | 'reply' | 'saving'> {
  return {
    ...(runner.hold ? { hold: runner.hold } : {}),
    ...(paused.reply ? { reply: paused.reply } : {}),
    ...(runner.saving ? { saving: runner.saving } : {}),
  };
}

/** The line that tells the browser the ref of what was just written. */
function refLine(opened: OpenedConversation | undefined, posted?: 'posted'): ConversationLine[] {
  if (!opened || opened.ref === null) return [];
  return [{ type: 'conversation', ref: opened.ref, ...(posted ? { posted: true } : {}) }];
}

/** One model run of a reply: the kernel's turn input, the checkpoint it continues, and the generation. */
export type ReplyTurn = {
  input: TurnInput;
  /** The stored conversation's id; a run with no conversation has none. */
  conversationId?: string;
  providerState?: ProviderCheckpoint;
  model?: string;
  effort?: string;
  stated?: StatedTurn;
  /** The tools and steps the reply had when it paused, for a reply that goes on. */
  carried?: ReplyCarried;
  /** What the store's read said beside the history this run takes up (`ReplyRead`). */
  read?: ReplyRead;
};

/**
 * What the store's read that opened a reply said, for the app's `prepare`: `host` is
 * `ConversationSnapshot.host` from that read. A run on a conversation the store has not read (a
 * new one, a restored one, a stateless chat) has none.
 */
export type ReplyRead = { host?: unknown };

/**
 * The history a saved reply says is due for compaction, as `compactHistory` takes it: beside the
 * fields below, everything a compaction takes from the turn the reply ran.
 */
export type ReplyCompaction = CompactedTurn & {
  /** The history the reply was given. */
  history: TurnHistoryMessage[];
  /** The person's message and the reply, which stay as they are after it. */
  following: TurnHistoryMessage[];
  tokens: number;
  /** The checkpoint the reply left, for `history` and `following`. */
  providerState?: ProviderCheckpoint;
};

/** What a reply's model run takes from the host. */
export type ReplyRunner = {
  /** The reply's events for one run (`runTurn` with the host's own options). */
  run(turn: ReplyTurn): AsyncIterable<TurnEvent>;
  /** What a compaction takes from the last turn `run` ran: `compactedTurn` of its request. */
  ran(): CompactedTurn;
  /**
   * Compacts history the profile says is due for it after a reply
   * (`done.compaction.needed`): what `compactHistory` returns, or undefined to keep it.
   */
  compact(
    due: ReplyCompaction,
  ): Promise<Pick<CompactionResult, 'history' | 'providerState'> | undefined>;
  model?: string;
  effort?: string;
  stated?: StatedTurn;
  carried?: ReplyCarried;
  signal: AbortSignal;
  /** The reply's id under its chat's hold: a paused reply keeps it, so the reply that goes on resumes what it read. */
  reply?: string;
  /**
   * Whether the reply's hold still has its chat, asked before each save. A reply that lost it saves
   * nothing: the hold that took the chat tells what it read.
   */
  held?: () => Promise<boolean>;
  /** The hold the reply runs under, for the store's write. */
  hold?: string;
  /** The app's own steps around the save. */
  saving?: ReplySaving;
  /**
   * The app's refusal of the reply, once `run` ended on it: `run` then gave the line as its text
   * and ran no model. The reply saves as `refused`.
   */
  refused?: () => ReplyRefusal['refuse'] | undefined;
};

/** A reply as the app's `before` step reads it. */
export type ReplyToSave = {
  /** The reply this save writes: the run's own, or the paused reply a walk-away saves again. */
  reply?: string;
  ended: ReplyEnd;
  /** The blocks the save adds to the transcript the store holds. */
  blocks: readonly TranscriptBlock[];
  /** Why the reply ended `failed`, or why a `paused` reply's answer did not settle its call. */
  failure?: ErrorEvent;
  /** The ids of the named injects that landed in this reply, in order. */
  landed: readonly string[];
};

/** A reply as the app shaped it for the save. */
export type ShapedReply = {
  /** The blocks to save in place of the reply's `blocks`. */
  blocks: readonly TranscriptBlock[];
  /** The ids of the inbox items the reply told. */
  told: readonly string[];
  /** The app's own values for its store's write. */
  host?: unknown;
};

/** The app's own steps around a reply's save, bound to the run they belong to. */
export type ReplySaving = {
  /** Shapes the reply before each save. */
  before?: (reply: ReplyToSave) => Promise<ShapedReply>;
  /** Runs once a save is written. What it throws is reported, and the save stands. */
  after?: (saved: {
    ended: ReplyEnd;
    told: readonly string[];
    landed: readonly string[];
  }) => Promise<void>;
  /**
   * Runs once any write of the reply lands, with the blocks it added: saves the end of each call
   * among them that went on in the background and has ended already. What it throws is reported.
   */
  written?: (appended: readonly TranscriptBlock[]) => Promise<void>;
  /** The app's compaction, in place of the runner's. What it throws is reported. */
  compact?: (due: ReplyCompaction) => Promise<void>;
  /** Reports an error the save does not throw. */
  report: (err: unknown) => void;
};

/** A reply in progress: the history it was given, and its events. */
type Reply = {
  base: TurnHistoryMessage[];
  /** The history without the message this reply answers: what a guardrail's refusal of it leaves. */
  beforeMessage?: TurnHistoryMessage[];
  events: TurnEvent[];
  /** How many of `events` `base` already holds. */
  baseEvents: number;
  /** The base before the first compaction that folded in late results this reply read. */
  uncompacted?: UncompactedBase;
  workedMs: number;
  /** What its blocks' ids start with: its own in the conversation, as it pauses and commits. */
  idPrefix: string;
};

/** A reply that starts from `base`, with nothing done yet. */
function newReply(base: TurnHistoryMessage[]): Reply {
  return { base, events: [], baseEvents: 0, workedMs: 0, idPrefix: `turn-${crypto.randomUUID()}` };
}

/**
 * The model's history once the reply's events enter it. A message a guardrail refused leaves it:
 * the model never read it, and its words would be read again on every later turn.
 */
function replyHistory(reply: Reply): TurnHistoryMessage[] {
  const { beforeMessage, events } = reply;
  if (
    beforeMessage &&
    events.some((e) => e.type === 'guardrail' && userMessageRefused(e.guardrail))
  )
    return beforeMessage;
  return appendAssistantEventsToHistory(reply.base, reply.events.slice(reply.baseEvents));
}

/** The conversation's meters and checkpoint after the reply's events. */
function metered(conversation: StoredConversation, events: readonly TurnEvent[]) {
  const applied = applyTurnEventsToSession(
    {
      ...emptyInterfaceTurnSession(),
      providerState: conversation.providerState,
      inputTokens: conversation.inputTokens,
      historyTokens: conversation.historyTokens,
    },
    events,
  );
  return {
    ...(applied.providerState ? { providerState: applied.providerState } : {}),
    ...(applied.inputTokens === undefined ? {} : { inputTokens: applied.inputTokens }),
    ...(applied.historyTokens === undefined ? {} : { historyTokens: applied.historyTokens }),
  };
}

/** The reply is over: its blocks, as `closing` ends them, join the transcript and its events the history. */
function committed(
  host: ConversationHost,
  conversation: StoredConversation,
  reply: Reply,
  closing: (blocks: TranscriptBlock[]) => TranscriptBlock[] = (blocks) => blocks,
): StoredConversation {
  const { paused: _paused, providerState: _state, ...rest } = conversation;
  return {
    ...rest,
    ...metered(conversation, reply.events),
    transcript: [
      ...conversation.transcript,
      ...stampWorked(
        closing(withoutClientRenderables(foldedToKeep(host, reply.events, reply.idPrefix))),
        {
          workedMs: reply.workedMs,
          endedAt: Date.now(),
        },
      ),
    ],
    history: replyHistory(reply),
  };
}

/** The reply waits on gates: its events wait beside the transcript until they settle. */
function pausedOn(
  conversation: StoredConversation,
  reply: Reply,
  runner: Pick<ReplyRunner, 'model' | 'effort' | 'stated' | 'reply'>,
): StoredConversation {
  const paused: PausedReply = {
    events: reply.events,
    base: reply.base,
    baseEvents: reply.baseEvents,
    ...(reply.uncompacted ? { uncompacted: reply.uncompacted } : {}),
    workedMs: reply.workedMs,
    endedAt: Date.now(),
    idPrefix: reply.idPrefix,
    ...(runner.model ? { model: runner.model } : {}),
    ...(runner.effort ? { effort: runner.effort } : {}),
    ...(runner.stated ? { stated: runner.stated } : {}),
    ...(runner.reply ? { reply: runner.reply } : {}),
  };
  return { ...conversation, ...metered(conversation, reply.events), paused };
}

/**
 * The reply failed: it commits as far as it got, closed by its error. The late results it read
 * leave with it, so a later reply tells them. A compaction that folded them in is undone too: the
 * history goes back to its base before that compaction, and the next reply compacts again.
 */
function failed(
  host: ConversationHost,
  conversation: StoredConversation,
  reply: Reply,
  failure: ErrorEvent,
  worded: 'core' | 'app',
): StoredConversation {
  const from = reply.uncompacted ?? reply;
  const unread = (events: readonly TurnEvent[]) =>
    events.filter(
      (event, index) =>
        event.type !== 'late_results' &&
        !(reply.uncompacted && event.type === 'compaction' && index >= from.baseEvents),
    );
  const events = unread(reply.events);
  const next = committed(host, conversation, {
    base: from.base,
    ...(reply.beforeMessage ? { beforeMessage: reply.beforeMessage } : {}),
    events,
    baseEvents: unread(reply.events.slice(0, from.baseEvents)).length,
    workedMs: reply.workedMs,
    idPrefix: reply.idPrefix,
  });
  // why: An app that shapes the save words the failure itself, from `failure`.
  if (worded === 'app') return next;
  if (next.transcript.slice(conversation.transcript.length).some((b) => b.kind === 'error')) {
    return next;
  }
  return {
    ...next,
    transcript: [
      ...next.transcript,
      { id: crypto.randomUUID(), kind: 'error', message: host.failureText(failure) },
    ],
  };
}

/**
 * The person stopped the reply: what they saw of it stays, in the transcript and the history
 * alike, closed as cancelled. A call still running when it stopped enters neither.
 */
function stopped(
  host: ConversationHost,
  conversation: StoredConversation,
  reply: Reply,
): StoredConversation {
  return committed(host, conversation, reply, stoppedReply);
}

/** A line of a reply's stream: an event, or the ref of what the store wrote. */
export type ReplyLine = TurnEvent | ConversationLine;

/**
 * Sends the page the model run's events as they come, and keeps them in `reply`. A compaction
 * moves the reply's base to the compacted history. Returns the run's error event, if it had one.
 */
async function* readRun(
  opened: OpenedConversation,
  reply: Reply,
  runner: ReplyRunner,
  input: TurnInput,
  withMessage: (history: TurnHistoryMessage[]) => TurnHistoryMessage[],
): AsyncGenerator<TurnEvent, ErrorEvent | undefined> {
  const { conversation } = opened;
  let errorEvent: ErrorEvent | undefined;
  const events = runner.run({
    input,
    conversationId: conversation.id,
    providerState: conversation.providerState,
    model: runner.model,
    effort: runner.effort,
    ...(runner.stated ? { stated: runner.stated } : {}),
    ...(runner.carried ? { carried: runner.carried } : {}),
    ...(opened.host === undefined ? {} : { read: { host: opened.host } }),
  });
  for await (const event of events) {
    reply.events.push(event);
    if (event.type === 'error') {
      // why: The browser throws on an error line, so it goes out after the conversation line.
      errorEvent = event;
      continue;
    }
    if (event.type === 'compaction') {
      // invariant: A failure must not leave in the history a late result it gives back.
      if (!reply.uncompacted && reply.events.some((seen) => seen.type === 'late_results')) {
        reply.uncompacted = { base: reply.base, baseEvents: reply.baseEvents };
      }
      reply.base = withMessage(event.history);
      reply.baseEvents = reply.events.length;
    }
    yield event;
  }
  return errorEvent;
}

/**
 * How a reply that still has its chat ended, and what its save writes. The first that holds: the
 * person stopped it, it failed, the app refused it, it waits on gates, or it is whole.
 */
function endedReply(
  host: ConversationHost,
  conversation: StoredConversation,
  reply: Reply,
  runner: ReplyRunner,
  { failure, refusal }: { failure?: ErrorEvent; refusal?: ReplyRefusal['refuse'] },
): ReplySave {
  const { events } = reply;
  if (runner.signal.aborted) {
    return { ended: 'stopped', next: stopped(host, conversation, reply), events };
  }
  if (failure) {
    const worded = runner.saving?.before ? 'app' : 'core';
    const next = failed(host, conversation, reply, failure, worded);
    return { ended: 'failed', next, events, failure };
  }
  if (refusal) {
    const next = committed(host, conversation, reply, (blocks) => refusalBlocks(blocks, refusal));
    return { ended: 'refused', next, events };
  }
  if (gatedToolsFromEvents(events).length) {
    return { ended: 'paused', next: pausedOn(conversation, reply, runner), events };
  }
  return { ended: 'committed', next: committed(host, conversation, reply), events };
}

/**
 * Runs the model for `reply` and writes what it leaves. `withMessage` puts the
 * person's message back on a compacted history when the reply answers one.
 */
async function* runReply(
  host: ConversationHost,
  opened: OpenedConversation,
  reply: Reply,
  runner: ReplyRunner,
  input: TurnInput,
  withMessage: (history: TurnHistoryMessage[]) => TurnHistoryMessage[],
  answers?: 'message',
): AsyncGenerator<ReplyLine> {
  const { conversation } = opened;
  /** What the person saw of a reply whose hold lost the conversation, for a reply to a message. */
  const lost = async function* (from: Reply): AsyncGenerator<ReplyLine> {
    if (answers !== 'message') return;
    const next = runner.signal.aborted
      ? stopped(host, conversation, from)
      : committed(host, conversation, from);
    await saveLost(host, opened, runner, { next, events: from.events });
    // invariant: A reply to a message never ends lost in silence; its page shows the loss.
    yield host.forReader(lostFailure());
  };
  const startedAt = Date.now();
  const worked = () => ({ ...reply, workedMs: reply.workedMs + (Date.now() - startedAt) });
  // invariant: A reply whose hold lost its chat saves nothing; the hold that has it tells what this one read.
  const held = async () => !runner.held || (await runner.held());
  let failure: ErrorEvent | undefined;
  try {
    failure = yield* readRun(opened, reply, runner, input, withMessage);
  } catch (err) {
    const thrown = worked();
    if (await held()) {
      const end = endedReply(host, conversation, thrown, runner, { failure: toErrorEvent(err) });
      yield* refLine(await saveReply(host, opened, runner, end));
    } else {
      yield* lost(thrown);
    }
    // why: A stopped reply is no failure; the browser draws what it left from the ref.
    if (!runner.signal.aborted) throw err;
    return;
  }
  const settled = worked();
  const refusal = runner.refused?.();
  if (!(await held())) {
    yield* lost(settled);
    return;
  }
  const end = endedReply(host, conversation, settled, runner, { failure, refusal });
  const current = await saveReply(host, opened, runner, end);
  // why: The reply is the browser's before compaction runs, so a failed compaction loses none of it.
  yield* refLine(current);
  if (end.failure) yield end.failure;
  if (end.ended !== 'committed' || !current) return;
  const compaction = compactionDue(settled.events);
  if (!compaction || !(await held())) return;
  const compacted = await compactedAfter(host, current, compaction, runner, input);
  if (compacted) yield* refLine(compacted);
}

/** The compaction the profile asks for after a reply (`done.compaction.needed`). */
function compactionDue(events: readonly TurnEvent[]) {
  const done = events.findLast((event) => event.type === 'done');
  const signal = done?.type === 'done' ? done.compaction : undefined;
  return signal?.needed ? signal : undefined;
}

/**
 * The profile compacts after a reply (`compactionDue`): the history
 * before the reply is compacted, and the reply's own messages follow it.
 */
async function compactedAfter(
  host: ConversationHost,
  opened: OpenedConversation,
  signal: NonNullable<ReturnType<typeof compactionDue>>,
  runner: ReplyRunner,
  input: TurnInput,
): Promise<OpenedConversation | undefined> {
  const { conversation } = opened;
  const due: ReplyCompaction = {
    history: signal.history,
    // invariant: The saved history starts with the messages the run was given, a paused reply's included.
    following: conversation.history.slice(input.history?.length ?? 0),
    tokens: signal.tokens,
    ...runner.ran(),
    ...(conversation.providerState ? { providerState: conversation.providerState } : {}),
  };
  if (runner.saving?.compact) {
    // invariant: The app's compaction is its own write; this reply writes nothing more.
    try {
      await runner.saving.compact(due);
    } catch (err) {
      runner.saving.report(err);
    }
    return undefined;
  }
  const compacted = await runner.compact(due);
  if (!compacted) return undefined;
  const { history, providerState } = compacted;
  return save(host, opened, {
    ...conversation,
    history,
    ...(providerState ? { providerState } : {}),
  });
}

/** The person's new message, as the host checked it: its blocks, its media, and the kernel's input. */
export type PostedMessage = {
  draft: UserTurnDraft;
  /** The message's blocks (`prepareUserTurn`), with their media inline. */
  blocks: TranscriptBlock[];
  media: UserTurnHistoryMedia;
  /** The kernel input without history: the message's text as the transcript shows it, its media, options, and context. */
  input: TurnInput;
};

/** A file off the wire as the profile's input limits read it. */
function pendingOf(blob: EncodedBlob): PendingAttachment {
  let sizeBytes: number;
  try {
    sizeBytes = base64ToBytes(blob.data).length;
  } catch {
    // invariant: A file that is not base64 is a malformed request; its bytes must not enter diagnostics.
    throw new TheoremError('request', labelText('error.request'), {
      cause: { code: 'request_file_encoding' },
    });
  }
  return { name: blob.name, mimeType: blob.mimeType, sizeBytes, data: blob.data };
}

/**
 * The person's answers as their message's words: refused when the conversation waits on no card
 * (`asked`), when the message also sends words of its own, or when they do not answer the card
 * with the message's files, the photos and videos its uploads name.
 */
function answeredText(
  iface: ComposerProfileInterface,
  input: TheoremTurnInput,
  asked: AwaitingToolContext | null | undefined,
): Pick<TheoremTurnInput, 'text'> {
  if (!input.answers) return input.text === undefined ? {} : { text: input.text };
  if (input.text !== undefined || input.parts) {
    // labels-exempt: internal diagnostic; the user reads error.request
    throw new TheoremError('request', 'a message of answers sends no text or parts of its own', {
      copy: { key: 'error.request' },
    });
  }
  if (!asked) {
    throw new TheoremError('request', labelText('session.answers_closed', {}, iface.labels), {
      copy: { key: 'session.answers_closed' },
    });
  }
  const answered = answersDraft(
    asked,
    input.answers,
    (input.attachments ?? []).map(pendingOf),
    iface.labels,
  );
  if (!answered.ok) {
    // labels-exempt: internal diagnostic; the user reads error.request
    throw new TheoremError(
      'request',
      'the answers do not answer the card the conversation waits on',
      {
        copy: { key: 'error.request' },
        cause: { code: 'answers_invalid', issues: answered.issues },
      },
    );
  }
  return answered.draft.text === undefined ? {} : { text: answered.draft.text };
}

/**
 * The person's message as the profile accepts it: refused when its files break the profile's
 * limits. `server` is the host's own context for the run (the handler's `context` option).
 * `refText` writes the refs of `input.parts` into the message's text. `asked` is the card the
 * conversation waits on, which `input.answers` must answer; none, and answers are refused.
 */
export function postedMessage(
  iface: ComposerProfileInterface,
  input: TheoremTurnInput,
  server?: unknown,
  refText?: RefText,
  asked?: AwaitingToolContext | null,
): PostedMessage {
  const said = answeredText(iface, input, asked);
  const prepared = prepareUserTurn(
    iface.inputs,
    {
      ...said,
      ...(input.parts ? { parts: input.parts } : {}),
      ...(input.answers ? { answers: input.answers } : {}),
      ...(input.attachments ? { attachments: input.attachments.map(pendingOf) } : {}),
      ...(input.voice ? { voice: input.voice.map(pendingOf) } : {}),
    },
    iface.guardrails,
    refText,
  );
  if (!prepared.ok) throw attachmentsRefused(prepared.issues);
  const { text: _sent, parts: _parts, answers: _answers, ...rest } = input;
  const { text, parts } = prepared.draft;
  return {
    draft: prepared.draft,
    blocks: prepared.blocks,
    media: {
      ...(input.attachments ? { attachments: input.attachments } : {}),
      ...(input.voice ? { voice: input.voice } : {}),
    },
    input: kernelTurnInput(
      { ...rest, ...(text === undefined ? {} : { text }), ...(parts ? { parts } : {}) },
      server,
    ),
  };
}

/**
 * Refuses a walk-away that does not name exactly the calls the paused reply
 * waits on, by call id and operation; a message to a paused reply must walk away.
 */
export function requireWalkAway(
  conversation: ConversationState,
  abandon: readonly GateReference[] | undefined,
): void {
  const waiting = gatedToolsFromEvents(conversation.paused?.events ?? []);
  if (waiting.length && !abandon) {
    // labels-exempt: internal diagnostic; the user reads the copy key's wording
    throw new TheoremError('request', 'a message to a paused reply must walk away from it', {
      copy: { key: 'session.gate_pending' },
    });
  }
  const named = abandon ?? [];
  if (
    waiting.length !== named.length ||
    !named.every((reference) => waitingOn(conversation, reference))
  ) {
    // labels-exempt: internal diagnostic; the user reads the copy key's wording
    throw new TheoremError(
      'request',
      'the message walks away from calls the reply is not waiting on',
      {
        copy: { key: 'session.gate_expired' },
      },
    );
  }
}

/** Refuses an answer to a call the paused reply is not waiting on, by call id and operation. */
function requireWaitingOn(conversation: StoredConversation, reference: GateReference): void {
  if (waitingOn(conversation, reference)) return;
  throw new TheoremError('request', labelText('session.gate_expired'), {
    copy: { key: 'session.gate_expired' },
  });
}

/**
 * Streams each walked-away call's tool events into the paused reply as it
 * settles; each run's other events stay with that run. Returns the error that
 * ended a run, or undefined once every call settled.
 */
async function* settleWalkedAway(
  paused: Reply,
  calls: readonly WalkedAwayCall[],
): AsyncGenerator<TurnEvent, ErrorEvent | undefined> {
  for (const call of calls) {
    for await (const event of call.events) {
      if (event.type === 'error') return event;
      if (event.type !== 'tool') continue;
      paused.events.push(event);
      yield event;
    }
    if (!paused.events.some((event) => settlesToolCall(event, call.callId))) {
      // labels-exempt: internal diagnostic; the user reads error.internal
      throw new TheoremError('internal', `walked-away call ${call.callId} ended without settling`);
    }
  }
  return undefined;
}

function pausedReply(paused: PausedReply): Reply {
  return {
    base: paused.base,
    events: [...paused.events],
    baseEvents: paused.baseEvents,
    ...(paused.uncompacted ? { uncompacted: paused.uncompacted } : {}),
    workedMs: paused.workedMs,
    idPrefix: paused.idPrefix,
  };
}

/** A run's error as a failure to throw. */
function failureOf(error: ErrorEvent): TheoremError {
  return new TheoremError(error.errorKind, error.error ?? labelText(`error.${error.errorKind}`));
}

/**
 * Walks away from the reply `opened` waits on: each call settles cancelled, and the paused reply
 * commits. Returns the conversation to go on from. Undefined when a call did not settle: the reply
 * is saved as it waits, and the error is sent.
 */
async function* walkAwayFrom(
  host: ConversationHost,
  opened: OpenedConversation,
  runner: ReplyRunner,
  calls: readonly IssuedWalkAway[] | undefined,
): AsyncGenerator<ReplyLine, OpenedConversation | undefined> {
  const { paused } = opened.conversation;
  requireWalkAway(opened.conversation, calls);
  if (!paused) return opened;
  const walked = pausedReply(paused);
  const error = yield* settleWalkedAway(walked, calls ?? []);
  if (error) {
    const next = {
      ...opened.conversation,
      paused: { ...paused, events: walked.events, endedAt: Date.now() },
    };
    yield* refLine(
      await saveReply(host, opened, walkedAway(runner, paused), {
        ended: 'paused',
        next,
        events: walked.events,
        failure: error,
      }),
    );
    yield error;
    return undefined;
  }
  return {
    ...opened,
    stored: opened.conversation.transcript.length,
    conversation: committed(host, opened.conversation, walked),
  };
}

/**
 * The person sends a message. A reply that waits on gates is walked away
 * from first: each call settles cancelled and the paused reply commits; then
 * the message posts and its reply runs.
 */
export async function* messageReply(args: {
  host: ConversationHost;
  opened: OpenedConversation;
  message: PostedMessage;
  /** The paused reply's calls, each with the run that settles it: exactly the calls it waits on. */
  walkAway?: readonly IssuedWalkAway[];
  /**
   * The message's blocks as the app saved them itself. The reply then posts nothing: the store
   * hears of the message first in the save that ends the reply.
   */
  saved?: readonly TranscriptBlock[];
  runner: ReplyRunner;
}): AsyncGenerator<ReplyLine> {
  const { host, message, runner } = args;
  const { events: restored = [], ...stored } = args.opened;
  let opened: OpenedConversation = stored;
  yield* restored;
  const { paused } = opened.conversation;
  const walked = yield* walkAwayFrom(host, opened, runner, args.walkAway);
  if (!walked) return;
  opened = walked;
  const withMessage = (history: TurnHistoryMessage[]) =>
    appendUserDraftToHistory(history, message.draft, message.media);
  let base = opened;
  while (!args.saved) {
    try {
      // why: The message posts before the model runs, so a reply the browser stops still leaves it, in the transcript and the history.
      opened = await save(host, base, {
        ...base.conversation,
        transcript: [...base.conversation.transcript, ...message.blocks],
        history: withMessage(base.conversation.history),
      });
      break;
    } catch (err) {
      const moved = paused ? undefined : await savedSince(host, base, runner, err);
      if (!moved) throw err;
      requireWalkAway(moved.conversation, undefined);
      base = moved;
    }
  }
  const { conversation } = base;
  if (args.saved) {
    opened = {
      ...base,
      stored: base.stored ?? conversation.transcript.length,
      conversation: {
        ...conversation,
        transcript: [...conversation.transcript, ...args.saved],
        history: withMessage(conversation.history),
      },
    };
  }
  // invariant: The reply runs on `base`'s history, so its turn takes what `base`'s read said beside it.
  if (base.host !== undefined) opened = { ...opened, host: base.host };
  yield* refLine(opened, 'posted');
  const reply = {
    ...newReply(withMessage(conversation.history)),
    beforeMessage: conversation.history,
  };
  yield* runReply(
    host,
    opened,
    reply,
    runner,
    { ...message.input, ...historyInput(conversation) },
    withMessage,
    'message',
  );
}

/**
 * The conversation as a save that `err` lost to left it, while this reply's hold still has the chat.
 * Undefined when no hold runs the reply or it lost the chat: with no hold, the save it lost to is
 * another message's.
 *
 * why: The hold a message took the chat from may land the one save it began first; no save of it follows.
 */
async function savedSince(
  host: ConversationHost,
  opened: OpenedConversation,
  runner: ReplyRunner,
  err: unknown,
): Promise<OpenedConversation | undefined> {
  if (!runner.held || !(await runner.held())) return undefined;
  return newerSave(host, opened, err, { kind: 'none' });
}

/**
 * The conversation as the save that `err` lost to left it. Undefined when `err` is no such loss or
 * no newer save is there to read.
 */
async function newerSave(
  host: ConversationHost,
  opened: OpenedConversation,
  err: unknown,
  window: TranscriptWindow,
): Promise<OpenedConversation | undefined> {
  if (!(err instanceof TheoremError && err.cause === CONFLICT) || opened.ref === null)
    return undefined;
  const snapshot = await host.store.read(host.sessionId, opened.ref, window);
  if (!snapshot || snapshot.revision === opened.revision) return undefined;
  return openedFrom(opened.ref, snapshot);
}

/** A conversation opened from the store's read under `ref`, with what the read said beside it. */
function openedFrom(ref: string, snapshot: ConversationSnapshot): OpenedConversation {
  const { revision, conversation, running, host } = snapshot;
  return {
    ref,
    revision,
    conversation,
    ...(running ? { running } : {}),
    ...(host === undefined ? {} : { host }),
  };
}

/** The conversation's history as a run reads it, with its meters. */
function historyInput(conversation: StoredConversation): TurnInput {
  return {
    history: conversation.history,
    ...(conversation.inputTokens === undefined ? {} : { inputTokens: conversation.inputTokens }),
    ...(conversation.historyTokens === undefined
      ? {}
      : { historyTokens: conversation.historyTokens }),
  };
}

/**
 * The model takes up the results of calls that ended while nothing ran: a reply to no message.
 * It writes nothing until it ends, so a message posted meanwhile keeps the conversation, and this
 * reply ends with no write: that message's reply read the same results. A reply that waits on
 * gates is walked away from first, as a message does.
 */
export async function* wakeReply(args: {
  host: ConversationHost;
  opened: OpenedConversation;
  runner: ReplyRunner;
  /** What the page sends with every message: its option picks and context. */
  input?: Pick<TurnInput, 'options' | 'context'>;
  /** The paused reply's calls, each with the run that settles it: exactly the calls it waits on. */
  walkAway?: readonly IssuedWalkAway[];
}): AsyncGenerator<ReplyLine> {
  const { host, runner } = args;
  const opened = yield* walkAwayFrom(host, args.opened, runner, args.walkAway);
  if (!opened) return;
  const { conversation } = opened;
  const reply = newReply(conversation.history);
  try {
    yield* runReply(
      host,
      opened,
      reply,
      runner,
      { ...args.input, ...historyInput(conversation) },
      (history) => history,
    );
  } catch (err) {
    if (!(err instanceof TheoremError && err.cause === CONFLICT)) throw err;
  }
}

/**
 * The person answers one call the reply waits on. `settling` streams the
 * call's events; once no call waits, the reply goes on in the same stream.
 */
export async function* answerReply(args: {
  host: ConversationHost;
  opened: OpenedConversation;
  /** The call answered, as the session issued it. */
  call: GateReference;
  settling: AsyncIterable<TurnEvent>;
  runner: ReplyRunner;
}): AsyncGenerator<ReplyLine> {
  const { host, runner } = args;
  const opened = args.opened;
  requireWaitingOn(opened.conversation, args.call);
  const { paused, ...waiting } = opened.conversation;
  if (!paused) return;
  const reply = pausedReply(paused);
  const startedAt = Date.now();
  let error: ErrorEvent | undefined;
  for await (const event of args.settling) {
    if (event.type === 'error') {
      error = event;
      break;
    }
    reply.events.push(event);
    yield event;
  }
  reply.workedMs += Date.now() - startedAt;
  if (error || gatedToolsFromEvents(reply.events).length) {
    // why: An answer that failed before its call settled leaves the reply as it was, to answer again.
    const settledCall = reply.events.some((event) => settlesToolCall(event, args.call.callId));
    const events = error && !settledCall ? paused.events : reply.events;
    if (runner.held && !(await runner.held())) return;
    const next = {
      ...opened.conversation,
      paused: { ...paused, events, workedMs: reply.workedMs, endedAt: Date.now() },
    };
    yield* refLine(
      await saveReply(host, opened, runner, {
        ended: 'paused',
        next,
        events,
        ...(error ? { failure: error } : {}),
      }),
    );
    if (error) yield error;
    return;
  }
  yield* runReply(
    host,
    { ...opened, conversation: waiting },
    reply,
    {
      ...runner,
      model: runner.model ?? paused.model,
      effort: runner.effort ?? paused.effort,
      ...(paused.stated ? { stated: paused.stated } : {}),
      carried: replyCarriedFromEvents(reply.events),
    },
    {
      history: replyHistory(reply),
      ...(waiting.inputTokens === undefined ? {} : { inputTokens: waiting.inputTokens }),
      ...(waiting.historyTokens === undefined ? {} : { historyTokens: waiting.historyTokens }),
    },
    (history) => history,
  );
}

/**
 * How many blocks a rewind after the block with id `after` keeps (null keeps none), refused when
 * the transcript does not hold that block.
 */
function rewindPoint(
  host: Pick<ConversationHost, 'tools'>,
  conversation: StoredConversation,
  after: string | null,
): number {
  if (after === null) return 0;
  // why: The page may name a `client-renderable` block, which stands in its view and not in the store.
  const shown = withClientRenderables(conversation.transcript, host.tools);
  const at = shown.findIndex((block) => block.id === after);
  // labels-exempt: internal diagnostic; the user reads error.request
  if (at < 0) throw new TheoremError('request', `no transcript block ${after} to rewind to`);
  return withoutClientRenderables(shown.slice(0, at + 1)).length;
}

/**
 * The conversation cut after the transcript block with id `after` (null empties it): the
 * history is rebuilt from what is kept, and the model's checkpoint and meters
 * start over. A paused reply is walked away from first, and commits before the cut.
 */
export async function rewindConversation(args: {
  host: ConversationHost;
  opened: OpenedConversation;
  after: string | null;
  walkAway?: readonly IssuedWalkAway[];
}): Promise<OpenedConversation> {
  const { host } = args;
  let { opened } = args;
  let { conversation } = opened;
  const kept = rewindPoint(host, conversation, args.after);
  requireWalkAway(conversation, args.walkAway);
  const { paused } = conversation;
  if (paused) {
    const walked = pausedReply(paused);
    const settling = settleWalkedAway(walked, args.walkAway ?? []);
    let step = await settling.next();
    while (!step.done) step = await settling.next();
    if (step.value) throw failureOf(step.value);
    conversation = committed(host, conversation, walked);
  }
  for (;;) {
    const transcript = conversation.transcript.slice(0, kept);
    try {
      return await save(host, opened, {
        version: 3,
        id: conversation.id,
        transcript,
        history: historyFromTranscriptBlocks(transcript),
      });
    } catch (err) {
      const moved = paused ? undefined : await newerSave(host, opened, err, { kind: 'whole' });
      if (!moved || !keepsThrough(moved.conversation, transcript)) throw err;
      requireWalkAway(moved.conversation, undefined);
      opened = moved;
      conversation = moved.conversation;
    }
  }
}

/**
 * Whether `conversation` still holds `kept` as its first blocks: a save that only added after the
 * cut leaves the rewind the same cut.
 *
 * why: A reply that held the chat may land the save it began as the person rewinds.
 */
function keepsThrough(conversation: StoredConversation, kept: readonly TranscriptBlock[]): boolean {
  return kept.every((block, index) => conversation.transcript[index]?.id === block.id);
}

/** A paused call's operation: every call a session issued carries one. */
export function requiredOperationId(call: { operationId?: string }): string {
  if (!call.operationId) throw new TheoremError('internal', labelText('error.internal'));
  return call.operationId;
}

/** The calls a paused reply waits on: the ones a message or a rewind walks away from. */
export function waitingCalls(conversation: ConversationState): GateReference[] {
  return gatedToolsFromEvents(conversation.paused?.events ?? []).map((call) => ({
    callId: call.callId,
    operationId: requiredOperationId(call),
  }));
}

/** Refuses what only a kept conversation answers, for a profile that keeps none. */
export function statelessRefusal(what: string): TheoremError {
  // labels-exempt: internal diagnostic; the user reads error.request
  return new TheoremError('request', `a stateless chat keeps no conversation to ${what}`);
}
