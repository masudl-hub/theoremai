/**
 * What the trace panel says of a turn's figures, its charts and its guardrail checks, in the
 * reader's words and numbers. The SwiftUI trace panel calls the same functions.
 *
 * @module
 */

import { TRACE_FIELDS, traceAttributeMeta } from '@theoremjs/agents';
import type {
  TraceCheckMark,
  TracePassKind,
  TraceTimeShare,
  TraceTokenKey,
  TraceTokenSums,
  TraceTokens,
} from '../client/trace-detail.ts';
import type {
  TraceGuardrailCost,
  TraceGuardrailHit,
  TraceLatency,
  TraceTimeSplit,
} from '../client/trace-story.ts';
import type { TraceSum, TraceTokenSum, TraceTotals } from '../client/trace-view.ts';
import { type LabelText, workDuration } from './labels.ts';

/** How the trace writes its numbers in one locale. */
export type TraceNumbers = {
  number: Intl.NumberFormat;
  compact: Intl.NumberFormat;
  percent: Intl.NumberFormat;
  usd: Intl.NumberFormat;
};

const NUMBERS = new Map<string, TraceNumbers>();

/** The trace's number formats for a locale, made once. */
export function traceNumbers(locale: string): TraceNumbers {
  const held = NUMBERS.get(locale);
  if (held) return held;
  const made = {
    number: new Intl.NumberFormat(locale),
    compact: new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }),
    percent: new Intl.NumberFormat(locale, { style: 'percent' }),
    usd: new Intl.NumberFormat(locale, {
      style: 'currency',
      currency: 'USD',
      maximumFractionDigits: 6,
    }),
  };
  NUMBERS.set(locale, made);
  return made;
}

/** The parts there are, with the trace's separator between them. */
export function traceLine(t: LabelText, parts: readonly string[]): string {
  return parts.filter(Boolean).join(t('@theorem.panel.trace.separator'));
}

/** What a sum lacks: some of its parts, or that they were counted and not reported. */
export type TraceSumKind = { complete: boolean; estimated?: boolean };

/** A sum's figure, worded as partial or estimated when it is. */
export function traceSumText(t: LabelText, value: string, sum: TraceSumKind): string {
  const said = sum.estimated ? t('@theorem.panel.trace.about', { value }) : value;
  return sum.complete ? said : t('@theorem.panel.trace.at_least', { value: said });
}

/** A cost in US dollars, worded as partial when it is. */
export function traceCostText(t: LabelText, locale: string, cost: TraceSum): string {
  return traceSumText(t, traceNumbers(locale).usd.format(cost.value), cost);
}

/** One figure in a card: its name, the figure, and lines that say more. */
export type TraceStat = {
  key: 'duration' | 'firstText' | 'cost' | 'tokens' | 'steps' | 'guardrails';
  label: string;
  value: string;
  lines: string[];
  /** Its lines count failures. */
  isFailed: boolean;
};

function firstTextStat(t: LabelText, locale: string, latency?: TraceLatency): TraceStat[] {
  if (latency?.firstTextMs === undefined) return [];
  const { firstTextMs, tokensPerSecond, heldMs } = latency;
  const rate = traceNumbers(locale).number;
  return [
    {
      key: 'firstText',
      label: t('@theorem.panel.trace.firstText'),
      value: workDuration(t, firstTextMs),
      lines: [
        ...(tokensPerSecond === undefined
          ? []
          : [t('@theorem.panel.trace.rate', { rate: rate.format(Math.round(tokensPerSecond)) })]),
        ...(heldMs ? [t('@theorem.panel.trace.held', { duration: workDuration(t, heldMs) })] : []),
      ],
      isFailed: false,
    },
  ];
}

function tokensStat(t: LabelText, locale: string, { input, output }: TraceTotals): TraceStat[] {
  if (!input && !output) return [];
  const { number } = traceNumbers(locale);
  // why: "–" says that no call reported it, which is not zero.
  const side = (total?: TraceTokenSum) =>
    total ? traceSumText(t, number.format(total.value), total) : '–';
  return [
    {
      key: 'tokens',
      label: t('@theorem.panel.trace.tokens'),
      value: number.format((input?.value ?? 0) + (output?.value ?? 0)),
      lines: [
        t('@theorem.panel.trace.tokens.detail', { input: side(input), output: side(output) }),
      ],
      isFailed: false,
    },
  ];
}

function stepsStat(t: LabelText, locale: string, totals: TraceTotals, tools: number): TraceStat[] {
  const { calls, errors } = totals;
  // why: With no model, every step is a tool call the heading already counts.
  if (calls === 0 && errors === 0) return [];
  return [
    {
      key: 'steps',
      label: t('@theorem.panel.trace.steps'),
      value: traceNumbers(locale).number.format(calls + tools),
      lines: [
        errors > 0
          ? t('@theorem.panel.trace.failed', { count: errors })
          : t('@theorem.panel.trace.steps.detail', { calls, tools }),
      ],
      isFailed: errors > 0,
    },
  ];
}

/** How long the guardrails took, how many checks ran, and how many acted. */
export function guardrailStat(t: LabelText, cost: TraceGuardrailCost): TraceStat {
  const { ms, checks, flagged } = cost;
  return {
    key: 'guardrails',
    label: t('@theorem.panel.trace.guardrails'),
    value: workDuration(t, ms),
    lines: [t('@theorem.panel.trace.guardrails.detail', { checks, flagged })],
    isFailed: false,
  };
}

/**
 * The figures of a turn or of the whole conversation: duration, first text, cost, tokens, steps
 * and guardrails. What the trace did not record is left out.
 */
export function turnStats(
  t: LabelText,
  locale: string,
  totals: TraceTotals,
  tools: number,
  latency?: TraceLatency,
): TraceStat[] {
  return [
    {
      key: 'duration',
      label: TRACE_FIELDS.duration.label,
      value: workDuration(t, totals.durationMs),
      lines: [],
      isFailed: false,
    },
    ...firstTextStat(t, locale, latency),
    ...(totals.cost
      ? [
          {
            key: 'cost' as const,
            label: traceAttributeMeta('theorem.usage.cost_usd')?.label ?? '',
            value: traceCostText(t, locale, totals.cost),
            lines: [],
            isFailed: false,
          },
        ]
      : []),
    ...tokensStat(t, locale, totals),
    ...stepsStat(t, locale, totals, tools),
    ...(latency?.guardrails ? [guardrailStat(t, latency.guardrails)] : []),
  ];
}

/** One row of a time chart's key. */
export type TraceTimeKey = { key: keyof TraceTimeSplit; label: string; value: string };

/** A time chart in words: the whole time, the model's share of it, and its key. */
export type TraceTimeText = { value: string; note?: string; parts: TraceTimeKey[] };

/** The name of one part of the time. */
export function traceTimeLabel(t: LabelText, key: keyof TraceTimeSplit): string {
  return t(`@theorem.panel.trace.time.${key}`);
}

export function traceTimeText(
  t: LabelText,
  locale: string,
  shares: readonly TraceTimeShare[],
): TraceTimeText {
  const { percent } = traceNumbers(locale);
  const model = shares.find((part) => part.key === 'model');
  return {
    value: workDuration(
      t,
      shares.reduce((total, part) => total + part.ms, 0),
    ),
    ...(model && {
      note: t('@theorem.panel.trace.charts.modelShare', { share: percent.format(model.share) }),
    }),
    parts: shares.map(({ key, ms, share, isSliver }) => ({
      key,
      label: traceTimeLabel(t, key),
      // why: A sliver too thin to round up still says that it is there.
      value: traceLine(t, [
        workDuration(t, ms),
        isSliver ? `<${percent.format(0.01)}` : percent.format(share),
      ]),
    })),
  };
}

const TOKEN_LABELS = {
  fresh: '@theorem.panel.trace.charts.input',
  cached: '@theorem.panel.trace.charts.cached',
  output: '@theorem.panel.trace.charts.output',
} as const;

/** One row of a tokens chart's key. */
export type TraceTokensKey = { key: TraceTokenKey; label: string; value: string };

/** A tokens chart in words: every token, the share read from cache, and its key. */
export type TraceTokensText = { value: string; note?: string; parts: TraceTokensKey[] };

export function traceTokensText(
  t: LabelText,
  locale: string,
  sums: TraceTokenSums,
): TraceTokensText {
  const { number, compact, percent } = traceNumbers(locale);
  return {
    value: number.format(sums.total),
    ...(sums.cachedShare !== undefined && {
      note: t('@theorem.panel.trace.charts.cachedShare', {
        share: percent.format(sums.cachedShare),
      }),
    }),
    parts: sums.parts.map(({ key, value }) => ({
      key,
      label: t(TOKEN_LABELS[key]),
      value: compact.format(value),
    })),
  };
}

/** What the column of one model call or turn says: how long and how much, and its tokens. */
export type TraceTokensTip = { detail: string; summary: string };

export function traceTokensTip(
  t: LabelText,
  locale: string,
  durationMs: number,
  tokens: TraceTokens,
): TraceTokensTip {
  const { number, usd } = traceNumbers(locale);
  return {
    detail: traceLine(t, [
      workDuration(t, durationMs),
      ...(tokens.cost === undefined ? [] : [usd.format(tokens.cost)]),
    ]),
    summary: t('@theorem.panel.trace.charts.tokens', {
      cached: number.format(tokens.cached),
      fresh: number.format(tokens.fresh),
      output: number.format(tokens.output),
    }),
  };
}

/** One of the slowest steps: a model call by its place among the turn's, else its own name. */
export function slowStepName(t: LabelText, name: string, call?: number): string {
  return call === undefined ? name : t('@theorem.panel.trace.charts.call', { index: call });
}

/** Which check it was, how long it took, and the tool whose text it read. */
export function checkLine(
  t: LabelText,
  check: { name: string; durationMs?: number; tool?: string },
): string {
  return traceLine(t, [
    check.name,
    ...(check.durationMs === undefined ? [] : [workDuration(t, check.durationMs)]),
    ...(check.tool ? [t('@theorem.panel.trace.guardrails.from', { tool: check.tool })] : []),
  ]);
}

/** A rule that a check matched: what it caught, how serious, and in how many places. */
export function hitLine(
  t: LabelText,
  hit: Pick<TraceGuardrailHit, 'ruleLabel' | 'severityLabel' | 'count'>,
): string {
  return traceLine(t, [
    hit.ruleLabel,
    hit.severityLabel ?? '',
    ...(hit.count > 1 ? [t('@theorem.panel.trace.guardrails.places', { count: hit.count })] : []),
  ]);
}

/** What a check did, in the trace's words for it, else the action's own name. */
export function checkMarkLabel(t: LabelText, mark: TraceCheckMark, actionLabel: string): string {
  return mark === 'steered' || mark === 'tainted'
    ? t(`@theorem.panel.trace.guardrails.${mark}`)
    : actionLabel;
}

/** The checks that passed, one entry per kind: "Input check 0.8ms, Result check ×3 0.4ms". Empty when none did. */
export function passLine(t: LabelText, passes: readonly TracePassKind[]): string {
  if (passes.length === 0) return '';
  const checks = passes
    .map(({ name, count, ms }) =>
      [
        name,
        ...(count > 1 ? [`×${count}`] : []),
        ...(ms === undefined ? [] : [workDuration(t, ms)]),
      ]
        .filter(Boolean)
        .join(' '),
    )
    .join(', ');
  return t('@theorem.panel.trace.guardrails.passed', { checks });
}

/** A folded part's title, with how many it holds. */
export function countedTitle(locale: string, title: string, count?: number): string {
  return count === undefined ? title : `${title} · ${traceNumbers(locale).number.format(count)}`;
}
