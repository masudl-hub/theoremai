import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { Card } from '@astryxdesign/core/Card';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import type { DefinedTheme } from '@astryxdesign/core/theme';
import { VStack } from '@astryxdesign/core/VStack';
import type { CSSProperties, ReactNode } from 'react';
import { InkWaveform } from '../components/InkWaveform.tsx';
import type { LiveCall } from '../components/live/use-live-call.ts';
import { useSecondTicker } from '../hooks/use-second-ticker.ts';
import { Icons } from './icons.ts';
import { LiveMicToggle } from './LiveMicToggle.tsx';
import { LiveNotices } from './LiveNotices.tsx';
import { LiveToolGateDialog } from './LiveToolGateDialog.tsx';
import { LiveVideoPreview } from './LiveVideoPreview.tsx';
import {
  liveDuration,
  liveStateLabel,
  liveStepLabel,
  type TheoremLabels,
  type ToolLabelCase,
} from './labels.ts';
import { TheoremLabelsProvider, useLabels, useToolLabelCase } from './labels-provider.tsx';
import { liveClockStart, liveControlStates } from './live-rules.ts';
import {
  type LiveControl,
  type LiveControlId,
  type LiveControlsSlot,
  type LiveSlot,
  type LiveVideoPreviewOptions,
  liveControlIds,
  renderLiveControls,
  renderLiveSlot,
} from './live-slots.ts';
import { TheoremThemeProvider } from './theme.tsx';

/** The parts of `LiveCallTile` a host can change; see {@link LiveSlot}. */
export type LiveCallTileSlots = {
  /** The camera preview, or the waveform while the camera is off. */
  media?: LiveSlot;
  /** The call time, or its state. */
  time?: LiveSlot;
  /** The failure and session-ended banners, under the time and controls, as on `LiveRunner`. */
  notices?: LiveSlot;
  controls?: LiveControlsSlot;
  /** The tool gate dialog. */
  gate?: LiveSlot;
};

export type LiveCallTileProps = {
  /** The call to draw, from `useLiveCall`: the same call `LiveRunner` draws. */
  call: LiveCall;
  /**
   * Called when the person asks to open the call full size, from the tile or
   * its expand control. The host decides what that means, such as going back
   * to the call's page. Left out, the call has no full size here: the tile is
   * not pressable and shows no expand control.
   */
  onExpand?: () => void;
  /** Astryx theme, as on `LiveRunner`. */
  theme?: DefinedTheme;
  mode?: 'system' | 'light' | 'dark';
  /** Replacement lines by locale, as on `LiveRunner`. */
  labels?: TheoremLabels;
  /** How the running tool's activity label is cased, as on `LiveRunner`. */
  toolLabelCase?: ToolLabelCase;
  /**
   * Whether the call's tool step takes the time's place, while it runs and while it is held.
   * `true` when left out. Set `false` where something beside the tile already shows the steps.
   */
  steps?: boolean;
  slots?: LiveCallTileSlots;
  /** How the camera preview is drawn, and what is drawn over it. */
  video?: LiveVideoPreviewOptions;
};

/**
 * A small view of a running call: the camera preview, or the ink waveform
 * when the camera is off, then the call time, mute, end, and expand (when `onExpand` is given), and under them the call's
 * failure or session-ended banner, as `LiveRunner` shows them. While a
 * tool runs, its name takes the time's place (unless `steps` is `false`), and a tool gate opens the same
 * dialog `LiveRunner` shows. It fills the box the host gives it; the host
 * places it.
 */
export function LiveCallTile({ theme, mode, labels, toolLabelCase, ...props }: LiveCallTileProps) {
  return (
    <TheoremThemeProvider theme={theme} mode={mode}>
      <TheoremLabelsProvider labels={labels} toolLabelCase={toolLabelCase}>
        <LiveCallTileBody {...props} />
      </TheoremLabelsProvider>
    </TheoremThemeProvider>
  );
}

/** why: The tile floats on its shadow; Astryx's default card has no borderless variant with its surface. */
const TILE_BORDERLESS: CSSProperties = { borderWidth: 0 };
/** The bars in the icon colour, as on `LiveRunner`'s stage. */
const WAVE_COLOR: CSSProperties = { color: 'var(--color-icon-primary)' };

function LiveCallTileBody({
  call,
  onExpand,
  steps = true,
  slots = {},
  video,
}: Omit<LiveCallTileProps, 'theme' | 'mode' | 'labels'>) {
  const body = (
    <VStack>
      {renderLiveSlot(slots.media, call, <TileMedia call={call} video={video} />)}
      {/* why: A gap, not padding of their own, keeps the notices off the row: with none, no node. */}
      <VStack gap={2} padding={2}>
        <HStack gap={1} vAlign="center">
          <StackItem size="fill">
            {renderLiveSlot(slots.time, call, <TileTime call={call} steps={steps} />)}
          </StackItem>
          <TileControls call={call} onExpand={onExpand} slot={slots.controls} />
        </HStack>
        {renderLiveSlot(slots.notices, call, <LiveNotices call={call} />)}
      </VStack>
    </VStack>
  );
  return (
    <>
      <TileCard onExpand={onExpand}>{body}</TileCard>
      {renderLiveSlot(slots.gate, call, <LiveToolGateDialog call={call} />)}
    </>
  );
}

/** The tile's card: pressed, it expands the call; with no expand, it is not pressable. */
function TileCard({ onExpand, children }: { onExpand?: () => void; children: ReactNode }) {
  const t = useLabels();
  if (onExpand === undefined) {
    return (
      <Card padding={0} elevation="high" width="100%" style={TILE_BORDERLESS}>
        {children}
      </Card>
    );
  }
  return (
    <ClickableCard
      label={t('@theorem.live.expand')}
      onClick={onExpand}
      padding={0}
      elevation="high"
      width="100%"
      style={TILE_BORDERLESS}
    >
      {children}
    </ClickableCard>
  );
}

/** The camera preview while the camera is on; otherwise the ink waveform. */
function TileMedia({
  call,
  video,
}: {
  call: LiveCall;
  video: LiveVideoPreviewOptions | undefined;
}) {
  if (call.isVideoOn && call.videoPreview) {
    return (
      <LiveVideoPreview {...video} video={call.videoPreview} facingMode={call.videoFacingMode} />
    );
  }
  return (
    <AspectRatio ratio={video?.aspectRatio ?? 4 / 3}>
      {/* why: No side padding: the wave's own end gaps line it up with the row below. */}
      <VStack height="100%" vAlign="center" paddingBlock={4} style={WAVE_COLOR} aria-hidden="true">
        <InkWaveform
          status={call.status}
          levelsRef={call.levelsRef}
          toolActive={call.toolActive}
          variant="pill"
        />
      </VStack>
    </AspectRatio>
  );
}

/** How long the call has run, or its state before it connects and after it ends, or its step while one runs or is held. */
function TileTime({ call, steps }: { call: LiveCall; steps: boolean }) {
  const t = useLabels();
  const labelCase = useToolLabelCase();
  const step = steps
    ? liveStepLabel(t, call.liveState, call.activeTool, call.heldStep, labelCase)
    : null;
  const since = liveClockStart(call, step);
  const now = useSecondTicker(since !== null);
  return (
    <Text type="supporting" hasTabularNumbers maxLines={1}>
      {step ??
        (since === null
          ? liveStateLabel(t, call.liveState, call.activeTool, labelCase)
          : liveDuration(t, now - since))}
    </Text>
  );
}

function TileControls({
  call,
  onExpand,
  slot,
}: {
  call: LiveCall;
  onExpand: (() => void) | undefined;
  slot: LiveControlsSlot | undefined;
}) {
  const t = useLabels();
  const parts: Partial<Record<LiveControlId, () => ReactNode>> = {
    mic: () => <LiveMicToggle key="mic" call={call} size="sm" />,
    call: () => (
      <IconButton
        key="call"
        label={t('@theorem.live.end_call')}
        tooltip={t('@theorem.live.end_call')}
        variant="destructive"
        size="sm"
        isDisabled={!liveControlStates(t, call).isActive}
        icon={<Icon icon={Icons.endCall} />}
        onClick={call.handleEnd}
      />
    ),
    expand: () => (
      <IconButton
        key="expand"
        label={t('@theorem.live.expand')}
        tooltip={t('@theorem.live.expand')}
        variant="ghost"
        size="sm"
        icon={<Icon icon={Icons.expandCall} />}
        onClick={onExpand}
      />
    ),
  };
  const ids = liveControlIds(
    { voiceAvailable: call.voiceAvailable, videoAvailable: false },
    { minimize: false, captions: false, expand: onExpand !== undefined },
  );
  const controls: LiveControl[] = ids.map((id) => ({ id, node: parts[id]?.() ?? null }));
  return <>{renderLiveControls(slot, call, controls)}</>;
}
