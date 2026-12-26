import { scopeOf } from '../../../guardrails/detect-at.ts';
import {
  readReply,
  refusalAfter,
  replyAfter,
  standingBlock,
  TURN_REPLY,
} from '../../../guardrails/detect-reply.ts';
import { WITHHELD_REASON } from '../../../guardrails/egress.ts';
import type { GivenUrls } from '../../../guardrails/egress-urls.ts';
import { TheoremError, throwIfAborted, toErrorEvent } from '../../../guardrails/error.ts';
import { guardrailFromHits, guardrailTurnEvent } from '../../../guardrails/events.ts';
import { retryRejection } from '../../../guardrails/hints.ts';
import { labelText } from '../../../guardrails/labels.ts';
import { resolveGuardrailPolicy } from '../../../guardrails/policy.ts';
import { replyIsJudged } from '../../../guardrails/progressive-yield.ts';
import { sanitizeTurnRequest } from '../../../guardrails/sanitize.ts';
import type { OwnTools } from '../../../guardrails/tool-leak.ts';
import type {
  GuardrailHit,
  OutboundPayload,
  ResolvedGuardrailPolicy,
} from '../../../guardrails/types.ts';
import { ANSWER_TOOL, answersByTool } from '../../answer-tool.ts';
import { hookFailed } from '../../hook-failure.ts';
import { resolveInputParts } from '../../registry/ingress.ts';
import { turnFacts } from '../../registry/options.ts';
import { profileTurnOutputs } from '../../registry/profile-outputs.ts';
import { injectWouldExceedMaxSteps } from '../../stages.ts';
import { cutOffRepairs } from '../../stop.ts';
import type { BoundSystem } from '../../system-parts.ts';
import type {
  AttemptReason,
  Profile,
  ProfileItemKey,
  ProfileItemRule,
  ProfileOutputsSpec,
  ResolvedGeneration,
  TurnEvent,
  TurnEventOf,
  TurnModel,
  TurnRequest,
  TurnStop,
} from '../../types.ts';
import { findLast } from '../../util/find-last.ts';
import type { ItemFixForm } from '../repair.ts';
import { guardrailCheckAttributes } from '../turn-trace.ts';
import {
  collectItemFailures,
  collectValidationFailures,
  formatValidationFailures,
  type ItemFailure,
  type ValidationFailure,
  valueAt,
  withListAt,
} from './schema-validation.ts';
import { applyTurnStage } from './stages.ts';
import {
  type AttemptFlowState,
  appendUserInput,
  type PendingItemFix,
  recordStepEvent,
  type StepExecutionState,
} from './state.ts';
import { executeAttempt } from './steps.ts';
import { isWithheldOnBlock, shownToHost } from './stream.ts';

/** A turn whose final output the egress check blocked (withheld or replaced by policy copy). */
export const EGRESS_FILTERED_STOP = {
  kind: 'filtered',
  native: 'egress',
} as const satisfies TurnStop;

/** Reply text only: thoughts are not guarded output (`isGuardedOutput`). */
function collectAttemptText(events: TurnEvent[]): string {
  const parts: string[] = [];
  for (const event of events) {
    if (event.type === 'text' && event.text) {
      parts.push(event.text);
    }
  }
  return parts.join('');
}

// why: Structured output travels with the text so `outputs.structured` meets egress rather than passing unexamined.
function projectOutbound(events: TurnEvent[]): OutboundPayload {
  const structured = findLast(events, (e) => e.type === 'structured')?.structured;
  return {
    text: collectAttemptText(events),
    ...(structured !== undefined ? { structured } : {}),
  };
}

function buildRepairRequest(
  safe: TurnRequest,
  previousOutput: unknown,
  rejection: string,
  repairGuidance?: string,
): TurnRequest {
  return {
    ...safe,
    input: {
      ...safe.input,
      repair: {
        previousOutput:
          typeof previousOutput === 'string' ? previousOutput : JSON.stringify(previousOutput),
        rejection,
        guidance: repairGuidance,
      },
    },
  };
}

type EgressOutcome =
  | { action: 'pass' }
  | { action: 'refusal'; event: TurnEvent }
  | { action: 'retry'; nextRequest: TurnRequest }
  | { action: 'withhold'; event: TurnEvent };

/** What judges a reply, and what follows a block. */
type ReplyPolicy = Pick<ResolvedGuardrailPolicy, 'detect' | 'allow' | 'blockedReply'>;

/** The verdict on an attempt's reply, as `guardrails.detect` reads it whole. */
function evaluateEgressOutcome(args: {
  policy: ReplyPolicy;
  attemptEvents: TurnEvent[];
  /** Whether the stream withheld the reply from the host. */
  withheld: boolean;
  /** The reply text the stream's gate released (`StepExecutionState.released`). */
  released: string;
  /** The reply text the host already has: `released`, unless the attempt holds its text to the end. */
  shown: string;
  generation: ResolvedGeneration;
  request: TurnRequest;
  profile: Profile;
  canRetry: boolean;
  /** The leaks of what is the profile's own the stream stopped on: the reading of the whole reply must find them too. */
  promptLeaks?: GuardrailHit[];
  /** Every URL the model has been given this turn. */
  givenUrls: GivenUrls;
  /** Whether the model has been given the canary this turn. */
  canaryGiven: boolean;
  /** The private stretches of the system instruction (`BoundSystem.private`). */
  privateSystem: readonly string[];
  /** The names of the profile's tools and of their parameters. */
  ownTools?: OwnTools;
}): {
  outcome: EgressOutcome;
  guardrails: TurnEventOf<'guardrail'>[];
  /** The structured output with its matches replaced, when a detector replaced any. */
  structured?: unknown;
} {
  const { attemptEvents, request, profile, canRetry, promptLeaks } = args;
  const { detect, blockedReply } = args.policy;
  const written = projectOutbound(attemptEvents);
  const scope = scopeOf(args.policy, {
    canary: args.generation.canary,
    canaryGiven: args.canaryGiven,
    privateSystem: args.privateSystem,
    givenUrls: args.givenUrls,
    ...(args.ownTools ? { ownTools: args.ownTools } : {}),
    ...(profile.labels ? { labels: profile.labels } : {}),
  });
  const read = readReply(written, detect, {
    boundary: 'reply',
    ...(args.withheld ? { reportedTo: args.released.length } : {}),
    scope,
  });
  const { payload } = read;
  /** Text that takes the written reply's place, as the host receives it. */
  const replacement = (text: string): EgressOutcome => ({
    action: 'refusal',
    event: { type: 'text', text },
  });
  const stopped = standingBlock(read, promptLeaks);
  // why: A detector's block is reported by its own event, which names the boundary.
  const judged =
    stopped && stopped !== read.blocked
      ? guardrailFromHits('output_final', 'untrusted', stopped, 'block')
      : undefined;
  const guardrails = [...read.events.map(guardrailTurnEvent), ...(judged ? [judged] : [])];

  if (!stopped) {
    if (read.rewritten) {
      // why: Text the stream could not replace as it went: the reply goes out replaced, whole.
      return { outcome: replacement(replyAfter(args.shown, payload.text)), guardrails };
    }
    const replaced = payload.structured !== written.structured;
    return {
      outcome: { action: 'pass' },
      guardrails,
      ...(replaced ? { structured: payload.structured } : {}),
    };
  }

  if (blockedReply.onBlock === 'refuse') {
    return { outcome: replacement(refusalAfter(args.shown, profile.labels)), guardrails };
  }

  if (canRetry) {
    const nextRequest = buildRepairRequest(
      request,
      payload.text,
      retryRejection(stopped, detect, profile.labels),
      labelText('egress.default_repair_guidance', {}, profile.labels),
    );
    return { outcome: { action: 'retry', nextRequest }, guardrails };
  }

  return {
    outcome: {
      action: 'withhold',
      event: toErrorEvent(new TheoremError('safety', WITHHELD_REASON.egress)),
    },
    guardrails,
  };
}

/** Out of retries, the last attempt goes out as it is, carrying what still failed. */
type ValidationOutcome =
  | { action: 'pass'; failed?: ValidationFailure[] }
  | { action: 'retry'; nextRequest: TurnRequest };

async function evaluateValidationOutcome(args: {
  profile: Profile;
  validation: NonNullable<ProfileOutputsSpec['validation']>;
  generation: ResolvedGeneration;
  latestStructured: unknown;
  request: TurnRequest;
  canRetry: boolean;
  crashes: unknown[];
}): Promise<ValidationOutcome> {
  const { profile, validation, generation, latestStructured, request, canRetry, crashes } = args;
  if (latestStructured === undefined) {
    return { action: 'pass' };
  }
  const structured = generation.structured;
  if (!structured) {
    throw new TheoremError(
      'config',
      'outputs.validation requires outputs.structured with a JSON Schema', // labels-exempt: developer contract error
    );
  }
  const failures = await collectValidationFailures(
    structured.jsonSchema,
    latestStructured,
    validation.fields,
    turnFacts(profile, request),
    crashes,
  );
  if (failures.length === 0) return { action: 'pass' };
  if (!canRetry) return { action: 'pass', failed: failures };
  const nextRequest = buildRepairRequest(
    request,
    latestStructured,
    formatValidationFailures(failures),
  );
  return { action: 'retry', nextRequest };
}

function* yieldBufferedAttemptEvents(
  events: TurnEvent[],
  alreadyStreamedUserVisible: boolean,
  generation: ResolvedGeneration,
): Generator<TurnEvent> {
  for (const ev of events) {
    if (ev.type === 'tokens') {
      continue;
    }
    // why: Thoughts always streamed live; text and media did unless the attempt withheld them.
    if (ev.type === 'thought' || (alreadyStreamedUserVisible && isWithheldOnBlock(ev))) {
      continue;
    }
    // why: A held structured reply was judged whole; its drafts are the JSON before that check, so the `structured` event alone shows it.
    const shown = shownToHost(ev, { ...generation, stream: false });
    if (shown) yield shown;
  }
}

/**
 * Start the next attempt with the repair added. The turn is not resolved again:
 * the retry keeps attempt 1's canary, tools, and system prompt, and only the
 * repair prompt is new.
 */
function updateFlowForRetry(
  flow: AttemptFlowState,
  state: StepExecutionState,
  profile: Profile,
  nextReq: TurnRequest,
  reason: AttemptReason,
  form?: ItemFixForm,
): TurnEventOf<'attempt'> {
  flow.currentAttempt++;
  state.trace.attempt = flow.currentAttempt;
  state.trace.root.event('theorem.attempt.retry', { attempt: flow.currentAttempt, reason });
  flow.currentReq = nextReq;
  const safe = sanitizeTurnRequest(nextReq, profile);
  if (profile.type === 'text') {
    // why: The repair is the turn's next user message, and the retry reads this turn alone.
    state.turnOnly = true;
    const before = state.currentHistory.length;
    appendUserInput(
      state,
      resolveInputParts(profile, { ...safe, input: { repair: safe.input?.repair } }, form),
    );
    for (const message of state.currentHistory.slice(before)) quotesOwnReply(state, message);
  } else {
    // why: An image or speech call reads only its input: the repair replaces the prompt.
    const input = resolveInputParts(profile, safe, form);
    quotesOwnReply(state, input);
    flow.currentGen = { ...flow.currentGen, input };
  }
  const event: TurnEventOf<'attempt'> = { type: 'attempt', attempt: flow.currentAttempt, reason };
  state.allEmittedEvents.push(event);
  return event;
}

/**
 * A repair hands the stopped reply back, and the model wrote that reply. What
 * carries it gives the model nothing: a canary or a URL in it is still a leak
 * on the next attempt.
 */
function quotesOwnReply(state: StepExecutionState, carrier: object): void {
  state.canaryScanned.add(carrier);
  state.givenUrls.own.add(carrier);
}

/** Whether an attempt holds its reply text to its end: one validated and not streamed. */
function holdsVisible(profile: Profile, generation: ResolvedGeneration): boolean {
  return (
    !generation.summarize &&
    profileTurnOutputs(profile)?.validation !== undefined &&
    generation.stream === false
  );
}

async function* handleEgressGate(
  policy: ReplyPolicy,
  flow: AttemptFlowState,
  state: StepExecutionState,
  profile: Profile,
  privateSystem: readonly string[],
): AsyncGenerator<TurnEvent, 'continue' | 'terminal' | 'pass'> {
  const canRetry = flow.currentAttempt < policy.blockedReply.maxRetries;
  const checkStart = performance.now();
  const { outcome, guardrails, structured } = await evaluateEgressOutcome({
    policy,
    attemptEvents: state.attemptEvents,
    withheld: state.withheldVisible === true,
    released: state.released,
    shown: holdsVisible(profile, flow.currentGen) ? '' : state.released,
    generation: flow.currentGen,
    request: flow.currentReq,
    profile,
    canRetry,
    ...(state.promptLeaks ? { promptLeaks: state.promptLeaks } : {}),
    givenUrls: state.givenUrls,
    canaryGiven: state.canaryGiven,
    privateSystem,
    ...(state.ownTools ? { ownTools: state.ownTools } : {}),
  });

  state.trace.root.event(
    'theorem.guardrail',
    guardrailCheckAttributes(
      'egress',
      performance.now() - checkStart,
      guardrails.at(-1)?.guardrail,
      {
        stage: 'output_final',
        trust: 'untrusted',
      },
    ),
  );
  for (const guardrail of guardrails) {
    state.allEmittedEvents.push(guardrail);
    yield guardrail;
  }
  if (structured !== undefined) {
    // why: What validation reads and the host receives is the structured output as replaced.
    const held = findLast(state.attemptEvents, (event) => event.type === 'structured');
    if (held) state.attemptEvents[state.attemptEvents.indexOf(held)] = { ...held, structured };
  }

  if (outcome.action === 'refusal') {
    state.lastStop = EGRESS_FILTERED_STOP;
    state.allEmittedEvents.push(outcome.event);
    yield outcome.event;
    return 'terminal';
  }
  if (outcome.action === 'withhold') {
    state.lastStop = EGRESS_FILTERED_STOP;
    yield outcome.event;
    return 'terminal';
  }
  if (outcome.action === 'retry') {
    yield updateFlowForRetry(flow, state, profile, outcome.nextRequest, 'egress');
    return 'continue';
  }
  return 'pass';
}

/** Whether two JSON values are equal, whatever order their keys are in. */
function sameJson(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== 'object' || typeof b !== 'object' || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every(
      (key) =>
        Object.hasOwn(b, key) &&
        sameJson((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]),
    )
  );
}

/**
 * The list with its refused items rewritten; `undefined` when `rewritten` is neither shape. A list
 * as long as `list` is the whole list: the item at each refused index is its rewrite, unless it
 * is a copy of a kept item, and every kept item stays as it was, whatever the model wrote in its
 * place. The refused items alone hold no kept item and at least one rewrite for each refused
 * item: they fill the refused places in order, and any more follow the last of them.
 *
 * why: A model asked for the refused items may write the whole list again and reword the kept
 * ones; the request was for the refused items alone, so only those places are read. A split of
 * the refused items exactly as long as the list reads as a whole list too: only the piece at each
 * refused index is taken. A model may split one refused item in two. Fewer rewrites than refused
 * items are unread: a dropped item and two merged ones look alike, and a dropped one would go
 * unreported. A list longer than the original, with kept items, is a whole list that added to
 * them, never a split.
 */
function rewrittenList(
  list: unknown[],
  refused: number[],
  rewritten: unknown[],
): unknown[] | undefined {
  const kept = [...list.keys()].filter((index) => !refused.includes(index));
  const copiesKept = (item: unknown) => kept.some((index) => sameJson(item, list[index]));
  if (rewritten.length === list.length) {
    if (refused.some((index) => copiesKept(rewritten[index]))) return undefined;
    return list.map((item, index) => (refused.includes(index) ? rewritten[index] : item));
  }
  if (
    rewritten.length < refused.length ||
    (kept.length > 0 && rewritten.length > list.length) ||
    rewritten.some(copiesKept)
  ) {
    return undefined;
  }
  const last = Math.max(...refused);
  return list.flatMap((item, index) => {
    const place = refused.indexOf(index);
    if (place === -1) return [item];
    return index === last ? rewritten.slice(place) : [rewritten[place]];
  });
}

/** The key `key` gives `item`, or `undefined` when it gives no string or number; a throw goes into `crashes`. */
function keyOf(
  key: ProfileItemKey,
  item: unknown,
  crashes: unknown[],
): string | number | undefined {
  try {
    const value = key(item);
    return typeof value === 'string' || typeof value === 'number' ? value : undefined;
  } catch (error) {
    crashes.push(error);
    return undefined;
  }
}

/**
 * The list with each refused item replaced by the item of `rewritten` with its key, wherever that
 * sits, and each item with a key the list does not hold added at its end. An item of `rewritten`
 * with a kept item's key is ignored, and so is any after the first with one key. A key that two
 * items of the list share names neither. A refused item with no key, or none of `rewritten` with
 * its key, stays and is returned in `unread`.
 *
 * why: A model asked for the refused items may answer with the whole list in its own order, and
 * retype the kept items; a key says which item is which, where the length and order cannot.
 */
function keyedList(
  list: unknown[],
  refused: number[],
  rewritten: unknown[],
  key: ProfileItemKey,
  crashes: unknown[],
): { list: unknown[]; unread: number[] } {
  const given = list.map((item) => keyOf(key, item, crashes));
  const keys = given.map((itemKey) =>
    given.indexOf(itemKey) === given.lastIndexOf(itemKey) ? itemKey : undefined,
  );
  const byKey = new Map<string | number, unknown>();
  for (const item of rewritten) {
    const itemKey = keyOf(key, item, crashes);
    if (itemKey !== undefined && !byKey.has(itemKey)) byKey.set(itemKey, item);
  }
  const rewriteAt = (index: number) => {
    const itemKey = keys[index];
    return itemKey === undefined ? undefined : byKey.get(itemKey);
  };
  const next = list.map((item, index) =>
    refused.includes(index) && rewriteAt(index) !== undefined ? rewriteAt(index) : item,
  );
  const listed = new Set(given);
  const added = [...byKey].filter(([itemKey]) => !listed.has(itemKey)).map(([, item]) => item);
  return {
    list: [...next, ...added],
    unread: refused.filter((index) => rewriteAt(index) === undefined),
  };
}

/**
 * `fix.reply` with each refused item replaced by its rewrite. Only the refused lists are read from
 * `rewrite`. A list whose rule has a `key` is read by key (`keyedList`); any other by its shape
 * (`rewrittenList`). A refused item left without a rewrite stays as it was and is returned in
 * `unread`, as are all the refused items of a missing list, or of one of neither shape.
 *
 * why: The rewrite answers under the reply's whole schema, so a provider that enforces it may have
 * the model write the other fields, or a whole list, again; without a key, only the items tell the
 * shapes apart.
 */
function withRewrittenItems(
  fix: PendingItemFix,
  rewrite: unknown,
  rules: Record<string, ProfileItemRule> | undefined,
  crashes: unknown[],
): { reply: unknown; unread: ItemFailure[] } {
  let reply = fix.reply;
  const unread: ItemFailure[] = [];
  for (const path of new Set(fix.refused.map((failure) => failure.path))) {
    const list = valueAt(reply, path);
    const rewritten = valueAt(rewrite, path);
    const here = fix.refused.filter((failure) => failure.path === path);
    const refused = here.map(({ index }) => index);
    const key = rules?.[path]?.key;
    if (!Array.isArray(list) || !Array.isArray(rewritten)) {
      unread.push(...here);
      continue;
    }
    if (key) {
      const keyed = keyedList(list, refused, rewritten, key, crashes);
      unread.push(...here.filter(({ index }) => keyed.unread.includes(index)));
      reply = withListAt(reply, path, keyed.list);
      continue;
    }
    const next = rewrittenList(list, refused, rewritten);
    if (!next) {
      unread.push(...here);
      continue;
    }
    reply = withListAt(reply, path, next);
  }
  return { reply, unread };
}

/** `refused` with each item that got no readable rewrite saying so, beside its first reason. */
function markUnread(
  refused: ItemFailure[],
  unread: ItemFailure[],
  profile: Profile,
): ItemFailure[] {
  return refused.map((failure) => {
    const first = unread.find(
      ({ path, index }) => path === failure.path && index === failure.index,
    );
    if (!first) return failure;
    const message = labelText('repair.rewrite_unreadable', {}, profile.labels);
    // why: The check ran again on the unchanged item, perhaps after the rewrite's own tool calls; the first refusal is the one the rewrite was asked to answer.
    return { ...failure, reason: first.reason, cause: { kind: 'rewrite_unreadable', message } };
  });
}

/** `reply` without its refused items. */
function withoutItems(reply: unknown, refused: ItemFailure[]): unknown {
  let next = reply;
  for (const path of new Set(refused.map((failure) => failure.path))) {
    const list = valueAt(next, path);
    if (!Array.isArray(list)) continue;
    const gone = new Set(
      refused.filter((failure) => failure.path === path).map(({ index }) => index),
    );
    next = withListAt(
      next,
      path,
      list.filter((_, index) => !gone.has(index)),
    );
  }
  return next;
}

/**
 * `reply` without its refused items, then without each item the checks refuse in what is left,
 * until they refuse none. Each removal holds its own reason.
 *
 * why: An item can rest on one that was removed, such as a sentence that cites a removed claim;
 * the kept reply is one the checks pass whole. Each run removes at least one item, so it ends.
 */
async function settleItems(
  reply: unknown,
  refused: ItemFailure[],
  check: (kept: unknown) => Promise<ItemFailure[]>,
): Promise<{ reply: unknown; removed: ItemFailure[] }> {
  let kept = reply;
  const removed: ItemFailure[] = [];
  for (let gone = refused; gone.length > 0; gone = await check(kept)) {
    kept = withoutItems(kept, gone);
    removed.push(...gone);
  }
  return { reply: kept, removed };
}

/**
 * Makes `reply` the attempt's structured output, with what the item rules removed.
 *
 * why: The buffered text is the model's own JSON, which no longer matches; held text goes out as the reply that is kept, and streamed text is skipped at release as it always is.
 */
function holdReply(
  state: StepExecutionState,
  reply: unknown,
  removed: ItemFailure[],
  failed?: ValidationFailure[],
): void {
  const event: TurnEventOf<'structured'> = {
    type: 'structured',
    structured: reply,
    ...(removed.length
      ? {
          removed: removed.map(({ path, reason, item, cause }) => ({
            path,
            reason,
            item,
            ...(cause ? { cause } : {}),
          })),
        }
      : {}),
    ...(failed ? { failed } : {}),
  };
  state.attemptEvents = [
    ...state.attemptEvents.filter((held) => held.type !== 'structured' && held.type !== 'text'),
    { type: 'text', text: JSON.stringify(reply) },
    event,
  ];
}

/**
 * The next attempt rewrites only the refused items.
 *
 * why: It keeps the reply's schema, and asks for less in the repair alone: a changed answer tool or
 * response format would lose the provider's prompt cache.
 */
function startItemFix(args: {
  flow: AttemptFlowState;
  state: StepExecutionState;
  profile: Profile;
  reply: unknown;
  refused: ItemFailure[];
}): TurnEventOf<'attempt'> {
  const { flow, state, profile, reply, refused } = args;
  const positions = new Map<string, number>();
  const places = refused.map(({ path }) => {
    const position = positions.get(path) ?? 0;
    positions.set(path, position + 1);
    return `${path}[${position}]`;
  });
  const lines = (line: (failure: ItemFailure) => string) =>
    refused.map((failure, at) => `${places[at]}: ${line(failure)}`).join('\n');
  const nextRequest = buildRepairRequest(
    flow.currentReq,
    lines(({ item }) => JSON.stringify(item)),
    lines(({ reason }) => reason),
    labelText('repair.items_guidance', {}, profile.labels),
  );
  flow.pendingItemFix = { reply, refused };
  return updateFlowForRetry(flow, state, profile, nextRequest, 'validation', {
    kind: 'items',
    ...(answersByTool(flow.currentGen) ? { answerTool: ANSWER_TOOL } : {}),
  });
}

/** What the repair of an attempt's reply sends back: the reply, why it failed, and how to fix it. */
interface ReplyRepair {
  text: string;
  rejection: string;
  guidance?: string;
}

/** A structured reply the attempt wrote that never parsed, and what went wrong with it. */
function unparsedReply(
  state: StepExecutionState,
  generation: ResolvedGeneration,
  profile: Profile,
): ReplyRepair | undefined {
  if (!generation.structured) return undefined;
  if (state.lastStop?.kind === 'length') return cutOffReply(state, generation, profile);
  if (answersByTool(generation)) return undefined;
  const text = collectAttemptText(state.attemptEvents);
  if (!text.trim()) return undefined;
  const error = findLast(state.attemptEvents, (event) => event.type === 'error');
  if (
    state.lastStop?.kind === 'provider_error' &&
    error?.errorKind === 'bad_response' &&
    !parsesAsJson(text)
  ) {
    return { text, rejection: labelText('structured.not_json', {}, profile.labels) };
  }
  return undefined;
}

/**
 * The repair of an attempt the output limit cut off: what it wrote before the cut (a reply, a
 * tool call's arguments, or nothing), why it stopped, and how to fit.
 */
function cutOffReply(
  state: StepExecutionState,
  generation: ResolvedGeneration,
  profile: Profile,
): ReplyRepair | undefined {
  if (state.lastStop?.kind !== 'length') return undefined;
  const labels = profile.labels;
  const call = state.cutOffCall;
  if (call?.name === ANSWER_TOOL && generation.structured) {
    return {
      text: call.text,
      rejection: labelText('structured.cut_off', {}, labels),
      guidance: labelText('repair.cut_off_guidance', {}, labels),
    };
  }
  if (call) {
    return {
      text: call.text,
      rejection: labelText('repair.call_cut_off', { tool: call.name }, labels),
      guidance: labelText('repair.call_cut_off_guidance', { tool: call.name }, labels),
    };
  }
  const text = collectAttemptText(state.attemptEvents);
  if (!text.trim()) {
    return {
      text,
      rejection: labelText('repair.nothing_written', {}, labels),
      guidance: labelText('repair.nothing_written_guidance', {}, labels),
    };
  }
  const json = generation.structured && !answersByTool(generation);
  return {
    text,
    rejection: labelText(json ? 'structured.cut_off' : 'repair.reply_cut_off', {}, labels),
    guidance: labelText('repair.cut_off_guidance', {}, labels),
  };
}

function parsesAsJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * What a rewrite of refused items answered: its structured output, or, on a turn that answers by
 * tool, the JSON its text holds when it never called the answer tool. The text is read whole,
 * then from its last fenced block that parses, then from its first `{` to its last `}`.
 *
 * why: A model asked for the refused items may write them as text, often in a fenced JSON block,
 * and end without the answer tool. The fix is the last attempt, so no repair can ask again. The
 * reply with the rewrite in it meets the schema and field checks, then every item is checked
 * again, as with the tool's answer.
 */
function rewriteOf(
  state: StepExecutionState,
  generation: ResolvedGeneration,
  latestStructured: unknown,
): unknown {
  if (latestStructured !== undefined || !answersByTool(generation)) return latestStructured;
  const text = collectAttemptText(state.attemptEvents).trim();
  const fenced = [...text.matchAll(/```[^\n`]*\n([\s\S]*?)```/g)].map((match) => match[1] ?? '');
  const braces = text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1);
  for (const candidate of [text, ...fenced.reverse(), braces]) {
    const value = jsonObject(candidate);
    if (value !== undefined) return value;
  }
  return undefined;
}

/** `text` parsed, when it is a JSON object. */
function jsonObject(text: string): object | undefined {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === 'object' && value !== null && !Array.isArray(value) ? value : undefined;
  } catch {
    return undefined;
  }
}

async function handleValidationGate(
  validation: NonNullable<ProfileOutputsSpec['validation']>,
  flow: AttemptFlowState,
  state: StepExecutionState,
  profile: Profile,
  latestStructured: unknown,
  crashes: unknown[],
): Promise<TurnEventOf<'attempt'> | 'pass'> {
  const canRetry = flow.currentAttempt < (validation.maxRetries ?? 0);
  const fix = flow.pendingItemFix;
  let reply = latestStructured;
  let unread: ItemFailure[] = [];
  if (fix) {
    // why: The attempt that just ended rewrote the refused items; the reply is the one they were refused in, with the rewrites put back.
    flow.pendingItemFix = undefined;
    ({ reply, unread } = withRewrittenItems(
      fix,
      rewriteOf(state, flow.currentGen, latestStructured),
      validation.items,
      crashes,
    ));
    holdReply(state, reply, []);
  }
  const unparsed =
    reply === undefined && canRetry ? unparsedReply(state, flow.currentGen, profile) : undefined;
  if (unparsed) {
    const nextRequest = buildRepairRequest(flow.currentReq, unparsed.text, unparsed.rejection);
    return updateFlowForRetry(flow, state, profile, nextRequest, 'validation');
  }
  const outcome = await evaluateValidationOutcome({
    profile,
    validation,
    generation: flow.currentGen,
    latestStructured: reply,
    request: flow.currentReq,
    canRetry,
    crashes,
  });

  if (outcome.action === 'retry') {
    return updateFlowForRetry(flow, state, profile, outcome.nextRequest, 'validation');
  }
  if (reply === undefined) return 'pass';
  if (outcome.failed) markFailed(state, outcome.failed);
  const turn = { options: turnFacts(profile, flow.currentReq), toolResults: state.toolResults };
  const refused = await collectItemFailures(reply, validation.items, turn, crashes);
  if (refused.length === 0) return 'pass';
  const fixable = refused.filter((failure) => failure.onFail === 'fix');
  // invariant: Refused items get one rewrite. Refused again, they are removed.
  if (fixable.length > 0 && canRetry && !fix) {
    return startItemFix({ flow, state, profile, reply, refused: fixable });
  }
  const settled = await settleItems(reply, markUnread(refused, unread, profile), (kept) =>
    collectItemFailures(kept, validation.items, turn, crashes),
  );
  holdReply(state, settled.reply, settled.removed, outcome.failed);
  return 'pass';
}

/**
 * An attempt on a turn that answers by tool, ended without calling the answer tool: a repair while
 * `outputs.validation` has a retry left, else a `bad_response` failure.
 */
function* handleMissingAnswer(
  flow: AttemptFlowState,
  state: StepExecutionState,
  profile: Profile,
  latestStructured: unknown,
  /** True when the attempt's events go out at its end (`yieldBufferedAttemptEvents`). */
  held: boolean,
): Generator<TurnEvent, 'continue' | 'pass'> {
  if (latestStructured !== undefined || state.lastStop?.kind !== 'completed') return 'pass';
  if (!answersByTool(flow.currentGen)) return 'pass';
  // why: The validation gate reads a rewrite that gives no answer from its text (`rewriteOf`); one it cannot read leaves the reply it was fixing, without the refused items.
  if (flow.pendingItemFix) return 'pass';
  const validation = profileTurnOutputs(profile)?.validation;
  if (validation && flow.currentAttempt < (validation.maxRetries ?? 0)) {
    const rejection = labelText('structured.answer_missing', { tool: ANSWER_TOOL }, profile.labels);
    const nextRequest = buildRepairRequest(
      flow.currentReq,
      collectAttemptText(state.attemptEvents),
      rejection,
    );
    yield updateFlowForRetry(flow, state, profile, nextRequest, 'validation');
    return 'continue';
  }
  const failure = toErrorEvent(
    new TheoremError('bad_response', `the model ended without calling ${ANSWER_TOOL}`), // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  recordStepEvent(failure, state);
  state.lastStop = { kind: 'answer_missing' };
  if (!held) yield failure;
  return 'pass';
}

/**
 * An attempt the output limit cut off: a repair that sends back what it wrote, with guidance to fit,
 * while the budget lasts, else a `bad_response` failure. It covers a reply, a tool call whose
 * arguments were cut, and a call that wrote nothing before the limit. It runs only when the profile's
 * `turnBehaviour.resumption.autoContinue` names `length`, and it shares that turn's `maxContinues`
 * with the resends of failed calls.
 *
 * why: A cut-off reply holds no answer to check, and a cut-off call cannot run; without a repair
 * the turn would end with a partial answer or none, and the model would never know.
 */
function* handleCutOffReply(
  flow: AttemptFlowState,
  state: StepExecutionState,
  profile: Profile,
  latestStructured: unknown,
  /** True when the attempt's events go out at its end (`yieldBufferedAttemptEvents`). */
  held: boolean,
): Generator<TurnEvent, 'continue' | 'pass'> {
  if (latestStructured !== undefined || flow.pendingItemFix) return 'pass';
  const budget = cutOffBudget(profile);
  if (!budget && !flow.currentGen.structured) return 'pass';
  const unparsed = cutOffReply(state, flow.currentGen, profile);
  if (!unparsed) return 'pass';
  if (state.resumes < budget) {
    state.resumes += 1;
    const nextRequest = buildRepairRequest(
      flow.currentReq,
      unparsed.text,
      unparsed.rejection,
      unparsed.guidance,
    );
    yield updateFlowForRetry(flow, state, profile, nextRequest, 'validation');
    return 'continue';
  }
  // why: A text reply cut off is still a reply, and the host's Continue (`allowContinue`) picks it up.
  if (!flow.currentGen.structured && !state.cutOffCall && unparsed.text.trim()) return 'pass';
  const failure = toErrorEvent(
    new TheoremError('bad_response', 'the reply was cut off at the output limit'), // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
  recordStepEvent(failure, state);
  state.lastStop = { kind: 'provider_error' };
  if (!held) yield failure;
  return 'pass';
}

/** How many model calls a turn may send again itself when the output limit cuts one off. */
function cutOffBudget(profile: Profile): number {
  if (profile.type !== 'text' && !profileTurnOutputs(profile)?.structured) return 0;
  return cutOffRepairs(profile);
}

/** Puts on the attempt's structured output the fields that still failed. */
function markFailed(state: StepExecutionState, failed: ValidationFailure[]): void {
  const held = findLast(state.attemptEvents, (event) => event.type === 'structured');
  if (held) state.attemptEvents[state.attemptEvents.indexOf(held)] = { ...held, failed };
}

type AttemptStepAction =
  | { status: 'terminal' }
  | { status: 'continue' }
  | {
      status: 'success';
    };

function gateStatusToAction(status: 'continue' | 'terminal' | 'pass'): AttemptStepAction | null {
  if (status === 'terminal') {
    return { status: 'terminal' };
  }
  if (status === 'continue') {
    return { status: 'continue' };
  }
  return null;
}

async function* executeSingleAttemptCycle(args: {
  flow: AttemptFlowState;
  state: StepExecutionState;
  profile: Profile;
  system: BoundSystem;
  provider: TurnModel;
}): AsyncGenerator<TurnEvent, AttemptStepAction> {
  const { flow, state, profile, system, provider } = args;

  // invariant: Fresh maxSteps budget per validation/egress attempt, past the steps an earlier run
  // of this reply took. before_end inject re-entry inside this cycle still accumulates stepCount
  // (do not reset there).
  state.stepCount = flow.currentReq.stepsTaken ?? 0;
  // invariant: The attempt's reply spans its before_end re-entries; only a new attempt starts it again.
  state.replyText = '';
  state.replyMessages = [];
  state.cutOffCall = undefined;
  // invariant: The leak check's carry is the end of this attempt's reply; a retry's is read on its own.
  state.canaryCarry = undefined;

  let latestStructured: unknown;
  for (;;) {
    state.attemptEvents = [];
    state.released = '';
    delete state.endedByStage;
    state.withheldVisible = false;
    state.promptLeaks = undefined;
    const attempt = yield* executeAttempt({
      safe: flow.currentReq,
      profile,
      generation: flow.currentGen,
      system,
      provider,
      state,
    });
    latestStructured = attempt.latestStructured;

    // why: Tool / gate suspension, or no answer to check — do not before_end; finalize with that stop.
    if (
      state.lastStop?.kind === 'tool' ||
      state.lastStop?.kind === 'gate' ||
      state.lastStop?.kind === 'step_limit'
    ) {
      break;
    }
    if (state.lastStop?.kind === 'cancelled') {
      return { status: 'terminal' };
    }
    // why: A post_tool `end` closed the turn; its reply still passes the checks below.
    if (state.endedByStage) break;

    const beforeEnd = yield* applyTurnStage({
      profile,
      generation: flow.currentGen,
      state,
      stage: 'before_end',
      step: Math.max(state.stepCount, 1),
      reply: attempt.reply,
      ...(attempt.replyAt === undefined ? {} : { replyAt: attempt.replyAt }),
      onStage: flow.currentReq.onStage,
      signal: flow.currentReq.signal,
      host: flow.currentGen.host,
      injectWouldExceedMaxSteps: injectWouldExceedMaxSteps(
        state.stepCount,
        flow.currentGen.maxSteps,
      ),
    });
    if (beforeEnd.abort) {
      state.lastStop = {
        kind: 'cancelled',
        ...(typeof beforeEnd.abort === 'object' && beforeEnd.abort.reason
          ? { native: beforeEnd.abort.reason }
          : {}),
      };
      return { status: 'terminal' };
    }
    if (beforeEnd.injectCount > 0 || beforeEnd.lateLanded) {
      continue;
    }
    break;
  }

  return yield* checkAttemptReply(flow, state, profile, system, latestStructured);
}

/** The checks on an attempt's finished reply: the egress judge, the answer, then validation. */
async function* checkAttemptReply(
  flow: AttemptFlowState,
  state: StepExecutionState,
  profile: Profile,
  system: BoundSystem,
  structured: unknown,
): AsyncGenerator<TurnEvent, AttemptStepAction> {
  // why: A summary is no reply of the profile's: its checks are on the replies.
  const validation = flow.currentGen.summarize
    ? undefined
    : profileTurnOutputs(profile)?.validation;
  const policy = resolveGuardrailPolicy(profile.guardrails);
  const judged = replyIsJudged(policy, TURN_REPLY);
  let latestStructured = structured;
  if (judged) {
    const status = yield* handleEgressGate(policy, flow, state, profile, system.private);
    const action = gateStatusToAction(status);
    if (action) {
      return action;
    }
    latestStructured = projectOutbound(state.attemptEvents).structured ?? latestStructured;
  }

  const held = Boolean(validation) || judged;
  if ((yield* handleMissingAnswer(flow, state, profile, latestStructured, held)) === 'continue') {
    return { status: 'continue' };
  }
  if ((yield* handleCutOffReply(flow, state, profile, latestStructured, held)) === 'continue') {
    return { status: 'continue' };
  }

  if (validation) {
    const crashes: unknown[] = [];
    const status = await handleValidationGate(
      validation,
      flow,
      state,
      profile,
      latestStructured,
      crashes,
    );
    for (const crash of crashes) {
      yield hookFailed('outputs.validation', crash, { span: state.trace.root });
    }
    if (status !== 'pass') {
      yield status;
      return { status: 'continue' };
    }
  }

  if (validation || judged) {
    // why: Progressive-yield already released text and media live under egress — unless it
    // withheld them mid-stream. A passing final verdict on the full text supersedes
    // that partial-window decision, so the buffer is released instead of dropped.
    const heldVisible = state.withheldVisible || holdsVisible(profile, flow.currentGen);
    yield* yieldBufferedAttemptEvents(state.attemptEvents, !heldVisible, flow.currentGen);
  }

  return { status: 'success' };
}

async function* runAttemptsWithValidation(
  safe: TurnRequest,
  profile: Profile,
  generation: ResolvedGeneration,
  system: BoundSystem,
  provider: TurnModel,
  state: StepExecutionState,
): AsyncGenerator<TurnEvent> {
  const { blockedReply } = resolveGuardrailPolicy(profile.guardrails);
  // why: Each gate counts the attempts against its own cap; the turn runs while either has one left.
  const maxRetries = Math.max(
    profileTurnOutputs(profile)?.validation?.maxRetries ?? 0,
    blockedReply.onBlock === 'retry' ? blockedReply.maxRetries : 0,
    cutOffBudget(profile),
  );
  const flow: AttemptFlowState = {
    currentAttempt: 0,
    currentGen: generation,
    currentReq: safe,
  };

  while (flow.currentAttempt <= maxRetries) {
    throwIfAborted(safe.signal);
    const step = yield* executeSingleAttemptCycle({
      flow,
      state,
      profile,
      system,
      provider,
    });
    if (step.status === 'terminal' || step.status === 'success') {
      break;
    }
  }
}

export { runAttemptsWithValidation };
