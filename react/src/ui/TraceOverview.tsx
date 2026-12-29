import { Button } from '@astryxdesign/core/Button';
import { Card } from '@astryxdesign/core/Card';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import { type ReactNode, useEffect, useRef } from 'react';
import { isCallTrace, type TraceLatency, type TraceTurn } from '../client/trace-story.ts';
import type { TraceTotals } from '../client/trace-view.ts';
import { Icons } from './icons.ts';
import { useTraceFormat } from './TraceValues.tsx';
import { TRACE_FAILED } from './trace-patterns.tsx';
import { guardrailStat, type TraceStat, turnStats } from './trace-rules.ts';

/** Width a chart draws at before it has measured its column: the panel's narrowest. */
export const FIRST_WIDTH_PX = 280;

/**
 * Holds a chart. Recharts makes its layers focusable, so a click would move
 * focus into the SVG and draw the browser's ring; a press here keeps focus
 * where it was. Clicks and pointer drags still reach the chart.
 */
export function ChartFrame({ children }: { children: ReactNode }) {
  const frame = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = frame.current;
    // why: A native listener keeps the frame a plain element; it is not a control, so it takes no role.
    const keepFocus = (event: MouseEvent) => event.preventDefault();
    node?.addEventListener('mousedown', keepFocus);
    return () => node?.removeEventListener('mousedown', keepFocus);
  }, []);
  return <div ref={frame}>{children}</div>;
}

/** A chart's hover card, drawn like Astryx's own tooltip. */
export function ChartTip({ children }: { children: ReactNode }) {
  return (
    <div
      style={{
        background: 'var(--color-background-popover)',
        border: 'var(--theorem-trace-tip-border, 1px solid var(--color-border))',
        borderRadius: 'var(--radius-element)',
        padding: 'var(--theorem-trace-tip-padding, 6px 8px)',
        boxShadow: 'var(--shadow-med)',
        pointerEvents: 'none',
      }}
    >
      {children}
    </div>
  );
}

/** Which turn is open: its name, the previous and next turn, then `end`. */
export function TurnPicker({
  turns,
  index,
  onChange,
  onBack,
  end,
}: {
  turns: readonly TraceTurn[];
  index: number;
  onChange: (index: number) => void;
  /** Leaves the turn for the whole conversation; absent when there is only the one turn. */
  onBack?: (() => void) | undefined;
  end?: ReactNode;
}) {
  const { t } = useTraceFormat();
  const turn = turns[index];
  if (!turn) return null;
  const isCalls = isCallTrace(turns);
  return (
    <VStack gap={1} hAlign="start">
      {onBack ? (
        <Button
          label={t(
            isCalls ? '@theorem.panel.trace.calls.back' : '@theorem.panel.trace.conversation.back',
          )}
          variant="ghost"
          size="sm"
          icon={<Icon icon={Icons.back} />}
          onClick={onBack}
        />
      ) : null}
      <HStack gap={1} align="center" justify="between" width="100%">
        <HStack gap={2} align="center">
          <Text weight="semibold">
            {t('@theorem.panel.trace.turn', {
              label: turn.node.meta.label,
              index: index + 1,
              count: turns.length,
            })}
          </Text>
          {turn.node.meta.subject ? (
            <Text color="secondary" maxLines={1}>
              {turn.node.meta.subject}
            </Text>
          ) : null}
        </HStack>
        <HStack gap={0}>
          <IconButton
            label={t(
              isCalls ? '@theorem.panel.trace.calls.previous' : '@theorem.panel.trace.previous',
            )}
            icon={<Icon icon={Icons.previous} />}
            variant="ghost"
            size="sm"
            isDisabled={index === 0}
            onClick={() => onChange(index - 1)}
          />
          <IconButton
            label={t(isCalls ? '@theorem.panel.trace.calls.next' : '@theorem.panel.trace.next')}
            icon={<Icon icon={Icons.next} />}
            variant="ghost"
            size="sm"
            isDisabled={index === turns.length - 1}
            onClick={() => onChange(index + 1)}
          />
          {end}
        </HStack>
      </HStack>
    </VStack>
  );
}

/** One figure in a card: its name, the figure, and lines that say more. */
export function ChartStat({
  label,
  value,
  detail,
}: {
  label: string;
  value: ReactNode;
  detail?: ReactNode | readonly ReactNode[];
}) {
  return (
    <Card padding={3} variant="muted" style={{ background: 'var(--color-background-surface)' }}>
      <VStack gap={1}>
        <Text type="supporting" color="secondary">
          {label}
        </Text>
        <Text type="large" weight="semibold" hasTabularNumbers>
          {value}
        </Text>
        <VStack gap={0}>
          {[detail]
            .flat()
            .filter(Boolean)
            .map((line) => (
              <Text key={String(line)} type="supporting" color="secondary" hasTabularNumbers>
                {line}
              </Text>
            ))}
        </VStack>
      </VStack>
    </Card>
  );
}

function Stat({ stat }: { stat: TraceStat }) {
  return (
    <ChartStat
      label={stat.label}
      value={stat.value}
      detail={stat.lines.map((line) =>
        stat.isFailed ? (
          <span key={line} style={{ color: TRACE_FAILED }}>
            {line}
          </span>
        ) : (
          line
        ),
      )}
    />
  );
}

/** A turn's guardrail figures alone, as {@link TurnStats} lays them out. */
export function GuardrailStats({ latency }: { latency: TraceLatency }) {
  const { t } = useTraceFormat();
  if (!latency.guardrails) return null;
  return (
    <Grid columns={{ minWidth: 120, repeat: 'fit' }} gap={2}>
      <Stat stat={guardrailStat(t, latency.guardrails)} />
    </Grid>
  );
}

/**
 * Duration, first text, cost, tokens, steps, and guardrails of the open turn;
 * a total the trace did not record is left out.
 */
export function TurnStats({
  totals,
  tools,
  latency,
}: {
  totals: TraceTotals;
  tools: number;
  latency?: TraceLatency;
}) {
  const { t, locale } = useTraceFormat();
  return (
    <Grid columns={{ minWidth: 120, repeat: 'fit' }} gap={2}>
      {turnStats(t, locale, totals, tools, latency).map((stat) => (
        <Stat key={stat.key} stat={stat} />
      ))}
    </Grid>
  );
}
