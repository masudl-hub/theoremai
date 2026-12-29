import { z } from 'zod';
import { boundaryReader, detectEvent } from '../guardrails/detect-at.ts';
import { throwIfAborted } from '../guardrails/error.ts';
import type { GuardrailEvent } from '../guardrails/event-schemas.ts';
import { guardrailTurnEvent } from '../guardrails/events.ts';
import { resolveGuardrailPolicy } from '../guardrails/policy.ts';
import { requestRefused, sanitizeHistory } from '../guardrails/sanitize.ts';
import type { GuardrailHit, Provenance } from '../guardrails/types.ts';
import type { SpanHandle } from '../observability/trace-span.ts';
import { guardrailAttributes } from './engine/turn-trace.ts';
import { hookFailed } from './hook-failure.ts';
import { type JsonObject, jsonObjectSchema, jsonValueSchema } from './json.ts';
import type { TurnStop } from './stop.ts';
import { type AskResponse, askResponseSchema } from './tools/ask/answers.ts';
import type { ModelToolResult, ToolFailure, ToolGate } from './tools/types.ts';
import type {
  AwaitingUserInput,
  InjectedMessages,
  StageApplyWarning,
  ToolListChange,
  TurnEventOf,
} from './turn-events.ts';
import type { Profile, ToolId, TurnEvent, TurnHistoryMessage } from './types.ts';
import { type UserPart, userPartSchema } from './user-parts.ts';
import { isRecord } from './util/record.ts';
import type { StageApplyWarningCode, TurnStage } from './vocabulary.ts';

export type { AwaitingUserInput, ToolGate };

/**
 * What a stage handler can ask for: inject messages, abort, deny a tool call, ask for
 * confirmation, mutate it, label it failed, have it wait for other calls in its step, end
 * the turn once its step's calls settle, replace the host's context the next step reads, or put
 * tools on the model's list and take them off it.
 */
export const STAGE_AFFORDANCES = [
  'inject',
  'abort',
  'deny',
  'confirm',
  'mutate',
  'labelFailed',
  'waitFor',
  'end',
  'context',
  'promote',
  'demote',
] as const;
/** One of {@linkcode STAGE_AFFORDANCES}. */
export type StageAffordance = (typeof STAGE_AFFORDANCES)[number];

/** Inject still needs the inject gate at apply time. Empty = observe only. */
export const STAGE_AFFORDANCE_MATRIX: Readonly<Record<TurnStage, readonly StageAffordance[]>> =
  Object.freeze({
    pre_turn: Object.freeze(['inject', 'abort', 'promote', 'demote'] as const),
    pre_tool: Object.freeze([
      'abort',
      'deny',
      'confirm',
      'mutate',
      'waitFor',
      'promote',
      'demote',
    ] as const),
    post_tool: Object.freeze([
      'inject',
      'abort',
      'deny',
      'mutate',
      'labelFailed',
      'end',
      'promote',
      'demote',
    ] as const),
    post_step: Object.freeze(['context', 'promote', 'demote'] as const),
    before_end: Object.freeze(['inject', 'abort', 'promote', 'demote'] as const),
    post_turn: Object.freeze([] as const),
  });

const STAGE_RESULT_KEYS = new Set<string>([
  ...STAGE_AFFORDANCES,
  'injectId',
  'injects',
  'released',
]);

/** A call the model made in this step, as the host was shown it. */
export interface StepCall {
  callId: string;
  tool: string;
  input: unknown;
}

/**
 * A call in a step whose calls have all settled: `completed` when it ran to its output, `failed`
 * when it ended in a failure (it threw, was denied, or the kernel refused it before its tool had
 * it).
 */
export interface SettledStepCall extends StepCall {
  outcome: 'completed' | 'failed';
}

/** How far a call got when `post_tool` reads it; see {@linkcode StageCallBag.reached}. */
export type PostToolReached = 'tool' | 'early_failure';

export type StageCallBag = {
  callId?: string;
  tool?: string;
  /** The call's input. post_tool has it for a call refused before it ran too, input that failed its schema included. */
  input?: unknown;
  /** `pre_tool` in a turn's step: every call the model made in the step, in the order it made them. */
  stepCalls?: readonly StepCall[];
  /** `post_step`: every call the model made in the step, in the order it made them, each settled. */
  settledCalls?: readonly SettledStepCall[];
  /**
   * `pre_tool`: the user approved this call where it stopped, at its permission or a
   * confirmation. A sign-in is not an approval.
   */
  approved?: true;
  /**
   * `pre_tool`: what the turn had read from outside the host when the step began, the same
   * record `guardrails.taint` checks. A copy: changing it changes no check. Unset when it has
   * read nothing.
   */
  taint?: {
    readonly sources: readonly Readonly<Provenance>[];
    readonly suspicious: readonly Readonly<GuardrailHit>[];
  };
  callNotStarted?: boolean;
  /**
   * `post_tool`: how far the call got. `tool`: its tool's own checks had it (its schema, its
   * permission, `pre_tool`), and it may have run. `early_failure`: the kernel refused it before
   * any of them, so no tool ran: no tool takes its name, the tool is not allowed or not visible
   * this turn, the model filled host-only fields, its arguments or the turn's taint blocked it, the
   * kernel cannot run its tool, or the call store failed as the kernel looked the call up. Then `failure` names why, `callNotStarted` is true, and
   * `outputRaw`, `outputForModel` and `activityPast` are absent. No tool wrote its text, so the
   * failure guard does not read it, nor a `deny` or `mutate` on it.
   */
  reached?: PostToolReached;
  outputRaw?: unknown;
  /**
   * `post_tool`: the output as the model reads it, before it becomes text: `outputRaw` without
   * the fields its schema marks `exposeToModel: false`. Absent when the call failed or the tool
   * is hidden from the model.
   */
  outputForModel?: unknown;
  outputModel?: ModelToolResult;
  /** `post_tool`: the tool's past activity label, filled from the input and `outputRaw`. */
  activityPast?: string;
  /** `post_tool`: the tool's failed activity label, filled from the input. */
  activityFailed?: string;
  /**
   * `post_tool`: what the approval card says the call wants to do (the tool's `labels.request`,
   * filled from the input). Absent when the tool has no `request` label or a placeholder has no
   * value. It is there for a declined or refused call as much as for one that ran.
   */
  request?: string;
  failure?: ToolFailure;
  awaiting?: boolean;
  stop?: TurnStop;
  gate?: ToolGate;
  /**
   * `before_end` on text: the answer the model just wrote, before any guardrail verdict on it and
   * not yet in `history`. Its last step wrote no text when no message here carries any.
   */
  reply?: readonly TurnHistoryMessage[];
  /**
   * `before_end` on text: the tools the loop guard has closed (`tools.loopGuard.toolFailures`), so
   * the model cannot call them if the turn goes on. Unset when none is.
   */
  closedTools?: readonly ToolId[];
};

/** What a stage handler is given: the stage, the step, and what has happened so far. */
export interface StageContext extends StageCallBag {
  stage: TurnStage;
  /** 1-based provider step (text) or utterance cycle index (live). */
  step: number;
  history: readonly TurnHistoryMessage[];
  /** Opaque host slot — never traced or client-forwarded by the kernel. */
  host?: unknown;
}

/** One of the injects a stage handler returns in {@linkcode StageResult.injects}. */
export interface StageInject {
  /** Names this inject in the `stage` event that records it landing. */
  id: string;
  messages: TurnHistoryMessage[];
  /**
   * The app's own values for this inject, a JSON object. The `stage` event that records it landing
   * carries them, and so does each block the transcript makes from it. The model never reads them.
   */
  host?: JsonObject;
  /**
   * When this inject is the person's own message: its words and refs, which its `user-text` block
   * keeps. The words pass the same guardrails as the messages. The model never reads them.
   */
  userParts?: UserPart[];
  /**
   * When this inject is the person's answers to a card of questions: the answers, typed, which its
   * `user-text` block keeps. The messages hold them in words, as the model reads them.
   */
  answers?: AskResponse;
}

/** What a stage handler returns: what it asks the turn to do. */
export interface StageResult {
  inject?: TurnHistoryMessage[];
  /**
   * Names this `inject` in the `stage` event that records it landing. A blank or
   * non-string id refuses the inject whole.
   */
  injectId?: string;
  /**
   * Several injects, each under its own id, in place of `inject` and `injectId`. They land
   * together, in order, and the `stage` event names each one that landed. An entry with a blank
   * id, an id another entry has, or no usable message refuses them all. `released` is for all
   * of them.
   */
  injects?: StageInject[];
  /**
   * With `inject`, at `post_tool` or `before_end`: how many characters of the attempt's reply text,
   * as the turn gave it, the user already has. The rest is a draft they never got: it leaves the
   * turn's history and its reply when the inject lands, so the model answers everything afresh
   * after the part they have. Left out, they have all of it.
   */
  released?: number;
  /**
   * Every stage but `post_turn`: tools the model may call from its next step. Only a tool the turn
   * could load goes on its list (`loadTier: 'T2'`, among the turn's gated tools); any other id is
   * left out. It needs no `inject`, and holds for the rest of the turn or live call even when an
   * `inject` beside it does not land, or the call it ran for failed. An `abort` changes no list.
   */
  promote?: ToolId[];
  /**
   * Tools to take off the model's list, where and as `promote` puts them on it. Only a
   * `loadTier: 'T2'` tool comes off. A tool named in both lists comes off, also when two handlers
   * of one stage disagree. A text turn's calls already made in the step still run; a live call
   * refuses the tool at once. It is no ban: a loader or a later `promote` brings the tool back. To
   * refuse a call, use `deny`.
   */
  demote?: ToolId[];
  abort?: boolean | { reason?: string };
  /**
   * `pre_tool`: refuse the call. `post_tool`: replace the result with this failure.
   * `details`, a JSON object, become `failure.details`: the model reads them, and the guardrails
   * read them first. Details that are not a JSON object are a `deny_invalid` warning, and the call
   * is still refused, without details.
   */
  deny?: { code?: string; message?: string; details?: Record<string, unknown> };
  /** `pre_tool` only — request a confirm/permission gate. */
  confirm?: true | { summary?: string };
  /**
   * Rewrites what the call has at this stage.
   * - `pre_tool`: `{ input }` replaces the call input, which is validated again.
   * - `post_tool` on a completed call: `{ output }` replaces the raw output, which is validated
   *   again.
   * - `post_tool` on a failed call: `{ message, details }`, one or both. `message` replaces
   *   `failure.message`, a string that is not blank. `details` replaces `failure.details`, a JSON
   *   object. What you leave out stays, and so do the code and kind. To keep the old details,
   *   spread `ctx.failure.details` into the new ones. The model reads the new message and details,
   *   and the guardrails read them first.
   *
   * Any other key at a fire is a `mutate_invalid` warning, and nothing changes.
   */
  mutate?: StageMutate;
  /**
   * `post_tool` only: the call completed, but show its failed label (`activityFailed`) on the
   * terminal `tool` event. The result and the phase stay as they are.
   */
  labelFailed?: true;
  /**
   * `pre_tool` only: the call ids in `stepCalls` whose calls must settle before this call's body
   * starts. A call held for confirmation is held at once and does not wait.
   */
  waitFor?: string[];
  /**
   * `post_tool` on a text turn only: the turn ends once every call of this step has settled. The
   * model takes no further step, `before_end` does not run, and `done` stops as `completed`. The
   * reply is what the model wrote before its calls, possibly empty, and still passes its checks: a
   * refused reply is retried like any other, as a new step `end` no longer holds.
   */
  end?: true;
  /**
   * `post_step` only: the host's context from now on, in place of the one the turn opened with.
   * The `<turn_context from="server">` block in the turn's opening message is replaced where it
   * stands, so the next model step reads it; with no such block, it goes first in that message,
   * where the turn would have put it. It is read as `input.context.server` is: the profile's
   * `inputs.context` must take `server` and its `maxChars` holds, and the guardrails read it at
   * the `context` boundary, where a block refuses the turn. The host's request, and so what it
   * keeps of the turn, is unchanged.
   */
  context?: { server: unknown };
}

/** A failed call's new message, new details, or both. What it leaves out stays. */
export interface StageFailureRewrite {
  message?: string;
  details?: Record<string, unknown>;
}

/** A rewrite of a tool call's input, its output, or its failure's message and details. */
export type StageMutate = { input: unknown } | { output: unknown } | StageFailureRewrite;

/**
 * What `mutate` rewrites at one stage fire: a `pre_tool` call's `input`, a completed call's
 * `output`, or, as `details`, a failed call's `message` and `details`.
 */
export type StageMutateSubject = 'input' | 'output' | 'details';

/** A host function the turn calls at each stage. */
export type StageHandler = (
  ctx: StageContext,
) => StageResult | undefined | Promise<StageResult | undefined>;

/**
 * Where a joined handler keeps its parts.
 *
 * why: `Symbol.for`, so a handler joined by one copy of this module is read by another.
 */
const PARTS: unique symbol = Symbol.for('@theoremjs/agents:stageHandlerParts');

function handlerParts(handler: StageHandler): readonly StageHandler[] {
  return (handler as StageHandler & { [PARTS]?: readonly StageHandler[] })[PARTS] ?? [handler];
}

/**
 * One handler that asks `first`, then `second`, at each stage. A turn applies each result on its
 * own, so what both inject lands, `first`'s before `second`'s, and a mistake in one does not undo
 * the other. When `first` stops the turn (`abort`, `end`), `second` is not asked at that stage.
 * Called as a plain function, it gives the first result that asks for something.
 */
export function stageHandlersInOrder(first: StageHandler, second: StageHandler): StageHandler {
  const joined: StageHandler = async (ctx) => (await first(ctx)) ?? (await second(ctx));
  return Object.assign(joined, { [PARTS]: [...handlerParts(first), ...handlerParts(second)] });
}

export type { StageApplyWarning, StageApplyWarningCode };

/** A stage handler's result and the stage it came from, to be applied. */
export interface StageApplyInput {
  stage: TurnStage;
  result: unknown;
  injectAllowed: boolean;
  /**
   * The profile takes the host's context (`inputs.context` lists `server`). Without it, an inject
   * holding a message marked `from: 'server'` is dropped with an `inject_invalid_messages` warning.
   */
  hostContextAllowed?: boolean;
  injectWouldExceedMaxSteps?: boolean;
  /**
   * What `mutate` rewrites at this fire. Absent when there is nothing to rewrite (a call whose
   * output the kernel owns): `mutate` is then a `mutate_invalid` warning, never a silent no-op.
   */
  mutates?: StageMutateSubject;
  /** True on a text turn's tool step, the only place `end` has a turn to end. */
  endAllowed?: boolean;
}

export interface InjectUnit {
  id?: string;
  messages: TurnHistoryMessage[];
  /** {@linkcode StageInject.host}. */
  host?: JsonObject;
  /** {@linkcode StageInject.userParts}. */
  userParts?: UserPart[];
  /** {@linkcode StageInject.answers}. */
  answers?: AskResponse;
  /** {@linkcode StageResult.released}: the reply text the user has when this inject lands. */
  released?: number;
}

/** The tools a handler puts on the model's list and takes off it; no id is in both. */
export interface ToolListRequest {
  /** {@linkcode StageResult.promote}. */
  promote?: ToolId[];
  /** {@linkcode StageResult.demote}. */
  demote?: ToolId[];
}

/** The stages a tool call fires. */
export type ToolCallStage = Extract<TurnStage, 'pre_tool' | 'post_tool'>;

/** A tool list request with the call's stage that made it, as a saved call keeps it. */
export interface ToolCallListRequest extends ToolListRequest {
  stage: ToolCallStage;
}

/** What a {@linkcode ToolListRequest} changed, and what of it the turn could not do. */
export interface ToolListOutcome extends ToolListChange {
  warnings?: StageApplyWarning[];
}

/** A stage handler's result after validation: the parts the turn will act on. */
export interface StageApplyOutput extends ToolListRequest {
  inject?: InjectUnit;
  /** {@linkcode StageResult.injects}, in order. */
  injects?: InjectUnit[];
  abort?: boolean | { reason?: string };
  deny?: { code: string; message: string; details?: Record<string, unknown> };
  confirm?: { summary?: string };
  mutate?: StageMutate;
  labelFailed?: true;
  waitFor?: string[];
  end?: true;
  /** {@linkcode StageResult.context}: the host's package, not yet read against the profile. */
  context?: { server: unknown };
  warnings: StageApplyWarning[];
}

/** True when the affordance is physically allowed at `stage` (ignores inject gate). */
export function stageAllowsAffordance(stage: TurnStage, affordance: StageAffordance): boolean {
  return STAGE_AFFORDANCE_MATRIX[stage].includes(affordance);
}

function warn(
  warnings: StageApplyWarning[],
  code: StageApplyWarningCode,
  field: string,
  message: string,
): void {
  warnings.push({ code, field, message });
}

/** Drops unknown keys and rejects `role: 'tool'`; sanitizeHistory runs at the inject site. */
function coerceInjectMessage(
  item: unknown,
  warnings: StageApplyWarning[],
): TurnHistoryMessage | undefined {
  if (!isRecord(item)) {
    warn(warnings, 'inject_invalid_messages', 'inject', 'inject entry must be an object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return undefined;
  }
  if (item.role === 'tool') {
    warn(
      warnings,
      'inject_invalid_messages',
      'inject',
      'inject messages with role "tool" are rejected', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
    return undefined;
  }
  if (item.role !== 'user' && item.role !== 'assistant' && item.role !== 'system') {
    warn(
      warnings,
      'inject_invalid_messages',
      'inject',
      `inject role not allowed: ${String(item.role)}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
    return undefined;
  }

  const msg: TurnHistoryMessage = { role: item.role };

  if (item.content !== undefined) {
    if (typeof item.content !== 'string') {
      warn(
        warnings,
        'inject_invalid_messages',
        'inject',
        'inject content must be a string when present', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
      return undefined;
    }
    msg.content = item.content;
  }
  if (item.parts !== undefined) {
    if (!Array.isArray(item.parts)) {
      warn(
        warnings,
        'inject_invalid_messages',
        'inject',
        'inject parts must be an array when present', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
      return undefined;
    }
    msg.parts = item.parts as TurnHistoryMessage['parts'];
  }
  if (item.tool_calls !== undefined) {
    if (!Array.isArray(item.tool_calls)) {
      warn(
        warnings,
        'inject_invalid_messages',
        'inject',
        'inject tool_calls must be an array when present', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
      return undefined;
    }
    msg.tool_calls = item.tool_calls as TurnHistoryMessage['tool_calls'];
  }
  if (item.name !== undefined) {
    if (typeof item.name !== 'string') {
      warn(warnings, 'inject_invalid_messages', 'inject', 'inject name must be a string'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      return undefined;
    }
    msg.name = item.name;
  }
  if (item.metadata !== undefined) {
    if (!isRecord(item.metadata)) {
      warn(warnings, 'inject_invalid_messages', 'inject', 'inject metadata must be a plain object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      return undefined;
    }
    msg.metadata = { ...item.metadata };
  }
  if (item.from !== undefined) {
    if (item.from !== 'server') {
      warn(
        warnings,
        'inject_invalid_messages',
        'inject',
        'inject from must be "server" when present', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
      return undefined;
    }
    msg.from = item.from;
  }
  if (item.tool_call_id !== undefined) {
    warn(
      warnings,
      'inject_invalid_messages',
      'inject',
      'inject tool_call_id is rejected (not a tool-role message)', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }

  return msg;
}

function coerceHistoryMessages(
  raw: unknown,
  warnings: StageApplyWarning[],
): TurnHistoryMessage[] | undefined {
  if (!Array.isArray(raw)) {
    warn(
      warnings,
      'inject_invalid_messages',
      'inject',
      'inject must be an array of history messages', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
    return undefined;
  }
  const out: TurnHistoryMessage[] = [];
  for (const item of raw) {
    const msg = coerceInjectMessage(item, warnings);
    if (msg) out.push(msg);
  }
  return out.length > 0 ? out : undefined;
}

/** `released` as a count of characters; anything else is a warning, and the user has the whole reply. */
function injectReleased(raw: unknown, warnings: StageApplyWarning[]): number | undefined {
  if (raw === undefined) return undefined;
  if (typeof raw === 'number' && Number.isInteger(raw) && raw >= 0) return raw;
  warn(
    warnings,
    'inject_released_invalid',
    'released',
    'released must be a whole number of characters, 0 or more; ignored', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  return undefined;
}

/** The inject's messages under its id; an unusable id refuses the inject whole. */
function injectUnit(
  result: Record<string, unknown>,
  warnings: StageApplyWarning[],
): InjectUnit | undefined {
  const messages = coerceHistoryMessages(result.inject, warnings);
  if (!messages) return undefined;
  const released = injectReleased(result.released, warnings);
  const unit: InjectUnit = { messages, ...(released === undefined ? {} : { released }) };
  if (result.injectId === undefined) return unit;
  if (typeof result.injectId === 'string' && result.injectId.trim()) {
    return { id: result.injectId, ...unit };
  }
  warn(
    warnings,
    'inject_id_invalid',
    'injectId',
    'injectId must be a non-empty string; inject refused', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  return undefined;
}

/** One entry of `injects` as a unit; an entry that is not one is a warning and `undefined`. */
function namedInjectUnit(
  entry: unknown,
  taken: ReadonlySet<string>,
  warnings: StageApplyWarning[],
): (InjectUnit & { id: string }) | undefined {
  if (!isRecord(entry)) {
    warn(warnings, 'inject_invalid_messages', 'injects', 'injects entry must be an object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return undefined;
  }
  const { id } = entry;
  if (typeof id !== 'string' || !id.trim() || taken.has(id)) {
    warn(
      warnings,
      'inject_id_invalid',
      'injects',
      'each injects entry needs its own non-empty string id', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
    return undefined;
  }
  const messages = coerceHistoryMessages(entry.messages, warnings);
  if (!messages) return undefined;
  const parts = userPartsOf(entry.userParts, warnings);
  if (!parts) return undefined;
  const answers = answersOf(entry.answers, warnings);
  if (!answers) return undefined;
  if (entry.host === undefined) return { id, messages, ...parts, ...answers };
  const host = jsonObjectSchema.safeParse(entry.host);
  if (!host.success) {
    warn(warnings, 'inject_host_invalid', 'injects', 'an injects entry host must be a JSON object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return undefined;
  }
  return { id, messages, host: host.data, ...parts, ...answers };
}

/** An entry's `answers` as its unit keeps them; a warning and `undefined` when they are not answers. */
function answersOf(
  value: unknown,
  warnings: StageApplyWarning[],
): Pick<InjectUnit, 'answers'> | undefined {
  if (value === undefined) return {};
  const parsed = askResponseSchema.safeParse(value);
  if (parsed.success) return { answers: parsed.data };
  warn(
    warnings,
    'inject_answers_invalid',
    'injects',
    'an injects entry answers must be a response to a card of questions', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  return undefined;
}

/** An entry's `userParts` as its unit keeps them; a warning and `undefined` when they are not parts. */
function userPartsOf(
  value: unknown,
  warnings: StageApplyWarning[],
): Pick<InjectUnit, 'userParts'> | undefined {
  if (value === undefined) return {};
  const parsed = z.array(userPartSchema).safeParse(value);
  if (parsed.success) return { userParts: parsed.data };
  warn(
    warnings,
    'inject_user_parts_invalid',
    'injects',
    'an injects entry userParts must be text and ref parts', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  return undefined;
}

/** `injects` as units, the first carrying `released`; one unusable entry refuses them all. */
function namedInjectUnits(
  result: Record<string, unknown>,
  warnings: StageApplyWarning[],
): InjectUnit[] | undefined {
  if (!Array.isArray(result.injects)) {
    warn(warnings, 'inject_invalid_messages', 'injects', 'injects must be an array'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return undefined;
  }
  if (result.inject !== undefined || result.injectId !== undefined) {
    warn(
      warnings,
      'inject_invalid_messages',
      'injects',
      'injects with inject or injectId: pass one form; all refused', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
    return undefined;
  }
  const units: InjectUnit[] = [];
  const taken = new Set<string>();
  for (const entry of result.injects) {
    const unit = namedInjectUnit(entry, taken, warnings);
    if (!unit) return undefined;
    taken.add(unit.id);
    units.push(unit);
  }
  const [first, ...rest] = units;
  if (!first) return undefined;
  const released = injectReleased(result.released, warnings);
  return [{ ...first, ...(released === undefined ? {} : { released }) }, ...rest];
}

function applyInjectField(
  result: Record<string, unknown>,
  input: StageApplyInput,
  out: StageApplyOutput,
): void {
  const named = result.injects !== undefined;
  if (!named && (!('inject' in result) || result.inject === undefined)) {
    if (result.injectId !== undefined) {
      warn(out.warnings, 'inject_id_invalid', 'injectId', 'injectId without inject ignored'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    if (result.released !== undefined) {
      warn(out.warnings, 'inject_released_invalid', 'released', 'released without inject ignored'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    return;
  }
  const { stage, injectAllowed, injectWouldExceedMaxSteps } = input;
  if (!stageAllowsAffordance(stage, 'inject')) {
    warn(
      out.warnings,
      'affordance_not_allowed',
      'inject',
      `inject is not allowed at stage ${stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (!injectAllowed) {
    warn(
      out.warnings,
      'inject_not_allowed',
      'inject',
      'inject gate is closed for this profile/session', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (injectWouldExceedMaxSteps) {
    warn(
      out.warnings,
      'inject_rejected_max_steps',
      'inject',
      'inject rejected: another model step would exceed maxSteps', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (named) {
    const units = namedInjectUnits(result, out.warnings)?.filter((unit) =>
      hostContextTaken(unit, input, out.warnings),
    );
    if (units?.length) out.injects = units;
  } else {
    const unit = injectUnit(result, out.warnings);
    if (unit && hostContextTaken(unit, input, out.warnings)) out.inject = unit;
  }
}

/** False, with a warning, when `unit` holds the host's context and the profile takes none. */
function hostContextTaken(
  unit: InjectUnit,
  input: StageApplyInput,
  warnings: StageApplyWarning[],
): boolean {
  if (input.hostContextAllowed || !unit.messages.some((m) => m.from !== undefined)) return true;
  warn(
    warnings,
    'inject_invalid_messages',
    'inject',
    "inject from: 'server' needs a profile whose inputs.context takes server", // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  return false;
}

function applyAbortField(
  result: Record<string, unknown>,
  stage: TurnStage,
  out: StageApplyOutput,
): void {
  if (!('abort' in result) || result.abort === undefined) return;
  if (!stageAllowsAffordance(stage, 'abort')) {
    warn(out.warnings, 'affordance_not_allowed', 'abort', 'abort is not allowed at post_turn'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  } else if (result.abort === true) {
    out.abort = true;
  } else if (isRecord(result.abort)) {
    const reason =
      typeof result.abort.reason === 'string' && result.abort.reason.trim()
        ? result.abort.reason.trim()
        : undefined;
    out.abort = reason ? { reason } : true;
  } else if (result.abort !== false) {
    warn(out.warnings, 'abort_invalid', 'abort', 'abort must be boolean or { reason?: string }'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function applyDenyField(
  result: Record<string, unknown>,
  stage: TurnStage,
  out: StageApplyOutput,
): void {
  if (!('deny' in result) || result.deny === undefined) return;
  if (!stageAllowsAffordance(stage, 'deny')) {
    warn(out.warnings, 'affordance_not_allowed', 'deny', `deny is not allowed at stage ${stage}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  } else if (!isRecord(result.deny)) {
    warn(out.warnings, 'deny_invalid', 'deny', 'deny must be an object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  } else {
    const code =
      typeof result.deny.code === 'string' && result.deny.code.trim()
        ? result.deny.code.trim()
        : 'not_authorized';
    const message =
      typeof result.deny.message === 'string' && result.deny.message.trim()
        ? result.deny.message.trim()
        : 'Tool execution not authorized'; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    const details = result.deny.details;
    if (details === undefined) {
      out.deny = { code, message };
    } else if (isRecord(details) && jsonValueSchema.safeParse(details).success) {
      out.deny = { code, message, details };
    } else {
      // why: A refusal stands even when its details are bad; only the details are dropped.
      out.deny = { code, message };
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      warn(out.warnings, 'deny_invalid', 'deny', 'deny.details must be a JSON object');
    }
  }
}

function applyLabelFailedField(
  result: Record<string, unknown>,
  stage: TurnStage,
  out: StageApplyOutput,
): void {
  if (!('labelFailed' in result) || result.labelFailed === undefined) return;
  if (!stageAllowsAffordance(stage, 'labelFailed')) {
    warn(
      out.warnings,
      'affordance_not_allowed',
      'labelFailed',
      `labelFailed is not allowed at stage ${stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (result.labelFailed === true) {
    out.labelFailed = true;
  } else if (result.labelFailed !== false) {
    warn(out.warnings, 'label_failed_invalid', 'labelFailed', 'labelFailed must be true'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function applyConfirmField(
  result: Record<string, unknown>,
  stage: TurnStage,
  out: StageApplyOutput,
): void {
  if (!('confirm' in result) || result.confirm === undefined) return;
  if (!stageAllowsAffordance(stage, 'confirm')) {
    warn(
      out.warnings,
      'affordance_not_allowed',
      'confirm',
      `confirm is not allowed at stage ${stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (result.confirm === true) {
    out.confirm = {};
  } else if (isRecord(result.confirm)) {
    const summary =
      typeof result.confirm.summary === 'string' && result.confirm.summary.trim()
        ? result.confirm.summary.trim()
        : undefined;
    out.confirm = summary ? { summary } : {};
  } else {
    warn(
      out.warnings,
      'confirm_invalid',
      'confirm',
      'confirm must be true or { summary?: string }', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function applyWaitForField(
  result: Record<string, unknown>,
  stage: TurnStage,
  out: StageApplyOutput,
): void {
  if (!('waitFor' in result) || result.waitFor === undefined) return;
  if (!stageAllowsAffordance(stage, 'waitFor')) {
    warn(
      out.warnings,
      'affordance_not_allowed',
      'waitFor',
      `waitFor is not allowed at stage ${stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (
    !Array.isArray(result.waitFor) ||
    !result.waitFor.every((id): id is string => typeof id === 'string' && id.trim() !== '')
  ) {
    warn(
      out.warnings,
      'wait_for_invalid',
      'waitFor',
      'waitFor must be an array of call ids', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (result.waitFor.length > 0) {
    out.waitFor = [...new Set(result.waitFor)];
  }
}

function applyEndField(
  result: Record<string, unknown>,
  input: StageApplyInput,
  out: StageApplyOutput,
): void {
  if (!('end' in result) || result.end === undefined) return;
  if (!stageAllowsAffordance(input.stage, 'end')) {
    warn(
      out.warnings,
      'affordance_not_allowed',
      'end',
      `end is not allowed at stage ${input.stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (result.end !== true) {
    warn(out.warnings, 'end_invalid', 'end', 'end must be true'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  } else if (!input.endAllowed) {
    warn(
      out.warnings,
      'end_not_allowed',
      'end',
      "end is ignored outside a text turn's tool step", // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else {
    out.end = true;
  }
}

function applyContextField(
  result: Record<string, unknown>,
  input: StageApplyInput,
  out: StageApplyOutput,
): void {
  if (!('context' in result) || result.context === undefined) return;
  const { context } = result;
  if (!stageAllowsAffordance(input.stage, 'context')) {
    warn(
      out.warnings,
      'affordance_not_allowed',
      'context',
      `context is not allowed at stage ${input.stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else if (
    !isRecord(context) ||
    context.server === undefined ||
    Object.keys(context).some((key) => key !== 'server')
  ) {
    warn(
      out.warnings,
      'context_invalid',
      'context',
      'context must be { server }: the host replaces its own context only', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  } else {
    out.context = { server: context.server };
  }
}

/** `result[field]` as a list of tool ids; anything else is a warning, and changes no list. */
function toolListField(
  result: Record<string, unknown>,
  field: keyof ToolListRequest,
  stage: TurnStage,
  warnings: StageApplyWarning[],
): ToolId[] | undefined {
  const raw = result[field];
  if (raw === undefined) return undefined;
  if (!stageAllowsAffordance(stage, field)) {
    warn(
      warnings,
      'affordance_not_allowed',
      field,
      `${field} is not allowed at stage ${stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
    return undefined;
  }
  if (Array.isArray(raw) && raw.every((id) => typeof id === 'string' && id.trim() !== '')) {
    return raw;
  }
  warn(
    warnings,
    'tool_list_invalid',
    field,
    `${field} must be a list of tool ids; ignored`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  return undefined;
}

/** The lists of `requests` as one. An id any of them takes off is not put on; an empty list is left out. */
function joinToolLists(requests: readonly ToolListRequest[]): ToolListRequest {
  const demote = [...new Set(requests.flatMap((request) => request.demote ?? []))];
  const promote = [...new Set(requests.flatMap((request) => request.promote ?? []))].filter(
    (id) => !demote.includes(id),
  );
  return {
    ...(promote.length > 0 ? { promote } : {}),
    ...(demote.length > 0 ? { demote } : {}),
  };
}

function applyToolListFields(
  result: Record<string, unknown>,
  stage: TurnStage,
  out: StageApplyOutput,
): void {
  const promote = toolListField(result, 'promote', stage, out.warnings);
  const demote = toolListField(result, 'demote', stage, out.warnings);
  Object.assign(out, joinToolLists([{ promote, demote }]));
}

/** Why a `post_tool` fire takes only `subject`, for a warning that says so. */
const MUTATE_FIRE = { input: '', output: ': the call completed', details: ': the call failed' }; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)

/** A failed call's `mutate`, or a warning and nothing when either part is not what it must be. */
function failureRewrite(
  mutate: Record<string, unknown>,
  warnings: StageApplyWarning[],
): StageFailureRewrite | undefined {
  const { message, details } = mutate;
  if (message !== undefined && (typeof message !== 'string' || message.trim() === '')) {
    warn(warnings, 'mutate_invalid', 'mutate', 'mutate.message must be a string that is not blank'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return undefined;
  }
  if (details === undefined) return { message };
  if (!isRecord(details) || !jsonValueSchema.safeParse(details).success) {
    warn(warnings, 'mutate_invalid', 'mutate', 'mutate.details must be a JSON object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return undefined;
  }
  return { ...(message === undefined ? {} : { message }), details };
}

function applyMutateField(
  result: Record<string, unknown>,
  input: StageApplyInput,
  out: StageApplyOutput,
): void {
  const { stage } = input;
  if (!('mutate' in result) || result.mutate === undefined) return;
  if (!stageAllowsAffordance(stage, 'mutate')) {
    warn(
      out.warnings,
      'affordance_not_allowed',
      'mutate',
      `mutate is not allowed at stage ${stage}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
    return;
  }
  const subject = input.mutates;
  if (!subject) {
    warn(
      out.warnings,
      'mutate_invalid',
      'mutate',
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      `there is nothing to replace at this ${stage} fire`,
    );
    return;
  }
  const mutate = result.mutate;
  const given =
    isRecord(mutate) &&
    (mutate[subject] !== undefined || (subject === 'details' && mutate.message !== undefined));
  if (!given) {
    // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    const shape =
      subject === 'details' ? '{ message: string, details: { … } }' : `{ ${subject}: unknown }`;
    warn(
      out.warnings,
      'mutate_invalid',
      'mutate',
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      `mutate must be ${shape} at this ${stage} fire${MUTATE_FIRE[subject]}`,
    );
    return;
  }
  if (subject === 'details') {
    const rewrite = failureRewrite(mutate, out.warnings);
    if (rewrite) out.mutate = rewrite;
    return;
  }
  out.mutate = subject === 'input' ? { input: mutate.input } : { output: mutate.output };
}

/** Never throws: invalid fields become warnings and are dropped. */
export function applyStageResult(input: StageApplyInput): StageApplyOutput {
  const warnings: StageApplyWarning[] = [];
  const out: StageApplyOutput = { warnings };
  const { stage, result } = input;

  if (result == null) return out;
  if (!isRecord(result)) {
    warn(warnings, 'result_invalid', 'result', 'StageResult must be a plain object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return out;
  }

  for (const key of Object.keys(result)) {
    if (!STAGE_RESULT_KEYS.has(key)) {
      warn(warnings, 'unknown_field', key, `unknown StageResult field "${key}" ignored`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
  }

  applyInjectField(result, input, out);
  applyAbortField(result, stage, out);
  applyDenyField(result, stage, out);
  applyConfirmField(result, stage, out);
  applyMutateField(result, input, out);
  applyLabelFailedField(result, stage, out);
  applyWaitForField(result, stage, out);
  applyEndField(result, input, out);
  applyContextField(result, input, out);
  applyToolListFields(result, stage, out);

  if (out.deny && out.confirm) {
    warn(warnings, 'confirm_invalid', 'confirm', 'confirm ignored because deny is set'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    delete out.confirm;
  }

  return out;
}

/** What a `stage` event records beside the stage: the tool call, its gate, and any injected messages. */
export type StageEventExtra = {
  callId?: string;
  toolName?: string;
  callNotStarted?: boolean;
  awaiting?: boolean;
  gate?: ToolGate;
  stop?: TurnStop;
  injected?: InjectedMessages[];
  released?: number;
  contextReplaced?: true;
  tools?: ToolListChange;
};

/** Build a stream `stage` event. Unknown extra keys are not copied. */
export function stageEventFields(
  stage: TurnStage,
  extra?: Partial<StageEventExtra>,
): TurnEventOf<'stage'> {
  const event: TurnEventOf<'stage'> = { type: 'stage', stage };
  if (!extra) return event;
  if (extra.callId !== undefined) event.callId = extra.callId;
  if (extra.toolName !== undefined) event.toolName = extra.toolName;
  if (extra.callNotStarted !== undefined) event.callNotStarted = extra.callNotStarted;
  if (extra.awaiting !== undefined) event.awaiting = extra.awaiting;
  if (extra.gate !== undefined) event.gate = extra.gate;
  if (extra.stop !== undefined) event.stop = extra.stop;
  if (extra.injected !== undefined) event.injected = extra.injected;
  if (extra.released !== undefined) event.released = extra.released;
  if (extra.contextReplaced) event.contextReplaced = true;
  if (extra.tools !== undefined) event.tools = extra.tools;
  return event;
}

/**
 * The `stage` events that report a stage's `promote` and `demote`: what the turn could not do, then
 * what changed. Neither when there is nothing to report.
 */
export function toolListEvents(
  stage: TurnStage,
  outcome: ToolListOutcome,
  extra?: Pick<StageEventExtra, 'callId' | 'toolName'>,
): TurnEventOf<'stage'>[] {
  const { loaded, unloaded, warnings = [] } = outcome;
  return [
    ...(warnings.length > 0
      ? [{ ...stageEventFields(stage, extra), stageWarnings: warnings }]
      : []),
    ...(loaded.length > 0 || unloaded.length > 0
      ? [stageEventFields(stage, { ...extra, tools: { loaded, unloaded } })]
      : []),
  ];
}

/** A `promote` or `demote` the turn has no way to carry out, in the words of `why`. */
export function toolListNotApplied(field: keyof ToolListRequest, why: string): StageApplyWarning {
  return { code: 'tool_list_not_applied', field, message: `${field} is ignored: ${why}` }; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
}

export function injectMessages(units: readonly InjectUnit[]): TurnHistoryMessage[] {
  return units.flatMap((unit) => unit.messages);
}

/**
 * The `stage` event recording that `units` landed, naming the ones the host
 * named with the messages they put in the conversation, and the reply text the user has when they dropped a draft (`released`);
 * `undefined` when there is neither. Emit it where the messages land, never
 * before: an inject that never lands is never reported.
 */
export function injectedStageEvent(
  stage: TurnStage,
  units: readonly InjectUnit[],
  extra?: Pick<StageEventExtra, 'callId' | 'toolName' | 'released'>,
): TurnEventOf<'stage'> | undefined {
  const injected = units.flatMap((unit) =>
    unit.id === undefined
      ? []
      : [
          {
            id: unit.id,
            messages: unit.messages,
            ...(unit.host === undefined ? {} : { host: unit.host }),
            ...(unit.userParts === undefined ? {} : { userParts: unit.userParts }),
            ...(unit.answers === undefined ? {} : { answers: unit.answers }),
          },
        ],
  );
  if (injected.length === 0 && extra?.released === undefined) return undefined;
  return stageEventFields(stage, { ...extra, ...(injected.length > 0 ? { injected } : {}) });
}

export function injectWouldExceedMaxSteps(
  stepCount: number,
  maxSteps: number | undefined,
): boolean {
  if (maxSteps === undefined || maxSteps <= 0) return false;
  return stepCount >= maxSteps;
}

export interface RunStageArgs extends StageCallBag {
  stage: TurnStage;
  step: number;
  history: readonly TurnHistoryMessage[];
  /**
   * Handlers in call order. Later scalars win, `inject` lists concatenate. A
   * tool-local `preTool` result rides here as the first handler.
   */
  handlers: readonly StageHandler[];
  /** Profile guardrails — every inject site runs the untrusted sanitize path. */
  guardrails: Profile['guardrails'];
  /**
   * What a `block` at the `injected` boundary does: `refuse` ends the turn (a turn's request is
   * refused); `drop` sends none of the stage's injects and the run goes on (a live call).
   */
  injectBlock?: 'refuse' | 'drop';
  injectAllowed: boolean;
  /** {@linkcode StageApplyInput.hostContextAllowed}; absent, a marked inject is dropped. */
  hostContextAllowed?: boolean;
  injectWouldExceedMaxSteps?: boolean;
  mutates?: StageMutateSubject;
  endAllowed?: boolean;
  host?: unknown;
  signal?: AbortSignal;
  span?: SpanHandle;
}

/** Applied stage output: every handler's inject, in call order, sanitized. */
export interface RunStageOutput extends Omit<StageApplyOutput, 'inject'> {
  inject: InjectUnit[];
  /** At `pre_tool`, what a handler threw: the call fails with it, and no other handler runs. */
  crashed?: { error: unknown };
}

function appliedAffordance(applied: RunStageOutput, key: StageAffordance): boolean {
  return key === 'inject' ? applied.inject.length > 0 : Boolean(applied[key]);
}

/**
 * Merge per-handler applied outputs in call order. Later scalars win, `inject`
 * lists concatenate, `waitFor` ids and tool lists join, warnings accumulate. `deny` beats
 * `confirm`, and `demote` beats `promote`, across handlers exactly as they do within one return.
 */
function mergeApplied(parts: readonly StageApplyOutput[]): RunStageOutput {
  const out: RunStageOutput = { warnings: parts.flatMap((part) => part.warnings), inject: [] };
  for (const part of parts) {
    if (part.abort !== undefined) out.abort = part.abort;
    if (part.deny) out.deny = part.deny;
    if (part.confirm) out.confirm = part.confirm;
    if (part.mutate) out.mutate = part.mutate;
    if (part.labelFailed) out.labelFailed = true;
    if (part.waitFor) out.waitFor = [...new Set([...(out.waitFor ?? []), ...part.waitFor])];
    if (part.end) out.end = true;
    if (part.context) out.context = part.context;
    if (part.inject) out.inject.push(part.inject);
    if (part.injects) out.inject.push(...part.injects);
  }
  Object.assign(out, joinToolLists(parts));
  if (out.deny && out.confirm) {
    warn(out.warnings, 'confirm_invalid', 'confirm', 'confirm ignored because deny is set'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    delete out.confirm;
  }
  return out;
}

/**
 * Await each handler in order and apply its return on its own, so one handler's
 * junk is that handler's warning and cannot erase another's affordance. Each
 * handler gets its own shallow context; abort wins over any handler error. A
 * handler that throws adds nothing; at `pre_tool` it ends the run, since the
 * call cannot go on unapproved. The parts of a joined handler are asked in turn,
 * until one stops the turn.
 */
async function applyHandlers(
  handlers: readonly StageHandler[],
  ctx: StageContext,
  apply: Omit<StageApplyInput, 'result'>,
  signal?: AbortSignal,
): Promise<{ parts: StageApplyOutput[]; crashes: unknown[] }> {
  const parts: StageApplyOutput[] = [];
  const crashes: unknown[] = [];
  for (const handler of handlers) {
    for (const part of handlerParts(handler)) {
      let raw: unknown;
      try {
        raw = await part({ ...ctx });
      } catch (err) {
        throwIfAborted(signal);
        crashes.push(err);
        if (apply.stage === 'pre_tool') return { parts, crashes };
        continue;
      }
      throwIfAborted(signal);
      const applied = applyStageResult({ ...apply, result: raw });
      parts.push(applied);
      if (applied.abort !== undefined || applied.end) break;
    }
  }
  return { parts, crashes };
}

/** Stage events always emit, even with no handlers. */
export async function* runStage(args: RunStageArgs): AsyncGenerator<TurnEvent, RunStageOutput> {
  const {
    stage,
    step,
    history,
    handlers,
    guardrails,
    injectBlock,
    injectAllowed,
    hostContextAllowed,
    injectWouldExceedMaxSteps,
    mutates,
    endAllowed,
    host,
    signal,
    span,
    ...bag
  } = args;
  throwIfAborted(signal);

  // why: Stream stage events stay lean (no outputRaw/failure). Hosts read those on
  // StageContext via onStage; tool failures also ride tool events.
  yield stageEventFields(stage, {
    callId: bag.callId,
    toolName: bag.tool,
    callNotStarted: bag.callNotStarted,
    awaiting: bag.awaiting,
    gate: bag.gate,
    stop: bag.stop,
  });

  if (handlers.length === 0) {
    span?.event('theorem.stage', { stage, affordance: [] });
    return { warnings: [], inject: [] };
  }

  const ctx: StageContext = { stage, step, history, host, ...bag };
  const startedMs = span?.msSinceStart();
  const { parts, crashes } = await applyHandlers(
    handlers,
    ctx,
    {
      stage,
      injectAllowed,
      hostContextAllowed,
      injectWouldExceedMaxSteps,
      ...(mutates ? { mutates } : {}),
      endAllowed,
    },
    signal,
  );
  if (stage === 'pre_tool' && crashes.length > 0) {
    span?.event('theorem.stage', { stage, affordance: [] });
    return { warnings: [], inject: [], crashed: { error: crashes[0] } };
  }
  for (const err of crashes) {
    yield hookFailed('onStage', err, {
      stage,
      ...(bag.callId === undefined ? {} : { callId: bag.callId }),
      span,
    });
  }
  const applied = mergeApplied(parts);
  span?.event('theorem.stage', {
    stage,
    ...(startedMs === undefined ? {} : { hook_ms: span.msSinceStart() - startedMs }),
    affordance: STAGE_AFFORDANCES.filter((key) => appliedAffordance(applied, key)),
    ...(applied.warnings.length > 0 ? { warnings: applied.warnings.map((w) => w.code) } : {}),
  });

  if (applied.warnings.length > 0) {
    yield {
      ...stageEventFields(stage, { callId: bag.callId, toolName: bag.tool }),
      stageWarnings: applied.warnings,
    };
  }

  if (applied.inject.length === 0) return applied;
  return {
    ...applied,
    inject: yield* sanitizeInjects(applied.inject, guardrails, span, injectBlock),
  };
}

/**
 * The words of `parts` redacted as the message they are written into. Their own reader, so a find
 * the message already reports is not counted twice.
 */
function sanitizeParts(parts: readonly UserPart[], detect: Parameters<typeof boundaryReader>[1]) {
  const quiet = boundaryReader('injected', detect);
  return parts.map((part): UserPart => {
    if (part.type !== 'text') return part;
    const [read] = sanitizeHistory([{ role: 'user', content: part.text }], quiet);
    return { type: 'text', text: read?.content ?? '' };
  });
}

/**
 * `units` as the profile's guardrails let them into the conversation. What they find is reported
 * once, with the id of the first one blocked; a block refuses the turn, or with `onBlock: 'drop'`
 * lets none of them in.
 */
export function* sanitizeInjects(
  units: readonly InjectUnit[],
  guardrails: Profile['guardrails'],
  span?: SpanHandle,
  onBlock: 'refuse' | 'drop' = 'refuse',
): Generator<TurnEvent, InjectUnit[]> {
  const reader = boundaryReader('injected', resolveGuardrailPolicy(guardrails).detect);
  const detect = resolveGuardrailPolicy(guardrails).detect;
  let blocked: InjectUnit | undefined;
  const sanitized = units.map((unit) => {
    const messages = sanitizeHistory(unit.messages, reader);
    if (reader.found().action === 'block') blocked ??= unit;
    return {
      ...unit,
      messages,
      ...(unit.userParts === undefined ? {} : { userParts: sanitizeParts(unit.userParts, detect) }),
    };
  });
  const found = reader.found();
  const detected = detectEvent('injected', found);
  if (detected) {
    const event: GuardrailEvent =
      blocked?.id === undefined ? detected : { ...detected, injectId: blocked.id };
    span?.event('theorem.guardrail', guardrailAttributes(event));
    yield guardrailTurnEvent(event);
  }
  if (found.action === 'block') {
    if (onBlock === 'drop') return [];
    throw requestRefused('injected');
  }
  return sanitized;
}
