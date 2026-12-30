/**
 * Profile, turn, tool, provider, egress, and event contracts for THEOREM.
 *
 * @module
 */

export { ANSWER_TOOL } from './answer-tool.ts';
export * from './auth/mod.ts';
export type {
  ProviderCheckpoint,
  ProviderContinuationPolicy,
  ProviderStateRebuilt,
  ProviderWarning,
} from './checkpoint.ts';
export {
  historyHash,
  providerCheckpointSchema,
  providerContinuationSchema,
  providerWarningSchema,
} from './checkpoint.ts';
export {
  clearProfiles,
  compactHistory,
  getProfile,
  getProvider,
  getStructured,
  getTool,
  hasProfile,
  hasTool,
  invokeTool,
  invokeToolStep,
  listProfiles,
  listProtocols,
  listProviders,
  listTools,
  projectProfile,
  registerProfile,
  registerProfiles,
  registerProvider,
  registerStructured,
  registerTool,
  registerTools,
  requireTool,
  resetTools,
  resolveTurn,
  runDecision,
  runEmbedding,
  runSession,
  runTurn,
} from './default-scope.ts';
export type { CompactionSplit, CompactionTokens } from './engine/compaction.ts';
export {
  compactedTurn,
  compactionMeter,
  compactionNeeded,
  resolveCompactionTokens,
  resolveHistoryTokens,
  shouldCompact,
  splitForCompaction,
} from './engine/compaction.ts';
export type { RunDecisionOptions } from './engine/decision.ts';
export { DecisionError, validateDecisionRequest } from './engine/decision.ts';
export type { RunEmbeddingOptions } from './engine/embedding.ts';
export type { LiveIngressChannel } from './engine/live-ingress.ts';
export {
  assertLiveIngress,
  assertLiveIngressConfigured,
  hasAnyLiveIngress,
  liveIngressChannelDefault,
  liveIngressEnabled,
  liveIngressEnabledFromSpec,
} from './engine/live-ingress.ts';
export type {
  LiveLine,
  LiveLineEnd,
  LiveLineEvent,
  LiveLineRole,
  LiveLines,
  LiveLineWork,
  RunSessionOptions,
  SignInGatePolicy,
} from './engine/session/mod.ts';
export type { TokenCount, TokenEstimator } from './engine/token-estimate.ts';
export {
  loadTokenEstimator,
  TOKEN_TEXT_ENCODING,
} from './engine/token-estimate.ts';
export { sumTokens } from './engine/usage.ts';
export { isMediaRefPart } from './interaction-parts.ts';
export type { JsonObject, JsonValue } from './json.ts';
export { jsonObjectSchema, jsonValueSchema } from './json.ts';
export type {
  ProfileGraphEditor,
  ProfileGraphFacet,
  ProfileGraphFacetId,
  ProfileGraphRole,
} from './profile-graph.ts';
export {
  PROFILE_GRAPH,
  profileGraphFacet,
  spineFacetsForProfileType,
} from './profile-graph.ts';
export { unsetValue } from './profile-presence.ts';
export { outOfScopeFields, profileTypesForField } from './profile-scope.ts';
export type { DecisionModelBinding, ModelBinding, RuntimeAbilities } from './protocols/binding.ts';
export {
  checkBinding,
  commonModelSettingsSchema,
  decisionModelBindingSchema,
  keySlotSchema,
  keySlotsOf,
  modelBindingSchema,
} from './protocols/binding.ts';
export type { ProviderLimits } from './protocols/limits.ts';
export { providerLimitsSchema } from './protocols/limits.ts';
export type { EstimatedCost, ModelPrice, PriceTable, Rates } from './protocols/prices.ts';
export { costFromPrices } from './protocols/prices.ts';
export type {
  Continuation,
  DecisionCall,
  EmbeddingCall,
  EmbeddingMediaKind,
  EmbeddingModelLimits,
  ExtensionBodyAt,
  ExtensionReader,
  LiveToolResult,
  ModelProfileType,
  Protocol,
  ProtocolContentEvent,
  ProtocolContext,
  ProtocolDefinition,
  ProtocolEvent,
  ProtocolExtension,
  ProtocolOperations,
  ProtocolRequest,
  ProtocolSession,
  ProtocolSocket,
  SendInit,
  UpstreamFailure,
} from './protocols/protocol.ts';
export { carriesTo, defineProtocol, extendProtocol, modelOptions } from './protocols/protocol.ts';
export type {
  Authorize,
  DecisionModelSettings,
  ModelSettings,
  Outgoing,
  Provider,
  ProviderDefinition,
  ProviderRegistry,
  RegisteredProvider,
  Registration,
  Serve,
  Signer,
} from './protocols/provider.ts';
export {
  bearer,
  createProviderRegistry,
  defineProvider,
  endpointUrlSchema,
  header,
  query,
} from './protocols/provider.ts';
export type {
  CallSetup,
  KeyCheck,
  OpenWebSocket,
  ProtocolCall,
  ProviderHostOptions,
} from './protocols/runtime.ts';
export { callProtocol, checkKey, plainWebSocket } from './protocols/runtime.ts';
export type { MediaInputChannel } from './registry/catalog.ts';
export {
  clampThinkingLevel,
  clampThinkingLevelForApiId,
  mediaChannelForMime,
  mediaKindForMime,
  mimeAllowed,
  mimeEssence,
  modelEntryByApiId,
  requireModelBinding,
} from './registry/catalog.ts';
export type { KernelRegistry } from './registry/kernel-registry.ts';
export { createKernelRegistry } from './registry/kernel-registry.ts';
export { optionsProblem, optionValues } from './registry/options.ts';
export type {
  DecisionProfileDefinition,
  EmbeddingProfileDefinition,
  HostProfileDefinition,
  ImageProfileDefinition,
  LiveProfileDefinition,
  ProfileDefinition,
  ProfileDefinitionBase,
  ProfileRegistry,
  SpeechProfileDefinition,
  TextProfileDefinition,
  TranscriptionProfileDefinition,
} from './registry/profiles.ts';
export { createProfileRegistry, defineProfile } from './registry/profiles.ts';
export { projectProfileObject, requireModelProfile } from './registry/resolve.ts';
export type { SchemaRegistry } from './registry/schemas.ts';
export { createSchemaRegistry } from './registry/schemas.ts';
export { resolveTurnSystemPrompt } from './registry/system-prompt.ts';
export type { CredentialContext, CredentialResolver, KeyCredential } from './registry/vault.ts';
export {
  API_EXPORTS,
  catalogPathFor,
  EXTRA_FIELDS,
  fieldMeta,
  PROFILE_FIELDS,
  REQUEST_FIELDS,
} from './schema.ts';
export type { KernelScope } from './scope.ts';
export { createKernelScope, defaultKernelScope } from './scope.ts';
export type {
  AwaitingUserInput,
  PostToolReached,
  StageAffordance,
  StageApplyInput,
  StageApplyOutput,
  StageApplyWarning,
  StageApplyWarningCode,
  StageContext,
  StageEventExtra,
  StageFailureRewrite,
  StageHandler,
  StageInject,
  StageMutate,
  StageMutateSubject,
  StageResult,
} from './stages.ts';
export {
  applyStageResult,
  STAGE_AFFORDANCE_MATRIX,
  STAGE_AFFORDANCES,
  stageAllowsAffordance,
  stageEventFields,
  stageHandlersInOrder,
} from './stages.ts';
export type {
  MediaTurnBehaviourSpec,
  ProfileTurnBehaviourSpec,
  ProfileTurnResumptionSpec,
  TurnContinueFrom,
  TurnStop,
} from './stop.ts';
export {
  AUTO_CONTINUE_DELAY_MS,
  CONTINUE_INSTRUCTION_TYPES,
  DEFAULT_ALLOW_CONTINUE,
  DEFAULT_AUTO_CONTINUE,
  GenerationStopError,
  isContinueStopKind,
  isGenerationStopError,
  isResumeableStop,
  isUserCancelledStop,
  profileAllowsInject,
  profileAllowsSteering,
  profileTurnResumption,
  resendsFailedCalls,
  shouldAutoContinue,
  turnStopFromClientStreamEnd,
} from './stop.ts';
export type { SystemReadingLine } from './system-lines.ts';
export { systemLinesProblem, systemReading } from './system-lines.ts';
export { systemPromptProblem } from './system-parts.ts';
export { decidedAccessForCall, toolAccessCeiling, toolAccessForCall } from './tools/access.ts';
export { activityLabelProblem } from './tools/activity-label.ts';
export { agentToolInputFor, agentToolOutput } from './tools/agent.ts';
export type {
  ToolBackground,
  ToolBackgroundCall,
  ToolBackgroundHandle,
  ToolBackgroundService,
  ToolBackgroundSettled,
  ToolSteerReceipt,
  ToolSteerRefusal,
} from './tools/background.ts';
export { declaredInputSchema } from './tools/call-order.ts';
export type { ClientRenderable, ClientRenderableContent } from './tools/client-renderable.ts';
export type { ToolCallCost, ToolCallUsage } from './tools/cost.ts';
export { failedActivity } from './tools/events.ts';
export type { StatedToolFailure } from './tools/failed.ts';
export { ToolFailed } from './tools/failed.ts';
export type { ToolFailureCode } from './tools/failure-codes.ts';
export { TOOL_FAILURE_CODES } from './tools/failure-codes.ts';
export {
  type AnsweredGate,
  answerGatedCall,
  GATE_DECISIONS,
  type GateAnswerRequest,
  type GateDecision,
  gateExpired,
  type HeldGatedCall,
  resolveGateTtlMs,
  sessionPermissionsAfterApproval,
  type ToolGateAuth,
} from './tools/gate-answer.ts';
export type { LiveToolBehavior, LiveToolScheduling, ToolLive } from './tools/live.ts';
export { LIVE_TOOL_BEHAVIORS, LIVE_TOOL_SCHEDULINGS } from './tools/live.ts';
export type { MemoryToolExecutionOptions } from './tools/memory-execution.ts';
export { createMemoryToolExecution } from './tools/memory-execution.ts';
export type {
  AskAgentDecides,
  AskAllows,
  AskAnswer,
  AskAnswered,
  AskAnsweredQuestion,
  AskAnswerOf,
  AskAnswerValues,
  AskAsked,
  AskCard,
  AskCardInput,
  AskCardInputSchema,
  AskCardShown,
  AskConstraints,
  AskDates,
  AskIssue,
  AskIssueCode,
  AskOption,
  AskOptionImage,
  AskOptionInput,
  AskOptionResolver,
  AskQuestion,
  AskQuestionBase,
  AskQuestionInput,
  AskQuestionKind,
  AskQuestionOf,
  AskRefOption,
  AskResolvedField,
  AskResolvedOption,
  AskResolvedReadBack,
  AskResponse,
  AskSentFile,
  AskSomethingElse,
  AskSomethingElseKind,
  AskUnknownRef,
  AskUpload,
  AskUserQuestionConfig,
  AskUserQuestionOutput,
  AskUserQuestionOutputSchema,
  AskUserQuestionToolDef,
  AskWrittenOption,
  CredentialQuery,
  McpProtocolVersion,
  McpRpcResponse,
  ProbeToolOptions,
  SealedCredentialHostOptions,
  SealedSlot,
  ToolProbe,
  ToolProbeAnswer,
  ToolProbeTarget,
  ToolRegistry,
} from './tools/mod.ts';
export {
  ASK_ISSUE_CODES,
  ASK_MAX_QUESTIONS,
  ASK_QUESTION_KINDS,
  ASK_SCALE_STOPS,
  ASK_SOMETHING_ELSE_KINDS,
  askAnswered,
  askAnswerText,
  askCardInputSchema,
  askCardSchema,
  askNumberStart,
  askResponseIssues,
  askResponseSchema,
  askResponseText,
  askTakesSomethingElse,
  askUploadTakes,
  askUserQuestionOutputSchema,
  askUserQuestionTool,
  assertToolSettings,
  authorizeToolReplay,
  createToolRegistry,
  credentialPlacement,
  executeHttpTool,
  executeMcpTool,
  executeRegisteredTool,
  formatToolFailureForModel,
  formatToolResult,
  isUnsupportedMcpProtocolError,
  leanToolResultData,
  MCP_PROTOCOL_VERSIONS,
  mcpRequestMeta,
  parseMcpRpcResponse,
  prepareTurnToolSnapshot,
  probeTool,
  projectForModel,
  registerHarnessTools,
  resolveToolAuth,
  sealedCredentialHost,
  showAskCard,
  toolOutputPartSchema,
  withCredentialQuery,
} from './tools/mod.ts';
export type {
  BackgroundToolEvent,
  BeginToolOperationResult,
  PageToolDispatch,
  PageToolExecution,
  SavedToolInvocation,
  TerminalToolEvent,
  ToolExecutionCoordinator,
  ToolOperationClaim,
  ToolOperationIdentity,
  ToolOperationOutcome,
  ToolOperationReply,
  ToolOperationUncertainty,
} from './tools/operation.ts';
export {
  savedToolInvocationSchema,
  toolInvocationHash,
  toolOperationOutcomeSchema,
  toolOperationReplySchema,
} from './tools/operation.ts';
export { pageFailureSchema } from './tools/page-answer.ts';
export { toolAuthForCall } from './tools/registry.ts';
export type {
  RunToolStepRequest,
  SettledToolCall,
  ToolCallResult,
  ToolStepCallResult,
} from './tools/run.ts';
export { jsonSchemaFromZod } from './tools/schema.ts';
export { CredentialRefusedError } from './tools/signed-in-fetch.ts';
export type {
  ModelToolResult,
  PageAnswer,
  PageFailure,
  ToolAccessByInput,
  ToolAuthConfig,
  ToolAuthFor,
  ToolContext,
  ToolLabels,
  ToolMediaEntry,
  ToolStepDef,
  ToolStepEvent,
  ToolStreamEvent,
} from './tools/types.ts';
export {
  awaitingUserInputSchema,
  type GateReference,
  gateReferenceSchema,
  isAwaitingUserInput,
  keptReply,
  reasoningPartSchema,
  type ToolOutputPart,
  TURN_EVENT_PART_SCHEMAS,
  TURN_EVENT_SCHEMAS,
  toolGateSchema,
  turnDoneOf,
  turnEventSchema,
  turnHistoryMessageSchema,
  turnToolSnapshotSchema,
} from './turn-events.ts';
export type * from './types.ts';
export {
  messageParts,
  type RefText,
  refIdText,
  textOfParts,
  type UserPart,
  type UserRef,
  userPartSchema,
} from './user-parts.ts';
export { base64ToBytes, bytesToBase64 } from './util/base64.ts';
export type { Equals } from './util/exact-type.ts';
export { isRecord, sameShape } from './util/record.ts';
export type {
  AuthUnauthenticatedPolicy,
  CustomToolType,
  HttpMethod,
  StudioAuthType,
  ToolAccess,
  ToolAuthType,
  ToolPermission,
  ToolType,
} from './vocabulary.ts';
export {
  ATTACHMENT_ACCEPT_MIMES,
  AUTH_UNAUTHENTICATED_POLICIES,
  AWAITING_USER_INPUT_KINDS,
  AWAITING_USER_INPUT_STATUS,
  COMPACTION_METERS,
  COMPACTION_OUTCOMES,
  COMPACTION_TIMINGS,
  COMPACTION_WRITERS,
  CONTINUE_STOP_KINDS,
  HTTP_METHODS,
  IMAGE_ATTACHMENT_ACCEPT_MIMES,
  isKeySlotName,
  isToolGateKind,
  isTurnInjectStage,
  isTurnStage,
  KEY_SLOT_NAME,
  MEDIA_INPUT_KIND_VALUES,
  MEDIA_INPUT_KINDS,
  MEDIA_WILDCARDS,
  PROFILE_HANDLE_MAX_CHARS,
  PROFILE_ID_MAX_CHARS,
  PROFILE_TYPES,
  SPEECH_AUDIO_FORMATS,
  STREAM_MODES,
  STUDIO_AUTH_TYPES,
  SUMMARY_MODES,
  THINKING_LEVELS,
  TOOL_ACCESS,
  TOOL_AUTH_TYPES,
  TOOL_GATE_KINDS,
  TOOL_LOAD_TIERS,
  TOOL_PERMISSION,
  TOOL_TYPES,
  TURN_INJECT_STAGES,
  TURN_STAGES,
  TURN_STOP_KINDS,
  VOICE_ACCEPT_MIMES,
} from './vocabulary.ts';
