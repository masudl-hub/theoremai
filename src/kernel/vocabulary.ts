/**
 * Closed unions: the kinds, modes and limits a profile, a turn and a tool take. No docs catalog and
 * no guardrail patterns, so a page can import it without the field catalog (`schema.ts`).
 *
 * @module
 */
/** The kinds of profile: each fixes which fields and models a profile may use. */
export const PROFILE_TYPES = [
  /** A chat or task agent. Each turn the model answers in text, or in JSON when outputs ask for a structured reply, and can call tools on the way. */
  'text',
  /** Makes pictures from a prompt, in the shape, size, and format the image block sets. */
  'image',
  /** Gives your app a voice. Each turn reads text aloud in the voice the speech block names. */
  'speech',
  /** Turns a voice clip into text. Each turn takes one clip and gives back what was said. */
  'transcription',
  /** For talking in real time. One continuous voice and video session, rather than separate turns. */
  'live',
  /** For when your app needs a judgement, not a reply. It answers questions about a JSON state, each with a choice, a score, or a number. */
  'decision',
  /** For when your app needs vectors from text or provider-supported media. */
  'embedding',
  /** A governed passthrough to your tool registry, with no model. It calls MCP, HTTP, and in-app function tools under the same permissions and traces as any agent, guarded by detect and network. */
  'host',
] as const;
/** One of {@linkcode PROFILE_TYPES}. */
export type ProfileType = (typeof PROFILE_TYPES)[number];
/** Reasoning effort levels, lowest to highest; a model accepts only the levels its catalog row lists. */
export const THINKING_LEVELS = [
  /** No thinking, where the provider has that level. */
  'none',
  /** The least thinking. */
  'minimal',
  /** Light thinking. */
  'low',
  /** Moderate thinking. */
  'medium',
  /** Heavy thinking. */
  'high',
  /** Heavier thinking, where the provider has that level. */
  'xhigh',
  /** The most thinking the model supports, where the provider has that level. */
  'max',
] as const;
/** One of {@linkcode THINKING_LEVELS}. */
export type ThinkingLevel = (typeof THINKING_LEVELS)[number];
/** The longest a profile's `id` may be, in characters: room for a dotted or generated one. */
export const PROFILE_ID_MAX_CHARS = 64;
/** The longest a profile's `identity.handle` may be, in characters: it is a name people read. */
export const PROFILE_HANDLE_MAX_CHARS = 32;
/** A vault slot's name, chosen by the host. The profile names slots; the host fills them with keys. */
export type KeySlot = string;
/** Letters, digits, `-`, and `_`, up to 32 characters, starting with a letter or digit. */
export const KEY_SLOT_NAME = /^[A-Za-z0-9][A-Za-z0-9_-]{0,31}$/;
/** True when the value is a legal key slot name. */
export function isKeySlotName(value: unknown): value is KeySlot {
  return typeof value === 'string' && KEY_SLOT_NAME.test(value);
}
/** The kinds of media a model can take as input. */
export const MEDIA_INPUT_KIND_VALUES = ['image', 'audio', 'video', 'document'] as const;
/** One of {@linkcode MEDIA_INPUT_KIND_VALUES}. */
export type MediaInputKind = (typeof MEDIA_INPUT_KIND_VALUES)[number];
/** Whether thought summaries are asked for (`auto`) or not (`none`). */
export const SUMMARY_MODES = ['auto', 'none'] as const;
/** One of {@linkcode SUMMARY_MODES}. */
export type SummaryMode = (typeof SUMMARY_MODES)[number];
/** Whether the provider call streams (`sse`) or is one buffered call. */
export const STREAM_MODES = [
  /** Events arrive as the model writes, so a reply that fails outputs.validation has already streamed when it is rewritten; some providers always answer image and speech in one piece. */
  'sse',
  /** One non-streaming call, whose events arrive together; under outputs.validation, only once the reply passes or retries run out. Thinking still streams. */
  'buffered',
] as const;
/** One of {@linkcode STREAM_MODES}. */
export type StreamMode = (typeof STREAM_MODES)[number];
/** Audio encodings a speech profile can return. */
export const SPEECH_AUDIO_FORMATS = [
  /** Uncompressed audio, delivered as WAV. */
  'pcm',
  /** Compressed audio; a provider that cannot make it refuses the turn. */
  'mp3',
] as const;
/** One of {@linkcode SPEECH_AUDIO_FORMATS}. */
export type SpeechAudioFormat = (typeof SPEECH_AUDIO_FORMATS)[number];
/** Who can send a turn its context: the browser, or the host's own code. */
/** How long a caller is away, in milliseconds, before `live.resumed.prompt` is sent, when the profile sets no `afterMs`. */
export const DEFAULT_RESUMED_AFTER_MS = 3000;
export const CONTEXT_SENDERS = [
  /** The browser. A visitor can change it, so it is untrusted. */
  'client',
  /** The host's own code. It is assembled, like turn system text. */
  'server',
] as const;
/** One of {@linkcode CONTEXT_SENDERS}. */
export type ContextSender = (typeof CONTEXT_SENDERS)[number];
/** What the user starting to speak does to a live model that is mid-reply. */
export const LIVE_ACTIVITY_HANDLINGS = [
  /** The user speaking cuts the reply off. */
  'START_OF_ACTIVITY_INTERRUPTS',
  /** The model finishes its reply. */
  'NO_INTERRUPTION',
] as const;
/** One of {@linkcode LIVE_ACTIVITY_HANDLINGS}. */
export type LiveActivityHandling = (typeof LIVE_ACTIVITY_HANDLINGS)[number];
/** How readily live voice detection decides the user has started speaking. */
export const LIVE_START_SENSITIVITIES = [
  /** Detects the start of speech less often. */
  'START_SENSITIVITY_LOW',
  /** Detects the start of speech more often. */
  'START_SENSITIVITY_HIGH',
] as const;
/** One of {@linkcode LIVE_START_SENSITIVITIES}. */
export type LiveStartSensitivity = (typeof LIVE_START_SENSITIVITIES)[number];
/** How readily live voice detection decides the user has stopped speaking. */
export const LIVE_END_SENSITIVITIES = [
  /** Ends speech less often, waiting through pauses. */
  'END_SENSITIVITY_LOW',
  /** Ends speech more often, at shorter pauses. */
  'END_SENSITIVITY_HIGH',
] as const;
/** One of {@linkcode LIVE_END_SENSITIVITIES}. */
export type LiveEndSensitivity = (typeof LIVE_END_SENSITIVITIES)[number];
/** What compaction counts against its token limit: the stored history or the next request's input. */
export const COMPACTION_METERS = [
  /** Tokens in the earlier conversation. */
  'history',
  /** The prompt tokens the provider reported for the last call, or the count the host passes in. */
  'input',
] as const;
/** One of {@linkcode COMPACTION_METERS}. */
export type CompactionMeter = (typeof COMPACTION_METERS)[number];
/** Who writes the summary a compaction leaves. */
export const COMPACTION_WRITERS = [
  /** A turn of the compaction profile, or of the agent itself with no tools. */
  'compactor',
  /** The model's provider, behind the agent's own instructions and tools, so the kept messages keep the model's thinking. The compactor writes it when the provider gives none. */
  'provider',
] as const;
/** One of {@linkcode COMPACTION_WRITERS}. */
export type CompactionWriter = (typeof COMPACTION_WRITERS)[number];
/** Whether compaction runs before or after a turn. */
export const COMPACTION_TIMINGS = [
  /** The kernel compacts before the turn runs. */
  'before',
  /** The turn's done event says compaction is due, and the host runs it. */
  'after',
] as const;
/** One of {@linkcode COMPACTION_TIMINGS}. */
export type CompactionTiming = (typeof COMPACTION_TIMINGS)[number];
/** What a compaction did. */
export const COMPACTION_OUTCOMES = [
  /** A summary replaced the compacted messages. */
  'compacted',
  /** The compactor failed and the history still fits `maxTokens`, so it is kept whole. */
  'deferred',
  /** The compactor failed over `maxTokens`, so the compacted messages were dropped. */
  'dropped',
] as const;
/** One of {@linkcode COMPACTION_OUTCOMES}. */
export type CompactionOutcome = (typeof COMPACTION_OUTCOMES)[number];
/** Why a turn stopped, as `done.stop.kind` reports it. */
export const TURN_STOP_KINDS = [
  /** The model finished its reply. */
  'completed',
  /** The model reached its token limit. */
  'length',
  /**
   * The model called tools and the turn hands them to the host, in done.tools.
   *
   * @remarks The model called tools and the turn hands them to the host (`done.tools`).
   */
  'tool',
  /**
   * A tool call waits for confirmation, permission, sign-in, or the page that answers it. The host
   * resumes it with invokeTool, not continueFrom.
   *
   * @remarks `pre_tool` blocked the body; the host resumes via invokeTool/executeTool, not continueFrom.
   */
  'gate',
  /** The provider filtered the reply, or the egress guardrail withheld it. */
  'filtered',
  /** The provider failed or reported an error. */
  'provider_error',
  /** The user or host cancelled the turn, or a stage aborted it. */
  'cancelled',
  /** The stream ended without the provider reporting a final status. */
  'stream_incomplete',
  /**
   * The last model call maxSteps allows asked for tools, so the turn ended with no answer.
   *
   * @remarks The turn made its last allowed model call and that call asked for tools: there is no answer.
   */
  'step_limit',
  /** The model finished without calling the answer tool, and no repair was left. */
  'answer_missing',
  /** Live: the user spoke over the reply and cut it off. */
  'interrupted',
  /**
   * Live: the model finished generating audio or text for this utterance. The turn may still be open.
   *
   * @remarks Live: model finished generating audio/text for this utterance; turn may still be open.
   */
  'generation_complete',
] as const;
/** One of {@linkcode TURN_STOP_KINDS}. */
export type TurnStopKind = (typeof TURN_STOP_KINDS)[number];
/** What a text turn's last allowed model call may do, as `turnBehaviour.atStepLimit` sets it. */
export const STEP_LIMIT_MODES = [
  /** It may still call tools; if it does, they run and the turn stops as step_limit with no answer. */
  'stop',
  /** It is sent without tools, so it writes the answer from what the turn has gathered. */
  'answer',
] as const;
/**
 * What a text turn does with the words a failed model call already wrote, when it sends that call
 * again, as `turnBehaviour.resumption.partialReply` sets it.
 */
export const PARTIAL_REPLY_MODES = [
  /**
   * The words leave the reply, with the sources they cited, and the call is sent again as it was:
   * the model writes its reply from the start.
   */
  'retract',
  /**
   * The words stay, with the sources they cite. The model reads them, with a note that its call
   * failed there, and goes on from where they stop. A call that showed anything but words (a
   * structured reply or its draft, a file) is taken back whole: only words can be continued.
   */
  'continue',
] as const;
/** One of {@linkcode PARTIAL_REPLY_MODES}. */
export type PartialReplyMode = (typeof PARTIAL_REPLY_MODES)[number];
/** What happens to a list item its check refuses, as `outputs.validation.items.*.onFail` sets it. */
export const ITEM_FAIL_ACTIONS = ['drop', 'fix'] as const;
/** One of {@linkcode STEP_LIMIT_MODES}. */
export type StepLimitMode = (typeof STEP_LIMIT_MODES)[number];
/** Every other stop resumes by another host path, or not at all. */
export const CONTINUE_STOP_KINDS = [
  /** The reply hit the output token limit. */
  'length',
  /** The connection dropped mid-reply. */
  'stream_incomplete',
  /** The provider returned an error or timed out. */
  'provider_error',
  /** The model finished without calling the answer tool. */
  'answer_missing',
] as const;
/** One of {@linkcode CONTINUE_STOP_KINDS}. */
export type ContinueStopKind = (typeof CONTINUE_STOP_KINDS)[number];
/** The points in a turn where a stage handler runs. */
export const TURN_STAGES = [
  'pre_turn',
  'pre_tool',
  'post_tool',
  'post_step',
  'before_end',
  'post_turn',
] as const;
/** One of {@linkcode TURN_STAGES}. */
export type TurnStage = (typeof TURN_STAGES)[number];
const TURN_STAGE_SET = new Set<string>(TURN_STAGES);
/** True when the value names a turn stage. */
export function isTurnStage(value: unknown): value is TurnStage {
  return typeof value === 'string' && TURN_STAGE_SET.has(value);
}
/** Stages where an inject can land; the inject gate still applies. */
export const TURN_INJECT_STAGES = ['pre_turn', 'post_tool', 'before_end'] as const;
/** One of {@linkcode TURN_INJECT_STAGES}. */
export type TurnInjectStage = (typeof TURN_INJECT_STAGES)[number];
const TURN_INJECT_STAGE_SET = new Set<string>(TURN_INJECT_STAGES);
/** True when the value names a stage an inject can land in. */
export function isTurnInjectStage(value: unknown): value is TurnInjectStage {
  return typeof value === 'string' && TURN_INJECT_STAGE_SET.has(value);
}
/** `pre_tool` gates; not `awaiting_user_input`. `page` holds a call for the page that answers it. */
export const TOOL_GATE_KINDS = ['confirmation', 'permission', 'auth', 'page'] as const;
/** One of {@linkcode TOOL_GATE_KINDS}. */
export type ToolGateKind = (typeof TOOL_GATE_KINDS)[number];
/** Why a refused gate settles: the user said no, walked away, or let it run out. */
export const TOOL_RESUME_CAUSES = ['declined', 'abandoned', 'expired'] as const;
/** One of {@linkcode TOOL_RESUME_CAUSES}. */
export type ToolResumeCause = (typeof TOOL_RESUME_CAUSES)[number];
const TOOL_GATE_KIND_SET = new Set<string>(TOOL_GATE_KINDS);
/** True when the value names a tool gate kind. */
export function isToolGateKind(value: unknown): value is ToolGateKind {
  return typeof value === 'string' && TOOL_GATE_KIND_SET.has(value);
}
/** What a tool can ask the user before the turn goes on: a card of questions (`ask_user_question`). */
export const AWAITING_USER_INPUT_KINDS = ['questions'] as const;
/** One of {@linkcode AWAITING_USER_INPUT_KINDS}. */
export type AwaitingUserInputKind = (typeof AWAITING_USER_INPUT_KINDS)[number];
/** Why a stage handler's result was partly or wholly ignored. */
export const STAGE_APPLY_WARNING_CODES = [
  'affordance_not_allowed',
  'inject_not_allowed',
  'inject_rejected_max_steps',
  'inject_invalid_messages',
  'inject_id_invalid',
  'inject_host_invalid',
  'inject_user_parts_invalid',
  'inject_answers_invalid',
  'inject_released_invalid',
  'tool_list_invalid',
  'tool_list_not_applied',
  'deny_invalid',
  'confirm_invalid',
  'mutate_invalid',
  'label_failed_invalid',
  'abort_invalid',
  'abort_too_late',
  'wait_for_invalid',
  'end_not_allowed',
  'end_invalid',
  'context_invalid',
  'context_not_allowed',
  'unknown_field',
  'result_invalid',
] as const;
/** One of {@linkcode STAGE_APPLY_WARNING_CODES}. */
export type StageApplyWarningCode = (typeof STAGE_APPLY_WARNING_CODES)[number];
/** The `status` of a tool output that asks the user a question. */
export const AWAITING_USER_INPUT_STATUS = 'awaiting_user_input' as const;
/** Enforced by the kernel at resolve time. */
export const TOOL_LOAD_TIERS = [
  /** At the start of every turn. */
  'T0',
  /** On demand: when tools.t1Policy picks it at the start of a turn, or when the tools.t2Loader tool loads it mid-turn (custom tools only). */
  'T2',
] as const;
/** One of {@linkcode TOOL_LOAD_TIERS}. */
export type ToolLoadTier = (typeof TOOL_LOAD_TIERS)[number];
/** The HTTP methods an `http` tool may use. */
export const HTTP_METHODS = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;
/** One of {@linkcode HTTP_METHODS}. */
export type HttpMethod = (typeof HTTP_METHODS)[number];
/** When remote tool auth is missing or expired. */
export const AUTH_UNAUTHENTICATED_POLICIES = [
  /** The turn stops and asks the host for a credential. */
  'gate',
  /** The model is told the tool isn't signed in, and the turn goes on. */
  'report_to_model',
  /** The call fails as not signed in, for a key the host holds that no person can sign in to replace. */
  'fail',
] as const;
/** One of {@linkcode AUTH_UNAUTHENTICATED_POLICIES}. */
export type AuthUnauthenticatedPolicy = (typeof AUTH_UNAUTHENTICATED_POLICIES)[number];
/** The kinds of tool a profile can list. */
export const TOOL_TYPES = [
  /** The provider's own tool, such as its web search, run by the provider. */
  'builtin',
  /** Your handler runs it. */
  'function',
  /** The kernel calls your HTTP endpoint. */
  'http',
  /** The kernel calls a tool on a remote MCP server. */
  'mcp',
  /** The kernel runs one turn of another registered agent and returns its reply. */
  'agent',
] as const;
/** How much a tool can change: nothing, data, or irreversibly. */
export const TOOL_ACCESS = [
  /** Only reads. */
  'read-only',
  /** Creates or updates things. */
  'read-write',
  /** Deletes, charges, or does something else hard to undo. */
  'destructive',
] as const;
/** One of {@linkcode TOOL_ACCESS}. */
export type ToolAccess = (typeof TOOL_ACCESS)[number];
/** When the user must approve a tool call: never, once per session, or every call. */
export const TOOL_PERMISSION = [
  /** Runs without asking. */
  'auto',
  /** Asks once; the approval lasts as long as the host keeps passing it back. */
  'session_consent',
  /** Asks every time. */
  'always_confirm',
] as const;
/** One of {@linkcode TOOL_PERMISSION}. */
export type ToolPermission = (typeof TOOL_PERMISSION)[number];
/** The credential shapes a remote tool can authenticate with. */
export const TOOL_AUTH_TYPES = [
  /** A token; a secret typed in at the prompt becomes a bearer token. */
  'bearer',
  /** An API key; a secret typed in at the prompt becomes an API key. */
  'api_key',
  /** An OAuth sign-in; the host supplies the token. */
  'oauth2',
] as const;
/** One of {@linkcode TOOL_AUTH_TYPES}. */
export type ToolAuthType = (typeof TOOL_AUTH_TYPES)[number];
/** Adds UI-only `none`, which omits auth at compile time. */
export const STUDIO_AUTH_TYPES = [
  /** The tool sends no credential. */
  'none',
  ...TOOL_AUTH_TYPES,
] as const;
/** One of {@linkcode STUDIO_AUTH_TYPES}. */
export type StudioAuthType = (typeof STUDIO_AUTH_TYPES)[number];
/** One of {@linkcode TOOL_TYPES}. */
export type ToolType = (typeof TOOL_TYPES)[number];
/** A tool type the host defines, which is every type but `builtin`. */
export type CustomToolType = Exclude<ToolType, 'builtin'>;
/**
 * The MIME types the kernel names: the widest provider's documented lists (verified
 * 2026-09-12) and their alias essences (`image/jpg`, `video/mov`, …). `mediaKindForMime`
 * reads a type's kind here first; a type not here takes its kind from its top-level type.
 * `resolveInputParts` canonicalizes `image/jpg` to `image/jpeg` on the wire.
 */
export const MEDIA_INPUT_KINDS: Record<string, MediaInputKind> = {
  'image/png': 'image',
  'image/jpeg': 'image',
  'image/jpg': 'image',
  'image/webp': 'image',
  'image/heic': 'image',
  'image/heif': 'image',
  'audio/wav': 'audio',
  'audio/x-wav': 'audio',
  'audio/mpeg': 'audio',
  'audio/mp3': 'audio',
  'audio/aiff': 'audio',
  'audio/aac': 'audio',
  'audio/ogg': 'audio',
  'audio/flac': 'audio',
  'audio/webm': 'audio',
  'audio/mp4': 'audio',
  'audio/pcm': 'audio',
  'audio/m4a': 'audio',
  'audio/opus': 'audio',
  'audio/l16': 'audio',
  'audio/alaw': 'audio',
  'audio/mulaw': 'audio',
  'video/mp4': 'video',
  'video/mpeg': 'video',
  'video/quicktime': 'video',
  'video/mov': 'video',
  'video/x-msvideo': 'video',
  'video/avi': 'video',
  'video/x-flv': 'video',
  'video/mpg': 'video',
  'video/webm': 'video',
  'video/wmv': 'video',
  'video/x-ms-wmv': 'video',
  'video/3gpp': 'video',
  'application/pdf': 'document',
  'text/plain': 'document',
  'text/csv': 'document',
  'text/markdown': 'document',
  'text/md': 'document',
  'text/html': 'document',
  'text/css': 'document',
  'text/xml': 'document',
  'text/rtf': 'document',
  'text/javascript': 'document',
  'application/x-javascript': 'document',
  'text/x-python': 'document',
  'application/x-python': 'document',
  'application/json': 'document',
};
/** Type-prefix wildcards accepted by `mimeAllowed`. */
export const MEDIA_WILDCARDS = ['image/*', 'audio/*', 'video/*'] as const;
function mimesOf(kind: MediaInputKind): string[] {
  return Object.keys(MEDIA_INPUT_KINDS).filter((mime) => MEDIA_INPUT_KINDS[mime] === kind);
}
/** The MIME types a text profile's `accept` entries may list. */
export const ATTACHMENT_ACCEPT_MIMES: readonly string[] = [
  'image/*',
  'video/*',
  ...mimesOf('image'),
  ...mimesOf('video'),
  ...mimesOf('document'),
];
/**
 * The attachment `accept` values an image profile may list: images, video and
 * PDF, the inputs image models document reading. Also the allowlist each of its
 * `accept` entries must fall within.
 */
export const IMAGE_ATTACHMENT_ACCEPT_MIMES: readonly string[] = [
  'image/*',
  'video/*',
  ...mimesOf('image'),
  ...mimesOf('video'),
  'application/pdf',
];
/** The MIME types a voice profile's `accept` entries may list. */
export const VOICE_ACCEPT_MIMES: readonly string[] = ['audio/*', ...mimesOf('audio')];
