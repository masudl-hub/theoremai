import { HStack } from '@astryxdesign/core/HStack';
import { useLocale } from '@astryxdesign/core/i18n';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { type ResultChart, withUnit } from '@theoremjs/web/client';
import { useMemo } from 'react';
import {
  Bar,
  BarChart,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  type TooltipContentProps,
  XAxis,
  YAxis,
} from 'recharts';
import { type TimePoint, type TimeReading, timeReading } from './chart-rules.ts';
import { ChartFrame, ChartTip, FIRST_WIDTH_PX } from './TraceOverview.tsx';
import {
  ChartCard,
  TRACE_GAP,
  TRACE_RADIUS,
  TRACE_TICK,
  TRACE_TICK_SIZE,
  type TraceFill,
  TraceSwatch,
  traceFill,
} from './trace-patterns.tsx';

/**
 * A tool result's charts, drawn as the trace draws its own: the same card,
 * fills, ticks, and hover card. Recharts loads with this module, only when a
 * result has a chart.
 *
 * @module
 */

/** Height of a time chart's plot, in pixels. */
const CHART_PX = 140;
/** Height of one row of a ranking, in pixels. */
const BAR_ROW_PX = 22;
const BAR = {
  radius: TRACE_RADIUS,
  stroke: TRACE_GAP,
  strokeWidth: 2,
  isAnimationActive: false,
} as const;
/** Each overlaid series, in the trace's order. */
const SERIES_FILL: readonly TraceFill[] = ['clear', 'shade1', 'shade2'];

type TimeChart = Extract<ResultChart, { kind: 'time' }>;
type CategoryChart = Extract<ResultChart, { kind: 'category' }>;

/** A number of a chart: two decimals at most, with its unit. */
function useNumber(): (value: number, unit?: string) => string {
  const locale = useLocale();
  return useMemo(() => {
    const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
    return (value, unit) => withUnit(decimal.format(value), unit);
  }, [locale]);
}

/** A time chart's rows as its reading takes them: dates, and each series' numbers. */
function useTimeReading(chart: TimeChart): TimeReading | undefined {
  const locale = useLocale();
  return useMemo(
    () =>
      timeReading(
        locale,
        chart.rows.map((row) => String(row[chart.x])),
        chart.series.map(({ key, unit }) => ({
          ...(unit !== undefined && { unit }),
          values: chart.rows.map((row) => {
            const value = row[key];
            return typeof value === 'number' ? value : null;
          }),
        })),
      ),
    [chart, locale],
  );
}

function TimeTip({ active, payload, chart }: TooltipContentProps & { chart: TimeChart }) {
  const number = useNumber();
  const point = payload?.[0]?.payload as TimePoint | undefined;
  if (!active || !point) return null;
  const isMany = chart.series.length > 1;
  return (
    <ChartTip>
      <VStack gap={0}>
        <Text weight="medium">{point.when}</Text>
        {chart.series.map((series, index) => {
          const value = point.values[index];
          return typeof value === 'number' ? (
            <HStack key={series.key} gap={2} vAlign="center">
              {isMany ? <TraceSwatch fill={SERIES_FILL[index] ?? 'clear'} /> : null}
              <Text type="supporting" hasTabularNumbers>
                {isMany ? `${series.label} ` : ''}
                {number(value, series.unit)}
              </Text>
            </HStack>
          ) : null;
        })}
      </VStack>
    </ChartTip>
  );
}

/** One or more series over time: the first reading as the figure, the span of every reading as its note. */
function TimeCard({ chart }: { chart: TimeChart }) {
  const number = useNumber();
  const reading = useTimeReading(chart);
  if (!reading) return null;
  const { points, ticks } = reading;
  return (
    <ChartCard title={chart.title} value={reading.value} note={reading.note}>
      <ChartFrame>
        <ResponsiveContainer
          width="100%"
          height={CHART_PX}
          initialDimension={{ width: FIRST_WIDTH_PX, height: CHART_PX }}
        >
          <LineChart
            data={points}
            margin={{ top: 4, right: 4, bottom: 0, left: 0 }}
            accessibilityLayer={false}
          >
            <XAxis
              dataKey="at"
              type="number"
              scale="time"
              domain={['dataMin', 'dataMax']}
              ticks={ticks}
              tick={TRACE_TICK}
              tickLine={false}
              axisLine={false}
              tickFormatter={(at: number) => points.find((point) => point.at === at)?.tick ?? ''}
              minTickGap={16}
            />
            <YAxis
              tick={TRACE_TICK}
              tickLine={false}
              axisLine={false}
              width={36}
              domain={['auto', 'auto']}
              tickFormatter={(value: number) => number(value)}
            />
            <Tooltip
              content={(props) => <TimeTip {...props} chart={chart} />}
              cursor={{ stroke: 'var(--color-border-emphasized)' }}
              isAnimationActive={false}
            />
            {chart.series.map((series, index) => (
              <Line
                key={series.key}
                type="monotone"
                dataKey={(point: TimePoint) => point.values[index]}
                stroke={traceFill(SERIES_FILL[index] ?? 'clear')}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 3, strokeWidth: 0 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </ChartFrame>
      {chart.series.length > 1 ? (
        <HStack gap={3} wrap="wrap">
          {chart.series.map((series, index) => (
            <HStack key={series.key} gap={2} vAlign="center">
              <TraceSwatch fill={SERIES_FILL[index] ?? 'clear'} />
              <Text type="supporting" color="secondary">
                {series.label}
              </Text>
            </HStack>
          ))}
        </HStack>
      ) : null}
    </ChartCard>
  );
}

type BarRow = CategoryChart['rows'][number] & { id: string };

function BarTip({ active, payload, chart }: TooltipContentProps & { chart: CategoryChart }) {
  const number = useNumber();
  const row = payload?.[0]?.payload as BarRow | undefined;
  if (!active || !row) return null;
  return (
    <ChartTip>
      <VStack gap={0}>
        <Text weight="medium">{row.label}</Text>
        <Text type="supporting" hasTabularNumbers>
          {number(row.value, chart.series.unit)}
        </Text>
      </VStack>
    </ChartTip>
  );
}

/** Rows ranked by one number, largest first, drawn like the trace's slowest steps. */
function CategoryCard({ chart }: { chart: CategoryChart }) {
  const number = useNumber();
  const rows = useMemo<BarRow[]>(
    () => chart.rows.map((row, index) => ({ ...row, id: String(index) })),
    [chart],
  );
  const [top] = rows;
  if (!top) return null;
  const height = rows.length * BAR_ROW_PX;
  return (
    <ChartCard title={chart.title} value={number(top.value, chart.series.unit)} note={top.label}>
      <ChartFrame>
        <ResponsiveContainer
          width="100%"
          height={height}
          initialDimension={{ width: FIRST_WIDTH_PX, height }}
        >
          <BarChart
            data={rows}
            layout="vertical"
            margin={{ top: 0, right: 56, bottom: 0, left: 0 }}
            accessibilityLayer={false}
            barCategoryGap={5}
          >
            <XAxis type="number" hide />
            <YAxis
              type="category"
              dataKey="id"
              width={104}
              tick={TRACE_TICK}
              tickLine={false}
              axisLine={false}
              interval={0}
              tickFormatter={(id: string) => {
                const label = rows[Number(id)]?.label ?? '';
                return label.length > 15 ? `${label.slice(0, 14)}…` : label;
              }}
            />
            <Tooltip
              content={(props) => <BarTip {...props} chart={chart} />}
              cursor={{ fill: 'var(--color-overlay-hover)', radius: TRACE_RADIUS }}
              isAnimationActive={false}
            />
            <Bar
              dataKey="value"
              {...BAR}
              label={{
                position: 'right',
                fill: 'var(--color-text-secondary)',
                fontSize: TRACE_TICK_SIZE,
                formatter: (value) => number(Number(value), chart.series.unit),
              }}
            >
              {rows.map((row, index) => (
                <Cell key={row.id} fill={traceFill(index === 0 ? 'clear' : 'shade2')} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>
    </ChartCard>
  );
}

/** One chart in its card: a series over time as lines, one over names as bars. */
export function ToolResultChart({ chart }: { chart: ResultChart }) {
  return chart.kind === 'time' ? <TimeCard chart={chart} /> : <CategoryCard chart={chart} />;
}
