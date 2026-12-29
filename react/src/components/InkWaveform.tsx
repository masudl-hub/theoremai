import { type RefObject, useEffect, useMemo, useRef } from 'react';
import {
  computeInkBarTargets,
  INK_WAVE_BAR_COUNT,
  INK_WAVE_HERO_BAR_COUNT,
  type InkWaveStatus,
  inkWaveDriver,
  inkWavePhases,
} from '../client/ink-waveform.ts';

/** Mic and speaker levels. A host on the audio clock writes this; the bars read it each frame. */
export type InkWaveLevels = { input: number; output: number };

export type InkWaveformProps = {
  status?: InkWaveStatus;
  inputLevel?: number;
  outputLevel?: number;
  /**
   * Latest levels, read each frame. When set, it wins over `inputLevel` and
   * `outputLevel`, so a host can move the bars without rendering.
   */
  levelsRef?: RefObject<InkWaveLevels>;
  toolActive?: boolean;
  frozen?: boolean;
  variant?: 'default' | 'hero' | 'pill' | 'strip';
};

type Snap = {
  status: InkWaveStatus;
  inputLevel: number;
  outputLevel: number;
  levelsRef: RefObject<InkWaveLevels> | undefined;
  toolActive: boolean;
  frozen: boolean;
};

const REST_HEIGHT = 0.06;
/** A frozen bar this close to its target no longer visibly moves. */
const SETTLED_HEIGHT = 0.002;

/**
 * Each variant's drawing space. `strokeWidth` is in screen pixels for a wave that stretches to its
 * box (`preserveAspect: 'none'`): its lines keep their weight at any size, and its tallest bar
 * stops inside the box. Only `default` keeps its shape, and scales its lines with it.
 */
const WAVE_CONFIG = {
  hero: {
    viewWidth: 960,
    viewHeight: 720,
    preserveAspect: 'none',
    strokeWidth: 2,
    barCount: INK_WAVE_HERO_BAR_COUNT,
  },
  pill: {
    viewWidth: 480,
    viewHeight: 120,
    preserveAspect: 'none',
    strokeWidth: 2,
    barCount: INK_WAVE_BAR_COUNT,
  },
  strip: {
    viewWidth: 1600,
    viewHeight: 48,
    preserveAspect: 'none',
    strokeWidth: 2,
    barCount: 120,
  },
  default: {
    viewWidth: 480,
    viewHeight: 320,
    preserveAspect: 'xMidYMax meet',
    strokeWidth: 2,
    barCount: INK_WAVE_BAR_COUNT,
  },
} as const;

function resolveWaveDimensions(variant: NonNullable<InkWaveformProps['variant']>) {
  const cfg = WAVE_CONFIG[variant] ?? WAVE_CONFIG.default;
  const barGap = (cfg.viewWidth - cfg.strokeWidth * cfg.barCount) / (cfg.barCount + 1);
  return { ...cfg, barGap };
}

/** One frame's bar targets. The live ref's levels win over the last render's; a frozen wave moves to none. */
function frameTargets(snap: Snap, phases: readonly number[], timeMs: number) {
  const { input, output } = snap.levelsRef?.current ?? {
    input: snap.inputLevel,
    output: snap.outputLevel,
  };
  const heard = snap.frozen ? { input: 0, output: 0 } : { input, output };
  return computeInkBarTargets({
    phases,
    timeMs,
    driver: inkWaveDriver(snap.status, snap.toolActive, input, output, snap.frozen),
    inputLevel: heard.input,
    outputLevel: heard.output,
    frozen: snap.frozen,
  });
}

/**
 * Paints bar heights onto the mounted lines. The motion is the same as
 * `computeInkBarTargets` plus the per-frame ease; React never sees a frame,
 * so a strip of bars does not reconcile on the audio clock. A frozen wave stops
 * asking for frames once its bars are still: every frame re-lays out the page
 * around the lines, however far off screen they are.
 */
function usePaintedWave(
  svgRef: RefObject<SVGSVGElement | null>,
  snapRef: RefObject<Snap>,
  phases: readonly number[],
  barCount: number,
  viewHeight: number,
  frozen: boolean,
) {
  const heightsRef = useRef<Float64Array | null>(null);
  useEffect(() => {
    const svg = svgRef.current;
    if (!svg) return;
    const lines = svg.children;
    const count = Math.min(barCount, lines.length);
    // why: Heights outlive the effect, so a wave that freezes or thaws moves on from where it stood.
    let heights = heightsRef.current;
    if (heights?.length !== count) {
      heights = new Float64Array(count).fill(REST_HEIGHT);
      heightsRef.current = heights;
    }
    const bars = heights;
    const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
    let frame = 0;
    const tick = (time: number) => {
      const snap = snapRef.current;
      const targets = frameTargets(snap, phases, time);
      // why: Reduced motion keeps the voice visible, but its bars follow it slowly.
      const alpha = snap.frozen ? 0.2 : calm?.matches ? 0.04 : 0.14;
      let moved = 0;
      for (let index = 0; index < count; index++) {
        const height = bars[index] + (targets[index] - bars[index]) * alpha;
        bars[index] = height;
        moved = Math.max(moved, Math.abs(targets[index] - height));
        (lines[index] as SVGLineElement).y2.baseVal.value = viewHeight - height * (viewHeight - 4);
      }
      if (!frozen || moved >= SETTLED_HEIGHT) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [svgRef, snapRef, phases, barCount, viewHeight, frozen]);
}

export function InkWaveform({
  status = 'disconnected',
  inputLevel = 0,
  outputLevel = 0,
  levelsRef,
  toolActive = false,
  frozen = false,
  variant = 'default',
}: InkWaveformProps) {
  const { viewWidth, viewHeight, preserveAspect, strokeWidth, barCount, barGap } =
    resolveWaveDimensions(variant);
  const phases = useMemo(() => inkWavePhases(barCount), [barCount]);
  const xs = useMemo(() => {
    const next = new Array<number>(barCount);
    for (let index = 0; index < barCount; index++) {
      next[index] = barGap + index * (strokeWidth + barGap) + strokeWidth / 2;
    }
    return next;
  }, [barCount, barGap, strokeWidth]);
  const svgRef = useRef<SVGSVGElement>(null);
  const snapRef = useRef<Snap>({
    status,
    inputLevel,
    outputLevel,
    levelsRef,
    toolActive,
    frozen,
  });
  snapRef.current.status = status;
  snapRef.current.inputLevel = inputLevel;
  snapRef.current.outputLevel = outputLevel;
  snapRef.current.levelsRef = levelsRef;
  snapRef.current.toolActive = toolActive;
  snapRef.current.frozen = frozen;
  usePaintedWave(svgRef, snapRef, phases, barCount, viewHeight, frozen);

  const className = [
    'ink-wave',
    variant === 'hero' ? 'ink-wave--hero' : '',
    variant === 'pill' ? 'ink-wave--pill' : '',
    variant === 'strip' ? 'ink-wave--strip' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const restY = viewHeight - REST_HEIGHT * (viewHeight - 4);
  // why: A stretched wave would stretch its lines too: as thick as the box is wide.
  const stretches = preserveAspect === 'none';

  return (
    <svg
      ref={svgRef}
      className={className}
      aria-hidden="true"
      viewBox={`0 0 ${String(viewWidth)} ${String(viewHeight)}`}
      preserveAspectRatio={preserveAspect}
      // why: Attribute defaults for hosts without ink-controls.css (the Astryx UI);
      // the live stylesheet overrides them where it loads.
      width="100%"
      height="100%"
    >
      {xs.map((x) => (
        <line
          // why: y2 moves every frame, outside React. Keying on the height would remount the
          // line and restart its entrance. A bar's x is its own and never moves.
          key={x}
          className="ink-wave__bar"
          x1={x}
          x2={x}
          y1={viewHeight}
          y2={restY}
          strokeWidth={strokeWidth}
          stroke="currentColor"
          // why: A butt end stops at y2, inside the box; a square one reaches past the top.
          strokeLinecap="butt"
          vectorEffect={stretches ? 'non-scaling-stroke' : undefined}
        />
      ))}
    </svg>
  );
}
