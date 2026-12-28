/**
 * Headless profile-driven interface — spec, inputs, transcript folding,
 * composer pending intents (stash / queue / steer).
 *
 * @module
 */

export type {
  AttachmentValidationCode,
  AttachmentValidationIssue,
  AttachmentValidationParams,
} from '../kernel/types.ts';
export {
  hasRef,
  messageParts,
  type RefText,
  refIdText,
  textOfParts,
  type UserPart,
  type UserRef,
  userPartSchema,
} from '../kernel/user-parts.ts';
export type { AnswersDraftResult } from './answers.ts';
export { answersDraft, askedIn } from './answers.ts';
export {
  buildUserTurnBlocks,
  foldConversationTurn,
  foldTurnEvents,
  resetBlockIds,
} from './blocks.ts';
export type { RenderableTools } from './client-renderable.ts';
export { withClientRenderables, withoutClientRenderables } from './client-renderable.ts';
export type {
  ComposerActionContext,
  ComposerMenuAction,
  ComposerPrimaryAction,
  ComposerRunPhase,
} from './composer-actions.ts';
export { resolveComposerMenuActions, resolveComposerPrimary } from './composer-actions.ts';
export type { PrepareUserTurnResult } from './draft.ts';
export { prepareUserTurn, sanitizeUserDraft } from './draft.ts';
export {
  clientProfileInterface,
  interfaceFromProfile,
  interfaceFromProjected,
} from './from-profile.ts';
export type { UserTurnHistoryMedia } from './history.ts';
export {
  answerOpenToolCalls,
  appendAssistantEventsToHistory,
  appendPausedTurnToHistory,
  appendToolDenialToHistory,
  appendToolExchangeToHistory,
  appendUserDraftToHistory,
  assertOpenToolCalls,
  historyFromTranscriptBlocks,
  toolReadBack,
  userDraftToSteerInject,
  userMessageRefused,
} from './history.ts';
export {
  attachmentAcceptAttr,
  inputsFromSpec,
  pickMediaRecorderMime,
  validateProfileInputs,
} from './inputs.ts';
export type { InterfaceEffortOption, InterfaceModelOption } from './models.ts';
export {
  defaultInterfaceEffort,
  effortSelectEnabled,
  generationSelectEnabled,
  interfaceEffortOptions,
  interfaceModelOptions,
  MODEL_SELECT_MIN_MODELS,
  modelSelectEnabled,
  refuseInterfacePick,
} from './models.ts';
export type {
  ComposerPendingKind,
  ComposerPendingMessage,
  CreateComposerPendingMessageArgs,
} from './pending.ts';
export {
  COMPOSER_PENDING_KINDS,
  cloneUserTurnDraft,
  composerPendingMoves,
  composerPendingPreview,
  consumeNextComposerQueue,
  consumeNextComposerSteer,
  convertSteersToFrontQueued,
  createComposerPendingMessage,
  moveComposerPendingWithinKind,
  orderComposerPendingMessages,
  promoteComposerPendingKind,
  removeComposerPendingMessage,
  removeLandedSteers,
  saveComposerPendingMessage,
  takeSavedComposerPending,
  updateComposerPendingDraft,
  userDraftHasPayload,
} from './pending.ts';
export { inputLimitsShape, profileInterfaceSchema } from './profile-interface.ts';
export type {
  AwaitingToolContext,
  GatedToolContext,
  InterfaceTurnSession,
  ToolGateAuth,
} from './session.ts';
export {
  applyTurnEventsToSession,
  askedCalls,
  awaitingFromEvents,
  awaitingOf,
  branchInterfaceTurnSession,
  emptyInterfaceTurnSession,
  gatedToolFromEvents,
  gatedToolsFromEvents,
} from './session.ts';
export type { WordedStopKind } from './stop.ts';
export { stopText, WORDED_STOP_KINDS } from './stop.ts';
export type { SettledToolCallEvent } from './tool-calls.ts';
export {
  applyToolEvent,
  argumentsSoFar,
  settlesToolCall,
  toolCallRanWith,
  toolCallsOf,
  withCallStep,
} from './tool-calls.ts';
export {
  blockWithoutToolData,
  eventWithoutToolData,
  interfaceShowsToolData,
  profileShowsToolData,
} from './tool-data.ts';
export {
  promotedToolIdsFromEvents,
  type ReplyCarried,
  replyCarriedFromEvents,
  toolSnapshotAfterEvents,
  toolSnapshotFromEvents,
} from './tool-invoke.ts';
export type {
  AttachmentValidationResult,
  ClientRenderableBlock,
  ComposerInterfaceFields,
  ComposerProfileInterface,
  FoldTurnEventsOptions,
  ImageProfileInterface,
  LiveProfileInterface,
  ModelBindingView,
  PendingAttachment,
  ProfileGuardrailsView,
  ProfileInputsInterface,
  ProfileInterface,
  ProfileObservabilityView,
  ProfileOutputsView,
  ProfileToolsView,
  SpeechProfileInterface,
  TextProfileInterface,
  ToolBlock,
  ToolCall,
  ToolEndBlock,
  TranscriptBlock,
  TranscriptBlockKind,
  TranscriptionProfileInterface,
  UserTurnDraft,
} from './types.ts';
export { streamThoughtsEnabled } from './types.ts';
