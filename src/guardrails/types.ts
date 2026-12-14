// invariant: Must not import from `src/kernel/`: the kernel type-imports `ProfileGuardrailsSpec`, and that edge
// stays one-directional. Other modules under `src/guardrails/` may import kernel types.

import type { DetectSpec, ResolvedAllow, ResolvedDetect } from './detectors.ts';
import type { GivenUrls } from './egress-urls.ts';
import type { GuardrailEvent, GuardrailHit, Provenance } from './event-schemas.ts';
import type { LabelOverrides } from './labels.ts';
import type { OwnTools } from './tool-leak.ts';

export type { GuardrailEvent, GuardrailHit, Provenance };

/**
 * - `trusted` — author-time profile text (`identity.system`). Left verbatim: no
 *   injection or sensitive redaction, which would mangle the host's own instructions.
 * - `assembled` — host-built per turn (`req.system`). Interpolates retrieval and
 *   user data, so it is permeable and takes full detection.
 * - `untrusted` — user input, tool results, attachments, delegated agents.
 */
export const TRUST_LEVELS = ['trusted', 'assembled', 'untrusted'] as const;
/** One of {@linkcode TRUST_LEVELS}. */
export type TrustLevel = (typeof TRUST_LEVELS)[number];

/** The points a guardrail can run: input, history, system, attachments, tool calls, and results, output, thoughts, network, live audio, and traces. */
export const GUARDRAIL_STAGES = [
  'input',
  'history',
  'system',
  'attachment',
  'tool_call',
  'tool_result',
  'output_delta',
  'output_final',
  'thought',
  'network',
  'live_inbound',
  'live_outbound',
  'trace',
] as const;
/** One of {@linkcode GUARDRAIL_STAGES}. */
export type GuardrailStage = (typeof GUARDRAIL_STAGES)[number];

/** Does not decide what happens next; that is `blockedReply`. */
export const SEVERITIES = ['info', 'low', 'medium', 'high'] as const;
/** One of {@linkcode SEVERITIES}. */
export type Severity = (typeof SEVERITIES)[number];

/** What follows a blocked reply: the model rewrites it, or the user reads a refusal. */
export const BLOCKED_REPLY_ON_BLOCK = [
  /** The model reads why and rewrites the reply, up to maxRetries times; once retries run out, the reply is withheld and the turn ends with a safety error. Live never rewrites: it withholds at once. */
  'retry',
  /** The user sees the egress.refusal wording in place of the reply, and the turn ends. */
  'refuse',
] as const;
/** One of {@linkcode BLOCKED_REPLY_ON_BLOCK}. */
export type BlockedReplyOnBlock = (typeof BLOCKED_REPLY_ON_BLOCK)[number];

/** When a live reply's sound may play: once its words are checked, or as it arrives. */
export const LIVE_SPEECH_MODES = [
  /** Each piece of sound waits until the words it says pass the checks. A hit stops the reply before it is heard. */
  'after_check',
  /** Sound plays as it arrives; its words are still checked as they come. Speech is heard before it is read, and a hit ends the call, stopping the rest. */
  'as_it_arrives',
] as const;
/** One of {@linkcode LIVE_SPEECH_MODES}. */
export type LiveSpeechMode = (typeof LIVE_SPEECH_MODES)[number];

/** What happens once a detector blocks a reply. */
export interface BlockedReplySpec {
  /**
   * Whether the model gets to rewrite a reply a guardrail blocked, or the user gets a refusal in
   * its place.
   *
   * @remarks `retry` (the default) tells the model what blocked the reply and has it write another;
   * `refuse` sends the user the labels' `egress.refusal` in its place, or ends the part they
   * already have with `egress.refusal_cut`.
   */
  onBlock?: BlockedReplyOnBlock;
  /**
   * How many times the model may rewrite a blocked reply. Live ignores it.
   *
   * @remarks Under `retry`, how many times the model may rewrite a blocked reply (default 1). Once
   * they are spent the reply is withheld and the turn ends in a `safety` error.
   */
  maxRetries?: number;
}

/** {@linkcode BlockedReplySpec} with its defaults applied. */
export type ResolvedBlockedReply = Required<BlockedReplySpec>;

/**
 * A discriminated union so a new variant fails every unhandled `switch` at
 * compile time rather than falling through at runtime.
 */
export type Verdict =
  | { action: 'allow' }
  | { action: 'redact'; text: string; hits: GuardrailHit[] }
  | { action: 'flag'; hits: GuardrailHit[] }
  | {
      action: 'block';
      hits: GuardrailHit[];
      /**
       * Sent to the model on a repair turn when `blockedReply.onBlock` is `retry`.
       * With `refuse` the user reads the labels' `egress.refusal`.
       */
      rejection: string;
      /**
       * Why the check blocked, for the builder only: it reaches the host and the
       * trace (content-gated), never the model or a client (`forClient`).
       */
      errorInternal?: string;
    };

export const GUARDRAIL_ACTIONS = [
  'allow',
  'redact',
  'flag',
  'block',
] as const satisfies readonly Verdict['action'][];
/** One of {@linkcode GUARDRAIL_ACTIONS}. */
export type GuardrailAction = (typeof GUARDRAIL_ACTIONS)[number];

/**
 * `local` is host TypeScript the profile registered; `http` and `mcp` are remote
 * services whose bytes the host does not control. `delegated` is another agent
 * answering through the tool boundary — its output is model-generated prose that
 * reads as authoritative, which is why depth is tracked separately.
 */
export const TOOL_ORIGINS = ['local', 'builtin', 'http', 'mcp', 'delegated'] as const;
/** One of {@linkcode TOOL_ORIGINS}. */
export type ToolOrigin = (typeof TOOL_ORIGINS)[number];

/**
 * Once a turn has read attacker-influenceable bytes, a later tool call is a
 * confused-deputy risk: the content can ask the agent to act, and the agent has
 * authority the content does not. Sources are kept in order so a policy can reason
 * about depth as well as presence.
 */
export interface TurnTaint {
  sources: Provenance[];
  /**
   * Separates "read something remote" from "read something that tried to steer
   * me". The second is far rarer, so a gate keyed on it refuses far less
   * legitimate work.
   */
  suspicious: GuardrailHit[];
}

/**
 * Not a probability: there is no calibrated model behind it. `elevated` means one
 * directive signal alongside an external destination; `high` means the content
 * named a tool the model can call, or several signals agreed.
 */
export const ADVISORY_LEVELS = ['none', 'elevated', 'high'] as const;
/** One of {@linkcode ADVISORY_LEVELS}. */
export type AdvisoryLevel = (typeof ADVISORY_LEVELS)[number];

/** What happens to a tool call a taint guardrail catches on a turn that read untrusted content. */
export const TAINT_GATES = [
  /** The call runs; it is only logged. */
  'off',
  /** The call waits for the user to approve it; an approval runs it. */
  'confirm',
  /** The call is refused, and the model is told why. */
  'block',
] as const;
/** One of {@linkcode TAINT_GATES}. */
export type TaintGate = (typeof TAINT_GATES)[number];

/** What happens to each kind of tool that changes something, once the turn has read a remote tool's result. */
export interface TaintAccessGates {
  /** Tools whose access is `read-write`, and `destructive` ones when `destructive` is not set. */
  write?: TaintGate;
  /** Tools whose access is `destructive`. It may not be weaker than `write`. */
  destructive?: TaintGate;
}

/** A taint check's verdict, and what the approval card says when the profile asks the user first. */
export interface TaintVerdict {
  verdict: Verdict;
  /** Set when the profile holds the call for the user's answer. */
  confirm?: string;
}

/**
 * Enforcement is opt-in: every remote read is reported, but holding or refusing tool calls
 * changes what working agents may do, so the host declares which access levels
 * to gate rather than having the kernel guess.
 *
 * Only structural facts gate tool calls. Content signals from `tool-directives.ts` deliberately have no gate here. They
 * are pattern matches with no measured precision, and refusing a tool call on an
 * unpredictable signal makes an agent unreliable rather than safe — the failure is
 * invisible to the user and looks like the agent being stupid. Those signals
 * annotate the fence and raise telemetry; the model still gets to decide, and the
 * host still gets to see.
 */
export interface TaintGuardrailSpec {
  /**
   * What happens to a tool call that changes something, by the tool's access, once the turn has
   * read a remote tool's result. Read-only calls always run.
   *
   * @remarks Keyed by access rather than by tool name so the guardrail vocabulary stays independent
   * of the tool registry; the kernel maps a tool's declared access onto it.
   */
  afterRemoteRead?: TaintAccessGates;
  /**
   * What happens to a tool call, read-only ones too, that sends to an email address, a link's host
   * or a bank account number (IBAN) that only the running text of a remote tool's result named. One
   * the user, the system prompt, or a local tool gave passes, and so does one that is a whole field
   * of the result.
   */
  remoteDestination?: TaintGate;
}

/** Facts a check may read. Deliberately excludes the full profile. */
export interface GuardrailContext {
  stage: GuardrailStage;
  trust: TrustLevel;
  profileId: string;
  canary?: string;
  /**
   * The canary was in what the model was given besides the system prompt (its
   * input, the user's and tools' history): a reply repeating it is not a
   * leak. It still binds prompt echo.
   */
  canaryGiven?: boolean;
  /**
   * The private stretches of the system prompt as sent (`BoundSystem.private`),
   * while the `prompt_leak` detector reads somewhere: text repeating one is a
   * leak.
   */
  privateSystem?: readonly string[];
  role?: string;
  options?: Readonly<Record<string, string>>;
  /** Set on tool-shaped stages; absent for user and system text. */
  provenance?: Provenance;
  /**
   * Canonical absolute URLs in what the model was given this turn or session:
   * the system prompt, the user's input and history, and apart, tool results.
   * An image or link in the reply to any other URL can carry data to its
   * server. The kernel adds to them as the model is given more. Unset: none.
   */
  givenUrls?: GivenUrls;
  /** The names of the profile's tools and of their parameters, for `tool_leak`. Unset: none. */
  ownTools?: OwnTools;
  /** The profile's labels, so a rejection reads in the host's wording. */
  labels?: LabelOverrides;
}

/**
 * Structured output travels alongside text so a profile with `outputs.structured`
 * has it read by the detectors too.
 */
export interface OutboundPayload {
  /** Concatenated user-visible text for this attempt. */
  text: string;
  structured?: unknown;
}

/** Which hosts and networks a tool's requests may reach. */
export interface NetworkGuardrailSpec {
  /**
   * Lets tools reach localhost and private network addresses, for local development.
   *
   * @remarks Allows localhost, loopback, and private subnets (local dev and testing). Default
   * false.
   */
  allowPrivateNetworks?: boolean;
  /**
   * Hostnames tools may reach even when they resolve to a private address; public hosts don't need
   * listing. Names are resolved only when the host passes resolveHost.
   *
   * @remarks Hostnames or IP addresses permitted regardless of private subnet status.
   */
  allowedHosts?: string[];
  /**
   * The URL schemes tools may use.
   *
   * @remarks Allowed URL schemes. Defaults to `['https']`, or `['http', 'https']` when
   * `allowPrivateNetworks` is set.
   */
  allowedSchemes?: string[];
}

/** Optional daily turn quota consumed by host HTTP middleware. */
export interface QuotaGuardrailSpec {
  /**
   * Turns each client IP may run on this profile per UTC day, one at a time; counts live in the
   * process, and a loopback caller is not counted.
   */
  perDay: number;
}

/** The guardrails a profile turns on, each with its own settings. */
export interface ProfileGuardrailsSpec {
  /**
   * A daily turn limit. Your server enforces it with takeSlot.
   *
   * @remarks Omitted means quota enforcement is not configured.
   */
  quota?: QuotaGuardrailSpec;
  /**
   * What a guardrail does when a detector matches. One action covers every detector; an object sets
   * each detector (or one of your own) apart. Absent: each detector keeps its default action.
   *
   * @remarks What the kernel does when a detector finds a match, per boundary: one action for
   * everything, or a rule for the detectors it names. Anything left out keeps its default
   * (`DETECT_DEFAULTS`). A canary is bound into the system prompt while `canary_leak` is above
   * `ignore` somewhere; the note that binds it is the labels' `canary.bind_note` (the profile's
   * `labels` may replace it).
   *
   * @catalog guardrails.detect.* Your own detector, keyed with a dot: acme.codenames. No default action.
   */
  detect?: DetectSpec;
  /**
   * How a reply a guardrail blocked is handled: the model rewrites it, or the user gets a refusal,
   * and how many rewrites it gets.
   *
   * @remarks What happens once a reply is blocked. Left out, the model rewrites it once.
   */
  blockedReply?: BlockedReplySpec;
  /**
   * Whether a live call's reply is heard only after its words pass the checks, or as it arrives.
   *
   * @remarks `after_check` (the default) holds each piece of sound until the words it says are
   * checked, so a hit stops the reply before anyone hears it. `as_it_arrives` plays the sound as the
   * model sends it and checks the words as they come: a hit ends the call at once, whatever
   * `blockedReply.onBlock` says, and the sound already played was heard.
   */
  speech?: LiveSpeechMode;
  /** Addresses HTTP and MCP tools may reach. */
  network?: NetworkGuardrailSpec;
  /** Tool limits after a remote read. */
  taint?: TaintGuardrailSpec;
}

/** Pre-dispatch policy for structured state leaving a decision profile. */
export type DecisionDisclosureVerdict = Extract<Verdict, { action: 'allow' | 'block' }>;

export type DecisionDisclosureEnforcer = (
  state: unknown,
  context: {
    destination: string;
    profileId: string;
    model: string;
    questionIds: string[];
    /** The images the call sends with the state, by reference. Absent: none. */
    assets?: Record<string, { mimeType: 'image/png' | 'image/jpeg'; data: string }>;
  },
) => DecisionDisclosureVerdict | Promise<DecisionDisclosureVerdict>;

/**
 * Keeps the shared guardrail vocabulary structurally compatible while the
 * decision registry rejects every inherited field as inert in this release.
 */
export interface DecisionGuardrailsSpec extends Partial<ProfileGuardrailsSpec> {
  /** Your check on the state before a decision sends it to the model. */
  disclosure?: {
    /** Your function that allows or blocks the state before it is sent. */
    enforce: DecisionDisclosureEnforcer;
  };
}

/** The guardrail field names a `host` profile may set. */
export const HOST_GUARDRAIL_FIELDS = [
  'detect',
  'network',
] as const satisfies readonly (keyof ProfileGuardrailsSpec)[];

/** The guardrails that fire on the `invokeTool` path; the rest guard a model turn. */
export type HostGuardrailsSpec = Pick<
  ProfileGuardrailsSpec,
  (typeof HOST_GUARDRAIL_FIELDS)[number]
>;

/** A profile's guardrails after defaults are applied. */
export interface ResolvedGuardrailPolicy {
  /** Every detector's action at every boundary. */
  detect: ResolvedDetect;
  /** What `ungiven_images` and `ungiven_links` let through besides the given URLs. */
  allow: ResolvedAllow;
  blockedReply: ResolvedBlockedReply;
  /** When a live reply's sound plays. */
  speech: LiveSpeechMode;
  network?: NetworkGuardrailSpec;
  quota?: QuotaGuardrailSpec;
  taint?: TaintGuardrailSpec;
}
