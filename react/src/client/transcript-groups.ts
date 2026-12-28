/**
 * Group flat transcript blocks into user / assistant turns for message-shell UI.
 * Tools, reasoning, and mid-turn narration stay inside the assistant turn
 * (Seance-style), not as separate messages.
 */

import type { TurnStop } from '@theoremjs/agents';
import {
  askedCalls,
  type ToolBlock,
  type TranscriptBlock,
  WORDED_STOP_KINDS,
} from '@theoremjs/agents/interface';
import type { JsonObject } from '@theoremjs/agents/kernel';
import { humanize } from '@theoremjs/web/client';

/** What a reply or a called agent used: its tokens, and its cost when the provider gave one. */
export type TurnUsage = { total: number; cost?: { usd: number; partial?: true } };

/** `used` with `more` added. A cost only one side reported is partial. */
function addUsage(used: TurnUsage | undefined, more: TurnUsage): TurnUsage {
  if (!used) return more;
  const total = used.total + more.total;
  if (!used.cost && !more.cost) return { total };
  const usd = (used.cost?.usd ?? 0) + (more.cost?.usd ?? 0);
  const partial = !used.cost || !more.cost || used.cost.partial || more.cost.partial;
  return { total, cost: { usd, ...(partial ? { partial: true } : {}) } };
}

export type TranscriptTurnGroup =
  | {
      kind: 'user';
      key: string;
      blocks: TranscriptBlock[];
      /** How its turn stopped short before any reply. A message with a stop is closed. */
      stop?: TurnStop;
      /** The `host` values of the message's blocks that have one, in order. */
      host?: NonNullable<TranscriptBlock['host']>[];
    }
  | {
      kind: 'assistant';
      key: string;
      blocks: TranscriptBlock[];
      /** The reply's work and when it stopped, from its latest stamped `turn-done`. */
      workedMs?: number;
      endedAt?: number;
      /** What the reply used, summed over its runs: a reply resumed at a gate has several. */
      usage?: TurnUsage;
      /** How its latest run stopped. */
      stop?: TurnStop;
      /** The `host` value of each of its blocks that has one, its `turn-done` blocks too, in order. */
      host?: NonNullable<TranscriptBlock['host']>[];
    };

export type TraceItem =
  | { kind: 'reasoning'; id: string; text: string }
  | { kind: 'narration'; id: string; text: string }
  | { kind: 'tool'; id: string; block: ToolBlock };

export type ComposedAssistantTurn = {
  /** Ordered reasoning / narration / tools for the disclosure. */
  trace: TraceItem[];
  /** Gate tools rendered as interactive cards outside the collapsed list. */
  gatedTools: ToolBlock[];
  /** Final answer segments (text / media / structured / grounding / evidence / error). */
  body: TranscriptBlock[];
  /** True when the disclosure control should appear. */
  hasTrace: boolean;
  /** True when the reply thought or called a tool, folded or in place. */
  hasSteps: boolean;
};

/**
 * Where a reply's steps (its thoughts and tool calls) sit.
 *
 * - `trace`: under the work status, folded, with the words written between them.
 * - `inline`: each where it came, beside the words, which all show. The work status is a line.
 */
export type StepLayout = 'trace' | 'inline';

/** Pin a body kind before or after kinds with no placement (stream order among peers). */
export type BodyKindPlacement = 'first' | 'last';

export type ComposeAssistantTurnOptions = {
  /**
   * Where body kinds sit relative to each other. Omit a kind (or pass `null`)
   * to keep stream order among peers. Pass `{}` for pure stream order.
   * When the option is omitted entirely, {@link DEFAULT_BODY_KIND_PLACEMENT} applies.
   */
  bodyKindPlacement?: Partial<
    Record<TranscriptBlock['kind'], BodyKindPlacement | null | undefined>
  >;
  /** Where the reply's steps sit. Default: `trace`. */
  stepLayout?: StepLayout;
};

/**
 * Theorem's Sources strip: citations under the answer. For inline citations that
 * must stay between text segments, pass `{ bodyKindPlacement: {} }`.
 */
const DEFAULT_BODY_KIND_PLACEMENT: Partial<Record<TranscriptBlock['kind'], BodyKindPlacement>> = {
  citation: 'last',
};

/** Stable-partition body blocks by {@link BodyKindPlacement}; peers keep stream order. */
function placeBodyBlocks(
  body: readonly TranscriptBlock[],
  placement: ComposeAssistantTurnOptions['bodyKindPlacement'],
): TranscriptBlock[] {
  if (!placement) return [...body];
  const first: TranscriptBlock[] = [];
  const middle: TranscriptBlock[] = [];
  const last: TranscriptBlock[] = [];
  for (const block of body) {
    const place = placement[block.kind];
    if (place === 'first') first.push(block);
    else if (place === 'last') last.push(block);
    else middle.push(block);
  }
  return [...first, ...middle, ...last];
}

const WORDED: ReadonlySet<string> = new Set(WORDED_STOP_KINDS);

const USER_KINDS = new Set(['user-text', 'user-attachment', 'user-voice']);

function isUserTranscriptBlock(block: TranscriptBlock): boolean {
  return USER_KINDS.has(block.kind);
}

/** Hide bookkeeping from the message body. */
function isHiddenTranscriptBlock(block: TranscriptBlock): boolean {
  return block.kind === 'turn-done';
}

/** A `turn-done` on the turn it closes: a reply's work and usage, or a message's stop. */
function closeTurn(
  last: TranscriptTurnGroup | undefined,
  done: Extract<TranscriptBlock, { kind: 'turn-done' }>,
): void {
  if (last?.kind === 'user') {
    if (done.stop && WORDED.has(done.stop.kind)) last.stop = done.stop;
    return;
  }
  if (!last) return;
  if (done.workedMs !== undefined) {
    last.workedMs = done.workedMs;
    last.endedAt = done.endedAt;
  }
  if (done.tokens) last.usage = addUsage(last.usage, done.tokens);
  if (done.stop) last.stop = done.stop;
}

/** Whether `block` joins the turn before it: the same side, and that turn still open. */
function joinsTurn(last: TranscriptTurnGroup | undefined, isUser: boolean): boolean {
  if (!last || last.kind !== (isUser ? 'user' : 'assistant')) return false;
  return !(last.kind === 'user' && last.stop);
}

/** The app's key for the turn a block's `host` value belongs to. */
export type TurnKeyOf = (host: JsonObject) => string;

/** When the app says a block's `host` value was written, in milliseconds since the epoch. */
export type TurnTimeOf = (host: JsonObject) => number | undefined;

/** The times the app gives a message's `host` values, in block order. */
export function hostTimes(
  host: readonly JsonObject[] | undefined,
  timeOf: TurnTimeOf | undefined,
): number[] {
  if (!timeOf) return [];
  return (host ?? []).flatMap((value) => timeOf(value) ?? []);
}

/**
 * Whether the app lets two neighbouring blocks share a turn: their keys are equal. A block with no
 * `host` value has no key, and shares a turn only with another that has none.
 */
function sameTurnKey(a: TranscriptBlock, b: TranscriptBlock, keyOf: TurnKeyOf): boolean {
  return (a.host ? keyOf(a.host) : undefined) === (b.host ? keyOf(b.host) : undefined);
}

/**
 * Whether a turn ends on a call's end: its `tool-end` block, then only the citations that end
 * carries (the sources of that call, by its `callId`).
 */
function endsOnCallEnd(blocks: readonly TranscriptBlock[]): boolean {
  let at = blocks.length - 1;
  while (at >= 0 && blocks[at]?.kind === 'citation') at -= 1;
  const end = blocks[at];
  if (end?.kind !== 'tool-end') return false;
  return blocks
    .slice(at + 1)
    .every((block) => block.kind === 'citation' && block.callId === end.tool.callId);
}

/**
 * Whether a call's end block stands on the reply before it, or a block stands on the end before
 * it. An end after a closed reply starts a turn, and what comes next on that side joins it, so a
 * later reply follows the end and what it cited. Its `host` value keys it only against a reply
 * that has one.
 */
function joinsAtEnd(
  last: TranscriptTurnGroup,
  before: TranscriptBlock,
  block: TranscriptBlock,
  closed: boolean,
  keyOf: TurnKeyOf | undefined,
): boolean | undefined {
  if (last.kind !== 'assistant' || isUserTranscriptBlock(block)) return undefined;
  if (block.kind === 'tool-end') {
    const apart = block.host && keyOf && !sameTurnKey(before, block, keyOf);
    return !closed && !apart;
  }
  return endsOnCallEnd(last.blocks) ? true : undefined;
}

/** Whether a block is the person's answers to a card, which show under the call that asked. */
function carriesAnswers(block: TranscriptBlock | undefined): boolean {
  return block?.kind === 'user-text' && block.answers !== undefined;
}

/**
 * The answers a reply took while it ran, each as its message: the answers' block, then the files
 * after it, which its uploads name. They show under the call that asked, not in the reply.
 */
export function takenAnswers(blocks: readonly TranscriptBlock[]): TranscriptBlock[][] {
  const taken: TranscriptBlock[][] = [];
  let open: TranscriptBlock[] | null = null;
  for (const block of blocks) {
    if (carriesAnswers(block)) {
      open = [block];
      taken.push(open);
    } else if (open && block.kind === 'user-attachment') open.push(block);
    else open = null;
  }
  return taken;
}

/** How many of `blocks`' last blocks are answers the reply took, with their files (`takenAnswers`). */
function takenAtEnd(blocks: readonly TranscriptBlock[]): number {
  let end = blocks.length;
  for (let at = end - 1; at >= 0; at--) {
    const block = blocks[at];
    if (carriesAnswers(block)) end = at;
    else if (block?.kind !== 'user-attachment') break;
  }
  return blocks.length - end;
}

/** `block` on the turn before it when it joins that turn, else as a turn of its own. */
function placeBlock(
  groups: TranscriptTurnGroup[],
  block: TranscriptBlock,
  breaks: ReadonlySet<string> | undefined,
  keyOf: TurnKeyOf | undefined,
  closed: boolean,
): void {
  const isUser = isUserTranscriptBlock(block);
  const last = groups.at(-1);
  // why: Only the reply's last blocks bear on this one, so only they are read, not the whole reply.
  const taken = last?.kind === 'assistant' ? takenAtEnd(last.blocks) : 0;
  // why: Answers given while the reply still ran are steered into it: it took them, and the files
  // they name, and goes on, so they are part of that reply.
  const takes = carriesAnswers(block) || (block.kind === 'user-attachment' && taken > 0);
  if (last?.kind === 'assistant' && !closed && takes) {
    last.blocks.push(block);
    return;
  }
  // why: The reply goes on after answers it took, so what follows is weighed against the reply.
  const before = last?.blocks.at(-1 - taken);
  const atEnd = last && before ? joinsAtEnd(last, before, block, closed, keyOf) : undefined;
  const together = atEnd ?? !(keyOf && before && !sameTurnKey(before, block, keyOf));
  if (last && joinsTurn(last, isUser) && !breaks?.has(block.id) && together) {
    last.blocks.push(block);
    return;
  }
  groups.push({ kind: isUser ? 'user' : 'assistant', key: block.id, blocks: [block] });
}

/**
 * Blocks as turns: neighbours from the same side share one, unless a block is
 * in `breaks`, which always starts its own, or `keyOf` gives them different
 * keys. A message whose turn stopped short is closed: the next message starts
 * its own turn. Answers to a card that the reply took while it ran, with
 * their files (`takenAnswers`), stay in that reply's turn.
 */
export function groupTranscriptBlocks(
  blocks: readonly TranscriptBlock[],
  breaks?: ReadonlySet<string>,
  keyOf?: TurnKeyOf,
): TranscriptTurnGroup[] {
  const groups: TranscriptTurnGroup[] = [];

  for (const [i, block] of blocks.entries()) {
    if (block.kind === 'turn-done') closeTurn(groups.at(-1), block);
    const closed = blocks[i - 1]?.kind === 'turn-done';
    if (!isHiddenTranscriptBlock(block)) placeBlock(groups, block, breaks, keyOf, closed);
    const group = groups.at(-1);
    if (block.host && group) group.host = [...(group.host ?? []), block.host];
  }

  return groups;
}

/** A reply's text to copy; a failure is the message's status, not part of the reply. */
export function assistantTurnCopyText(blocks: readonly TranscriptBlock[]): string {
  return blocks
    .filter((block) => block.kind === 'text')
    .map((block) => block.text)
    .filter(Boolean)
    .join('\n\n');
}

/** A turn's work, for the status line: running, or done (with its duration when known). */
export type WorkStatus = { phase: 'working' | 'worked'; elapsedMs?: number };

/**
 * Working while streaming; worked after, when it has a duration or steps; else nothing to show.
 * With `shown: false` (`ChatTranscriptProps.showWorkStatus`), only a reply whose steps fold under
 * the status (`folds`) has one, as the fold's trigger, without its time.
 */
export function workStatus(args: {
  streaming: boolean;
  hasSteps: boolean;
  elapsedMs?: number;
  shown?: boolean;
  folds?: boolean;
}): WorkStatus | null {
  if (args.shown === false) {
    const work = workStatus({ streaming: args.streaming, hasSteps: args.hasSteps });
    return args.folds && work ? { phase: work.phase } : null;
  }
  const elapsed = args.elapsedMs !== undefined ? { elapsedMs: args.elapsedMs } : {};
  if (args.streaming) return { phase: 'working', ...elapsed };
  if (args.elapsedMs !== undefined && args.elapsedMs > 0)
    return { phase: 'worked', elapsedMs: args.elapsedMs };
  return args.hasSteps ? { phase: 'worked' } : null;
}

function isGatedTool(block: TranscriptBlock): block is ToolBlock {
  return block.kind === 'tool' && block.tool.state?.phase === 'gate';
}

const isOver = ({ tool }: ToolBlock) =>
  tool.state?.phase === 'complete' ||
  tool.state?.phase === 'error' ||
  tool.state?.phase === 'cancel';

/** A call that failed, as one still to be made: its row reads as the item being worked on. */
function asStillToMake({ tool: { state: _failed, ...tool }, ...block }: ToolBlock): ToolBlock {
  return { ...block, tool };
}

/** The call an item's row shows: the one at work, else the last that made it, else the last. */
function callOfItem(calls: readonly ToolBlock[], streaming: boolean): ToolBlock | undefined {
  const last = calls.at(-1);
  return (
    calls.findLast((call) => !isOver(call)) ??
    calls.findLast(({ tool }) => tool.state?.phase === 'complete') ??
    (streaming && last ? asStillToMake(last) : last)
  );
}

/**
 * A reply's blocks with one call for each item its calls drew for the person, where the first of
 * them stands. A call that failed reads as still at work while the reply goes on, since the next
 * may draw the item, and its row keeps its place; when the reply ends with none that did, the last
 * one shows that it failed.
 */
export function withOneCallPerItem(
  blocks: readonly TranscriptBlock[],
  streaming: boolean,
): TranscriptBlock[] {
  const items = new Map<string, ToolBlock[]>();
  const itemOf = new Map<ToolBlock, string>();
  // why: A call the model is still writing has no `renders`; the item it drafts names it.
  const drafting = new Map<string, string>();
  for (const [at, block] of blocks.entries()) {
    const first = blocks[at - 1];
    if (block.kind !== 'client-renderable' || first?.kind !== 'tool') continue;
    drafting.set(block.callId, first.tool.renders?.replaces ?? first.tool.callId);
  }
  for (const block of blocks) {
    if (block.kind !== 'tool') continue;
    const { callId, renders } = block.tool;
    const item = renders ? (renders.replaces ?? callId) : drafting.get(callId);
    if (item === undefined) continue;
    itemOf.set(block, item);
    items.set(item, [...(items.get(item) ?? []), block]);
  }
  return blocks.flatMap((block) => {
    const item = block.kind === 'tool' ? itemOf.get(block) : undefined;
    const calls = item === undefined ? undefined : items.get(item);
    if (!calls) return [block];
    return calls[0] === block ? (callOfItem(calls, streaming) ?? []) : [];
  });
}

/** The last call that folds: a call that asked the person stays in the open with the words around it. */
function lastToolIndexOf(
  blocks: readonly TranscriptBlock[],
  asked: ReadonlyMap<string, unknown>,
): number {
  for (let i = blocks.length - 1; i >= 0; i -= 1) {
    const block = blocks[i];
    if (block?.kind === 'tool' && !asked.has(block.tool.callId)) return i;
  }
  return -1;
}

function pushTextBlock(
  block: Extract<TranscriptBlock, { kind: 'text' }>,
  args: { hasTools: boolean; index: number; lastToolIndex: number },
  trace: TraceItem[],
  body: TranscriptBlock[],
): void {
  // invariant: Text before a tool call is narration; text after the latest one is the
  // answer, streamed in place. If another tool call follows, it becomes narration.
  if (args.hasTools && args.index < args.lastToolIndex) {
    if (block.text.trim()) {
      trace.push({ kind: 'narration', id: block.id, text: block.text });
    }
    return;
  }
  body.push(block);
}

function classifyNonGateBlock(
  block: TranscriptBlock,
  args: {
    hasTools: boolean;
    index: number;
    lastToolIndex: number;
    asked: ReadonlyMap<string, unknown>;
  },
  trace: TraceItem[],
  body: TranscriptBlock[],
): void {
  if (block.kind === 'thought') {
    if (block.text.trim()) {
      trace.push({ kind: 'reasoning', id: block.id, text: block.text });
    }
    return;
  }
  // why: A call that asked the person is their part of the reply, as a gate is: its row, and the
  // answers under it, stay out of the fold.
  if (block.kind === 'tool' && !args.asked.has(block.tool.callId)) {
    trace.push({ kind: 'tool', id: block.id, block });
    return;
  }
  if (block.kind === 'text') {
    pushTextBlock(block, args, trace, body);
    return;
  }
  body.push(block);
}

/**
 * Split an assistant turn into Seance-style trace + final body.
 *
 * - `thought` → always reasoning in the trace
 * - non-gate `tool` → tool item in the trace, but a call that asked the person → body
 * - first gate `tool` → interactive card outside the collapsed list; later gates → trace
 * - `client-renderable` → body: what a call made for the person stays in the open
 * - `text` before/between tools → narration; text and answer kinds after the
 *   latest tool → body (while streaming too, so the answer streams formatted)
 * - No tools: thoughts still go to trace; remaining kinds → body
 * - Under `stepLayout: 'inline'`, nothing is traced: every block but the first gate is body, in
 *   stream order; thoughts, and words before a call, that say nothing are dropped
 * - Body kinds then follow {@link ComposeAssistantTurnOptions.bodyKindPlacement}
 *   (default: citations last)
 */
export function composeAssistantTurn(
  blocks: readonly TranscriptBlock[],
  options?: ComposeAssistantTurnOptions,
): ComposedAssistantTurn {
  // why: Answers the reply took show under the call that asked (`takenAnswers`).
  const taken = new Set(takenAnswers(blocks).flat());
  const visible = blocks.filter((block) => !isHiddenTranscriptBlock(block) && !taken.has(block));
  const asked = askedCalls(visible);
  // why: One card at a time: the gate answered next. The step's later gates wait in the trace.
  const nextGate = visible.find(isGatedTool);
  const gatedTools = nextGate ? [nextGate] : [];
  const nonGate = visible.filter((block) => block !== nextGate);
  const placement = options?.bodyKindPlacement ?? DEFAULT_BODY_KIND_PLACEMENT;
  if (options?.stepLayout === 'inline') {
    // why: In place, a step is a body row like the words around it. As in the trace, a thought or
    // the words before a call that say nothing are dropped; the answer after the last call stays,
    // empty while it starts streaming.
    const lastToolIndex = lastToolIndexOf(nonGate, asked);
    const body = nonGate.filter(
      (block, index) =>
        !(block.kind === 'thought' || (block.kind === 'text' && index < lastToolIndex)) ||
        block.text.trim(),
    );
    return {
      trace: [],
      gatedTools,
      body: placeBodyBlocks(body, placement),
      hasTrace: false,
      hasSteps: body.some((block) => block.kind === 'tool' || block.kind === 'thought'),
    };
  }
  const lastToolIndex = lastToolIndexOf(nonGate, asked);
  const hasTools = lastToolIndex >= 0;

  const trace: TraceItem[] = [];
  const body: TranscriptBlock[] = [];
  for (const [index, block] of nonGate.entries()) {
    classifyNonGateBlock(block, { hasTools, index, lastToolIndex, asked }, trace, body);
  }

  return {
    trace,
    gatedTools,
    body: placeBodyBlocks(body, placement),
    hasTrace: trace.length > 0,
    hasSteps: trace.length > 0,
  };
}

/** The trailing user group while its reply has not started streaming back. */
export function pendingPromptOf(
  groups: readonly TranscriptTurnGroup[],
): TranscriptTurnGroup | undefined {
  const last = groups.at(-1);
  return last?.kind === 'user' ? last : undefined;
}

export type AssistantTurnTiming = {
  /**
   * Keyed by its prompt, not its blocks: the reply stays mounted from the
   * "Working…" placeholder through streaming and commit (which re-keys blocks).
   */
  key: string;
  live: boolean;
  /** While live: when the reply started, its approval waits skipped. */
  startedAt?: number;
  /** Once stopped: how long it worked and when it stopped, as its blocks record. */
  workedMs?: number;
  endedAt?: number;
};

/**
 * A turn sent in this session, keyed by its prompt: when it last stopped, and
 * how long it sat paused on approvals, which doesn't count as work.
 */
export type TurnSpan = { endedAt?: number; pausedMs: number };

/**
 * The key of the assistant group at `index`: its prompt's, so the reply keeps
 * one identity from "Working…" through commit. Block ids restart every reply.
 */
export function replyKey(groups: readonly TranscriptTurnGroup[], index: number): string {
  const prompt = groups[index - 1];
  return prompt?.kind === 'user' ? promptReplyKey(prompt) : (groups[index]?.key ?? String(index));
}

/** The key of the reply to `prompt`, before and after it streams. */
export function promptReplyKey(prompt: TranscriptTurnGroup): string {
  return `${prompt.key}:reply`;
}

/**
 * When the prompt at `index` was sent. Once its reply has stopped, its blocks
 * date it (less any approval waits), so a restored chat keeps its times; until
 * then, when this session first showed it.
 */
export function promptTime(
  groups: readonly TranscriptTurnGroup[],
  index: number,
  timeOf: (key: string) => number,
): number {
  const reply = groups[index + 1];
  if (reply?.kind === 'assistant' && reply.endedAt !== undefined && reply.workedMs !== undefined) {
    return reply.endedAt - reply.workedMs;
  }
  return timeOf(groups[index]?.key ?? '');
}

/**
 * Key and timing for the assistant group at `index`. A stopped reply reads its
 * time from its blocks; a live one counts from its span in this session.
 */
export function assistantTurnTiming(args: {
  groups: readonly TranscriptTurnGroup[];
  index: number;
  streaming: boolean;
  /** When the reply to a prompt started, its approval waits skipped (`TurnClock.replyStart`). */
  replyStart: (prompt: TranscriptTurnGroup) => number | undefined;
}): AssistantTurnTiming {
  const key = replyKey(args.groups, args.index);
  const live = args.streaming && args.index === args.groups.length - 1;
  const group = args.groups[args.index];
  if (!live) {
    return group?.kind === 'assistant' && group.workedMs !== undefined
      ? { key, live, workedMs: group.workedMs, endedAt: group.endedAt }
      : { key, live };
  }
  const prompt = args.groups[args.index - 1];
  const startedAt = prompt?.kind === 'user' ? args.replyStart(prompt) : undefined;
  return startedAt === undefined ? { key, live } : { key, live, startedAt };
}

export function toolCallLabel(
  tool: Extract<TranscriptBlock, { kind: 'tool' }>['tool'],
  nameOf: (name: string) => string = humanize,
  /** Shapes the activity label when it stands alone; the name from `nameOf` is not shaped. */
  shapeActivity: (activity: string) => string = (activity) => activity,
): string {
  const activity = activityOf(tool);
  return activity === undefined ? nameOf(tool.name) : shapeActivity(activity);
}

function activityOf(tool: Extract<TranscriptBlock, { kind: 'tool' }>['tool']): string | undefined {
  const phase = tool.state?.phase;
  // why: A stopped call never ended, so it keeps the words it ran with; "stopped" follows them.
  const settled = phase === 'complete' || phase === 'error';
  if (!settled) return tool.activity;
  // why: A host that found how a saved call ended sets its words on that end; the call's own are
  // the words its run left, saved before it ended.
  const found = tool.state !== undefined && 'setBy' in tool.state ? tool.state : undefined;
  return (found && 'activityPast' in found ? found.activityPast : undefined) ?? tool.activityPast;
}

/** The operation ids of the calls whose end the transcript has. */
export function endedOperations(blocks: readonly TranscriptBlock[]): Set<string> {
  const ended = new Set<string>();
  for (const block of blocks) {
    if (block.kind === 'tool-end' && block.tool.operationId) ended.add(block.tool.operationId);
  }
  return ended;
}

/** A tool call that runs, as the composer's pill row shows it. */
export type RunningTool = {
  callId: string;
  label: string;
  /** The name of the tool the call runs, so an app can draw each tool's pill its own way. */
  tool: string;
  /** The tool's name, when no activity label words the call, so `label` is that name in words. */
  unlabelledTool?: string;
};

/** A tool call still running in the background, as the composer's pill row shows it. */
export type BackgroundJob = RunningTool;

function runningTool(tool: Extract<TranscriptBlock, { kind: 'tool' }>['tool']): RunningTool {
  return {
    callId: tool.callId,
    label: toolCallLabel(tool),
    tool: tool.name,
    ...(activityOf(tool) === undefined ? { unlabelledTool: tool.name } : {}),
  };
}

/**
 * The calls a streaming reply waits on, oldest first: each one the model is writing or the host
 * runs. One that waits for the person or went to the background is not among them.
 */
export function runningTools(streamBlocks: readonly TranscriptBlock[]): RunningTool[] {
  return streamBlocks.flatMap((block) =>
    block.kind === 'tool' && (block.tool.state ?? { phase: 'running' }).phase === 'running'
      ? [runningTool(block.tool)]
      : [],
  );
}

/**
 * The calls still running in the background, oldest first: each tool call whose last phase is
 * `background`, until its end block or a late-results message carries its result.
 */
export function backgroundJobs(blocks: readonly TranscriptBlock[]): BackgroundJob[] {
  const landed = endedOperations(blocks);
  for (const block of blocks) {
    if (block.kind === 'late-results') for (const id of block.operationIds) landed.add(id);
  }
  const jobs: BackgroundJob[] = [];
  for (const block of blocks) {
    if (block.kind !== 'tool' || block.tool.state?.phase !== 'background') continue;
    const { operationId } = block.tool;
    if (operationId && landed.has(operationId)) continue;
    jobs.push(runningTool(block.tool));
  }
  return jobs;
}
