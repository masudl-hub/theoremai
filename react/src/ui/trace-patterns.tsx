import { Card } from '@astryxdesign/core/Card';
import { HStack } from '@astryxdesign/core/HStack';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { VStack } from '@astryxdesign/core/VStack';
import type { ComponentProps, CSSProperties, ReactNode } from 'react';
import type { TraceActor } from '../client/trace-story.ts';

/**
 * The trace charts' fills, one per series in order: the first is clear (a
 * solid), the second a fine hatch, and the rest shades of deep navy (#0D1E37).
 * Only a failure leaves the ramp, for oxblood. Also the card each chart
 * sits in, which decision answers share.
 *
 * @module
 */

export type TraceFill = 'clear' | 'hatch' | 'shade1' | 'shade2' | 'shade3' | 'failed';

// why: Each paint is a `--theorem-trace-*` property with Theorem's colour behind it, so a host
// sets its own in CSS. Plain string literals, so a style checker can follow an import to them.
const TRACE_CLEAR = 'var(--theorem-trace-clear, light-dark(#0d1e37, #b4c6e2))';
const TRACE_SHADE_1 = 'var(--theorem-trace-shade-1, light-dark(#3b5580, #6582ad))';
const TRACE_SHADE_2 = 'var(--theorem-trace-shade-2, light-dark(#7f95b7, #3b5078))';
const TRACE_SHADE_3 = 'var(--theorem-trace-shade-3, light-dark(#bcc8da, #22345a))';
const HATCH_BASE = 'var(--theorem-trace-hatch-base, light-dark(#e4e7ec, #2b2f36))';
const HATCH_STRIPE = 'var(--theorem-trace-hatch-stripe, light-dark(#9aa3b1, #6b727d))';
/** Whatever failed: oxblood, deep in light mode and softened in dark. */
export const TRACE_FAILED = 'var(--theorem-trace-failed, light-dark(#8e2a28, #cd5f55))';

const SOLID: Readonly<Record<Exclude<TraceFill, 'hatch'>, string>> = {
  clear: TRACE_CLEAR,
  shade1: TRACE_SHADE_1,
  shade2: TRACE_SHADE_2,
  shade3: TRACE_SHADE_3,
  failed: TRACE_FAILED,
};

/** The size of a chart's axis and row labels. */
export const TRACE_TICK_SIZE = 'var(--theorem-trace-tick-size, 11px)';
/** How a chart's axis labels are drawn. */
export const TRACE_TICK = {
  fill: 'var(--color-text-secondary)',
  fontSize: TRACE_TICK_SIZE,
} as const;

/** Corner radius of every bar, in pixels. */
export const TRACE_RADIUS = 4;
/** Paints the gap between stacked segments: the chart card's own background. */
export const TRACE_GAP = 'var(--color-background-surface)';

/** Each actor's fill: the model clear, tools hatched, the rest in shades. */
export const ACTOR_FILL: Readonly<Record<TraceActor, TraceFill>> = {
  model: 'clear',
  tool: 'hatch',
  host: 'shade1',
  theorem: 'shade2',
  user: 'shade3',
  error: 'failed',
};

/** The paint for a fill; the hatch lives in {@link TracePatterns}. */
export function traceFill(fill: TraceFill): string {
  return fill === 'hatch' ? 'url(#trace-fill-hatch)' : SOLID[fill];
}

/** The hatch, once per panel; charts anywhere in the document refer to it by id. */
export function TracePatterns() {
  return (
    <svg aria-hidden width={0} height={0} style={{ position: 'absolute' }}>
      <defs>
        <pattern
          id="trace-fill-hatch"
          width={3}
          height={3}
          patternUnits="userSpaceOnUse"
          patternTransform="rotate(45)"
        >
          <rect width={3} height={3} fill={HATCH_BASE} />
          <line x1={0} y1={0} x2={0} y2={3} stroke={HATCH_STRIPE} strokeWidth={1.2} />
        </pattern>
      </defs>
    </svg>
  );
}

/** A legend's key: a small rounded square in the fill. */
export function TraceSwatch({ fill }: { fill: TraceFill }) {
  return (
    <svg aria-hidden width={10} height={10} style={{ display: 'block', flexShrink: 0 }}>
      <rect width={10} height={10} rx={2} fill={traceFill(fill)} />
    </svg>
  );
}

/** Every console card, request, response and result alike: one ground and one radius. A flush page points the ground at the muted one. */
export const CONSOLE_CARD = {
  background: 'var(--theorem-console-card, var(--color-background-surface))',
  borderRadius: 'var(--radius-page)',
} as CSSProperties;

/** A chart's content: its name, one figure that answers it, then the chart and its key. */
export function ChartBody({
  title,
  value,
  note,
  aside,
  detail,
  children,
}: {
  title: string;
  value: ReactNode;
  note?: ReactNode;
  /** A line under the title that says more, cut to two lines with the rest on hover. */
  detail?: string;
  /** A control beside the title, such as a switch between views. */
  aside?: ReactNode;
  children?: ReactNode;
}) {
  const titled = (
    <Text type="supporting" color="secondary">
      {title}
    </Text>
  );
  const heading = detail ? (
    <VStack gap={1}>
      {titled}
      <Text type="supporting" maxLines={2}>
        {detail}
      </Text>
    </VStack>
  ) : (
    titled
  );
  return (
    <VStack gap={3}>
      {aside ? (
        <HStack gap={3} vAlign="center">
          <StackItem size="fill">{heading}</StackItem>
          {aside}
        </HStack>
      ) : (
        heading
      )}
      {/* why: HStack aligns boxes, not text; the figure and its note share a baseline. */}
      <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', columnGap: 8 }}>
        <Text size="2xl" weight="medium" hasTabularNumbers>
          {value}
        </Text>
        {note ? (
          <Text type="supporting" hasTabularNumbers>
            <span style={{ color: TRACE_CLEAR }}>{note}</span>
          </Text>
        ) : null}
      </div>
      {children}
    </VStack>
  );
}

/** A chart as a card. */
export function ChartCard(props: ComponentProps<typeof ChartBody>) {
  return (
    <Card variant="muted" padding={4} style={CONSOLE_CARD}>
      <ChartBody {...props} />
    </Card>
  );
}
