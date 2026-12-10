/**
 * Where a chat's conversation lives for `createTheoremHandler`: the transcript
 * the person reads and the history the model reads next. The host owns it; the
 * browser holds only an opaque ref the store issued, and never sends history.
 *
 * A database store keys the conversation by its id. The sealed store keeps
 * nothing: its ref is the conversation itself, encrypted and signed with the
 * host's key, so the browser carries what it cannot read or change.
 *
 * @module
 */

import {
  labelText,
  type ProviderCheckpoint,
  providerCheckpointSchema,
  TheoremError,
  type TurnEvent,
  type TurnHistoryMessage,
  turnEventSchema,
  turnHistoryMessageSchema,
  z,
} from '@theoremjs/agents';
import {
  applyToolEvent,
  foldTurnEvents,
  type ToolEndBlock,
  type TranscriptBlock,
} from '@theoremjs/agents/interface';
import { type Equals, openSecret, sealSecret } from '@theoremjs/agents/kernel';
import { transcriptBlockSchema } from '../client/transcript-schema.ts';
import { type RunningReply, type StatedTurn, statedTurnSchema } from '../client/transport.ts';
import { type MemorySessionStoreOptions, memoryStoreLimits } from './session-store.ts';

/** A reply's base and the count of its events that base holds, as they stood before a compaction. */
export type UncompactedBase = { base: TurnHistoryMessage[]; baseEvents: number };

/** A reply paused on gates: its events so far, and the history it was given. */
export type PausedReply = {
  events: TurnEvent[];
  /** The history the reply was given; its events append to this when it commits. */
  base: TurnHistoryMessage[];
  /** How many of `events` `base` already holds: a compaction mid-reply moves the base. */
  baseEvents: number;
  /** The base before a compaction folded in late results this reply read; a failure goes back to it. */
  uncompacted?: UncompactedBase;
  /** How long the reply worked before it paused (ms), approval waits excluded. */
  workedMs: number;
  /** When the reply last paused (epoch ms). */
  endedAt: number;
  /** The model, effort, and stated turn the reply ran with, for the run that goes on after its gates. */
  model?: string;
  effort?: string;
  stated?: StatedTurn;
  /** The reply's id under its chat's hold, so the reply that goes on after its gates resumes what it read. */
  reply?: string;
  /** What the reply's blocks' ids start with, the same while it waits and once it commits. */
  idPrefix: string;
};

/** One conversation as the host stores it. */
export type StoredConversation = {
  version: 3;
  /**
   * The conversation's own id, kept through its rewinds. Each turn carries it as
   * `conversationId`, which its trace records as `gen_ai.conversation.id`.
   */
  id: string;
  /**
   * What the person reads, without the paused reply. Each block's id is its own in the whole
   * conversation: a page's cursor and a rewind name a block by it.
   */
  transcript: TranscriptBlock[];
  /** What the model reads on the next turn, compacted when the profile compacts. */
  history: TurnHistoryMessage[];
  providerState?: ProviderCheckpoint;
  /** The last turn's input tokens, for the compaction meter. */
  inputTokens?: number;
  /** The history's size in tokens as the last compaction measured it. */
  historyTokens?: number;
  paused?: PausedReply;
  /**
   * The cursor of the blocks this copy leaves out before `transcript`, as the store's read issued
   * it (`TranscriptWindow`). Absent when `transcript` starts the conversation. A write of this copy
   * keeps the blocks the cursor names and puts `transcript` after them.
   */
  earlier?: string;
};

/**
 * What part of the transcript a read takes. The store pages it; Theorem never counts blocks.
 * - `whole`: every block. A rewind, which rebuilds the history from the blocks it keeps.
 * - `newest`: the newest page, as the store sizes it. What a page draws first.
 * - `before`: the page before `cursor`, a cursor this store issued as `earlier`.
 * - `none`: no blocks. A reply reads the history, not the transcript, and only appends to it.
 *
 * A page never splits one reply: it starts at the conversation's start or after a `turn-done`.
 */
export type TranscriptWindow =
  | { kind: 'whole' }
  | { kind: 'newest' }
  | { kind: 'before'; cursor: string }
  | { kind: 'none' };

const pausedReply = z.object({
  events: z.array(turnEventSchema),
  base: z.array(turnHistoryMessageSchema),
  baseEvents: z.number().int().nonnegative(),
  uncompacted: z
    .object({
      base: z.array(turnHistoryMessageSchema),
      baseEvents: z.number().int().nonnegative(),
    })
    .optional(),
  workedMs: z.number().nonnegative(),
  endedAt: z.number(),
  model: z.string().optional(),
  effort: z.string().optional(),
  stated: statedTurnSchema.optional(),
  reply: z.string().min(1).optional(),
  idPrefix: z.string().min(1),
});
true satisfies Equals<z.infer<typeof pausedReply>, PausedReply>;

/** `conversation`, refused when a block id repeats in its transcript. */
function ownIds(conversation: StoredConversation): StoredConversation {
  const repeated = repeatedId(conversation.transcript);
  if (repeated === undefined) return conversation;
  // labels-exempt: internal diagnostic; the user reads error.internal
  throw new TheoremError('internal', 'a write repeats a block id the conversation holds', {
    cause: { code: 'transcript_id_repeats', id: repeated },
  });
}

/** The first block id `transcript` holds twice; undefined when each block's id is its own. */
function repeatedId(transcript: readonly TranscriptBlock[]): string | undefined {
  const seen = new Set<string>();
  for (const { id } of transcript) {
    if (seen.has(id)) return id;
    seen.add(id);
  }
  return undefined;
}

const storedConversation = z.object({
  version: z.literal(3),
  id: z.string().min(1),
  transcript: z.array(transcriptBlockSchema),
  history: z.array(turnHistoryMessageSchema),
  providerState: providerCheckpointSchema.optional(),
  inputTokens: z.number().optional(),
  historyTokens: z.number().optional(),
  paused: pausedReply.optional(),
  earlier: z.string().min(1).optional(),
});
true satisfies Equals<z.infer<typeof storedConversation>, StoredConversation>;
/** A stored conversation as a host's own store reads it back. */
export const storedConversationSchema: z.ZodType<StoredConversation> = storedConversation;
/** A conversation without its history, as a host's own store reads it back in `readState`. */
export const conversationStateSchema: z.ZodType<ConversationState> = storedConversation.omit({
  history: true,
});

/** An empty conversation: what a chat with no ref starts from. */
export function emptyConversation(): StoredConversation {
  return { version: 3, id: crypto.randomUUID(), transcript: [], history: [] };
}

/**
 * A conversation without its history: what a read that runs no reply takes (the page, a check,
 * a stop). It cannot be written back, since a write saves the history it lacks.
 */
export type ConversationState = Omit<StoredConversation, 'history'>;

/** A conversation as a read that runs no reply takes it (`TheoremConversationStore.readState`). */
export interface ConversationStateSnapshot {
  revision: string;
  conversation: ConversationState;
  /** As {@link ConversationSnapshot.running}. */
  running?: RunningReply;
}

export interface ConversationSnapshot {
  revision: string;
  conversation: StoredConversation;
  /**
   * The app's own value, worked out from the records the store read to build the history: what the
   * app's `prepare` needs of the chat beside the history (`ReplyRead`). Theorem never reads it and
   * never saves it. It hands it to the turns of the reply that this read opens: a reply that runs
   * on this read's history, or the answer to a paused call and the reply that goes on, whose
   * history is the paused reply's copy.
   */
  host?: unknown;
  /**
   * A reply that runs on the conversation now, as the app's own records say: one under a hold the
   * app keeps (`inbox`), whichever server, channel or wake runs it. Set only while that hold is
   * live. A page reads it to show the reply working, and stops and steers it by the conversation.
   * The app tells the page when the reply ends (`notifier.publish` after its save). Unset, no
   * reply runs, or the store does not know.
   */
  running?: RunningReply;
}

/**
 * How the reply a write saves ended. `committed`: it is over. `failed`: it ended with an error.
 * `stopped`: the person stopped it. `paused`: it waits on gates. `lost`: its hold no longer has
 * the conversation, so it tells nothing.
 */
export type ReplyEnd = 'committed' | 'failed' | 'stopped' | 'paused' | 'lost' | 'refused';

/**
 * What a write that saves a reply says beside the conversation. A store that keeps the app's own
 * records honours it in the same statement as the write. A write with no context saves no reply:
 * a new conversation, a posted message, a compaction, or a rewind.
 */
export type WriteContext = {
  /** The hold the reply runs under. A store that keeps the holds refuses one that lost the conversation. */
  hold?: string;
  /** The reply's id under its hold. */
  reply?: string;
  /** What the app's `beforeSave` returned as `host`. Theorem never reads it. */
  host?: unknown;
  ended: ReplyEnd;
  /** The ids of the inbox items this reply told, to mark in the same write. Empty when `ended` is `lost`. */
  told: readonly string[];
  /** The blocks this write adds to the transcript the store holds, so a store need not compare. */
  appended: readonly TranscriptBlock[];
};

/** A call a reply left running in the background, as it ended: the event its block takes. */
export type DetachedEnding = {
  operationId: string;
  tool: Extract<Extract<TurnEvent, { type: 'tool' }>['tool'], { phase: 'complete' | 'error' }>;
  /** What the call cited; absent when it cited nothing. */
  sources?: Extract<TurnEvent, { type: 'citation' }>['sources'];
};

/** What a call's end adds to a transcript: its `tool-end` block, then what it cited, if anything. */
export type ToolEndBlocks = [ToolEndBlock, ...TranscriptBlock[]];

export type ToolBlock = Extract<TranscriptBlock, { kind: 'tool' }>;
type ToolCall = ToolBlock['tool'];

/** Whether `block` is a call that detached and has no end in `transcript` yet: it reads as running. */
export function awaitsEnd(
  block: TranscriptBlock,
  transcript: readonly TranscriptBlock[],
): block is ToolBlock {
  if (block.kind !== 'tool' || block.tool.state?.phase !== 'background') return false;
  const { operationId } = block.tool;
  return !transcript.some((end) => end.kind === 'tool-end' && end.tool.operationId === operationId);
}

/** The id of the `tool-end` block of one operation, and of the citation block after it. */
const endId = (operationId: string) => `end-${operationId}`;
const citedId = (operationId: string) => `${endId(operationId)}-sources`;

/**
 * The blocks that end the call `start` left running, as `ending` ended it. A store's `end` places
 * them with `withToolEnd`.
 */
export function toolEndBlocks(start: ToolBlock, ending: DetachedEnding): ToolEndBlocks {
  const { operationId, sources } = ending;
  const cited = sources
    ? foldTurnEvents([{ type: 'citation', sources, callId: start.tool.callId }])
    : [];
  return [
    { id: endId(operationId), kind: 'tool-end', tool: applyToolEvent(start.tool, ending.tool) },
    ...cited.map((block) => ({ ...block, id: citedId(operationId) })),
  ];
}

/** When the reply a `turn-done` closes began (epoch ms), when it is stamped. */
function beganAt(done: Extract<TranscriptBlock, { kind: 'turn-done' }>): number | undefined {
  const { endedAt, workedMs } = done;
  return endedAt === undefined || workedMs === undefined ? undefined : endedAt - workedMs;
}

/**
 * The index of the first turn after the one holding `start` that began after `at`; the
 * transcript's length when none did.
 */
function laterTurn(transcript: readonly TranscriptBlock[], start: number, at: number): number {
  let from: number | undefined;
  for (const [i, block] of transcript.entries()) {
    if (i <= start || block.kind !== 'turn-done') continue;
    const began = beganAt(block);
    if (from !== undefined && began !== undefined && began > at) return from;
    from = i + 1;
  }
  return transcript.length;
}

/**
 * Where an end goes after the call at `start`: before the message that told the model of it, or
 * before the first turn that began after it ended, whichever comes first; otherwise last.
 */
function endIndex(transcript: readonly TranscriptBlock[], start: number, end: ToolCall): number {
  const { operationId = '', endedAt } = end;
  const told = transcript.findIndex(
    (block, i) =>
      i > start && block.kind === 'late-results' && block.operationIds.includes(operationId),
  );
  const later = endedAt === undefined ? transcript.length : laterTurn(transcript, start, endedAt);
  return told < 0 ? later : Math.min(told, later);
}

/** `from`, moved past the ends already standing there that ended no later than `endedAt`. */
function pastEarlierEnds(
  transcript: readonly TranscriptBlock[],
  from: number,
  endedAt: number,
): number {
  let at = from;
  for (let block = transcript[at]; block?.kind === 'tool-end'; block = transcript[at]) {
    const { operationId = '', endedAt: other = 0 } = block.tool;
    if (other > endedAt) break;
    at += transcript[at + 1]?.id === citedId(operationId) ? 2 : 1;
  }
  return at;
}

/**
 * `transcript` with `blocks` where their call ended. The same array when it holds no call of that
 * operation as it detached, or already has its end.
 */
export function withToolEnd(
  transcript: readonly TranscriptBlock[],
  blocks: ToolEndBlocks,
): readonly TranscriptBlock[] {
  const [end] = blocks;
  const start = transcript.findIndex(
    (block) => block.kind === 'tool' && block.tool.operationId === end.tool.operationId,
  );
  const call = transcript[start];
  if (!call || !awaitsEnd(call, transcript)) return transcript;
  // why: Two calls that ended between the same two turns stand in the order they ended, whatever order they are added in.
  const at = pastEarlierEnds(
    transcript,
    endIndex(transcript, start, end.tool),
    end.tool.endedAt ?? 0,
  );
  return transcript.toSpliced(at, 0, ...blocks);
}

export type ConversationWriteResult =
  | { written: true; ref: string; revision: string }
  | { written: false };

/**
 * Where conversations live. `ref` is the store's own: the handler hands it to
 * the browser and back, and never reads it. Every read and write names the
 * session, so a ref from another session opens nothing.
 */
export interface TheoremConversationStore {
  /**
   * The conversation with the part of its transcript `window` names, or undefined when this
   * session has none under `ref`. A store that does not page returns the whole transcript, with
   * no `earlier`.
   */
  read(
    sessionId: string,
    ref: string,
    window: TranscriptWindow,
  ): Promise<ConversationSnapshot | undefined>;
  /**
   * The conversation as `read` returns it, without its history: what a read that runs no reply
   * takes. A store that builds the history on each read offers it so that the page, a check or a
   * stop does not build one. Without it, Theorem reads with `read`.
   */
  readState?(
    sessionId: string,
    ref: string,
    window: TranscriptWindow,
  ): Promise<ConversationStateSnapshot | undefined>;
  /**
   * Compare and replace. A null `ref` creates a conversation; otherwise the
   * write lands only on a conversation this session can read, while its
   * stored revision is still `expectedRevision`. When `next.earlier` is set, the
   * blocks that cursor leaves out stay before `next.transcript`.
   */
  write(
    sessionId: string,
    ref: string | null,
    expectedRevision: string | null,
    next: StoredConversation,
    context?: WriteContext,
  ): Promise<ConversationWriteResult>;
  /**
   * A call a reply left running in the background ended. In whichever of the session's
   * conversations holds the call's block, the store adds a `tool-end` block, and a citation block
   * for what the call cited (`toolEndBlocks`), where the call ended (`withToolEnd`), leaves the call's block as it detached, and keeps the end when
   * a later write lacks it. It changes no revision, so a reply
   * that runs meanwhile still saves. With no such block (it was rewound away) it changes nothing.
   * A store that keeps nothing (`createSealedConversationStore`) does nothing: the page reads the
   * end from the session's record while the session keeps it (`operationRetentionMs`).
   */
  end(sessionId: string, ending: DetachedEnding): Promise<void>;
}

/** Refuses a ref the store does not know or cannot open: the browser reads `session.conversation_unknown`. */
export function unknownConversation(cause?: unknown): TheoremError {
  return new TheoremError('not_found', labelText('session.conversation_unknown'), {
    copy: { key: 'session.conversation_unknown' },
    ...(cause === undefined ? {} : { cause }),
  });
}

/** How a store that keeps the whole transcript pages it for a read. */
export type TranscriptPaging = {
  /**
   * The fewest blocks a page holds. A page grows back to the start of the reply it would split.
   * Unset, every read but `none` takes the whole transcript.
   */
  pageBlocks?: number;
};

function checkedPaging({ pageBlocks }: TranscriptPaging): number | undefined {
  if (pageBlocks === undefined || (Number.isSafeInteger(pageBlocks) && pageBlocks > 0))
    return pageBlocks;
  throw new TheoremError('config', labelText('error.config'), {
    cause: { code: 'transcript_paging_options', pageBlocks },
  });
}

/** Whether a page may start at `index`: the transcript's start, or just after a reply ended. */
function startsReply(transcript: readonly TranscriptBlock[], index: number): boolean {
  return index === 0 || transcript[index - 1]?.kind === 'turn-done';
}

/** Where the page that ends before `end` starts: the latest reply start that leaves it `size` blocks or more. */
function pageStart(transcript: readonly TranscriptBlock[], end: number, size: number): number {
  for (let at = end - size; at > 0; at -= 1) if (startsReply(transcript, at)) return at;
  return 0;
}

/** Refuses a `before` cursor the conversation does not hold: a rewind cut it away. */
function unknownCursor(cursor: string): TheoremError {
  // labels-exempt: internal diagnostic; the user reads error.request
  return new TheoremError('request', 'no transcript page before this cursor', {
    cause: { code: 'transcript_cursor_unknown', cursor },
  });
}

/**
 * `conversation`, stored whole, with the part of its transcript `window` names. Its cursor is the
 * id of the last block it leaves out before the page. With no `pageBlocks`, a page is everything
 * before where it ends.
 */
export function transcriptWindow(
  conversation: StoredConversation,
  window: TranscriptWindow,
  pageBlocks: number | undefined,
): StoredConversation {
  const { earlier: _earlier, ...whole } = conversation;
  const { transcript } = whole;
  const page = (end: number, start: number) => ({
    ...whole,
    transcript: transcript.slice(start, end),
    ...(start > 0 ? { earlier: transcript[start - 1]?.id ?? '' } : {}),
  });
  const sized = (end: number) =>
    page(end, pageBlocks === undefined ? 0 : pageStart(transcript, end, pageBlocks));
  switch (window.kind) {
    case 'whole':
      return whole;
    case 'none':
      return page(transcript.length, transcript.length);
    case 'newest':
      return sized(transcript.length);
    case 'before': {
      const through = transcript.findIndex((block) => block.id === window.cursor);
      if (through < 0) throw unknownCursor(window.cursor);
      return sized(through + 1);
    }
  }
}

/**
 * `next` as the whole conversation: the blocks `stored` holds through `next.earlier`, then
 * `next.transcript`. Undefined when `stored` no longer holds that cursor.
 */
function wholeOf(
  next: StoredConversation,
  stored: StoredConversation | undefined,
): StoredConversation | undefined {
  const { earlier, ...rest } = next;
  if (earlier === undefined) return ownIds(rest);
  const held = stored?.transcript ?? [];
  const through = held.findIndex((block) => block.id === earlier);
  if (through < 0) return undefined;
  return ownIds({ ...rest, transcript: [...held.slice(0, through + 1), ...rest.transcript] });
}

/** Conversations in process memory, until the limits it is given. For one instance. */
export function createMemoryConversationStore(
  options: Omit<MemorySessionStoreOptions, 'sessionLimits'> & TranscriptPaging = {},
): TheoremConversationStore {
  const { ttlMs, maxSessions } = memoryStoreLimits(options);
  const pageBlocks = checkedPaging(options);
  const conversations = new Map<
    string,
    { sessionId: string; snapshot: ConversationSnapshot; touched: number }
  >();
  const current = (sessionId: string, ref: string) => {
    const entry = conversations.get(ref);
    if (!entry || entry.sessionId !== sessionId) return undefined;
    if (Date.now() - entry.touched >= ttlMs) {
      conversations.delete(ref);
      return undefined;
    }
    return entry.snapshot;
  };
  const written = (
    ...[sessionId, ref, expectedRevision, next, context]: Parameters<
      TheoremConversationStore['write']
    >
  ): ConversationWriteResult => {
    // invariant: This store keeps no holds, so a reply whose hold lost the conversation writes nothing here.
    if (context?.ended === 'lost') return { written: false };
    const snapshot = ref === null ? undefined : current(sessionId, ref);
    // invariant: A ref this session cannot read takes no write, so no session overwrites another's conversation.
    if (ref !== null && snapshot === undefined) return { written: false };
    if ((snapshot?.revision ?? null) !== expectedRevision) return { written: false };
    const whole = wholeOf(storedConversation.parse(next), snapshot?.conversation);
    if (!whole) return { written: false };
    const conversation = keptEnds(whole, snapshot?.conversation);
    const key = ref ?? crypto.randomUUID();
    const revision = crypto.randomUUID();
    conversations.delete(key);
    conversations.set(key, {
      sessionId,
      snapshot: { revision, conversation: structuredClone(conversation) },
      touched: Date.now(),
    });
    while (conversations.size > maxSessions) {
      const oldest = conversations.keys().next().value;
      if (oldest === undefined) break;
      conversations.delete(oldest);
    }
    return { written: true, ref: key, revision };
  };
  return {
    read: (sessionId, ref, window) =>
      new Promise((resolve) => {
        const snapshot = current(sessionId, ref);
        resolve(
          snapshot && {
            ...structuredClone(snapshot),
            conversation: structuredClone(
              transcriptWindow(snapshot.conversation, window, pageBlocks),
            ),
          },
        );
      }),
    // why: A write that fails its check rejects, as any store's does, rather than throwing at the call.
    write: (...args) => new Promise((resolve) => resolve(written(...args))),
    end: (sessionId, ending) =>
      new Promise((resolve) => {
        for (const entry of conversations.values()) {
          if (entry.sessionId !== sessionId) continue;
          const { conversation } = entry.snapshot;
          const transcript = withEnding(conversation.transcript, ending);
          entry.snapshot = { ...entry.snapshot, conversation: { ...conversation, transcript } };
        }
        resolve();
      }),
  };
}

/** `transcript` with `ending` added for its call, when it holds that call. */
function withEnding(
  transcript: readonly TranscriptBlock[],
  ending: DetachedEnding,
): TranscriptBlock[] {
  const start = transcript.find(
    (block): block is ToolBlock =>
      block.kind === 'tool' && block.tool.operationId === ending.operationId,
  );
  // why: A call rewound away has no block, and takes no end.
  return [...(start ? withToolEnd(transcript, toolEndBlocks(start, ending)) : transcript)];
}

/** `next`, with each end `stored` holds whose call `next` still holds and has no end for. */
function keptEnds(
  next: StoredConversation,
  stored: StoredConversation | undefined,
): StoredConversation {
  let transcript: readonly TranscriptBlock[] = next.transcript;
  const held = stored?.transcript ?? [];
  for (const [i, block] of held.entries()) {
    if (block.kind !== 'tool-end') continue;
    const cited = citedId(block.tool.operationId ?? '');
    const after = held.slice(i + 1, i + 2).filter((next) => next.id === cited);
    transcript = withToolEnd(transcript, [block, ...after]);
  }
  return transcript === next.transcript ? next : { ...next, transcript: [...transcript] };
}

export type SealedConversationStoreOptions = TranscriptPaging & {
  /** Every sealing key still in use, by version: each at least 32 bytes, kept off the browser. */
  keys: Readonly<Record<number, string>>;
  /** The key that seals new writes. */
  keyVersion: number;
};

/**
 * A store for a host that keeps nothing. The ref is the conversation sealed
 * with the host's key and bound to the session: the browser carries it and
 * cannot read or change it, and it opens in no other session.
 *
 * It cannot tell an older seal from the newest, so an older seal opens: like a
 * rewind, it returns a conversation the host wrote. Its revision is the seal.
 */
export function createSealedConversationStore(
  options: SealedConversationStoreOptions,
): TheoremConversationStore {
  const sealKey = options.keys[options.keyVersion];
  if (sealKey === undefined) {
    throw new TheoremError('config', labelText('error.config'), {
      cause: { code: 'conversation_seal_key_missing', keyVersion: options.keyVersion },
    });
  }
  const pageBlocks = checkedPaging(options);
  const opened = async (sessionId: string, sealed: string) => {
    const plaintext = await openSecret({ sealed, keys: options.keys, binding: [sessionId] })
      // why: A seal that does not open is a ref this session does not own; the caller refuses it.
      .catch(() => undefined);
    if (plaintext === undefined) return undefined;
    // why: A seal of an older shape is a conversation this store no longer opens, as when its key
    // changed: the page's restore goes on from its own copy.
    return storedConversation.safeParse(JSON.parse(plaintext)).data;
  };
  return {
    async read(sessionId, ref, window) {
      const conversation = await opened(sessionId, ref);
      if (conversation === undefined) return undefined;
      return { revision: ref, conversation: transcriptWindow(conversation, window, pageBlocks) };
    },
    // why: The browser carries the conversation, so the server holds nothing to put an end on.
    end: () => Promise.resolve(),
    async write(sessionId, ref, expectedRevision, next, context) {
      // invariant: This store keeps no holds, so a reply whose hold lost the conversation writes nothing here.
      if (context?.ended === 'lost') return { written: false };
      if (ref !== expectedRevision) return { written: false };
      const parsed = storedConversation.parse(next);
      // why: A copy that leaves blocks out keeps them from the seal it was read from.
      const stored =
        parsed.earlier === undefined || ref === null ? undefined : await opened(sessionId, ref);
      const conversation = wholeOf(parsed, stored);
      if (!conversation) return { written: false };
      const sealed = await sealSecret({
        plaintext: JSON.stringify(conversation),
        key: sealKey,
        binding: [sessionId],
        keyVersion: options.keyVersion,
      });
      return { written: true, ref: sealed, revision: sealed };
    },
  };
}
