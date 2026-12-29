import {
  type AskIssue,
  type AskResponse,
  attachmentsRefused,
  type GateReference,
  type ProfileOptions,
  TheoremError,
  TIMER_MAX_MS,
  type TurnEvent,
} from '@theoremjs/agents';
import {
  type AttachmentValidationIssue,
  type AwaitingToolContext,
  answersDraft,
  askedIn,
  branchInterfaceTurnSession,
  type ComposerMenuAction,
  type ComposerPendingMessage,
  type ComposerProfileInterface,
  type ComposerRunPhase,
  consumeNextComposerQueue,
  convertSteersToFrontQueued,
  createComposerPendingMessage,
  defaultInterfaceEffort,
  emptyInterfaceTurnSession,
  type GatedToolContext,
  hasRef,
  type InterfaceTurnSession,
  moveComposerPendingWithinKind,
  orderComposerPendingMessages,
  type PendingAttachment,
  promoteComposerPendingKind,
  type RefText,
  removeComposerPendingMessage,
  removeLandedSteers,
  saveComposerPendingMessage,
  type TranscriptBlock,
  takeSavedComposerPending,
  type UserPart,
  type UserTurnDraft,
  userDraftHasPayload,
  userDraftToSteerInject,
} from '@theoremjs/agents/interface';
import { type JsonObject, sameShape } from '@theoremjs/agents/kernel';
import { composerHasPayload } from './composer-primary.ts';
import { type ComposerDraftFields, composerFieldsFromDraft } from './decode-composer-draft.ts';
import { encodeComposerDraft } from './encode-composer-draft.ts';
import {
  type ClientFailure,
  clientFailure,
  failureFields,
  type TurnFailure,
  turnFailure,
} from './failure.ts';
import { followGenerationDefaults } from './generation-selection.ts';
import { type PageTools, pageToolWarner } from './live/live-page-tool.ts';
import { withPageToolDispatch } from './page-dispatch.ts';
import { sessionAfter, stampWorked, stoppedReply, streamFoldedTurn } from './run-commit.ts';
import {
  extractInlineEncodedAttachments,
  keepsConversation,
  type RunOutcome,
  resumeInterfaceTool,
  type StreamView,
  saidOf,
  streamInterfaceDraftTurn,
  streamInterfaceWake,
  userBlocksOfDraft,
} from './run-session.ts';
import type { AnsweringGate, ToolDecisionAction, ToolGateResolution } from './tool-resume.ts';
import {
  type ChatLine,
  type ChatLineSink,
  type ClientTurnEvent,
  type ConversationView,
  isTurnEnded,
  isUnknownConversation,
  type RunningReply,
  type StatedTurn,
  type TheoremSteerRequest,
  type TheoremTransport,
  type TheoremTurnRequest,
  type TheoremWakeRequest,
  type TurnEventSink,
  type WaitingMessage,
} from './transport.ts';
import { foldAssistantTurn, issuedOperationId, type RunScope } from './turn-client.ts';

export type ChatOptions = {
  transport: TheoremTransport;
  /** The profile's composer interface, as `transport.describe()` returns it. `null` while it loads. */
  iface: ComposerProfileInterface | null;
  /**
   * The ref of a conversation to resume, as `onConversationChange` reported it. Read once, when
   * the chat is created: the chat draws the conversation as the host keeps it. A stateless profile
   * keeps no conversation, so it has no ref.
   */
  conversation?: string;
  /**
   * The conversation under `conversation` as the host showed it with the ref, as
   * `startConversation` returns it. Read once, when the chat is created: the chat draws it at
   * once, and does not read it from the host again.
   */
  conversationView?: ConversationView;
  /**
   * Writes a message's refs into its text where the page draws it; the ref's id when absent. Give
   * the composer's chips and the server the same one.
   */
  refText?: RefText;
  /** The text the composer starts with. Read once, when the chat is created. */
  initialText?: string;
  /** The files the composer starts with, staged to send. Read once, when the chat is created. */
  initialFiles?: readonly File[];
  /** The voice notes the composer starts with, staged to send. Read once, when the chat is created. */
  initialVoice?: readonly File[];
  /**
   * The messages the composer starts with set aside: queued, stashed or steering, as
   * `keptPending` kept them before a reload. A queued one sends once the chat has read the
   * conversation and is idle. Read once, when the chat is created.
   */
  initialPending?: readonly ComposerPendingMessage[];
  /**
   * The messages the transcript starts with Not sent, as `keptOutgoing` gave them before a reload.
   * Read once, when the chat is created.
   */
  initialNotSent?: readonly NotSentMessage[];
  /**
   * The id a message the host saved was sent under (`TheoremTurnRequest.id`), read from the
   * `host` of its blocks; `undefined` when the block names none. A message on its way, or Not
   * sent, leaves `outgoing` once a block the host drew names its id: the host's copy wins.
   * Without it, only the run that sent a message can tell that the host has it.
   */
  sentIdOf?: (host: JsonObject) => string | undefined;
  /**
   * Each new ref the host issues for the conversation: once the message posts, and again as the
   * reply's runs are saved. Keep the latest to resume the chat later. `undefined` when the host
   * can no longer open the ref the chat resumed: the chat starts a new one, so forget it.
   */
  onConversationChange?: (ref: string | undefined) => void;
  /**
   * The value chosen for each of the profile's `inputs.options`. Sent with every turn. An option you
   * name here is fixed to that value; one you leave out is the visitor's to pick (the chat's
   * `pickOption`), starting at its first allowed value.
   */
  options?: Record<string, string>;
  /** Which prompt lines each turn gets, for a host that lets its page choose (`pageStatesTurn`). */
  stated?: StatedTurn;
  /** Told each time the visitor picks an option, with every option's value. */
  onOptionsChange?: (options: Record<string, string>) => void;
  /** What the page wants the agent to know: any JSON. The latest value goes with every turn. */
  context?: unknown;
  /** The page's tools, by name: each answers a tool the profile declares with `answeredBy: 'page'`. */
  pageTools?: PageTools;
  /**
   * Every event of every turn, as it arrives and before the transcript takes it: the ones the
   * transcript shows, and the ones it does not (a stage, a session, a guardrail decision).
   */
  onTurnEvent?: TurnEventSink;
  /**
   * While set, the host takes no message from this chat, so the chat sends none: the composer keeps
   * its draft and files, sends, queues and steers nothing, `sendText` answers `null`, and queued
   * messages wait. The composer shows the hold's words. Set it from what the host knows before a
   * send, such as a plan's limit already reached; a send the host refuses anyway fails as any
   * refusal does. Lifting it sends nothing on its own: the person sends what was stashed. Answers to
   * the open card are not held: the host asked for them, and one that refuses them anyway refuses
   * them as any message.
   */
  held?: ChatHold;
};

/** Why the host holds the chat's sends, in the words the composer shows (`ChatOptions.held`). */
export type ChatHold = { message: string };

/**
 * How far the latest message has got: posted (`sending`), taken by the server
 * (`sent`), reached the model (`delivered`), answered (`read`).
 */
export type MessageDelivery = 'sending' | 'sent' | 'delivered' | 'read';

/** The options the profile declares, and the value of each: the page's, else the picked one, else the first allowed. */
export type ChatOptionPicks = {
  declared: ProfileOptions;
  values: Record<string, string>;
};

/**
 * A message on its way to the host, until the host has it. It shows in the transcript at once:
 * `sending` while it goes, `not_sent` once the host refused it or the send failed, with why. The
 * host's copy joins `blocks` once the host has it, and this one leaves.
 */
export type OutgoingMessage = {
  /** The message's id: a retry sends it again under the same one, so the host keeps one copy. */
  id: string;
  draft: UserTurnDraft;
  /**
   * When it was sent, or last retried, in ms since the epoch. The transcript draws it among the
   * host's messages by this time.
   */
  at: number;
  /** The message as the transcript draws it; empty until the chat has drawn it. */
  blocks: TranscriptBlock[];
} & ({ status: 'sending' } | { status: 'not_sent'; failure: ClientFailure });

/**
 * Whether a Not sent or pending message can go back to the composer (`edit`, `restorePending`).
 * Answers to a card cannot: the card opens again once they are not on their way, and they change
 * there, so a Not sent one offers Retry only.
 */
export function isEditable(message: Pick<OutgoingMessage, 'draft'>): boolean {
  return message.draft.answers === undefined;
}

/** Whether answers to a card wait in the queue or are sending. Not sent ones are not on their way. */
function answersOnTheirWay(state: Pick<ChatState, 'outgoing' | 'pendingMessages'>): boolean {
  const sending = state.outgoing.filter((m) => m.status === 'sending');
  return [...sending, ...state.pendingMessages].some((m) => !isEditable(m));
}

/**
 * A message the host does not have, as a page keeps it across a reload: `state.outgoing`'s,
 * without its blocks. `failure` is why it was not sent. A message still on its way when the page
 * closed has none: once the chat has read the conversation it leaves if the host has it
 * (`ChatOptions.sentIdOf`), and is Not sent otherwise (`session.send_interrupted`).
 */
export type NotSentMessage = Pick<OutgoingMessage, 'id' | 'draft' | 'at'> & {
  failure?: ClientFailure;
};

/**
 * `messages` without those the host shows it has (`saved`). The host's copy wins, so a send or a
 * steer whose answer was lost, or a reload mid-send, never shows the message twice, and never sends
 * it again. The same array when none left.
 */
function unsaved<T extends { id: string }>(messages: T[], saved: ReadonlySet<string>): T[] {
  if (saved.size === 0 || messages.length === 0) return messages;
  const left = messages.filter((m) => !saved.has(m.id));
  return left.length === messages.length ? messages : left;
}

/**
 * What a page keeps of `state.pendingMessages` across a reload, to give back as `initialPending`:
 * each message the host does not have. A steer the page closed on comes back queued, since the
 * reply it steered is gone; a message the host saved (`saved`) is the host's, and stays there.
 */
export function keptPending(state: Pick<ChatState, 'pendingMessages'>): ComposerPendingMessage[] {
  return state.pendingMessages.flatMap((message) => {
    if (message.saved) return [];
    return [message.kind === 'steer' ? { ...message, kind: 'queue' as const } : message];
  });
}

/**
 * What a page keeps of `state.outgoing` across a reload, to give back as `initialNotSent`: every
 * message the host does not have, Not sent or still on its way, so none the person sent is lost.
 */
export function keptOutgoing(state: Pick<ChatState, 'outgoing'>): NotSentMessage[] {
  return state.outgoing.map(({ id, draft, at, ...message }) =>
    message.status === 'not_sent' ? { id, draft, at, failure: message.failure } : { id, draft, at },
  );
}

/** Everything a chat shows. A new object on each change, the same one between changes. */
export type ChatState = {
  iface: ComposerProfileInterface | null;
  /** The transcript, as far back as the chat has loaded it. */
  blocks: TranscriptBlock[];
  /**
   * The blocks before `blocks`: `none` when `blocks` starts the conversation, `more` while the host
   * holds older ones (`loadEarlier`), `loading` while a page of them is on its way, `failed` when
   * that page did not load (`loadEarlier` asks for it again).
   */
  earlier: 'none' | 'more' | 'loading' | 'failed';
  /** The reply as it streams, or the reply that waits on a gate. */
  streamBlocks: TranscriptBlock[];
  chatStarted: boolean;
  draftText: string;
  /**
   * The host's hold on the chat's sends (`ChatOptions.held`); `null` when the chat may send. Each
   * send it keeps back makes this a new object with the same words, so a host that let the person
   * hide the words shows them again.
   */
  held: ChatHold | null;
  /** The composer's words and refs, while it holds a ref; `draftText` is their plain copy. */
  draftParts?: UserPart[];
  pendingFiles: File[];
  pendingVoice: File[];
  /** Steered, queued, and stashed messages. */
  pendingMessages: ComposerPendingMessage[];
  /** Messages sent that the host does not have yet, in the order they were sent: sending, or Not sent. */
  outgoing: OutgoingMessage[];
  issues: AttachmentValidationIssue[];
  /** The failure the composer shows. */
  failure: ClientFailure | null;
  /** The answer on its way to a gate, shown on it until the answer settles or fails. */
  answering: AnsweringGate | null;
  phase: ComposerRunPhase;
  /**
   * The gate that waits for the person: a confirmation, a permission or a sign-in; `null` when
   * none waits. A page gate, which the page answers, is never one.
   */
  waitingGate: GatedToolContext | null;
  /**
   * The card of questions the conversation waits on: the last call that asked the person since
   * they last wrote (`askedIn`). It shows as soon as it is asked, while the reply goes on. `null`
   * while its answers are queued or sending, and once the person has written since.
   */
  asked: AwaitingToolContext | null;
  session: InterfaceTurnSession;
  /** The latest message's delivery; `null` before the first and once its turn failed. */
  delivery: MessageDelivery | null;
  streaming: boolean;
  /**
   * The model is thinking right now: the latest thing the reply streamed is its thinking. It says
   * so also for a profile that keeps the thoughts themselves (`streamThoughts: false`).
   */
  thinking: boolean;
  /**
   * A reply that runs away from this page (another tab, another channel, or before a reload), as
   * the host's last read said; `null` when none does. While one runs the phase is `streaming`:
   * the page stops and steers it by the conversation, queues behind it, and its prompt shows in
   * `streamBlocks`.
   */
  runningElsewhere: RunningReply | null;
  /** `undefined` when the profile declares no options. */
  options: ChatOptionPicks | undefined;
};

/** What `sendText` hands back: the blocks the turn added, its user message, and the reply. */
export type SentTurn = { blocks: TranscriptBlock[] };

/** A new value, or a function of the current one. */
export type ChatUpdate<T> = T | ((prev: T) => T);

/**
 * A chat with no UI framework: transcript, streaming, the composer's draft, the pending
 * steer / queue / stash, gates, branching, and resuming a conversation. Read it with `getState`,
 * follow it with `subscribe`, and act through its methods. Every method is bound, so pass them
 * as callbacks as they are.
 */
export type ChatController = {
  getState(): ChatState;
  /**
   * Called after each change, once per batch of changes. Returns the unsubscribe. Until the first
   * subscribe or send, the chat asks nothing of the host: a conversation resumed without its
   * `conversationView` is read then, and a restored page gate answered then.
   */
  subscribe(listener: () => void): () => void;
  /**
   * Reads the conversation from the host and draws it. For a page told by its own channel that
   * something ended, such as a service worker that receives a Web Push. A run in flight reads it
   * anyway when it ends, and a failed read leaves the chat as it stands.
   */
  refresh(): Promise<void>;
  /** The latest options. `conversation`, `conversationView` and `initialText` are read only at creation. */
  update(options: ChatOptions): void;
  setDraftText(value: ChatUpdate<string>): void;
  /** The refs of the composer's draft, as the composer reads them after `setDraftText`. */
  setDraftParts(parts: UserPart[] | undefined): void;
  setPendingFiles(value: ChatUpdate<File[]>): void;
  setPendingVoice(value: ChatUpdate<File[]>): void;
  setPendingMessages(value: ChatUpdate<ComposerPendingMessage[]>): void;
  setIssues(value: ChatUpdate<AttachmentValidationIssue[]>): void;
  /** Sends the composer's draft when idle; queues it while a reply streams or waits on a gate. */
  submit(): Promise<void>;
  /** Stops the reply that is streaming. */
  stop(): void;
  /** Steers, queues, or stashes the composer's draft. A steer goes to the running turn. */
  enqueue(kind: 'queue' | 'steer' | 'stash'): Promise<void>;
  /**
   * Steers, queues, or stashes a message made elsewhere, as `enqueue` does the draft: a composer
   * shared by several chats gives each the same message, so its id names it in all of them.
   */
  pend(message: ComposerPendingMessage): Promise<void>;
  /**
   * Sends a pending message, or the composer's draft, now: a streaming reply stops first, and a
   * reply that waits on gates is walked away from.
   */
  sendNow(source?: ComposerPendingMessage): Promise<void>;
  menuAction(action: ComposerMenuAction): void;
  /**
   * Puts a pending message back in the composer. What the composer holds is stashed first.
   * Answers to a card stay queued (`isEditable`); removing them opens the card again.
   */
  restorePending(id: string): Promise<void>;
  /**
   * Sends a Not sent message again under its id, so a host that has it already keeps one copy.
   * It is sent now, so it moves to the transcript's end, where the host's copy lands. While a reply runs or waits on a gate, it waits in the queue instead; while the host holds
   * sends (`ChatOptions.held`), it stays Not sent.
   */
  retry(id: string): Promise<void>;
  /**
   * Takes a Not sent message out of the transcript and puts it back in the composer. What the
   * composer holds is stashed first, so nothing typed is lost. Answers to a card stay where they
   * are (`isEditable`): they change on the card.
   */
  edit(id: string): Promise<void>;
  /** Moves a stashed message into the queue. At idle, the queue starts sending. */
  queuePending(id: string): void;
  /** Moves a pending message one place up or down among those of its kind; `composerPendingMoves` says which ways it can go. */
  movePending(id: string, direction: 'up' | 'down'): void;
  /** Answers the gate the reply waits on. */
  decide(action: ToolDecisionAction): Promise<void>;
  /** The visitor signed in for the gated call, or gave its secret. */
  authenticate(secret?: string): Promise<void>;
  /**
   * Cuts the conversation after transcript block `index`. A host that keeps the conversation
   * cuts it (walking away from a reply that waits on gates); a stateless chat cuts its own.
   */
  branch(index: number): Promise<void>;
  /**
   * Loads the page of the transcript before `blocks` and puts it in front of them. Does nothing
   * when `earlier` is `none`. A page that fails leaves `earlier` at `failed`; call it again to retry.
   */
  loadEarlier(): Promise<void>;
  /** The model, and its effort (its default when left out), for the next turn. */
  setGeneration(next: { modelId: string; effort?: string }): void;
  pickOption(name: string, value: string): void;
  /**
   * Sends `text`, and what `options` adds, as the composer would, and resolves once the reply is
   * done; `null` when it can't go now (a reply is streaming, waits on a gate, or the host holds sends).
   */
  sendText(text: string, options?: SendTextOptions): Promise<SentTurn | null>;
  /**
   * Sends the person's answers to `asked` as their next message, with `files`, the photos and
   * videos its uploads name by place, as the message's own files; resolves once the reply is done.
   * The card closes as it is answered. The issues, and nothing sent, when they do not answer it; no
   * blocks, and `failure` says why, when the files cannot be read or the profile refuses them;
   * `null` when no card waits.
   */
  answer(
    response: AskResponse,
    files?: readonly File[],
  ): Promise<SentTurn | { issues: AskIssue[] } | null>;
};

/**
 * What `sendText` sends with its text. A `model` becomes the chat's pick, as if chosen in the
 * composer; one the profile doesn't have is refused by the turn, not swapped for its default.
 */
export type SendTextOptions = {
  files?: readonly File[];
  voice?: readonly File[];
  model?: string;
  /** The model's effort. Left out, the model's default. */
  effort?: string;
};

type ComposerFields = ComposerDraftFields;

/** Where the chat stood when a run began. */
type RunStart = {
  blocks: TranscriptBlock[];
  streamBlocks: TranscriptBlock[];
  /** The host's id of the last of `blocks`: what the host's transcript held when the run started. */
  lastHosted: string | undefined;
  /** The gate the chat waited on when the run started, which the run answers or walks away from. */
  gate: string | undefined;
};

/** What a run is handed when it starts. */
type RunContext = {
  iface: ComposerProfileInterface;
  view: StreamView;
  transport: TheoremTransport;
  scope: RunScope;
  signal?: AbortSignal;
};

type RunOptions = {
  /** The run is a turn of its own, which the visitor can stop and steer. A gate's answer is not. */
  turn?: boolean;
  /** The run sends a message: one that never posts stays in the transcript, Not sent, with its failure. */
  message?: SentMessage;
  /** The run wakes the conversation: it shows as streaming only once the host's reply begins. */
  wake?: true;
};

/** The message a run sends: its id, and its draft. */
type SentMessage = { id: string; draft: UserTurnDraft };

/** The least time from one read that the host causes to the next, and from one opening of its push to the next. */
const HOST_GAP_MS = 1000;
/** The time from a wake to the next while results still wait; it doubles with each wake in a row. */
const WAKE_GAP_MS = 1000;
const WAKE_GAP_MAX_MS = 600_000;

/** The time from a read that did not reach the host to the next try; it doubles with each miss in a row. */
const READ_RETRY_MS = 1000;
const READ_RETRY_MAX_MS = 15_000;

/** A wait the host gave, as a timer keeps it: a timer runs at once for a wait it cannot hold. */
function timerWait(ms: number): number {
  return ms > 0 ? Math.min(ms, TIMER_MAX_MS) : 0;
}

/** The wait after `wakes` wakes in a row. */
function wakeGap(wakes: number): number {
  return Math.min(WAKE_GAP_MS * 2 ** (wakes - 1), WAKE_GAP_MAX_MS);
}

/** The wait after `misses` reads in a row that did not reach the host. */
function readRetryGap(misses: number): number {
  return Math.min(READ_RETRY_MS * 2 ** (misses - 1), READ_RETRY_MAX_MS);
}

/** Whether a read failed on its way to the host, so the same read can pass later. */
function missedHost(err: unknown): boolean {
  const { errorKind } = clientFailure(err);
  return errorKind === 'network' || errorKind === 'unavailable';
}

/** Resolves after `ms`, or as `signal` aborts. */
function waited(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

/** Whether two sends of the composer carry the same message: the same words, refs, and files. */
function sameFields(a: ComposerFields, b: ComposerFields): boolean {
  const sameFiles = (x: readonly File[], y: readonly File[]) =>
    x.length === y.length && x.every((file, i) => file === y[i]);
  return (
    a.text === b.text &&
    JSON.stringify(a.parts) === JSON.stringify(b.parts) &&
    sameFiles(a.files, b.files) &&
    sameFiles(a.voice, b.voice)
  );
}

const DELIVERY_ORDER: readonly MessageDelivery[] = ['sending', 'sent', 'delivered', 'read'];

/** The server's own reports (bookkeeping, a failure, the end), which say nothing of the model having the message. */
const SERVER_EVENTS = new Set([
  'stage',
  'guardrail',
  'late_results',
  'session',
  'hook_failed',
  'error',
  'done',
]);
/** The reply itself (its thinking and tool calls come before it). */
const REPLY_EVENTS = new Set([
  'text',
  'structured',
  'media',
  'client_renderable_draft',
  'client_renderable',
]);

/**
 * How far a line shows the message got: the host saving it, or any event,
 * means the server took it; one from the model (thinking, a tool call) means
 * the model has it, and the reply means it was read. A save without the
 * message (a walk settling calls) says nothing of it.
 */
function deliveryOf(line: ChatLine): MessageDelivery | undefined {
  if (line.type === 'conversation') return line.posted ? 'sent' : undefined;
  if (REPLY_EVENTS.has(line.type)) return 'read';
  return SERVER_EVENTS.has(line.type) ? 'sent' : 'delivered';
}

/** The streamed blocks, ending on the turn's error unless the stream already carried it. */
/**
 * `next` with the ids `shown` gave the blocks in the same places. The host mints its own ids, so a
 * redraw from it would otherwise remount every message on screen, and cut short what eases there.
 * A block that reads the same stays the same object, so its message is not drawn again.
 */
function keepIds(
  shown: readonly TranscriptBlock[],
  next: readonly TranscriptBlock[],
): TranscriptBlock[] {
  return next.map((block, index) => {
    const was = shown[index];
    if (!was || was.kind !== block.kind) return block;
    const named = was.id === block.id ? block : { ...block, id: was.id };
    return sameShape(was, named) ? was : named;
  });
}

/**
 * The host's blocks a chat holds, with `page`, the newest page of the transcript, drawn over the
 * ones it covers. The older blocks stay when the page starts on one of them: they are the host's
 * own blocks before it. `keptOlder` says whether any stayed.
 */
function withNewestPage(
  held: readonly TranscriptBlock[],
  page: readonly TranscriptBlock[],
): { blocks: TranscriptBlock[]; keptOlder: boolean } {
  const first = page[0]?.id;
  const at = first === undefined ? -1 : held.findIndex((block) => block.id === first);
  if (at <= 0) return { blocks: [...page], keptOlder: false };
  return { blocks: [...held.slice(0, at), ...page], keptOlder: true };
}

/** The blocks after the one with id `last`; all of them when `last` is unset or not among them. */
function blocksAfter(
  blocks: readonly TranscriptBlock[],
  last: string | undefined,
): TranscriptBlock[] {
  const at = last === undefined ? -1 : blocks.findIndex((block) => block.id === last);
  return blocks.slice(at + 1);
}

function withTurnError(blocks: TranscriptBlock[], error: string): TranscriptBlock[] {
  if (blocks.some((block) => block.kind === 'error')) return blocks;
  return [...blocks, { id: crypto.randomUUID(), kind: 'error', message: error }];
}

function picksOf(
  iface: ComposerProfileInterface | null,
  fixed: Record<string, string> | undefined,
  picked: Record<string, string>,
): { values: Record<string, string> | undefined; options: ChatOptionPicks | undefined } {
  const declared = iface?.inputs.options ?? {};
  const values: Record<string, string> = { ...fixed };
  for (const [name, decl] of Object.entries(declared)) {
    const first = decl.choices[0]?.value;
    const value = fixed?.[name] ?? picked[name] ?? first;
    if (value !== undefined) values[name] = value;
  }
  const chosen = Object.keys(declared).length > 0;
  return {
    values: chosen || fixed ? values : undefined,
    options: chosen ? { declared, values } : undefined,
  };
}

function samePicks(a: ChatOptionPicks | undefined, b: ChatOptionPicks | undefined): boolean {
  if (a === undefined || b === undefined) return a === b;
  const keys = Object.keys(a.values);
  return (
    a.declared === b.declared &&
    keys.length === Object.keys(b.values).length &&
    keys.every((key) => a.values[key] === b.values[key])
  );
}

/** One frame later in a browser; a timer's tick elsewhere. Returns the cancel. */
function nextFrame(run: () => void): () => void {
  // why: The client also runs where there are no frames (a server, a test), so it asks before it uses them.
  const frames = globalThis as {
    requestAnimationFrame?: (callback: () => void) => number;
    cancelAnimationFrame?: (id: number) => void;
  };
  if (frames.requestAnimationFrame && frames.cancelAnimationFrame) {
    const id = frames.requestAnimationFrame(run);
    return () => frames.cancelAnimationFrame?.(id);
  }
  const id = setTimeout(run, 16);
  return () => clearTimeout(id);
}

function newId(): string {
  return crypto.randomUUID();
}

/** Why a message did not post, when its run named nothing: the host's fault. */
function unpostedFailure(iface: ComposerProfileInterface): ClientFailure {
  return turnFailure(
    // labels-exempt: internal diagnostic; the user reads error.internal
    new TheoremError('internal', 'the run ended without posting the message'),
    iface.labels,
  );
}

/** A pending message's draft as the input a steer sends. */
function steerInput(draft: UserTurnDraft): TheoremSteerRequest['input'] {
  const attachments = extractInlineEncodedAttachments(draft.attachments);
  const voice = extractInlineEncodedAttachments(draft.voice);
  return {
    ...saidOf(draft),
    ...(attachments ? { attachments } : {}),
    ...(voice ? { voice } : {}),
  };
}

/** The files of `blocks` of one kind, as a draft holds them. */
function filesIn(
  blocks: readonly TranscriptBlock[],
  kind: 'user-attachment' | 'user-voice',
): PendingAttachment[] {
  return blocks.flatMap((block) =>
    block.kind === kind
      ? [
          {
            name: block.name,
            mimeType: block.mimeType,
            sizeBytes: block.sizeBytes,
            ...(block.data === undefined ? {} : { data: block.data }),
          },
        ]
      : [],
  );
}

/** The row of a message this page does not have, from the host's copy; none when the page may read nothing of it. */
function waitingRow({ id, blocks }: WaitingMessage): ComposerPendingMessage[] {
  const said = blocks.find((block) => block.kind === 'user-text');
  const attachments = filesIn(blocks, 'user-attachment');
  const voice = filesIn(blocks, 'user-voice');
  const draft: UserTurnDraft = {
    ...(said ? { text: said.text } : {}),
    ...(said?.parts ? { parts: said.parts } : {}),
    ...(said?.answers ? { answers: said.answers } : {}),
    ...(attachments.length > 0 ? { attachments } : {}),
    ...(voice.length > 0 ? { voice } : {}),
  };
  if (!userDraftHasPayload(draft)) return [];
  return [
    { ...createComposerPendingMessage({ kind: 'steer', draft, id }), saved: { landsAs: [id] } },
  ];
}

/** A reply that runs elsewhere, drawn from the host's lines: its prompt and the reply so far. */
type Following = {
  since: number;
  abort: AbortController;
  /** The ids of the messages its lines showed the reply read. */
  read: Set<string>;
  prompt: TranscriptBlock[];
  partial: TranscriptBlock[];
};

class Chat implements ChatController {
  #options: ChatOptions;
  #state: ChatState;
  #notified: ChatState;
  #listeners = new Set<() => void>();
  #flushQueued = false;

  #busy = false;
  /** How many runs have started. */
  #runs = 0;
  #abort: AbortController | null = null;
  #turnId: string | null = null;
  /** The visitor stopped the run in flight, so the queue waits. */
  #stopped = false;
  /** The run in flight; it settles, never rejects. */
  #run: Promise<void> | null = null;
  // why: A stateless reply's work across its runs: a gate splits a reply into runs, and the wait between doesn't count.
  #replyWorkedMs = 0;
  /** The run that ended let the queue send its next message. */
  #drainArmed = false;
  #draining = false;
  /** The steers whose request is still out. Each is the request's until it answers. */
  #steering = new Set<string>();
  #conversation: string | undefined;
  // why: One object per posted message, so a run can tell whether it posted one.
  #delivery: { status: MessageDelivery } | null = null;
  #picked: Record<string, string> = {};
  #resumed = false;
  // why: A chat no one uses yet (one React's strict mode builds and drops) asks nothing of the host.
  #live = false;
  #defaultsFrom: ComposerProfileInterface | undefined;
  #answeredPage: string | null = null;
  readonly #warnMismatch = pageToolWarner();
  #frame: (() => void) | null = null;
  #frameBlocks: Pick<ChatState, 'streamBlocks' | 'thinking'> | null = null;
  /** What the last view said about the host's push; unset, nothing is listened for. */
  #notify: ConversationView['notify'];
  #listening: AbortController | null = null;
  /** When the push may open again, after one that ended on its own. */
  #pushFrom = 0;
  /** The reply that runs elsewhere, as this page draws it from the host's lines. */
  #following: Following | null = null;
  /** The `since` of the last reply whose lines this page began to read: one read of each reply. */
  #followedSince: number | null = null;
  /** The last view said the host streams the lines of a reply that runs elsewhere. */
  #followOffered = false;
  /** The last view said results wait that no reply has read: the chat wakes once it is idle. */
  #wakeDue = false;
  /** Wakes in a row after which results still wait. */
  #wakes = 0;
  /** When the next wake may run, while results wait after the last one. */
  #wakeFrom = 0;
  /** When a read first said that nothing waits, since the last one that said results do. */
  #wakeQuietFrom: number | null = null;
  #wakeTimer: ReturnType<typeof setTimeout> | null = null;
  /** The host asked for a read that has not begun. */
  #hostReadDue = false;
  /** When the next read that the host causes may begin. */
  #hostReadFrom = 0;
  #hostReadTimer: ReturnType<typeof setTimeout> | null = null;
  /** What the run's reply opened with, by the ids the host gave. */
  #openedWith: readonly string[] = [];
  /** What the last wake opened with: one that opens with the same again got nowhere. */
  #wokeFor: readonly string[] = [];
  /** The saved messages the run's reply opened with, taken from the pending list. */
  #openedSaved: readonly ComposerPendingMessage[] = [];
  /** How many steers the host has saved. A view whose read began before the latest is not drawn. */
  #steersSaved = 0;
  /** The ids the run's `stage` lines named: what its reply read. */
  #read = new Set<string>();
  /** The ids a reply names the run's message by, once the host said it saved the message itself. */
  #savedAs: readonly string[] | null = null;
  /** How many blocks, at the end of the transcript, are the message the run posted. */
  #ownPosted = 0;
  /** The composer's message is being checked to send: another send waits until it has left. */
  #taking = false;
  /** A card was answered and its files are being read: the card stays closed meanwhile. */
  #answering = false;
  /** The Not sent messages the chat started with have been drawn. */
  #drewInitial = false;
  /** The ids of the messages the chat started with that were still on its way when the page closed. */
  #keptSending = new Set<string>();
  /** The chat started with queued messages, which have not been let go yet. */
  #queuedAtStart = false;
  /** The chat has read the conversation it started with, or had none to read. */
  #readAtStart = false;
  /** The run in flight has streamed an event of its reply. */
  #streamed = false;
  #reading: Promise<void> | null = null;
  #readAgain = false;
  /**
   * The host's transcript as this chat holds it, with the host's ids: the older pages it loaded,
   * then the newest page. `blocks` shows the same blocks in the same places, under the ids the
   * chat gave them (`keepIds`).
   */
  #hosted: TranscriptBlock[] = [];
  /** The cursor of the host's blocks before `#hosted`; unset when `#hosted` starts the conversation. */
  #earlierCursor: string | undefined;
  /** The page of older blocks on its way. */
  #loadingEarlier: Promise<void> | null = null;
  /** The failure shown for a run whose connection this page lost, and where that run started. */
  #lost: { failure: ClientFailure; start: RunStart } | null = null;
  /** The failure shown because the conversation the chat started with could not be read. */
  #unread: ClientFailure | null = null;
  /** The reads in a row that did not reach the host. Zero once one does, or once a run starts, which reads as it ends. */
  #readMisses = 0;
  #readRetryFrom = 0;
  #readRetryTimer: ReturnType<typeof setTimeout> | null = null;
  /** The page of older blocks that did not load, by the conversation and cursor it was asked with. */
  #failedEarlier: { ref: string; before: string } | null = null;
  /** Reads the conversation again once the hold of the reply that runs elsewhere lapses. */
  #holdTimer: ReturnType<typeof setTimeout> | null = null;
  /** The `heldUntil` of the last read made when a hold lapsed. */
  #heldUntilRead: number | null = null;

  constructor(options: ChatOptions) {
    this.#options = options;
    this.#conversation = options.conversation;
    this.#state = {
      iface: options.iface,
      blocks: [],
      earlier: 'none',
      streamBlocks: [],
      chatStarted: false,
      draftText: options.initialText ?? '',
      held: options.held ?? null,
      pendingFiles: [...(options.initialFiles ?? [])],
      pendingVoice: [...(options.initialVoice ?? [])],
      pendingMessages: orderComposerPendingMessages([...(options.initialPending ?? [])]),
      outgoing: (options.initialNotSent ?? []).map(({ failure, ...message }) =>
        failure
          ? { ...message, status: 'not_sent' as const, failure, blocks: [] }
          : { ...message, status: 'sending' as const, blocks: [] },
      ),
      issues: [],
      failure: null,
      answering: null,
      phase: 'idle',
      waitingGate: null,
      asked: null,
      session: emptyInterfaceTurnSession(),
      delivery: null,
      streaming: false,
      thinking: false,
      runningElsewhere: null,
      options: picksOf(options.iface, options.options, {}).options,
    };
    this.#notified = this.#state;
    this.#queuedAtStart = (options.initialPending ?? []).some((m) => m.kind === 'queue');
    this.#keptSending = new Set(
      (options.initialNotSent ?? []).flatMap((m) => (m.failure ? [] : [m.id])),
    );
    this.#warnPageTools();
    this.#settle();
  }

  getState = (): ChatState => this.#state;

  subscribe = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    if (!this.#live) {
      this.#live = true;
      this.#settle();
    }
    this.#followPush();
    this.#followHold();
    this.#followReply();
    this.#wakeLater();
    this.#hostReadLater();
    this.#readRetryLater();
    return () => {
      this.#listeners.delete(listener);
      this.#followPush();
      this.#followHold();
      this.#followReply();
      this.#wakeLater();
      this.#hostReadLater();
      this.#readRetryLater();
    };
  };

  refresh = (): Promise<void> => {
    if (this.#reading) {
      this.#readAgain = true;
      return this.#reading;
    }
    this.#reading = this.#readHost().finally(() => {
      this.#reading = null;
    });
    return this.#reading;
  };

  /**
   * Reads the conversation because the host said so: its push, the end of a reply's lines, or the
   * end of a hold. The first is read at once. Those that come within `HOST_GAP_MS` of it are one
   * read at the end of that time, so no answer of the host's makes the page read without a pause.
   * A read the person causes does not wait.
   */
  #hostRead(): void {
    this.#hostReadDue = true;
    if (this.#hostReadFrom > Date.now()) {
      this.#hostReadLater();
      return;
    }
    this.#hostReadFrom = Date.now() + HOST_GAP_MS;
    void this.refresh();
  }

  /** Runs the read that waits for its time, while someone is here to see it. */
  #hostReadLater(): void {
    if (this.#hostReadTimer) clearTimeout(this.#hostReadTimer);
    this.#hostReadTimer = null;
    if (!this.#hostReadDue || this.#listeners.size === 0) return;
    this.#hostReadTimer = setTimeout(
      () => {
        this.#hostReadTimer = null;
        this.#hostRead();
      },
      timerWait(this.#hostReadFrom - Date.now()),
    );
  }

  /** Takes a read that failed: one that did not reach the host is tried again after a wait. */
  #readFailed(err: unknown): void {
    if (!missedHost(err)) {
      this.#readReached();
      return;
    }
    this.#readMisses++;
    this.#readRetryFrom = Date.now() + readRetryGap(this.#readMisses);
    this.#readRetryLater();
  }

  /** No read is owed to a lost connection. */
  #readReached(): void {
    this.#readMisses = 0;
    this.#readRetryLater();
  }

  /**
   * Tries the read that did not reach the host again, while someone is here to see it. Nothing
   * else would: a page that lost its connection hears no push, and shows a reply that the host
   * goes on with as failed.
   */
  #readRetryLater(): void {
    if (this.#readRetryTimer) clearTimeout(this.#readRetryTimer);
    this.#readRetryTimer = null;
    if (this.#readMisses === 0 || this.#listeners.size === 0) return;
    this.#readRetryTimer = setTimeout(
      () => {
        this.#readRetryTimer = null;
        void this.refresh();
      },
      Math.max(0, this.#readRetryFrom - Date.now()),
    );
  }

  /** The host no longer has the conversation the chat started with: the chat starts a new one. */
  #forget(ref: string): void {
    if (this.#conversation !== ref) return;
    this.#conversation = undefined;
    this.#options.onConversationChange?.(undefined);
  }

  /** The conversation the chat started with was read, or is gone: the failure to read it is over. */
  #clearUnread(): void {
    const unread = this.#unread;
    this.#unread = null;
    if (unread && this.#state.failure === unread) this.#set({ failure: null });
  }

  /** invariant: Reads never overlap, so an older view never draws over a newer one. */
  async #readHost(): Promise<void> {
    do {
      this.#readAgain = false;
      await this.#readOnce();
    } while (this.#readAgain);
  }

  async #readOnce(): Promise<void> {
    const { iface, transport } = this.#options;
    const ref = this.#conversation;
    // why: This read begins after the host asked, so it shows what the host asked for.
    this.#hostReadDue = false;
    this.#hostReadLater();
    if (!iface || ref === undefined || !keepsConversation(iface) || this.#busy) return;
    const before = this.#state.blocks;
    const steersSaved = this.#steersSaved;
    let view: ConversationView;
    try {
      view = await transport.conversation({ conversation: ref });
    } catch (err) {
      // why: Nobody asked for this read, so its failure is not shown; a run that began since reads as it ends.
      if (this.#busy || this.#conversation !== ref) return;
      this.#readFailed(err);
      if (!isUnknownConversation(err)) return;
      this.#setPush(undefined);
      if (!this.#unread) return;
      this.#clearUnread();
      this.#forget(ref);
      return;
    }
    // why: A run reads the conversation once it ends, later than this.
    if (this.#busy) return;
    // why: Another read drew first, or the host saved a steer this view may not name. It may have started before the call ended, so read again.
    if (
      this.#state.blocks !== before ||
      this.#conversation !== ref ||
      this.#steersSaved !== steersSaved
    ) {
      this.#readAgain = true;
      return;
    }
    this.#draw(view, this.#state.session, []);
  }

  #setPush(notify: ConversationView['notify']): void {
    this.#notify = notify;
    this.#followPush();
  }

  /** Holds the host's push open while the last view asks for it and someone is here to see it. */
  #followPush(): void {
    if (!this.#notify || this.#listeners.size === 0 || !this.#options.transport.notify) {
      this.#listening?.abort();
      this.#listening = null;
      return;
    }
    if (this.#listening) return;
    const listening = new AbortController();
    this.#listening = listening;
    void this.#listen(listening);
  }

  /**
   * Reads the conversation again when the hold of the reply that runs elsewhere lapses, while
   * someone is here to see it. The app says when that reply ends; this covers a server that died
   * holding it, which says nothing.
   */
  #followHold(): void {
    if (this.#holdTimer) clearTimeout(this.#holdTimer);
    this.#holdTimer = null;
    const running = this.#state.runningElsewhere;
    if (!running || this.#listeners.size === 0) return;
    // why: A read that still shows a hold already followed lapsed waits for the app's publish; the
    // server's clock and this one differ, so one read per hold, not one per draw.
    if (running.heldUntil === this.#heldUntilRead) return;
    this.#holdTimer = setTimeout(
      () => {
        this.#holdTimer = null;
        this.#heldUntilRead = running.heldUntil;
        this.#hostRead();
      },
      timerWait(running.heldUntil - Date.now()),
    );
  }

  /**
   * Draws the reply that runs elsewhere from the host's lines, while someone is here to see it:
   * the same reducer the page that started it uses. It stays `runningElsewhere`, so stop and steer
   * go by the conversation. The host ends the lines with the reply, and the page reads the saved
   * conversation then.
   */
  #followReply(): void {
    const running = this.#state.runningElsewhere;
    const { iface, transport } = this.#options;
    const wanted =
      running !== null &&
      this.#followOffered &&
      this.#listeners.size > 0 &&
      !this.#busy &&
      iface !== undefined &&
      transport.follow !== undefined;
    const current = this.#following;
    if (current && (!wanted || current.since !== running.since)) {
      this.#following = null;
      current.abort.abort();
      this.#endFollow();
    }
    if (!wanted || this.#following || this.#followedSince === running.since) return;
    const ref = this.#conversation;
    if (ref === undefined) return;
    const following = {
      since: running.since,
      abort: new AbortController(),
      read: new Set<string>(),
      prompt: running.prompt,
      partial: [] as TranscriptBlock[],
    };
    this.#following = following;
    void this.#streamFollowed(following, ref);
  }

  async #streamFollowed(following: Following, ref: string): Promise<void> {
    const { iface, transport } = this.#options;
    if (!iface || !transport.follow) return;
    const follow = transport.follow.bind(transport);
    let lines = 0;
    try {
      await streamFoldedTurn({
        iface,
        events: [],
        view: {
          blocks: (partial, thinking) => {
            if (this.#following !== following) return;
            lines += 1;
            this.#followedSince = following.since;
            following.partial = partial;
            if (!this.#state.streaming) this.#set({ streaming: true });
            this.#streamFrame([...following.prompt, ...partial], thinking);
          },
          skipped: (error) => this.#set({ failure: clientFailure(error, iface.labels) }),
        },
        stream: (onLine) =>
          follow(
            { conversation: ref },
            (line) => {
              if (this.#following === following) this.#followedRead(following, line);
              onLine(line);
            },
            following.abort.signal,
          ),
      });
    } catch {
      // why: A cut follow leaves the page as the last read drew it; the next read shows where the reply stands.
    }
    if (this.#following !== following) return;
    this.#following = null;
    this.#endFollow();
    // why: A host with no reply to follow yet (it began a moment later) says nothing has changed; its push says when.
    if (lines > 0 && !following.abort.signal.aborted) this.#hostRead();
  }

  /** A message that a followed line shows in the reply no longer waits. */
  #followedRead(following: Following, line: ChatLine): void {
    if (line.type !== 'stage' || !line.injected?.length) return;
    for (const { id } of line.injected) following.read.add(id);
    this.#set({ pendingMessages: removeLandedSteers(this.#state.pendingMessages, line) });
  }

  /** Nothing follows: the frame in flight is dropped or drawn, and the reply no longer shows as streaming. */
  #endFollow(): void {
    this.#frame?.();
    this.#frame = null;
    this.#frameBlocks = null;
    if (this.#state.streaming) this.#set({ streaming: false, thinking: false });
  }

  async #listen(listening: AbortController): Promise<void> {
    const { signal } = listening;
    while (!signal.aborted) {
      const wait = this.#pushFrom - Date.now();
      if (wait > 0) await waited(wait, signal);
      if (signal.aborted) break;
      const opened = Date.now();
      try {
        // why: The mark of the latest read, so a reopened push hears what it missed and nothing it read.
        const since = this.#notify?.since;
        await this.#options.transport.notify?.(
          since === undefined ? {} : { since },
          () => this.#hostRead(),
          signal,
        );
      } catch {
        // why: The push is a convenience; the page still reads on its next turn or reload.
      }
      const retryMs = this.#notify?.retryMs;
      if (signal.aborted) break;
      // why: A push that says `changed` and closes is opened again by the read it asks for, so with no wait, or a short one from the host, the two would go round without a pause.
      this.#pushFrom = Math.max(opened + HOST_GAP_MS, Date.now() + timerWait(retryMs ?? 0));
      if (retryMs === undefined) break;
    }
    if (this.#listening === listening) this.#listening = null;
  }

  update = (options: ChatOptions): void => {
    this.#options = options;
    this.#warnPageTools();
    const { options: picks } = picksOf(options.iface, options.options, this.#picked);
    const patch: Partial<ChatState> = {};
    if (options.iface !== this.#state.iface) patch.iface = options.iface;
    if (!samePicks(picks, this.#state.options)) patch.options = picks;
    const held = options.held ?? null;
    if (held?.message !== this.#state.held?.message) patch.held = held;
    // invariant: Nothing sends on its own once a hold lifts: what waited to send is stashed, and the person sends it.
    if (held !== null && this.#state.held === null) {
      patch.pendingMessages = stashedForHold(held, this.#state.pendingMessages);
    }
    if (Object.keys(patch).length > 0) this.#set(patch);
  };

  setDraftText = (value: ChatUpdate<string>): void => {
    const next = typeof value === 'function' ? value(this.#state.draftText) : value;
    if (next === this.#state.draftText) return;
    const { failure } = this.#state;
    const kept = this.#state.issues.filter((issue) => issue.code !== 'text_too_long');
    const issues = kept.length === this.#state.issues.length ? this.#state.issues : kept;
    // why: Editing the text answers a refusal for its length; a refusal for the files stays until they change.
    this.#set({
      draftText: next,
      // why: Text set without parts holds no refs; the composer reports its refs right after.
      draftParts: undefined,
      issues,
      ...(failure?.errorKind === 'input' && issues.length === 0 ? { failure: null } : {}),
    });
  };
  /** The refs of the composer's draft, as the composer reads them after `setDraftText`. */
  setDraftParts = (parts: UserPart[] | undefined): void => {
    const next = hasRef(parts) ? parts : undefined;
    if (JSON.stringify(next) === JSON.stringify(this.#state.draftParts)) return;
    this.#set({ draftParts: next });
  };
  setPendingFiles = (value: ChatUpdate<File[]>): void => this.#apply('pendingFiles', value);
  setPendingVoice = (value: ChatUpdate<File[]>): void => this.#apply('pendingVoice', value);
  setPendingMessages = (value: ChatUpdate<ComposerPendingMessage[]>): void =>
    this.#apply('pendingMessages', value);
  setIssues = (value: ChatUpdate<AttachmentValidationIssue[]>): void =>
    this.#apply('issues', value);

  /**
   * Whether the host holds sends. One it keeps back happens again: `held` becomes a new object, as
   * a failure that happens again is one.
   */
  #keepsBack(hasMessage = true): boolean {
    const { held } = this.#state;
    if (held === null) return false;
    if (hasMessage) this.#set({ held: { ...held } });
    return true;
  }

  #hasDraft(): boolean {
    const { draftText, pendingFiles, pendingVoice } = this.#state;
    return composerHasPayload(draftText, pendingFiles, pendingVoice);
  }

  submit = async (): Promise<void> => {
    if (this.#keepsBack(this.#hasDraft())) return;
    // why: With no interface yet nothing can be sent, so the message stays in the composer.
    if (!this.#options.iface) return;
    // why: A wake runs before its reply shows, so the phase can read idle while a run is out; the message waits behind it.
    if (this.#state.phase !== 'idle' || this.#busy) {
      await this.enqueue('queue');
      return;
    }
    const draft = await this.#takeComposer(true);
    if (draft) await this.#sendOut(newId(), draft);
  };

  stop = (): void => {
    void this.#stop();
  };

  /**
   * Asks the host to stop the reply, so what it leaves comes back; a host that can't drops the
   * stream. A reply that runs elsewhere is stopped by the conversation, and the read after it
   * draws what it left.
   */
  async #stop(): Promise<void> {
    const abort = this.#abort;
    const turnId = this.#turnId;
    if (!abort) {
      await this.#stopElsewhere();
      return;
    }
    this.#stopped = true;
    if (!turnId) {
      abort.abort();
      return;
    }
    try {
      await this.#options.transport.stop({ turnId });
    } catch {
      // why: The host isn't running the turn here (it ended, or another instance runs it); the stream is dropped instead.
      abort.abort();
    }
  }

  /** Stops the reply that runs elsewhere. False when it may still run: the stop was refused or failed. */
  async #stopElsewhere(): Promise<boolean> {
    const conversation = this.#conversation;
    if (!this.#state.runningElsewhere || conversation === undefined) return true;
    this.#stopped = true;
    let stopped = true;
    try {
      await this.#options.transport.stop({ conversation });
    } catch (err) {
      // why: A reply that ended first is not running; the read below shows what it left.
      if (!isTurnEnded(err)) {
        stopped = false;
        this.#stopped = false;
        this.#set({ failure: clientFailure(err, this.#options.iface?.labels) });
      }
    }
    await this.refresh();
    return stopped;
  }

  enqueue = async (kind: 'queue' | 'steer' | 'stash'): Promise<void> => {
    if (kind !== 'stash' && this.#keepsBack(this.#hasDraft())) return;
    const draft = await this.#takeComposer(kind !== 'stash');
    if (draft) await this.pend(createComposerPendingMessage({ kind, draft }));
  };

  /**
   * Takes the composer's message to send or set aside. The profile checks it first, but for a
   * stash: one it refuses never leaves the composer, which names why. The composer empties as the
   * message leaves; one changed while the check ran keeps the change.
   */
  async #takeComposer(check: boolean): Promise<UserTurnDraft | undefined> {
    const fields = this.#composerFields();
    if (this.#taking || !composerHasPayload(fields.text, fields.files, fields.voice)) return;
    this.#taking = true;
    this.#set({ issues: [] });
    const { iface } = this.#options;
    try {
      const draft = await encodeComposerDraft({
        text: fields.text,
        parts: fields.parts,
        pendingFiles: fields.files,
        pendingVoice: fields.voice,
      });
      if (check && !(await this.#profileTakes(draft))) return;
      if (sameFields(this.#composerFields(), fields)) this.#set(this.#clearedComposer());
      return draft;
    } catch (err) {
      this.#set({ failure: clientFailure(err, iface?.labels) });
      return;
    } finally {
      this.#taking = false;
    }
  }

  /**
   * Whether the profile takes `draft` as the person's message (`projectUserTurn`); when it does
   * not, the composer shows its issues and why, as for a message it refuses.
   */
  async #profileTakes(draft: UserTurnDraft): Promise<boolean> {
    const { iface, refText } = this.#options;
    if (!iface) return true;
    const checked = (await import('./prepare-turn.ts')).projectUserTurn(iface, draft, refText);
    if (checked.ok) return true;
    this.#set({
      issues: checked.issues,
      failure: clientFailure(attachmentsRefused(checked.issues), iface.labels),
    });
    return false;
  }

  pend = async (pended: ComposerPendingMessage): Promise<void> => {
    // invariant: While the host holds sends, a message to send is stashed: the person sends it once the hold lifts.
    const isKeptBack = pended.kind !== 'stash' && holds(this.#state.held, pended);
    if (isKeptBack) this.#keepsBack();
    const message = isKeptBack ? { ...pended, kind: 'stash' as const } : pended;
    this.#set({
      pendingMessages: orderComposerPendingMessages([...this.#state.pendingMessages, message]),
    });
    if (message.kind === 'queue' && this.#state.phase === 'idle') this.#drainArmed = true;
    if (message.kind !== 'steer') return;
    const target = this.#steerTarget();
    if (!target) {
      this.#steerAfterTurnEnded();
      return;
    }
    const input = steerInput(message.draft);
    if (Object.keys(input).length === 0) return;
    // invariant: A steer has one owner. While its request is out, the page neither sends it again nor moves it.
    this.#steering.add(message.id);
    try {
      const { saved } = await this.#options.transport.steer({ ...target, id: message.id, input });
      this.#steering.delete(message.id);
      if (!saved) return;
      this.#steersSaved += 1;
      this.#set({
        pendingMessages: saveComposerPendingMessage(
          this.#state.pendingMessages,
          message.id,
          saved.landsAs,
        ),
      });
      // why: The answer names the conversation as the steer found it. A chat that has moved on since, by its reply's save or to another conversation, stays where it is.
      if (this.#conversation === target.conversation) this.#adopt(saved.conversation);
      // why: A run in flight reads the conversation once it ends, after this save. With none, the chat reads now, and wakes for the message.
      if (!this.#busy) await this.refresh();
    } catch (err) {
      this.#steering.delete(message.id);
      this.#set({
        failure: clientFailure(err, this.#options.iface?.labels),
        // why: A steer refused after its run ended waits at the front of the queue, as one the run never took.
        ...(this.#busy ? {} : { pendingMessages: this.#steersToQueue() }),
      });
    } finally {
      this.#drain();
    }
  };

  /** Where a steer goes: the turn this page runs, or the reply that runs elsewhere. */
  #steerTarget(): { turnId: string; conversation?: string } | { conversation: string } | null {
    const conversation = this.#conversation;
    const turnId = this.#turnId;
    if (turnId) return { turnId, ...(conversation === undefined ? {} : { conversation }) };
    if (this.#state.runningElsewhere && conversation !== undefined) return { conversation };
    return null;
  }

  sendNow = async (source?: ComposerPendingMessage): Promise<void> => {
    if (!this.#options.iface || source?.saved || this.#taking) return;
    if (!source && !this.#hasDraft()) return;
    if (this.#keepsBack()) return;
    if (this.#busy) {
      await this.#stop();
      await this.#run;
    } else if (!(await this.#stopElsewhere())) {
      // why: A reply that may still run is not sent into; the message stays where it was.
      return;
    }
    this.#set({ pendingMessages: this.#steersToQueue() });
    this.#drainArmed = false;
    const draft = source ? source.draft : await this.#takeComposer(true);
    if (!draft) return;
    // why: The message leaves the queue as it goes; one the host never took stays in the transcript, Not sent.
    if (source) {
      this.#set({
        pendingMessages: removeComposerPendingMessage(this.#state.pendingMessages, source.id),
      });
    }
    // why: Sent while the reply waits on gates, the message walks away from them in its own request.
    await this.#sendOut(source?.id ?? newId(), draft, {
      walkAway: this.#state.session.gatedTool !== null,
      now: true,
    });
  };

  menuAction = (action: ComposerMenuAction): void => {
    if (action === 'queue' || action === 'steer' || action === 'stash') {
      void this.enqueue(action);
      return;
    }
    if (action === 'send_now') void this.sendNow();
  };

  restorePending = async (id: string): Promise<void> => {
    const message = this.#state.pendingMessages.find((m) => m.id === id);
    if (!message || message.saved || !isEditable(message)) return;
    try {
      await this.#takeBack(message);
    } catch (err) {
      this.#set({ failure: clientFailure(err, this.#options.iface?.labels) });
    }
  };

  retry = async (id: string): Promise<void> => {
    const message = this.#state.outgoing.find((m) => m.id === id);
    // why: While the host holds sends, the message stays Not sent; nothing reaches the host.
    if (message?.status !== 'not_sent') return;
    if (holds(this.#state.held, message)) {
      this.#keepsBack();
      return;
    }
    await this.#sendOut(id, message.draft);
  };

  edit = async (id: string): Promise<void> => {
    const message = this.#state.outgoing.find((m) => m.id === id);
    if (message?.status !== 'not_sent' || !isEditable(message)) return;
    try {
      await this.#restore(composerFieldsFromDraft(message.draft));
      this.#set({ outgoing: this.#state.outgoing.filter((m) => m.id !== id) });
    } catch (err) {
      this.#set({ failure: clientFailure(err, this.#options.iface?.labels) });
    }
  };

  /** A pending message leaves the pending messages and goes back in the composer. */
  async #takeBack(message: ComposerPendingMessage): Promise<void> {
    await this.#restore(composerFieldsFromDraft(message.draft));
    this.#set({
      pendingMessages: removeComposerPendingMessage(this.#state.pendingMessages, message.id),
    });
  }

  queuePending = (id: string): void => {
    const message = this.#state.pendingMessages.find((m) => m.id === id);
    if (message?.kind !== 'stash' || this.#keepsBack()) return;
    if (this.#state.phase === 'idle') this.#drainArmed = true;
    this.#set({
      pendingMessages: promoteComposerPendingKind(this.#state.pendingMessages, id, 'queue'),
    });
  };

  movePending = (id: string, direction: 'up' | 'down'): void => {
    this.#set({
      pendingMessages: moveComposerPendingWithinKind(this.#state.pendingMessages, id, direction),
    });
  };

  decide = (action: ToolDecisionAction): Promise<void> => this.#answerGate({ action });

  authenticate = (secret?: string): Promise<void> =>
    this.#answerGate({ action: 'auth', ...(secret === undefined ? {} : { secret }) });

  branch = async (index: number): Promise<void> => {
    const { iface } = this.#options;
    if (!iface || this.#busy || this.#state.runningElsewhere) return;
    const ref = this.#conversation;
    if (!keepsConversation(iface) || ref === undefined) {
      const kept = [...this.#state.blocks, ...this.#state.streamBlocks].slice(0, index + 1);
      // why: The kept transcript's last message isn't the one whose delivery was tracked.
      this.#setDelivery(null);
      this.#set({
        blocks: kept,
        streamBlocks: [],
        chatStarted: kept.length > 0,
        session: branchInterfaceTurnSession(this.#state.session, kept),
      });
      return;
    }
    this.#set({ failure: null });
    try {
      // why: The paused reply is not in the host's transcript; a cut inside it keeps the transcript whole.
      const at = Math.min(index, this.#state.blocks.length - 1);
      // why: The host names its blocks by its own ids; `#hosted` holds them in the places `blocks` shows.
      const after = at < 0 ? null : (this.#hosted[at]?.id ?? null);
      const rewound = await this.#options.transport.rewind({ conversation: ref, after });
      this.#adopt(rewound.conversation);
      this.#draw(rewound.view, this.#state.session, []);
      this.#setDelivery(null);
    } catch (err) {
      this.#showFailure(turnFailure(err, iface.labels));
    }
  };

  loadEarlier = (): Promise<void> => {
    if (this.#loadingEarlier) return this.#loadingEarlier;
    const ref = this.#conversation;
    const before = this.#earlierCursor;
    const { earlier } = this.#options.transport;
    if (ref === undefined || before === undefined || !earlier) return Promise.resolve();
    this.#failedEarlier = null;
    this.#set({ earlier: 'loading' });
    this.#loadingEarlier = earlier({ conversation: ref, before })
      .then(
        (page) => {
          // why: A draw since the request started over from another page; this one no longer joins it.
          if (this.#earlierCursor !== before || this.#conversation !== ref) return;
          this.#hosted = [...page.transcript, ...this.#hosted];
          this.#earlierCursor = page.earlier;
          this.#set({ blocks: [...page.transcript, ...this.#state.blocks] });
        },
        () => {
          // why: As above: the page the chat now starts from has not failed.
          if (this.#earlierCursor !== before || this.#conversation !== ref) return;
          this.#failedEarlier = { ref, before };
        },
      )
      .finally(() => {
        this.#loadingEarlier = null;
        this.#set({ earlier: this.#earlierState() });
      });
    return this.#loadingEarlier;
  };

  /** What `state.earlier` says of the blocks before `#hosted`. */
  #earlierState(): ChatState['earlier'] {
    if (this.#loadingEarlier) return 'loading';
    if (this.#earlierCursor === undefined) return 'none';
    const failed = this.#failedEarlier;
    // why: A draw since that page failed may start over from another one, which has not failed.
    return failed?.before === this.#earlierCursor && failed.ref === this.#conversation
      ? 'failed'
      : 'more';
  }

  /** Takes `view`'s newest page into `#hosted`, keeping the older pages it starts on. */
  #holdNewest(view: ConversationView): void {
    const page = view.earlier === undefined ? null : withNewestPage(this.#hosted, view.transcript);
    this.#hosted = page?.blocks ?? [...view.transcript];
    if (!page?.keptOlder) this.#earlierCursor = view.earlier;
  }

  setGeneration = (next: { modelId: string; effort?: string }): void => {
    const { iface } = this.#options;
    const effort = next.effort ?? (iface ? defaultInterfaceEffort(iface, next.modelId) : undefined);
    this.#set({
      session: { ...this.#state.session, selectedModel: next.modelId, selectedEffort: effort },
    });
  };

  pickOption = (name: string, value: string): void => {
    const before = picksOf(this.#options.iface, this.#options.options, this.#picked).values;
    this.#picked = { ...this.#picked, [name]: value };
    this.#set({
      options: picksOf(this.#options.iface, this.#options.options, this.#picked).options,
    });
    this.#options.onOptionsChange?.({ ...before, [name]: value });
  };

  sendText = async (text: string, options: SendTextOptions = {}): Promise<SentTurn | null> => {
    if (!this.#options.iface || this.#keepsBack()) return null;
    // why: A wake runs before its reply shows, so the phase can read idle while a run is out.
    if (this.#state.phase !== 'idle' || this.#busy) return null;
    // invariant: the turn reads the pick from the session, before `#followDefaults` next runs.
    const modelId =
      options.model ??
      (options.effort === undefined ? undefined : this.#state.session.selectedModel);
    if (modelId !== undefined) this.setGeneration({ modelId, effort: options.effort });
    const before = this.#state.blocks.length;
    let draft: UserTurnDraft;
    try {
      draft = await encodeComposerDraft({
        text,
        pendingFiles: [...(options.files ?? [])],
        pendingVoice: [...(options.voice ?? [])],
      });
    } catch (err) {
      this.#set({ failure: clientFailure(err, this.#options.iface?.labels) });
      return { blocks: [] };
    }
    // why: A message sent from code never was in the composer; one the host never took stays in the transcript, Not sent.
    await this.#sendOut(newId(), draft);
    return { blocks: this.#state.blocks.slice(before) };
  };

  answer = async (
    response: AskResponse,
    files: readonly File[] = [],
  ): Promise<SentTurn | { issues: AskIssue[] } | null> => {
    const { iface } = this.#options;
    const { asked } = this.#state;
    if (!iface || !asked) return null;
    // invariant: The card closes as it is answered, while its files are read, so it is answered once.
    this.#answering = true;
    this.#set({ issues: [] });
    try {
      let attachments: PendingAttachment[];
      try {
        ({ attachments = [] } = await encodeComposerDraft({ text: '', pendingFiles: files }));
      } catch (err) {
        this.#set({ failure: clientFailure(err, iface.labels) });
        return { blocks: [] };
      }
      const answered = answersDraft(asked, response, attachments, iface.labels);
      if (!answered.ok) return { issues: answered.issues };
      if (!(await this.#profileTakes(answered.draft))) return { blocks: [] };
      const before = this.#state.blocks.length;
      // why: The answers' message takes over from here: it is on its way, so the card stays closed.
      this.#answering = false;
      await this.#sendOut(newId(), answered.draft);
      return { blocks: this.#state.blocks.slice(before) };
    } finally {
      if (this.#answering) {
        this.#answering = false;
        this.#set({});
      }
    }
  };

  #set(patch: Partial<ChatState>): void {
    const next = { ...this.#state, ...patch };
    if (next.blocks !== this.#state.blocks || next.streamBlocks !== this.#state.streamBlocks) {
      const saved = this.#sentIds(next);
      next.outgoing = unsaved(next.outgoing, saved);
      next.pendingMessages = unsaved(next.pendingMessages, saved);
    }
    const running = this.#busy || next.runningElsewhere !== null;
    next.phase = running ? 'streaming' : next.session.gatedTool ? 'gated' : 'idle';
    const gate = next.session.gatedTool;
    next.waitingGate = next.phase === 'gated' && gate && gate.gateKind !== 'page' ? gate : null;
    // why: The card shows once it is asked, while the reply goes on, and closes once its answers are on their way.
    next.asked =
      this.#answering || answersOnTheirWay(next)
        ? null
        : askedIn([...next.blocks, ...next.streamBlocks]);
    this.#state = next;
    if (this.#flushQueued) return;
    this.#flushQueued = true;
    // why: Changes made together reach listeners once, after the code that made them has run.
    queueMicrotask(() => this.#flush());
  }

  #apply<K extends keyof ChatState>(key: K, value: ChatUpdate<ChatState[K]>): void {
    const next =
      typeof value === 'function'
        ? (value as (prev: ChatState[K]) => ChatState[K])(this.#state[key])
        : value;
    this.#set({ [key]: next } as Partial<ChatState>);
  }

  #flush(): void {
    this.#flushQueued = false;
    this.#settle();
    if (this.#flushQueued || this.#notified === this.#state) return;
    this.#notified = this.#state;
    for (const listener of [...this.#listeners]) listener();
  }

  /**
   * What follows from the state as it now stands: the profile's default model, the conversation
   * the chat resumes, a page gate that has no answer, and the queue's next message. Each is done
   * once, so settling again changes nothing.
   */
  #settle(): void {
    const { iface } = this.#options;
    if (!iface) return;
    this.#followDefaults(iface);
    this.#drawInitialNotSent(iface);
    this.#resume(iface);
    this.#answerPageGate();
    this.#sendKeptQueue();
    this.#drain();
    this.#wake();
  }

  /**
   * Wakes the conversation when the host said results wait. A message the queue sends goes first:
   * its reply reads them. The host takes each result once, so a wake is never run twice for it.
   * Results that still wait after a wake are new ones, or ones the host never takes: each wake in
   * a row waits twice as long after the one before began, so a host that always asks, or asks by turns, is not a loop
   * of model runs.
   */
  #wake(): void {
    const ref = this.#conversation;
    if (!this.#wakeDue || ref === undefined || this.#busy || this.#draining) return;
    if (this.#state.phase !== 'idle' || !this.#options.transport.wake) return;
    if (this.#wakeFrom > Date.now()) {
      this.#wakeLater();
      return;
    }
    this.#wakeDue = false;
    this.#wakes++;
    this.#wakeFrom = Date.now() + wakeGap(this.#wakes);
    void this.#runTurn(
      ({ iface, view, transport, scope, signal }) =>
        streamInterfaceWake({
          iface,
          transport,
          session: this.#state.session,
          scope: { ...scope, conversation: ref },
          view,
          signal,
          began: () => this.#set({ failure: null, streaming: true }),
        }),
      { turn: true, wake: true },
    );
  }

  /** Runs the wake that waits for its time, while someone is here to see it. */
  #wakeLater(): void {
    if (this.#wakeTimer) clearTimeout(this.#wakeTimer);
    this.#wakeTimer = null;
    if (!this.#wakeDue || this.#wakes === 0 || this.#listeners.size === 0) return;
    this.#wakeTimer = setTimeout(
      () => {
        this.#wakeTimer = null;
        this.#settle();
      },
      Math.max(0, this.#wakeFrom - Date.now()),
    );
  }

  #clearedComposer(): Pick<
    ChatState,
    'draftText' | 'draftParts' | 'pendingFiles' | 'pendingVoice'
  > {
    return { draftText: '', draftParts: undefined, pendingFiles: [], pendingVoice: [] };
  }

  /** What the composer holds, as it would go out. */
  #composerFields(): ComposerFields {
    const { draftText, draftParts, pendingFiles, pendingVoice } = this.#state;
    return {
      text: draftText,
      parts: draftParts,
      files: [...pendingFiles],
      voice: [...pendingVoice],
    };
  }

  #setDelivery(next: { status: MessageDelivery } | null): void {
    this.#delivery = next;
    this.#set({ delivery: next?.status ?? null });
  }

  #adopt(ref: string): void {
    if (this.#conversation === ref) return;
    this.#conversation = ref;
    this.#options.onConversationChange?.(ref);
  }

  #showFailure(failure: TurnFailure | undefined): void {
    if (!failure || failure.aborted) return;
    this.#set({
      failure: failureFields(failure),
      ...(failure.issues ? { issues: failure.issues } : {}),
    });
  }

  /** Shows why a run failed, and keeps it to clear if only the connection was lost (`#clearLost`). */
  #showRunFailure(failure: TurnFailure | undefined, start: RunStart): void {
    this.#showFailure(failure);
    const shown = this.#state.failure;
    if (failure?.aborted || failure?.errorKind !== 'network' || !shown) return;
    this.#lost = { failure: shown, start };
  }

  /**
   * Settles the failure of the run this page lost by what the host has of it. While a reply runs,
   * the failure does not show: that reply shows. It is over once the host has the end of the run,
   * and shows again when the host has neither.
   */
  #clearLost(view: ConversationView): void {
    const lost = this.#lost;
    if (!lost) return;
    if (view.running) {
      if (this.#state.failure === lost.failure) this.#set({ failure: null });
      return;
    }
    if (!this.#replyEnded(view, lost.start)) {
      if (this.#state.failure === null) this.#set({ failure: lost.failure });
      return;
    }
    this.#lost = null;
    if (this.#state.failure === lost.failure) this.#set({ failure: null });
    const failed = blocksAfter(this.#hosted, lost.start.lastHosted).some((b) => b.kind === 'error');
    // why: The reply ended whole, as one whose connection held: the queue sends on, unless it was stopped.
    if (!this.#busy && !failed && !view.paused) this.#runEnded(!this.#stopped);
  }

  /** Whether the host has the end of the run that began at `start`: its reply ended, failed, or waits on a gate. */
  #replyEnded(view: ConversationView, start: RunStart): boolean {
    // why: Still on the gate the run answered or walked away from, the host never heard the run.
    if (view.paused) return this.#state.session.gatedTool?.callId !== start.gate;
    return blocksAfter(this.#hosted, start.lastHosted).some(
      (block) => block.kind === 'turn-done' || block.kind === 'error',
    );
  }

  /**
   * The session a run leaves, with the model and effort picked now.
   * why: the run carries the pick it started with; one made while it ran must outlast it.
   */
  #sessionAfter(session: InterfaceTurnSession, events: readonly TurnEvent[]): InterfaceTurnSession {
    const { selectedModel, selectedEffort } = this.#state.session;
    return { ...sessionAfter(session, events), selectedModel, selectedEffort };
  }

  /**
   * Takes what the read said of results that wait. The wakes in a row are over once nothing has
   * waited for as long as the last of them had to: a host that says it by turns is still one row.
   */
  #setWakeDue(due: boolean): void {
    const now = Date.now();
    const quietFrom = this.#wakeQuietFrom;
    if (due && quietFrom !== null && now - quietFrom >= wakeGap(this.#wakes)) {
      this.#wakes = 0;
      this.#wakeFrom = 0;
    }
    this.#wakeDue = due;
    this.#wakeQuietFrom = due ? null : (quietFrom ?? now);
  }

  /** Draws the conversation as the host shows it: its transcript, and the reply that waits on gates. */
  #draw(view: ConversationView, session: InterfaceTurnSession, events: readonly TurnEvent[]): void {
    const shown = [...this.#state.blocks, ...this.#state.streamBlocks];
    this.#holdNewest(view);
    const blocks = keepIds(shown, this.#hosted);
    const after = view.paused?.blocks ?? view.running?.prompt ?? [];
    const drawn = [...view.transcript, ...after].map((block) => block.id);
    const ended = this.#state.runningElsewhere !== null && view.running === undefined;
    if (this.#following && view.running?.since === this.#following.since) {
      this.#following.prompt = view.running.prompt;
    }
    this.#set({
      // why: A saved message the conversation now shows is no longer waiting.
      pendingMessages: takeSavedComposerPending(this.#waitingRows(view), drawn).remaining,
      blocks,
      earlier: this.#earlierState(),
      // why: A reply this page follows draws from the host's lines, over the prompt as the read now shows it.
      streamBlocks:
        this.#following && view.running?.since === this.#following.since
          ? [...view.running.prompt, ...this.#following.partial]
          : keepIds(shown.slice(blocks.length), after),
      // why: A reply at rest leaves the run's own events (tokens, an ask); a paused one, the host's.
      session: this.#sessionAfter(session, view.paused?.events ?? events),
      chatStarted: view.transcript.length > 0 || after.length > 0 || view.running !== undefined,
      runningElsewhere: view.running ?? null,
    });
    this.#readReached();
    this.#clearUnread();
    this.#clearLost(view);
    this.#setWakeDue(view.wake === true);
    this.#followOffered = view.follow === true;
    this.#setPush(view.notify);
    this.#followHold();
    this.#followReply();
    // why: The reply that ran elsewhere ended as a reply here ends: the queue sends on, unless it was stopped.
    if (ended && !this.#busy) {
      this.#runEnded(!this.#stopped);
      this.#stopped = false;
    }
  }

  /**
   * The pending messages as the host's view leaves them. Where the host names what waits, the saved
   * ones are exactly those, in its order, but for one that the reply this page follows already
   * read. A message this page has keeps its own draft; one it does not have, sent from another
   * page or before a reload, is drawn from the host's copy.
   */
  #waitingRows({ waiting, running }: ConversationView): ComposerPendingMessage[] {
    const { pendingMessages } = this.#state;
    if (waiting === undefined) return pendingMessages;
    const following = this.#following;
    const read = following && running?.since === following.since ? following.read : undefined;
    const names = (id: string) => (m: ComposerPendingMessage) =>
      m.id === id || m.saved?.landsAs.includes(id) === true;
    const known = [...pendingMessages, ...this.#openedSaved];
    const saved = waiting.flatMap((message): ComposerPendingMessage[] => {
      const { id } = message;
      if (read?.has(id)) return [];
      const own = known.find(names(id));
      if (!own) return waitingRow(message);
      return [own.saved ? own : { ...own, kind: 'steer', saved: { landsAs: [id] } }];
    });
    const named = new Set(waiting.map(({ id }) => id));
    const unsent = pendingMessages.filter((m) => !m.saved && !named.has(m.id));
    return orderComposerPendingMessages([...saved, ...unsent]);
  }

  /**
   * Keeps the model and effort valid as the interface changes: a pick still on the old defaults
   * follows the new ones, and a pick the profile no longer has falls back to them.
   * invariant: judged only when the interface changes. A pick made under this one stays, and a
   * model it does not have is refused by the turn, not swapped for the default.
   */
  #followDefaults(iface: ComposerProfileInterface): void {
    if (iface === this.#defaultsFrom) return;
    const { session } = this.#state;
    const next = followGenerationDefaults(
      iface,
      { model: session.selectedModel, effort: session.selectedEffort },
      this.#defaultsFrom,
    );
    this.#defaultsFrom = iface;
    if (next.model === session.selectedModel && next.effort === session.selectedEffort) return;
    this.#set({ session: { ...session, selectedModel: next.model, selectedEffort: next.effort } });
  }

  /** Draws the conversation the chat resumes, once. A run that starts first draws it itself. */
  #resume(iface: ComposerProfileInterface): void {
    if (this.#resumed) return;
    const ref = this.#conversation;
    const shown = this.#options.conversationView;
    if (ref !== undefined && !shown && !this.#live) return;
    this.#resumed = true;
    const reads = ref !== undefined && keepsConversation(iface);
    if (reads && shown) this.#draw(shown, this.#state.session, []);
    if (!reads || shown) {
      this.#settleKept(iface);
      return;
    }
    const before = this.#state.blocks;
    void this.#options.transport
      .conversation({ conversation: ref })
      .then(
        (view) => {
          // why: A message sent while it loaded posted onto the host's conversation; its run draws it.
          if (this.#state.blocks !== before || this.#busy) return;
          this.#draw(view, this.#state.session, []);
        },
        (err: unknown) => {
          // why: Nobody asked for the lost conversation by hand; the chat just starts a new one.
          if (isUnknownConversation(err)) return this.#forget(ref);
          this.#showFailure(turnFailure(err, iface.labels));
          // why: A message sent while it loaded has a run, which reads as it ends.
          if (this.#busy || this.#conversation !== ref) return;
          this.#unread = this.#state.failure;
          this.#readFailed(err);
        },
      )
      .finally(() => {
        this.#settleKept(iface);
        this.#sendKeptQueue();
        this.#drain();
      });
  }

  /**
   * Settles a restored page gate as unanswered.
   * invariant: A restored page gate cannot authorize callback execution. Only active dispatch grants do.
   */
  #answerPageGate(): void {
    if (!this.#live) return;
    const gated = this.#state.phase === 'gated' ? this.#state.session.gatedTool : null;
    if (gated?.gateKind !== 'page' || !gated.operationId) return;
    if (this.#answeredPage === gated.operationId) return;
    this.#answeredPage = gated.operationId;
    void this.#answerGate({ action: 'page', page: { unanswered: true } });
  }

  /** Sends the next queued message once the chat is idle, when the run that ended allowed it. */
  #drain(): void {
    // why: Held, only answers stay queued (`holds`): the rest is stashed, and the person sends it.
    if (this.#state.phase !== 'idle' || !this.#drainArmed || !this.#options.iface) return;
    // why: A steer whose request is out may be refused, and then it is the next to send.
    if (this.#steering.size > 0) return;
    this.#drainArmed = false;
    if (this.#draining) return;
    const { message } = consumeNextComposerQueue(this.#state.pendingMessages);
    if (!message) return;
    this.#draining = true;
    // why: The message leaves the queue as it goes; one the host never took stays in the transcript, Not sent.
    this.#set({
      pendingMessages: removeComposerPendingMessage(this.#state.pendingMessages, message.id),
    });
    void this.#sendOut(message.id, message.draft).finally(() => {
      this.#draining = false;
    });
  }

  /** Says in the console, once for each set of names, where the page's tools and the profile's disagree. */
  #warnPageTools(): void {
    const { iface, pageTools } = this.#options;
    this.#warnMismatch(iface && 'tools' in iface ? iface.tools.page : undefined, pageTools);
  }

  /** Puts a message back in the composer. What the composer holds now is stashed first, so nothing typed is lost. */
  async #restore(fields: ComposerFields): Promise<void> {
    const { draftText, draftParts, pendingFiles, pendingVoice } = this.#state;
    if (composerHasPayload(draftText, pendingFiles, pendingVoice)) {
      const draft = await encodeComposerDraft({
        text: draftText,
        parts: draftParts,
        pendingFiles,
        pendingVoice,
      });
      const stash = createComposerPendingMessage({ kind: 'stash', draft });
      this.#set({
        pendingMessages: orderComposerPendingMessages([...this.#state.pendingMessages, stash]),
      });
    }
    this.#set({
      draftText: fields.text,
      draftParts: fields.parts,
      pendingFiles: fields.files,
      pendingVoice: fields.voice,
      issues: [],
    });
  }

  /** A steer with no running turn: the visitor reads `session.turn_ended`; steers, this one too, move to the front of the queue. */
  #steerAfterTurnEnded(): void {
    this.#set({
      failure: clientFailure(
        // labels-exempt: internal diagnostic; the user reads session.turn_ended
        new TheoremError('request', 'steer: no active turn', {
          copy: { key: 'session.turn_ended' },
        }),
        this.#options.iface?.labels,
      ),
      // why: The composer already gave the message up, so it waits as the next to send, not lost.
      pendingMessages: this.#steersToQueue(),
    });
  }

  /**
   * The message posted: it joins the transcript, and the reply starts streaming. A host that keeps
   * the conversation posts it once it has it, so it is already sent.
   */
  #posted(blocks: TranscriptBlock[], own: number, patch: Partial<ChatState>): void {
    this.#ownPosted = own;
    const { iface } = this.#options;
    this.#setDelivery({ status: iface && keepsConversation(iface) ? 'sent' : 'sending' });
    this.#set({
      blocks: [...this.#state.blocks, ...blocks],
      chatStarted: true,
      streaming: true,
      ...patch,
    });
  }

  /**
   * Sends `draft` as `id`. It shows in the transcript at once, sending, and joins the host's
   * transcript once the host has it; one the host never took stays, Not sent, to retry or edit.
   * While a reply runs or waits on a gate it can't go: it waits in the queue instead. Answers to
   * a card the running reply asked steer that reply, which goes on with them, where the host keeps
   * the conversation.
   */
  async #sendOut(
    id: string,
    draft: UserTurnDraft,
    options: { walkAway?: boolean; now?: boolean } = {},
  ): Promise<void> {
    const { iface } = this.#options;
    const others = this.#state.outgoing.filter((m) => m.id !== id);
    if (!iface) return;
    // why: Send now has stopped what ran already; a reply stopped elsewhere may still read as running until it lets go.
    if (!options.now && (this.#busy || (this.#state.phase !== 'idle' && !options.walkAway))) {
      this.#set({ outgoing: others });
      // why: Only a host that keeps the conversation holds the card to check answers against.
      const steers = draft.answers && keepsConversation(iface) && this.#steerTarget();
      const kind = steers ? 'steer' : 'queue';
      await this.pend(createComposerPendingMessage({ kind, draft, id }));
      return;
    }
    const kept = this.#state.outgoing.find((m) => m.id === id);
    const sending: OutgoingMessage = {
      id,
      draft,
      at: Date.now(),
      blocks: kept?.blocks ?? [],
      status: 'sending',
    };
    // why: A retried message is sent now, so it goes last, where the host's copy will land.
    this.#keptSending.delete(id);
    this.#set({ outgoing: [...others, sending] });
    if (sending.blocks.length === 0) void this.#drawOutgoing(iface, id, draft);
    await this.#runTurn(
      ({ view, transport, scope, signal }) =>
        streamInterfaceDraftTurn({
          iface,
          transport,
          session: this.#state.session,
          draft,
          refText: this.#options.refText,
          signal,
          scope,
          view,
          transcript: this.#state.blocks,
          walkAway: options.walkAway === true,
          onUserBlocks: (blocks, own) =>
            this.#posted(blocks, own, {
              streamBlocks: [],
              outgoing: this.#state.outgoing.filter((m) => m.id !== id),
            }),
        }),
      { turn: true, message: { id, draft } },
    );
  }

  /** Draws an outgoing message that has no blocks yet, as the host will. */
  async #drawOutgoing(
    iface: ComposerProfileInterface,
    id: string,
    draft: UserTurnDraft,
  ): Promise<void> {
    const blocks = await userBlocksOfDraft(iface, draft, this.#options.refText);
    this.#set({
      outgoing: this.#state.outgoing.map((m) =>
        m.id === id && m.blocks.length === 0 ? { ...m, blocks } : m,
      ),
    });
  }

  /** Draws the Not sent messages the chat started with, once the profile is known. */
  #drawInitialNotSent(iface: ComposerProfileInterface): void {
    if (this.#drewInitial) return;
    this.#drewInitial = true;
    for (const message of this.#state.outgoing) {
      if (message.blocks.length === 0) void this.#drawOutgoing(iface, message.id, message.draft);
    }
  }

  /**
   * The ids of the messages the host shows it has: each block it drew, in the transcript or as the
   * prompt of a reply running elsewhere, names the message it saved (`sentIdOf`).
   */
  #sentIds(state: Pick<ChatState, 'blocks' | 'streamBlocks'>): ReadonlySet<string> {
    const { sentIdOf } = this.#options;
    if (!sentIdOf) return new Set();
    const drawn = [...state.blocks, ...state.streamBlocks];
    return new Set(
      drawn.flatMap((block) => {
        const id = block.host ? sentIdOf(block.host) : undefined;
        return id === undefined ? [] : [id];
      }),
    );
  }

  /**
   * What the chat started with, once it has read the conversation (or has none to read). A message
   * kept on its way when the page closed: the host's copy already took the place of any it has
   * (`unsaved`), so each one left never reached it and is Not sent. A queued message may go
   * (`#sendKeptQueue`).
   */
  #settleKept(iface: ComposerProfileInterface): void {
    this.#readAtStart = true;
    if (this.#keptSending.size === 0) return;
    const kept = this.#keptSending;
    this.#keptSending = new Set();
    const failure = turnFailure(
      // labels-exempt: internal diagnostic; the user reads session.send_interrupted
      new TheoremError('cancelled', 'the page closed while the message was on its way', {
        copy: { key: 'session.send_interrupted' },
      }),
      iface.labels,
    );
    for (const id of kept) this.#notSent(id, failure);
  }

  /**
   * The queue the chat started with sends once the chat has read the conversation and someone
   * follows it, as it would have without the reload: `#drain` sends it once the chat is idle.
   */
  #sendKeptQueue(): void {
    if (!this.#queuedAtStart || !this.#readAtStart || !this.#live) return;
    this.#queuedAtStart = false;
    this.#drainArmed = true;
  }

  /**
   * The message `id` never reached the host: it stays in the transcript, Not sent, with why.
   * False when it is not on its way: the host has it, or it was never sent from here.
   */
  #notSent(id: string, failure: ClientFailure): boolean {
    const message = this.#state.outgoing.find((m) => m.id === id);
    if (message?.status !== 'sending') return false;
    const marked: OutgoingMessage = {
      id,
      draft: message.draft,
      at: message.at,
      blocks: message.blocks,
      status: 'not_sent',
      failure: failureFields(failure),
    };
    this.#set({ outgoing: this.#state.outgoing.map((m) => (m.id === id ? marked : m)) });
    return true;
  }

  /** The gate on the reply still running that no answer is on its way to. */
  #drawnGate(): GateReference | undefined {
    const { streamBlocks, answering } = this.#state;
    for (const block of streamBlocks) {
      if (block.kind !== 'tool' || block.tool.state?.phase !== 'gate') continue;
      const { callId, operationId } = block.tool;
      if (operationId && callId !== answering?.callId) return { callId, operationId };
    }
    return undefined;
  }

  async #answerGate(resolution: ToolGateResolution): Promise<void> {
    // why: Set once this answer shows on its gate (not while another's does), and cleared once it has ended.
    let started = false;
    // why: A gate draws while its reply streams, but what waits is only settled when that run ends.
    const running = this.#state.phase === 'gated' ? null : this.#run;
    if (running) {
      const gate = this.#drawnGate();
      if (!gate || resolution.action === 'page') return;
      started = true;
      this.#set({ answering: { ...gate, action: resolution.action } });
      await running;
      // invariant: An answer goes only to the gate it was given on.
      if (this.#state.session.gatedTool?.operationId !== gate.operationId) {
        this.#set({ answering: null });
        return;
      }
    }
    try {
      await this.#runTurn(({ iface, view, transport, scope }) => {
        started = true;
        const { session } = this.#state;
        // why: A person's answer shows on its gate while it settles; the page's has no gate to show on.
        if (session.gatedTool && resolution.action !== 'page') {
          this.#set({
            answering: {
              callId: session.gatedTool.callId,
              operationId: issuedOperationId(session.gatedTool),
              action: resolution.action,
            },
          });
        }
        return resumeInterfaceTool({ iface, transport, session, scope, resolution, view });
      });
    } finally {
      if (started) this.#set({ answering: null });
    }
  }

  /**
   * The transport each run uses: the page's tools answer their calls, each turn carries the
   * page's options and context as they are when it is sent, and each line lands the steers it
   * reports, moves the message's delivery on, and hands the chat the conversation's new ref
   * (so a page that reloads mid-reply keeps the posted message).
   */
  #runTransport(): TheoremTransport {
    const { transport, pageTools } = this.#options;
    const base = withPageToolDispatch(transport, pageTools);
    const tap =
      (onLine: ChatLineSink): ChatLineSink =>
      (line) => {
        this.#took(line);
        if (line.type === 'conversation' && line.opened) this.#opened(line.opened, onLine);
        onLine(this.#undrawn(line));
      };
    return {
      ...base,
      turn: (request, onLine, signal) => base.turn(this.#withValues(request), tap(onLine), signal),
      invoke: (request, onLine, signal) => base.invoke(request, tap(onLine), signal),
      ...(base.wake
        ? {
            wake: (request, onLine, signal) =>
              base.wake?.(this.#wakeValues(request), tap(onLine), signal) ?? Promise.resolve(),
          }
        : {}),
    };
  }

  /** A wake carries the option picks and context a message would. */
  #wakeValues(request: TheoremWakeRequest): TheoremWakeRequest {
    const { iface, options: fixed, context } = this.#options;
    const options = picksOf(iface, fixed, this.#picked).values;
    if (options === undefined && context === undefined) return request;
    return {
      ...request,
      input: {
        ...(options === undefined ? {} : { options }),
        ...(context === undefined ? {} : { context }),
      },
    };
  }

  #withValues(request: TheoremTurnRequest): TheoremTurnRequest {
    const { iface, options: fixed, context, stated } = this.#options;
    const options = picksOf(iface, fixed, this.#picked).values;
    if (options === undefined && context === undefined && stated === undefined) return request;
    return {
      ...request,
      ...(stated === undefined ? {} : { stated }),
      input: {
        ...request.input,
        ...(options === undefined ? {} : { options }),
        ...(context === undefined ? {} : { context }),
      },
    };
  }

  /** One line of a run's stream, before the run folds it. */
  #took(line: ChatLine): void {
    if (line.type === 'stage' && line.injected?.length) {
      for (const { id } of line.injected) this.#read.add(id);
      this.#set({ pendingMessages: removeLandedSteers(this.#state.pendingMessages, line) });
    }
    const reached = deliveryOf(line);
    const delivery = this.#delivery;
    if (
      delivery &&
      reached &&
      DELIVERY_ORDER.indexOf(reached) > DELIVERY_ORDER.indexOf(delivery.status)
    ) {
      this.#setDelivery({ status: reached });
    }
    if (line.type === 'conversation') {
      this.#adopt(line.ref);
      if (line.landsAs) this.#savedAs = line.landsAs;
      return;
    }
    this.#streamed = true;
    this.#options.onTurnEvent?.(line);
  }

  /**
   * A reply opened with messages the host saved before: they leave the pending list and join the
   * transcript where the reply reads them. That is before the message this run posted, when the
   * reply has streamed nothing.
   */
  #opened(ids: readonly string[], onLine: ChatLineSink): void {
    const { iface } = this.#options;
    this.#openedWith = ids;
    const { landed, remaining } = takeSavedComposerPending(this.#state.pendingMessages, ids);
    if (!iface || landed.length === 0) return;
    this.#openedSaved = landed;
    this.#set({ pendingMessages: remaining });
    const read: ClientTurnEvent = {
      type: 'stage',
      stage: 'pre_turn',
      injected: landed.map((m) => ({
        id: m.id,
        messages: userDraftToSteerInject(m.draft),
        ...(m.draft.parts ? { userParts: m.draft.parts } : {}),
      })),
    };
    if (this.#streamed || this.#ownPosted === 0) {
      onLine(read);
      return;
    }
    const at = this.#state.blocks.length - this.#ownPosted;
    this.#set({
      blocks: [
        ...this.#state.blocks.slice(0, at),
        ...foldAssistantTurn(iface, [read]),
        ...this.#state.blocks.slice(at),
      ],
    });
  }

  /** The line without the injects `#opened` drew: a message is drawn once, though two lines name it. */
  #undrawn(line: ChatLine): ChatLine {
    if (line.type !== 'stage' || !line.injected || this.#openedSaved.length === 0) return line;
    const drawn = new Set(this.#openedSaved.flatMap(({ saved }) => saved?.landsAs ?? []));
    const { injected, ...stage } = line;
    const left = injected.filter(({ id }) => !drawn.has(id));
    return left.length > 0 ? { ...stage, injected: left } : stage;
  }

  #streamFrame(partial: TranscriptBlock[], thinking: boolean): void {
    this.#frameBlocks = { streamBlocks: partial, thinking };
    if (this.#frame) return;
    // why: A stream can carry many lines a frame; the chat draws the latest once per frame.
    this.#frame = nextFrame(() => {
      this.#frame = null;
      const next = this.#frameBlocks;
      this.#frameBlocks = null;
      if (next) this.#set(next);
    });
  }

  /**
   * Runs one stream into the transcript: live partials while it streams, then what the run left
   * (or its failure) and the queue's next step. Does nothing while another run is in flight.
   */
  async #runTurn(
    run: (context: RunContext) => Promise<RunOutcome>,
    options: RunOptions = {},
  ): Promise<void> {
    const { iface } = this.#options;
    if (!iface || this.#busy) return;
    this.#live = true;
    const { message } = options;
    const abort = options.turn ? new AbortController() : null;
    const turnId = options.turn ? newId() : undefined;
    this.#busy = true;
    this.#runs++;
    const nth = this.#runs;
    this.#abort = abort;
    this.#turnId = turnId ?? null;
    this.#stopped = false;
    this.#drainArmed = false;
    this.#savedAs = null;
    this.#openedWith = [];
    this.#openedSaved = [];
    this.#read = new Set();
    if (!options.wake) this.#wokeFor = [];
    this.#ownPosted = 0;
    this.#streamed = false;
    this.#lost = null;
    this.#unread = null;
    this.#readReached();
    // why: A message streams once it posts, so the previous reply never shows as streaming before it.
    // A wake shows only once the host's reply begins; one with nothing to wake for shows nothing.
    if (!options.wake) this.#set({ failure: null, ...(message ? {} : { streaming: true }) });
    const start: RunStart = {
      blocks: this.#state.blocks,
      streamBlocks: this.#state.streamBlocks,
      lastHosted: this.#hosted[this.#state.blocks.length - 1]?.id,
      gate: this.#state.session.gatedTool?.callId,
    };
    // why: A run that answers a gate continues its reply; any other starts one.
    if (!this.#state.session.gatedTool) this.#replyWorkedMs = 0;
    const startedAt = Date.now();
    let marked = false;
    let over = false;
    const endRun = () => {
      if (!over) this.#endRun();
      over = true;
    };
    // invariant: The next run may start while this one reads the conversation; then the queue, and what can stop, are that run's.
    const runEnded = (drain: boolean) => {
      if (this.#runs === nth) this.#runEnded(drain);
    };

    const done = (async () => {
      try {
        const outcome = await run({
          iface,
          transport: this.#runTransport(),
          scope: { conversation: this.#conversation, turnId, id: message?.id },
          signal: abort?.signal,
          view: {
            blocks: (partial, thinking) => this.#streamFrame(partial, thinking),
            // why: The reply goes on; the composer names what it left out.
            skipped: (error) => this.#set({ failure: clientFailure(error, iface.labels) }),
          },
        });
        const endedAt = Date.now();
        this.#replyWorkedMs += endedAt - startedAt;
        endRun();

        // why: A message the host never took says why on itself, not in the composer.
        marked =
          message !== undefined &&
          !outcome.posted &&
          this.#notSent(message.id, outcome.failure ?? unpostedFailure(iface));
        let failed = outcome.failure !== undefined;
        let waits: boolean;
        if (keepsConversation(iface)) {
          ({ waits, failed } = await this.#settleHosted(outcome, start, options, marked));
        } else if (marked) {
          waits = this.#state.session.gatedTool !== null;
        } else {
          waits = this.#settleLocal(iface, outcome, { workedMs: this.#replyWorkedMs, endedAt });
        }
        runEnded(!failed && !waits && !this.#stopped);
      } catch (err) {
        // why: The run left no view to draw; the composer says so, and the chat stays as it stood.
        // A message it never posted says so on itself, once.
        endRun();
        const failure = turnFailure(err, iface.labels);
        if (!marked && !(message && this.#notSent(message.id, failure)))
          this.#showRunFailure(failure, start);
        runEnded(false);
      }
    })();
    this.#run = done;
    await done;
    if (this.#run === done) this.#run = null;
  }

  /** The run is over: nothing streams, and nothing can stop or steer it. */
  #endRun(): void {
    this.#frame?.();
    this.#frame = null;
    this.#frameBlocks = null;
    this.#busy = false;
    this.#abort = null;
    this.#turnId = null;
    this.#set({ streaming: false, thinking: false });
  }

  /** Steers the reply never took wait at the front of the queue; the queue sends on when `drain`. */
  #runEnded(drain: boolean): void {
    this.#drainArmed = drain;
    this.#set({ pendingMessages: this.#steersToQueue() });
  }

  /** The pending messages with each steer no reply took at the front of the queue, but for a steer whose request is out. */
  #steersToQueue(): ComposerPendingMessage[] {
    const out = this.#state.pendingMessages.filter((m) => this.#steering.has(m.id));
    const rest = this.#state.pendingMessages.filter((m) => !this.#steering.has(m.id));
    return orderComposerPendingMessages([...out, ...convertSteersToFrontQueued(rest)]);
  }

  /**
   * A host that keeps the conversation is the truth: the chat draws it again from its ref, even
   * after a message that never posted (a walk can settle calls before it fails). A failure shows
   * in the composer unless the host's transcript closed on it, or holds the whole of a reply
   * whose connection this page lost. Returns whether the reply waits on gates, and whether it failed.
   */
  async #settleHosted(
    outcome: RunOutcome,
    start: RunStart,
    { message, wake }: RunOptions,
    /** The run's failure is already shown, on the message it never posted. */
    failureShown: boolean,
  ): Promise<{ waits: boolean; failed: boolean }> {
    const { failure } = outcome;
    if (failure) this.#setDelivery(null);
    const ref = this.#conversation;
    if (ref === undefined) {
      this.#set({ streamBlocks: start.streamBlocks });
      if (!failureShown) this.#showFailure(failure);
      return { waits: this.#state.session.gatedTool !== null, failed: failure !== undefined };
    }
    let view: ConversationView;
    let steersSaved: number;
    do {
      steersSaved = this.#steersSaved;
      view = await this.#readAfterRun(ref);
      // why: A view read before the host saved a steer may not name it, and would take it off the page.
    } while (this.#steersSaved !== steersSaved);
    const savedAs = this.#savedAs;
    if (message && savedAs && !view.transcript.some((block) => savedAs.includes(block.id))) {
      this.#keepSaved(message, savedAs);
    }
    this.#draw(view, outcome.session, outcome.events);
    // why: The page does not repeat a run that failed or was stopped, or a wake the host ran nothing for (another reply holds the conversation). The next read can wake.
    if (failure || (wake && !this.#streamed)) this.#wakeDue = false;
    const unread = this.#keepUnread(view);
    // why: A wake that did not read what it opened with would open with it again, and so on without end.
    if (wake && (unread || this.#wokeForSame())) this.#wakeDue = false;
    if (wake) this.#wokeFor = this.#openedWith;
    const since = blocksAfter(this.#hosted, start.lastHosted);
    const waits = view.paused !== undefined;
    // why: The host finished the reply whose connection dropped, and the read just drew all of it.
    if (
      !failureShown &&
      failure?.errorKind === 'network' &&
      !view.running &&
      this.#replyEnded(view, start) &&
      !since.some((b) => b.kind === 'error')
    ) {
      return { waits, failed: false };
    }
    if (!failureShown && !since.some((b) => b.kind === 'error')) {
      this.#showRunFailure(failure, start);
      this.#clearLost(view);
    }
    return { waits, failed: failure !== undefined };
  }

  /** Reads the conversation as a run ends. One that does not reach the host is tried again later. */
  async #readAfterRun(ref: string): Promise<ConversationView> {
    try {
      return await this.#options.transport.conversation({ conversation: ref });
    } catch (err) {
      if (!this.#busy && this.#conversation === ref) this.#readFailed(err);
      throw err;
    }
  }

  /**
   * Whether the reply left unread a message it opened with. A host that names what waits
   * (`waiting`) says so, and the draw put those back. Any other says only that items wait
   * (`wake`): then this puts back those that no `stage` line named, and whose id no block of the
   * conversation has.
   */
  #keepUnread(view: ConversationView): boolean {
    const { waiting } = view;
    if (waiting) return waiting.some(({ id }) => this.#openedWith.includes(id));
    if (view.wake !== true) return false;
    const read = new Set([...this.#read, ...view.transcript.map((block) => block.id)]);
    const unread = this.#openedSaved.filter(
      ({ saved }) => !saved?.landsAs.some((id) => read.has(id)),
    );
    if (unread.length === 0) return false;
    this.#set({
      pendingMessages: orderComposerPendingMessages([...this.#state.pendingMessages, ...unread]),
    });
    return true;
  }

  /** Whether this wake opened with exactly what the wake before it did. */
  #wokeForSame(): boolean {
    const before = this.#wokeFor;
    const now = this.#openedWith;
    return now.length > 0 && now.length === before.length && now.every((id) => before.includes(id));
  }

  /** The host saved the message and no reply has read it: it waits with the pending messages. */
  #keepSaved(message: SentMessage, landsAs: readonly string[]): void {
    this.#setDelivery(null);
    const waiting = createComposerPendingMessage({
      kind: 'steer',
      draft: message.draft,
      id: message.id,
    });
    this.#set({
      pendingMessages: orderComposerPendingMessages([
        ...this.#state.pendingMessages,
        { ...waiting, saved: { landsAs } },
      ]),
    });
  }

  /**
   * A stateless chat keeps the reply as the run streamed it: in the transcript once it ends
   * (closed by its failure, or by the visitor's stop), or beside it while it waits on a gate.
   * Returns whether it waits.
   */
  #settleLocal(
    iface: ComposerProfileInterface,
    outcome: RunOutcome,
    worked: { workedMs: number; endedAt: number },
  ): boolean {
    const session = this.#sessionAfter(outcome.session, outcome.events);
    const { failure } = outcome;
    const reply = stampWorked(foldAssistantTurn(iface, outcome.events), worked);
    if (session.gatedTool !== null) {
      this.#set({ session, streamBlocks: reply });
      this.#showFailure(failure);
      return true;
    }
    if (!failure) {
      this.#set({ session, streamBlocks: [], blocks: [...this.#state.blocks, ...reply] });
      return false;
    }
    this.#setDelivery(null);
    const closing = failure.aborted
      ? stampWorked(stoppedReply(reply), worked)
      : withTurnError(reply, failure.error);
    this.#set({
      session,
      streamBlocks: [],
      blocks: [...this.#state.blocks, ...closing],
      ...(failure.issues ? { issues: failure.issues } : {}),
    });
    return false;
  }
}

/** Whether the host's hold keeps `message` from sending: every message but answers to the card. */
function holds(held: ChatHold | null, message: { draft: UserTurnDraft }): boolean {
  return held !== null && message.draft.answers === undefined;
}

/**
 * A held chat's pending messages: each that waited to send (queued or steered, and not yet saved by
 * the host) is stashed, so the person sends it once the hold lifts. Answers to the card still go.
 */
function stashedForHold(
  held: ChatHold,
  messages: readonly ComposerPendingMessage[],
): ComposerPendingMessage[] {
  return orderComposerPendingMessages(
    messages.map((m) =>
      m.kind === 'stash' || m.saved || !holds(held, m) ? m : { ...m, kind: 'stash' as const },
    ),
  );
}

/** A chat for `options`. Framework-free: see `ChatController`. */
export function createChatController(options: ChatOptions): ChatController {
  return new Chat(options);
}
