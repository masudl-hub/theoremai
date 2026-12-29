import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { type ReactNode, useMemo } from 'react';
import {
  Bar,
  BarChart,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from 'recharts';
import {
  callTokens,
  modelCalls,
  slowestSteps,
  TIME_KEYS,
  type TraceTimeShare,
  type TraceTokenKey,
  type TraceTokens,
  tokenSums,
  traceName,
  traceTimeShares,
  turnTokens,
} from '../client/trace-detail.ts';
import {
  isCallTrace,
  type TraceTimeSplit,
  type TraceTurn,
  traceActor,
  traceOutcome,
} from '../client/trace-story.ts';
import type { TraceNode } from '../client/trace-view.ts';
import { type RankedBar, RankedBars } from './RankedBars.tsx';
import { ChartFrame, ChartTip, FIRST_WIDTH_PX } from './TraceOverview.tsx';
import { useTraceFormat } from './TraceValues.tsx';
import {
  ACTOR_FILL,
  ChartCard,
  TRACE_GAP,
  TRACE_RADIUS,
  TRACE_TICK,
  type TraceFill,
  TraceSwatch,
  traceFill,
} from './trace-patterns.tsx';
import {
  slowStepName,
  traceLine,
  traceTimeLabel,
  traceTimeText,
  traceTokensText,
  traceTokensTip,
} from './trace-rules.ts';

/** Height of each column chart's plot, in pixels. */
const CHART_PX = 120;
/** Height of a share bar, in pixels. */
const SHARE_PX = 12;
/** Every bar: rounded, and parted from its neighbours by the card's background. */
const BAR = {
  radius: TRACE_RADIUS,
  stroke: TRACE_GAP,
  strokeWidth: 2,
  isAnimationActive: false,
} as const;

const SPLIT_FILL: Readonly<Record<TraceTimeShare['key'], TraceFill>> = {
  model: 'clear',
  tools: 'hatch',
  guardrails: 'shade1',
  hooks: 'shade3',
  other: 'shade2',
};
const TOKEN_FILL: Readonly<Record<TraceTokenKey, TraceFill>> = {
  fresh: 'clear',
  cached: 'hatch',
  output: 'shade1',
};

/** A chart's key: each series' swatch and name, with its total at the end. */
function Legend({
  items,
}: {
  items: readonly { fill: TraceFill; label: string; value: string }[];
}) {
  return (
    <VStack gap={1}>
      {items.map((item) => (
        <HStack key={item.label} gap={2} align="center" justify="between">
          <HStack gap={2} align="center">
            <TraceSwatch fill={item.fill} />
            <Text type="supporting" color="secondary">
              {item.label}
            </Text>
          </HStack>
          <Text type="supporting" hasTabularNumbers>
            {item.value}
          </Text>
        </HStack>
      ))}
    </VStack>
  );
}

/** One bar split into shares, each rounded and parted from the next. */
function ShareBar({
  parts,
}: {
  parts: readonly { key: string; fill: TraceFill; value: number }[];
}) {
  const total = parts.reduce((sum, part) => sum + part.value, 0);
  return (
    <ChartFrame>
      <ResponsiveContainer
        width="100%"
        height={SHARE_PX}
        initialDimension={{ width: FIRST_WIDTH_PX, height: SHARE_PX }}
      >
        <BarChart
          data={[Object.fromEntries(parts.map((part) => [part.key, part.value]))]}
          layout="vertical"
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          barCategoryGap={0}
          accessibilityLayer={false}
        >
          <XAxis type="number" domain={[0, total]} hide />
          <YAxis type="category" hide />
          {parts.map((part) => (
            <Bar
              key={part.key}
              dataKey={part.key}
              stackId="share"
              fill={traceFill(part.fill)}
              {...BAR}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** A card of where time went: the total, the model's share of it, a plot, and each share. */
function TimeCard({
  title,
  shares,
  children,
}: {
  title: string;
  shares: readonly TraceTimeShare[];
  children: ReactNode;
}) {
  const { t, locale } = useTraceFormat();
  if (shares.length === 0) return null;
  const { value, note, parts } = traceTimeText(t, locale, shares);
  return (
    <ChartCard title={title} value={value} note={note}>
      {children}
      <Legend items={parts.map((part) => ({ ...part, fill: SPLIT_FILL[part.key] }))} />
    </ChartCard>
  );
}

/** A turn's time by where it went: what share went to the model, the bar, and each share. */
function TurnSplitCard({ split }: { split: TraceTimeSplit }) {
  const { t } = useTraceFormat();
  const shares = traceTimeShares([split]);
  return (
    <TimeCard title={t('@theorem.panel.trace.time')} shares={shares}>
      <ShareBar
        parts={shares
          .filter((part) => part.isDrawn)
          .map(({ key, ms }) => ({ key, fill: SPLIT_FILL[key], value: ms }))}
      />
    </TimeCard>
  );
}

/** One column of a tokens chart: a model call, or a whole turn. */
type TokenRow = TraceTokens & {
  index: number;
  title: string;
  ms: number;
  open: () => void;
};

function TokenTip({ active, payload }: TooltipContentProps) {
  const { t, locale } = useTraceFormat();
  const row = payload?.[0]?.payload as TokenRow | undefined;
  if (!active || !row) return null;
  const tip = traceTokensTip(t, locale, row.ms, row);
  return (
    <ChartTip>
      <VStack gap={0}>
        <Text weight="medium">{row.title}</Text>
        <Text type="supporting" hasTabularNumbers>
          {tip.detail}
        </Text>
        <Text type="supporting" color="secondary" hasTabularNumbers>
          {tip.summary}
        </Text>
      </VStack>
    </ChartTip>
  );
}

/** Columns of stacked series, one per row; a column opens its row. */
function Columns<Row extends { index: number; open: () => void }>({
  rows,
  keys,
  fills,
  tip,
}: {
  rows: readonly Row[];
  keys: readonly string[];
  fills: Readonly<Record<string, TraceFill>>;
  tip: (props: TooltipContentProps) => ReactNode;
}) {
  return (
    <ChartFrame>
      <ResponsiveContainer
        width="100%"
        height={CHART_PX}
        initialDimension={{ width: FIRST_WIDTH_PX, height: CHART_PX }}
      >
        <BarChart
          data={rows}
          margin={{ top: 0, right: 0, bottom: 0, left: 0 }}
          accessibilityLayer={false}
          barCategoryGap="24%"
          maxBarSize={24}
          onClick={(state) => rows[Number(state?.activeIndex)]?.open()}
          style={{ cursor: 'pointer' }}
        >
          <XAxis dataKey="index" tick={TRACE_TICK} tickLine={false} axisLine={false} height={18} />
          <YAxis hide />
          <Tooltip
            content={tip}
            cursor={{ fill: 'var(--color-overlay-hover)', radius: TRACE_RADIUS }}
            isAnimationActive={false}
          />
          {keys.map((key) => (
            <Bar
              key={key}
              dataKey={key}
              stackId="stack"
              fill={traceFill(fills[key] ?? 'clear')}
              {...BAR}
            />
          ))}
        </BarChart>
      </ResponsiveContainer>
    </ChartFrame>
  );
}

/** Tokens stacked new, cached, and written per row: the total, the columns, and each series' sum. */
function TokensCard({ title, rows }: { title: string; rows: readonly TokenRow[] }) {
  const { t, locale } = useTraceFormat();
  const sums = tokenSums(rows);
  if (sums.total === 0) return null;
  const { value, note, parts } = traceTokensText(t, locale, sums);
  return (
    <ChartCard title={title} value={value} note={note}>
      <Columns
        rows={rows}
        keys={parts.map((part) => part.key)}
        fills={TOKEN_FILL}
        tip={(props) => <TokenTip {...props} />}
      />
      <Legend items={parts.map((part) => ({ ...part, fill: TOKEN_FILL[part.key] }))} />
    </ChartCard>
  );
}

/** A turn's model calls as token rows. */
function useCallRows(root: TraceNode, onSelect: (node: TraceNode) => void): TokenRow[] {
  const { t } = useTraceFormat();
  return useMemo(
    () =>
      modelCalls(root).map((node, position) => ({
        index: position + 1,
        title: t('@theorem.panel.trace.charts.call', { index: position + 1 }),
        ms: node.durationMs,
        ...callTokens(node),
        open: () => onSelect(node),
      })),
    [root, onSelect, t],
  );
}

/** The steps that took longest, longest first, filled by who acted. A bar opens its step. */
function SlowestCard({ root, onSelect }: { root: TraceNode; onSelect: (node: TraceNode) => void }) {
  const format = useTraceFormat();
  const { t } = format;
  const slowest = useMemo(
    () =>
      slowestSteps(root).map(({ node, call }) => ({
        node,
        bar: {
          id: node.id,
          name: slowStepName(t, traceName(node), call),
          value: node.durationMs,
          detail: traceLine(t, [node.meta.label, traceOutcome(node)?.label ?? '']),
          fill: ACTOR_FILL[traceActor(node)],
        } satisfies RankedBar,
      })),
    [root, t],
  );
  const top = slowest[0];
  if (!top) return null;
  return (
    <ChartCard
      title={t('@theorem.panel.trace.charts.slowest')}
      value={format.duration(top.bar.value)}
      note={top.bar.name}
    >
      <RankedBars
        rows={slowest.map(({ bar }) => bar)}
        format={format.duration}
        onSelect={(bar) => {
          const step = slowest.find((each) => each.bar.id === bar.id);
          if (step) onSelect(step.node);
        }}
      />
    </ChartCard>
  );
}

/** Where a turn's time, tokens, and slowest steps went. A bar opens its span. */
export function TraceCharts({
  root,
  split,
  onSelect,
}: {
  root: TraceNode;
  split: TraceTimeSplit;
  onSelect: (node: TraceNode) => void;
}) {
  const { t } = useTraceFormat();
  const callRows = useCallRows(root, onSelect);
  return (
    <Grid columns={{ minWidth: 260, repeat: 'fit' }} gap={3}>
      <TurnSplitCard split={split} />
      <TokensCard title={t('@theorem.panel.trace.charts.calls')} rows={callRows} />
      <SlowestCard root={root} onSelect={onSelect} />
    </Grid>
  );
}

type TurnTimeRow = TraceTimeSplit & { index: number; title: string; open: () => void };

function TurnTimeTip({ active, payload }: TooltipContentProps) {
  const format = useTraceFormat();
  const { t } = format;
  const row = payload?.[0]?.payload as TurnTimeRow | undefined;
  if (!active || !row) return null;
  return (
    <ChartTip>
      <VStack gap={0}>
        <Text weight="medium">{row.title}</Text>
        {TIME_KEYS.filter((key) => row[key] > 0).map((key) => (
          <Text key={key} type="supporting" hasTabularNumbers>
            {[traceTimeLabel(t, key), format.duration(row[key])].join(
              t('@theorem.panel.trace.separator'),
            )}
          </Text>
        ))}
      </VStack>
    </ChartTip>
  );
}

/** Each turn's time by where it went, stacked: the conversation's total and each share's sum. */
function TurnTimeCard({ rows, isCalls }: { rows: readonly TurnTimeRow[]; isCalls: boolean }) {
  const { t } = useTraceFormat();
  return (
    <TimeCard
      title={t(
        isCalls ? '@theorem.panel.trace.charts.callTime' : '@theorem.panel.trace.charts.turnTime',
      )}
      shares={traceTimeShares(rows)}
    >
      <Columns
        rows={rows}
        keys={TIME_KEYS}
        fills={SPLIT_FILL}
        tip={(props) => <TurnTimeTip {...props} />}
      />
    </TimeCard>
  );
}

/** The whole conversation: each turn's time and tokens. A column opens its turn. */
export function ConversationCharts({
  turns,
  onPick,
}: {
  turns: readonly TraceTurn[];
  onPick: (index: number) => void;
}) {
  const { t } = useTraceFormat();
  const isCalls = isCallTrace(turns);
  const column = isCalls
    ? '@theorem.panel.trace.charts.hostCall'
    : '@theorem.panel.trace.charts.turn';
  const time = useMemo<TurnTimeRow[]>(
    () =>
      turns.map((turn, position) => ({
        index: position + 1,
        title: t(column, { index: position + 1 }),
        ...turn.split,
        open: () => onPick(position),
      })),
    [turns, onPick, t, column],
  );
  const tokens = useMemo<TokenRow[]>(
    () =>
      turns.map(({ totals }, position) => ({
        index: position + 1,
        title: t(column, { index: position + 1 }),
        ms: totals.durationMs,
        ...turnTokens(totals),
        open: () => onPick(position),
      })),
    [turns, onPick, t, column],
  );
  return (
    <Grid columns={{ minWidth: 260, repeat: 'fit' }} gap={3}>
      <TurnTimeCard rows={time} isCalls={isCalls} />
      <TokensCard title={t('@theorem.panel.trace.charts.turnTokens')} rows={tokens} />
    </Grid>
  );
}
