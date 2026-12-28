/**
 * Astryx UI for Theorem — `<TheoremChat />` plus the pieces it is built from,
 * `<TheoremDecision />` for decision profiles, `<TheoremEmbedding />` for
 * embedding profiles, and `<TheoremHost />` for host profiles.
 *
 * Styling is Astryx: pass `theme` (any `defineTheme` result, e.g. one that
 * `extends: theoremTheme`) or wrap your app in your own `<Theme>`.
 *
 * @module
 */

// why: Astryx's documented order: reset → components → theme. The reset lives in
// `@layer reset`, so any unlayered host CSS still wins over it.
import '@astryxdesign/core/reset.css';
import '@astryxdesign/core/astryx.css';
import './built/theme.css';

export type {
  LiveCallOptions,
  PageTool,
  PageToolAnswer,
  PageToolResult,
  PageTools,
} from '@theoremjs/web/client';
export type {
  AnotherDeviceCaptureHost,
  AnotherDeviceEndReason,
  AnotherDeviceSendHost,
  AnotherDeviceSendRefusal,
  AnotherDeviceSendState,
  AnotherDeviceSent,
  AnotherDeviceSession,
  AnotherDeviceSessionStart,
  AnotherDeviceStartRefused,
} from '../client/another-device-capture.ts';
export type { InkWaveStatus } from '../client/ink-waveform.ts';
export { useLiveCaptionLog } from '../client/live/use-live-caption-log.ts';
export type { StepLayout } from '../client/transcript-groups.ts';
export {
  InkWaveform,
  type InkWaveformProps,
  type InkWaveLevels,
} from '../components/InkWaveform.tsx';
export {
  type LiveCall,
  type LiveCallInput,
  useLiveCall,
} from '../components/live/use-live-call.ts';
export type { AnotherDeviceCaptureOptions } from './AnotherDeviceCaptureDialog.tsx';
export {
  AnotherDeviceCapturePage,
  type AnotherDeviceCapturePageParts,
} from './AnotherDeviceCapturePage.tsx';
export {
  ASK_FIELDS,
  AskBack,
  type AskComposerOptions,
  type AskFieldProps,
  type AskFields,
  AskHeading,
  type AskPart,
  AskPrimary,
  AskProgress,
  AskSkip,
  type AskSlot,
  type AskSlotProps,
  type AskSlots,
  AskSomethingElse,
  type AskXStyles,
  type ComposerAsk,
} from './AskComposer.tsx';
export { theoremTheme } from './built/theorem.js';
export {
  ChatComposerBar,
  type ChatComposerBarProps,
  type ComposerInputComponent,
  type ComposerLayout,
  type ComposerVoice,
  generationOptions,
  type LiveComposerBarProps,
} from './ChatComposerBar.tsx';
export type { ComposerPill, ComposerPillWords, ComposerTrayChevron } from './ChatComposerRow.tsx';
export {
  ChatTranscript,
  type ChatTranscriptProps,
  type NameAppears,
} from './ChatTranscript.tsx';
export {
  ConsoleFrame,
  type ConsoleFrameProps,
  type ConsolePageProps,
  RequestCard,
  ResponseColumn,
  RunBar,
  useBytes,
} from './ConsoleFrame.tsx';
export { type RefTokenOptions, refToken } from './composer-refs.tsx';
export { TheoremDecisionAnswers, type TheoremDecisionAnswersProps } from './DecisionAnswers.tsx';
export { useDisclosureMotion } from './disclosure-motion.ts';
export { EmbeddingSpaceView, type EmbeddingSpaceViewProps } from './EmbeddingSpace.tsx';
export {
  noIcon,
  type TheoremIconGlyph,
  type TheoremIconMap,
  type TheoremIconName,
  type TheoremIconProps,
  TheoremIconsProvider,
  type TheoremIconsProviderProps,
  tablerIcons,
  type UseCitationIcons,
} from './icons.ts';
export { LiveCaptionsPanel, type LiveCaptionsPanelProps } from './LiveCaptionsPanel.tsx';
export {
  composerDrawerLabel,
  type LabelText,
  liveDuration,
  liveStateLabel,
  THEOREM_UI_CATALOG,
  type TheoremLabelKey,
  type TheoremLabelOverrides,
  type TheoremLabels,
  type TheoremLabelValues,
  type TheoremUiCatalog,
  type ToolLabelCase,
  toolLabelText,
  voiceNoteName,
  workStatusLabel,
} from './labels.ts';
export {
  TheoremLabelsProvider,
  type TheoremLabelsProviderProps,
  useLabels,
  useToolLabelCase,
} from './labels-provider.tsx';
export {
  AstryxMediaViewer,
  type MediaViewer,
  type MediaViewerItem,
  type MediaViewerProps,
  useMediaViewer,
} from './media-viewer.tsx';
export { PaneFailure, PaneLoading, PaneState } from './PaneState.tsx';
export { type AppMark, QrCode, type QrCodeLook, type QrCodeProps } from './QrCode.tsx';
export { RadialBars, Sunburst, type SunburstNode } from './RadialCharts.tsx';
export { type RankedBar, RankedBars } from './RankedBars.tsx';
export type {
  ChatAfterPartSlot,
  ChatAskAnswers,
  ChatAskAnswersSlot,
  ChatClientRenderableSlot,
  ChatDetailsSlot,
  ChatDrawnPart,
  ChatEarlierFailedSlot,
  ChatEarlierFailure,
  ChatLoadingEarlierSlot,
  ChatMarkdownSlot,
  ChatMessageDetails,
  ChatNameSlot,
  ChatReply,
  ChatReplyName,
  ChatReplySlot,
  ChatSignIn,
  ChatSignInSlot,
  ChatSourceRow,
  ChatSourcesSlot,
  ChatStatusSlot,
  ChatToolCallList,
  ChatToolCallRow,
  ChatToolCallsSlot,
  ChatTranscriptSlots,
  ChatTurnStatus,
  ChatVoiceNote,
  ChatVoiceSlot,
} from './reply-slot.ts';
export { InPlace, PaneLayout, PanePanel, Prose, RaisedPane } from './SidePanel.tsx';
export type { SentFile } from './sent-files.ts';
export {
  DEFAULT_CHAT_MAX_WIDTH,
  TheoremChat,
  TheoremChatComposer,
  type TheoremChatComposerProps,
  type TheoremChatHandle,
  type TheoremChatProps,
  TheoremChatTranscript,
  type TheoremChatTranscriptOptions,
  type TheoremChatTranscriptProps,
} from './TheoremChat.tsx';
export { TheoremDecision, type TheoremDecisionProps } from './TheoremDecision.tsx';
export { TheoremEmbedding, type TheoremEmbeddingProps } from './TheoremEmbedding.tsx';
export { TheoremHost, type TheoremHostProps } from './TheoremHost.tsx';
export { TheoremSurface, type TheoremSurfaceProps } from './TheoremSurface.tsx';
export {
  ActionCard,
  type ActionCardProps,
  ApprovalCard,
  type ApprovalCardProps,
  AuthChallengeCard,
  type AuthChallengeCardProps,
  type ToolDecision,
} from './ToolGateCard.tsx';
export { ToolResult } from './ToolResult.tsx';
export { TraceGuardrailsView, TracePlacement, useTraceInspector } from './TraceInspectorPanel.tsx';
export { ChartStat } from './TraceOverview.tsx';
export { TheoremThemeProvider, type TheoremThemeProviderProps } from './theme.tsx';
export {
  type MediaReference,
  type ResolveMedia,
  ToolMediaProvider,
  type ToolMediaShown,
} from './tool-media.tsx';
export { ChartCard, type TraceFill } from './trace-patterns.tsx';
export { videoPoster } from './video-poster.ts';
