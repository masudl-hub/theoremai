import { requestGivesCanary } from '../../../guardrails/canary.ts';
import { addRequestDestinations, addResultDestinations } from '../../../guardrails/destinations.ts';
import { scopeOf } from '../../../guardrails/detect-at.ts';
import { TURN_REPLY } from '../../../guardrails/detect-reply.ts';
import { addRequestUrls } from '../../../guardrails/egress-urls.ts';
import { isAbortError, throwIfAborted } from '../../../guardrails/error.ts';
import { labelText } from '../../../guardrails/labels.ts';
import { resolveGuardrailPolicy } from '../../../guardrails/policy.ts';
import { replyIsJudged } from '../../../guardrails/progressive-yield.ts';
import type { ErrorKind } from '../../../guardrails/theorem-error.ts';
import { recordTaint } from '../../../guardrails/tool-result.ts';
import type { TraceAttributes } from '../../../observability/trace-span.ts';
import { waitDefault } from '../../../providers/shared/retry.ts';
import { ANSWER_TOOL, answersByTool, withAnswerTool } from '../../answer-tool.ts';
import { sentInput, stepReplyMessages } from '../../interaction-parts.ts';
import { profileTurnOutputs } from '../../registry/profile-outputs.ts';
import { providerCompleteRequest } from '../../registry/provider-request.ts';
import { injectWouldExceedMaxSteps, type StageHandler } from '../../stages.ts';
import {
  AUTO_CONTINUE_DELAY_MS,
  cutOffRepairs,
  isFailedStopKind,
  profileAllowsInject,
  profileTurnResumption,
  resendsFailedCalls,
  shouldAutoContinue,
  stageAbortStop,
} from '../../stop.ts';
import type { BoundSystem } from '../../system-parts.ts';
import type { LabelName } from '../../tools/activity-label.ts';
import { callFacts, type ToolCallBase, toolCallRequestEvent } from '../../tools/events.ts';
import type { ToolExecuteSettlement } from '../../tools/execute.ts';
import {
  executeRegisteredTool,
  shownToolArguments,
  type ToolStageSupport,
} from '../../tools/execute.ts';
import { closedTools, recordTurnCall } from '../../tools/loop-guard.ts';
import { formatToolResult } from '../../tools/model-text.ts';
import { profileToolsParallel, profileToolsSpec } from '../../tools/resolve.ts';
import type { ModelToolResult, ToolCallEvent, ToolCallRequest } from '../../tools/types.ts';
import { isReplyEvent, type ReasoningPart } from '../../turn-events.ts';
import type {
  Profile,
  ResolvedGeneration,
  TurnEvent,
  TurnEventOf,
  TurnHistoryMessage,
  TurnModel,
  TurnRequest,
  TurnStop,
} from '../../types.ts';
import { startCallTrace } from '../turn-trace.ts';
import { canDropMedia, dropMedia, refusedReport, restoreMedia } from './refused-media.ts';
import {
  applyStageInjects,
  applyTurnStage,
  changeStepTools,
  type LateResultsAt,
  landLateResultsAt,
  recordReply,
  steersToLand,
  unreadLateResultsAt,
} from './stages.ts';
import { modelHistory, recordStepEvent, type StepExecutionState } from './state.ts';
import { inStep, runSideBySide, stepOrder } from './step-order.ts';
import {
  isWithheldOnBlock,
  type OutboundStreamControl,
  RenderableDrafts,
  StructuredDrafts,
  yieldProviderEvents,
} from './stream.ts';
import { callTokensEvent, observeCallEvent, startCallUsage } from './usage.ts';

function isStepLimitReached(step: number, maxSteps: number): boolean {
  return maxSteps > 0 && step >= maxSteps;
}

/**
 * True on the last step `maxSteps` allows, for a profile whose `atStepLimit` is `'answer'` and a
 * turn that has tools to take away. A request for the provider's own summary keeps its tools.
 */
function isAnswerOnlyStep(profile: Profile, generation: ResolvedGeneration, step: number): boolean {
  return (
    profile.type === 'text' &&
    !generation.summarize &&
    generation.tools.wire.length + generation.builtins.length > 0 &&
    profile.turnBehaviour?.atStepLimit === 'answer' &&
    isStepLimitReached(step, generation.maxSteps ?? 0)
  );
}

/** What one step's request carries of the turn's tools. */
interface StepTools {
  /** The step is the turn's last and must answer, so every tool is withdrawn from it. */
  mustAnswer: boolean;
  builtins: ResolvedGeneration['builtins'];
  /** The tools the model may call in the step. */
  wire: ResolvedGeneration['tools']['wire'];
  /** The turn's whole list, when the step withdraws any of it (`ModelRequest.declaredTools`). */
  declared?: ResolvedGeneration['tools']['wire'];
}

/**
 * The turn's tools, less those withdrawn from this step: all of them when it must answer, else the
 * ones the loop guard has closed. The turn's own list is not changed. A call to a withdrawn tool is
 * refused with the reason it was withdrawn for (`offeredTool` in `tools/execute.ts`).
 */
function toolsForStep(
  profile: Profile,
  generation: ResolvedGeneration,
  state: StepExecutionState,
): StepTools {
  // why: A stage can put a builtin on the list mid-turn, and that replaces the snapshot's array.
  const { builtins, wire: all } = generation.tools;
  if (isAnswerOnlyStep(profile, generation, state.stepCount)) {
    return {
      mustAnswer: true,
      builtins: [],
      wire: [],
      ...(all.length > 0 ? { declared: all } : {}),
    };
  }
  const closed = closedTools(profileToolsSpec(profile)?.loopGuard, state.calls);
  const wire = all.filter(({ name }) => !closed.includes(name));
  return {
    mustAnswer: false,
    builtins,
    wire,
    ...(wire.length < all.length ? { declared: all } : {}),
  };
}

/**
 * A call the model made in one step: its raw call, which owns the arguments. A protocol hands
 * over a call whose arguments do not parse as a turn-level `bad_response`, never as a call.
 */
interface ModelCall extends ToolCallBase {
  arguments: Record<string, unknown>;
}

/** Hold the model's calls until its stream ends. Returns false for any other tool event. */
function holdModelCall(calls: ModelCall[], tool: ToolCallEvent): boolean {
  if (tool.phase !== undefined) return false;
  calls.push({
    name: tool.name,
    callId: tool.callId,
    arguments: tool.arguments,
  });
  return true;
}

/** The step's request, with what it gives the model noted on `state`, and its call's usage and trace. */
function startProviderCall(
  profile: Profile,
  generation: ResolvedGeneration,
  system: BoundSystem,
  state: StepExecutionState,
) {
  const { labels } = profile;
  const { mustAnswer, builtins, wire, declared } = toolsForStep(profile, generation, state);
  const lastStepNote = mustAnswer ? labelText('turn.last_step', {}, labels) : undefined;
  const history = modelHistory(state);
  const usage = startCallUsage(system.text, {
    history,
    input: sentInput({ input: generation.input, lastStepNote }),
  });
  state.lastCall = usage;
  const genForStep = { ...generation, builtins, history, tools: { ...generation.tools, wire } };
  const request = withAnswerTool(
    {
      ...providerCompleteRequest(state.tools, genForStep, system.text),
      ...(declared ? { declaredTools: declared } : {}),
      ...(lastStepNote ? { lastStepNote } : {}),
    },
    generation,
    labels,
  );
  addRequestUrls(state.givenUrls, request);
  addRequestDestinations(state.destinations, request, state.givenUrls.own);
  if (generation.canary && !state.canaryGiven) {
    state.canaryGiven = requestGivesCanary(request, generation.canary, state.canaryScanned);
  }
  state.trace.calls += 1;
  const call = startCallTrace((name, options) => state.trace.root.child(name, options), {
    req: request,
    usage,
    binding: state.trace.binding,
    transport: genForStep.transport,
    operation: genForStep.operationName,
    step: state.stepCount,
    attempt: state.trace.attempt,
  });
  return { usage, genForStep, request, call };
}

/** What a model call left: its tool calls, its structured reply, and whether it is to be sent again. */
interface StepOutcome {
  calls: ModelCall[];
  /** The signed reasoning the call wrote, to go back on the assistant message with its calls. */
  reasoning: ReasoningPart[];
  /** The text the call wrote, as its stream guards passed it on. */
  text: string;
  /** Where that text begins in the attempt's reply, past the break that sets it apart. */
  replyAt?: number;
  latestStructured?: unknown;
  resume?: { stop: TurnStop; failure: TurnEventOf<'error'> | undefined; dropMedia?: true };
}

/**
 * True when the profile itself lists the stop in `turnBehaviour.resumption.autoContinue`.
 *
 * why: `DEFAULT_AUTO_CONTINUE` advises a host; a turn spends another model call only where the profile says so.
 */
function resendsFailedCall(profile: Profile, stop: TurnStop): boolean {
  const policy = profileTurnResumption(profile);
  return resendsFailedCalls(profile.type, policy) && shouldAutoContinue(stop, policy);
}

/** What one model call has given so far. */
interface CallTally {
  calls: ModelCall[];
  reasoning: ReasoningPart[];
  text: string;
  latestStructured?: unknown;
  /** The stop the call ended with after gates: a canary block or provider error outranks what the provider reported. */
  stop?: TurnStop;
  /** why: A call's failure is the turn's only once the call is not sent again, so it waits for the call's end. */
  failures: TurnEventOf<'error'>[];
  /** Where the call's text begins in the attempt's reply (`StepExecutionState.replyText`). */
  replyAt?: number;
  /** The provider reported the output limit, whatever stop outranks it after. */
  cut: boolean;
}

/** Takes what an event says about the call itself. True when the event goes no further. */
function tallyCallEvent(
  event: TurnEvent,
  tally: CallTally,
  call: ReturnType<typeof startProviderCall>['call'],
): boolean {
  if (event.type === 'error') {
    tally.failures.push(event);
    return true;
  }
  if (event.type === 'tool') return holdModelCall(tally.calls, event.tool);
  if (event.type === 'guardrail') call.guardrail(event.guardrail);
  if (event.type === 'structured') tally.latestStructured = event.structured;
  if (event.type === 'text') tally.text += event.text;
  return false;
}

/**
 * The structured output the call gave through the answer tool, shown as the step's, with the answer
 * tool's calls taken out of the step's calls. An answer ends the turn, so the step's other calls do
 * not run, and the call that gave it completed.
 */
async function* showAnswer(
  shown: StructuredDrafts,
  tally: CallTally,
  step: {
    generation: ResolvedGeneration;
    state: StepExecutionState;
    control: OutboundStreamControl;
    buffer: { holdLate: boolean; holdVisible: boolean };
    call: ReturnType<typeof startProviderCall>['call'];
  },
): AsyncGenerator<TurnEvent> {
  if (!answersByTool(step.generation)) return;
  const answer = tally.calls.find((call) => call.name === ANSWER_TOOL);
  tally.calls = answer ? [] : tally.calls.filter((call) => call.name !== ANSWER_TOOL);
  if (!answer) return;
  if (tally.stop?.kind === 'tool') {
    tally.stop = { kind: 'completed' };
    step.state.lastStop = tally.stop;
  }
  const event: TurnEventOf<'structured'> = { type: 'structured', structured: answer.arguments };
  if (tallyCallEvent(event, tally, step.call)) return;
  if (releasesNow(event, step.control, step.state, step.buffer)) yield* shown.show(event);
}

/**
 * A tool call the output limit cut off, on a profile that repairs cuts (`cutOffRepairs`): its drafts,
 * kept on the attempt for the repair. The call
 * stops at `length`, and the failure its broken arguments gave is not the turn's.
 *
 * why: A protocol hands over a call whose arguments do not parse as a bare `bad_response`, and
 * drops the call; the stream then stops it as a `provider_error`. Its drafts are what the model
 * wrote, and the cut is why it broke.
 */
function keepCutOffCall(
  tally: CallTally,
  state: StepExecutionState,
  control: OutboundStreamControl,
  profile: Profile,
): void {
  if (!tally.cut || !control.toolDrafts || !cutOffRepairs(profile)) return;
  const made = new Set(tally.calls.map((call) => call.callId));
  const cut = [...control.toolDrafts].findLast(([id, draft]) => !made.has(id) && draft.text.trim());
  if (!cut) return;
  state.cutOffCall = cut[1];
  tally.failures = tally.failures.filter((failure) => failure.errorKind !== 'bad_response');
  tally.stop = { kind: 'length' };
  state.lastStop = tally.stop;
}

/**
 * A tool call's preview. The answer tool's streams as the structured reply's draft.
 *
 * why: A preview of the call that follows, which owns the arguments: not the turn's record. It streams
 * as the reply's text does, through its own gate, and like that text is held only when delivery is buffered.
 */
async function* showToolDraft(
  event: TurnEventOf<'tool_draft'>,
  shown: StructuredDrafts,
  rendered: RenderableDrafts,
  generation: ResolvedGeneration,
  buffer: { holdVisible: boolean },
): AsyncGenerator<TurnEvent> {
  if (buffer.holdVisible) return;
  if (event.name === ANSWER_TOOL && answersByTool(generation)) yield* shown.draft(event.text);
  else {
    yield event;
    yield* rendered.draft(event);
  }
}

/** What sets one model call's text apart from the reply text before it: a blank line. */
const CALL_BREAK = '\n\n';

/**
 * The call's first text, set apart from the attempt's reply before it.
 *
 * why: Each model call writes as if it starts the message, so a reply that goes on after tools or
 * an inject would otherwise run its first word into the last one ("…full picture.Here's").
 */
function withCallBreak(
  event: TurnEventOf<'text'>,
  tally: CallTally,
  state: StepExecutionState,
  generation: ResolvedGeneration,
): TurnEventOf<'text'> {
  if (tally.text) return event;
  const before = state.replyText;
  if (state.goesOnFromFailedCall) {
    // why: The call goes on from the words of the one that failed: the reply runs on, unbroken.
    tally.replyAt = before.length;
    return event;
  }
  const prose = generation.structured === null || answersByTool(generation);
  const breaks = before && prose && !/\s$/.test(before) && !/^\s/.test(event.text);
  tally.replyAt = before.length + (breaks ? CALL_BREAK.length : 0);
  return breaks ? { ...event, text: `${CALL_BREAK}${event.text}` } : event;
}

/** Records an event the call gave. True when the host gets it now. */
function releasesNow(
  event: TurnEvent,
  control: OutboundStreamControl,
  state: StepExecutionState,
  buffer: { holdLate: boolean; holdVisible: boolean },
): boolean {
  recordStepEvent(event, state);
  if (control.withholdVisible && isWithheldOnBlock(event)) {
    // why: Progressive-yield blocked this attempt — keep events for egress/repair only.
    // Record the decision so the attempt gate knows nothing reached the host.
    state.withheldVisible = true;
    return false;
  }
  if (event.type === 'text') {
    state.released += event.text;
    state.replyText += event.text;
  }
  // why: Text and media stream via progressive-yield under egress, thoughts
  // stream unguarded; holdLate only buffers non-visible events (e.g.
  // structured) for validation.
  const isUserVisible =
    event.type === 'thought' || (!buffer.holdVisible && isWithheldOnBlock(event));
  return !buffer.holdLate || isUserVisible;
}

// why: Every other kind is the provider's answer to the request itself (it refused a part, a key, a setting); the same call sent again gets the same answer.
const PASSING_ERROR_KINDS: ReadonlySet<ErrorKind> = new Set([
  'busy',
  'unavailable',
  'bad_response',
  'network',
  'timeout',
  'rate_limit',
]);

/**
 * The re-send a finished call is due, if any.
 *
 * A failure the same call would meet again is not sent again (`PASSING_ERROR_KINDS`). What the
 * call wrote before it failed is the profile's to keep or take back (`partialReply`,
 * `resendFailedCall`).
 *
 * why: A failed call that made a tool call is not sent again: the call may have run, and running it
 * twice is not the kernel's to choose. A reply cut at `length` is not sent again, since the same
 * call would be cut at the same place: the attempt gate repairs it with guidance instead
 * (`handleCutOffReply`).
 */
function resumeOf(mayResume: boolean, profile: Profile, tally: CallTally): StepOutcome['resume'] {
  const { stop } = tally;
  if (!mayResume || tally.calls.length > 0 || !stop) return undefined;
  if (!isFailedStopKind(stop.kind) || !resendsFailedCall(profile, stop)) return undefined;
  const failure = tally.failures[0];
  if (failure?.errorKind && !PASSING_ERROR_KINDS.has(failure.errorKind)) return undefined;
  return { stop, failure };
}

/**
 * The re-send a refused call is due when it carried files.
 *
 * why: One file the provider cannot read refuses every call that replays it. Sent without
 * the files, the call shows whether they were at fault; what it cost was one refused call.
 */
function mediaResumeOf(
  state: StepExecutionState,
  profile: Profile,
  tally: CallTally,
): StepOutcome['resume'] {
  const { stop } = tally;
  if (tally.calls.length > 0 || !stop || !isFailedStopKind(stop.kind)) return undefined;
  const failure = tally.failures[0];
  if (failure?.errorKind !== 'unsupported' || !resendsFailedCall(profile, stop)) return undefined;
  return canDropMedia(state, failure.refusedMedia, state.mediaTry)
    ? { stop, failure, dropMedia: true }
    : undefined;
}

/** Carries what the call's stream guards still hold into the turn's next call. */
function keepStreamCarry(state: StepExecutionState, control: OutboundStreamControl): void {
  state.canaryCarry = control.canaryCarry;
  state.thoughtCarry = control.thoughtCarry;
  if (control.promptLeaks) {
    state.promptLeaks = [...(state.promptLeaks ?? []), ...control.promptLeaks];
  }
}

/** Ends a call that threw or was stopped, with the tokens its provider had reported by then. */
async function* endThrownCall(
  err: unknown,
  call: ReturnType<typeof startProviderCall>['call'],
  tally: CallTally,
  spent: {
    usage: ReturnType<typeof startProviderCall>['usage'];
    generation: ResolvedGeneration;
    state: StepExecutionState;
  },
): AsyncGenerator<TurnEvent> {
  // why: the provider bills what it read for a call that was cut off, so what it reported still counts.
  const tokens = spent.usage.reported && (await callTokensEvent(spent.usage, spent.generation));
  call.end({
    ...(tokens ? { tokens: tokens.tokens } : {}),
    ...(isAbortError(err) ? { stop: { kind: 'cancelled' } } : { stop: tally.stop, thrown: err }),
  });
  if (!tokens) return;
  recordStepEvent(tokens, spent.state);
  yield tokens;
}

async function* executeAutonomousStep(
  args: {
    profile: Profile;
    generation: ResolvedGeneration;
    system: BoundSystem;
    provider: TurnModel;
    signal?: AbortSignal;
    /** True while the turn has a re-send left under the profile's resumption. */
    mayResume: boolean;
  },
  state: StepExecutionState,
  buffer: { holdLate: boolean; holdVisible: boolean } = {
    holdLate: false,
    holdVisible: false,
  },
): AsyncGenerator<TurnEvent, StepOutcome> {
  const { profile, generation, system, provider, signal } = args;
  const { usage, genForStep, request, call } = startProviderCall(
    profile,
    generation,
    system,
    state,
  );
  const tally: CallTally = {
    calls: [],
    reasoning: [],
    text: '',
    failures: [],
    cut: false,
  };
  const control: OutboundStreamControl = {
    withholdVisible: false,
    ...(state.canaryCarry ? { canaryCarry: state.canaryCarry } : {}),
    ...(state.thoughtCarry ? { thoughtCarry: state.thoughtCarry } : {}),
  };

  const seen = {
    profile: args.profile,
    generation: genForStep,
    privateSystem: system.private,
    givenUrls: state.givenUrls,
    canaryGiven: state.canaryGiven,
    ...(state.ownTools ? { ownTools: state.ownTools } : {}),
  };
  const shown = new StructuredDrafts({ ...seen, generation });
  const rendered = new RenderableDrafts({ ...seen, generation }, state.tools, state.rendered);

  try {
    for await (const event of yieldProviderEvents({
      ...seen,
      request,
      provider,
      call,
      signal,
      control,
      tools: state.tools,
      answerTool: answersByTool(generation),
    })) {
      if (observeCallEvent(usage, event)) continue;
      if (event.type === 'reasoning') {
        const { type: _type, ...part } = event;
        tally.reasoning.push(part);
        continue;
      }
      if (event.type === 'done') {
        state.providerState = event.providerState;
        tally.cut ||= event.stop.kind === 'length';
        tally.stop = event.stop;
        state.lastStop = event.stop;
        continue;
      }
      if (event.type === 'tool_draft') {
        yield* showToolDraft(event, shown, rendered, generation, buffer);
        continue;
      }
      // why: The model's history keeps what it wrote; only the reply the host gets is set apart.
      const next = event.type === 'text' ? withCallBreak(event, tally, state, generation) : event;
      if (tallyCallEvent(event, tally, call)) continue;
      if (!releasesNow(next, control, state, buffer)) continue;
      yield* shown.show(next);
    }
  } catch (err) {
    yield* endThrownCall(err, call, tally, { usage, generation, state });
    throw err;
  }

  yield* shown.end();
  keepCutOffCall(tally, state, control, profile);
  yield* showAnswer(shown, tally, { generation, state, control, buffer, call });
  keepStreamCarry(state, control);
  const resume = resumeOf(args.mayResume, profile, tally) ?? mediaResumeOf(state, profile, tally);
  if (!resume) {
    for (const failure of tally.failures) {
      recordStepEvent(failure, state);
      if (!buffer.holdLate) yield failure;
    }
  }
  const tokens = await callTokensEvent(usage, generation);
  call.end({ tokens: tokens?.tokens, stop: tally.stop });
  if (tokens) {
    recordStepEvent(tokens, state);
    yield tokens;
  }

  return {
    calls: tally.calls,
    reasoning: tally.reasoning,
    text: tally.text,
    latestStructured: tally.latestStructured,
    ...(tally.replyAt === undefined ? {} : { replyAt: tally.replyAt }),
    ...(resume ? { resume } : {}),
  };
}

/** Where the attempt stood before a model call: what a failed call's words are taken back to. */
interface CallStart {
  replyText: number;
  released: number;
  attemptEvents: number;
}

/**
 * Runs one model call, and keeps the reply events ({@linkcode isReplyEvent}) it gave the host:
 * what a `resend` withdraws if the call fails and is sent again.
 */
async function* countedCall(
  args: Parameters<typeof executeAutonomousStep>[0],
  state: StepExecutionState,
  buffer: { holdLate: boolean; holdVisible: boolean },
): AsyncGenerator<TurnEvent, { outcome: StepOutcome; shown: TurnEvent[] }> {
  const shown: TurnEvent[] = [];
  const call = executeAutonomousStep(args, state, buffer);
  for (;;) {
    const next = await call.next();
    if (next.done) return { outcome: next.value, shown };
    if (isReplyEvent(next.value)) shown.push(next.value);
    yield next.value;
  }
}

/**
 * Settles what a failed call wrote before it is sent again, as the profile's `partialReply` says,
 * and returns the `resend` event that tells the host.
 *
 * Under `continue`, a call that showed words alone keeps them, and the sources they cite (held to
 * the turn's end, never shown on their own): the words join the history as the model's, then the
 * `resume.partial_reply` note, and the call sent again goes on from them with no break. Any other
 * call (under `retract`, or one that showed a structured reply or its draft, or a file) is taken
 * back whole: the attempt goes back to where it stood before the call, and the reply events the
 * host got from it are withdrawn.
 */
function settleFailedCall(
  args: { profile: Profile; stop: TurnStop },
  failed: { outcome: StepOutcome; shown: TurnEvent[]; start: CallStart },
  state: StepExecutionState,
): TurnEventOf<'resend'> {
  const { outcome, shown, start } = failed;
  const wordsOnly = shown.every((event) => event.type === 'text');
  const mode = profileTurnResumption(args.profile)?.partialReply;
  if (mode === 'continue' && wordsOnly && outcome.text) {
    recordReply(state, [{ role: 'assistant', content: outcome.text }], outcome.replyAt);
    state.currentHistory.push({
      role: 'user',
      content: labelText('resume.partial_reply', {}, args.profile.labels),
    });
    state.goesOnFromFailedCall = true;
    return { type: 'resend', stop: args.stop, reply: 'continued' };
  }
  state.replyText = state.replyText.slice(0, start.replyText);
  state.released = state.released.slice(0, start.released);
  state.attemptEvents = [
    ...state.attemptEvents.slice(0, start.attemptEvents),
    ...state.attemptEvents.slice(start.attemptEvents).filter((event) => !isReplyEvent(event)),
  ];
  return { type: 'resend', stop: args.stop, reply: shown.length > 0 ? 'retracted' : 'unshown' };
}

/**
 * One step of a text turn. A model call that fails (`provider_error`,
 * `stream_incomplete`) on a kind the profile's own `turnBehaviour.resumption.autoContinue`
 * lists, having made no tool call, is sent again in the same turn after a pause, up to
 * `maxContinues` times a turn (once when the profile sets none). What it wrote before it failed is
 * kept or taken back as `partialReply` says (`settleFailedCall`), and a `resend` event tells the
 * host. The turn's step count and what it has read stay as they were.
 * A call the provider refused while it carried files goes again without the files of each type
 * the provider named; when it names none, once a turn without every file, and
 * those files are reported as refused only if that call is accepted.
 */
async function* executeResumedStep(
  args: Omit<Parameters<typeof executeAutonomousStep>[0], 'mayResume'>,
  state: StepExecutionState,
  buffer: { holdLate: boolean; holdVisible: boolean },
): AsyncGenerator<TurnEvent, StepOutcome> {
  const limit = profileTurnResumption(args.profile)?.maxContinues ?? 1;
  let droppedHere = false;
  for (;;) {
    const mayResume = state.resumes < limit;
    const start: CallStart = {
      replyText: state.replyText.length,
      released: state.released.length,
      attemptEvents: state.attemptEvents.length,
    };
    const { outcome, shown } = yield* countedCall({ ...args, mayResume }, state, buffer);
    state.goesOnFromFailedCall = undefined;
    if (!outcome.resume) {
      if (droppedHere) settleMediaTry(state);
      return outcome;
    }
    const resend = settleFailedCall(
      { profile: args.profile, stop: outcome.resume.stop },
      { outcome, shown, start },
      state,
    );
    // why: Not the attempt's: a buffered attempt replays its events, and the withdrawn ones are gone from them.
    state.allEmittedEvents.push(resend);
    yield resend;
    if (outcome.resume.dropMedia) {
      const failure = outcome.resume.failure;
      const said = failure?.errorInternal ?? failure?.error ?? '';
      const before = state.mediaTry?.dropped.length ?? 0;
      droppedHere = true;
      state.mediaTry = dropMedia(
        state,
        said,
        args.profile.labels,
        failure?.refusedMedia,
        state.mediaTry,
      );
      state.trace.root.event('theorem.step.media_refused', {
        step: state.stepCount,
        files: state.mediaTry.dropped.length - before,
        error: said,
      });
      state.lastStop = undefined;
      continue;
    }
    state.resumes += 1;
    const detail = outcome.resume.failure?.errorInternal ?? outcome.resume.failure?.error;
    state.trace.root.event('theorem.step.resume', {
      step: state.stepCount,
      resume: state.resumes,
      stop: outcome.resume.stop.kind,
      ...(detail ? { error: detail } : {}),
    });
    state.lastStop = undefined;
    await waitDefault(AUTO_CONTINUE_DELAY_MS, args.signal);
  }
}

/**
 * Reports what the turn went without. Files only guessed at come back when the call failed anyway,
 * since nothing proved them at fault; a file whose type the provider named stays out, and is reported.
 */
function settleMediaTry(state: StepExecutionState): void {
  const tried = state.mediaTry;
  if (!tried) return;
  if (tried.named.size === 0 && state.lastStop && isFailedStopKind(state.lastStop.kind)) {
    restoreMedia(state, tried);
    return;
  }
  const before = state.mediaBefore?.dropped.length ? [state.mediaBefore] : [];
  state.mediaRefused = refusedReport([...before, tried]);
}

function toolResultMessage(call: ModelCall, result: ModelToolResult): TurnHistoryMessage {
  return {
    role: 'tool',
    tool_call_id: call.callId,
    name: call.name,
    content: formatToolResult(result),
    ...(result.parts && result.parts.length > 0 ? { parts: result.parts } : {}),
  };
}

/** Record the approved read-back in portable history. */
function recordToolModelResult(
  state: StepExecutionState,
  call: ModelCall,
  modelResult: ModelToolResult,
): void {
  state.currentHistory.push(toolResultMessage(call, modelResult));
}

async function* forwardToolEvents(
  exec: AsyncGenerator<TurnEvent, ToolExecuteSettlement>,
  state: StepExecutionState,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  let next = await exec.next();
  while (!next.done) {
    state.allEmittedEvents.push(next.value);
    yield next.value;
    next = await exec.next();
  }
  return next.value;
}

function toolSpanOpener(state: StepExecutionState) {
  return (name: string, attributes: TraceAttributes) =>
    state.trace.root.child(name, { attributes });
}

/**
 * `post_step`: the host's handler reads the step once every call settled, before the next model
 * step, and its `context` lands then. Not after the last step `maxSteps` allows.
 */
async function* runPostStep(args: {
  state: StepExecutionState;
  profile: Profile;
  generation: ResolvedGeneration;
  onStage: StageHandler | undefined;
  /** The step's calls, each with its input as the host was shown it. */
  calls: readonly (ModelCall & { shown: unknown })[];
  settlements: readonly (ToolExecuteSettlement | undefined)[];
  signal?: AbortSignal;
}): AsyncGenerator<TurnEvent, void> {
  const { state, calls, settlements, signal } = args;
  // why: The last step maxSteps allows has no next step to read what post_step gives.
  if (injectWouldExceedMaxSteps(state.stepCount, args.generation.maxSteps)) return;
  yield* applyTurnStage({
    profile: args.profile,
    generation: args.generation,
    state,
    stage: 'post_step',
    step: state.stepCount,
    ...(args.onStage ? { onStage: args.onStage } : {}),
    ...(signal ? { signal } : {}),
    settledCalls: calls.map((call, index) => ({
      callId: call.callId,
      tool: call.name,
      input: call.shown,
      outcome: settlements[index]?.failure ? 'failed' : 'completed',
    })),
  });
}

/** What a settled call leaves the step to do. */
type SettledCall = 'continue' | 'stop_cancelled' | 'gated' | 'ended';

function* applyToolSettlement(
  settlement: ToolExecuteSettlement,
  state: StepExecutionState,
  call: ModelCall,
): Generator<TurnEvent, SettledCall> {
  if (settlement.aborted) {
    state.lastStop = stageAbortStop(settlement.aborted);
    return 'stop_cancelled';
  }
  if (settlement.gated) {
    return 'gated';
  }
  if (settlement.modelResult?.provenance) {
    state.taint = recordTaint(
      state.taint,
      settlement.modelResult.provenance,
      settlement.modelResult.suspicious,
    );
    addResultDestinations(
      state.destinations,
      settlement.modelResult,
      settlement.modelResult.provenance,
    );
  }
  if (!settlement.modelResult) return 'continue';
  if (!settlement.failure && 'outputRaw' in settlement) {
    state.toolResults.push({ tool: call.name, output: settlement.outputRaw });
  }
  recordToolModelResult(state, call, settlement.modelResult);
  if (settlement.pendingInject) {
    yield* applyStageInjects(state, 'post_tool', settlement.pendingInject, {
      callId: call.callId,
      toolName: call.name,
    });
  }
  return settlement.ended ? 'ended' : 'continue';
}

/** A step's reply as the model reads it back: one message with its text, its calls, and the reasoning before them. */
function stepReply(outcome: StepOutcome): TurnHistoryMessage[] {
  return stepReplyMessages({
    text: outcome.text,
    structured: outcome.latestStructured,
    calls: outcome.calls.map((call, index) =>
      index === 0 ? { ...call, reasoning: outcome.reasoning } : call,
    ),
  });
}

/** A step's call as its first event shows it. */
function stepCallRequest(
  call: ToolCallBase & { shown: Record<string, unknown> },
  tools: StepExecutionState['tools'],
  step: Pick<ToolCallRequest, 'reasoning' | 'stepId' | 'stepCallCount' | 'renders'>,
  labelName: LabelName | undefined,
): TurnEventOf<'tool'> {
  const facts = callFacts(tools.get(call.name), call.shown, labelName);
  return toolCallRequestEvent(call, call.shown, { ...step, ...facts });
}

/** Why no model step follows a step's calls. */
type StepStop = 'cancelled' | 'gated' | 'ended';

/** Counts how a step's calls settled, for the loop guard. A call that was stopped or waits on an approval has not settled. */
function countStepCalls(
  state: StepExecutionState,
  calls: readonly ModelCall[],
  settlements: readonly (ToolExecuteSettlement | undefined)[],
): void {
  // why: `stepCount` starts again when the reply is written again, and these counts do not.
  const step = (state.calls.at(-1)?.step ?? 0) + 1;
  for (const [index, call] of calls.entries()) {
    const settlement = settlements[index];
    if (!settlement || settlement.aborted || settlement.gated) continue;
    state.calls = recordTurnCall(
      state.calls,
      { tool: call.name, input: call.arguments, step },
      settlement.failure,
    );
  }
}

/** Records each call's settlement in the order the model made them. A cancel counts before a gate, and a gate before an end. */
async function* settleStepCalls(
  state: StepExecutionState,
  calls: readonly ModelCall[],
  settlements: readonly (ToolExecuteSettlement | undefined)[],
): AsyncGenerator<TurnEvent, StepStop | undefined> {
  const outcomes = new Set<SettledCall>();
  for (const [index, call] of calls.entries()) {
    const settlement = settlements[index];
    if (settlement) outcomes.add(yield* applyToolSettlement(settlement, state, call));
  }
  if (outcomes.has('stop_cancelled')) return 'cancelled';
  if (outcomes.has('gated')) return 'gated';
  return outcomes.has('ended') ? 'ended' : undefined;
}

/** Leaves the turn's stop as a stopped step gives it; false, since no model step follows. */
function endStoppedStep(state: StepExecutionState, stop: StepStop): false {
  if (stop === 'gated') state.lastStop = { kind: 'gate' };
  if (stop === 'ended') {
    state.lastStop = { kind: 'completed' };
    state.endedByStage = true;
  }
  return false;
}

/** Lands the waiting steers, then the late results, between a step's calls and the next model step. */
async function* landBetweenSteps(
  state: StepExecutionState,
  profile: Profile,
  how: Omit<LateResultsAt, 'stage' | 'step'>,
): AsyncGenerator<TurnEvent, void> {
  // why: Steers land once a step, after every call's own post_tool inject, so calls side by side never land one twice; an ended turn reads nothing more, so its steers stay waiting.
  const steers = yield* steersToLand(state, profile, 'post_tool', how.injectWouldExceedMaxSteps);
  if (steers) {
    yield* applyStageInjects(state, 'post_tool', steers.units);
    state.steers?.joined(steers.waiting);
  }
  // why: Late results land once a step too, after its steers, so a step's results stay together.
  const at: Pick<LateResultsAt, 'stage' | 'step'> = { stage: 'post_tool', step: state.stepCount };
  const late = yield* unreadLateResultsAt(state, profile, { ...at, ...how });
  yield* landLateResultsAt(state, profile, late, at);
}

/**
 * Run the model's calls. Each reaches the host as its raw call first, all of them before
 * any runs; their phases then arrive as each tool gives them. With `tools.parallel` they
 * run side by side; otherwise one at a time, in the order the model made them. A call
 * whose `pre_tool` answers `waitFor` starts its body once those calls settle
 * (`step-order.ts`). A call
 * reads the turn's taint, destinations, and visible tools as they stood when the step
 * began: the model chose every call in the step before any of their results came back.
 *
 * Results are recorded in the order the model made the calls, each followed by its
 * `post_tool` inject. A call that gates waits for its own approval while the others run.
 * After the step, any gate stops the turn. A call a stage cancelled stops the turn too,
 * once every result that did come back is recorded.
 */
async function* handleModelCalls(
  outcome: StepOutcome,
  generation: ResolvedGeneration,
  profile: Profile,
  state: StepExecutionState,
  system: BoundSystem,
  {
    onStage,
    signal,
    credentials,
    signInGate,
    resolveHost,
    labelName,
    fetch,
    now,
  }: Partial<TurnRequest> = {},
): AsyncGenerator<TurnEvent, boolean> {
  const { calls: upstreamCalls, reasoning } = outcome;
  if (upstreamCalls.length > 0) recordReply(state, stepReply(outcome), outcome.replyAt);
  const stepId = crypto.randomUUID();
  const leakScope = {
    canary: generation.canary,
    canaryGiven: state.canaryGiven,
    privateSystem: system.private,
  };
  const reply: ToolStageSupport['reply'] = {
    boundary: 'reply',
    scope: scopeOf(resolveGuardrailPolicy(profile.guardrails), {
      ...leakScope,
      givenUrls: state.givenUrls,
      ...(state.ownTools ? { ownTools: state.ownTools } : {}),
      ...(profile.labels ? { labels: profile.labels } : {}),
    }),
  };
  const calls = upstreamCalls.map((call) => {
    const tool = state.tools.get(call.name);
    return {
      ...call,
      operationId: crypto.randomUUID(),
      renders: tool && state.rendered.take(tool, call.arguments, call.callId),
      // why: The host and every `pre_tool` see the call as its tool gets it.
      shown: shownToolArguments({
        tools: state.tools,
        profile,
        name: call.name,
        input: call.arguments,
        scope: leakScope,
        stages: { reply },
      }),
    };
  });
  for (const [index, call] of calls.entries()) {
    const request = stepCallRequest(
      call,
      state.tools,
      {
        ...(index === 0 && reasoning.length ? { reasoning } : {}),
        stepId,
        stepCallCount: calls.length,
        ...(call.renders ? { renders: call.renders } : {}),
      },
      labelName,
    );
    state.allEmittedEvents.push(request);
    yield request;
  }
  const order = stepOrder(
    calls.map((call) => call.callId),
    profileToolsParallel(profile) === true,
    signal,
  );

  const stages: ToolStageSupport = {
    handlers: onStage ? [onStage] : [],
    profile,
    step: state.stepCount,
    history: () => state.currentHistory,
    injectAllowed: profileAllowsInject(profile),
    injectWouldExceedMaxSteps: injectWouldExceedMaxSteps(state.stepCount, generation.maxSteps),
    endAllowed: true,
    host: generation.host,
    signal,
    stepCalls: calls.map((call) => ({ callId: call.callId, tool: call.name, input: call.shown })),
    wait: order.wait,
    drafts: generation.stream !== false,
    changeTools: (_stage, request) => changeStepTools(state, profile, generation, request),
    reply,
  };
  const turn = {
    step: state.stepCount,
    taint: state.taint,
    destinations: state.destinations,
    visible: [...generation.tools.visible],
    ...(isAnswerOnlyStep(profile, generation, state.stepCount)
      ? { mustAnswer: true as const }
      : {}),
    calls: state.calls,
  };
  const execute = (call: (typeof calls)[number]) =>
    forwardToolEvents(
      executeRegisteredTool({
        tools: state.tools,
        execution: generation.execution,
        ...(state.background ? { background: state.background } : {}),
        invocation: {
          model: generation.model,
          input: generation.input,
          history: generation.history,
        },
        ...(state.agents ? { agents: state.agents } : {}),
        profile,
        name: call.name,
        input: call.arguments,
        callId: call.callId,
        fromModel: true,
        ...(call.renders ? { renders: call.renders } : {}),
        ctx: {
          operationId: call.operationId,
          pageExecution: generation.pageExecution,
          sessionPermissions: generation.sessionPermissions,
          path: generation.tools.path,
          turn,
          credentials,
          signInGate,
          resolveHost,
          labelName,
          fetch,
          now,
          host: generation.host,
          resume: undefined,
          signal,
        },
        snapshot: generation.tools,
        stages,
        scope: leakScope,
        openSpan: toolSpanOpener(state),
      }),
      state,
    );
  const settlements = yield* runSideBySide(
    calls.map((call) => inStep(order, call.callId, () => execute(call))),
  );

  // why: A step that must answer refuses every call, whatever its tool. The guard's counts outlive it when the reply is written again.
  if (!turn.mustAnswer) countStepCalls(state, calls, settlements);
  const stop = yield* settleStepCalls(state, calls, settlements);
  if (stop) return endStoppedStep(state, stop);
  if (calls.length === 0) return false;
  // why: post_step reads the step once every call settled; a step stopped, gated or ended has no next step to read what it gives.
  yield* runPostStep({ state, profile, generation, onStage, calls, settlements, signal });
  yield* landBetweenSteps(state, profile, {
    host: generation.host,
    ...(signal ? { signal } : {}),
    ...(stages.injectWouldExceedMaxSteps ? { injectWouldExceedMaxSteps: true } : {}),
  });
  return true;
}

async function* executeAttempt(args: {
  safe: TurnRequest;
  profile: Profile;
  generation: ResolvedGeneration;
  system: BoundSystem;
  provider: TurnModel;
  state: StepExecutionState;
}): AsyncGenerator<
  TurnEvent,
  { latestStructured?: unknown; reply: TurnHistoryMessage[]; replyAt?: number }
> {
  const { profile, generation, system, provider, state } = args;
  let latestStructured: unknown;
  // why: The answer that ends the attempt is not in turn history; a `before_end` inject puts it there first.
  let reply: TurnHistoryMessage[] = [];
  let replyAt: number | undefined;
  // why: Text streams via progressive-yield under egress, thoughts unguarded; validation and egress
  // both hold non-visible events (structured) until the attempt gate, so a policy
  // sees the structured payload before any of it reaches the host.
  const validation = profileTurnOutputs(profile)?.validation;
  const holdLate =
    validation !== undefined ||
    replyIsJudged(resolveGuardrailPolicy(profile.guardrails), TURN_REPLY);
  // why: Buffered delivery holds each attempt's text and media until it passes; streamed delivery shows them live.
  const holdVisible = validation !== undefined && generation.stream === false;

  // why: A reply that spent its steps before it paused has no step left to read the answered call.
  if (isStepLimitReached(state.stepCount, generation.maxSteps ?? 0)) {
    state.lastStop = { kind: 'step_limit' };
  }
  // why: Ceiling is cumulative `state.stepCount` across before_end inject re-entries
  // within this attempt. Validation/egress repair resets stepCount at the start
  // of each attempt cycle.
  while (!isStepLimitReached(state.stepCount, generation.maxSteps ?? 0)) {
    throwIfAborted(args.safe.signal);
    state.stepCount++;
    // why: Mid-loop inject lives on `post_tool` (after tools). Opening inject is `pre_turn`
    // outside this loop.
    const stepResult = yield* executeResumedStep(
      { profile, generation, system, provider, signal: args.safe.signal },
      state,
      { holdLate, holdVisible },
    );
    if (stepResult.latestStructured !== undefined) {
      latestStructured = stepResult.latestStructured;
    }
    reply = stepResult.calls.length > 0 ? [] : stepReply(stepResult);
    replyAt = stepResult.replyAt;
    const executed = yield* handleModelCalls(
      stepResult,
      generation,
      profile,
      state,
      system,
      args.safe,
    );
    if (!executed) {
      break;
    }
    // why: The tools ran and no step is left to read them, so the turn has no answer.
    if (isStepLimitReached(state.stepCount, generation.maxSteps ?? 0)) {
      state.lastStop = { kind: 'step_limit' };
    }
  }

  return { latestStructured, reply, ...(replyAt === undefined ? {} : { replyAt }) };
}

export { executeAttempt };
