import type { ProviderCheckpoint, ProviderContinuationPolicy } from './checkpoint.ts';
import type { JsonObject } from './json.ts';
import type { FieldMeta, KeyVault } from './schema.ts';
import type { StageHandler } from './stages.ts';
import type { ToolBackgroundService } from './tools/background.ts';
import type { GateDecision } from './tools/gate-answer.ts';
import type {
  PageToolExecution,
  ToolExecutionCoordinator,
  ToolOperationOutcome,
} from './tools/operation.ts';
import type {
  AgentCall,
  AgentCallHook,
  AgentCallRequest,
  AgentToolDef,
  AgentToolInput,
  AgentToolOutput,
  HostProfileToolsSpec,
  InvokeToolRequest,
  InvokeToolResume,
  InvokeToolStepCall,
  InvokeToolStepRequest,
  LiveProfileToolsSpec,
  ModelToolResult,
  PageAnswer,
  ProfileLoopGuard,
  ProfileToolsSpec,
  RegisteredTool,
  ToolCallEvent,
  ToolFailure,
  ToolGate,
  ToolLoadContext,
  ToolMediaEntry,
  ToolPolicy,
  TurnToolSnapshot,
  WireFunctionTool,
} from './tools/types.ts';
import type {
  AttemptReason,
  CallDone,
  CompactionFailure,
  CompactionResult,
  CompactionSignal,
  DoneFields,
  GroundingEvent,
  InjectedMessages,
  InteractionMediaPart,
  InteractionMediaRefPart,
  InteractionPart,
  InteractionTextPart,
  InvalidField,
  ModelEvent,
  ProviderEvidence,
  RemovedCause,
  RemovedItem,
  RenderedItem,
  ResendReply,
  SessionEnded,
  SessionEvent,
  SessionEventKind,
  SessionEventOf,
  Source,
  ToolListChange,
  ToolOutputMediaPart,
  ToolOutputPart,
  ToolOutputRefPart,
  TurnCost,
  TurnEvent,
  TurnEventOf,
  TurnEventType,
  TurnGroundingCount,
  TurnHistoryMessage,
  TurnResponse,
  TurnTokenSide,
  TurnTokens,
} from './turn-events.ts';
import type { UserPart } from './user-parts.ts';
import type {
  CompactionMeter,
  CompactionOutcome,
  CompactionTiming,
  CompactionWriter,
  ContextSender,
  ContinueStopKind,
  KeySlot,
  LiveActivityHandling,
  LiveEndSensitivity,
  LiveStartSensitivity,
  MediaInputKind,
  ProfileType,
  SpeechAudioFormat,
  StreamMode,
  SummaryMode,
  ThinkingLevel,
  ToolLoadTier,
  TurnInjectStage,
  TurnStage,
  TurnStopKind,
} from './vocabulary.ts';

export type {
  AgentCall,
  AgentCallHook,
  AgentCallRequest,
  AgentToolDef,
  AgentToolInput,
  AgentToolOutput,
  AttemptReason,
  CallDone,
  CompactionFailure,
  CompactionMeter,
  CompactionOutcome,
  CompactionResult,
  CompactionSignal,
  CompactionTiming,
  CompactionWriter,
  ContinueStopKind,
  DoneFields,
  FieldMeta,
  GroundingEvent,
  HostProfileToolsSpec,
  InjectedMessages,
  InteractionMediaPart,
  InteractionMediaRefPart,
  InteractionPart,
  InteractionTextPart,
  InvalidField,
  InvokeToolRequest,
  InvokeToolResume,
  InvokeToolStepCall,
  InvokeToolStepRequest,
  KeySlot,
  KeyVault,
  LiveActivityHandling,
  LiveEndSensitivity,
  LiveProfileToolsSpec,
  LiveStartSensitivity,
  MediaInputKind,
  ModelEvent,
  ProfileLoopGuard,
  ProfileToolsSpec,
  ProfileType,
  ProviderEvidence,
  RegisteredTool,
  RemovedCause,
  RemovedItem,
  RenderedItem,
  ResendReply,
  SessionEnded,
  SessionEvent,
  SessionEventKind,
  SessionEventOf,
  Source,
  SpeechAudioFormat,
  StreamMode,
  SummaryMode,
  ThinkingLevel,
  ToolCallEvent,
  ToolFailure,
  ToolGate,
  ToolListChange,
  ToolLoadContext,
  ToolLoadTier,
  ToolMediaEntry,
  ToolOutputMediaPart,
  ToolOutputPart,
  ToolOutputRefPart,
  ToolPolicy,
  TurnCost,
  TurnEvent,
  TurnEventOf,
  TurnEventType,
  TurnGroundingCount,
  TurnHistoryMessage,
  TurnResponse,
  TurnStage,
  TurnStopKind,
  TurnTokenSide,
  TurnTokens,
  TurnToolSnapshot,
  WireFunctionTool,
};

/** A host-chosen key naming one model binding in a profile's `models`. */
export type ModelId = string;

/** The id of a provider-side tool such as web search. */
export type BuiltinToolId = string;
/** The id a profile lists in `tools.allow` and the model calls a tool by. */
export type ToolId = string;

/** The id of a registered structured-output schema. */
export type StructuredSchemaId = string;

/** A structured-output schema resolved to its JSON Schema. */
export interface ResolvedStructured {
  id: StructuredSchemaId;
  jsonSchema: Record<string, unknown>;
}

/** A provider-side tool the turn uses, with the args the request addressed to it. */
export interface ProviderBuiltin {
  id: BuiltinToolId;
  args?: JsonObject;
}

/** Args a request hands to built-in tools, each checked by the schema its adapter declares. */
export type BuiltInArgs = Record<BuiltinToolId, JsonObject>;

/** The id a profile is registered and run under. */
export type ProfileId = string;

/** The roles a history message can carry. */
export type ChatRole = 'system' | 'user' | 'assistant';

/** Host strings (presets own the vocabularies); an unpinned value is the provider default. */
export interface ProfileImageSpec {
  /** The shape of generated images, such as 16:9. */
  aspectRatio?: string;
  /** How detailed generated images are, such as 1K, 2K or 4K. */
  resolution?: string;
  /**
   * The file type of generated images; a provider that takes a fixed set of types may use png for
   * any other.
   */
  mimeType?: string;
  /**
   * How much effort the model spends on each image: auto, low, medium, or high. A provider that has
   * no such setting refuses it.
   */
  quality?: string;
  /**
   * The background of generated images: auto, transparent, or opaque. A provider that has no such
   * setting refuses it.
   */
  background?: string;
  /** How many images one request makes, where the provider takes a count. */
  n?: number;
  /** A seed for repeatable images, where the provider and the model honour it. */
  seed?: number;
  /** Compression from 0 to 100 for jpeg and webp images, where the provider takes it. */
  outputCompression?: number;
  /**
   * Images sent with every turn, before the user's. Each is bytes (`data`) or a link (`uri`). Some
   * providers take http(s) links only, and none with includeText.
   */
  references?: Array<TurnBlob | TurnMediaRef>;
  /**
   * Whether the model may write text alongside its images; with some providers this also sends the
   * system instruction and history.
   */
  includeText?: boolean;
}

import type { InboxItem, PolicyChoice, PolicyMoment } from '../conversation/types.ts';
import type { DecisionModelBinding, ModelBinding } from './protocols/binding.ts';
import type { ProviderHostOptions } from './protocols/runtime.ts';

export type { DecisionModelBinding, ModelBinding };

/** What a compaction trigger sees when it decides whether to compact. */
export interface CompactionTriggerContext {
  tokens: number;
  maxTokens: number;
  compactAt: number;
  meter: CompactionMeter;
  /** Media parts not counted in `tokens` — no verified rule for this model. */
  unknownMedia: number;
}

/** When history compacts and how: the meter, the token budget, and the compactor. */
export interface CompactionSpec {
  /**
   * The token budget compactAt is a fraction of.
   *
   * @remarks Token budget compared by the trigger (`compactAt * maxTokens`). Meaning depends on
   * `meter`: history budget vs full-prompt input budget.
   */
  maxTokens: number;
  /**
   * The fraction of maxTokens, between 0 and 1, at which compaction starts, unless trigger decides.
   *
   * @remarks Fraction of `maxTokens` at which compaction fires. Must be in (0, 1).
   */
  compactAt: number;
  /**
   * How much recent history compaction keeps: a number of exchanges (1 or more), a fraction of
   * maxTokens below compactAt, or 0 to compact it all.
   *
   * @remarks Recent exchanges kept verbatim (an exchange is a user message and everything up to the
   * next one). `≥ 1` = exchange count, `(0, 1)` = fraction of `maxTokens`, `0` = compact all.
   */
  previousExchanges: number;
  /**
   * The text profile that writes the summary; register it before this one. Leave it out and a text
   * agent summarises its own history, with its own instructions and model and no tools. Its
   * registered model binding selects the provider independently of the calling agent.
   *
   * @remarks Profile id of the compaction agent. Must be registered before the owning profile. Omit
   * it and the agent compacts its own history: the same instructions and model, no tools.
   */
  profile?: ProfileId;
  /**
   * Whether the kernel compacts before the turn or tells the host to compact after it.
   *
   * @remarks When compaction runs relative to the primary turn.
   * - `'before'`: kernel compacts synchronously before the turn; user pays latency on this turn.
   * - `'after'`: kernel signals in the `done` event; host runs compaction asynchronously.
   */
  timing: CompactionTiming;
  /**
   * What the threshold counts.
   *
   * @remarks Threshold meter. Defaults to `'history'`. Use `'input'` when the host prefers provider
   * full-prompt usage (after subtracting a known baseline in `maxTokens` / `compactAt`).
   */
  meter?: CompactionMeter;
  /**
   * Who writes the summary. provider needs a model whose provider can write one.
   *
   * @remarks Defaults to `'compactor'`. With `'provider'`, a model whose protocol cannot write a
   * summary is refused at registration, and the compactor writes the summary when the provider
   * gives none; the result's `providerFailure` says why.
   */
  writer?: CompactionWriter;
  /**
   * Your function that decides when to compact, in place of compactAt and maxTokens. A throw is
   * reported as hook_failed, and compactAt and maxTokens decide.
   *
   * @remarks Replaces the default `tokens > compactAt * maxTokens` check.
   */
  trigger?: (ctx: CompactionTriggerContext) => boolean | Promise<boolean>;
}

/** What every request that runs a model takes: how to stop it, and where its trace goes. */
export interface RunControls {
  /**
   * Stops the run when it aborts, and cancels its provider call where the provider can.
   *
   * @remarks Stops the run when it aborts, and cancels in-flight provider HTTP where the adapter
   * supports it.
   */
  signal?: AbortSignal;
  /**
   * Your own values, kept on the trace; Theorem does not read them.
   *
   * @remarks Host-owned metadata preserved on the run's trace records; the kernel does not
   * interpret it.
   */
  metadata?: Record<string, unknown>;
  /**
   * The W3C traceparent of your span; the run's trace joins it as a child.
   *
   * @remarks W3C `traceparent` of the host span this run goes under. The run's root span joins that
   * trace as its child; without it the run starts a new trace. A malformed value throws.
   */
  traceparent?: string;
  /** Your project id, recorded on the trace. */
  projectId?: string;
  /**
   * Your conversation id, recorded on the trace.
   *
   * @remarks Host conversation id, recorded as `gen_ai.conversation.id`.
   */
  conversationId?: string;
  /**
   * Earlier traces this run follows: a resume, a continue, or a retry.
   *
   * @remarks Earlier traces this run follows.
   */
  links?: TurnTraceLink[];
}

/** Which of the profile's models a run uses, and how hard it thinks. */
export interface ModelChoice {
  /**
   * The model id the turn or session picks from the profile's models; one the profile does not
   * declare is refused. The web handler refuses the page's pick unless the profile sets
   * allowModelSelect.
   *
   * @remarks Any declared model id; `allowModelSelect` only governs the interface's pick.
   */
  model?: ModelId;
  /**
   * The effort the turn or session picks from the model's efforts; one the model does not declare
   * is refused. The web handler refuses the page's pick unless the model sets allowEffortSelect.
   *
   * @remarks Any declared effort alias; `allowEffortSelect` only governs the interface's pick.
   */
  effort?: string;
}

/**
 * What a compaction takes from the turn it follows: what made its prompt and tools, and what its
 * trace is filed under. `compactedTurn` reads it off the turn's request.
 */
export interface CompactedTurn
  extends Pick<
    TurnRequest,
    | 'background'
    | 'builtInArgs'
    | 'conversationId'
    | 'effort'
    | 'execution'
    | 'host'
    | 'metadata'
    | 'model'
    | 'options'
    | 'path'
    | 'projectId'
    | 'promoted'
    | 'sessionPermissions'
    | 'system'
  > {
  /** The options the person picked for the turn. */
  input?: Pick<TurnInput, 'options'>;
}

/** `compactHistory` input, for `timing: 'after'`: the host passes back what `done.compaction` carried. */
export interface CompactHistoryRequest
  extends RunControls,
    CompactedTurn,
    Pick<TurnRequest, 'providerState'> {
  /** The profile whose model binding carries the `compaction` spec. */
  profile: ProfileId;
  /** That binding; defaults to the profile's `defaultModel`. */
  model?: ModelId;
  history: TurnHistoryMessage[];
  /**
   * The messages after `history`: the user's message and the reply that carried `done.compaction`.
   * They are never summarized, and end the result's `history` as they are.
   */
  following?: TurnHistoryMessage[];
  /** `done.compaction.tokens`: a failed compactor drops `toCompact` only when this is over `maxTokens`. */
  tokens: number;
}

/** A structured-output schema given inline. */
export interface StructuredSpec {
  /** The JSON Schema a structured reply must follow, sent to the model as its response format. */
  jsonSchema: Record<string, unknown>;
}

/** Caps on the files a turn may attach. */
export interface MediaLimits {
  maxFiles: number;
  maxBytes: number;
  maxTurnBytes: number;
  limitsByMime?: Record<string, number>;
}

/** The input kinds a profile accepts, with their limits. */
export interface MimeInputs extends Partial<MediaLimits> {
  text?: boolean;
  maxTextChars?: number;
  attachments?: { accept: string[] };
  voice?: { accept: string[] };
}

/** Why a message's input was refused: its files, or the length of its text. */
export type AttachmentValidationCode =
  | 'text_too_long'
  | 'mime_not_allowed'
  | 'too_many_files'
  | 'too_many_of_kind'
  | 'file_too_large'
  | 'turn_too_large'
  | 'attachments_not_accepted'
  | 'voice_not_accepted'
  | 'limits_unconfigured';

/**
 * Structured parameters for rendering one validation issue. Validation emits
 * codes + params only; the wording is the labels' `attachments.*` lines.
 */
export interface AttachmentValidationParams {
  maxTextChars?: number;
  maxFiles?: number;
  maxBytes?: number;
  maxTurnBytes?: number;
  mimeType?: string;
  /** The kind of media a count is of, such as `PDF` or `image`. */
  kind?: string;
  channel?: 'attachment' | 'voice';
}

/** One reason a message's input was refused, a file's or its text's; `fileName` names the file when the problem is one file's. */
export interface AttachmentValidationIssue {
  code: AttachmentValidationCode;
  params?: AttachmentValidationParams;
  fileName?: string;
}

/** Picks the structured-output schema by the value of a turn's option, with a fallback. */
export interface StructuredByOption {
  by: string;
  map: Record<string, string>;
  fallback: string;
}

/** What a host validator returns for a candidate output. */
export interface ValidationResult {
  isValid: boolean;
  error?: string;
  finding?: string;
  data?: Record<string, unknown>;
}

/** A host function that checks one structured-output field. */
export type ProfileValidator = (
  candidate: unknown,
  options?: Readonly<Record<string, string>>,
) => ValidationResult | Promise<ValidationResult>;

/** A tool call the turn completed, as an item check reads it. */
export interface TurnToolResult {
  tool: string;
  /** The output the call settled with, after any `post_tool` `mutate`. */
  output: unknown;
}

/** Where one item of a list sits in a structured reply: the list's dotted path and its index there. */
export interface ItemPlace {
  path: string;
  index: number;
}

/** What an item check reads of the turn whose reply it is checking. */
export interface ItemCheckTurn {
  /** The value of each option the turn set. */
  options?: Readonly<Record<string, string>>;
  /** Every tool call the turn completed, in order, across its attempts. */
  toolResults: readonly TurnToolResult[];
  /** The whole structured reply the item is in, as it is being checked. */
  reply: unknown;
  /**
   * The items of `reply` that a check has refused so far, by any rule: the checks run again until
   * no item is newly refused, so an item can be refused because of another one.
   */
  refused: readonly ItemPlace[];
}

/** A host function that checks one item of a list against the reply and what the turn's tools returned. */
export type ProfileItemCheck = (
  item: unknown,
  turn: ItemCheckTurn,
) => ValidationResult | Promise<ValidationResult>;

/**
 * A host check on each item of one list in a structured reply. A refused item
 * never fails the reply: `drop` removes it, and `fix` first asks the model to
 * rewrite the refused items alone, then removes any that are refused again.
 */
export interface ProfileItemRule {
  /**
   * Your check on one item, given the whole reply (turn.reply), the items refused so far
   * (turn.refused) and what the tools of the turn returned (turn.toolResults); it may run more
   * than once on one item. Its error is the line the model reads on a rewrite and the host reads on
   * the removed item. A throw refuses the item, reported as hook_failed.
   */
  check: ProfileItemCheck;
  /**
   * drop removes a refused item. fix first asks the model to rewrite the refused items alone, once
   * and while retries remain, then removes any refused again. The rewrite keeps the reply's schema.
   * After a removal the checks run again on what is left, and remove what they refuse, until they
   * refuse nothing. Removed items leave on the structured event as removed.
   */
  onFail: 'drop' | 'fix';
  /**
   * What tells one item of this list from another, such as its id; it returns a string or a number.
   * With it, a rewrite is read by key: a refused item takes the rewritten item with its key,
   * wherever it sits; one with a kept item's key is ignored; one with a key the list does not
   * hold is added at its end and checked. A refused item with no rewrite of its key is removed as
   * unreadable, and so is one whose key another item of the list shares. Without it, the rewrite is read by its length and order. A throw is reported as
   * hook_failed, and the item has no key.
   */
  key?: ProfileItemKey;
}

/** A host function that names one item of a list, for reading a rewrite of its refused items. */
export type ProfileItemKey = (item: unknown) => string | number;

/** Host validators a profile runs on its structured output. */
export interface ProfileValidationSpec {
  /**
   * Your checks, each keyed by a dotted path into the structured reply, such as diagram.mermaid; a
   * path no structured schema reaches is refused when the profile registers.
   *
   * @remarks Host domain validators keyed by dotted paths into structured output (e.g.
   * `diagram.mermaid`). Presence/required is owned by the JSON Schema; these run only for required
   * paths and for optional paths that are present.
   *
   * @catalog outputs.validation.fields.* Your check on this part of the reply, reached through object properties only; a failure sends its error back to the model to rewrite while retries remain. A throw is a failure, reported as hook_failed.
   */
  fields?: Record<string, ProfileValidator>;
  /**
   * Your checks on the items of a list, each keyed by the dotted path of that list in the
   * structured reply, such as claims; a path no structured schema reaches as a list is refused when
   * the profile registers.
   *
   * @remarks Host checks on list items, keyed by the dotted path of a list in the structured
   * output.
   *
   * @catalog outputs.validation.items.* Your check on each item of this list. A refused item never fails the reply, and the rest of the reply is kept unless a check refuses it once that item is gone.
   */
  items?: Record<string, ProfileItemRule>;
  /**
   * How many times the model may rewrite a reply that fails your checks or the schema's required
   * keys before it goes out as it is; under sse, an attempt that gets rewritten has already
   * streamed. A rewrite of a blocked reply (guardrails.blockedReply) counts against this too.
   */
  maxRetries?: number;
}

/** `voice` is the TTS voice id, not ingress audio (`inputs.voice`). */
export interface ProfileSpeechSpec {
  /**
   * The voice the speech is read in, by the provider's own name for it; a turn's speech.voice
   * replaces it.
   */
  voice?: string;
  /**
   * How the script is delivered, in plain words (pace, mood, accent); it is never read aloud, and a
   * turn's speech.style replaces it. A model that takes no direction ignores it.
   *
   * @remarks How the script is delivered, in plain words: pace, mood, accent. Never read aloud.
   */
  style?: string;
  /**
   * The speaking rate, where 1 is the voice's own pace; a turn's speech.speed replaces it. A
   * provider that has no rate refuses it or ignores it.
   *
   * @remarks The speaking rate; 1 is the voice's own pace.
   */
  speed?: number;
  /**
   * The audio encoding each turn's speech comes back in, and so what the host plays or stores.
   *
   * @remarks A provider that cannot make the format refuses the turn.
   */
  format?: SpeechAudioFormat;
}

/** What one speech turn sets for itself; each field given replaces the profile's `speech` field of that name. */
export type TurnSpeech = Pick<ProfileSpeechSpec, 'voice' | 'style' | 'speed'>;

/** Voice activity detection settings for a live session. */
export interface LiveVadSpec {
  /** Whether the user speaking interrupts the model's reply. */
  activityHandling?: LiveActivityHandling;
  /** How readily the session decides the user has started speaking. */
  startSensitivity?: LiveStartSensitivity;
  /** How readily the session decides the user has stopped speaking. */
  endSensitivity?: LiveEndSensitivity;
  /** How long speech must last, in milliseconds, before it counts as the user starting to speak. */
  prefixPaddingMs?: number;
  /** How long a silence, in milliseconds, ends the user's speech. */
  silenceDurationMs?: number;
}

/**
 * Context window compression for a live session: once the context reaches the
 * trigger, the mechanism shrinks it. Without it, a provider may end a long session.
 */
export interface LiveContextCompressionSpec {
  /**
   * The context size, in tokens, that starts trimming.
   *
   * @remarks Context tokens, counted before a turn, that start compression. A whole number above 0.
   * Omit → the provider's default.
   */
  triggerTokens?: number;
  /**
   * Trims by dropping the oldest turns; the system instruction stays.
   *
   * @remarks Drops the oldest turns; the system instruction stays.
   */
  slidingWindow: LiveSlidingWindowSpec;
}

/** Sliding-window context compression for a live session. */
export interface LiveSlidingWindowSpec {
  /**
   * The context size, in tokens, to trim down to; below the trigger.
   *
   * @remarks Tokens to keep after compressing. A whole number above 0, below `triggerTokens`. Omit
   * → the provider's default.
   */
  targetTokens?: number;
}

/** Which sides of a live session are transcribed. */
export interface LiveTranscriptionSpec {
  /** Whether the user's speech is transcribed. */
  input?: boolean;
  /**
   * Whether the model's speech is transcribed; always on while a detector reads live_reply, since
   * it reads the transcript.
   */
  output?: boolean;
}

/**
 * Realtime ingress modalities for a live session.
 * Distinct from turn `inputs` (file attachments, MIME limits) — these gate
 * `LiveSession.sendAudio` / `sendVideo` / `sendText` channels.
 */
export interface LiveIngressSpec {
  /**
   * Whether the session accepts microphone audio.
   *
   * @remarks Microphone PCM via `sendAudio`. Omit → enabled.
   */
  audio?: boolean;
  /**
   * Whether the session accepts camera frames.
   *
   * @remarks Webcam JPEG frames via `sendVideo`. Omit → enabled.
   */
  video?: boolean;
  /**
   * Whether the session accepts typed text.
   *
   * @remarks Typed text via `sendText`. Omit → disabled (opt-in).
   */
  text?: boolean;
}

/** The prompt a resumed call opens with, and how long away earns it. */
export interface LiveResumedSpec {
  /**
   * A prompt the call sends itself when it resumes, so the agent says it is back. The visitor does
   * not see it. It may use {name}, and is not sent when an option it prints is unset.
   */
  prompt: string;
  /**
   * The shortest time away, in milliseconds, that earns the prompt; a shorter drop resumes
   * silently.
   *
   * @remarks The shortest time away, in milliseconds, the agent remarks on. Omit →
   * `DEFAULT_RESUMED_AFTER_MS`.
   */
  afterMs?: number;
}

/** The settings only a live profile has: ingress, voice, detection, windowing, transcription, and resumption. */
export interface ProfileLiveSpec {
  /** Which channels the session accepts from the user. */
  ingress?: LiveIngressSpec;
  /** The voice the model speaks in. */
  voice?: string;
  /** How the session detects when the user starts and stops speaking. */
  vad?: LiveVadSpec;
  /**
   * Whether the provider sends resume handles, which the host can pass to a new session to carry
   * this one on.
   */
  sessionResumption?: boolean;
  /**
   * A prompt the call sends itself when it opens new, so the agent speaks first. The visitor does
   * not see it. It may use {name}, and is not sent when an option it prints is unset.
   *
   * @remarks A prompt the session sends itself when a call opens new, so the agent speaks first.
   * Omit → the agent waits.
   */
  greeting?: string;
  /**
   * What happens when a call comes back after a drop. It needs live.sessionResumption.
   *
   * @remarks What the agent is prompted with when a call resumes after the caller was away. Omit →
   * a resumed call is silent.
   */
  resumed?: LiveResumedSpec;
  /**
   * Trims the session's context once it grows past the trigger.
   *
   * @remarks Context window compression. Omit → none: the provider ends the session at its limit.
   */
  contextCompression?: LiveContextCompressionSpec;
  /** Text transcripts of the session's speech. */
  transcription?: LiveTranscriptionSpec;
}

/** How a profile's reply streams. */
export interface ProfileStreamingSpec {
  /** Whether the reply reaches the host as the model writes it, or whole. */
  mode?: StreamMode;
  /**
   * Whether the model's thinking reaches the host.
   *
   * @remarks When false, a `thinking` event without words takes the place of each run of `thought`
   * events, on this profile's turns and on those of every agent they call as a tool.
   */
  streamThoughts?: boolean;
}

export type {
  MediaTurnBehaviourSpec,
  ProfileTurnBehaviourSpec,
  ProfileTurnResumptionSpec,
  TurnContinueFrom,
  TurnStop,
} from './stop.ts';

import type { LabelOverrides } from '../guardrails/labels.ts';
import type { ResolveHost } from '../guardrails/network.ts';
import type {
  DecisionGuardrailsSpec,
  HostGuardrailsSpec,
  ProfileGuardrailsSpec,
} from '../guardrails/types.ts';
import type { ProfileObservabilitySpec } from '../observability/types.ts';
import type { CredentialSource } from './auth/credential-source.ts';
import type { MediaTurnBehaviourSpec, ProfileTurnBehaviourSpec, TurnContinueFrom } from './stop.ts';
import type { LabelName } from './tools/activity-label.ts';

/** The model fields every model-running profile shares. */
export interface ProfileModelFields {
  providerContinuation?: ProviderContinuationPolicy;
  /** Host-named models. A request may name any key; the interface may pick one when `allowModelSelect` is set. */
  models: Record<ModelId, ModelBinding>;
  /** The model a turn runs when it names none; registration fills it with the only key when there is one. */
  defaultModel: ModelId;
  /**
   * The person may pick the model from the interface. The host's own request may name any key of
   * `models` either way; a name that is not a key is refused.
   */
  allowModelSelect?: boolean;
  /** Tool-loop ceiling. Omit = `DEFAULT_MAX_STEPS`; `1` = one-shot; `> 1` = hard cap. */
  maxSteps?: number;
}

/** One value an option can take. `description` is what a picker shows beside it. */
export interface OptionChoice {
  /**
   * The value the code sets, which `when` reads and {name} prints.
   *
   * @catalog inputs.options.*.choices.*.value The value the turn sends for this choice, which
   * `when` reads and {name} prints.
   */
  value: string;
  /**
   * What this value means. It is never sent to the model.
   *
   * @catalog inputs.options.*.choices.*.description Visitor-facing blurb for this choice in the
   * composer. Never substituted into prompts.
   */
  description?: string;
}

/** One named option: its `label` for a picker, and the values it can take. */
export interface OptionDecl {
  /**
   * A person-readable title. Omit to show the option's name.
   *
   * @catalog inputs.options.*.label Visitor-facing title for this option in the composer (for
   * example Source Bias). Omit to show the option's name.
   */
  label?: string;
  /**
   * The values this option can take.
   *
   * @catalog inputs.options.*.choices The values this option can take, each with an optional UI
   * description.
   */
  choices: OptionChoice[];
}

/** A profile's options by name. Which object holds them says who drives them. */
export type ProfileOptions = Readonly<Record<string, OptionDecl>>;

/** What a profile accepts as input. */
export interface ProfileInputsSpec {
  /** Whether a turn may send text. */
  text?: boolean;
  /**
   * The longest text, in characters (as JavaScript counts them, like an HTML maxlength), one
   * message may send, counted as the agent receives it, after the page's redaction; a longer
   * message is refused with text.too_long.
   */
  maxTextChars?: number;
  /** Lets turns send files. */
  attachments?: {
    /**
     * The file types a turn may send, where type/* matches a whole family; image profiles take only
     * images, video, and PDF.
     */
    accept: string[];
    /**
     * Lets a person take a photo or video on another device, such as their phone, and have it land
     * attached in this composer; the page's host carries it (`AnotherDeviceCaptureHost`).
     */
    anotherDevice?: boolean;
  };
  /** Lets turns send voice clips. A transcription profile must set it. */
  voice?: {
    /** The audio types a voice clip may be; audio/* matches them all. */ accept: string[];
  };
  /** The most files and voice clips one turn or embedding request may send, counted together. */
  maxFiles?: number;
  /** The largest file or clip, in bytes, a turn or embedding request may send inline. */
  maxBytes?: number;
  /**
   * The most bytes one turn or embedding request may send inline across all its files and clips.
   */
  maxTurnBytes?: number;
  /**
   * Size limits by file type that replace maxBytes for those types.
   *
   * @catalog inputs.limitsByMime.* The largest file of this type (or type/* family), in bytes, a turn or embedding request may send inline.
   */
  limitsByMime?: Record<string, number>;
  /**
   * The options a person picks, each shown as a picker. A prompt reads one as "when reader is
   * student: …" and prints it as {reader}.
   *
   * @remarks The options a person picks: a host shows each one as a picker.
   * @catalog inputs.options.* { label?, choices: { value, description? }[] }. Value is what the turn sends and what {name} prints.
   */
  options?: ProfileOptions;
  /**
   * Lets the page or the host send the agent one package of things to know, read at the context
   * boundary.
   */
  context?: ProfileContextSpec;
}

/** What a live profile declares beside its ingress channels. */
export type LiveInputsSpec = Pick<ProfileInputsSpec, 'options' | 'context'>;

/** Who may send a turn its context, and how much. */
export interface ProfileContextSpec {
  /** Who may send context; context from anyone else is refused. */
  from: ContextSender[];
  /** The longest package, in characters of its JSON, each sender may send. */
  maxChars: number;
}

/** The context each sender gives a turn: any JSON, or text. */
export type TurnContext = Partial<Record<ContextSender, unknown>>;

/** What a profile returns: its structured schema, validation, and streaming. */
export interface ProfileOutputsSpec {
  /**
   * The registered JSON schema the reply must follow, which can vary by option; register it before
   * the profile.
   */
  structured?: StructuredSchemaId | StructuredByOption | null;
  /** Your checks on a structured reply, and how many rewrites a failure gets. */
  validation?: ProfileValidationSpec;
  /** How the reply reaches the host, and whether its thinking does. */
  streaming?: ProfileStreamingSpec;
}

/** Text a reply may not repeat when the rest of its prompt is marked shareable. */
export interface PrivateSystemPart {
  private: string;
}

/** One part of a system prompt: shareable text, or private text a reply may not repeat. */
export type SystemPart = string | PrivateSystemPart;

/**
 * A system prompt: a string, or parts sent concatenated as written. A string,
 * or parts none of which is `{ private }`, is private throughout; once one
 * part is `{ private }`, the plain strings beside it are shareable.
 */
export type SystemPrompt = string | readonly SystemPart[];

/** One line of a profile's prompt: text, or parts kept together. A leading `when` decides it. */
export type SystemLine = string | readonly SystemPart[];

/** A profile's prompt: a string, or lines. Every line that fits is sent, a blank line apart. */
export type ProfileSystem = string | readonly SystemLine[];

/** A stretch of the system prompt as sent, and whether a reply may repeat it. */
export interface SystemPiece {
  text: string;
  private: boolean;
}

/** A profile's handle and system prompt. */
export interface ProfileIdentity {
  /**
   * The name hosts and users see for this agent, at most 32 characters; the model never sees it.
   */
  handle: string;
  /**
   * The options the host's code sets on runTurn, which a person never sees. A line of
   * identity.system reads one as "when plan is free: …" and prints it as {plan}. One named path
   * holds the turn's path.
   *
   * @remarks The options the host's code states. A person never sees them.
   * @catalog identity.options.* { label?, choices: { value, description? }[] }, the same shape as inputs.options.*.
   */
  options?: ProfileOptions;
  /**
   * The instruction the model gets, as one string or a list of lines; some providers send it for an
   * image profile only with includeText on. A line that opens "when plan is free: …" goes only on
   * turns where that fits, and every line that fits is sent, a blank line apart. A line can be a
   * list of parts; mark what must not leak as { private: text }; only that is guarded. With none,
   * the whole prompt is.
   */
  system?: ProfileSystem;
}

/** The fields every profile type shares. */
export interface ProfileCommon {
  providerContinuation?: ProviderContinuationPolicy;
  id: ProfileId;
  identity: ProfileIdentity;
  models: Record<ModelId, ModelBinding>;
  defaultModel: ModelId;
  allowModelSelect?: boolean;
  maxSteps?: number;

  outputs?: ProfileOutputsSpec;
  guardrails?: ProfileGuardrailsSpec;
  observability?: ProfileObservabilitySpec;
  /** This profile's wording: replaces any label default, and any `overrideLabels` entry, for this profile. */
  labels?: LabelOverrides;
}

/** Any JSON value; the state a decision reads. */
export type DecisionJson =
  | null
  | string
  | number
  | boolean
  | DecisionJson[]
  | { [key: string]: DecisionJson };

/** What a decision profile accepts: JSON state up to a byte cap. */
export interface DecisionInputsSpec {
  /** A decision reads JSON state, passed on each call. */
  state: 'json';
  /**
   * The largest state, in bytes, a decision call may send; larger state is refused before it leaves
   * your process.
   */
  maxStateBytes?: number;
}

/**
 * A host-owned id for the decision a profile makes. The trace records it as
 * `theorem.decision.contract`; it is not sent to the provider and does not constrain
 * the questions a call asks.
 */
export type DecisionContractId = string;

/** Decision profile. It cannot be passed to chat or live execution doors. */
export interface DecisionProfile {
  type: 'decision';
  id: ProfileId;
  identity: Pick<ProfileIdentity, 'handle'>;
  /** Exactly one model: a decision profile runs one model and never selects. */
  models: Record<ModelId, DecisionModelBinding>;
  inputs: DecisionInputsSpec;
  decision: {
    /**
     * Your name for this decision, on its traces. Not sent to the model. Not checked against the
     * questions.
     */
    contract: DecisionContractId;
  };
  guardrails?: DecisionGuardrailsSpec;
  observability?: ProfileObservabilitySpec;
  /** This profile's wording: replaces any label default, and any `overrideLabels` entry, for this profile. */
  labels?: LabelOverrides;
}

/** Text or nested text instruction entries. Non-text leaves are rejected locally. */
export type DecisionEntry = string | DecisionEntry[] | { [key: string]: DecisionEntry };

/** A question answered by picking one of the named criteria. */
export interface DecisionChoiceQuestion {
  type: 'choice';
  instructions: DecisionEntry;
  criteria: Record<string, DecisionEntry>;
}

/** A question answered with a single number, optionally with named criteria. */
export interface DecisionNoulQuestion {
  type: 'noul';
  instructions: DecisionEntry;
  criteria?: Record<string, DecisionEntry>;
}

/** A question answered by scoring against an ordered list of criteria. */
export interface DecisionScoreQuestion {
  type: 'score';
  instructions: DecisionEntry;
  criteria: readonly DecisionEntry[];
}

/** A question answered with the one box that holds what the instructions name, in an image. */
export interface DecisionBoxQuestion {
  type: 'box';
  instructions: DecisionEntry;
  /**
   * The image the box is in: a reference in `assets`, such as `<ghs02>`, or the state field that
   * holds one, such as `photo.front`. Unset, the model reads the image from the instructions.
   */
  image?: string;
}

/** One question a decision answers. */
export type DecisionQuestion =
  | DecisionChoiceQuestion
  | DecisionNoulQuestion
  | DecisionScoreQuestion
  | DecisionBoxQuestion;

/** An image a decision reads: PNG or JPEG bytes as base64, with no `data:` prefix. */
export interface DecisionAsset {
  mimeType: 'image/png' | 'image/jpeg';
  data: string;
}

/** A request to `runDecision`: the profile, the state to judge, and the questions to answer. */
export interface DecisionRequest extends RunControls {
  profile: ProfileId;
  state: Exclude<DecisionJson, null>;
  questions: Record<string, DecisionQuestion>;
  /**
   * Images by reference. Write a reference in a string where its image belongs, in `state`, in a
   * question's instructions, or in its criteria, as the whole string or inside it; the model reads
   * the image in its place, once for each use. Keys are never read. Only the images some string
   * references are sent, so pick references that cannot occur in your text by accident.
   */
  assets?: Record<string, DecisionAsset>;
}

/** The model's answer to one decision question. */
export type DecisionAnswer =
  | { type: 'choice'; choice: string; confidence: number; probabilities: Record<string, number> }
  | { type: 'noul'; noul: number }
  | {
      type: 'score';
      score: number;
      confidence: number;
      legend: Record<string, string>;
      probabilities: Record<string, number>;
    }
  /** Edges are fractions of the image, from its top-left corner. */
  | {
      type: 'box';
      box: { top: number; bottom: number; left: number; right: number };
      confidence: number;
    };

/** What `runDecision` returns: the model and an answer for each question. */
export interface DecisionResult {
  model: string;
  answers: Record<string, DecisionAnswer>;
  /** Provider-reported tokens and cost; a cost worked out from the provider's prices is `estimated`. */
  usage?: { inputTokens: number; outputTokens: number; costUsd?: number; estimated?: true };
}

/** One provider-neutral input part for an embedding request. */
export type EmbeddingPart =
  | { type: 'text'; text: string }
  | { type: 'media'; mimeType: string; data: string }
  | { type: 'media-ref'; mimeType: string; uri: string };

/** One embedding input. Media-only inputs remain valid for native local models. */
export type EmbeddingInput = string | { parts: readonly EmbeddingPart[] };

/** A profile's accepted embedding input kinds and limits. */
export interface EmbeddingInputsSpec {
  /** Whether a turn may send text. */
  text?: boolean;
  /** Lets turns send files. */
  attachments?: {
    /**
     * The file types a turn may send, where type/* matches a whole family; image profiles take only
     * images, video, and PDF.
     */
    accept: string[];
  };
  /** The most files and voice clips one turn or embedding request may send, counted together. */
  maxFiles?: number;
  /** The largest file or clip, in bytes, a turn or embedding request may send inline. */
  maxBytes?: number;
  /**
   * The most bytes one turn or embedding request may send inline across all its files and clips.
   */
  maxTurnBytes?: number;
  /**
   * Size limits by file type that replace maxBytes for those types.
   *
   * @catalog inputs.limitsByMime.* The largest file of this type (or type/* family), in bytes, a turn or embedding request may send inline.
   */
  limitsByMime?: Record<string, number>;
}

/** A profile that returns vectors instead of a model turn. */
export interface EmbeddingProfile extends Omit<ProfileCommon, 'identity' | 'outputs' | 'maxSteps'> {
  type: 'embedding';
  identity: Pick<ProfileIdentity, 'handle'>;
  inputs: EmbeddingInputsSpec;
}

/**
 * What the inputs are for in a search: `query` for what someone asks,
 * `document` for what is searched. A model that embeds the two the same way
 * ignores it.
 */
export type EmbeddingTask = 'query' | 'document';

/** A request to `runEmbedding`. */
export interface EmbeddingRequest extends RunControls {
  profile: ProfileId;
  model?: ModelId;
  input: EmbeddingInput | readonly EmbeddingInput[];
  task?: EmbeddingTask;
}

/** One vector returned for one ordered embedding input. */
export interface EmbeddingVector {
  index: number;
  values: readonly number[];
  dimensions: number;
}

/** Provider usage for an embedding call. */
export interface EmbeddingUsage {
  inputTokens?: number;
  costUsd?: number;
  estimated?: true;
}

/** The normalized result of `runEmbedding`. */
export interface EmbeddingResult {
  model: string;
  embeddings: readonly EmbeddingVector[];
  usage?: EmbeddingUsage;
}

/** A profile that runs text turns. */
export interface TextProfile extends ProfileCommon {
  type: 'text';
  tools: ProfileToolsSpec;
  inputs: ProfileInputsSpec;
  turnBehaviour?: ProfileTurnBehaviourSpec;
}

/**
 * An image profile's inputs: no voice channel, and attachments within
 * `IMAGE_ATTACHMENT_ACCEPT`. Every attachment is a reference the model reads;
 * `maxFiles` caps them.
 */
export type ImageInputsSpec = Omit<ProfileInputsSpec, 'voice'>;

/** A profile that generates images. */
export interface ImageProfile extends ProfileCommon {
  type: 'image';
  image: ProfileImageSpec;
  tools: ProfileToolsSpec;
  inputs: ImageInputsSpec;
  turnBehaviour?: MediaTurnBehaviourSpec;
}

/**
 * Unary TTS — text-in locked by type; no tools / inputs block. The input text is the transcript;
 * there is no system prompt, so no canary is planted and nothing of the profile's own can leak.
 */
export interface SpeechProfile extends Omit<ProfileCommon, 'identity'> {
  type: 'speech';
  identity: Pick<ProfileIdentity, 'handle'>;
  speech: ProfileSpeechSpec;
  turnBehaviour?: MediaTurnBehaviourSpec;
}

/** A transcription profile's inputs: voice clips within byte limits, and no text. */
export type TranscriptionInputsSpec = Required<Pick<ProfileInputsSpec, 'voice'>> &
  Pick<ProfileInputsSpec, 'maxFiles' | 'maxBytes' | 'maxTurnBytes' | 'limitsByMime'>;

/**
 * Speech to text: a voice clip in, what was said out as the turn's text. No tools, no system
 * prompt, and no canary, because the model follows no instruction and has nothing of the profile's to leak.
 */
export interface TranscriptionProfile
  extends Omit<ProfileCommon, 'identity' | 'outputs' | 'maxSteps'> {
  type: 'transcription';
  identity: Pick<ProfileIdentity, 'handle'>;
  inputs: TranscriptionInputsSpec & { text: false };
  outputs?: undefined;
  maxSteps?: undefined;
}

/** A profile that holds a live audio session. */
export interface LiveProfile extends Omit<ProfileCommon, 'outputs'> {
  type: 'live';
  live: ProfileLiveSpec;
  inputs?: LiveInputsSpec;
  tools: LiveProfileToolsSpec;
  /** Stage inject gate only; live resumption is `live.sessionResumption`. */
  turnBehaviour?: Pick<ProfileTurnBehaviourSpec, 'allowSteering'>;
}

/**
 * Host-driven tool execution; never runs a model. `invokeTool` runs any tool in
 * `tools.allow` with no visibility, loading tiers, or path gating. `guardrails` holds only
 * the guards that fire on `invokeTool`: quota, canary, and egress guard a model turn, so
 * `defineProfile` refuses them rather than accept inert config.
 */
export interface HostProfile {
  type: 'host';
  id: ProfileId;
  tools: HostProfileToolsSpec;
  guardrails?: HostGuardrailsSpec;
  observability?: ProfileObservabilitySpec;
  /** This profile's wording: replaces any label default, and any `overrideLabels` entry, for this profile. */
  labels?: LabelOverrides;
}

/** The contract that defines an agent’s capabilities and the rules for its interactions. Its type determines which settings it accepts. */
export type Profile =
  | TextProfile
  | ImageProfile
  | SpeechProfile
  | TranscriptionProfile
  | LiveProfile
  | DecisionProfile
  | EmbeddingProfile
  | HostProfile;

/** Profiles that run a model turn — every type except `host` and `decision` (which runs through `runDecision`). */
export type ModelProfile = Exclude<Profile, HostProfile | DecisionProfile | EmbeddingProfile>;

/** The image a profile asks the model to return. */
export interface ImageResponseFormat {
  type: 'image';
  mimeType?: string;
  aspectRatio?: string;
  /** Each protocol sends it under its provider's own name for it. */
  resolution?: string;
  quality?: string;
  background?: string;
  n?: number;
  seed?: number;
  outputCompression?: number;
  includeText: boolean;
}

/** A file sent inline with a turn. */
export interface TurnBlob {
  mimeType: string;
  data: string;
  /** The file's name, used only to tell the user which file was refused; never sent to the model. */
  name?: string;
}

/**
 * Media attachment supplied by reference (provider file uri) instead of bytes.
 * MIME acceptance still applies; base64 and byte limits do not.
 */
export interface TurnMediaRef {
  mimeType: string;
  uri: string;
  /** The file's name, used only to tell the user which file was refused; never sent to the model. */
  name?: string;
}

/** A rejected output and the guidance to retry it with. */
export interface TurnRepairRequest {
  previousOutput: string;
  rejection: string;
  guidance?: string;
}

/** What the user sent for a turn: text, options, attachments, voice, and history. */
export interface TurnInput {
  /** The user's message. */
  text?: string;
  /**
   * The message's words and refs in order, when the person's message names the host's objects. The
   * model reads `text`, never these; Theorem's server writes `text` from them.
   */
  parts?: UserPart[];
  /**
   * Your id for the user's message, shown to the model on its fence as `<user_data id="…">`: 1 to
   * 32 letters, digits, `.`, `_`, `:` or `-`; any other id is refused.
   */
  messageId?: string;
  /**
   * The value a person picked for each option in the profile's inputs.options; an option or a value
   * the profile does not declare is refused.
   *
   * @remarks The value picked for each of the profile's `inputs.options`.
   */
  options?: Readonly<Record<string, string>>;
  /**
   * What the page (client) or the host (server) wants the model to know, as any JSON or text; a
   * sender the profile's inputs.context does not list, or a package over its maxChars, is refused.
   *
   * @remarks What the page or the host wants the model to know, by sender; the profile's
   * `inputs.context` allows it.
   */
  context?: TurnContext;
  /**
   * Files sent with the turn, as bytes or as a provider file reference; each must pass the
   * profile's inputs.attachments.
   */
  attachments?: Array<TurnBlob | TurnMediaRef>;
  /** Recorded speech sent with the turn; each must pass the profile's inputs.voice. */
  voice?: TurnBlob[];
  /** The earlier messages of the conversation, when the host keeps them. */
  history?: TurnHistoryMessage[];
  /** A reply your host rejected and why, so that the model writes it again. */
  repair?: TurnRepairRequest;
  /**
   * Your count of the history's tokens, used by compaction that meters history.
   *
   * @remarks Optional host-supplied history token count for `meter: 'history'`. When set, overrides
   * the local history estimate. Not full-prompt API tokens.
   */
  historyTokens?: number;
  /**
   * Your count of the whole prompt's tokens, used by compaction that meters input before the call.
   *
   * @remarks Optional host-supplied full-prompt input token count for `meter: 'input'` with
   * `timing: 'before'` (typically the previous turn's `tokens.input`). Ignored when `meter` is
   * `'history'`.
   */
  inputTokens?: number;
}

/** A turn request whose `input` is always present. */
export type NormalizedTurnRequest = TurnRequest & { input: TurnInput };

/**
 * An earlier trace this one follows from. Recorded as a span link on the
 * root, so a developer can walk a conversation across records.
 */
export interface TurnTraceLink {
  /** The earlier root's `traceparent` (its terminal `done.traceparent`). */
  traceparent: string;
  /** `resume` after a pause, `continue` after a resumeable stop, `retry` of a failed turn. */
  kind: 'resume' | 'continue' | 'retry';
  /** How the earlier turn stopped, when the host knows. */
  stop?: TurnStopKind;
}

/** What `runTurn` and `runSession` both take: an agent's profile, its model, and the host's hooks and keys. */
export interface AgentRunRequest extends RunControls, ModelChoice {
  /**
   * Host-owned atomic tool claims and outcomes. Never sent to providers. A throw before the call
   * runs fails the call. A throw after it ran keeps the result, marks the call uncertain and is
   * reported as hook_failed. A TheoremError is its answer and ends the turn.
   */
  execution?: ToolExecutionCoordinator;
  /**
   * Host-issued service for tool calls that go on after their reply. It needs a coordinator with
   * detach. Without it every tool runs inline. A throw from its event goes on the call's own trace.
   */
  background?: ToolBackgroundService;
  /** Host-issued browser dispatch with a claimed operation and correlated result. */
  pageExecution?: PageToolExecution;
  /** Native provider state saved alongside portable history. */
  providerState?: ProviderCheckpoint;
  /** The id of the registered profile the turn or session runs. */
  profile: ProfileId;
  /**
   * Args for the provider's own tools on the chosen model's builtInTools, by tool id; each is
   * checked by the schema the provider declares for that tool.
   *
   * @remarks Args for built-in tools on the chosen model's `builtInTools`, by tool id. Each is
   * parsed by the schema the provider's adapter declares for that tool.
   */
  builtInArgs?: BuiltInArgs;
  /**
   * An instruction for this request only, added to the profile's own.
   *
   * @remarks Host-provided dynamic system prompt combined with profile persona
   */
  system?: SystemPrompt;
  /** The tools the user has already approved for this session. */
  sessionPermissions?: string[];
  /**
   * The channel the turn or session comes from; only tools whose paths name it, or *, are offered.
   *
   * @remarks Host channel/path for catalog `paths` filtering.
   */
  path?: string;
  /**
   * The value the host's code sets for each option in the profile's identity.options but path; an
   * option or a value the profile does not declare is refused.
   *
   * @remarks This run's value for each of `profile.identity.options` it sets; `path` is the run's
   * own.
   */
  options?: Readonly<Record<string, string>>;
  /**
   * Your own context, handed to tool handlers as ctx.host; Theorem never reads or records it.
   *
   * @remarks Opaque application context handed to tool `handler` / `preTool` and `tools.t1Policy`
   * as `ctx.host`. The kernel never reads, logs, traces, or serializes it.
   */
  host?: unknown;
  /**
   * Where an HTTP or MCP tool gets the credential for its auth slot.
   *
   * @remarks Credentials for authenticated HTTP / MCP tools, read by auth slot when a tool needs
   * one.
   */
  credentials?: CredentialSource;
  /**
   * Resolves the host name of a remote tool before each request; a name that resolves to a private
   * address is refused.
   *
   * @remarks Resolves remote tool and OAuth host names before each request; a name that resolves to
   * a private address is refused (see `fetchGuarded`).
   */
  resolveHost?: ResolveHost;
  /**
   * Gives your name for a text value a tool label shows, such as a record's name for its id;
   * `undefined` shows the value as the model sent it.
   *
   * @remarks Called with each text value a placeholder of a tool's labels fills with, in every
   * label: running, done, failed and request. A `when` still compares the value as sent. Called
   * when each label is filled, so a name the host learns during the turn shows from then on. A
   * throw shows the value as sent.
   */
  labelName?: LabelName;
  /**
   * Sends each request a remote tool makes, once that request's network checks pass. A page whose
   * tools cannot reach a host directly sends them through its own server here.
   *
   * @remarks Sends each request a remote tool makes (HTTP, MCP, a signed-in fetch, an image read),
   * once that request's network checks pass. A page whose tools cannot reach a host directly sends
   * them through its own server here. Default: the global `fetch`.
   */
  fetch?: typeof fetch;
  /**
   * The clock an HTTP tool's `timeoutMs` is read on, in milliseconds. A host that replays recorded
   * answers gives each answer the time it took.
   *
   * @remarks Must never go backwards, and must run through the retry waits, which are real timers.
   * Only differences are read. It never stops a request: the abort timer stays real. It decides
   * whether a retry fits, and whether a request that failed ran out of time. Default:
   * `performance.now`.
   */
  now?: () => number;
  /**
   * Your function that sees each stage of a text turn or a live session, and can answer with what
   * the stage allows. A throw at pre_tool fails that call. A throw at any other stage is reported as
   * hook_failed, and the turn goes on without its answer.
   *
   * @remarks Text `runTurn` and `runSession` emit stages and apply the returned affordances. A
   * session's is set once. A live session runs it beside the person's input and never waits on it:
   * an answer lands when it settles, at the next moment the call allows, and its `injected` names
   * the stage where it landed. A `pre_turn` abort can come while the model speaks: it ends the turn
   * and cuts the reply off. An abort that comes after its turn ended is reported as
   * `abort_too_late`, and the call goes on.
   */
  onStage?: StageHandler;
  /**
   * Runs before each agent tool call, to shape the request to the called agent or to refuse the
   * call.
   *
   * @remarks Runs before each agent tool call in this run, and in the turns those calls run. Shape
   * the called agent's request (history, model, provider) or refuse the call. Omit it: the agent
   * runs on what the model sent.
   */
  onAgentCall?: AgentCallHook;
}

/** A request to `runTurn`: the shared controls and the turn's input. */
export interface TurnRequest extends AgentRunRequest {
  /**
   * Your function that gives the background tool calls that settled after their turn, as you
   * stored them. A text turn asks it when it opens, after each step whose calls settled, and once
   * the model has answered. The model reads each result as a tool result, and the turn counts it
   * as a remote read when the call was remote. A result lands once: one the conversation already
   * holds is not read again. Each landing is a late_results event, so a history built from events
   * holds it, and the event names the moment it landed. Once the model has answered, a landing
   * runs another step, so the model answers what it read.
   *
   * @remarks Asked only where the model reads what it gives: not mid-turn when the profile's
   * `turnBehaviour.allowSteering` is false, and not when another step would pass `maxSteps`. What
   * it gives at a moment it is not asked waits for a later turn. A throw is reported as
   * hook_failed, and the turn goes on without results.
   */
  lateResults?: LateResultsSource;
  /**
   * What a call does when it needs a sign-in the person has not given: 'hold' stops the turn on
   * the sign-in gate, 'fail' fails the call and lets the turn go on.
   *
   * @remarks For a turn no person waits on, such as a scheduled one. Under 'fail' the call fails
   * `not_authorized`, as a tool with `auth.onUnauthenticated: 'fail'` does. It changes only a tool
   * that would stop the turn: one that reports to the model still does.
   */
  signInGate?: 'hold' | 'fail';
  /**
   * A session key a provider may use to route and cache this session's calls together.
   *
   * @remarks Not the same as `projectId`.
   */
  sessionId?: string;
  /**
   * This turn's voice, style, and speed; each one given replaces the profile's speech field of that
   * name. Refused on a profile that is not speech.
   *
   * @remarks This turn's voice, style, and speed, over `profile.speech`. Speech profiles only.
   */
  speech?: TurnSpeech;
  /**
   * Continues a turn that stopped in a way the profile lets a turn continue.
   *
   * @remarks Continue a prior resumeable stop. On text profiles the turn's user message is the
   * continue instruction (no `input.text`); the host passes the partial reply as the last assistant
   * message in `input.history`. Image and speech re-send the original request unchanged.
   */
  continueFrom?: TurnContinueFrom;
  /**
   * Which continue attempt this is, from 1; checked against the maxContinues of the profile.
   *
   * @remarks 1-based continue attempt when `continueFrom` is set. Compared to
   * `profile.turnBehaviour.resumption.maxContinues` when that cap is set.
   */
  continuation?: number;
  /**
   * Tools this reply already had when an earlier run of it paused; the turn opens with them on its
   * list.
   *
   * @remarks Tools this reply already had when an earlier run of it paused. The turn opens with
   * them on its list, so an answered call does not take back what the model loaded. An id
   * `tools.allow` or the path does not grant is left out, as for `tools.t1Policy`.
   */
  promoted?: ToolId[];
  /**
   * Steps this reply already took when an earlier run of it paused; they count against maxSteps.
   *
   * @remarks Steps this reply already took when an earlier run of it paused. They count against
   * `maxSteps`, so an answered call does not give the reply its steps back. Read `done.steps`.
   */
  stepsTaken?: number;
  /**
   * Reads each of the turn's events as it leaves runTurn, before the caller gets it. A throw goes
   * to the caller as hook_failed, which this function does not read, and the turn goes on.
   *
   * @remarks Reads each of this turn's events as it leaves `runTurn`, before the caller gets it.
   * The app sets it in `TurnWiring.prepare` to act on a turn someone else runs, such as saving the
   * reply when `done` arrives. A throw is reported to the caller as `hook_failed`, and the turn
   * goes on. `invokeTool` does not call it.
   */
  onEvent?: (event: TurnEvent) => void | Promise<void>;
  /**
   * Set on the turn TurnWiring.prepare is given for a held call that goes on once answered: no
   * model runs, and input is the paused turn's.
   *
   * @remarks Set on the turn `TurnWiring.prepare` is given for a held call that goes on once
   * answered. No model runs and `input` is the paused turn's, so it is not a new message.
   */
  answersHeldCall?: true;
  /** What the user sent for the turn. */
  input?: TurnInput;
}

/** Where a text turn asks for late results. */
export interface LateResultsMoment {
  /**
   * `pre_turn` as the turn opens, `post_tool` after a step whose calls settled, `before_end` once
   * the model has answered.
   */
  stage: TurnInjectStage;
  /** The model steps the turn has taken; 0 as it opens. */
  step: number;
  /** The turn's `host`: what the app makes of the request. */
  host: unknown;
  signal?: AbortSignal;
}

/** Gives the late results a turn reads at a moment; see {@linkcode TurnRequest.lateResults}. */
export type LateResultsSource = (
  moment: LateResultsMoment,
) => readonly ToolOperationOutcome[] | Promise<readonly ToolOperationOutcome[]>;

/** A background call's end that the model has not read. */
export interface LateResult {
  /** The id the session keeps the call under. */
  operationId: string;
  outcome: ToolOperationOutcome;
}

/**
 * A background call's end in a chat's inbox: the item a {@linkcode LateResultsDecider}'s policy
 * reads. Its `id` is the call's `operationId`.
 */
export interface LateResultItem extends InboxItem<'late_result'> {
  outcome: ToolOperationOutcome;
}

/** A moment the decider's policy is asked at, and whose chat it is. */
export interface LateResultsPolicyMoment extends PolicyMoment {
  /** The `host` of the request the reply runs for, as `ended` gets it: whose chat it is. */
  host: unknown;
}

/** A background call ended, and what Theorem lets the decider do about it. */
export interface LateResultEnded {
  /** The `host` of the request that started the call. */
  host: unknown;
  result: LateResult;
  /**
   * Runs a reply to no message in `conversation`, as a page's wake does, for what the policy tells
   * at `opening: 'wake'`. While another reply holds the chat, that reply's hold tells what waits
   * as it ends, and this wake tries once more when the hold's lease runs out. The reference must
   * stay the same across writes, so a store whose reference changes with each write cannot wake
   * from the server.
   */
  wake(conversation: string): Promise<void>;
  /** Tells the pages open on the session to read the chat again. */
  notify(): Promise<void>;
}

/**
 * Who tells the model that a background call ended. Theorem runs the replies under a hold of the
 * chat; the decider's policy chooses what each reply reads, and it keeps its own count of what it
 * told, such as a cap or quiet hours.
 */
export interface LateResultsDecider {
  /**
   * What a reply reads now, and what no reply reads again. Asked as a reply opens, at its later
   * moments, as its hold ends (`opening: 'follow_up'`), and each time a page reads the chat
   * (`opening: 'wake'`, to say whether the page wakes it). It must change nothing. A result it
   * leaves waits for a later reply; one it gives up is reported once to `onError`.
   */
  policy(
    items: readonly LateResultItem[],
    moment: LateResultsPolicyMoment,
  ): PolicyChoice | Promise<PolicyChoice>;
  /** A background call ended. Use `wake` to reply from the server, with no page open. */
  ended?(ended: LateResultEnded): void | Promise<void>;
}

/**
 * An app's refusal of a reply, in place of a turn: its own line is the reply, and no model runs.
 * `host` is the app's own values for the line's block.
 */
export type ReplyRefusal = { refuse: { text: string; host?: JsonObject } };

/**
 * How an application runs its turns: the one value its own call sites, its web handler and the
 * studio all use, so they cannot run a turn differently. An app that calls `runTurn` itself
 * writes `runTurn(await wiring.prepare(turn), wiring.provider)` once it has checked for a `ReplyRefusal`.
 */
export interface TurnWiring {
  /** Registers the application's profiles and tools. Called once, before the first turn. */
  register?: () => void | Promise<void>;
  /** The keys, network and limits each model call runs on. */
  provider?: ProviderHostOptions;
  /**
   * The turn the application runs, from the one it is given: the profile, the input with the
   * conversation's history, and the application's context as `host`. Set what the application
   * sets per turn, such as `system`, `credentials`, `onStage`, `onEvent`, `onAgentCall`, `path`
   * and `metadata`, and the `execution` and `background` that keep its late tool calls. Text,
   * image and speech turns run through it. It may return a {@linkcode ReplyRefusal} in place of
   * the turn, which a chat server answers with the app's line and runs no model for. A caller
   * that runs the turn itself, such as the CLI, checks for one first.
   */
  prepare?: (
    turn: NormalizedTurnRequest,
  ) => TurnRequest | ReplyRefusal | Promise<TurnRequest | ReplyRefusal>;
  /**
   * Who tells the model that a background call ended, and when. Theorem runs the replies; this
   * decides. Unset, the model is never told: no page wakes the chat, and no reply reads a late
   * result. `tellEveryResult` from `@theoremjs/web/server` tells each result to the first reply
   * that runs, and lets the open page wake the chat, for an app with no server of its own.
   */
  lateResultsDecider?: LateResultsDecider;
}

/** A profile projected for a client, with its secrets and server-only fields removed. */
export interface ProjectedProfile extends ProfileModelFields {
  id: string;
  type: ModelProfile['type'];
  handle: string;
  tools: Array<RegisteredTool | { name: ToolId; missing: true }>;
  inputs: ProfileInputsSpec | null;
  outputs: ProfileOutputsSpec | null;
  image?: ProfileImageSpec | null;
  speech?: ProfileSpeechSpec | null;
  live?: ProfileLiveSpec | null;
}

/** The generation settings a provider call is made with. */
export interface ProviderGenerationConfig {
  model: ModelId;
  apiId: string;
  /**
   * Upstream stream vs batch, derived from `outputs.streaming.mode`.
   * `true` = SSE (THEOREM default when mode is omitted); `false` = buffered.
   */
  stream?: boolean;
  thinking?: ThinkingLevel;
  summaries?: SummaryMode;
  maxOutputTokens?: number;
  temperature?: number;
  builtins: BuiltinToolId[];
  /** The turn's `sessionId`, for a provider that routes or caches by it. */
  sessionId?: string;
}

/** The transport a provider adapter speaks. */
export type ProviderTransport = 'turn' | 'live';

/** A generation config after the profile and request are resolved, with its transport. */
export interface ResolvedGeneration extends ProviderGenerationConfig {
  /** The request's `builtInArgs`, parsed. */
  builtInArgs?: BuiltInArgs;
  execution?: ToolExecutionCoordinator;
  pageExecution?: PageToolExecution;
  transport: ProviderTransport;
  /** The protocol's `gen_ai.operation.name` for this profile type; absent when no provider is registered for the binding. */
  operationName?: string;
  tools: TurnToolSnapshot;
  sessionPermissions?: string[];
  history?: TurnHistoryMessage[];
  /** Tool-loop ceiling: the profile's `maxSteps`, or `DEFAULT_MAX_STEPS`. */
  maxSteps?: number;
  structured: ResolvedStructured | null;
  image: ImageResponseFormat | null;
  speech?: ProfileSpeechSpec;
  live?: ProfileLiveSpec;
  input: InteractionPart[];
  /**
   * The canary bound into the system prompt; empty with the canary off. A turn
   * binds the profile's (`profileCanary`), the same for the same prompt; a
   * Live session binds this one, minted for it.
   */
  canary: string;
  /** Snapshotted synchronously before any async work; the runner binds the canary on top. */
  resolvedSystem: readonly SystemPiece[];
  /** Which of the profile's prompt lines fit this turn, by number from 1. */
  systemLines: readonly number[];
  /** Set on a compaction's own turn when the provider writes the summary. */
  summarize?: ModelRequest['summarize'];
  /** `TurnRequest.host`, carried to tool contexts only. Never sent to providers or traces. */
  host?: unknown;
}

/** One model call as the engine asks it: the resolved generation, the conversation, and the tools. */
export interface ModelRequest extends Omit<ProviderGenerationConfig, 'summaries' | 'builtins'> {
  /** The turn's builtins with the args addressed to each. */
  builtins: ProviderBuiltin[];
  summaries?: SummaryMode;
  providerState?: ProviderCheckpoint;
  system: string;
  input: InteractionPart[];
  history?: TurnHistoryMessage[];
  wireTools?: WireFunctionTool[];
  /**
   * On a step that withdraws tools (it must answer, or the loop guard has closed some), the turn's
   * whole list in its order; `wireTools` holds only what the model may call. For a protocol whose
   * saved reasoning is bound to the tool list: it declares this list again, and the kernel refuses
   * a call to a withdrawn tool. Any other protocol ignores it.
   */
  declaredTools?: WireFunctionTool[];
  /**
   * On a step that must answer, the words that tell the model so (the label `turn.last_step`). The
   * kernel sends them as the last text part of a protocol's `input`, on this call alone: no history
   * holds them. A protocol whose saved reasoning is bound to what it read keeps them in its state.
   */
  lastStepNote?: string;
  /**
   * Asks for the provider's own summary of the first `messages` messages of `history`, in place of a
   * reply. Sent only to a model whose `TurnModel.summarizes` is true.
   */
  summarize?: { messages: number; instructions: string };
  structured: ResolvedStructured | null;
  image: ImageResponseFormat | null;
  speech?: ProfileSpeechSpec;
  live?: ProfileLiveSpec;
  /** Live: the fenced context the session opens with, seeded after `history` so it lands before any input. */
  context?: string[];
  /** Scrubbed SSE / HTTP rows for traces. */
  tapUpstream?: (row: Record<string, unknown>) => void;
  /** Host abort signal. */
  signal?: AbortSignal;
}

/** One model call, streamed as the model's events. */
export interface TurnModel {
  /**
   * The model can write a summary that the state it was given goes on behind, so the messages after
   * the summary keep their thinking.
   */
  summarizes?: boolean;
  complete: (req: ModelRequest) => AsyncIterable<ModelEvent>;
}

/**
 * How a live session opens, as the host knows it: `new` starts a call, `continuing` takes one up
 * again (a reconnect, or a switch in the middle of a conversation).
 */
export type SessionOpens = 'new' | 'continuing';

/**
 * Host request to open a long-lived live session (`runSession`).
 * Profile must be `type: 'live'`.
 */
export interface SessionRequest extends AgentRunRequest {
  /** Override `profile.live.voice` for this session. */
  voice?: string;
  history?: TurnHistoryMessage[];
  /** The value picked for each of the profile's `inputs.options`. */
  inputOptions?: Record<string, string>;
  /** What the page and the host tell the agent as the call opens; `sendContext` replaces it later. */
  context?: TurnContext;
  /** How long the caller was away before this resume, in milliseconds. The session keeps no clock across calls. */
  awayMs?: number;
  /**
   * Whether this session starts a new call or takes one up again. `new` speaks `live.greeting`,
   * with or without `history` or `providerState`. `continuing` speaks `live.resumed.prompt` once
   * `awayMs` reaches its `afterMs`, as a resume does. Unset, the session infers it: no `history`
   * and no `providerState` is a new call. Any other value is refused.
   */
  opens?: SessionOpens;
  /** Optional realtime parts sent immediately after setup. A call that sends them gets no `live.greeting`. */
  input?: InteractionPart[];
  /**
   * Your function that gives the background tool calls that settled after their turn, as for a
   * text turn's {@linkcode TurnRequest.lateResults}. The call asks it as each turn opens
   * (`pre_turn`), after each of the model's calls settles (`post_tool`), and once the model has
   * answered (`before_end`). The model reads each result as a tool result, once, and each landing
   * is a late_results event. What `before_end` gives opens the next turn, so the model answers
   * what it read.
   *
   * @remarks `step` is the call's turn count, the step its stages get. Asked at `post_tool` and
   * `before_end` only when the profile's `turnBehaviour.allowSteering` is not false. A throw is
   * reported as hook_failed, and the call goes on without results. The person's input never waits
   * on it: it is read beside that input, with no time limit, and what it gives lands when it
   * settles, at the next moment the call allows.
   */
  lateResults?: LateResultsSource;
  /**
   * Tools an earlier session of this call loaded; the call opens with them declared, as a turn
   * does with {@linkcode TurnRequest.promoted}.
   *
   * @remarks Read when the profile sets `tools.t2Loader` or `tools.t1Policy`. An id `tools.allow`
   * or the path does not grant is left out. Refused with a non-empty list and `snapshot`: pass it
   * to `prepareTurnToolSnapshot`, which resolves the snapshot.
   */
  promoted?: ToolId[];
  /**
   * Registry-resolved tool snapshot from the process that owns the tool registry
   * (`prepareTurnToolSnapshot`). When set, session setup declares `snapshot.wire`
   * instead of resolving tools locally, so a relay process without the registry
   * can open the session. Every custom id must be within the profile's
   * `tools.allow`; ids outside it are refused.
   */
  snapshot?: TurnToolSnapshot;
}

/**
 * Run a call the model made in this session, by its id: once, with the
 * model's input. `decision` answers a call waiting on a gate, and only such a
 * call; `input` is the user's edit, and only with `approve` on a gated call.
 */
export type LiveExecuteToolArgs = {
  callId: string;
  operationId?: string;
  decision?: GateDecision;
  input?: unknown;
  /**
   * The key the user typed at a sign-in gate, only with `approve` on that
   * gate: the session sets it as the credential for the gate's slot
   * (`credentialFromTypedSecret`) in the source the call runs with.
   */
  secret?: string;
  credentials?: CredentialSource;
  host?: unknown;
  /** The page's answer, for a call to a tool with `answeredBy: 'page'`. */
  page?: PageAnswer;
};

/**
 * Settle a call the model made in this session whose body ran in the process
 * that owns the tool registry: `events` are that process's `invokeTool`
 * events for `callId`, which ran with the model's input.
 */
export type LiveAnswerToolCallArgs = {
  callId: string;
  events: readonly TurnEvent[];
};

/** What running a tool call during a live session returns. */
export type LiveExecuteToolResult = {
  outputRaw?: unknown;
  outputModel?: ModelToolResult;
  failure?: ToolFailure;
  awaiting?: boolean;
  gated?: ToolGate;
};

/**
 * What `answerToolCall` returns: the run's result, and `amended`, the write of the kept line that
 * holds the call (`LiveLines.amend`) with the run's phases. It resolves at once when no kept line
 * holds the call yet: the phases go with that line's `keep`. It rejects when the write fails.
 */
export type LiveAnswerToolCallResult = LiveExecuteToolResult & { amended: Promise<void> };

/**
 * Open live session returned by `runSession`. It streams events until
 * `close()` and exposes realtime media ingress and staged tool execution.
 */
/**
 * What {@linkcode LiveSession.wake} did. `started`: a turn opened, and what landed at its
 * `pre_turn` is what the model answers. `nothing_landed`: the turn's opening gave the model
 * nothing to read, so it says nothing. `folded`: a turn was running, and what waits lands at its
 * next `stage`: `post_tool` while one of the model's calls is open, `before_end` while it answers.
 */
export type LiveWakeOutcome =
  | { outcome: 'started'; wake: string }
  | { outcome: 'nothing_landed'; wake: string }
  | { outcome: 'folded'; stage: 'post_tool' | 'before_end' };

export interface LiveSession {
  readonly profileId: ProfileId;
  readonly canary: string;
  events(): AsyncGenerator<TurnEvent, void, undefined>;
  /** `mimeType` states the audio as sent (`audio/pcm;rate=16000`); the API rejects what it cannot take. */
  sendAudio(args: { data: string; mimeType: string }): Promise<void>;
  /** `mimeType` states the frame as sent (`image/jpeg`). */
  sendVideo(args: { data: string; mimeType: string }): Promise<void>;
  sendText(text: string): Promise<void>;
  /**
   * What the page or the host tells the model to know, by sender: it opens no turn and
   * draws no reply. Checked against `inputs.context` and read at the `context` boundary;
   * the model sees it from its next turn on.
   */
  sendContext(context: TurnContext): Promise<void>;
  /**
   * Makes the model read what waits for it and answer, with no one speaking. While the model is
   * answering or one of its calls is open, nothing new starts: what waits lands at that turn's next
   * moment (`folded`). Otherwise a turn starts now: its `pre_turn` stage and `lateResults` run, and
   * what lands there is what the model answers (`started`). When nothing lands, the model has
   * nothing to answer and says nothing (`nothing_landed`).
   *
   * @remarks Gives the model no words of its own: what it reads comes from your `onStage` inject
   * and `lateResults`. Each stage event of a turn a wake started carries the wake's id, so the
   * host can tell which `injected` and which `post_turn` are that turn's.
   */
  wake(): Promise<LiveWakeOutcome>;
  /**
   * Run a call the model made through the registry, with stages; its events
   * join `events()`. A gate returns `gated` and answers the model nothing yet;
   * the call waits `gateTtlMs` for its `decision`. An unknown, settled,
   * running or expired call is a `request` error and runs nothing.
   */
  executeTool(args: LiveExecuteToolArgs): Promise<LiveExecuteToolResult>;
  /**
   * Settle a call whose body ran in the registry-owning process: its events
   * join `events()` and the model reads its `readBack`. A run that ends on a
   * gate leaves the call open; a released sign-in (`signInGate: 'answer'`)
   * takes its outcome until `gateTtlMs`. An unknown, settled, running or
   * expired call, or events that settle nothing for it, is a `request` error.
   *
   * A closed session with `lines` still takes the answer: its phases join the
   * kept line that holds the call, through `amended`, and the model reads
   * nothing. A gate leaves the call open for the run that answers it, with no
   * `gateTtlMs`. A closed session without `lines` is a `request` error.
   *
   * With `lines`, a call the provider cancelled is answered the same way:
   * its phases join its line and the model reads nothing.
   */
  answerToolCall(args: LiveAnswerToolCallArgs): LiveAnswerToolCallResult;
  close(reason?: string): Promise<void>;
}
