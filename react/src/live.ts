/**
 * Live (voice / video) runner, on the Astryx UI in the Theorem theme.
 *
 * @module
 */

// why: Astryx's documented order: reset → components → theme.
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './ui/built/theme.css';

export type {
  LiveAudioOptions,
  LiveCallEnd,
  LiveCallOptions,
  LiveClientTuning,
  LiveConnection,
  PageTool,
  PageToolAnswer,
  PageToolResult,
  PageTools,
} from '@theoremjs/web/client';
export { prepareLiveAudio } from '@theoremjs/web/client';
export {
  type LiveCaptionLine,
  type LiveFinishedStep,
  type LiveLineRef,
  liveCaptionLines,
} from './client/live/live-captions.ts';
export type {
  LiveFacingMode,
  LiveVideoFrame,
  LiveVideoOptions,
} from './client/live/live-video.ts';
export {
  type LiveVideoFit,
  type LiveVideoOverlay,
  type LiveVideoView,
  liveFramePointInPreview,
} from './client/live/live-video-view.ts';
export {
  type LiveCall,
  type LiveCallInput,
  type LiveStartOptions,
  useLiveCall,
} from './components/live/use-live-call.ts';
export {
  LiveCallTile,
  type LiveCallTileProps,
  type LiveCallTileSlots,
} from './ui/LiveCallTile.tsx';
export { LiveNotices } from './ui/LiveNotices.tsx';
export type { LiveRunnerProps, LiveRunnerSlots } from './ui/LiveRunner.tsx';
export { LiveRunner } from './ui/LiveRunner.tsx';
export { LiveToolGateDialog } from './ui/LiveToolGateDialog.tsx';
export { LiveVideoPreview, type LiveVideoPreviewProps } from './ui/LiveVideoPreview.tsx';
export type {
  LiveControl,
  LiveControlId,
  LiveControlsSlot,
  LivePin,
  LiveSlot,
  LiveVideoPreviewOptions,
} from './ui/live-slots.ts';
