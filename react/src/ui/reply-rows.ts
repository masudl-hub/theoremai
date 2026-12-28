import type {
  ClientRenderableBlock,
  ToolBlock,
  ToolEndBlock,
  TranscriptBlock,
} from '@theoremjs/agents/interface';
import { askedCalls } from '@theoremjs/agents/interface';
import type { JsonObject } from '@theoremjs/agents/kernel';
import {
  type AnsweringGate,
  assistantTurnCopyText,
  type ComposeAssistantTurnOptions,
  citationsFromBlock,
  composeAssistantTurn,
  type SourceCitation,
  type StepLayout,
  type TraceItem,
  type TurnUsage,
  withOneCallPerItem,
  workStatus,
} from '@theoremjs/web/client';
import { type LabelText, workStatusLabel } from './labels.ts';
import { keyedByContent } from './row-keys.ts';
import { type ToolMediaShown, toolMediaShows } from './tool-media-shown.ts';
import {
  type ApprovalRow,
  type AskedCall,
  type AskedCards,
  askCallRow,
  gateRows,
  type SignedInRow,
  type SignInRow,
  signedInRows,
  type ToolCallRow,
  type ToolCallRowOptions,
  toolCallRow,
} from './transcript-calls.ts';

/** Why a turn failed, stopped short, or went on after a failed call, said where its status goes. */
export type TurnNotice = { kind: 'failed' | 'stopped' | 'resumed'; text: string };

/** The one notice a message shows: its failure, else its stop, else that it went on. */
export function turnNotice(said: {
  error?: string;
  stopped?: string;
  resumed?: string;
}): TurnNotice | undefined {
  if (said.error !== undefined) return { kind: 'failed', text: said.error };
  if (said.stopped !== undefined) return { kind: 'stopped', text: said.stopped };
  if (said.resumed !== undefined) return { kind: 'resumed', text: said.resumed };
  return undefined;
}

/**
 * A reply's work status, for `workStatusLabel`. While `since` is set the time counts from it, so
 * the view adds `elapsedMs`; else the time given here is the time it worked.
 */
export type ReplyWork = { phase: 'working' | 'worked'; since?: number; elapsedMs?: number };

/** Calls side by side in a reply's steps. */
export type TraceCallsRow = { kind: 'tools'; key: string; calls: ToolCallRow[] };

/** A thought, or words written between calls, in a reply's steps. */
export type TraceTextRow = { kind: 'text'; key: string; text: string; streaming: boolean };

/** One row of the steps folded under a reply's work status. */
export type TraceRow = TraceCallsRow | TraceTextRow;

/** What every row of a reply's body has. */
export type ReplyPartBase = {
  /** By what the row is and its place among its like: a saved reply mints new block ids. */
  key: string;
  /** Whether the reply is on its way and this is its last row. */
  streaming: boolean;
  /** The lines under the row, for its calls that went on after a sign-in. */
  signedIn: SignedInRow[];
};

/** A block that is a row of its own. An error or a notice draws nothing here. */
export type ReplyBlockPart = ReplyPartBase & { kind: 'block'; block: TranscriptBlock };

/** Calls side by side in the reply's body: one call's row, or several under their count. */
export type ReplyToolsPart = ReplyPartBase & {
  kind: 'tools';
  blocks: (ToolBlock | ToolEndBlock)[];
  calls: ToolCallRow[];
};

/** A call that asked the person, with their answers. */
export type ReplyAskPart = ReplyPartBase & AskedCall & { kind: 'ask'; block: ToolBlock };

/** What a call made for the person, which the app draws. */
export type ReplyRenderablePart = ReplyPartBase & {
  kind: 'renderable';
  block: ClientRenderableBlock;
};

/** Neighbouring pictures and videos, one gallery with one viewer. */
export type ReplyGalleryPart = ReplyPartBase & {
  kind: 'gallery';
  blocks: Extract<TranscriptBlock, { kind: 'media' }>[];
};

/** Neighbouring citations, one row of sources. */
export type ReplySourcesPart = ReplyPartBase & {
  kind: 'sources';
  citations: SourceCitation[];
  blocks: Extract<TranscriptBlock, { kind: 'citation' }>[];
};

/** One row of a reply's body. */
export type ReplyPart =
  | ReplyBlockPart
  | ReplyToolsPart
  | ReplyAskPart
  | ReplyRenderablePart
  | ReplyGalleryPart
  | ReplySourcesPart;

/** A reply, decided: what it shows, in the order it shows it. */
export type AssistantRow = {
  kind: 'assistant';
  key: string;
  /** Its name, once it shows one. */
  name?: string;
  streaming: boolean;
  /** When it was said, for its time. */
  at: number;
  /** While live: when it started, its approval waits skipped. */
  startedAt?: number;
  /** Once stopped: how long it worked. */
  workedMs?: number;
  work?: ReplyWork;
  /** Its steps, folded under its work status. */
  trace: TraceRow[];
  hasTrace: boolean;
  hasSteps: boolean;
  /** The lines under the steps, for their calls that went on after a sign-in. */
  signedIn: SignedInRow[];
  /** The calls to approve, above the body. */
  approvals: ApprovalRow[];
  body: ReplyPart[];
  /** The sign-ins it waits for, under the body. */
  signIns: SignInRow[];
  /** Whether an image profile's placeholder stands until the first image comes. */
  awaitsImage: boolean;
  notice?: TurnNotice;
  /** What it used, when the transcript shows usage. */
  usage?: TurnUsage;
  /** Every block of the reply, and the `host` values of those that have one. */
  blocks: readonly TranscriptBlock[];
  host: readonly JsonObject[];
  /** Whether it is the transcript's last message. */
  isNewest: boolean;
  /** What its copy button copies. */
  copyText: string;
};

/**
 * `'at-start'`: as soon as the reply starts. `'with-content'`: once the reply has something to
 * show: its work status, a call, a gate, words, media, or an image's placeholder.
 */
export type NameAppears = 'at-start' | 'with-content';

/** What the transcript says its replies show. */
export type ReplyOptions = {
  t: LabelText;
  handle: string;
  nameAppears: NameAppears;
  bodyKindPlacement?: ComposeAssistantTurnOptions['bodyKindPlacement'];
  stepLayout?: StepLayout;
  toolMedia: ToolMediaShown;
  drawsRenderables: boolean;
  imageOutput: boolean;
  usage: boolean;
  showWorkStatus: boolean;
  showResumedNotice: boolean;
  calls: Omit<ToolCallRowOptions, 'ended'>;
};

/** What of the transcript one reply is drawn from. */
export type ReplySeed = {
  key: string;
  at: number;
  streaming: boolean;
  startedAt?: number;
  workedMs?: number;
  blocks: readonly TranscriptBlock[];
  host: readonly JsonObject[];
  answering: AnsweringGate | null;
  error?: string;
  stopped?: string;
  usage?: TurnUsage;
  isNewest: boolean;
  ended: readonly string[];
  cards: AskedCards;
};

/** The row of the reply that `seed` gives. */
export function assistantRow(seed: ReplySeed, options: ReplyOptions): AssistantRow {
  const { blocks, streaming } = seed;
  // why: Where the app draws the item, its row is about the item; without the slot, each call is all there is to see.
  const worked = options.drawsRenderables ? withOneCallPerItem(blocks, streaming) : blocks;
  const { bodyKindPlacement, stepLayout } = options;
  const composed = composeAssistantTurn(worked, {
    ...(bodyKindPlacement === undefined ? {} : { bodyKindPlacement }),
    ...(stepLayout === undefined ? {} : { stepLayout }),
  });
  const body = bodyParts(composed.body, seed, options);
  const work = replyWork(seed, composed, options);
  const isShown =
    options.nameAppears === 'at-start' ||
    !streaming ||
    // why: An app may word the status as nothing; the name then waits for more to show.
    (work !== undefined && workStatusLabel(options.t, work) !== '') ||
    composed.gatedTools.length > 0 ||
    options.imageOutput ||
    body.some(partDraws);
  const notice = turnNotice({
    error: seed.error,
    stopped: seed.stopped,
    resumed: options.showResumedNotice ? resumedNotice(blocks) : undefined,
  });
  return {
    kind: 'assistant',
    key: seed.key,
    ...(isShown ? { name: options.handle } : {}),
    streaming,
    at: seed.at,
    ...(seed.startedAt === undefined ? {} : { startedAt: seed.startedAt }),
    ...(seed.workedMs === undefined ? {} : { workedMs: seed.workedMs }),
    ...(work ? { work } : {}),
    trace: traceRows(composed.trace, seed, options),
    hasTrace: composed.hasTrace,
    hasSteps: composed.hasSteps,
    signedIn: signedInRows(
      composed.trace.flatMap((item) => (item.kind === 'tool' ? [item.block] : [])),
    ),
    ...gateRows(composed.gatedTools, seed.answering),
    body,
    awaitsImage: options.imageOutput && streaming && !body.some((part) => part.kind === 'gallery'),
    ...(notice ? { notice } : {}),
    ...(options.usage && seed.usage ? { usage: seed.usage } : {}),
    blocks,
    host: seed.host,
    isNewest: seed.isNewest,
    copyText: assistantTurnCopyText(composed.body.length > 0 ? composed.body : blocks),
  };
}

/** The reply's work status, with when its live time counts from. */
function replyWork(
  seed: ReplySeed,
  { hasSteps, hasTrace }: { hasSteps: boolean; hasTrace: boolean },
  options: ReplyOptions,
): ReplyWork | undefined {
  const { streaming, startedAt, workedMs } = seed;
  const work = workStatus({
    streaming,
    hasSteps,
    elapsedMs: streaming ? undefined : workedMs,
    shown: options.showWorkStatus,
    folds: hasTrace,
  });
  if (!work) return undefined;
  const isCounting = streaming && startedAt !== undefined && options.showWorkStatus;
  return isCounting ? { ...work, since: startedAt } : work;
}

/** The notice of a reply that went on after its model call failed part-way, if it did. */
function resumedNotice(blocks: readonly TranscriptBlock[]): string | undefined {
  for (const block of blocks) if (block.kind === 'resumed') return block.message;
  return undefined;
}

/** A reply's steps in rows: calls side by side are one row, and each thought is its own. */
function traceRows(
  items: readonly TraceItem[],
  seed: ReplySeed,
  options: ReplyOptions,
): TraceRow[] {
  const rows: TraceRow[] = [];
  for (const [i, item] of items.entries()) {
    if (item.kind !== 'tool') {
      const streaming = seed.streaming && i === items.length - 1;
      rows.push({ kind: 'text', key: item.id, text: item.text, streaming });
      continue;
    }
    const call = toolCallRow(options.t, item.block.tool, { ...options.calls, ended: seed.ended });
    const last = rows.at(-1);
    if (last?.kind === 'tools') last.calls.push(call);
    else rows.push({ kind: 'tools', key: call.key, calls: [call] });
  }
  return rows;
}

/** A row of the body before it has its key, its calls worded and its answers. */
type BodyRun =
  | Pick<ReplyBlockPart, 'kind' | 'block'>
  | Pick<ReplyToolsPart, 'kind' | 'blocks'>
  | Pick<ReplyAskPart, 'kind' | 'block' | 'asked'>
  | Pick<ReplyRenderablePart, 'kind' | 'block'>
  | Pick<ReplyGalleryPart, 'kind' | 'blocks'>
  | Pick<ReplySourcesPart, 'kind' | 'citations' | 'blocks'>;

/** The blocks a row of the body draws. */
export function partBlocks(
  part: { block: TranscriptBlock } | { blocks: readonly TranscriptBlock[] },
): readonly TranscriptBlock[] {
  return 'block' in part ? [part.block] : part.blocks;
}

/** The body's rows, keyed and worded. */
function bodyParts(
  body: readonly TranscriptBlock[],
  seed: ReplySeed,
  options: ReplyOptions,
): ReplyPart[] {
  const { t } = options;
  const calls = { ...options.calls, ended: seed.ended };
  const runs = bodyRuns(body, options);
  return keyedByContent(runs, (run) => (run.kind === 'block' ? run.block.kind : run.kind)).map(
    ({ item: run, index, key }) => {
      const base: ReplyPartBase = {
        key,
        streaming: seed.streaming && index === runs.length - 1,
        signedIn: signedInRows(partBlocks(run)),
      };
      if (run.kind === 'tools') {
        const rows = run.blocks.map(({ tool }) => toolCallRow(t, tool, calls));
        return { ...base, ...run, calls: rows };
      }
      if (run.kind !== 'ask') return { ...base, ...run };
      const { tool } = run.block;
      const answers = seed.cards.sent.find(({ response }) => response.callId === tool.callId);
      const isWaiting = answers === undefined && seed.cards.open === tool.callId;
      const call = askCallRow(t, { tool, title: run.asked.card.title, isWaiting }, calls);
      return { ...base, ...run, call, ...(answers ? { answers } : {}) };
    },
  );
}

/**
 * Runs of images/videos become one gallery row; consecutive citation blocks
 * become one sources row; calls side by side become one tools row; a call that asked the person
 * is a row of its own, with their answers; what a call made for them is a row when the app draws
 * it; everything else is a row of its own.
 */
function bodyRuns(
  body: readonly TranscriptBlock[],
  options: Pick<ReplyOptions, 'toolMedia' | 'drawsRenderables'>,
): BodyRun[] {
  const runs: BodyRun[] = [];
  const cards = askedCalls(body);
  for (const block of body) {
    if (block.kind === 'media' && !toolMediaShows(block, options.toolMedia)) continue;
    const asked = block.kind === 'tool' ? cards.get(block.tool.callId) : undefined;
    if (isGalleryBlock(block)) addToGallery(runs, block);
    else if (block.kind === 'citation') addToSources(runs, block);
    else if (block.kind === 'client-renderable') {
      // why: The card shows in the row of the call that asked it.
      if (options.drawsRenderables && !cards.has(block.callId))
        runs.push({ kind: 'renderable', block });
    } else if (block.kind === 'tool' && asked) runs.push({ kind: 'ask', block, asked });
    else if (block.kind === 'tool' || block.kind === 'tool-end') addToTools(runs, block);
    else runs.push({ kind: 'block', block });
  }
  return runs;
}

/** Whether a file of this type shows in a gallery: a picture or a video. */
export function showsInGallery(mimeType: string): boolean {
  return mimeType.startsWith('image/') || mimeType.startsWith('video/');
}

/** A picture or video of the reply that has bytes or a saved file to show: part of a gallery row. */
function isGalleryBlock(block: TranscriptBlock): block is ReplyGalleryPart['blocks'][number] {
  return (
    block.kind === 'media' &&
    showsInGallery(block.mimeType) &&
    (block.data !== undefined || block.uri !== undefined)
  );
}

function addToGallery(runs: BodyRun[], block: ReplyGalleryPart['blocks'][number]): void {
  const last = runs.at(-1);
  if (last?.kind === 'gallery') last.blocks.push(block);
  else runs.push({ kind: 'gallery', blocks: [block] });
}

function addToTools(runs: BodyRun[], block: ToolBlock | ToolEndBlock): void {
  const last = runs.at(-1);
  // why: An end keeps its own row: folded under a count of calls, it would not show.
  if (last?.kind === 'tools' && last.blocks[0]?.kind === block.kind) last.blocks.push(block);
  else runs.push({ kind: 'tools', blocks: [block] });
}

function addToSources(runs: BodyRun[], block: ReplySourcesPart['blocks'][number]): void {
  const citations = citationsFromBlock(block);
  if (citations.length === 0) return;
  const last = runs.at(-1);
  if (last?.kind === 'sources') {
    last.citations.push(...citations);
    last.blocks.push(block);
  } else runs.push({ kind: 'sources', citations, blocks: [block] });
}

/** Whether a body row puts anything on screen: words that are still empty do not. */
function partDraws(part: ReplyPart): boolean {
  if (part.kind !== 'block') return true;
  const { block } = part;
  return !(block.kind === 'text' || block.kind === 'thought') || block.text.trim() !== '';
}
