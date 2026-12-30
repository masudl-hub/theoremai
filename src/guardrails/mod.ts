/**
 * Inbound and outbound guardrail primitives: sanitization, injection, and sensitive detection,
 * canary egress gates, the detectors, and public error mapping. App-specific policy copy stays host-owned.
 *
 * @module
 */

export type {
  Boundary,
  BoundaryMeta,
  ToolBoundary,
  ToolCrossing,
  ToolKind,
} from './boundaries.ts';
export {
  BOUNDARIES,
  BOUNDARY_META,
  recordOf,
  TOOL_BOUNDARIES,
  TOOL_KINDS,
  toolBoundary,
} from './boundaries.ts';
export type { CanaryGateResult, CanaryStreamGate } from './canary.ts';
export {
  bindCanary,
  createCanaryStreamGate,
  eventHasCanary,
  isStreamedCanaryEvent,
  mintCanary,
  OMIT_CANARY,
  redactCanary,
  scanTextForCanaryLeak,
  USER_CLOSE,
  USER_OPEN,
  wrapUserData,
} from './canary.ts';
export type { CanaryGateSession } from './canary-gate.ts';
export { createCanaryGateSession, filterCanaryGatedEvents } from './canary-gate.ts';
export type { TurnDestinations } from './destinations.ts';
export {
  addGivenDestinations,
  addHistoryDestinations,
  addRequestDestinations,
  addResultDestinations,
  checkDestinationGate,
  turnDestinations,
} from './destinations.ts';
export type { Detection, DetectOutcome } from './detect-at.ts';
export { detectAt } from './detect-at.ts';
export type {
  ContentOf,
  DetectAction,
  DetectMatrix,
  DetectMeta,
  Detector,
  DetectorConfig,
  DetectorDeclaration,
  DetectorGroup,
  DetectorRule,
  DetectorSource,
  DetectSources,
  DetectSpec,
  HostDetector,
  HostDetectorConfig,
  HostDetectorId,
  HostFind,
  HostSpan,
  NameAllow,
  ResolvedAllow,
  ResolvedDetect,
  UrlAllow,
  UrlDetector,
} from './detectors.ts';
export {
  actionAt,
  DETECT_ACTION_META,
  DETECT_ACTIONS,
  DETECT_DEFAULTS,
  DETECTOR_BOUNDARIES,
  DETECTOR_GROUP_META,
  DETECTOR_GROUPS,
  DETECTOR_META,
  DETECTORS,
  detectProblem,
  detects,
  HOST_FIND_HOLD,
  HOST_FIND_HOLD_LIVE,
  hintProblem,
  PATTERN_DETECTORS,
  resolveAllow,
  resolveDetect,
} from './detectors.ts';
export { hitRules } from './egress.ts';
export type { GivenUrls } from './egress-urls.ts';
export type { ErrorCopies, ErrorCopy, ErrorKind, TheoremErrorOptions } from './error.ts';
export {
  describeError,
  ERROR_KINDS,
  errorKind,
  isAbortError,
  isTimeoutError,
  kindOfHttpStatus,
  publicError,
  TheoremError,
  throwIfAborted,
  toErrorEvent,
  withPublicLabels,
} from './error.ts';
export { errorCopiesSchema, errorKindSchema, guardrailEventSchema } from './event-schemas.ts';
export {
  guardrailFromHits,
  guardrailFromVerdict,
  guardrailTurnEvent,
  projectGuardrailTurnEvent,
} from './events.ts';
export {
  hitFromSpan,
  projectGuardrailEvent,
} from './hits.ts';
export type { CompiledPatterns, HostPattern } from './host-patterns.ts';
export {
  listsPatterns,
  patternListProblem,
} from './host-patterns.ts';
export { injectionSpans } from './injection.ts';
export type {
  ClientLabelKey,
  ErrorLabelKey,
  LabelKey,
  LabelOverrides,
  LabelParams,
  ReasonKey,
} from './labels.ts';
export {
  CLIENT_LABEL_KEYS,
  HOST_LABEL_KEYS,
  LABEL_KEYS,
  labelCatalogRows,
  labelDefault,
  labelText,
  overrideLabels,
  resetLabels,
  validateLabelOverrides,
} from './labels.ts';
export type {
  LiveHeldOutput,
  LiveOutboundBatchResult,
  LiveOutboundGateSession,
} from './live-outbound-gate.ts';
export {
  abortLiveOutboundTurn,
  createLiveOutboundGateSession,
  finalizeLiveOutboundTurn,
  processLiveOutboundBatch,
} from './live-outbound-gate.ts';
export { resolveGuardrailPolicy } from './policy.ts';
export type {
  ProgressiveYieldGate,
  ProgressiveYieldGateOptions,
  ProgressiveYieldResult,
} from './progressive-yield.ts';
export { createOutboundProgressiveGate, createProgressiveYieldGate } from './progressive-yield.ts';
export { PROMPT_ECHO_WORDS, scanTextForPromptEcho } from './prompt-echo.ts';
export type { QuotaSlotStatus } from './quota.ts';
export {
  clientIp,
  quotaBusy,
  quotaExhausted,
  releaseSlot,
  resetSlots,
  skipQuota,
  takeSlot,
} from './quota.ts';
export type { GuardrailRule } from './rules.ts';
export {
  DETECT_RULES,
  detectRule,
  EGRESS_RULES,
  NETWORK_RULES,
  TOOL_RULES,
} from './rules.ts';
export type { SanitizedTurnRequest } from './sanitize.ts';
export {
  sanitizeProjectId,
  sanitizeTurnRequest,
  sanitizeTurnRequestWithEvents,
} from './sanitize.ts';
export { sensitiveSpans } from './sensitive.ts';
export type {
  SensitiveGroup,
  SensitiveGroups,
  SensitiveSelection,
  SensitiveSwitches,
} from './sensitive-groups.ts';
export { SENSITIVE_GROUPS } from './sensitive-groups.ts';
export type { ScanText } from './serialize.ts';
export { scanTextOf, textForScan } from './serialize.ts';
export type { Directive, DirectiveSignal } from './tool-directives.ts';
export { advisoryLevel, DIRECTIVE_SIGNALS, directives } from './tool-directives.ts';
export { TOOL_CLOSE } from './tool-fence.ts';
export type { GuardedToolText, InspectedToolArguments } from './tool-result.ts';
export {
  checkTaintGate,
  composeToolText,
  guardToolFailureText,
  guardToolResult,
  inspectToolArguments,
  isRemoteOrigin,
  isSuspicious,
  isTainted,
  recordTaint,
  toolCallEvent,
  wrapToolData,
} from './tool-result.ts';
export type {
  AdvisoryLevel,
  BlockedReplyOnBlock,
  BlockedReplySpec,
  DecisionDisclosureEnforcer,
  DecisionDisclosureVerdict,
  DecisionGuardrailsSpec,
  GuardrailAction,
  GuardrailContext,
  GuardrailEvent,
  GuardrailHit,
  GuardrailStage,
  HostGuardrailsSpec,
  LiveSpeechMode,
  NetworkGuardrailSpec,
  OutboundPayload,
  ProfileGuardrailsSpec,
  Provenance,
  QuotaGuardrailSpec,
  ResolvedBlockedReply,
  ResolvedGuardrailPolicy,
  Severity,
  TaintAccessGates,
  TaintGate,
  TaintGuardrailSpec,
  TaintVerdict,
  ToolOrigin,
  TrustLevel,
  TurnTaint,
  Verdict,
} from './types.ts';
export {
  ADVISORY_LEVELS,
  BLOCKED_REPLY_ON_BLOCK,
  GUARDRAIL_STAGES,
  LIVE_SPEECH_MODES,
  SEVERITIES,
  TAINT_GATES,
  TOOL_ORIGINS,
  TRUST_LEVELS,
} from './types.ts';
