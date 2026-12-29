import type { z } from 'zod';
import type { TurnDestinations } from '../../guardrails/destinations.ts';
import type { ResolveHost } from '../../guardrails/network.ts';
import type { GuardrailHit, Provenance, TurnTaint } from '../../guardrails/types.ts';
import type { CredentialSource } from '../auth/credential-source.ts';
import type { OAuthEndpoints } from '../auth/types.ts';
import type {
  RemovedItem,
  RenderedItem,
  Source,
  ToolCallEdit,
  ToolCallEvent,
  ToolCallRequest,
  ToolFailure,
  ToolGate,
  ToolOutputPart,
  ToolOutputRefPart,
  ToolPhaseEvent,
  ToolWarning,
  TurnToolSnapshot,
  WireFunctionTool,
} from '../turn-events.ts';
import type {
  InteractionPart,
  ModelId,
  Profile,
  ProfileId,
  RunControls,
  ToolId,
  TurnInput,
  TurnRequest,
  TurnSpeech,
} from '../types.ts';
import type {
  AuthUnauthenticatedPolicy,
  HttpMethod,
  ToolAccess,
  ToolAuthType,
  ToolGateKind,
  ToolLoadTier,
  ToolPermission,
  ToolResumeCause,
} from '../vocabulary.ts';
import type { LabelName, LabelTemplate } from './activity-label.ts';
import type { ToolBackground, ToolBackgroundService } from './background.ts';
import type { ClientRenderable } from './client-renderable.ts';
import type { ToolCallCost } from './cost.ts';
import type { StatedToolFailure } from './failed.ts';
import type { ToolLive } from './live.ts';
import type { TurnCalls } from './loop-guard.ts';
import type { PageToolExecution, ToolExecutionCoordinator } from './operation.ts';
import type { UncheckedOutput } from './unchecked-output.ts';

export type {
  AuthUnauthenticatedPolicy,
  HttpMethod,
  ToolAccess,
  ToolAuthType,
  ToolCallEdit,
  ToolCallEvent,
  ToolCallRequest,
  ToolFailure,
  ToolGate,
  ToolPermission,
  ToolPhaseEvent,
  ToolWarning,
  TurnToolSnapshot,
  WireFunctionTool,
};

export interface ToolLabels {
  /**
   * Transcript text while a call runs, e.g. 'Saving {title} to your collection'. {path} reads the
   * call's input.
   */
  activity?: LabelTemplate;
  /**
   * What the transcript says once a call completes, e.g. 'Found {results.0.name}'. Each {path} is
   * filled from the call's input, then its output.
   */
  activityPast?: LabelTemplate;
  /**
   * What the transcript says when a call fails or the host labels it failed, e.g. 'Couldn't save
   * {title}'. Each {path} is filled from the call's input.
   */
  activityFailed?: LabelTemplate;
  /**
   * What the approval card says the agent wants to do, e.g. 'check the weather in {city}'. Each
   * {path} is filled from the call's input.
   */
  request?: LabelTemplate;
}

export interface ToolBase {
  /**
   * The tool's id, which profiles list in tools.allow (or a model's builtInTools) and the model
   * calls a custom tool by.
   */
  name: string;
  /** Tells the model what the tool does (custom tools only). */
  description: string;
  /** A label for grouping tools; nothing reads it yet. */
  category: string;
  /**
   * The turn paths this tool is offered on, where * means every path; a turn with no path gets only
   * * tools. Host profiles ignore it.
   */
  paths: string[];
  /**
   * When the tool becomes available to the model; host profiles, and live profiles with no t1Policy
   * or t2Loader, load every allowed tool at the start.
   */
  loadTier: ToolLoadTier;
  /** Whether the host must approve a call before it runs; the provider's own tools never ask. */
  permission: ToolPermission;
  /**
   * Transcript text for a call. {path} reads a value from the call. {results.0.name} reads a list
   * item. {path|text} shows the text when the value is unusable. {count hit|hits} shows a number
   * with the word for one or for any other number: '1 hit', '3 hits'. With no fallback, the label
   * is dropped. A label is one line, or a list read top to bottom: the first line that fits is
   * shown. A line fits when each {path} has a value and its condition holds, as in 'when status is
   * archived: archiving {title}'. Neighbouring lines that open with '+ ' show together, joined in
   * words. The last line of a list must always fit.
   */
  labels?: ToolLabels;
}

/**
 * A tool the provider runs. This is its entry in the tool list; the provider's
 * adapter declares it (`ProviderAdapter.builtins`) and owns how it is sent.
 */
export interface BuiltinToolDef extends ToolBase {
  /** How the tool runs. */
  type: 'builtin';
  /**
   * What the tool can change, which taint.afterRemoteRead holds or refuses calls by after a turn reads a
   * remote tool's result.
   */
  access: ToolAccess;
  /** The built-in tools a builtin tool cannot run beside. */
  conflictsWith?: string[];
}

/** How a held tool call resumes: approved, refused, or retried after sign-in. */
export interface InvokeToolResume {
  gateKind?: ToolGateKind;
  /**
   * `true` approves this call. An unchanged confirmation skips the tool's completed `preTool` check.
   * Permission and auth gates run `preTool` on resumption; edited arguments run it again.
   * `false` settles as a refusal with no body; omitted is a first attempt or an auth retry.
   */
  granted?: boolean;
  /**
   * For `granted: false`: `declined` (default) fails as `declined`; `abandoned` and `expired`
   * as `cancelled`.
   */
  cause?: ToolResumeCause;
  /**
   * The gate answered was a sign-in. Granted, the model reads `sign_in.done` before the call's
   * result; refused, the `sign_in.*` note for its cause. Both name the tool's `auth.service`.
   */
  signIn?: boolean;
  /** The user edited the arguments before approving; `from` is the model's proposed input. */
  edited?: { from: Record<string, unknown> };
}

/**
 * The page's own reason a call to a tool it answers failed. The host picks `code`; the call
 * settles as a handler's `ToolFailed` with kind `failed`, and `message` (or `code` when left
 * out) is what the model reads.
 */
export type PageFailure = { code: string; message?: string; details?: Record<string, unknown> };

/**
 * What the page did for a call to a tool it answers: its `output`, `failed` when it could not
 * do the call, `timedOut` when the relay stopped waiting for it, or `unanswered` when the page
 * has nothing that answers the tool.
 */
export type PageAnswer =
  | { output: unknown; failed?: undefined; timedOut?: undefined; unanswered?: undefined }
  | { failed: PageFailure; output?: undefined; timedOut?: undefined; unanswered?: undefined }
  | { timedOut: true; failed?: undefined; unanswered?: undefined }
  | { unanswered: true; failed?: undefined; timedOut?: undefined };

export interface ToolContext {
  profile: Profile;
  callId: string;
  readonly operationId: string;
  sessionPermissions?: string[];
  path?: string;
  signal?: AbortSignal;
  /**
   * The turn as it stood when the step began. `visible`: the tools a call in this step may use;
   * a tool loaded during the step is callable from the next one.
   */
  turn?: {
    step: number;
    taint?: TurnTaint;
    destinations?: TurnDestinations;
    visible?: readonly ToolId[];
    /** The step was offered no tools: it is the turn's last and must answer. */
    mustAnswer?: true;
    /** The model's calls this turn before this step, as the loop guard reads them (`tools.loopGuard`). */
    calls?: TurnCalls;
  };
  resume?: InvokeToolResume;
  credentials?: CredentialSource;
  /** The turn's `signInGate`: under 'fail', a call that would stop on a sign-in gate fails. */
  signInGate?: TurnRequest['signInGate'];
  resolveHost?: ResolveHost;
  /** The run's `labelName`: the host's name for a text value this call's labels show. */
  labelName?: LabelName;
  /** Sends this call's requests once their checks pass; the run's `fetch`. Default: the global `fetch`. */
  fetch?: typeof fetch;
  /** The run's `now`: the clock an HTTP tool's `timeoutMs` is read on. */
  now?: () => number;
  /** How long this call waits for a place in its tool's `limit`. Default: `briefly`. */
  limitWait?: LimitWait;
  /** Opaque application context from `TurnRequest.host` / `InvokeToolRequest.host`; the kernel never reads it. */
  host?: unknown;
  /** The page's answer to this call, for a tool with `answeredBy: 'page'`. */
  page?: PageAnswer;
  /**
   * The item of the reply this call draws, for a tool whose arguments are the person's
   * (`clientRenderable`): a handler that keeps what it draws knows a redraw by `replaces`.
   */
  renders?: RenderedItem;
  pageExecution?: PageToolExecution;
  /** W3C `traceparent` of this call's `execute_tool` span; parent a tool's own outbound spans on it. */
  traceparent?: string;
  /** Set for a function tool with `auth` once its credential resolved: requests carrying it. */
  signedInFetch?: SignedInFetch;
}

/** A request body is text; the method defaults to GET. */
export type SignedInRequest = { method?: string; headers?: Record<string, string>; body?: string };

/**
 * A guarded fetch that carries the call's credential to the URL's own origin and
 * nowhere else (not across a redirect, not to a host the OAuth token was not issued
 * for). A response that refuses the credential (401, or 403 `insufficient_scope`)
 * throws; the kernel turns it into a new sign-in or `sign_in.out_of_scope`.
 */
export type SignedInFetch = (url: string | URL, request?: SignedInRequest) => Promise<Response>;

/** What a streaming handler (an async generator function) yields; only `complete` is its output. */
export type ToolStreamEvent<TOut = unknown> =
  | { kind: 'progress'; data: unknown }
  /**
   * The next piece of what the tool is writing, for the host to preview. Each is read at the
   * tool's `tool_output` boundary first; the model never reads it, only `complete`'s output.
   */
  | { kind: 'draft'; text: string }
  /**
   * A step of the tool's work, as it starts and as it ends. `step` names one of the tool's
   * `steps`; `id` joins a step's start to its end, and is unique within the call.
   */
  | ToolStepEvent
  | { kind: 'warning'; warning: ToolWarning }
  | { kind: 'complete'; output: TOut };

/**
 * One step of a function tool's work, as its stream handler reports it: `running` with the step's
 * input when it starts, then `complete` with its output, or `error` with what went wrong.
 */
export type ToolStepEvent =
  | { kind: 'step'; id: string; step: string; status: 'running'; input: unknown }
  | { kind: 'step'; id: string; status: 'complete'; output: unknown }
  | { kind: 'step'; id: string; status: 'error'; failure: StatedToolFailure };

/**
 * A step a function tool's stream handler reports while it runs. Its labels word it as a tool's
 * word its call: `activity` from the step's input, `activityPast` from its input and output,
 * `activityFailed` from its input.
 */
export interface ToolStepDef {
  /** The step's input, checked when the step starts. */
  input: z.ZodType;
  /** The step's output, checked when the step completes. */
  output: z.ZodType;
  labels: Pick<ToolLabels, 'activity' | 'activityPast' | 'activityFailed'>;
}

export type SyncToolHandler<TIn, TOut> = (
  input: TIn,
  ctx: ToolContext,
) => TOut | UncheckedOutput | Promise<TOut | UncheckedOutput>;
export type StreamToolHandler<TIn, TOut> = (
  input: TIn,
  ctx: ToolContext,
) => AsyncGenerator<ToolStreamEvent<TOut>>;

export type ToolHandler<TIn, TOut> = SyncToolHandler<TIn, TOut> | StreamToolHandler<TIn, TOut>;

/**
 * `input` and `output` stay on each concrete tool so `TOut` is inferred from `output`, not
 * the handler's return type; moving them here silently breaks inference for stream handlers.
 */
export interface ToolHostHooks<TIn = unknown> {
  /**
   * The tool's arguments as a JSON Schema, sent to the model.
   */
  inputSchema: Record<string, unknown>;
  /**
   * The tool's result as a JSON Schema, which a function tool's stand-in result is built from.
   */
  outputSchema: Record<string, unknown>;
  /**
   * Runs before the host's pre_tool onStage. A throw fails the call, reported as hook_failed.
   *
   * @remarks Runs before the host's `pre_tool` `onStage`.
   */
  preTool?: (
    input: TIn,
    ctx: ToolContext,
  ) =>
    | import('../stages.ts').StageResult
    | undefined
    | Promise<import('../stages.ts').StageResult | undefined>;
  /** false: the model can call the tool but reads only `Completed.` (the tool.completed_hidden label); the person still sees the media it sends. */
  exposeToModel?: boolean;
  /**
   * false: the pictures, sounds and files this tool returns as bytes reach the model and the person
   * on this call only. The call's saved outcome keeps, in place of each, the tool.media_not_kept
   * line, so a call read again from it tells the model to call the tool again. Later turns do not
   * send the files again. A tool that sets it cannot set background, whose reply is read from the
   * saved outcome.
   *
   * @remarks Unset: the saved outcome keeps the bytes.
   */
  keepsMedia?: boolean;
  /**
   * Gives the model an after field on this tool: the tools called in the same step that must settle
   * before this call starts. The kernel removes the field before the tool, the stages or a gate
   * read the input. A name with no other call in the step fails the call wait_unknown.
   *
   * @remarks The model gets an `after` field: the tools in the same step that must settle before
   * this call starts.
   */
  after?: boolean;
  /**
   * When the model gets its reply while the body goes on. 'always': at the hand-off. { afterMs }:
   * once the body has run past this time. 'ask': at the hand-off if the model sets the background
   * argument. A turn with no background service runs the tool inline.
   *
   * @remarks When the model gets its reply. Unset is `never`: when the body ends. A turn without a
   * background service runs inline.
   */
  background?: ToolBackground;
  /** `inputSchema` with the `background` argument. The registry sets it on an `ask` tool. */
  askInputSchema?: Record<string, unknown>;
}

export interface ToolOutputHooks<TOut = unknown> {
  /**
   * The sources a result cites. One that fails sourceSchema, or a throw, is a sources_invalid
   * warning and is not cited.
   *
   * @remarks A source that fails `sourceSchema`, or a throw, is a `sources_invalid` warning and is
   * not cited.
   */
  sources?: (output: TOut) => Source[];
  /**
   * What one call cost, read from its output and recorded on the call's execute_tool span; it never
   * adds to the turn's tokens. A free call is estimated with usd 0. A throw, or a cost that is not
   * one of the three shapes, is a cost_invalid warning and records unknown.
   *
   * @remarks Gets the output `output` parsed, before the output guard and `post_tool`. Returns
   * `reported` (the service's answer stated the price), `estimated` (the price you declare; a free
   * call is `usd: 0`) or `unknown` (billed, amount not known). `usd` is 0 or more. A throw, or any
   * other value, is a `cost_invalid` warning and records `unknown`. A call that fails or is stopped
   * after it was sent is `unknown`; this is not called for it.
   * `usage` records what the service counted in its own unit; a bad one is the same warning.
   */
  cost?: (output: TOut) => ToolCallCost;
  /**
   * How the tool runs in a live call: whether the model waits for it, and how it takes each result.
   *
   * @remarks Live profiles only. Unset: `NON_BLOCKING`, and no `scheduling` is sent.
   */
  live?: ToolLive;
}

/**
 * One piece of media a tool's `media(output)` names. `{ url }` is a picture the kernel fetches for
 * the model to look at, also shown to the person with `sent: true`. `{ type, mimeType, uri }` is a
 * reference the person is shown through the app's own resolver; the model never reads it.
 */
export type ToolMediaEntry = { url: string; sent?: true } | ToolOutputRefPart;

/** For a tool whose response the builder does not write; a function tool returns its media itself as `parts`. */
export interface ToolMediaHooks<TOut = unknown> {
  /**
   * The media in the output: pictures the model should see, and references the person is shown.
   *
   * @remarks A `{ url }` entry is an https address of a picture the model should see. After the
   * result passes the output guard, the kernel fetches it through the profile's network policy,
   * without the tool's credentials, and hands the model the image as a part; one it cannot fetch is
   * an `images_unfetched` warning, never a failed call. `sent: true` also shows it to the person. A
   * `{ type, mimeType, uri }` entry is a reference: the person is shown it through the app's own
   * resolver, and the model never reads it.
   */
  media?: (output: TOut) => ToolMediaEntry[];
  /**
   * How many of the pictures `media` names the kernel fetches, how large, and how slowly.
   *
   * @remarks How many of the pictures `media` names the kernel fetches, how large, and how
   * slowly. Left out, there is no limit. References are not fetched, so they are not counted.
   */
  imageLimits?: ToolImageLimits;
}

/** Each limit left out is no limit. A picture past one is left out, not cut. */
export interface ToolImageLimits {
  /** The most pictures one call hands the model; the first ones named are kept. */
  count?: number;
  /** The largest picture fetched. */
  bytes?: number;
  /** The most one call hands the model in all. */
  totalBytes?: number;
  /** How long each picture may take. */
  timeoutMs?: number;
}

export interface FunctionToolDef<TIn = unknown, TOut = unknown>
  extends ToolBase,
    ToolHostHooks<TIn>,
    ToolOutputHooks<TOut> {
  /** How the tool runs. */
  type: 'function';
  /**
   * What the tool can change, which taint.afterRemoteRead holds or refuses calls by after a turn reads a
   * remote tool's result.
   *
   * @remarks A tool whose actions change different things picks each call's access. Plain, every call has this access. `{ values, of }`: `of` picks one call's access from
   * its input after the input schema checked it, and `values` lists every access `of` can pick. A
   * reader with no call in view takes the strongest of `values`. A call whose access cannot be
   * picked (input the schema refuses, `of` throws, or picks a value `values` leaves out) carries no
   * access, and every decision made on it takes the strongest.
   */
  access: ToolAccess | ToolAccessByInput<TIn>;
  /** The Zod schema for the tool's arguments, sent to the model and checked on every call. */
  input: z.ZodType<TIn>;
  /**
   * The Zod schema every result the tool returns must match; the kernel's own not-signed-in note is
   * not checked.
   */
  output: z.ZodType<TOut>;
  /**
   * Your function that runs the tool; it can also yield progress as it goes.
   *
   * @remarks Returns `output`'s type, or `uncheckedOutput(value)` for a value it cannot type.
   */
  handler: ToolHandler<TIn, NoInfer<TOut>>;
  /**
   * Who answers a call to a function tool. With page, the page the agent is on returns the
   * output, and the tool has no handler.
   *
   * @remarks `'page'`: the page the person is on answers the call, and the kernel supplies the
   * handler. `output` checks what the page sent.
   */
  answeredBy?: 'page';
  /**
   * The steps its stream handler reports, by name.
   *
   * @remarks Each step a handler yields (`{ kind: 'step' }`) names one of these. The kernel checks
   * the step's input and output against its schemas, words it with its labels, and sends it as the
   * call's `progress` `{ tool, event }`, where `event` is the step's own call event, as an agent
   * tool's steps are sent. `toolCallsOf` folds them into the call's `steps`.
   */
  steps?: Record<string, ToolStepDef>;
  /**
   * The fields of a call that are made for the person, such as a drawing the model writes or a
   * question the tool returns.
   *
   * @remarks `{ input }` names argument fields, `{ output }` names output fields. The person gets
   * them as a `client-renderable` block, with `tools.showData` on or off, and the `reply`
   * guardrails read them. Argument text arrives as the model writes it. A tool that names `input`
   * also takes a `replaces` number from the model: 0 for a new item, or the number of one from the
   * same reply to draw again in its place. Not for a tool that sets `background`.
   */
  clientRenderable?: ClientRenderable;
  /**
   * How the tool gets its credential.
   *
   * @remarks The service the handler acts on for the person. The kernel resolves the slot before
   * the handler runs (gating, refreshing, or telling the model as the policy says) and hands the
   * handler `ctx.signedInFetch`; the handler never sees the credential. A function of the call's
   * input picks the sign-in per call, for a tool that acts on whichever service the input names;
   * `undefined` from it means the call needs none.
   */
  auth?: ToolAuthConfig | ToolAuthFor<TIn>;
}

/** A tool's access chosen per call from the call's input; see `access` on a function, HTTP, or MCP tool. */
export interface ToolAccessByInput<TIn = unknown> {
  /** Every access a call can have; with no call in view, the tool's access is the strongest of them. */
  values: readonly [ToolAccess, ...ToolAccess[]];
  /** One call's access, from its input after the input schema checked it. */
  of: (input: TIn) => ToolAccess;
}

/** Picks a function tool's sign-in from the call's input; `undefined` when the call needs none. */
export type ToolAuthFor<TIn> = (input: TIn) => ToolAuthConfig | undefined;

/** How a tool that acts for the person signs in to the service; http, mcp, and function tools share it. */
export interface ToolAuthConfig {
  /** Which of the credentials the turn passes in this tool uses. */
  slot: string;
  /**
   * The kind of credential the tool expects, shown when a turn stops to ask for one; the header
   * follows the stored credential's own kind.
   */
  type: ToolAuthType;
  /**
   * The service the person signs in to, as they know it, named when a turn stops to ask for a
   * credential.
   *
   * @remarks The service the person signs in to, as they know it (e.g. "GitHub"); never blank.
   */
  service: string;
  /** The header the credential goes in; an API key's own headerName comes first. */
  headerName?: string;
  /** Text put before the credential in the header; an API key's own headerPrefix comes first. */
  headerPrefix?: string;
  /**
   * For a service that takes its API key in the URL: the query parameter the key goes in, in place
   * of a header.
   *
   * @remarks For a service that takes its API key in the URL (`?key=…`): the query parameter the
   * key goes in, in place of a header. Only an `api_key` tool sets it, with no `headerName` or
   * `headerPrefix`.
   */
  queryParam?: string;
  /**
   * What happens when the credential is missing, expired, can't be refreshed or is refused by the
   * service.
   */
  onUnauthenticated?: AuthUnauthenticatedPolicy;
  /**
   * Named on the auth gate for the host's OAuth flow, so it need not find them.
   *
   * @remarks Named on the auth gate for the host's OAuth flow.
   */
  preResolved?: Partial<OAuthEndpoints & { resource: string }>;
  /**
   * The OAuth scopes the tool needs, shown when a turn stops to ask for a credential. A service
   * asking for any other scope fails the call, with no new sign-in.
   */
  scopes?: string[];
  /** Your OAuth client id, kept for the host's sign-in flow; the kernel doesn't read it. */
  clientId?: string;
  /** Your OAuth redirect URI, kept for the host's sign-in flow; the kernel doesn't read it. */
  redirectUri?: string;
}

export interface HttpToolDef<TIn = unknown, TOut = unknown>
  extends ToolBase,
    ToolHostHooks<TIn>,
    ToolOutputHooks<TOut>,
    ToolMediaHooks<TOut> {
  /** How the tool runs. */
  type: 'http';
  /**
   * What the tool can change, which taint.afterRemoteRead holds or refuses calls by after a turn reads a
   * remote tool's result.
   *
   * @remarks A tool whose actions change different things picks each call's access. Plain, every call has this access. `{ values, of }`: `of` picks one call's access from
   * its input after the input schema checked it, and `values` lists every access `of` can pick. A
   * reader with no call in view takes the strongest of `values`. A call whose access cannot be
   * picked (input the schema refuses, `of` throws, or picks a value `values` leaves out) carries no
   * access, and every decision made on it takes the strongest.
   */
  access: ToolAccess | ToolAccessByInput<TIn>;
  /** The Zod schema for the tool's arguments, sent to the model and checked on every call. */
  input: z.ZodType<TIn>;
  /**
   * The Zod schema every result the tool returns must match; the kernel's own not-signed-in note is
   * not checked.
   */
  output: z.ZodType<TOut>;
  /**
   * The URL the tool calls, with {name} placeholders for mapping.pathParams; the scheme and host
   * must be written out.
   */
  endpoint: string;
  /** The HTTP method; every method but GET sends a JSON body. */
  method: HttpMethod;
  /** Headers sent with every request to the tool's own origin, never once a redirect leaves it. */
  headers?: Record<string, string>;
  /** How the tool gets its credential. */
  auth?: ToolAuthConfig;
  /** Where each argument goes in the request. */
  mapping?: {
    /** Arguments that fill the {name} placeholders in the endpoint. */
    pathParams?: string[];
    /** Arguments added to the query string. */
    queryParams?: string[];
    /**
     * The one argument sent as the whole JSON body; without it, a method other than GET sends every
     * argument the path and query leave unused.
     */
    bodyParam?: string;
  };
  /** The service's own limit for one key; the kernel keeps this tool's requests within it. */
  limit?: HttpToolLimit;
  /**
   * The most bytes of a response body an HTTP or MCP tool reads; past it the call fails with
   * response_too_large.
   *
   * @remarks The most of a response body the kernel reads; past it the call fails
   * `response_too_large`. Left out, there is no limit.
   */
  maxResponseBytes?: number;
  /**
   * How long the service may take to answer, its body read included. Past it the call fails timeout
   * and frees its place in the limit. No retry waits to or past that point.
   *
   * @remarks How long the service may take to answer, its body read included. Past it the call
   * fails `timeout` and frees its place in the limit. A retry whose wait would reach that
   * point is not made: the call fails on the last answer or error. Left out, a call waits as long as the
   * caller's signal lets it.
   */
  timeoutMs?: number;
}

/** The most requests a service takes from one key in a window. */
export interface HttpToolLimit {
  requests: number;
  windowMs: number;
}

/**
 * How long a call waits for a place in its tool's `limit`: `briefly`, the five seconds a retry
 * may wait, then it fails as rate_limit; `until_room`, until a place opens or its signal stops it.
 */
export type LimitWait = 'briefly' | 'until_room';

export interface McpToolDef<TIn = unknown, TOut = unknown>
  extends ToolBase,
    ToolHostHooks<TIn>,
    ToolOutputHooks<TOut>,
    ToolMediaHooks<TOut> {
  /** How the tool runs. */
  type: 'mcp';
  /**
   * What the tool can change, which taint.afterRemoteRead holds or refuses calls by after a turn reads a
   * remote tool's result.
   *
   * @remarks A tool whose actions change different things picks each call's access. Plain, every call has this access. `{ values, of }`: `of` picks one call's access from
   * its input after the input schema checked it, and `values` lists every access `of` can pick. A
   * reader with no call in view takes the strongest of `values`. A call whose access cannot be
   * picked (input the schema refuses, `of` throws, or picks a value `values` leaves out) carries no
   * access, and every decision made on it takes the strongest.
   */
  access: ToolAccess | ToolAccessByInput<TIn>;
  /** The Zod schema for the tool's arguments, sent to the model and checked on every call. */
  input: z.ZodType<TIn>;
  /**
   * The Zod schema every result the tool returns must match; the kernel's own not-signed-in note is
   * not checked.
   */
  output: z.ZodType<TOut>;
  /** The MCP server's URL. */
  serverUrl: string;
  /** The tool's name on the MCP server. */
  mcpToolName: string;
  /** Headers sent with every request to the tool's own origin, never once a redirect leaves it. */
  headers?: Record<string, string>;
  /** How the tool gets its credential. */
  auth?: ToolAuthConfig;
  /**
   * The most bytes of a response body an HTTP or MCP tool reads; past it the call fails with
   * response_too_large.
   *
   * @remarks The most of a response body the kernel reads; past it the call fails
   * `response_too_large`. Left out, there is no limit.
   */
  maxResponseBytes?: number;
  /**
   * How long and how many of an MCP tool's server sessions the kernel keeps.
   *
   * @remarks How long and how many of this tool's server sessions the kernel keeps. Left out, there
   * is no limit.
   */
  session?: McpSessionLimits;
}

/** The sessions an MCP tool keeps: each field left out is no limit. */
export interface McpSessionLimits {
  /** How long a session may sit unused before the next call opens a new one, in milliseconds. */
  idleMs?: number;
  /** The most sessions the tool keeps open; past it the least recently used is dropped. */
  max?: number;
}

/**
 * What an agent tool call carries: the text, and whatever else the called
 * profile's `inputs` declares. `speech` is for a speech profile.
 */
export interface AgentToolInput extends Pick<TurnInput, 'options' | 'attachments' | 'voice'> {
  text: string;
  speech?: TurnSpeech;
}

/** What an agent tool returns: the called agent's reply. Media rides as `parts`, citations as `sources`. */
export interface AgentToolOutput {
  /** The reply's text; absent when the reply is `structured`, whose text is the same JSON. */
  text?: string;
  structured?: unknown;
  /** Items the called profile's item rules removed from `structured`, each with why. */
  removed?: RemovedItem[];
  /** The media the called agent made, each `sent`: the person is shown it, as a top-level agent's own. */
  parts?: ToolOutputPart[];
  /** What the called agent cited; the caller's turn cites them too. */
  sources?: Source[];
}

/** A channel of an agent tool's input: one the called profile's `inputs` declares, or `speech` on a speech profile. */
export type AgentToolChannel = 'attachments' | 'voice' | 'options' | 'speech';

/**
 * A tool whose call runs one turn of another registered agent. That agent is a
 * standalone profile; the tool is how another agent's model calls it. Its input
 * is what that profile's `inputs` declares; the host can reshape a call (`onAgentCall`).
 */
export interface AgentToolDef extends ToolBase {
  /** How the tool runs. */
  type: 'agent';
  /**
   * What the tool can change, which taint.afterRemoteRead holds or refuses calls by after a turn reads a
   * remote tool's result.
   */
  access: ToolAccess;
  /**
   * The profile this agent tool runs: text, image, or speech. Register it first. Nothing it calls
   * may stop on a gate.
   *
   * @remarks A text, image, or speech profile, registered before this tool. Nothing it can call may
   * gate.
   */
  profile: ProfileId;
  /**
   * How many times one turn of the calling agent may run this tool.
   *
   * @remarks Calls to this tool in one turn of its caller. Omit: only `maxSteps` bounds them.
   */
  maxCallsPerTurn?: number;
  /**
   * What the calling model reads on a field of an agent tool input, such as text. A field the
   * profile does not take is refused when the tool registers.
   *
   * @remarks What the calling model reads on a field of the tool's input, by field. A field the
   * profile does not take is refused.
   */
  fieldText?: Partial<Record<keyof AgentToolInput, string>>;
  /**
   * Fields on an agent tool that only the host reads. The calling model fills them, or the host
   * does when a field is marked exposeToModel: false. onAgentCall gets them as hostInput and turns
   * them into what the agent is sent; the agent never sees them. A name the input already has is
   * refused when the tool registers.
   *
   * @remarks Fields only the host reads. The calling model fills them, or the host when a field is
   * marked `exposeToModel: false`. `onAgentCall` gets them as `hostInput` and turns them into the
   * agent's input; they are never sent to the agent. A name the input already has is refused, and a
   * call without the hook is a config error.
   */
  hostFields?: Record<string, z.ZodType>;
  /**
   * Channels the called profile takes that the calling model cannot fill on an agent tool; only
   * onAgentCall sends them. A channel the profile does not take is refused when the tool registers.
   *
   * @remarks Channels the profile takes that the calling model can't fill; only `onAgentCall` sends
   * them.
   */
  hostOnly?: AgentToolChannel[];
  /** Runs before the host's pre_tool onStage. A throw fails the call, reported as hook_failed. */
  preTool?: ToolHostHooks<AgentToolInput>['preTool'];
  /**
   * Gives the model an after field on this tool: the tools called in the same step that must settle
   * before this call starts. The kernel removes the field before the tool, the stages or a gate
   * read the input. A name with no other call in the step fails the call wait_unknown.
   */
  after?: ToolHostHooks<AgentToolInput>['after'];
  /**
   * When the model gets its reply while the body goes on. 'always': at the hand-off. { afterMs }:
   * once the body has run past this time. 'ask': at the hand-off if the model sets the background
   * argument. A turn with no background service runs the tool inline.
   */
  background?: ToolHostHooks<AgentToolInput>['background'];
  /** false: the model can call the tool but reads only `Completed.` (the tool.completed_hidden label); the person still sees the media it sends. */
  exposeToModel?: boolean;
}

export interface RegisteredAgentTool
  extends AgentToolDef,
    ToolHostHooks<AgentToolInput>,
    Omit<ToolOutputHooks<AgentToolOutput>, 'cost'> {
  /** The Zod schema for the tool's arguments, sent to the model and checked on every call. */
  input: z.ZodType<AgentToolInput>;
  /**
   * The Zod schema every result the tool returns must match; the kernel's own not-signed-in note is
   * not checked.
   */
  output: z.ZodType<AgentToolOutput>;
}

/** An agent tool call, as the host's `onAgentCall` sees it before the agent runs. */
export interface AgentCall {
  /** The agent tool's name. */
  tool: string;
  callId: string;
  /** The agent the tool runs. */
  profile: ProfileId;
  input: AgentToolInput;
  /** What the model sent in the tool's `hostFields`; absent when the tool declares none. */
  hostInput?: Record<string, unknown>;
  /** The agent whose model made the call. */
  caller: ProfileId;
  /** 1 for a call from the host's own turn; one more for each agent tool it came through. */
  depth: number;
  /** The outermost request's `metadata`. */
  metadata?: Record<string, unknown>;
  signal?: AbortSignal;
}

/**
 * What the host sets on the called agent's turn. The kernel fixes its profile,
 * signal, trace parent, and hook. `provider` runs the turn; omit it to use the
 * caller's, which works only when both are on the same provider and protocol.
 * `host` is what the called agent's tools read as `ctx.host`; omit it and they
 * read none, because the caller's is not passed down. `path` is the path the
 * called agent's turn runs on; omit it and its turn has none, so it gets only
 * tools on every path (`'*'`). `options` fills the called profile's own
 * `identity.options`, for its `when` lines; the caller's are not passed down.
 */
export interface AgentCallRequest
  extends Partial<
    Pick<
      TurnRequest,
      | 'input'
      | 'speech'
      | 'effort'
      | 'builtInArgs'
      | 'metadata'
      | 'onStage'
      | 'conversationId'
      | 'host'
      | 'path'
      | 'options'
    >
  > {
  model?: ModelId;
  provider?: import('../protocols/runtime.ts').ProviderHostOptions;
}

/** Return nothing to run the agent on what the model sent; `refuse` is read back to the model. */
export type AgentCallHook = (
  call: AgentCall,
) =>
  | AgentCallRequest
  | { refuse: string }
  | undefined
  | Promise<AgentCallRequest | { refuse: string } | undefined>;

/** A tool in a registry: builtin, function, HTTP, MCP, or agent. */
export type RegisteredTool<TIn = unknown, TOut = unknown> =
  | BuiltinToolDef
  | FunctionToolDef<TIn, TOut>
  | HttpToolDef<TIn, TOut>
  | McpToolDef<TIn, TOut>
  | RegisteredAgentTool;

/** A function tool as registered: it has a `handler`, or the page answers it. */
export type FunctionToolInput<TIn = unknown, TOut = unknown> = Omit<
  FunctionToolDef<TIn, TOut>,
  'inputSchema' | 'outputSchema' | 'handler' | 'answeredBy'
> & {
  /** The Zod schema for the tool's arguments, sent to the model and checked on every call. */
  input: z.ZodType<TIn>;
  /**
   * The Zod schema every result the tool returns must match; the kernel's own not-signed-in note is
   * not checked.
   */
  output: z.ZodType<TOut>;
} & (
    | {
        /** Your function that runs the tool; it can also yield progress as it goes. */
        handler: ToolHandler<TIn, NoInfer<TOut>>;
        /**
         * Who answers a call to a function tool. With page, the page the agent is on returns the
         * output, and the tool has no handler.
         */
        answeredBy?: 'page';
      }
    | {
        /**
         * Who answers a call to a function tool. With page, the page the agent is on returns the
         * output, and the tool has no handler.
         */
        answeredBy: 'page';
        /** Your function that runs the tool; it can also yield progress as it goes. */
        handler?: undefined;
      }
  );

export type ToolDefinitionInput<TIn = unknown, TOut = unknown> =
  | BuiltinToolDef
  | FunctionToolInput<TIn, TOut>
  | (Omit<HttpToolDef<TIn, TOut>, 'inputSchema' | 'outputSchema'> & {
      /** The Zod schema for the tool's arguments, sent to the model and checked on every call. */
      input: z.ZodType<TIn>;
      /**
       * The Zod schema every result the tool returns must match; the kernel's own not-signed-in
       * note is not checked.
       */
      output: z.ZodType<TOut>;
    })
  | (Omit<McpToolDef<TIn, TOut>, 'inputSchema' | 'outputSchema'> & {
      /** The Zod schema for the tool's arguments, sent to the model and checked on every call. */
      input: z.ZodType<TIn>;
      /**
       * The Zod schema every result the tool returns must match; the kernel's own not-signed-in
       * note is not checked.
       */
      output: z.ZodType<TOut>;
    })
  | AgentToolDef;

export interface PromoteLoadedResult {
  promoted: ToolId[];
  /** The declarations of the promoted tools, as the model is sent them. */
  declared: WireFunctionTool[];
  failure?: ToolFailure;
}

/** What a tool's loader is told: the profile, the input, and the path. */
export interface ToolLoadContext {
  profile: Profile;
  input?: TurnInput;
  path?: string;
  sessionPermissions?: string[];
  /** Tool ids eligible this turn. */
  gated: ToolId[];
  /** Opaque application context from `TurnRequest.host`; the kernel never reads it. */
  host?: unknown;
}

/** Picks which allowed T2 tools to load at turn start. */
export type ToolPolicy = (ctx: ToolLoadContext) => ToolId[] | Promise<ToolId[]>;

/** A request to run a held tool call outside a turn. */
export interface InvokeToolRequest extends RunControls {
  execution?: ToolExecutionCoordinator;
  background?: ToolBackgroundService;
  /** invariant: Only the trusted host restores the kernel-issued identity from saved authority. */
  operationId?: string;
  profile: string;
  name: string;
  /**
   * The model call this invoke resumes; its events join the call its turn already announced.
   * Absent for the host's own call, which gets a fresh id and is announced first.
   */
  callId?: string;
  input: unknown;
  /** Input for `profile.tools.t1Policy` selection. */
  turnInput?: TurnInput;
  /** T2 tools already promoted, e.g. restored from pause metadata; the host must have run the loader. */
  promoted?: ToolId[];
  /** Builtins resolve from this model. */
  model?: string;
  /** Cloned before use so concurrent invokes do not share mutable visibility state. */
  snapshot?: TurnToolSnapshot;
  resume?: InvokeToolResume;
  sessionPermissions?: string[];
  credentials?: CredentialSource;
  resolveHost?: ResolveHost;
  /** The host's name for a text value the call's labels show, as a run's `labelName`. */
  labelName?: LabelName;
  /** Sends the call's requests once their checks pass. Default: the global `fetch`. */
  fetch?: typeof fetch;
  /** The clock an HTTP tool's `timeoutMs` is read on, as a run's `now`. Default: `performance.now`. */
  now?: () => number;
  /**
   * How long the call waits for a place in its tool's `limit`. Default: `briefly`. Work that
   * runs in the background may pass `until_room`, and stops the wait with its signal.
   */
  limitWait?: LimitWait;
  path?: string;
  /** Handed to the tool as `ctx.host`; the kernel never reads it. */
  host?: unknown;
  /** The page's answer, when this invoke answers a `page` gate. */
  page?: PageAnswer;
  pageExecution?: PageToolExecution;
  /** Receives `pre_tool` / `post_tool` only. */
  onStage?: import('../stages.ts').StageHandler;
  /** Runs an agent tool's turn; an agent tool needs it, or `onAgentCall` returning one. */
  provider?: import('../protocols/runtime.ts').ProviderHostOptions;
  /** As `TurnRequest.onAgentCall`, for an agent tool this invoke runs. */
  onAgentCall?: AgentCallHook;
}

/** One of the host's calls in a step. */
export interface InvokeToolStepCall {
  name: string;
  /**
   * The model's call this runs, already announced by its turn; absent for the host's own
   * call, which gets a fresh id and is announced by the step.
   */
  callId?: string;
  /** invariant: Only the trusted host restores the kernel-issued identity from saved authority. */
  operationId?: string;
  input: unknown;
}

/**
 * A request to run several calls outside a turn, as one step. Everything but the calls is
 * shared by all of them. A call that answers an approval or a page resumes on its own,
 * through `InvokeToolRequest`.
 */
export interface InvokeToolStepRequest
  extends Omit<InvokeToolRequest, 'name' | 'callId' | 'operationId' | 'input' | 'resume' | 'page'> {
  calls: InvokeToolStepCall[];
}

/** The tools a profile may use and how they load. */
export interface ProfileToolsSpec {
  /**
   * Your registered tools this agent may use; the provider's own tools go on the model's
   * builtInTools instead.
   *
   * @remarks Custom tools only; builtins live on `models.*.builtInTools`.
   */
  allow: ToolId[];
  /**
   * Your function that picks, at the start of each turn, which T2 tools to load up front; the rest
   * wait for tools.t2Loader. A throw loads none up front, reported as hook_failed.
   *
   * @remarks Returns ids already allowed with `loadTier: 'T2'` to load at turn start. On `type:
   * 'live'` it runs once, as the call opens.
   */
  t1Policy?: ToolPolicy;
  /**
   * The function tool that loads T2 tools. It must be in allow and return { loaded: ToolId[] }. One
   * forbidden id fails the load. Ids off the turn path are skipped. The tools it loads can be
   * called from the next step: a step's calls see the tools as they stood when the step began. On
   * a live call, once the model's reply ends, the socket reopens with the loaded tools and the call
   * so far, and the model reads the loader's result there.
   *
   * @remarks Must be in `allow`; completing with `{ loaded: string[] }` promotes those T2 ids. The
   * tools it loads can be called from the next step. On `type: 'live'` the reopen is a `reconnect`
   * span in the trace; the model and the user are told nothing of it.
   */
  t2Loader?: ToolId;
  /**
   * true: the calls of one step run side by side, and a call whose pre_tool answers waitFor starts
   * its body once those calls settle. Left out or false: they run one at a time, in the order the
   * model made them. A step is the calls the model makes together in a turn, or the calls a host
   * runs through invokeToolStep.
   *
   * @remarks `true`: a step's calls run side by side, each body starting once the calls its
   * `pre_tool` `waitFor` names have settled. Left out or `false`: one at a time, in the order the
   * model made them.
   */
  parallel?: boolean;
  /**
   * false: the people in the chat see each tool call as its labelled row only. What it ran with and
   * what it returned never reach them, an approval included: they approve the call by its
   * `labels.request`. What a tool makes for them (`clientRenderable`), such as a card of
   * questions, still reaches them. Left out or true: they can read both. Media a call sends them
   * stays either way.
   *
   * @remarks `false`: the server sends a page no tool call's input or output, and the interface says
   * so (`tools.showData`). Media a call sends the person, and references, still reach them.
   */
  showData?: boolean;
  /**
   * Stops a model that keeps sending calls that fail. Each refusal is a failed call the model reads,
   * with code same_call or tool_failing, and the tool never runs it. Left out, nothing is refused.
   *
   * @remarks Counts the model's calls in one turn; a host's own calls are never refused. Every kind
   * of failure counts, network and timeout too, and so does a refusal.
   */
  loopGuard?: ProfileLoopGuard;
}

/** What the loop guard refuses (`tools.loopGuard`). */
export interface ProfileLoopGuard {
  /**
   * true: a call that is the same tool with the same input as one that failed is refused until
   * another tool succeeds.
   *
   * @remarks Input is compared as JSON with its keys in order. Calls in one step are read against
   * the calls before the step.
   */
  sameCall?: boolean;
  /**
   * After a tool has failed in this many steps in a row it is closed: it leaves the model's tool
   * list, and a call to it is refused until the turn ends. A step fails when no call to the tool in
   * it succeeds. A step that does not call the tool does not count.
   *
   * @remarks A whole number, 1 or more. A live call's list stays as it is; the call is refused.
   */
  toolFailures?: number;
}

/** With no t1Policy or t2Loader, every allowed tool is declared at setup, as if T0. */
export interface LiveProfileToolsSpec {
  /**
   * Your registered tools this agent may use; the provider's own tools go on the model's
   * builtInTools instead.
   */
  allow: ToolId[];
  /**
   * Your function that picks, at the start of each turn, which T2 tools to load up front; the rest
   * wait for tools.t2Loader. A throw loads none up front, reported as hook_failed.
   *
   * @remarks Returns ids already allowed with `loadTier: 'T2'` to load at turn start. On `type:
   * 'live'` it runs once, as the call opens.
   */
  t1Policy?: ToolPolicy;
  /**
   * The function tool that loads T2 tools. It must be in allow and return { loaded: ToolId[] }. One
   * forbidden id fails the load. Ids off the turn path are skipped. The tools it loads can be
   * called from the next step: a step's calls see the tools as they stood when the step began. On
   * a live call, once the model's reply ends, the socket reopens with the loaded tools and the call
   * so far, and the model reads the loader's result there.
   *
   * @remarks Must be in `allow`; completing with `{ loaded: string[] }` promotes those T2 ids. The
   * tools it loads can be called from the next step. On `type: 'live'` the reopen is a `reconnect`
   * span in the trace; the model and the user are told nothing of it.
   */
  t2Loader?: ToolId;
  /**
   * true: the calls of one step run side by side, and a call whose pre_tool answers waitFor starts
   * its body once those calls settle. Left out or false: they run one at a time, in the order the
   * model made them. A step is the calls the model makes together in a turn, or the calls a host
   * runs through invokeToolStep.
   *
   * @remarks `true`: the calls of one model message, run as a step through `invokeToolStep`, run
   * side by side, each body starting once the calls its `pre_tool` `waitFor` names have settled.
   * Left out or `false`: one at a time, in the order the model made them.
   */
  parallel?: boolean;
  /**
   * Stops a model that keeps sending calls that fail. Each refusal is a failed call the model reads,
   * with code same_call or tool_failing, and the tool never runs it. Left out, nothing is refused.
   *
   * @remarks Counts the model's calls in one cycle of the call, as a turn counts them. Every kind
   * of failure counts, network and timeout too, and so does a refusal.
   */
  loopGuard?: ProfileLoopGuard;
}

/** Every id in `allow` is invokable with no visibility tiers and no path gating. */
export interface HostProfileToolsSpec {
  /**
   * Your registered tools this agent may use; the provider's own tools go on the model's
   * builtInTools instead.
   */
  allow: ToolId[];
  /**
   * true: the calls of one step run side by side, and a call whose pre_tool answers waitFor starts
   * its body once those calls settle. Left out or false: they run one at a time, in the order the
   * model made them. A step is the calls the model makes together in a turn, or the calls a host
   * runs through invokeToolStep.
   *
   * @remarks `true`: the calls of one `invokeToolStep` run side by side, each body starting once
   * the calls its `pre_tool` `waitFor` names have settled. Left out or `false`: one at a time, in
   * the order given.
   */
  parallel?: boolean;
}

/** Every transport returns this; one settlement projects, guards, and runs `post_tool`. */
export type ToolBodyOutcome =
  | {
      kind: 'ok';
      outputRaw: unknown;
      modelResult: ModelToolResult;
      /** The tool is not signed in, and `modelResult` is the kernel's own words saying so; `exposeToModel: false` does not hide them. */
      unauthenticated?: true;
    }
  | { kind: 'gated'; gate: ToolGate }
  | { kind: 'aborted'; aborted: true | { reason?: string } }
  | {
      kind: 'failed';
      failure: ToolFailure;
      callNotStarted: boolean;
      /** The host refused the call (`deny`), rather than it failing. */
      denied?: true;
    };

export interface ModelToolResult {
  finding: string;
  /** Lean JSON for model reasoning — must not carry media bytes. */
  data?: unknown;
  /** What the model reads beside the text, derived from `media` by `readParts`. Adapters wire these with the same fidelity as user input parts. */
  parts?: InteractionPart[];
  /** What the tool returned beside its output, as the person may be shown it: `sent` media and references. */
  media?: ToolOutputPart[];
  /** The tool is hidden (`exposeToModel: false`): the model read none of its output, `media` included. */
  hidden?: true;
  /**
   * Already fenced and redacted by `executeRegisteredTool`. When absent (a recorded result
   * formatted outside execution), `formatToolResult` guards the text itself under full detection.
   */
  modelText?: string;
  provenance?: Provenance;
  /** Directive signals found in the content; raises the turn's taint. */
  suspicious?: GuardrailHit[];
}
