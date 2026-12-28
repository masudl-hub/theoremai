/**
 * A trace as the Swift inspector draws it. The spans hold their whole record, so a tree of them is
 * many times the size of the trace: these answers hold only what is on screen.
 *
 * @module
 */

import type { TraceRecord } from '@theoremjs/agents';
import { TRACE_ATTRIBUTE_GROUPS, TRACE_FIELDS, traceAttributeMeta } from '@theoremjs/agents';
import {
  callTokens,
  checkMark,
  checkName,
  conversationTotals,
  traceDownload as fileOf,
  modelCalls,
  slowestSteps,
  sortChecks,
  type TraceCheckMark,
  type TracePanel,
  type TracePassKind,
  type TraceSpanRecord,
  type TraceStepLine,
  type TraceTimeShare,
  type TraceTokenSums,
  type TraceTokens,
  tokenSums,
  toolCount,
  traceCost,
  traceName,
  tracePanels,
  traceSpanRecord,
  traceStatusMessage,
  traceStepLine,
  traceTimeShares,
  turnTokens,
} from '../../react/src/client/trace-detail.ts';
import {
  isCallTrace,
  type TraceActor,
  type TraceGuardrailCheck,
  type TraceGuardrailCost,
  type TraceGuardrailHit,
  type TraceLatency,
  type TraceOutcome,
  type TraceStep,
  type TraceTimeSplit,
  type TraceTurn,
  type TraceTurnRow,
  traceActivity,
  traceActor,
  traceBars,
  traceGuardrails,
  traceLatency,
  traceOutcome,
  traceStory,
  traceTurnRow,
  traceTurns,
} from '../../react/src/client/trace-story.ts';
import {
  type TraceFilter,
  type TraceNode,
  type TraceSearchField,
  type TraceTotals,
  traceMatchIds,
  traceSearchFields,
  traceSpans,
  traceTree,
} from '../../react/src/client/trace-view.ts';

/** Slices in the activity strip over the time line. */
const BUCKETS = 120;

/** What a step is, wherever the inspector lists it. */
export interface TraceMark {
  id: string;
  actor: TraceActor;
  name: string;
  label: string;
  durationMs: number;
  cost?: number;
  outcome?: TraceOutcome;
}

/** A turn in the list of turns, and its columns in the conversation's charts. */
export interface TraceTurnSummary {
  id: string;
  label: string;
  subject?: string;
  row: TraceTurnRow;
  totals: TraceTotals;
  split: TraceTimeSplit;
  tokens: TraceTokens;
}

/** A span's place on the time line, in milliseconds from the turn's start. */
export interface TraceSpanBar {
  mark: TraceMark;
  depth: number;
  from: number;
  to: number;
  isFailed: boolean;
}

export interface TraceStorySpan {
  kind: 'span';
  mark: TraceMark;
  line: TraceStepLine;
  /** Set in under the model call that asked for it. */
  isNested: boolean;
}
export interface TraceStoryEvent {
  kind: 'event';
  label: string;
  doc: string;
  detail: string[];
}
export interface TraceStoryAnswer {
  kind: 'answer';
  text?: string;
}
export interface TraceStoryFailure {
  kind: 'failure';
  label?: string;
}
export type TraceStoryBody =
  | { kind: 'ask'; text: string }
  | TraceStorySpan
  | TraceStoryEvent
  | TraceStoryAnswer
  | TraceStoryFailure;

/** One line of a turn's story. `spanId` is the span that the line opens. */
export interface TraceStoryLine {
  id: string;
  spanId: string;
  offsetMs: number;
  body: TraceStoryBody;
}

/** A guardrail check that did more than pass. `spanId` is the span that it happened on. */
export interface TraceActedCheck {
  id: string;
  spanId: string;
  offsetMs: number;
  mark: TraceCheckMark;
  name: string;
  actionLabel: string;
  actionDoc?: string;
  durationMs?: number;
  tool?: string;
  reason?: string;
  hits: TraceGuardrailHit[];
}

/** The guardrail checks of a turn: the ones that acted, then each kind that passed. */
export interface TraceCheckReading {
  acted: TraceActedCheck[];
  passed: TracePassKind[];
}

/** One model call's column in the tokens chart. */
export interface TraceCallColumn {
  spanId: string;
  durationMs: number;
  tokens: TraceTokens;
}

/** One of the steps that took longest. `call` is a model call's place among the turn's, from 1. */
export interface TraceSlowStep {
  mark: TraceMark;
  call?: number;
}

/** How busy the model and the tools were in one slice of the turn, from 0 to 1. */
export interface TraceActivitySlice {
  at: number;
  model: number;
  tools: number;
}

/** All that the open turn shows. */
export interface TraceTurnReading {
  id: string;
  tools: number;
  latency: TraceLatency;
  time: TraceTimeShare[];
  calls: TraceCallColumn[];
  callSums: TraceTokenSums;
  slowest: TraceSlowStep[];
  bars: TraceSpanBar[];
  activity: TraceActivitySlice[];
  story: TraceStoryLine[];
  checks: TraceCheckReading;
  search: TraceSearchField[];
}

/** The whole trace, and the turn that is open in it. */
export interface TraceReading {
  /** Each turn is a host's tool call, not a turn of a conversation. */
  isCalls: boolean;
  turns: TraceTurnSummary[];
  totals: TraceTotals;
  tools: number;
  time: TraceTimeShare[];
  tokens: TraceTokenSums;
  open?: TraceTurnReading;
  words: TraceWords;
}

/** The catalog's own words for the inspector's headings. */
export interface TraceWords {
  duration: string;
  cost: string;
}

const WORDS: TraceWords = {
  duration: TRACE_FIELDS.duration.label,
  cost: traceAttributeMeta('theorem.usage.cost_usd')?.label ?? '',
};

function markOf(node: TraceNode): TraceMark {
  const cost = traceCost(node);
  const outcome = traceOutcome(node);
  return {
    id: node.id,
    actor: traceActor(node),
    name: traceName(node),
    label: node.meta.label,
    durationMs: node.durationMs,
    ...(cost !== undefined && { cost }),
    ...(outcome && { outcome }),
  };
}

function summaryOf(turn: TraceTurn, isCalls: boolean): TraceTurnSummary {
  const { node, totals, split } = turn;
  return {
    id: node.id,
    label: node.meta.label,
    ...(node.meta.subject !== undefined && { subject: node.meta.subject }),
    row: traceTurnRow(turn, isCalls),
    totals,
    split,
    tokens: turnTokens(totals),
  };
}

function lineBody(step: TraceStep): TraceStoryBody {
  switch (step.kind) {
    case 'ask':
      return { kind: 'ask', text: step.text };
    case 'span':
      return {
        kind: 'span',
        mark: markOf(step.node),
        line: traceStepLine(step),
        isNested: step.nested,
      };
    case 'event':
      return { kind: 'event', label: step.label, doc: step.doc, detail: [...step.detail] };
    case 'answer': {
      if (step.node.span.status.code !== 'ERROR')
        return { kind: 'answer', ...(step.text !== undefined && { text: step.text }) };
      const outcome = traceOutcome(step.node);
      return { kind: 'failure', ...(outcome && { label: outcome.label }) };
    }
  }
}

function checksOf(checks: readonly TraceGuardrailCheck[]): TraceCheckReading {
  const { acted, passed } = sortChecks(checks);
  return {
    acted: acted.map((check) => ({
      id: check.id,
      spanId: check.node.id,
      offsetMs: check.offsetMs,
      mark: checkMark(check),
      name: checkName(check),
      actionLabel: check.actionLabel,
      ...(check.actionDoc !== undefined && { actionDoc: check.actionDoc }),
      ...(check.durationMs !== undefined && { durationMs: check.durationMs }),
      ...(check.tool !== undefined && { tool: check.tool }),
      ...(check.reason !== undefined && { reason: check.reason }),
      hits: [...check.hits],
    })),
    passed,
  };
}

function turnReading({ node, split }: TraceTurn): TraceTurnReading {
  const calls = modelCalls(node).map((call) => ({
    spanId: call.id,
    durationMs: call.durationMs,
    tokens: callTokens(call),
  }));
  return {
    id: node.id,
    tools: toolCount([node]),
    latency: traceLatency(node),
    time: traceTimeShares([split]),
    calls,
    callSums: tokenSums(calls.map((call) => call.tokens)),
    slowest: slowestSteps(node).map(({ node: step, call }) => ({
      mark: markOf(step),
      ...(call !== undefined && { call }),
    })),
    bars: traceBars(node).map(({ node: span, depth, from, to }) => ({
      mark: markOf(span),
      depth,
      from,
      to,
      isFailed: span.span.status.code === 'ERROR',
    })),
    activity: traceActivity(node, BUCKETS),
    story: traceStory(node).map((step) => ({
      id: step.id,
      spanId: step.node.id,
      offsetMs: step.offsetMs,
      body: lineBody(step),
    })),
    checks: checksOf(traceGuardrails(node)),
    search: traceSearchFields([node]),
  };
}

/**
 * What the inspector shows of `records`: every turn, and all of the one that `turnId` names. A trace
 * of one turn opens it.
 */
export function traceReading(
  records: readonly TraceRecord[],
  turnId?: string,
): Promise<TraceReading> {
  const turns = traceTurns(traceTree(records));
  const isCalls = isCallTrace(turns);
  const summaries = turns.map((turn) => summaryOf(turn, isCalls));
  const open = turns.length === 1 ? turns[0] : turns.find((turn) => turn.node.id === turnId);
  return Promise.resolve({
    isCalls,
    turns: summaries,
    totals: conversationTotals(turns),
    tools: toolCount(turns.map((turn) => turn.node)),
    time: traceTimeShares(turns.map((turn) => turn.split)),
    tokens: tokenSums(summaries.map((turn) => turn.tokens)),
    ...(open && { open: turnReading(open) }),
    words: WORDS,
  });
}

/** One span in full, with the catalog's headings for it. */
export interface TraceSpanReading {
  mark: TraceMark;
  /** From the turn's start. */
  offsetMs: number;
  message?: string;
  panels: TracePanel[];
  record: TraceSpanRecord;
  children: TraceMark[];
  words: TraceSpanWords;
}

/** The catalog's own words for a span's headings. */
export interface TraceSpanWords {
  usage: string;
  usageDoc: string;
  children: string;
  childrenDoc: string;
  events: string;
  links: string;
  resource: string;
  metadata: string;
}

const SPAN_WORDS: TraceSpanWords = {
  usage: TRACE_ATTRIBUTE_GROUPS.usage.label,
  usageDoc: TRACE_ATTRIBUTE_GROUPS.usage.doc,
  children: TRACE_FIELDS.children.label,
  childrenDoc: TRACE_FIELDS.children.doc,
  events: TRACE_FIELDS.events.label,
  links: TRACE_FIELDS.links.label,
  resource: TRACE_FIELDS.resource.label,
  metadata: TRACE_FIELDS.metadata.label,
};

/** One span of `records`, read in full; undefined when the records do not hold it. */
export function traceSpanReading(
  records: readonly TraceRecord[],
  id: string,
): Promise<TraceSpanReading | undefined> {
  for (const root of traceTree(records)) {
    const node = traceSpans([root]).find((span) => span.id === id);
    if (!node) continue;
    const message = traceStatusMessage(node, traceOutcome(node));
    return Promise.resolve({
      mark: markOf(node),
      offsetMs: node.startMs - root.startMs,
      ...(message !== undefined && { message }),
      panels: tracePanels(node),
      record: traceSpanRecord(node),
      children: node.children.map(markOf),
      words: SPAN_WORDS,
    });
  }
  return Promise.resolve(undefined);
}

/** The ids of the turn's spans that meet every filter; undefined when there is no filter. */
export function traceMatches(
  records: readonly TraceRecord[],
  turnId: string,
  filters: readonly TraceFilter[],
): Promise<string[] | undefined> {
  const root = traceTree(records).find((node) => node.id === turnId);
  const ids = root && traceMatchIds([root], filters);
  return Promise.resolve(ids && [...ids]);
}

/** What the records say of guardrails: each turn's checks in figures, then the checks. */
export interface TraceGuardrailReading {
  totals: TraceGuardrailCost[];
  checks: TraceCheckReading;
}

export function traceGuardrailReading(
  records: readonly TraceRecord[],
): Promise<TraceGuardrailReading> {
  const roots = traceTree(records);
  return Promise.resolve({
    totals: roots.flatMap((root) => traceLatency(root).guardrails ?? []),
    checks: checksOf(roots.flatMap(traceGuardrails)),
  });
}

/** The file that the records save as, the one the studio imports. */
export function traceFile(
  records: readonly TraceRecord[],
): Promise<{ name: string; text: string }> {
  return Promise.resolve(fileOf(records, new Date()));
}
