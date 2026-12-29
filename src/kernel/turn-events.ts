import {
  type ProviderCheckpoint,
  type ProviderWarning,
  providerCheckpointSchema,
  providerWarningSchema,
} from './checkpoint.ts';
// invariant: Each type is paired with a zod schema checked against it (`Equals`), so a field in one and
// not the other fails the build. Schemas are plain `z.object`, never `.strict()`: an unlisted
// field is dropped. An unmapped provider step is `evidence` of kind `provider_step`.

import { z } from 'zod';
import {
  type ErrorCopies,
  errorCopiesSchema,
  errorKindSchema,
  type GuardrailEvent,
  guardrailEventSchema,
} from '../guardrails/event-schemas.ts';
import type { ErrorKind } from '../guardrails/theorem-error.ts';
import { type JsonObject, type JsonValue, jsonObjectSchema, jsonValueSchema } from './json.ts';
import { type AskResponse, askResponseSchema } from './tools/ask/answers.ts';
import {
  type AskAllows,
  type AskCard,
  askAllowsSchema,
  askCardSchema,
} from './tools/ask/questions.ts';
import { LIVE_TOOL_BEHAVIORS, LIVE_TOOL_SCHEDULINGS, type ToolLive } from './tools/live.ts';
import { type UserPart, userPartSchema } from './user-parts.ts';
import type { Equals } from './util/exact-type.ts';
import {
  AWAITING_USER_INPUT_STATUS,
  COMPACTION_METERS,
  COMPACTION_OUTCOMES,
  type CompactionMeter,
  type CompactionOutcome,
  MEDIA_INPUT_KIND_VALUES,
  type MediaInputKind,
  STAGE_APPLY_WARNING_CODES,
  type StageApplyWarningCode,
  TOOL_ACCESS,
  TOOL_AUTH_TYPES,
  TOOL_PERMISSION,
  type ToolAccess,
  type ToolAuthType,
  type ToolPermission,
  TURN_INJECT_STAGES,
  TURN_STAGES,
  TURN_STOP_KINDS,
  type TurnInjectStage,
  type TurnStage,
  type TurnStopKind,
} from './vocabulary.ts';

export type { ErrorCopies, ErrorKind, GuardrailEvent };

const jsonObject = z.record(z.string(), z.unknown());

const nonEmptyText = z.string().trim().min(1);

/** A text part of a history message. */
export interface InteractionTextPart {
  type: 'text';
  text: string;
  /** This text names the file in the next part, and goes wherever that file is sent. */
  caption?: true;
}
const interactionTextPart = z.object({
  type: z.literal('text'),
  text: z.string(),
  caption: z.literal(true).optional(),
});
true satisfies Equals<z.infer<typeof interactionTextPart>, InteractionTextPart>;

/** A media part of a history message, carried inline as base64. */
export interface InteractionMediaPart {
  type: MediaInputKind;
  mimeType: string;
  data: string;
}
const interactionMediaPart = z.object({
  type: z.enum(MEDIA_INPUT_KIND_VALUES),
  mimeType: z.string(),
  data: z.string(),
});
true satisfies Equals<z.infer<typeof interactionMediaPart>, InteractionMediaPart>;

/** The host owns the upload and cleanup; THEOREM only carries the reference. */
export interface InteractionMediaRefPart {
  type: MediaInputKind;
  mimeType: string;
  uri: string;
}
const interactionMediaRefPart = z.object({
  type: z.enum(MEDIA_INPUT_KIND_VALUES),
  mimeType: z.string(),
  uri: z.string(),
});
true satisfies Equals<z.infer<typeof interactionMediaRefPart>, InteractionMediaRefPart>;

/** A part of a history message: text or media. */
export type InteractionPart = InteractionTextPart | InteractionMediaPart | InteractionMediaRefPart;
const interactionPart = z.union([
  interactionTextPart,
  interactionMediaPart,
  interactionMediaRefPart,
]);
true satisfies Equals<z.infer<typeof interactionPart>, InteractionPart>;
export const interactionPartSchema: z.ZodType<InteractionPart> = interactionPart;

/** Media bytes a tool returned: the model reads them, and `sent` also shows them to the person. */
export interface ToolOutputMediaPart extends InteractionMediaPart {
  sent?: true;
  /** Your own values, carried with the file to every view and resolver; Theorem does not read them, and the model never sees them. */
  metadata?: Record<string, unknown>;
}

/** A reference a tool returned: the person is shown it through the app's own resolver, and the model never reads it. */
export interface ToolOutputRefPart extends InteractionMediaRefPart {
  /** What the picture or video shows, in plain text: the name a screen reader gives it. The model never sees it. */
  description?: string;
  /** Your own values, carried with the file to every view and resolver; Theorem does not read them, and the model never sees them. */
  metadata?: Record<string, unknown>;
}

/**
 * A part of what a tool returned. Text and media bytes are what the model reads; `sent` on media
 * also shows it to the person. A reference (`uri`) is shown to the person only, through the app's
 * own resolver: the model never reads it.
 */
export type ToolOutputPart = InteractionTextPart | ToolOutputMediaPart | ToolOutputRefPart;
const toolOutputMediaPart = interactionMediaPart.extend({
  sent: z.literal(true).optional(),
  metadata: jsonObject.optional(),
});
true satisfies Equals<z.infer<typeof toolOutputMediaPart>, ToolOutputMediaPart>;
const toolOutputRefPart = interactionMediaRefPart.extend({
  description: z.string().optional(),
  metadata: jsonObject.optional(),
});
true satisfies Equals<z.infer<typeof toolOutputRefPart>, ToolOutputRefPart>;
const toolOutputPart = z.union([interactionTextPart, toolOutputMediaPart, toolOutputRefPart]);
true satisfies Equals<z.infer<typeof toolOutputPart>, ToolOutputPart>;
/** Reads a tool output part Theorem recorded; a tool's own output is checked by the stricter `toolOutputPartSchema`. */
export const toolOutputPartRecord: z.ZodType<ToolOutputPart> = toolOutputPart;

/** One message of a conversation history the host replays into a turn. */
/** Where a piece of signed reasoning came from. `protocol` decides where it may go back to. */
export interface ReasoningOrigin {
  protocol: string;
  provider?: string;
  apiId?: string;
}
const reasoningOrigin = z.object({
  protocol: z.string().min(1),
  provider: z.string().min(1).optional(),
  apiId: z.string().min(1).optional(),
});
true satisfies Equals<z.infer<typeof reasoningOrigin>, ReasoningOrigin>;

/**
 * Signed reasoning a model wrote, kept word for word. It goes back only to the protocol that wrote it, or one extended from it;
 * `data` is that protocol's own shape, checked against its `reasoning` schema.
 */
export interface ReasoningPart {
  text?: string;
  data: JsonValue;
  origin: ReasoningOrigin;
}
export const reasoningPartSchema: z.ZodObject<{
  text: z.ZodOptional<z.ZodString>;
  data: z.ZodType<JsonValue>;
  origin: z.ZodType<ReasoningOrigin>;
}> = z.object({
  text: z.string().optional(),
  data: jsonValueSchema,
  origin: reasoningOrigin,
});
true satisfies Equals<z.infer<typeof reasoningPartSchema>, ReasoningPart>;

export interface TurnHistoryMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content?: string;
  parts?: InteractionPart[];
  tool_calls?: {
    id: string;
    type: 'function';
    function: { name: string; arguments: string };
  }[];
  /** On an assistant message: the signed reasoning written with it, to go back with it. */
  reasoning?: ReasoningPart[];
  tool_call_id?: string;
  name?: string;
  metadata?: Record<string, unknown>;
  /**
   * On a `system` message: the host's context, not its instructions. The model reads its words in
   * the `<turn_context from="server">` fence, on the user's side of the conversation, as it reads
   * the context a turn opens with; the message keeps its place, and its blocks stay the host's.
   */
  from?: 'server';
}
const turnHistoryMessage = z.object({
  role: z.enum(['system', 'user', 'assistant', 'tool']),
  content: z.string().optional(),
  parts: z.array(interactionPart).optional(),
  tool_calls: z
    .array(
      z.object({
        id: z.string(),
        type: z.literal('function'),
        function: z.object({ name: z.string(), arguments: z.string() }),
      }),
    )
    .optional(),
  reasoning: z.array(reasoningPartSchema).optional(),
  tool_call_id: z.string().optional(),
  name: z.string().optional(),
  metadata: jsonObject.optional(),
  from: z.literal('server').optional(),
});
true satisfies Equals<z.infer<typeof turnHistoryMessage>, TurnHistoryMessage>;
/** The schema a history message parses against. */
export const turnHistoryMessageSchema: z.ZodType<TurnHistoryMessage> = turnHistoryMessage;

/**
 * A named inject as it landed: the host's id for it and the messages it added to the conversation,
 * after the `injected` guardrails, so a steer reads as the model read it.
 */
export interface InjectedMessages {
  id: string;
  messages: TurnHistoryMessage[];
  /** The app's own values for this inject ({@linkcode StageInject.host}); its blocks carry them. */
  host?: JsonObject;
  /** {@linkcode StageInject.userParts}: its `user-text` block keeps them. */
  userParts?: UserPart[];
  /** {@linkcode StageInject.answers}: its `user-text` block keeps them. */
  answers?: AskResponse;
}

/** Why a turn or live utterance ended. */
export interface TurnStop {
  /** Why the turn ended, on the done event: its stop.kind. */
  kind: TurnStopKind;
  native?: string;
}
export const turnStopSchema = z.object({
  kind: z.enum(TURN_STOP_KINDS),
  native: z.string().optional(),
});
const turnStop = turnStopSchema;
true satisfies Equals<z.infer<typeof turnStop>, TurnStop>;

const TURN_TOKEN_SIDES = ['input', 'output'] as const;
/** Which side of a call's tokens, input or output, was estimated rather than reported. */
export type TurnTokenSide = (typeof TURN_TOKEN_SIDES)[number];

/** What a turn cost: as the provider reports it, or priced from the provider's price table. */
export interface TurnCost {
  /** The cost in US dollars. */
  usd: number;
  /** What the upstream model vendor charged the provider, when the provider reports it. */
  upstreamUsd?: number;
  /**
   * Set when `usd` leaves something out. On one call, the provider did not report every side, so a
   * stream that broke off is priced on its prompt alone. On a sum (`sumTokens`), some summed calls
   * have no cost, or a partial one.
   */
  partial?: true;
  /**
   * Set when `usd` was priced from the provider's price table, not reported; on a sum, when any
   * summed cost was.
   */
  estimated?: true;
}
const turnCost = z.object({
  usd: z.number(),
  upstreamUsd: z.number().optional(),
  partial: z.literal(true).optional(),
  estimated: z.literal(true).optional(),
});
true satisfies Equals<z.infer<typeof turnCost>, TurnCost>;

/** One grounding tool's use in a call (Interactions `grounding_tool_count`). */
export interface TurnGroundingCount {
  type: string;
  count: number;
  /** Search queries the tool ran. Absent = not reported. */
  searchQueryCount?: number;
}
const turnGroundingCount = z.object({
  type: z.string(),
  count: z.number(),
  searchQueryCount: z.number().optional(),
});
true satisfies Equals<z.infer<typeof turnGroundingCount>, TurnGroundingCount>;

/**
 * Token accounting for one model call, one `tokens` event per call; on `done`,
 * the turn's sum (`sumTokens`).
 *
 * Meanings follow the OpenTelemetry GenAI conventions on every provider:
 * `input` counts everything the model read (cached prompt and provider
 * tool-use tokens included), `output` everything it wrote (reasoning
 * included), and `total` is `input + output`.
 */
export interface TurnTokens {
  input: number;
  output: number;
  /** Reasoning share of `output`. */
  thinking?: number;
  /** Share of `input` that the provider's own tools added, such as their results. */
  toolUse?: number;
  /** Share of `input` read from provider cache (cache hit). */
  cached?: number;
  /** Share of `input` written into provider cache. */
  cacheWrite?: number;
  /** Share of `cacheWrite` the provider keeps for an hour, where it bills that apart. */
  cacheWrite1h?: number;
  total: number;
  cost?: TurnCost;
  /**
   * Sides the provider did not report. The runner replaces each with the one
   * token estimator's count before the event reaches the host. Absent = both
   * sides provider-reported.
   */
  estimated?: TurnTokenSide[];
  /**
   * Media parts left out of an estimated side because no verified rule counts
   * them, per side. Absent when every part was counted.
   */
  unknownMedia?: { input?: number; output?: number };
  /**
   * Provider-reported shares of each side by modality (`text`, `image`,
   * `audio`, …, lower-case), and `cached`, the share of `cached` by modality
   * (inside `input`'s shares). Providers list only some modalities, so the
   * shares need not add up to the side. Absent = not reported.
   */
  byModality?: {
    input?: Record<string, number>;
    output?: Record<string, number>;
    cached?: Record<string, number>;
  };
  grounding?: TurnGroundingCount[];
}
const turnTokens = z.object({
  input: z.number(),
  output: z.number(),
  thinking: z.number().optional(),
  toolUse: z.number().optional(),
  cached: z.number().optional(),
  cacheWrite: z.number().optional(),
  cacheWrite1h: z.number().optional(),
  total: z.number(),
  cost: turnCost.optional(),
  estimated: z.array(z.enum(TURN_TOKEN_SIDES)).optional(),
  unknownMedia: z
    .object({ input: z.number().optional(), output: z.number().optional() })
    .optional(),
  byModality: z
    .object({
      input: z.record(z.string(), z.number()).optional(),
      output: z.record(z.string(), z.number()).optional(),
      cached: z.record(z.string(), z.number()).optional(),
    })
    .optional(),
  grounding: z.array(turnGroundingCount).optional(),
});
true satisfies Equals<z.infer<typeof turnTokens>, TurnTokens>;

/** A provider response's identity, as the wire sent it. Live sends neither field. */
export interface TurnResponse {
  /** The provider's id for the response. */
  id?: string;
  model?: string;
  /** The upstream host a gateway says served the call. Absent when the provider names none. */
  upstreamProvider?: string;
}
const turnResponse = z.object({
  id: z.string().optional(),
  model: z.string().optional(),
  upstreamProvider: z.string().optional(),
});
true satisfies Equals<z.infer<typeof turnResponse>, TurnResponse>;

const SOURCE_TYPES = ['web', 'maps'] as const;
export type SourceType = (typeof SOURCE_TYPES)[number];

/** A source a grounded answer cites. */
export interface Source {
  title: string;
  uri: string;
  type: SourceType;
  /** The place's id, when the source is a place on a map. */
  placeId?: string;
}
const source = z.object({
  title: z.string(),
  uri: z.string(),
  type: z.enum(SOURCE_TYPES),
  placeId: z.string().optional(),
});
true satisfies Equals<z.infer<typeof source>, Source>;
export const sourceSchema: z.ZodType<Source> = source;

/** Search metadata a provider grounded its answer on. Sources travel as `citation` events. */
export interface GroundingEvent {
  metadata?: Record<string, unknown>;
  chunks?: unknown[];
  searchHtml?: string;
}
const groundingEvent = z.object({
  metadata: jsonObject.optional(),
  chunks: z.array(z.unknown()).optional(),
  searchHtml: z.string().optional(),
});
true satisfies Equals<z.infer<typeof groundingEvent>, GroundingEvent>;

export interface EvidenceBase {
  /** The registered provider's id. */
  provider: string;
  /** The provider's own payload, for the builder: `forClient` strips it unless `includeEvidenceRaw`. */
  raw?: Record<string, unknown>;
  /**
   * The provider started this step and never finished it (the stream ended
   * first). `raw` holds what arrived. A partial tool call is evidence only and
   * never runs.
   */
  partial?: boolean;
}
const evidenceBase = {
  provider: z.string().min(1),
  raw: jsonObject.optional(),
  partial: z.boolean().optional(),
};

/** What a provider returned beside the answer, such as code it ran or search results it used. */
export type ProviderEvidence =
  | (EvidenceBase & {
      kind: 'code_execution_call';
      /** Generated source from `code_execution_call.arguments.code`. */
      code: string;
      /** Language of `code` when the API supplies it (typically `python`). */
      language?: string;
      id: string;
    })
  | (EvidenceBase & {
      kind: 'code_execution_result';
      result?: string;
      isError?: boolean;
      /** Links a result to its call (`code_execution_result.call_id`). */
      callId?: string;
    })
  | (EvidenceBase & {
      kind: 'input_transcription' | 'output_transcription';
      /** Partial/interim chunk (vs final transcription delta). Text rides on the event. */
      interim?: boolean;
    })
  | (EvidenceBase & { kind: 'voice_activity' | 'url_context' })
  | (EvidenceBase & {
      kind: 'session_resumption';
      /** Whether the handle (on the event) may be used to resume. */
      resumable: boolean;
    })
  | (EvidenceBase & {
      kind: 'provider_step';
      /** The provider's own name for the step type. */
      step: string;
    });
const providerEvidence = z.discriminatedUnion('kind', [
  z.object({
    ...evidenceBase,
    kind: z.literal('code_execution_call'),
    code: z.string(),
    language: z.string().optional(),
    id: z.string(),
  }),
  z.object({
    ...evidenceBase,
    kind: z.literal('code_execution_result'),
    result: z.string().optional(),
    isError: z.boolean().optional(),
    callId: z.string().optional(),
  }),
  z.object({
    ...evidenceBase,
    kind: z.enum(['input_transcription', 'output_transcription']),
    interim: z.boolean().optional(),
  }),
  z.object({ ...evidenceBase, kind: z.enum(['voice_activity', 'url_context']) }),
  z.object({ ...evidenceBase, kind: z.literal('session_resumption'), resumable: z.boolean() }),
  z.object({ ...evidenceBase, kind: z.literal('provider_step'), step: z.string() }),
]);
true satisfies Equals<z.infer<typeof providerEvidence>, ProviderEvidence>;

/** A session the provider ended after warning it would. */
export interface SessionEnded {
  /** The provider warned first. */
  cause: 'go_away';
  code: number;
  /** Milliseconds from the last warning to the close; compare with `timeLeftMs`. */
  closedAfterMs: number;
  /** What the close code means as a failure, when it is not a normal close (1000). */
  errorKind?: ErrorKind;
}
const sessionEnded = z.object({
  cause: z.literal('go_away'),
  code: z.number(),
  closedAfterMs: z.number(),
  errorKind: errorKindSchema.optional(),
});
true satisfies Equals<z.infer<typeof sessionEnded>, SessionEnded>;

/**
 * Live session control signal.
 *
 * - `closing_soon` — the provider will end the session; `timeLeftMs` is the
 *   drain window when it gave one.
 * - `ended` — the provider ended the session after warning it would; the last
 *   event of the session, not a failure. `message` is what the user reads
 *   (the profile's `live.session_ended` wording).
 * - `turn_complete` — one spoken response ended; the server may still be working.
 * - `working` — server is reasoning or awaiting async tool results.
 * - `idle` — server finished all processing; conversational cycle boundary.
 */
export type SessionEvent =
  | { kind: 'closing_soon'; timeLeftMs?: number }
  | { kind: 'ended'; timeLeftMs?: number; ended: SessionEnded; message: string }
  | { kind: 'waiting_for_input' | 'turn_complete' | 'working' | 'idle' };
/** The kind of a live session event. */
export type SessionEventKind = SessionEvent['kind'];
/** The live session event of kind `K`. */
export type SessionEventOf<K extends SessionEventKind> = Extract<SessionEvent, { kind: K }>;
const sessionEvent = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('closing_soon'), timeLeftMs: z.number().optional() }),
  z.object({
    kind: z.literal('ended'),
    timeLeftMs: z.number().optional(),
    ended: sessionEnded,
    message: z.string(),
  }),
  z.object({ kind: z.enum(['waiting_for_input', 'turn_complete', 'working', 'idle']) }),
]);
true satisfies Equals<z.infer<typeof sessionEvent>, SessionEvent>;

/** The host hooks whose crash the turn survives and reports as `hook_failed`. */
const HOOK_NAMES = [
  'execution',
  'background',
  'onStage',
  'lateResults',
  'onEvent',
  'onAgentCall',
  'tools.preTool',
  'tools.t1Policy',
  'credentials',
  'outputs.validation',
  'compaction.trigger',
] as const;
/** A host hook a `hook_failed` event names. */
export type HookName = (typeof HOOK_NAMES)[number];

/** Why a tool call failed, for the builder and for the user. */
export interface ToolFailure {
  /** What went wrong, for the builder. Stable per failure site. */
  code: string;
  /** What kind of failure it is; the user's wording (`error.<kind>`) follows from it. */
  kind: ErrorKind;
  /** What the model reads in the tool result. */
  message: string;
  /** User-safe wording, added where the event reaches the host. Never sent to the model. */
  error?: string;
  details?: unknown;
}
const toolFailure = z.object({
  code: z.string(),
  kind: errorKindSchema,
  message: z.string(),
  error: z.string().optional(),
  details: z.unknown().optional(),
});
true satisfies Equals<z.infer<typeof toolFailure>, ToolFailure>;

export interface ToolAuthChallenge {
  slot: string;
  authType: ToolAuthType;
  /** The service the person signs in to, from the tool's auth config. */
  service: string;
  /** Why the tool needs it; never blank. */
  message: string;
  authorizationUrl?: string;
  state?: string;
  issuer?: string;
  resource?: string;
  requiredScopes?: string[];
}
const toolAuthChallenge = z.object({
  slot: nonEmptyText,
  authType: z.enum(TOOL_AUTH_TYPES),
  service: nonEmptyText,
  message: nonEmptyText,
  authorizationUrl: z.string().optional(),
  state: z.string().optional(),
  issuer: z.string().optional(),
  resource: z.string().optional(),
  requiredScopes: z.array(nonEmptyText).optional(),
});
true satisfies Equals<z.infer<typeof toolAuthChallenge>, ToolAuthChallenge>;

/**
 * Fields every gate carries. `tool`, `summary`, and `request` are trimmed and never blank.
 * `request` is the tool's `labels.request` filled from the call's input; `access` is the access the
 * call is decided by: the call's own, or the tool's strongest when it cannot be picked.
 */
export interface ToolGateBase {
  tool: string;
  permission?: ToolPermission;
  summary?: string;
  request?: string;
  access?: ToolAccess;
  preparedArguments?: Record<string, unknown>;
}
const toolGateBase = {
  preparedArguments: z.record(z.string(), z.unknown()).optional(),
  tool: nonEmptyText,
  permission: z.enum(TOOL_PERMISSION).optional(),
  summary: nonEmptyText.optional(),
  request: nonEmptyText.optional(),
  access: z.enum(TOOL_ACCESS).optional(),
};

/**
 * Confirm-to-run / permission / sign-in / page gate: the tool's body did not run.
 * A sign-in gate (`auth`) carries the challenge that says where. A `page` gate waits for the
 * page's answer to a tool with `answeredBy: 'page'`; no person decides it.
 */
export type ToolGate =
  | (ToolGateBase & { kind: 'confirmation' | 'permission' | 'page' })
  | (ToolGateBase & { kind: 'auth'; authChallenge: ToolAuthChallenge });
const toolGate = z.discriminatedUnion('kind', [
  z.object({ ...toolGateBase, kind: z.enum(['confirmation', 'permission', 'page']) }),
  z.object({ ...toolGateBase, kind: z.literal('auth'), authChallenge: toolAuthChallenge }),
]);
true satisfies Equals<z.infer<typeof toolGate>, ToolGate>;
/** The schema a tool gate parses against. */
export const toolGateSchema: z.ZodType<ToolGate> = toolGate;

export interface ToolWarning {
  code: string;
  message: string;
  severity?: 'info' | 'warning' | 'error';
}
const toolWarning = z.object({
  code: z.string(),
  message: z.string(),
  severity: z.enum(['info', 'warning', 'error']).optional(),
});
true satisfies Equals<z.infer<typeof toolWarning>, ToolWarning>;

/**
 * A tool completed by asking the user something (`docs/contracts/stages.md`): a card of
 * questions, as `ask_user_question` returns it. The answers arrive as the user's next turn.
 * Other fields of the output are allowed and ignored.
 */
export interface AwaitingUserInput {
  status: typeof AWAITING_USER_INPUT_STATUS;
  kind: 'questions';
  /** One line naming what the questions are for. */
  prompt: string;
  /** The card the user answers, every option resolved. */
  card: AskCard;
  /** What the user may do beyond picking an answer. */
  allows: AskAllows;
}
const awaitingUserInput = z.object({
  status: z.literal(AWAITING_USER_INPUT_STATUS),
  kind: z.literal('questions'),
  prompt: nonEmptyText,
  card: askCardSchema,
  allows: askAllowsSchema,
});
true satisfies Equals<z.infer<typeof awaitingUserInput>, AwaitingUserInput>;
/** The schema a pause for user input parses against. */
export const awaitingUserInputSchema: z.ZodType<AwaitingUserInput> = awaitingUserInput;

/** True when a tool output asks the turn to pause for the user. */
export function isAwaitingUserInput(output: unknown): output is AwaitingUserInput {
  return awaitingUserInputSchema.safeParse(output).success;
}

/** A function tool as it is sent to the model. */
export interface WireFunctionTool {
  type: 'function';
  name: string;
  description: string;
  parameters: Record<string, unknown>;
  /** How the tool runs in a live call, as its `registerTool.live` sets it. */
  live?: ToolLive;
}
const wireFunctionTool = z.object({
  type: z.literal('function'),
  name: z.string(),
  description: z.string(),
  parameters: jsonObject,
  live: z
    .object({
      behavior: z.enum(LIVE_TOOL_BEHAVIORS).optional(),
      scheduling: z.enum(LIVE_TOOL_SCHEDULINGS).optional(),
    })
    .optional(),
});
true satisfies Equals<z.infer<typeof wireFunctionTool>, WireFunctionTool>;

/** The tools a turn was offered: provider builtins, gated ids, and the wire definitions. */
export interface TurnToolSnapshot {
  builtins: string[];
  /** Tool ids eligible this turn (custom: allow + path; builtin: model builtInTools + path). */
  gated: string[];
  /** Schemas sent to the provider (respects loadTier + t2Loader promotion). */
  visible: string[];
  /** Kernel-executable tools: eligible, visible, and loaded (excludes builtins). */
  executable: string[];
  path?: string;
  sessionPermissions?: string[];
  wire: WireFunctionTool[];
  /** The request has a background service, so `ask` tools offer the `background` argument. */
  modelBackground?: boolean;
  /**
   * The gated tools that load on demand (`loadTier: 'T2'`), the only ones a stage's `demote` takes
   * off the list. A session with no tool registry reads the tier here.
   */
  onDemand?: string[];
}
const turnToolSnapshot = z.object({
  builtins: z.array(z.string()),
  gated: z.array(z.string()),
  visible: z.array(z.string()),
  executable: z.array(z.string()),
  path: z.string().optional(),
  sessionPermissions: z.array(z.string()).optional(),
  wire: z.array(wireFunctionTool),
  modelBackground: z.boolean().optional(),
  onDemand: z.array(z.string()).optional(),
});
true satisfies Equals<z.infer<typeof turnToolSnapshot>, TurnToolSnapshot>;
/** The schema a tool snapshot parses against. */
export const turnToolSnapshotSchema: z.ZodType<TurnToolSnapshot> = turnToolSnapshot;

/** What a stage's `promote` and `demote` changed on the model's tool list. */
export interface ToolListChange {
  /** The declarations of the tools put on the list. A provider builtin has none, so none is here. */
  loaded: WireFunctionTool[];
  /** The ids of the tools taken off it. */
  unloaded: string[];
}
const toolListChange = z.object({
  loaded: z.array(wireFunctionTool),
  unloaded: z.array(z.string()),
});
true satisfies Equals<z.infer<typeof toolListChange>, ToolListChange>;

export interface ToolEventBase {
  name: string;
  /** Call id: the provider's own id when it sent one, else kernel-assigned. */
  callId: string;
}
export interface GateReference {
  callId: string;
  operationId: string;
}
export const gateReferenceSchema: z.ZodType<GateReference> = z.strictObject({
  callId: z.string().min(1),
  operationId: z.string().min(1).max(256),
});
const toolEventBase = { name: z.string(), callId: z.string() };

/** One item a reply draws for the person (`clientRenderable`), as the call that draws it names it. */
export interface RenderedItem {
  /** Its number in this reply, from 1, as the model reads it. */
  number: number;
  /** The callId of the call that first drew it, when this call draws it again. */
  replaces?: string;
}
const renderedItem = z.object({
  number: z.number().int().min(1),
  replaces: z.string().min(1).optional(),
});
true satisfies Equals<z.infer<typeof renderedItem>, RenderedItem>;

/**
 * invariant: The provider request owns the arguments. Kernel events add an operation ID.
 * Interface folds join phases by that ID, or by callId for historical events.
 */
export interface ToolCallRequest extends ToolEventBase {
  phase?: undefined;
  /**
   * The arguments the model sent, parsed. `{}` when they did not parse: the
   * `error` that follows (`malformed_arguments`) carries the raw text.
   */
  arguments: Record<string, unknown>;
  /**
   * The tool's activity label filled from `arguments`, so the call is worded from its first event.
   * Absent when the tool has no such label or a placeholder has no value. `running` carries it again.
   */
  activity?: string;
  /**
   * The call's access: the tool's, or what the tool picks from this call's input. Absent when no
   * tool has the call's name or the tool cannot pick one for this input. `running` carries it again,
   * from the input the tool got.
   */
  access?: ToolAccess;
  /**
   * On a step's first call: the signed reasoning the model wrote before the step's calls. It goes back on the assistant message
   * holding the step's calls, word for word; a host keeping its own history keeps it there.
   */
  reasoning?: ReasoningPart[];
  /**
   * The model step that made this call: calls sharing it were made together,
   * in one model response, and replay as one assistant message. Unique within
   * the turn. Absent on a host's own call (`invokeTool` without a `callId`).
   */
  stepId?: string;
  /**
   * How many calls the step has, on every call of it: a host that runs a step's
   * calls as one knows the step is complete once it has seen this many. Set
   * wherever `stepId` is; absent with it.
   */
  stepCallCount?: number;
  /**
   * The item this call draws for the person. Absent for a tool whose arguments are not the person's
   * (`clientRenderable`), and for a call that names an item the tool did not draw.
   */
  renders?: RenderedItem;
}
const toolCallRequest = z.object({
  ...toolEventBase,
  phase: z.never().optional(),
  arguments: jsonObject,
  activity: z.string().optional(),
  access: z.enum(TOOL_ACCESS).optional(),
  reasoning: z.array(reasoningPartSchema).optional(),
  stepId: z.string().min(1).optional(),
  stepCallCount: z.number().int().min(1).optional(),
  renders: renderedItem.optional(),
});
true satisfies Equals<z.infer<typeof toolCallRequest>, ToolCallRequest>;

export interface ToolPhaseBase extends ToolEventBase {
  /** When the kernel emitted this phase (epoch ms). */
  at: number;
}
const toolPhaseBase = { ...toolEventBase, at: z.number() };

/** The user edited the arguments before approving. */
export interface ToolCallEdit {
  from: Record<string, unknown>;
  to: Record<string, unknown>;
}

/**
 * One phase of the kernel's execution of a call:
 *
 * - `running` — the body started; `edited` when the user changed the arguments;
 *   `activity` is the tool's activity label filled from the input the tool got.
 * - `progress` / `warning` — streamed while it ran. A `progress` its output's check stops is
 *   not sent. A step of an agent tool's agent or of a function tool's handler is a `progress`
 *   whose `data` carries the step's own call event (`{ agent, event }` or `{ tool, event }`).
 * - `draft` — the next piece of what the tool is writing, for a preview, each piece read at
 *   `tool_output_<kind>` first (an agent tool's: its agent's reply). Sent only under
 *   `outputs.streaming.mode` `sse`. The model never reads it: it reads `complete`'s output.
 * - `complete` — `output`, as the person is shown it (read at `tool_shown_<kind>`); `awaiting`
 *   when it asked the user something; `parts` for what it returned beside its output: media
 *   the model read (`sent` when the person is shown it too) and references only the person sees;
 *   `modelRead` is the places in `parts` the history replays to the model;
 *   `readBack` is the text the model reads back, after guardrails;
 *   `activityPast` is the tool's past activity label filled from its input and output, or its
 *   failed label when a `post_tool` handler asked for it (`labelFailed`).
 * - `gate` — confirmation, permission, or sign-in held the call; the body did not run.
 *   A sign-in gate's `readBack` is what the model reads while the person signs in.
 * - `error` — the call failed or was refused (`failure.kind` `declined` · `blocked` · `cancelled` · …);
 *   `readBack` is the text the model reads back for it, after guardrails;
 *   `activityPast` is the tool's failed label.
 * - `cancel` — cancelled in flight (e.g. live barge-in).
 */
export type ToolPhaseEvent = ToolPhaseBase &
  (
    | { phase: 'running'; edited?: ToolCallEdit; activity?: string; access?: ToolAccess }
    | { phase: 'dispatch'; grantId: string; arguments: Record<string, unknown> }
    | { phase: 'progress'; data: unknown }
    | { phase: 'draft'; text: string }
    | { phase: 'warning'; warning: ToolWarning }
    | {
        phase: 'complete';
        output: unknown;
        awaiting?: boolean;
        readBack?: string;
        parts?: ToolOutputPart[];
        /**
         * The places in `parts` of what the model read beside `readBack`, for the history to replay.
         * A part the guards changed for the person alone is not among them, nor is a file of a tool
         * with `keepsMedia: false`.
         */
        modelRead?: number[];
        /** The tool is hidden: the model read only `readBack`, none of the output or `parts`. */
        hidden?: true;
        activityPast?: string;
        /** An agent tool's call: the called agent's own usage. The caller's `done.tokens` includes it, unless the call settled after `done`. */
        tokens?: TurnTokens;
        /**
         * A `tools.t2Loader` call: the declarations of the tools it loaded. A live session given
         * this event by `answerToolCall` declares them, with no tool registry of its own.
         */
        loadedTools?: WireFunctionTool[];
      }
    | { phase: 'gate'; gate: ToolGate; readBack?: string }
    /** The model reads `readBack` now and the call goes on; its real end reaches the host alone. */
    | { phase: 'background'; readBack: string }
    | {
        phase: 'error';
        failure: ToolFailure;
        readBack?: string;
        activityPast?: string;
        /** An agent tool's call: the called agent's own usage, as on `complete`. */
        tokens?: TurnTokens;
      }
    | { phase: 'cancel' }
  );
export type ToolCallPhase = ToolPhaseEvent['phase'];
const runningPhase = z.object({
  ...toolPhaseBase,
  phase: z.literal('running'),
  edited: z.object({ from: jsonObject, to: jsonObject }).optional(),
  activity: z.string().optional(),
  access: z.enum(TOOL_ACCESS).optional(),
});
const completePhase = z.object({
  ...toolPhaseBase,
  phase: z.literal('complete'),
  output: z.unknown(),
  awaiting: z.boolean().optional(),
  readBack: z.string().optional(),
  parts: z.array(toolOutputPart).optional(),
  modelRead: z.array(z.number().int().min(0)).optional(),
  hidden: z.literal(true).optional(),
  activityPast: z.string().optional(),
  tokens: turnTokens.optional(),
  loadedTools: z.array(wireFunctionTool).optional(),
});
const gatePhase = z.object({
  ...toolPhaseBase,
  phase: z.literal('gate'),
  gate: toolGate,
  readBack: z.string().optional(),
});
const backgroundPhase = z.object({
  ...toolPhaseBase,
  phase: z.literal('background'),
  readBack: z.string(),
});
const errorPhase = z.object({
  ...toolPhaseBase,
  phase: z.literal('error'),
  failure: toolFailure,
  readBack: z.string().optional(),
  activityPast: z.string().optional(),
  tokens: turnTokens.optional(),
});
const cancelPhase = z.object({ ...toolPhaseBase, phase: z.literal('cancel') });
const toolPhaseEvent = z.discriminatedUnion('phase', [
  runningPhase,
  z.object({
    ...toolPhaseBase,
    phase: z.literal('dispatch'),
    grantId: z.string().min(1),
    arguments: jsonObject,
  }),
  z.object({ ...toolPhaseBase, phase: z.literal('progress'), data: z.unknown() }),
  z.object({ ...toolPhaseBase, phase: z.literal('draft'), text: z.string() }),
  z.object({ ...toolPhaseBase, phase: z.literal('warning'), warning: toolWarning }),
  completePhase,
  gatePhase,
  backgroundPhase,
  errorPhase,
  cancelPhase,
]);
true satisfies Equals<z.infer<typeof toolPhaseEvent>, ToolPhaseEvent>;

/** A tool call event: the model's request or a phase of running it. */
export type ToolCallEvent = (ToolCallRequest | ToolPhaseEvent) & {
  /** Kernel-issued identity. Historical events can predate this field. */
  operationId?: string;
};
const toolCallEvent = z
  .union([toolPhaseEvent, toolCallRequest])
  .and(z.object({ operationId: z.string().min(1).max(256).optional() }));
true satisfies Equals<z.infer<typeof toolCallEvent>, ToolCallEvent>;

/** A note that a stage handler's result was partly or wholly ignored, and why. */
export interface StageApplyWarning {
  code: StageApplyWarningCode;
  message: string;
  field: string;
}
const stageApplyWarning = z.object({
  code: z.enum(STAGE_APPLY_WARNING_CODES),
  message: z.string(),
  field: z.string(),
});
true satisfies Equals<z.infer<typeof stageApplyWarning>, StageApplyWarning>;

/** Compaction signal on `done` for `timing: 'after'` profiles. */
export interface CompactionSignal {
  needed: boolean;
  meter: CompactionMeter;
  tokens: number;
  /** Media parts not counted in `tokens` — no verified rule for this model. */
  unknownMedia: number;
  /** Full-prompt input tokens of this turn's last model call, when one completed. */
  promptTokens?: number;
  /** True when `promptTokens` is the token estimator's count — the provider reported none. */
  promptTokensEstimated?: boolean;
  /** The history to compact. `forClient` leaves it empty for a visitor. */
  history: TurnHistoryMessage[];
}
const compactionSignal = z.object({
  needed: z.boolean(),
  meter: z.enum(COMPACTION_METERS),
  tokens: z.number(),
  unknownMedia: z.number(),
  promptTokens: z.number().optional(),
  promptTokensEstimated: z.boolean().optional(),
  history: z.array(turnHistoryMessage),
});
true satisfies Equals<z.infer<typeof compactionSignal>, CompactionSignal>;

/** Why the compactor produced no summary. */
export interface CompactionFailure {
  /** How the compactor's turn ended; absent when it threw before it could end. */
  stop?: TurnStopKind;
  /** The error it reported, when it reported one. */
  error?: ErrorKind;
  /** Why it failed, for the builder only: `forClient` strips it for a visitor. */
  errorInternal?: string;
  /** It completed without a summary. */
  empty?: true;
  /** Nothing in `toCompact` was left for it to read, so it did not run. */
  unreadable?: true;
  /**
   * The provider was not asked: this conversation holds no saved state of the model's, starts with a
   * system message, or has no reply after a message or a tool result to keep.
   */
  notAsked?: true;
}
const compactionFailure = z.object({
  stop: z.enum(TURN_STOP_KINDS).optional(),
  error: errorKindSchema.optional(),
  errorInternal: z.string().optional(),
  empty: z.literal(true).optional(),
  unreadable: z.literal(true).optional(),
  notAsked: z.literal(true).optional(),
});
true satisfies Equals<z.infer<typeof compactionFailure>, CompactionFailure>;

/** What one compaction did. The host keeps `history` from now on, whatever the outcome. */
export interface CompactionResult {
  outcome: CompactionOutcome;
  /** The messages the summary covers, or that a failed compactor was given. */
  toCompact: TurnHistoryMessage[];
  /** On a `compaction` event, `forClient` leaves it empty for a visitor. */
  history: TurnHistoryMessage[];
  /** On `compacted`: the summary that replaced `toCompact`. `forClient` strips it for a visitor. */
  summary?: string;
  /** On `deferred` and `dropped`. */
  failure?: CompactionFailure;
  /**
   * Why the provider gave no summary under `writer: 'provider'`: the compactor ran in its place, so
   * the messages after the summary go back without the model's thinking.
   */
  providerFailure?: CompactionFailure;
  /**
   * The provider wrote the summary, but the messages after it go back without some or all of the
   * model's thinking, and why.
   */
  providerWarning?: ProviderWarning;
  /** Media parts in `toCompact` the compactor's profile does not accept, left out of what it read. */
  droppedMedia: number;
  /** The compaction call's own usage. */
  tokens?: TurnTokens;
  /**
   * The provider state for `history`, when the provider wrote the summary itself. Save it in place
   * of the one you hold: the messages after the summary keep the model's thinking only with it. `forClient` strips it
   * for a visitor.
   */
  providerState?: ProviderCheckpoint;
}

/**
 * Theorem ran the compactor before the turn. `after` is the host's to run with
 * `compactHistory`, signalled on `done.compaction`.
 */
export interface CompactionEvent extends Omit<CompactionResult, 'toCompact'> {
  timing: 'before';
  meter: CompactionMeter;
  tokensBefore: number;
  unknownMedia: number;
  messagesBefore: number;
  messagesAfter: number;
}

/** Stops that end a turn with tools pending; `done.tools` is present exactly on them. */
export type ToolSnapshotStopKind = Extract<TurnStopKind, 'tool' | 'gate'>;
const TOOL_SNAPSHOT_STOP_KINDS = [
  'tool',
  'gate',
] as const satisfies readonly ToolSnapshotStopKind[];

/** One file a provider refused: what it was, and where the turn was carrying it. */
export interface RefusedMedia {
  mimeType: string;
  from: 'input' | 'history' | 'tool';
}

/**
 * The turn went on without files the provider refused. Set only when the same call, sent
 * without them, was accepted: that is the proof the files were at fault.
 */
export interface MediaRefused {
  dropped: RefusedMedia[];
  /** The provider's own reason, for the builder only: `forClient` strips the whole report. */
  said: string;
}

export interface DoneBase {
  /** What the host saves for the next turn. `forClient` strips it for a visitor. */
  providerState?: ProviderCheckpoint;
  /** The turn's summed usage (`sumTokens` over its `tokens` events). */
  tokens?: TurnTokens;
  /** The turn's root span as a W3C `traceparent`, for a later request's `links`. */
  traceparent?: string;
  /** The model calls that count against `maxSteps` so far, those of `stepsTaken` included. */
  steps?: number;
  compaction?: CompactionSignal;
  /** A user utterance interrupted an in-flight live response (barge-in). */
  interrupted?: boolean;
  interactionId?: string;
  mediaRefused?: MediaRefused;
}

/**
 * The turn ended. On stop `tool` or `gate` it carries the turn's tool snapshot
 * for `invokeTool({ snapshot })`; on every other stop it carries none.
 */
export type DoneEvent = DoneBase &
  (
    | { stop: TurnStop & { kind: ToolSnapshotStopKind }; tools: TurnToolSnapshot }
    | { stop: TurnStop & { kind: Exclude<TurnStopKind, ToolSnapshotStopKind> }; tools?: undefined }
  );

/** Every event a host receives from `runTurn`, `invokeTool`, or a live session. */
/** One item an item rule removed from a structured reply, and why. */
export interface RemovedItem {
  /** The dotted path of the list it sat in. */
  path: string;
  /** Why: the error of the check that refused it. With `cause`, the check's first error. */
  reason: string;
  item: unknown;
  /** Set when the item went because the rewrite asked for it could not be read, not because a check refused a rewrite. */
  cause?: RemovedCause;
}

/** What else removed an item, beside the check that refused it. */
export interface RemovedCause {
  kind: 'rewrite_unreadable';
  /** The label `repair.rewrite_unreadable`. */
  message: string;
}

/** A field of a structured reply that still failed its checks when the turn ran out of retries. */
export interface InvalidField {
  /** The dotted path of the field. */
  path: string;
  error: string;
}

/**
 * What became of a failed call's reply when it is sent again (`resend`):
 * - `retracted`: the call's reply events ({@linkcode isReplyEvent}), every one since the last
 *   `tool`, `resend` or `attempt` event, are not the reply; {@linkcode keptReply} drops them. A
 *   tool's citation is not a reply event, and stays.
 * - `continued`: the call showed only words, they stay, and the call sent again goes on from them.
 * - `unshown`: the call had shown nothing, so there is nothing to keep or take back.
 */
export type ResendReply = 'retracted' | 'continued' | 'unshown';

/** Why a turn threw an attempt's reply away and asked again. */
export type AttemptReason = 'validation' | 'egress';

export type TurnEvent =
  | { type: 'provider_warning'; warning: ProviderWarning }
  | {
      type: 'provider_checkpoint';
      providerState: ProviderCheckpoint;
      history?: TurnHistoryMessage[];
    }
  | { type: 'text'; text: string }
  | { type: 'thought'; text: string }
  /**
   * The model is thinking, and the profile, or an agent that called it, keeps the words of it
   * (`streamThoughts: false`). It says that and nothing else, once, where the thoughts would have
   * gone; the next event ends it.
   */
  | { type: 'thinking' }
  /**
   * A live call's next line opens: sent right before the line's first event, under the id the
   * host keeps the line by (`LiveLines`). The user's words that follow, until the next user
   * `line`, are that user line; the model's words and work, until the next model `line`, are that
   * model line. Sent only when the session has `lines`.
   */
  | { type: 'line'; line: { id: string; role: 'user' | 'assistant' } }
  /** Content a protocol emits with no common shape; `kind` is `<protocol>.<kind>`. */
  | { type: 'custom'; kind: string; data: JsonObject }
  /** The profile's structured-output schema validates `structured`. */
  | {
      type: 'structured';
      structured: unknown;
      /** Items the profile's item rules removed from `structured`, each with why. */
      removed?: RemovedItem[];
      /** The fields still invalid when `outputs.validation` ran out of retries; the reply goes out as it is. */
      failed?: InvalidField[];
    }
  /**
   * The next piece of a structured reply's JSON as the model writes it, for a preview: read at
   * `reply` as the reply's text, before the `structured` event that follows is read whole at
   * `reply_structured`. That event is the reply. Sent only under `outputs.streaming.mode` `sse`; an
   * `attempt` throws it away with the rest of the reply.
   */
  | { type: 'structured_draft'; text: string }
  /**
   * The turn threw the reply so far away and asks again. Text, media, and structured output since
   * the turn began, or since the last `attempt`, are not the reply; {@linkcode keptReply} drops them.
   * `attempt` counts the retries: 1 for the first, as the trace's `theorem.attempt.retry` does.
   */
  | { type: 'attempt'; attempt: number; reason: AttemptReason }
  /**
   * A model call failed on a stop the profile's `turnBehaviour.resumption.autoContinue` lists, and
   * is sent again. `stop` is how it ended. Its failure is not the turn's unless the call sent again
   * fails too. `reply` is what became of the words and other reply events the call had shown, as
   * `turnBehaviour.resumption.partialReply` sets it (a {@linkcode ResendReply}). `notice` is the
   * profile's words for a `continued` reply (`resume.reply_continued`), which the host adds where the
   * event reaches it.
   */
  | { type: 'resend'; stop: TurnStop; reply: ResendReply; notice?: string }
  /**
   * The message `lateResults` put in the conversation, role `user`. It enters a history built from
   * events like any other message. `operationIds` are the calls whose results it holds; `stage` and
   * `step` are where it landed. `inReply` is true when it landed inside a reply: after the person's
   * message, mid-turn, or as a paused reply went on. Otherwise it opened the reply.
   */
  | {
      type: 'late_results';
      text: string;
      operationIds: string[];
      stage: TurnInjectStage;
      step: number;
      inReply: boolean;
    }
  | { type: 'media'; media: { mimeType: string; data: string } }
  | { type: 'grounding'; grounding: GroundingEvent }
  /** Sources a provider or a tool cited; `callId` names the tool call when a tool did. */
  | { type: 'citation'; sources: Source[]; callId?: string }
  | ({ type: 'compaction' } & CompactionEvent)
  | {
      type: 'evidence';
      evidence: ProviderEvidence;
      /** Transcription text. */
      text?: string;
      sessionResumptionHandle?: string;
    }
  | { type: 'tokens'; tokens: TurnTokens; interactionId?: string }
  | {
      type: 'session';
      session: SessionEvent;
      /** Raw close reason of an ended session, for the builder only. */
      errorInternal?: string;
    }
  /** A guardrail decision — rule identity and offsets, never content. */
  | { type: 'guardrail'; guardrail: GuardrailEvent }
  | {
      type: 'stage';
      stage: TurnStage;
      callId?: string;
      toolName?: string;
      /** `pre_tool` settled without running the body. */
      callNotStarted?: boolean;
      /** The tool completed with `awaiting_user_input`. */
      awaiting?: boolean;
      gate?: ToolGate;
      stop?: TurnStop;
      /** Stage result fields the kernel dropped. */
      stageWarnings?: StageApplyWarning[];
      /** The named injects (`StageResult.injectId`, `StageResult.injects`) that landed in the conversation at this stage, each with the messages it added. */
      injected?: InjectedMessages[];
      /**
       * An inject at this stage dropped a draft the user never got: of the reply text since the
       * turn began or its last `attempt`, only the first `released` characters stay the reply.
       * {@linkcode keptReply} drops the rest.
       */
      released?: number;
      /**
       * A `post_step` `context` landed: from the next model step on, the turn reads the host's new
       * context in place of the old (`StageResult.context`).
       */
      contextReplaced?: true;
      /**
       * A `promote` or `demote` at this stage changed the model's tool list, from its next step. A
       * live session given this event by `answerToolCall` changes its own list as it says.
       */
      tools?: ToolListChange;
      /** In a live call, the id `LiveSession.wake` returned for the turn this stage belongs to. */
      wake?: string;
    }
  /**
   * A tool call the model is still writing: the next piece of its arguments' JSON text, in order,
   * for a preview. The `tool` call that follows owns the arguments; a draft cut off before it never
   * runs. Sent only under `outputs.streaming.mode` `sse`.
   */
  | { type: 'tool_draft'; callId: string; name: string; text: string }
  /**
   * What a tool call makes for the person (`clientRenderable`), while the model writes it: the next
   * piece of one text field, decoded, in order. `replaces` is the callId of the call that first drew
   * the item it draws again, absent for a new one. The `client_renderable` that follows owns the
   * content. Sent only under `outputs.streaming.mode` `sse`.
   */
  | {
      type: 'client_renderable_draft';
      callId: string;
      name: string;
      replaces?: string;
      field: string;
      text: string;
    }
  /**
   * What a completed tool call made for the person: each field its tool names in
   * `clientRenderable`, after the `reply` guardrails. A failed call sends none. `replaces` is as on
   * the draft.
   */
  | {
      type: 'client_renderable';
      callId: string;
      name: string;
      replaces?: string;
      content: Record<string, unknown>;
    }
  | {
      type: 'tool';
      tool: ToolCallEvent;
      /** An untrusted server's own words about this call (a refused token refresh), for the builder only. */
      errorInternal?: string;
    }
  | ({ type: 'done' } & DoneEvent)
  /**
   * A host hook threw, and the turn went on without its answer. A crash at a tool call's gate
   * also fails that call, which the model reads in the profile's wording.
   */
  | {
      type: 'hook_failed';
      hook: HookName;
      /** The stage whose `onStage` threw. */
      stage?: TurnStage;
      /** The tool call the hook ran for. */
      callId?: string;
      errorKind: ErrorKind;
      /** The thrown reason and its causes, for the builder only (`forClient` strips it). */
      errorInternal?: string;
    }
  | {
      type: 'error';
      errorKind: ErrorKind;
      /** Public-safe failure text for hosts to show users: the wording for `errorKind`. */
      error?: string;
      /** The labels key and parameters behind `error` when more specific than the kind's. */
      errorCopy?: ErrorCopies;
      /** Raw diagnostic detail for traces/logs; never surface to end users (`forClient` strips it). */
      errorInternal?: string;
      /** The file types the provider said it cannot read; the turn may send again without them. */
      refusedMedia?: string[];
    };

/** The `type` of a turn event. */
export type TurnEventType = TurnEvent['type'];

/** The turn event whose `type` is `K`. */
export type TurnEventOf<K extends TurnEventType> = Extract<TurnEvent, { type: K }>;

/**
 * How one model call ended, as a provider reports it. The runner reads it and
 * reports the turn's own `done`; a live session forwards it (`turnDoneOf`).
 */
export interface CallDone {
  providerState?: ProviderCheckpoint;
  stop: TurnStop;
  interactionId?: string;
  /** A user utterance interrupted the live response (barge-in). */
  interrupted?: boolean;
}

/**
 * What a model call yields to the engine: the host events, its call's `done`, the response's
 * identity (`response`, recorded on the call's trace) and the signed reasoning it wrote, which the
 * engine puts on the step's first call. Hosts never receive the last three as they are.
 */
export type ModelEvent =
  | Exclude<TurnEvent, { type: 'done' }>
  | ({ type: 'done' } & CallDone)
  | { type: 'response'; response: TurnResponse }
  | ({ type: 'reasoning' } & ReasoningPart);

/** A `done` before its stop decides whether it carries the turn's tools. */
export type DoneFields = DoneBase & { stop: TurnStop };

/**
 * The host's `done` for a stop: the one place that decides whether it carries
 * the turn's tool snapshot (on `tool` and `gate`). Without a snapshot to give
 * (a live session forwarding a call's `done`), such a stop has no host `done`.
 */
export function turnDoneOf(done: DoneFields, tools: TurnToolSnapshot): TurnEventOf<'done'>;
/** Builds the `done` event from a model call's end, with the tools the turn was offered. */
export function turnDoneOf(done: DoneFields): TurnEventOf<'done'> | undefined;
/** Builds the `done` event from a model call's end, or `undefined` when it carries no stop. */
export function turnDoneOf(
  done: DoneFields,
  tools?: TurnToolSnapshot,
): TurnEventOf<'done'> | undefined {
  const { stop, ...rest } = done;
  const { kind } = stop;
  if (kind === 'tool' || kind === 'gate') {
    return tools ? { type: 'done', ...rest, stop: { ...stop, kind }, tools } : undefined;
  }
  return { type: 'done', ...rest, stop: { ...stop, kind } };
}

const snapshotStopKind = z.enum(TOOL_SNAPSHOT_STOP_KINDS);
const otherStopKind = z.enum(TURN_STOP_KINDS).exclude(TOOL_SNAPSHOT_STOP_KINDS);
const doneBase = {
  providerState: providerCheckpointSchema.optional(),
  type: z.literal('done'),
  tokens: turnTokens.optional(),
  traceparent: z.string().optional(),
  steps: z.number().int().nonnegative().optional(),
  compaction: compactionSignal.optional(),
  interrupted: z.boolean().optional(),
  interactionId: z.string().optional(),
  mediaRefused: z
    .object({
      dropped: z.array(
        z.object({ mimeType: z.string(), from: z.enum(['input', 'history', 'tool']) }),
      ),
      said: z.string(),
    })
    .optional(),
};
const doneEvent = z.union([
  z.object({
    ...doneBase,
    stop: z.object({ kind: snapshotStopKind, native: z.string().optional() }),
    tools: turnToolSnapshot,
  }),
  z.object({
    ...doneBase,
    stop: z.object({ kind: otherStopKind, native: z.string().optional() }),
    tools: z.never().optional(),
  }),
]);

/** A {@linkcode RemovedItem}, as the `structured` event and an agent tool's output carry it. */
export const removedItemSchema = z.object({
  path: z.string(),
  reason: z.string(),
  item: z.unknown(),
  cause: z.object({ kind: z.literal('rewrite_unreadable'), message: z.string() }).optional(),
});

/** Each kind's own schema: a wire parser checks a line against its kind's alone, so a failure names the field that broke. */
const TURN_EVENTS = {
  provider_checkpoint: z.object({
    type: z.literal('provider_checkpoint'),
    providerState: providerCheckpointSchema,
    history: z.array(turnHistoryMessageSchema).optional(),
  }),
  provider_warning: z.object({
    type: z.literal('provider_warning'),
    warning: providerWarningSchema,
  }),
  text: z.object({ type: z.literal('text'), text: z.string() }),
  thought: z.object({ type: z.literal('thought'), text: z.string() }),
  thinking: z.object({ type: z.literal('thinking') }),
  line: z.object({
    type: z.literal('line'),
    line: z.object({ id: z.string().min(1), role: z.enum(['user', 'assistant']) }),
  }),
  custom: z.object({
    type: z.literal('custom'),
    kind: z.string().min(1),
    data: jsonObjectSchema,
  }),
  structured: z.object({
    type: z.literal('structured'),
    structured: z.unknown(),
    removed: z.array(removedItemSchema).optional(),
    failed: z.array(z.object({ path: z.string(), error: z.string() })).optional(),
  }),
  structured_draft: z.object({
    type: z.literal('structured_draft'),
    text: z.string(),
  }),
  attempt: z.object({
    type: z.literal('attempt'),
    attempt: z.number().int().positive(),
    reason: z.enum(['validation', 'egress']),
  }),
  resend: z.object({
    type: z.literal('resend'),
    stop: turnStop,
    reply: z.enum(['retracted', 'continued', 'unshown']),
    notice: z.string().optional(),
  }),
  late_results: z.object({
    type: z.literal('late_results'),
    text: z.string(),
    operationIds: z.array(z.string()),
    stage: z.enum(TURN_INJECT_STAGES),
    step: z.number().int().nonnegative(),
    inReply: z.boolean(),
  }),
  media: z.object({
    type: z.literal('media'),
    media: z.object({ mimeType: z.string(), data: z.string() }),
  }),
  grounding: z.object({ type: z.literal('grounding'), grounding: groundingEvent }),
  citation: z.object({
    type: z.literal('citation'),
    sources: z.array(source),
    callId: z.string().optional(),
  }),
  compaction: z.object({
    type: z.literal('compaction'),
    timing: z.literal('before'),
    meter: z.enum(COMPACTION_METERS),
    tokensBefore: z.number(),
    unknownMedia: z.number(),
    messagesBefore: z.number(),
    messagesAfter: z.number(),
    outcome: z.enum(COMPACTION_OUTCOMES),
    history: z.array(turnHistoryMessage),
    summary: z.string().optional(),
    failure: compactionFailure.optional(),
    providerFailure: compactionFailure.optional(),
    providerWarning: providerWarningSchema.optional(),
    droppedMedia: z.number(),
    tokens: turnTokens.optional(),
    providerState: providerCheckpointSchema.optional(),
  }),
  evidence: z.object({
    type: z.literal('evidence'),
    evidence: providerEvidence,
    text: z.string().optional(),
    sessionResumptionHandle: z.string().optional(),
  }),
  tokens: z.object({
    type: z.literal('tokens'),
    tokens: turnTokens,
    interactionId: z.string().optional(),
  }),
  session: z.object({
    type: z.literal('session'),
    session: sessionEvent,
    errorInternal: z.string().optional(),
  }),
  guardrail: z.object({ type: z.literal('guardrail'), guardrail: guardrailEventSchema }),
  stage: z.object({
    type: z.literal('stage'),
    stage: z.enum(TURN_STAGES),
    callId: z.string().optional(),
    toolName: z.string().optional(),
    callNotStarted: z.boolean().optional(),
    awaiting: z.boolean().optional(),
    gate: toolGate.optional(),
    stop: turnStop.optional(),
    stageWarnings: z.array(stageApplyWarning).optional(),
    injected: z
      .array(
        z.object({
          id: z.string().regex(/\S/),
          messages: z.array(turnHistoryMessage),
          host: jsonObjectSchema.optional(),
          userParts: z.array(userPartSchema).optional(),
          answers: askResponseSchema.optional(),
        }),
      )
      .min(1)
      .optional(),
    released: z.number().int().nonnegative().optional(),
    contextReplaced: z.literal(true).optional(),
    tools: toolListChange.optional(),
    wake: z.string().min(1).optional(),
  }),
  tool_draft: z.object({
    type: z.literal('tool_draft'),
    callId: z.string().min(1),
    name: z.string(),
    text: z.string(),
  }),
  client_renderable_draft: z.object({
    type: z.literal('client_renderable_draft'),
    callId: z.string().min(1),
    name: z.string(),
    replaces: z.string().min(1).optional(),
    field: z.string(),
    text: z.string(),
  }),
  client_renderable: z.object({
    type: z.literal('client_renderable'),
    callId: z.string().min(1),
    name: z.string(),
    replaces: z.string().min(1).optional(),
    content: jsonObject,
  }),
  tool: z.object({
    type: z.literal('tool'),
    tool: toolCallEvent,
    errorInternal: z.string().optional(),
  }),
  hook_failed: z.object({
    type: z.literal('hook_failed'),
    hook: z.enum(HOOK_NAMES),
    stage: z.enum(TURN_STAGES).optional(),
    callId: z.string().optional(),
    errorKind: errorKindSchema,
    errorInternal: z.string().optional(),
  }),
  error: z.object({
    type: z.literal('error'),
    errorKind: errorKindSchema,
    error: z.string().optional(),
    errorCopy: errorCopiesSchema.optional(),
    errorInternal: z.string().optional(),
    refusedMedia: z.array(z.string()).optional(),
  }),
  done: doneEvent,
};

const turnEvent = z.union([
  z.discriminatedUnion('type', [
    TURN_EVENTS.provider_warning,
    TURN_EVENTS.provider_checkpoint,
    TURN_EVENTS.text,
    TURN_EVENTS.thought,
    TURN_EVENTS.thinking,
    TURN_EVENTS.line,
    TURN_EVENTS.custom,
    TURN_EVENTS.structured,
    TURN_EVENTS.structured_draft,
    TURN_EVENTS.attempt,
    TURN_EVENTS.resend,
    TURN_EVENTS.media,
    TURN_EVENTS.grounding,
    TURN_EVENTS.citation,
    TURN_EVENTS.compaction,
    TURN_EVENTS.evidence,
    TURN_EVENTS.late_results,
    TURN_EVENTS.tokens,
    TURN_EVENTS.session,
    TURN_EVENTS.guardrail,
    TURN_EVENTS.stage,
    TURN_EVENTS.tool_draft,
    TURN_EVENTS.client_renderable_draft,
    TURN_EVENTS.client_renderable,
    TURN_EVENTS.tool,
    TURN_EVENTS.hook_failed,
    TURN_EVENTS.error,
  ]),
  TURN_EVENTS.done,
]);
true satisfies Equals<z.infer<typeof turnEvent>, TurnEvent>;
/** The schema any turn event parses against. */
export const turnEventSchema: z.ZodType<TurnEvent> = turnEvent;

/** Every `TurnEvent` kind and its schema: a wire parser tells a kind it doesn't know from a malformed one it does. */
export const TURN_EVENT_SCHEMAS: { readonly [K in TurnEventType]: z.ZodType<TurnEventOf<K>> } =
  TURN_EVENTS;

/** A tool call's phase of one kind, as its event carries it. */
export type ToolPhaseOf<P extends ToolCallPhase> = Extract<ToolPhaseEvent, { phase: P }>;

/**
 * The schemas of the event parts a transcript block holds: a call's standing phases, why a call
 * failed, and what `grounding`, `citation`, `evidence` and `tokens` carry.
 */
export const TURN_EVENT_PART_SCHEMAS: {
  readonly toolPhases: {
    readonly [P in 'running' | 'gate' | 'background' | 'complete' | 'error' | 'cancel']: z.ZodType<
      ToolPhaseOf<P>
    >;
  };
  readonly toolFailure: z.ZodType<ToolFailure>;
  readonly grounding: z.ZodType<GroundingEvent>;
  readonly sources: z.ZodType<Source[]>;
  readonly evidence: z.ZodType<ProviderEvidence>;
  readonly tokens: z.ZodType<TurnTokens>;
} = {
  toolPhases: {
    running: runningPhase,
    gate: gatePhase,
    background: backgroundPhase,
    complete: completePhase,
    error: errorPhase,
    cancel: cancelPhase,
  },
  toolFailure,
  grounding: groundingEvent,
  sources: z.array(source),
  evidence: providerEvidence,
  tokens: turnTokens,
};

/**
 * Events that make up a reply: what an `attempt` throws away, what a `resend` withdraws, and what a
 * `stage` event's `released` cuts. A `citation` with no `callId` is one (a provider's grounding on
 * the reply's words). A `citation` with a `callId` is not: it says a tool call ran and what it read,
 * as the `tool` events do, so no cut takes it back.
 */
export function isReplyEvent(event: TurnEvent): boolean {
  return (
    event.type === 'text' ||
    event.type === 'media' ||
    event.type === 'structured' ||
    event.type === 'structured_draft' ||
    (event.type === 'citation' && event.callId === undefined)
  );
}

/** Events that end a model call's reply: what a `resend` takes back reaches no further. */
const CALL_BOUNDARIES: ReadonlySet<TurnEvent['type']> = new Set(['tool', 'resend', 'attempt']);

/** `reply` without the reply events of its last model call. */
function withoutLastCall(reply: readonly TurnEvent[]): TurnEvent[] {
  const start = reply.findLastIndex((event) => CALL_BOUNDARIES.has(event.type)) + 1;
  return [...reply.slice(0, start), ...reply.slice(start).filter((event) => !isReplyEvent(event))];
}

/** `reply` without the drafts of a call its model never finished; a call that arrived keeps its own. */
function withoutLostDrafts(reply: readonly TurnEvent[]): TurnEvent[] {
  const arrived = new Set(
    reply.flatMap((event) => (event.type === 'tool' ? [event.tool.callId] : [])),
  );
  return reply.filter(
    (event) => event.type !== 'client_renderable_draft' || arrived.has(event.callId),
  );
}

/**
 * `reply` with only its first `released` characters of text: the text past them, and every
 * media and structured output that came after, are a draft the user never got.
 */
function cutReply(reply: readonly TurnEvent[], released: number): TurnEvent[] {
  const out: TurnEvent[] = [];
  let left = released;
  for (const event of reply) {
    if (!isReplyEvent(event)) out.push(event);
    else if (event.type !== 'text') {
      if (left > 0) out.push(event);
    } else if (left > 0) {
      const text = event.text.slice(0, left);
      left -= text.length;
      out.push(text === event.text ? event : { ...event, text });
    }
  }
  return out;
}

/**
 * `events` without the replies a retry threw away: each `attempt` drops the reply events
 * ({@linkcode isReplyEvent}) before it, back to the turn's start or its last `done`. A `stage` event
 * with `released` keeps only that much of the reply's text, and drops what followed it. A `resend`
 * whose reply was `retracted` drops the reply events of the call before it. Both
 * also drop the drafts of a call that never arrived (`client_renderable_draft`). Tool calls, a tool's
 * citations (those with a `callId`), thoughts and everything else stay, since they happened.
 */
export function keptReply(events: readonly TurnEvent[]): TurnEvent[] {
  const kept: TurnEvent[] = [];
  let turnStart = 0;
  for (const event of events) {
    if (event.type === 'attempt') {
      const before = kept.splice(turnStart);
      kept.push(...withoutLostDrafts(before).filter((each) => !isReplyEvent(each)));
    }
    if (event.type === 'stage' && event.released !== undefined) {
      kept.push(...cutReply(kept.splice(turnStart), event.released));
    }
    if (event.type === 'resend' && event.reply === 'retracted') {
      kept.push(...withoutLostDrafts(withoutLastCall(kept.splice(turnStart))));
    }
    kept.push(event);
    if (event.type === 'done') turnStart = kept.length;
  }
  return kept;
}
