/**
 * Saved blocks as a page may read them. Each kind of block goes by the rule of the live event it
 * was folded from, so an app's `redact` keeps out of a saved conversation what it keeps out of a
 * reply. An event the rule answers with another type said nothing on the page, so its block, or
 * the part of a call it told, is left out here.
 *
 * @module
 */

import {
  mediaKindForMime,
  type Profile,
  type ToolCallEvent,
  type ToolOutputPart,
  type TurnEvent,
  turnDoneOf,
} from '@theoremjs/agents';
import {
  blockWithoutToolData,
  eventWithoutToolData,
  foldTurnEvents,
  profileShowsToolData,
  type ToolCall,
  type TranscriptBlock,
} from '@theoremjs/agents/interface';
import type { ConversationView } from '../client/transport.ts';
import type { ConversationHost } from './conversation.ts';

/** How a host's reader reads a saved block. */
export type BlockReader = Pick<ConversationHost, 'forReader' | 'hostForReader'>;

type EventOf<K extends TurnEvent['type']> = Extract<TurnEvent, { type: K }>;
type BlockOf<K extends TranscriptBlock['kind']> = TranscriptBlock & { kind: K };
type CallState = NonNullable<ToolCall['state']>;
type CallRequest = Extract<ToolCallEvent, { phase?: undefined }>;
type PhaseOf<P extends ToolCallEvent['phase']> = Extract<ToolCallEvent, { phase: P }>;

/** The reader's copy of `event`; none when the app's rule answers with another type. */
function ruled<K extends TurnEvent['type']>(
  host: BlockReader,
  event: EventOf<K>,
): EventOf<K> | undefined {
  const read = host.forReader(event);
  return read.type === event.type ? (read as EventOf<K>) : undefined;
}

/** `ruled` for one phase of a call; none when the answer is not that phase of that call. */
function ruledPhase<T extends ToolCallEvent>(host: BlockReader, tool: T): T | undefined {
  const read = ruled<'tool'>(host, { type: 'tool', tool })?.tool;
  const same =
    read?.phase === tool.phase && read?.callId === tool.callId && read?.name === tool.name;
  return same ? (read as T) : undefined;
}

/** What the model asked for: a call still being written reads as its draft event, any other as made. */
function readerRequest(host: BlockReader, call: ToolCall): ToolCall | undefined {
  const { name, callId, draft } = call;
  if (draft !== undefined) {
    const read = ruled<'tool_draft'>(host, { type: 'tool_draft', name, callId, text: draft });
    return read && { name, callId, arguments: {}, draft: read.text };
  }
  const { operationId, activity, access, reasoning, stepId, renders } = call;
  const read = ruledPhase<CallRequest>(host, {
    name,
    callId,
    arguments: call.arguments,
    ...(operationId === undefined ? {} : { operationId }),
    ...(activity === undefined ? {} : { activity }),
    ...(access === undefined ? {} : { access }),
    ...(reasoning === undefined ? {} : { reasoning }),
    ...(stepId === undefined ? {} : { stepId }),
    ...(renders === undefined ? {} : { renders }),
  });
  if (!read) return undefined;
  const { phase: _made, stepCallCount: _count, ...made } = read;
  return made;
}

/** What a call's `running` event told: the input it ran with, and its words, which replace the request's. */
function readerRun(
  host: BlockReader,
  call: ToolCall,
): Pick<ToolCall, 'edited' | 'activity' | 'access'> {
  const { name, callId, edited, activity, access, startedAt } = call;
  if (startedAt === undefined && edited === undefined) return {};
  const read = ruledPhase<PhaseOf<'running'>>(host, {
    phase: 'running',
    name,
    callId,
    at: startedAt ?? 0,
    ...(edited === undefined ? {} : { edited }),
    ...(activity === undefined ? {} : { activity }),
    ...(access === undefined ? {} : { access }),
  });
  return {
    ...(read?.edited === undefined ? {} : { edited: read.edited }),
    activity: read?.activity,
    access: read?.access,
  };
}

/** The words for a call that is over, by the event that ended it. */
function readerActivityPast(host: BlockReader, call: ToolCall): Pick<ToolCall, 'activityPast'> {
  const { name, callId, activityPast, state } = call;
  if (activityPast === undefined) return {};
  const ended =
    state?.phase === 'complete' || state?.phase === 'error'
      ? // why: An end the host set has the fields of the phase it names.
        (state as PhaseOf<'complete' | 'error'>)
      : // why: A call run again keeps the words of its last end, which its state no longer holds.
        { phase: 'complete' as const, name, callId, at: call.endedAt ?? 0, output: undefined };
  const read = ruledPhase<PhaseOf<'complete' | 'error'>>(host, { ...ended, activityPast });
  return read?.activityPast === undefined ? {} : { activityPast: read.activityPast };
}

/** What a tool wrote while it ran, by its `draft` event. */
function readerOutputDraft(host: BlockReader, call: ToolCall): Pick<ToolCall, 'outputDraft'> {
  const { name, callId, outputDraft: text } = call;
  if (text === undefined) return {};
  const at = call.startedAt ?? 0;
  const read = ruledPhase<PhaseOf<'draft'>>(host, { phase: 'draft', name, callId, at, text });
  return read ? { outputDraft: read.text } : {};
}

/** When a call went on in the background, by its `background` event. */
function readerDetached(host: BlockReader, call: ToolCall): Pick<ToolCall, 'detached'> {
  const { name, callId, detached } = call;
  if (!detached) return {};
  const { at, readBack } = detached;
  const read = ruledPhase<PhaseOf<'background'>>(host, {
    phase: 'background',
    name,
    callId,
    at,
    readBack: readBack ?? '',
  });
  if (!read) return {};
  return { detached: readBack === undefined ? { at } : { at, readBack: read.readBack } };
}

/** The service a call signed in to, by the `gate` event that asked for it. */
function readerSignedIn(host: BlockReader, call: ToolCall): Pick<ToolCall, 'signedIn'> {
  const { name, callId, signedIn } = call;
  if (!signedIn) return {};
  const { service, slot, at } = signedIn;
  const read = ruledPhase<PhaseOf<'gate'>>(host, {
    phase: 'gate',
    name,
    callId,
    at,
    gate: {
      kind: 'auth',
      tool: name,
      authChallenge: { service, slot, authType: 'oauth2', message: service },
    },
  });
  if (read?.gate.kind !== 'auth') return {};
  const { authChallenge } = read.gate;
  return { signedIn: { service: authChallenge.service, slot: authChallenge.slot, at } };
}

/**
 * How the reader reads a step of `call`: live, a step's event rides in its call's `progress`, so the
 * rule reads both, and a step whose progress is held back is not shown.
 */
function stepReader(host: BlockReader, call: ToolCall): BlockReader {
  const { name, callId, startedAt: at = 0 } = call;
  return {
    ...host,
    forReader: (event) => {
      // why: A saved step keeps no word of who made it, so it reads as one of its call's own agent.
      const data = { agent: name, event };
      const read = ruledPhase<PhaseOf<'progress'>>(host, {
        phase: 'progress',
        name,
        callId,
        at,
        data,
      });
      const told = read?.data as Partial<typeof data> | null | undefined;
      return told?.event ?? { type: 'thinking' };
    },
  };
}

/**
 * A saved call as the host's reader reads it: the call as made, each thing its run told, where it
 * stands, and its agent's own calls. None when the reader never saw it made, or saw no word of
 * where it stands: a call with no state draws as one still running.
 */
function readerCall(host: BlockReader, call: ToolCall): ToolCall | undefined {
  const made = readerRequest(host, call);
  if (!made) return undefined;
  // why: A state the host set has the fields of the phase it names that `forClient` reads. A
  // failure saved without the profile's wording gets that wording here.
  const state =
    call.state && (ruledPhase(host, call.state as ToolCallEvent) as CallState | undefined);
  if (call.state && !state) return undefined;
  const { startedAt, endedAt, steps } = call;
  const ofStep = stepReader(host, call);
  const { activity, access, ...rest } = { ...made, ...readerRun(host, call) };
  return {
    ...rest,
    ...(activity === undefined ? {} : { activity }),
    ...(access === undefined ? {} : { access }),
    ...readerActivityPast(host, call),
    ...readerOutputDraft(host, call),
    ...(state ? { state } : {}),
    ...(startedAt === undefined ? {} : { startedAt }),
    ...(endedAt === undefined ? {} : { endedAt }),
    ...readerDetached(host, call),
    ...(steps ? { steps: steps.flatMap((step) => readerCall(ofStep, step) ?? []) } : {}),
    ...readerSignedIn(host, call),
  };
}

/**
 * The call that returned a saved file, and the file as that call's `complete` event held it. A file
 * no saved call returned, such as one the app saved, reads as one of a call with no name.
 */
function toolPartOf(
  block: BlockOf<'media'>,
  before: readonly TranscriptBlock[],
): { ended: PhaseOf<'complete'>; part: ToolOutputPart } {
  const calls = before.flatMap((one) =>
    (one.kind === 'tool' || one.kind === 'tool-end') && one.tool.state?.phase === 'complete'
      ? [one.tool.state as PhaseOf<'complete'>]
      : [],
  );
  const { mimeType, data, uri, type, sent, description, metadata } = block;
  const words = {
    ...(description === undefined ? {} : { description }),
    ...(metadata === undefined ? {} : { metadata }),
  };
  for (const ended of calls.reverse()) {
    const part = ended.parts?.find(
      (one) =>
        one.type !== 'text' &&
        one.mimeType === block.mimeType &&
        ('data' in one ? one.data === block.data : one.uri === block.uri),
    );
    if (part) return { ended, part: { ...part, ...words } };
  }
  // why: A page may start after the call, so the rule reads the file with no name for its tool.
  const part = {
    type: type ?? mediaKindForMime(mimeType) ?? 'document',
    mimeType,
    ...(data === undefined ? { uri: uri ?? '' } : { data }),
    ...(data !== undefined && sent ? { sent } : {}),
    ...words,
  } as ToolOutputPart;
  return { ended: { phase: 'complete', name: '', callId: '', at: 0, output: undefined }, part };
}

/** A saved file: the bytes a model made by their `media` event, any other by a call's `complete`. */
function readerMedia(
  host: BlockReader,
  saved: BlockOf<'media'>,
  before: () => readonly TranscriptBlock[],
): TranscriptBlock | undefined {
  let block = saved;
  if (!block.fromTool && block.data !== undefined) {
    const { mimeType, data } = block;
    const read = ruled<'media'>(host, { type: 'media', media: { mimeType, data } });
    if (!read) return undefined;
    block = { ...block, ...read.media };
    // why: A `media` event says no words of a file, so words the app saved go by the rule below.
    if (block.description === undefined && block.metadata === undefined) return block;
  }
  const { ended, part } = toolPartOf(block, before());
  const [file] = ruledPhase(host, { ...ended, parts: [part] })?.parts ?? [];
  if (!file || file.type === 'text') return undefined;
  const { description: _described, metadata: _noted, ...own } = block;
  // why: A part with bytes has no `description` of its own, but the words the app saved ride on it.
  const { description }: { mimeType: string; description?: string } = file;
  return {
    ...own,
    mimeType: file.mimeType,
    ...('data' in file ? { data: file.data } : block.uri === undefined ? {} : { uri: file.uri }),
    ...(description === undefined ? {} : { description }),
    ...(file.metadata === undefined ? {} : { metadata: file.metadata }),
  };
}

/** How a saved reply ended, by its `done` event. */
function readerTurnDone(
  host: BlockReader,
  block: BlockOf<'turn-done'>,
): TranscriptBlock | undefined {
  const { stop, tokens, interactionId, compaction, ...rest } = block;
  const read = ruled<'done'>(
    host,
    turnDoneOf(
      {
        stop: stop ?? { kind: 'completed' },
        ...(tokens ? { tokens } : {}),
        ...(interactionId === undefined ? {} : { interactionId }),
        // why: A saved reply keeps only that its history was due for compaction, not the counts.
        ...(compaction
          ? {
              compaction: {
                needed: true,
                meter: 'history',
                tokens: 0,
                unknownMedia: 0,
                history: [],
              },
            }
          : {}),
      },
      { builtins: [], gated: [], visible: [], executable: [], wire: [] },
    ),
  );
  if (!read) return undefined;
  return {
    ...rest,
    ...(stop ? { stop: read.stop } : {}),
    ...(read.tokens ? { tokens: read.tokens } : {}),
    ...(read.interactionId === undefined ? {} : { interactionId: read.interactionId }),
    ...(compaction === undefined ? {} : { compaction: read.compaction !== undefined }),
  };
}

/** The structured reply, by its event; one cut short, by the event of its text so far. */
function readerStructured(
  host: BlockReader,
  block: BlockOf<'structured'>,
): TranscriptBlock | undefined {
  if (block.draft === undefined) {
    const read = ruled<'structured'>(host, { type: 'structured', structured: block.value });
    return read && { ...block, value: read.structured };
  }
  const read = ruled<'structured_draft'>(host, { type: 'structured_draft', text: block.draft });
  const [shown] = read ? foldTurnEvents([read]) : [];
  return shown?.kind === 'structured'
    ? { ...block, value: shown.value, draft: shown.draft }
    : undefined;
}

/** What a tool made for the person, by its own event. */
function readerRenderable(
  host: BlockReader,
  block: BlockOf<'client-renderable'>,
): TranscriptBlock | undefined {
  const { name, callId, content } = block;
  if (!content) return undefined;
  const read = ruled<'client_renderable'>(host, {
    type: 'client_renderable',
    name,
    callId,
    content,
  });
  return read && { ...block, content: read.content };
}

/** The sources of a reply, by their event. */
function readerCitation(
  host: BlockReader,
  block: BlockOf<'citation'>,
): TranscriptBlock | undefined {
  const { callId, sources, ...rest } = block;
  const read = ruled<'citation'>(host, {
    type: 'citation',
    sources,
    ...(callId === undefined ? {} : { callId }),
  });
  if (!read) return undefined;
  return {
    ...rest,
    sources: read.sources,
    ...(read.callId === undefined ? {} : { callId: read.callId }),
  };
}

/** Results that came after their turn, by their event. */
function readerLateResults(
  host: BlockReader,
  block: BlockOf<'late-results'>,
): TranscriptBlock | undefined {
  const { text, operationIds, inReply } = block;
  const read = ruled<'late_results'>(host, {
    type: 'late_results',
    text,
    operationIds,
    inReply,
    // why: A saved block keeps what came back, not where in the turn it was read.
    stage: 'pre_turn',
    step: 0,
  });
  return read && { ...block, text: read.text, operationIds: read.operationIds };
}

/** The notice that a reply went on, by the event that sent it again. */
function readerResumed(host: BlockReader, block: BlockOf<'resumed'>): TranscriptBlock | undefined {
  const read = ruled<'resend'>(host, {
    type: 'resend',
    reply: 'continued',
    // why: A saved notice does not keep why the reply was sent again.
    stop: { kind: 'completed' },
    notice: block.message,
  });
  return read?.notice ? { ...block, message: read.notice } : undefined;
}

/** A failed reply's words, by its event. */
function readerError(host: BlockReader, block: BlockOf<'error'>): TranscriptBlock | undefined {
  // why: A saved failure keeps its words, not its kind.
  const event = { type: 'error', errorKind: 'internal', error: block.message } as const;
  const read = ruled<'error'>(host, event);
  return read?.error ? { ...block, message: read.error } : undefined;
}

/** A saved call's block, with the call as `readerCall` reads it. */
function readerToolBlock(
  host: BlockReader,
  block: BlockOf<'tool' | 'tool-end'>,
): TranscriptBlock | undefined {
  const tool = readerCall(host, block.tool);
  return tool && { ...block, tool };
}

/** The model's words, its thinking, and what came beside them, each by the event of its own name. */
function readerSaid(
  host: BlockReader,
  block: BlockOf<'text' | 'thought' | 'grounding' | 'evidence' | 'guardrail'>,
): TranscriptBlock | undefined {
  const { id: _id, kind, host: _values, ...said } = block;
  const read = host.forReader({ type: kind, ...said } as TurnEvent);
  if (read.type !== kind) return undefined;
  const { type: _type, ...shown } = read;
  return { ...block, ...shown } as TranscriptBlock;
}

/** What a saved block says, as the host's reader reads it. `before`: the blocks ahead of it. */
function readerContent(
  host: BlockReader,
  block: TranscriptBlock,
  before: () => readonly TranscriptBlock[],
): TranscriptBlock | undefined {
  switch (block.kind) {
    // why: The person's own words and files; no event told them.
    case 'user-text':
    case 'user-attachment':
    case 'user-voice':
      return block;
    case 'text':
    case 'thought':
    case 'grounding':
    case 'evidence':
    case 'guardrail':
      return readerSaid(host, block);
    case 'tool':
    case 'tool-end':
      return readerToolBlock(host, block);
    case 'client-renderable':
      return readerRenderable(host, block);
    case 'structured':
      return readerStructured(host, block);
    case 'media':
      return readerMedia(host, block, before);
    case 'citation':
      return readerCitation(host, block);
    case 'late-results':
      return readerLateResults(host, block);
    case 'resumed':
      return readerResumed(host, block);
    case 'error':
      return readerError(host, block);
    case 'turn-done':
      return readerTurnDone(host, block);
  }
}

/**
 * Saved blocks as the host's reader reads them. The store keeps the whole blocks: history replays
 * a call with the thinking it was made with, and a save writes the app's own values back.
 */
export function readerBlocks(
  host: BlockReader,
  blocks: readonly TranscriptBlock[],
): TranscriptBlock[] {
  return blocks.flatMap((block, index) => {
    const read = readerContent(host, block, () => blocks.slice(0, index));
    if (read?.host === undefined) return read ?? [];
    const { host: values, ...rest } = read;
    const shown = host.hostForReader(values);
    return shown === undefined ? rest : { ...rest, host: shown };
  });
}

/** Blocks as the page may have them: under `tools.showData: false`, none of a tool call's data. */
export function shownBlocks(
  profile: Profile,
  blocks: readonly TranscriptBlock[],
): TranscriptBlock[] {
  return profileShowsToolData(profile)
    ? [...blocks]
    : blocks.flatMap((block) => blockWithoutToolData(block) ?? []);
}

/** The conversation as the page may have it, by `shownBlocks`' rule. */
export function shownView(profile: Profile, view: ConversationView): ConversationView {
  if (profileShowsToolData(profile)) return view;
  const { paused, running, waiting, ...rest } = view;
  return {
    ...rest,
    transcript: shownBlocks(profile, view.transcript),
    ...(running ? { running: { ...running, prompt: shownBlocks(profile, running.prompt) } } : {}),
    ...(waiting
      ? { waiting: waiting.map(({ id, blocks }) => ({ id, blocks: shownBlocks(profile, blocks) })) }
      : {}),
    ...(paused
      ? {
          paused: {
            events: paused.events.flatMap((event) => eventWithoutToolData(event) ?? []),
            blocks: shownBlocks(profile, paused.blocks),
          },
        }
      : {}),
  };
}
