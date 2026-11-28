import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import type { DefinedTheme } from '@astryxdesign/core/theme';
import { VStack } from '@astryxdesign/core/VStack';
import {
  IconArrowsDiagonal,
  IconMicrophone,
  IconMicrophoneOff,
  IconPhoneOff,
} from '@tabler/icons-react';
import type { CSSProperties, ReactNode } from 'react';
import { InkWaveform } from '../components/InkWaveform.tsx';
import type { LiveCall } from '../components/live/use-live-call.ts';
import { useSecondTicker } from '../hooks/use-second-ticker.ts';
import { LiveToolGateDialog } from './LiveToolGateDialog.tsx';
import { LiveVideoPreview } from './LiveVideoPreview.tsx';
import { liveDuration, liveStateLabel, type TheoremLabels } from './labels.ts';
import { TheoremLabelsProvider, useLabels } from './labels-provider.tsx';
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
   * to the call's page.
   */
  onExpand: () => void;
  /** Astryx theme, as on `LiveRunner`. */
  theme?: DefinedTheme;
  mode?: 'system' | 'light' | 'dark';
  /** Replacement lines by locale, as on `LiveRunner`. */
  labels?: TheoremLabels;
  slots?: LiveCallTileSlots;
  /** How the camera preview is drawn, and what is drawn over it. */
  video?: LiveVideoPreviewOptions;
};

/**
 * A small view of a running call: the camera preview, or the ink waveform
 * when the camera is off, then the call time, mute, end, and expand. While a
 * tool runs, its name takes the time's place, and a tool gate opens the same
 * dialog `LiveRunner` shows. It fills the box the host gives it; the host
 * places it.
 */
export function LiveCallTile({ theme, mode, labels, ...props }: LiveCallTileProps) {
  return (
    <TheoremThemeProvider theme={theme} mode={mode}>
      <TheoremLabelsProvider labels={labels}>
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
  slots = {},
  video,
}: Omit<LiveCallTileProps, 'theme' | 'mode' | 'labels'>) {
  const t = useLabels();
  return (
    <>
      <ClickableCard
        label={t('@theorem.live.expand')}
        onClick={onExpand}
        padding={0}
        elevation="high"
        width="100%"
        style={TILE_BORDERLESS}
      >
        <VStack>
          {renderLiveSlot(slots.media, call, <TileMedia call={call} video={video} />)}
          <HStack gap={1} vAlign="center" padding={2}>
            <StackItem size="fill">
              {renderLiveSlot(slots.time, call, <TileTime call={call} />)}
            </StackItem>
            <TileControls call={call} onExpand={onExpand} slot={slots.controls} />
          </HStack>
        </VStack>
      </ClickableCard>
      {renderLiveSlot(slots.gate, call, <LiveToolGateDialog call={call} />)}
    </>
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

/** How long the call has run, or its state: before it connects, after it ends, and while a tool runs. */
function TileTime({ call }: { call: LiveCall }) {
  const t = useLabels();
  const since = call.sessionActive && call.liveState !== 'calling_tool' ? call.connectedAt : null;
  const now = useSecondTicker(since !== null);
  return (
    <Text type="supporting" hasTabularNumbers maxLines={1}>
      {since === null
        ? liveStateLabel(t, call.liveState, call.activeTool)
        : liveDuration(t, now - since)}
    </Text>
  );
}

function TileControls({
  call,
  onExpand,
  slot,
}: {
  call: LiveCall;
  onExpand: () => void;
  slot: LiveControlsSlot | undefined;
}) {
  const t = useLabels();
  const node = (id: LiveControlId): ReactNode => {
    switch (id) {
      case 'mic':
        return (
          <ToggleButton
            key="mic"
            label={t('@theorem.live.microphone')}
            tooltip={t(call.isMuted ? '@theorem.live.unmute' : '@theorem.live.mute')}
            isIconOnly
            size="sm"
            isPressed={!call.isMuted}
            isDisabled={!call.sessionActive}
            icon={<Icon icon={IconMicrophone} />}
            pressedIcon={<Icon icon={IconMicrophoneOff} />}
            onPressedChange={call.handleToggleMic}
          />
        );
      case 'call':
        return (
          <IconButton
            key="call"
            label={t('@theorem.live.end_call')}
            tooltip={t('@theorem.live.end_call')}
            variant="destructive"
            size="sm"
            isDisabled={!call.sessionActive}
            icon={<Icon icon={IconPhoneOff} />}
            onClick={call.handleEnd}
          />
        );
      case 'expand':
        return (
          <IconButton
            key="expand"
            label={t('@theorem.live.expand')}
            tooltip={t('@theorem.live.expand')}
            variant="ghost"
            size="sm"
            icon={<Icon icon={IconArrowsDiagonal} />}
            onClick={onExpand}
          />
        );
      default:
        return null;
    }
  };
  const ids = liveControlIds(
    { voiceAvailable: call.voiceAvailable, videoAvailable: false },
    { minimize: false, captions: false, expand: true },
  );
  const controls: LiveControl[] = ids.map((id) => ({ id, node: node(id) }));
  return <>{renderLiveControls(slot, call, controls)}</>;
}
