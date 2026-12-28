import type { ErrorKind, LabelOverrides } from '@theoremjs/agents';
import type { ComposerPendingMessage, TranscriptBlock } from '@theoremjs/agents/interface';
import { stopText } from '@theoremjs/agents/interface';
import { type JsonObject, sameShape } from '@theoremjs/agents/kernel';
import {
  type AnsweringGate,
  assistantTurnTiming,
  type ComposeAssistantTurnOptions,
  hostTimes,
  isEditable,
  type MessageDelivery,
  type OutgoingMessage,
  pendingPromptOf,
  promptReplyKey,
  promptTime,
  type StepLayout,
  type TranscriptTurnGroup,
  type TurnClock,
} from '@theoremjs/web/client';
import { DEFAULT_TOOL_LABEL_CASE, type LabelText, type ToolLabelCase } from './labels.ts';
import {
  type AssistantRow,
  assistantRow,
  type NameAppears,
  type ReplyOptions,
  type ReplySeed,
  type TurnNotice,
  turnNotice,
} from './reply-rows.ts';
import type { ToolMediaShown } from './tool-media-shown.ts';
import { type AskedCards, answersOf, askedCards, endedCalls } from './transcript-calls.ts';
import { transcriptBlockCopyText } from './transcript-copy-text.ts';

/** A labelled line above the turn it names. */
export type DividerRow = { kind: 'divider'; key: string; label: string };

/** Pictures the person sent together, which share one viewer. */
export type SentPicturesPart = {
  kind: 'pictures';
  key: string;
  blocks: Extract<TranscriptBlock, { kind: 'user-attachment' | 'user-voice' }>[];
};

/** Any other block of a sent message: its words, a file, or a voice note. */
export type SentBlockPart = { kind: 'block'; key: string; block: TranscriptBlock };

/** One row of a message the person sent. */
export type SentPart = SentPicturesPart | SentBlockPart;

/** A message the host never took: its id, why, and whether Edit can put it back in the composer. */
export type NotSentNotice = { id: string; reason: string; isEditable: boolean };

/** A message the person sent, decided. */
export type UserRow = {
  kind: 'user';
  key: string;
  /** When it was said, for its time. */
  at: number;
  parts: SentPart[];
  /** Whether its details sit in its last bubble; else they sit under the message. */
  hasDetailsInBubble: boolean;
  /** How far it has got. It shows unless `notice` or `notSent` is set. */
  status?: MessageDelivery;
  /** Why its turn failed or stopped before any reply. */
  notice?: TurnNotice;
  notSent?: NotSentNotice;
  /** Every block of the message, and the `host` values of those that have one. */
  blocks: readonly TranscriptBlock[];
  host: readonly JsonObject[];
  /** Whether it is the transcript's last message. */
  isNewest: boolean;
  /** What its copy button copies. */
  copyText: string;
};

/** One row of the transcript. */
export type TranscriptRow = DividerRow | UserRow | AssistantRow;

/** What {@link transcriptRows} reads; the options are the props of `ChatTranscript`. */
export type TranscriptRowsArgs = {
  t: LabelText;
  blocks: readonly TranscriptBlock[];
  /** `blocks` in turns (`groupTranscriptBlocks`, with the same `dividers`). */
  groups: readonly TranscriptTurnGroup[];
  clock: Pick<TurnClock, 'timeOf' | 'replyStart'>;
  handle: string;
  streaming?: boolean;
  delivery?: MessageDelivery | null;
  answering?: AnsweringGate | null;
  outgoing?: readonly OutgoingMessage[];
  pendingMessages?: readonly ComposerPendingMessage[];
  /** The profile's labels: a stopped turn says why in its words. */
  labels?: LabelOverrides;
  dividers?: Readonly<Record<string, string>>;
  turnTimeOf?: (host: JsonObject) => number | undefined;
  bodyKindPlacement?: ComposeAssistantTurnOptions['bodyKindPlacement'];
  stepLayout?: StepLayout;
  /** Whether the app draws what a call makes for the person. Default: false. */
  drawsRenderables?: boolean;
  /** Which of a tool's media shows. Default: `sent`. */
  toolMedia?: ToolMediaShown;
  /** Whether the profile makes images. Default: false. */
  imageOutput?: boolean;
  usage?: boolean;
  showToolDurations?: boolean;
  toolLabelCase?: ToolLabelCase;
  toolFailureReasonKinds?: readonly ErrorKind[];
  showWorkStatus?: boolean;
  showResumedNotice?: boolean;
  nameAppears?: NameAppears;
};

/** The transcript as rows of plain data: what each shows is decided, and a view draws it. */
export function transcriptRows(args: TranscriptRowsArgs): TranscriptRow[] {
  return createTranscriptRows()(args);
}

/** Gives the rows for `args`: the same row object while it reads the same, the same list while all do. */
export type TranscriptRowsKeeper = (args: TranscriptRowsArgs) => TranscriptRow[];

/** {@link transcriptRows} for one transcript as it changes, so a view draws only the rows that did. */
export function createTranscriptRows(): TranscriptRowsKeeper {
  let held: Held | undefined;
  return (args) => {
    const made = replyOptions(args);
    const options = held && sameShape(held.options, made, 3) ? held.options : made;
    const asked = readAsked(args, held?.asked);
    const isHeld = held?.options === options;
    const next = new Map<string, MadeRow>();
    const placed = rowSeeds(args, asked).map((seed) => {
      const last = held?.made.get(seed.key);
      // why: Most rows read what they read before; the seed says so without composing the row again.
      const row =
        isHeld && last && sameShape(last.seed, seed, 2)
          ? last.row
          : settled(last?.row, rowOf(seed, options));
      next.set(seed.key, { seed, row });
      return row;
    });
    const rows = held && sameShape(held.rows, placed, 1) ? held.rows : placed;
    held = { options, asked, made: next, rows };
    return rows;
  };
}

/** A row, and what it was made from. */
type MadeRow = { seed: RowSeed; row: TranscriptRow };

/** What a keeper last gave, and what from. */
type Held = {
  options: ReplyOptions;
  asked: Asked;
  made: ReadonlyMap<string, MadeRow>;
  rows: TranscriptRow[];
};

/** `last` while `next` reads the same, whole. */
function settled<T>(last: T | undefined, next: T): T {
  return last !== undefined && sameShape(last, next) ? last : next;
}

/** What the rows read of the whole transcript: its cards, and the background calls that ended. */
type Asked = { from: readonly unknown[]; cards: AskedCards; ended: readonly string[] };

function readAsked(args: TranscriptRowsArgs, last: Asked | undefined): Asked {
  const from = [args.groups, args.blocks, args.outgoing, args.pendingMessages, args.labels];
  if (last && sameShape(last.from, from, 1)) return last;
  return {
    from,
    cards: settled(last?.cards, askedCards(args)),
    ended: settled(last?.ended, endedCalls(args.blocks)),
  };
}

function replyOptions(args: TranscriptRowsArgs): ReplyOptions {
  return {
    t: args.t,
    handle: args.handle,
    nameAppears: args.nameAppears ?? 'at-start',
    bodyKindPlacement: args.bodyKindPlacement,
    stepLayout: args.stepLayout,
    toolMedia: args.toolMedia ?? 'sent',
    drawsRenderables: args.drawsRenderables === true,
    imageOutput: args.imageOutput === true,
    usage: args.usage === true,
    showWorkStatus: args.showWorkStatus !== false,
    showResumedNotice: args.showResumedNotice !== false,
    calls: {
      usage: args.usage === true,
      duration: args.showToolDurations !== false,
      reasonKinds: args.toolFailureReasonKinds,
      labelCase: args.toolLabelCase ?? DEFAULT_TOOL_LABEL_CASE,
    },
  };
}

/** What one message of the person's is drawn from. */
type UserSeed = Pick<UserRow, 'key' | 'at' | 'blocks' | 'host' | 'isNewest' | 'notSent'> & {
  status?: MessageDelivery;
  stopped?: string;
  error?: string;
};

type RowSeed = DividerRow | ({ kind: 'user' } & UserSeed) | ({ kind: 'assistant' } & ReplySeed);

function rowOf(seed: RowSeed, options: ReplyOptions): TranscriptRow {
  if (seed.kind === 'divider') return seed;
  return seed.kind === 'user' ? userRow(seed, options.t) : assistantRow(seed, options);
}

/** The row of the message that `seed` gives. */
function userRow(seed: UserSeed, t: LabelText): UserRow {
  const { stopped, error, status, notSent, ...said } = seed;
  const notice = turnNotice({ error, stopped });
  return {
    ...said,
    kind: 'user',
    parts: sentParts(seed.blocks),
    hasDetailsInBubble: seed.blocks.at(-1)?.kind === 'user-text',
    ...(status ? { status } : {}),
    ...(notice ? { notice } : {}),
    ...(notSent ? { notSent } : {}),
    copyText: seed.blocks
      .map((block) => transcriptBlockCopyText(t, block))
      .filter(Boolean)
      .join('\n\n'),
  };
}

/** A sent message's blocks in rows: each run of sent pictures is one row; any other block, its own. */
function sentParts(blocks: readonly TranscriptBlock[]): SentPart[] {
  const parts: SentPart[] = [];
  for (const block of blocks) {
    const last = parts.at(-1);
    if (block.kind !== 'user-attachment' || !block.mimeType.startsWith('image/')) {
      parts.push({ kind: 'block', key: block.id, block });
    } else if (last?.kind === 'pictures') last.blocks.push(block);
    else parts.push({ kind: 'pictures', key: block.id, blocks: [block] });
  }
  return parts;
}

/** A row's seed, and when its message was said; a divider takes its turn's time. */
type TimedSeed = { seed: RowSeed; at: number | undefined };

/**
 * The transcript's rows in order, undrawn: each turn, a divider before the turns that have one, the
 * reply on its way to a prompt that has none yet, and the messages the host does not have.
 */
function rowSeeds(args: TranscriptRowsArgs, asked: Asked): RowSeed[] {
  const turns = args.groups.flatMap((group, index): TimedSeed[] => {
    const turn = turnSeed(args, asked, group, index);
    if (!turn) return [];
    const label = args.dividers?.[group.key];
    if (label === undefined) return [turn];
    return [{ seed: { kind: 'divider', key: `divider:${group.key}`, label }, at: turn.at }, turn];
  });
  const pending = pendingReply(args, asked);
  return withOutgoing(pending ? [...turns, pending] : turns, args.outgoing);
}

function turnSeed(
  args: TranscriptRowsArgs,
  asked: Asked,
  group: TranscriptTurnGroup,
  index: number,
): TimedSeed | undefined {
  if (group.kind === 'user') {
    // why: A card's answers show under the call that asked, not as the person's bubble.
    return answersOf(group.blocks) ? undefined : promptSeed(args, group, index);
  }
  const prompt = args.groups[index - 1];
  // why: A failure before any reply shows on the person's message; answers have none, so it
  // keeps a turn of its own.
  if (isBareFailure(group) && prompt?.kind === 'user' && !answersOf(prompt.blocks))
    return undefined;
  return replySeed(args, asked, group, index);
}

function promptSeed(
  { groups, delivery, labels, turnTimeOf, clock }: TranscriptRowsArgs,
  group: Extract<TranscriptTurnGroup, { kind: 'user' }>,
  index: number,
): TimedSeed {
  const next = groups[index + 1];
  const isLastPrompt = index === groups.findLastIndex(({ kind }) => kind === 'user');
  const at = hostTimes(group.host, turnTimeOf)[0] ?? promptTime(groups, index, clock.timeOf);
  const seed: RowSeed = {
    kind: 'user',
    key: group.key,
    at,
    blocks: group.blocks,
    host: group.host ?? [],
    isNewest: index === groups.length - 1,
    status: isLastPrompt ? (delivery ?? undefined) : undefined,
    stopped: stopText(group.stop, group.blocks, labels),
    error: isBareFailure(next) ? failureOf(next) : undefined,
  };
  return { seed, at };
}

function replySeed(
  { groups, streaming = false, answering = null, labels, turnTimeOf, clock }: TranscriptRowsArgs,
  { cards, ended }: Asked,
  group: Extract<TranscriptTurnGroup, { kind: 'assistant' }>,
  index: number,
): TimedSeed {
  const { key, live, endedAt, ...timing } = assistantTurnTiming({
    groups,
    index,
    streaming,
    replyStart: clock.replyStart,
  });
  // why: A reply is dated when it last stopped: a reply that just finished reads "now". A
  // call's end with no reply after it is dated when the call ended.
  const at =
    hostTimes(group.host, turnTimeOf).at(-1) ??
    endedAt ??
    lastCallEnd(group.blocks) ??
    clock.timeOf(key);
  const seed: RowSeed = {
    kind: 'assistant',
    key,
    ...timing,
    at,
    streaming: live,
    blocks: group.blocks,
    host: group.host ?? [],
    answering,
    error: failureOf(group),
    stopped: stopText(group.stop, group.blocks, labels),
    usage: group.usage,
    isNewest: index === groups.length - 1,
    ended,
    cards,
  };
  return { seed, at };
}

const NOTHING: readonly never[] = [];

/** The reply on its way to a prompt that has none yet. */
function pendingReply(
  { groups, streaming, clock }: TranscriptRowsArgs,
  { cards, ended }: Asked,
): TimedSeed | undefined {
  const prompt = streaming ? pendingPromptOf(groups) : undefined;
  if (!prompt) return undefined;
  const at = clock.timeOf(prompt.key);
  const seed: RowSeed = {
    kind: 'assistant',
    // why: It has the key of the streamed reply, so the reply stays one message; a remount would
    // read to the layout as a new message.
    key: promptReplyKey(prompt),
    at,
    streaming: true,
    startedAt: clock.replyStart(prompt) ?? at,
    blocks: NOTHING,
    host: NOTHING,
    answering: null,
    isNewest: false,
    ended,
    cards,
  };
  // why: It has no time of its own among the messages: it goes with its prompt.
  return { seed, at: undefined };
}

/** When the latest call's end in a turn that is only such ends happened. */
function lastCallEnd(blocks: readonly TranscriptBlock[]): number | undefined {
  const last = blocks.at(-1);
  return last?.kind === 'tool-end' ? last.tool.endedAt : undefined;
}

/** Why a turn failed: its error block's message. */
function failureOf(group: TranscriptTurnGroup | undefined): string | undefined {
  return group?.blocks.findLast((block) => block.kind === 'error')?.message;
}

/** A reply that is nothing but its failure: the turn failed before the model answered. */
function isBareFailure(group: TranscriptTurnGroup | undefined): boolean {
  return group?.kind === 'assistant' && group.blocks.every((block) => block.kind === 'error');
}

/**
 * The transcript's rows with the messages the host does not have yet among them, each once it has
 * blocks: sending, or Not sent with why. Each stays where it was sent, as in a messaging
 * app: after every row said at or before its send time (`at`), before the first said after it. A
 * row with no time of its own goes with the row before it.
 */
function withOutgoing(
  turns: readonly TimedSeed[],
  outgoing: readonly OutgoingMessage[] = [],
): RowSeed[] {
  // why: Answers on their way show under the call that asked, not as a bubble.
  const waiting = outgoing
    .filter((message) => message.blocks.length > 0 && !message.draft.answers)
    .sort((a, b) => a.at - b.at);
  const placed: RowSeed[] = [];
  for (const { seed, at } of turns) {
    let first = waiting[0];
    while (first && at !== undefined && first.at < at) {
      placed.push(outgoingSeed(first));
      waiting.shift();
      first = waiting[0];
    }
    placed.push(seed);
  }
  return [...placed, ...waiting.map(outgoingSeed)];
}

/** A message the host does not have yet. */
function outgoingSeed(message: OutgoingMessage): RowSeed {
  return {
    kind: 'user',
    key: `outgoing:${message.id}`,
    at: message.at,
    blocks: message.blocks,
    host: NOTHING,
    isNewest: true,
    ...(message.status === 'sending'
      ? { status: 'sending' }
      : {
          notSent: {
            id: message.id,
            reason: message.failure.error,
            isEditable: isEditable(message),
          },
        }),
  };
}
