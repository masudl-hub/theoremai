import { Button } from '@astryxdesign/core/Button';
import { Center } from '@astryxdesign/core/Center';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Layout, LayoutContent } from '@astryxdesign/core/Layout';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import { Toolbar } from '@astryxdesign/core/Toolbar';
import type { DefinedTheme } from '@astryxdesign/core/theme';
import { VStack } from '@astryxdesign/core/VStack';
import { Fragment, type ReactNode, useLayoutEffect, useRef } from 'react';
import { InkWaveform } from '../components/InkWaveform.tsx';
import type { LiveCall } from '../components/live/use-live-call.ts';
import { Icons } from './icons.ts';
import { LiveCaptionsPanel } from './LiveCaptionsPanel.tsx';
import { LiveMicToggle } from './LiveMicToggle.tsx';
import { LiveNotices } from './LiveNotices.tsx';
import { LiveToolGateDialog } from './LiveToolGateDialog.tsx';
import { LiveVideoPreview } from './LiveVideoPreview.tsx';
import { liveStateLabel, liveStepLabel, type TheoremLabels, type ToolLabelCase } from './labels.ts';
import { useLabels, useToolLabelCase } from './labels-provider.tsx';
import {
  type LiveControl,
  type LiveControlId,
  type LiveControlsSlot,
  type LivePin,
  type LiveSlot,
  type LiveVideoPreviewOptions,
  liveControlIds,
  renderLiveControls,
  renderLivePin,
  renderLiveSlot,
} from './live-slots.ts';
import {
  PANEL_EDGE,
  SidePanel,
  SidePanelHeader,
  SidePanelToggle,
  useSidePanel,
} from './SidePanel.tsx';
import { DEFAULT_CHAT_MAX_WIDTH, type TheoremChatProps } from './TheoremChat.tsx';
import { TheoremSurface } from './TheoremSurface.tsx';
import { useTraceInspector, WithTrace } from './TraceInspectorPanel.tsx';

/** The parts of `LiveRunner` a host can change; see {@link LiveSlot}. */
export type LiveRunnerSlots = {
  /** Before a call: the greeting and the call buttons. */
  landing?: LiveSlot;
  /** The agent's name and the call's state, over the waveform. */
  header?: LiveSlot;
  /** The failure and session-ended banners. */
  notices?: LiveSlot;
  waveform?: LiveSlot;
  /** The host's own part, between the waveform and the controls, whether the captions are open or closed; see {@link LivePin}. */
  pin?: LivePin;
  controls?: LiveControlsSlot;
  /** The captions panel's content. `null` also removes the panel and its toggle. */
  captions?: LiveSlot;
  /** The tool gate dialog. */
  gate?: LiveSlot;
};

/** `media`, `resolveMedia` and `mediaViewer` are the chat's: the captions show a tool's media as the chat does. */
export type LiveRunnerProps = Pick<TheoremChatProps, 'media' | 'resolveMedia' | 'mediaViewer'> & {
  /** The call to draw, from `useLiveCall`. The call outlives the runner: it ends when its owner unmounts. */
  call: LiveCall;
  /** Astryx theme, as on `TheoremChat`. Omit to inherit the host's `<Theme>` or use `theoremTheme`. */
  theme?: DefinedTheme;
  mode?: 'system' | 'light' | 'dark';
  /** Replacement lines by locale, as on `TheoremChat`. */
  labels?: TheoremLabels;
  /** How the running tool's activity label is cased in the status line; as on `TheoremChat`. */
  toolLabelCase?: ToolLabelCase;
  /**
   * Drive the trace from the host's own control. The built-in toggle hides.
   * The open trace takes the call's place, unless this page is inside
   * `TracePlacement value="panel"`, where it docks. Omit to keep the toggle.
   * Needs a profile that records traces.
   */
  trace?: boolean;
  /**
   * Called when the person asks to minimize the call. The host decides what
   * that means, such as going to another page; the call goes on. Omit to hide
   * the control.
   */
  onMinimize?: () => void;
  slots?: LiveRunnerSlots;
  /** How the camera preview is drawn, and what is drawn over it. */
  video?: LiveVideoPreviewOptions;
  /** Whether the captions panel starts open. Default `true`. */
  captionsDefaultOpen?: boolean;
};

/** The waveform's box: it rests on the stage floor rather than filling the stage. */
const WAVE_MAX_WIDTH = 720;
const WAVE_HEIGHT = 320;

/**
 * Live (voice / video) runner on Astryx. Before a call: a landing like the
 * chat's, offering a voice or video call. In a call: the agent tag and state
 * over the ink waveform, captions in a right-hand chat column, call controls
 * in a toolbar, and tool gates in a dialog. Offers the trace inspector when
 * the profile records traces.
 */
export function LiveRunner({
  theme,
  mode,
  labels,
  toolLabelCase,
  media,
  resolveMedia,
  mediaViewer,
  ...props
}: LiveRunnerProps) {
  return (
    <TheoremSurface
      theme={theme}
      mode={mode}
      labels={labels}
      toolLabelCase={toolLabelCase}
      detectCodeLanguage={undefined}
      media={media}
      resolveMedia={resolveMedia}
      mediaViewer={mediaViewer}
    >
      <LiveRunnerBody {...props} />
    </TheoremSurface>
  );
}

type LiveRunnerBodyProps = Omit<
  LiveRunnerProps,
  'theme' | 'mode' | 'labels' | 'toolLabelCase' | 'media' | 'resolveMedia' | 'mediaViewer'
>;

function LiveRunnerBody({
  call,
  trace,
  onMinimize,
  slots = {},
  video,
  captionsDefaultOpen = true,
}: LiveRunnerBodyProps) {
  const t = useLabels();
  // why: Both panels size against the whole live layout, so a third means the same for each.
  const layoutRef = useRef<HTMLDivElement | null>(null);
  const inspector = useTraceInspector(call.iface, call.traces, trace);
  const captions = useSidePanel(layoutRef, captionsDefaultOpen);
  const hasCaptions = slots.captions !== null;
  const captionLabels = {
    name: t('@theorem.panel.captions.name'),
    show: t('@theorem.panel.captions.show'),
    hide: t('@theorem.panel.captions.hide'),
    resize: t('@theorem.panel.captions.resize'),
  };
  const captionsToggle = hasCaptions ? (
    <SidePanelToggle
      labels={captionLabels}
      icon={<Icon icon={Icons.callMessages} />}
      panelId={captions.id}
      open={captions.open}
      onToggle={captions.toggle}
    />
  ) : null;

  if (!call.callStarted) {
    return (
      <WithTrace inspector={inspector}>
        <Layout
          ref={layoutRef}
          height="fill"
          header={<SidePanelHeader>{inspector.toggle}</SidePanelHeader>}
          content={
            <LayoutContent padding={0}>
              {renderLiveSlot(slots.landing, call, <LiveLanding call={call} />)}
            </LayoutContent>
          }
        />
      </WithTrace>
    );
  }

  return (
    <>
      <WithTrace inspector={inspector}>
        <Layout
          ref={layoutRef}
          height="fill"
          header={<SidePanelHeader>{inspector.toggle}</SidePanelHeader>}
          content={
            <LayoutContent padding={0}>
              <Layout
                height="fill"
                end={
                  hasCaptions ? (
                    <SidePanel
                      id={captions.id}
                      labels={captionLabels}
                      resizable={captions.resizable}
                      open={captions.open}
                    >
                      {renderLiveSlot(
                        slots.captions,
                        call,
                        <LiveCaptions call={call} video={video} hasCamera={captions.open} />,
                      )}
                    </SidePanel>
                  ) : undefined
                }
                content={
                  <LayoutContent padding={0}>
                    <VStack height="100%" padding={PANEL_EDGE}>
                      <LiveStage
                        call={call}
                        captionsToggle={captionsToggle}
                        onMinimize={onMinimize}
                        slots={slots}
                        video={video}
                        hasCamera={!hasCaptions || !captions.open}
                      />
                    </VStack>
                  </LayoutContent>
                }
              />
            </LayoutContent>
          }
        />
      </WithTrace>
      {renderLiveSlot(slots.gate, call, <LiveToolGateDialog call={call} />)}
    </>
  );
}

/**
 * Before a call: the chat landing's greeting, with call buttons where the
 * composer would be. Video starts camera and mic together.
 */
function LiveLanding({ call }: { call: LiveCall }) {
  const t = useLabels();
  return (
    <VStack minHeight="100%" vAlign="center" gap={8} paddingInline={3}>
      <Center axis="horizontal" width="100%">
        <VStack width="100%" maxWidth={DEFAULT_CHAT_MAX_WIDTH} gap={8}>
          <VStack gap={1}>
            <Text type="large" as="h2">
              {t('@theorem.agent.handle', { handle: call.handle })}
            </Text>
            <Text type="display-2" as="h1">
              {t('@theorem.live.greeting')}
            </Text>
          </VStack>
          <HStack gap={2} wrap="wrap">
            <Button
              label={t(
                call.voiceAvailable ? '@theorem.live.start_voice_call' : '@theorem.live.start_call',
              )}
              variant="primary"
              icon={<Icon icon={Icons.startCall} />}
              onClick={() => call.startCall({ video: false })}
            />
            {call.videoAvailable ? (
              <Button
                label={t('@theorem.live.start_video_call')}
                variant="secondary"
                icon={<Icon icon={Icons.videoOn} />}
                onClick={() => call.startCall({ video: true })}
              />
            ) : null}
          </HStack>
        </VStack>
      </Center>
    </VStack>
  );
}

/**
 * The agent tag and state over the resting waveform, then the call controls,
 * all in one column the waveform's width.
 */
function LiveStage({
  call,
  captionsToggle,
  onMinimize,
  slots,
  video,
  hasCamera,
}: {
  call: LiveCall;
  captionsToggle: ReactNode;
  onMinimize: (() => void) | undefined;
  slots: LiveRunnerSlots;
  video: LiveVideoPreviewOptions | undefined;
  hasCamera: boolean;
}) {
  const t = useLabels();
  const labelCase = useToolLabelCase();
  const ref = useEnterMotion<HTMLElement>();
  return (
    <VStack ref={ref} height="100%" hAlign="center">
      <VStack width="100%" maxWidth={WAVE_MAX_WIDTH} height="100%" gap={3}>
        {renderLiveSlot(
          slots.header,
          call,
          <VStack gap={0.5}>
            <Text type="label" color="secondary">
              {t('@theorem.agent.handle', { handle: call.handle })}
            </Text>
            <Text size="sm" color="secondary">
              {liveStepLabel(t, call.liveState, call.activeTool, call.heldStep, labelCase) ??
                liveStateLabel(t, call.liveState, call.activeTool, labelCase)}
            </Text>
          </VStack>,
        )}
        {renderLiveSlot(slots.notices, call, <LiveNotices call={call} />)}
        {hasCamera ? <CallCamera call={call} video={video} /> : null}
        <StackItem size="fill">
          <VStack height="100%" vAlign="end">
            {renderLiveSlot(
              slots.waveform,
              call,
              // why: Bars stand on the stage floor, in the icon colour (no Stack colour prop).
              <VStack
                width="100%"
                height={WAVE_HEIGHT}
                style={{ color: 'var(--color-icon-primary)' }}
                aria-hidden="true"
              >
                <InkWaveform
                  status={call.status}
                  levelsRef={call.levelsRef}
                  toolActive={call.toolActive}
                  variant="hero"
                />
              </VStack>,
            )}
          </VStack>
        </StackItem>
        {renderLivePin(slots.pin, call)}
        {slots.controls === null ? null : (
          <LiveControls
            call={call}
            captionsToggle={captionsToggle}
            onMinimize={onMinimize}
            slot={slots.controls}
          />
        )}
      </VStack>
    </VStack>
  );
}

/** The failure and session-ended banners. */
/**
 * Eases the call view in from the landing: Astryx has no enter-transition
 * helper, so this animates with its `--duration-medium` / `--ease-standard`.
 */
function useEnterMotion<T extends HTMLElement>() {
  const ref = useRef<T | null>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el || globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const tokens = getComputedStyle(el);
    const duration = Number.parseFloat(tokens.getPropertyValue('--duration-medium')) || 410;
    el.animate(
      [
        { opacity: 0, transform: 'translateY(8px)' },
        { opacity: 1, transform: 'none' },
      ],
      { duration, easing: tokens.getPropertyValue('--ease-standard').trim() || 'ease-out' },
    );
  }, []);
  return ref;
}

/**
 * Mic, camera, captions, and call controls, centred under the stage. Icons show
 * what a click does, as End call does: a slash means "turn this off".
 */
function LiveControls({
  call,
  captionsToggle,
  onMinimize,
  slot,
}: {
  call: LiveCall;
  captionsToggle: ReactNode;
  onMinimize: (() => void) | undefined;
  slot: LiveControlsSlot | undefined;
}) {
  const t = useLabels();
  const inactive = !call.sessionActive;
  const parts: Partial<Record<LiveControlId, () => ReactNode>> = {
    mic: () => <LiveMicToggle key="mic" call={call} />,
    video: () => <LiveVideoControls key="video" call={call} />,
    snapshot: () => (
      <IconButton
        key="snapshot"
        label={t('@theorem.live.snapshot')}
        tooltip={t('@theorem.live.snapshot')}
        variant="ghost"
        isDisabled={inactive}
        icon={<Icon icon={Icons.camera} />}
        onClick={call.handleSnapshot}
      />
    ),
    minimize: () => (
      <IconButton
        key="minimize"
        label={t('@theorem.live.minimize')}
        tooltip={t('@theorem.live.minimize')}
        variant="ghost"
        icon={<Icon icon={Icons.minimizeCall} />}
        onClick={onMinimize}
      />
    ),
    captions: () => <Fragment key="captions">{captionsToggle}</Fragment>,
    call: () => <LiveCallButton key="call" call={call} />,
  };
  const ids = liveControlIds(call, {
    minimize: onMinimize !== undefined,
    captions: captionsToggle !== null,
    expand: false,
    snapshot: call.snapshotAvailable && call.isVideoOn,
  });
  const controls: LiveControl[] = ids.map((id) => ({ id, node: parts[id]?.() ?? null }));

  return (
    <Toolbar
      label={t('@theorem.live.controls')}
      dividers={['top']}
      centerContent={
        <HStack gap={2} vAlign="center">
          {renderLiveControls(slot, call, controls)}
        </HStack>
      }
    />
  );
}

/** The camera toggle, and the flip control while the camera is on. */
function LiveVideoControls({ call }: { call: LiveCall }) {
  const t = useLabels();
  const inactive = !call.sessionActive;
  return (
    <>
      <ToggleButton
        label={t('@theorem.live.camera')}
        tooltip={t(call.isVideoOn ? '@theorem.live.camera_off' : '@theorem.live.camera_on')}
        isIconOnly
        isPressed={call.isVideoOn}
        isDisabled={inactive}
        icon={<Icon icon={Icons.videoOn} />}
        pressedIcon={<Icon icon={Icons.videoOff} />}
        onPressedChange={() => {
          void call.handleToggleVideo();
        }}
      />
      {call.isVideoOn ? (
        <IconButton
          label={t('@theorem.live.flip_camera')}
          tooltip={t('@theorem.live.flip_camera')}
          variant="ghost"
          isDisabled={inactive}
          icon={<Icon icon={Icons.flipCamera} />}
          onClick={() => {
            void call.handleFlipCamera();
          }}
        />
      ) : null}
    </>
  );
}

/** End call while one runs; Start call once it can start again. */
function LiveCallButton({ call }: { call: LiveCall }) {
  const t = useLabels();
  return call.canRestart ? (
    <IconButton
      label={t('@theorem.live.start_call')}
      tooltip={t('@theorem.live.start_call')}
      variant="primary"
      icon={<Icon icon={Icons.startCall} />}
      onClick={() => {
        void call.handleRestart();
      }}
    />
  ) : (
    <IconButton
      label={t('@theorem.live.end_call')}
      tooltip={t('@theorem.live.end_call')}
      variant="destructive"
      isDisabled={!call.sessionActive}
      icon={<Icon icon={Icons.endCall} />}
      onClick={call.handleEnd}
    />
  );
}

/**
 * Captions drawn by the chat's own transcript, with the text composer in its
 * dock when the profile takes text.
 */
function LiveCaptions({
  call,
  video,
  hasCamera,
}: {
  call: LiveCall;
  video: LiveVideoPreviewOptions | undefined;
  hasCamera: boolean;
}) {
  return (
    <LiveCaptionsPanel
      handle={call.handle}
      captions={call.captions}
      pastCalls={call.pastCalls}
      draftText={call.textDraft}
      onDraftTextChange={call.setTextDraft}
      onSubmit={call.handleSendText}
      isDisabled={!call.sessionActive}
      showComposer={call.textAvailable}
      leading={hasCamera ? <CallCamera call={call} video={video} /> : null}
    />
  );
}

/**
 * The person's camera while it is on: over the captions, or in the stage while they are closed.
 *
 * invariant: Drawn in one of the two at a time. The session has one video element, which can
 * stand in one place.
 */
function CallCamera({
  call,
  video,
}: {
  call: LiveCall;
  video: LiveVideoPreviewOptions | undefined;
}) {
  return call.videoPreview ? (
    <LiveVideoPreview {...video} video={call.videoPreview} facingMode={call.videoFacingMode} />
  ) : null;
}
