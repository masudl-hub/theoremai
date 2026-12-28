import {
  canaryNote,
  contextNote,
  profileCanary,
  userDataNote,
} from '../../../guardrails/canary.ts';
import {
  describeError,
  type ErrorKind,
  errorKind,
  isAbortError,
  TheoremError,
  throwIfAborted,
  withPublicLabels,
} from '../../../guardrails/error.ts';
import { projectGuardrailTurnEvent } from '../../../guardrails/events.ts';
import { labelText } from '../../../guardrails/labels.ts';
import { admitTurnRequest } from '../../../guardrails/sanitize.ts';
import { resolveTraceWriter } from '../../../observability/policy.ts';
import { resolveObservabilityPolicy } from '../../../observability/resolve-policy.ts';
import { writeTrace } from '../../../observability/trace.ts';
import { buildRecord } from '../../../observability/trace-record.ts';
import type { TraceSink } from '../../../observability/trace-sink.ts';
import {
  type SpanHandle,
  startTrace,
  type TraceAttributes,
  traceContent,
} from '../../../observability/trace-span.ts';
import type { ResolvedObservabilityPolicy } from '../../../observability/types.ts';
import { forSummary } from '../../answer-tool.ts';
import { hookFailed } from '../../hook-failure.ts';
import { profileTypesForField } from '../../profile-scope.ts';
import type { ProviderHostOptions } from '../../protocols/runtime.ts';
import { hostAgentModel, nestedTurnModel } from '../../provider-dispatch.ts';
import { profileInputs, requireModelBinding } from '../../registry/catalog.ts';
import type { KernelRegistry } from '../../registry/kernel-registry.ts';
import { profileKeepsThoughts } from '../../registry/profile-outputs.ts';
import { resolveTurnInRegistry } from '../../registry/resolve.ts';
import { type BoundSystem, bindSystem } from '../../system-parts.ts';
import type { AgentCaller } from '../../tools/agent.ts';
import { assertBackgroundCoordinator, type ToolBackgroundSupport } from '../../tools/background.ts';
import { applyT1Policy, cloneTurnToolSnapshot, promoteTurnTools } from '../../tools/resolve.ts';
import type { SteerQueue } from '../../tools/steer.ts';
import type { InvokeToolRequest } from '../../tools/types.ts';
import { keptReply, turnDoneOf } from '../../turn-events.ts';
import type {
  CompactedTurn,
  CompactHistoryRequest,
  CompactionFailure,
  CompactionResult,
  CompactionSignal,
  CompactionSpec,
  ModelBinding,
  ModelId,
  ModelProfile,
  ModelRequest,
  NormalizedTurnRequest,
  Profile,
  ProfileId,
  ResolvedGeneration,
  SessionRequest,
  TurnEvent,
  TurnEventOf,
  TurnHistoryMessage,
  TurnModel,
  TurnRequest,
  TurnTokens,
  TurnToolSnapshot,
} from '../../types.ts';
import { findLast } from '../../util/find-last.ts';
import { detachedTrace } from '../background.ts';
import {
  type CompactionSplit,
  type CompactionTokens,
  type CompactorRun,
  compactedTurn,
  compactionMeter,
  compactionNeeded,
  compactionResult,
  compactorHistory,
  providerSplit,
  resolveCompactionTokens,
  shouldCompact,
  splitForCompaction,
} from '../compaction.ts';
import {
  endThrownSpan,
  endTurnSpan,
  guardrailAttributes,
  guardrailCheckAttributes,
  OutputFold,
  turnSpanOptions,
} from '../turn-trace.ts';
import { sumEventTokens, sumTokens, sumTurnTokens } from '../usage.ts';
import { runAttemptsWithValidation } from './gates.ts';
import { createAgentCaller, NESTED_THROWS, turnError } from './nested.ts';
import { withRefusedMedia } from './refused-media.ts';
import {
  applyTurnStage,
  type LateResultsAt,
  landLateResultsAt,
  unreadLateResultsAt,
} from './stages.ts';
import {
  cutConversation,
  openTurnState,
  type StepExecutionState,
  type TurnTraceState,
} from './state.ts';

function projectForObs(
  event: TurnEvent,
  policy: ResolvedObservabilityPolicy | undefined,
): TurnEvent {
  return projectGuardrailTurnEvent(event, policy?.include.guardrailMatchPreview ?? false);
}

const MS_PER_S = 1000;

/**
 * Record an event as delivered to the host; every yield to the host passes
 * through here, so it is where an error gets the user's wording.
 */
function deliver(ctx: TraceCtx, event: TurnEvent): TurnEvent {
  const out = withPublicLabels(event, ctx.known?.labels);
  if ((out.type === 'text' || out.type === 'structured_draft') && !ctx.shownText) {
    ctx.shownText = true;
    ctx.root.set({ 'theorem.turn.time_to_first_text': ctx.root.msSinceStart() / MS_PER_S });
  }
  ctx.seen.push(out);
  ctx.delivered.add(out, ctx.root.nowUnixNano());
  return out;
}

/**
 * Deliver an event, or for a thought the turn keeps (`ctx.keepsThoughts`), only that the model is
 * thinking.
 * invariant: A kept thought's words never reach the host; the one event in their place has no text.
 */
function* deliverShown(ctx: TraceCtx, event: TurnEvent): Generator<TurnEvent> {
  if (event.type !== 'thought' || !ctx.keepsThoughts) {
    yield deliver(ctx, event);
    return;
  }
  if (ctx.seen.at(-1)?.type !== 'thinking') yield deliver(ctx, { type: 'thinking' });
}

function* emitObservedStage(ctx: TraceCtx, stageEv: TurnEvent): Generator<TurnEvent> {
  yield* deliverShown(ctx, projectForObs(stageEv, ctx.observability));
}

function getCompactionSpec(profile: ModelProfile, modelId: string): CompactionSpec | undefined {
  return profile.models[modelId]?.compaction;
}

/** A turn's tools when it offers none: an agent summarising its own history. */
function noTools(): TurnToolSnapshot {
  return { builtins: [], gated: [], visible: [], executable: [], wire: [] };
}

/**
 * Run `req` as a turn under `parent`: its spans join that record, it writes
 * none of its own, and it shares the record's canaries. A compactor's turn and
 * an agent tool's call both run here.
 */
function runNestedTurn(args: {
  registry: KernelRegistry;
  req: TurnRequest;
  provider: TurnModel;
  parent: SpanHandle;
  canaries: string[];
  agentDepth: number;
  /** Set when an agent above this turn keeps its thoughts, so this one's are kept too. */
  keepsThoughts?: boolean;
  compacting?: TraceCtx['compacting'];
  summarize?: TraceCtx['summarize'];
  steers?: SteerQueue;
}): AsyncGenerator<TurnEvent> {
  const ctx = newTraceCtx(
    args.registry,
    args.req,
    args.parent.child(`invoke_agent ${args.req.profile}`, turnSpanOptions(args.req)),
    args.canaries,
  );
  ctx.agentDepth = args.agentDepth;
  if (args.keepsThoughts) ctx.keepsThoughts = true;
  if (args.compacting) ctx.compacting = args.compacting;
  if (args.summarize) ctx.summarize = args.summarize;
  if (args.steers) ctx.steers = args.steers;
  ctx.observability = resolveObservabilityPolicy(ctx.known?.observability);
  return runTracedTurn(
    ctx,
    nestedTurnModel(args.provider, args.req.profile, args.req.model, args.req),
  );
}

/** What a compaction runs on, and the turn it compacts for. */
interface CompactorArgs {
  registry: KernelRegistry;
  owner: ProfileId;
  model: ModelId;
  split: CompactionSplit;
  /** The turn's own request, or what the host passed of it: its prompt, tools, and saved state. */
  turn: SummarizedTurn;
  spec: CompactionSpec;
  provider: TurnModel;
  parent: SpanHandle;
  canaries: string[];
  signal?: AbortSignal;
}

type SummarizedTurn = CompactedTurn & Pick<TurnRequest, 'providerState'>;

/**
 * The provider's own summary, which leaves the kept messages' thinking good: the turn's prompt and
 * tools over the whole history.
 */
async function runProviderSummary(args: CompactorArgs): Promise<CompactorRun> {
  const { turn } = args;
  const notAsked: CompactorRun = { droppedMedia: 0, failure: { notAsked: true } };
  const split = providerSplit(args.split);
  if (!split) return notAsked;
  const owner = args.registry.profiles.get(args.owner) as ModelProfile;
  const { input, ...taken } = compactedTurn(turn);
  const req: TurnRequest = {
    ...taken,
    profile: args.owner,
    model: args.model === owner.defaultModel ? undefined : args.model,
    providerState: turn.providerState,
    input: { ...input, history: [...split.toCompact, ...split.toRetain] },
    signal: args.signal,
  };
  if (!nestedTurnModel(args.provider, args.owner, args.model, req).summarizes) return notAsked;
  const run = await readSummary(args, 0, {
    req,
    compacting: 'self',
    summarize: {
      messages: split.toCompact.length,
      instructions: labelText('compaction.provider_request', {}, owner.labels),
    },
  });
  return 'summary' in run ? { ...run, split } : run;
}

/**
 * The summary, from whom `spec.writer` names. The compactor is `spec.profile`, or the owner itself on
 * the model it is compacting for, with no tools. It runs as a turn under the span: its spans join
 * that record and it writes none of its own. It also runs where the provider gave no summary.
 * Anything short of a completed, non-empty summary is a failure; the host's abort and
 * `NESTED_THROWS` errors are thrown.
 */
async function runCompactor(args: CompactorArgs): Promise<CompactorRun> {
  if (args.spec.writer !== 'provider') return await runCompactorTurn(args);
  const own = await runProviderSummary(args);
  if ('summary' in own) return own;
  const run = await runCompactorTurn(args);
  const tokens = own.tokens && run.tokens ? sumTokens([own.tokens, run.tokens]) : own.tokens;
  return { ...run, ...(tokens ? { tokens } : {}), providerFailure: own.failure };
}

async function runCompactorTurn(args: CompactorArgs): Promise<CompactorRun> {
  const self = args.spec.profile === undefined;
  const compactorId = args.spec.profile ?? args.owner;
  const compactor = args.registry.profiles.get(compactorId) as ModelProfile;
  const { history, droppedMedia } = compactorHistory(args.split.toCompact, compactor);
  if (history.length === 0) return { droppedMedia, failure: { unreadable: true } };
  const req: TurnRequest = {
    profile: compactorId,
    // why: The turn already passed model selection; its default needs no naming.
    ...(self && args.model !== compactor.defaultModel ? { model: args.model } : {}),
    input: { text: labelText('compaction.request', {}, compactor.labels), history },
    signal: args.signal,
  };
  return await readSummary(args, droppedMedia, { req, compacting: self ? 'self' : 'other' });
}

/**
 * Runs a compactor's turn and reads its summary, or why it gave none.
 *
 * why: No refusal of the provider's own summary is thrown: the compactor's turn comes next, and
 * throws what only the host can fix itself.
 */
async function readSummary(
  args: CompactorArgs,
  droppedMedia: number,
  nested: { req: TurnRequest } & Pick<TraceCtx, 'compacting' | 'summarize'>,
): Promise<CompactorRun> {
  const throws = (kind: ErrorKind) => !nested.summarize && NESTED_THROWS.has(kind);
  const events: TurnEvent[] = [];
  try {
    for await (const event of runNestedTurn({
      registry: args.registry,
      provider: args.provider,
      parent: args.parent,
      canaries: args.canaries,
      agentDepth: 0,
      ...nested,
    })) {
      events.push(event);
    }
  } catch (err) {
    throwIfAborted(args.signal);
    const error = errorKind(err);
    if (throws(error)) throw err;
    return { droppedMedia, failure: { error, errorInternal: describeError(err) } };
  }
  throwIfAborted(args.signal);

  const tokens = sumEventTokens(events);
  const usage = tokens ? { tokens } : {};
  const done = findLast(events, (e): e is TurnEventOf<'done'> => e.type === 'done');
  const stop = done?.stop.kind;
  const reported = turnError(events);
  if (reported && throws(reported.errorKind)) {
    throw new TheoremError(
      reported.errorKind,
      `Compactor '${nested.req.profile}' failed: ${reported.errorInternal ?? reported.error}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const error = reported?.errorKind;
  if (stop !== 'completed' || error) {
    const native = done?.stop.native;
    const reason = reported?.errorInternal ?? (native && `the provider stopped with '${native}'`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return {
      droppedMedia,
      failure: {
        ...(stop ? { stop } : {}),
        ...(error ? { error } : {}),
        ...(reason ? { errorInternal: reason } : {}),
      },
      ...usage,
    };
  }
  const summary = summaryIn(events);
  if (!summary.trim()) {
    return { droppedMedia, failure: { stop, empty: true }, ...usage };
  }
  return {
    summary,
    droppedMedia,
    ...usage,
    ...(nested.summarize ? continuationOf(events) : {}),
  };
}

/** The kept reply's structured output as JSON, else its text. */
function summaryIn(events: TurnEvent[]): string {
  const reply = keptReply(events);
  const structured = findLast(
    reply,
    (e): e is TurnEventOf<'structured'> => e.type === 'structured',
  )?.structured;
  return structured === undefined
    ? reply.flatMap((e) => (e.type === 'text' ? [e.text] : [])).join('')
    : JSON.stringify(structured);
}

/** What a provider's own summary leaves for the next turn: its state, and the thinking it lost. */
function continuationOf(
  events: TurnEvent[],
): Pick<CompactionResult, 'providerState' | 'providerWarning'> {
  const done = findLast(events, (e): e is TurnEventOf<'done'> => e.type === 'done');
  const warned = findLast(
    events,
    (e): e is TurnEventOf<'provider_warning'> => e.type === 'provider_warning',
  );
  return {
    ...(done?.providerState ? { providerState: done.providerState } : {}),
    ...(warned ? { providerWarning: warned.warning } : {}),
  };
}

function lastTokensFromEvents(events: TurnEvent[]): TurnTokens | undefined {
  return findLast(events, (e): e is TurnEventOf<'tokens'> => e.type === 'tokens')?.tokens;
}

/**
 * One compaction decision as `theorem.compaction` attributes. The metered count
 * is absent when it is unknown (meter `input` with no count to read).
 */
function compactionDecision(
  spec: CompactionSpec,
  decision: CompactionTokens | undefined,
  needed: boolean,
): TraceAttributes {
  return {
    timing: spec.timing,
    meter: compactionMeter(spec),
    writer: spec.writer ?? 'compactor',
    budget: spec.maxTokens,
    threshold: spec.compactAt,
    ...(spec.trigger ? { trigger: 'custom' } : {}),
    ...(decision ? { tokens_before: decision.tokens, unknown_media: decision.unknownMedia } : {}),
    needed,
  };
}

/** Why a summary failed, each attribute's name opening with `prefix`. */
function failureAttributes(
  prefix: 'failure' | 'provider_failure',
  failure: CompactionFailure | undefined,
): TraceAttributes {
  if (!failure) return {};
  return {
    ...(failure.stop ? { [`${prefix}_stop`]: failure.stop } : {}),
    ...(failure.error ? { [`${prefix}_error`]: failure.error } : {}),
    ...(failure.errorInternal ? { [`${prefix}_reason`]: traceContent(failure.errorInternal) } : {}),
    ...(failure.empty ? { [`${prefix}_empty`]: true } : {}),
    ...(failure.unreadable ? { [`${prefix}_unreadable`]: true } : {}),
    ...(failure.notAsked ? { [`${prefix}_not_asked`]: true } : {}),
  };
}

/** A compaction that ran, as `theorem.compaction` attributes beside its decision. */
function compactionOutcome(
  result: Omit<CompactionResult, 'toCompact'>,
  messagesBefore: number,
): TraceAttributes {
  return {
    outcome: result.outcome,
    messages_before: messagesBefore,
    messages_after: result.history.length,
    dropped_media: result.droppedMedia,
    ...failureAttributes('failure', result.failure),
    ...failureAttributes('provider_failure', result.providerFailure),
    ...(result.providerWarning ? { provider_state_rebuilt: result.providerWarning.reason } : {}),
    ...(result.summary === undefined ? {} : { summary: traceContent(result.summary) }),
  };
}

/** `shouldCompact`. A trigger that throws gives way to the token threshold, and its crash goes into `crashes`. */
async function compactionDecided(
  decision: CompactionTokens,
  spec: CompactionSpec,
  span: SpanHandle,
  crashes: TurnEventOf<'hook_failed'>[],
): Promise<boolean> {
  try {
    return await shouldCompact(decision, spec);
  } catch (err) {
    crashes.push(hookFailed('compaction.trigger', err, { span }));
    return compactionNeeded(decision.tokens, spec);
  }
}

async function compactHistoryBeforeTurn(args: {
  registry: KernelRegistry;
  owner: ProfileId;
  model: ModelId;
  spec: CompactionSpec;
  history: TurnHistoryMessage[];
  input: TurnRequest['input'];
  turn: SummarizedTurn;
  provider: TurnModel;
  parent: SpanHandle;
  canaries: string[];
  signal?: AbortSignal;
  crashes: TurnEventOf<'hook_failed'>[];
}): Promise<TurnEventOf<'compaction'> | undefined> {
  const decision = await resolveCompactionTokens({
    spec: args.spec,
    input: args.input,
  });
  const needed =
    decision !== undefined &&
    (await compactionDecided(decision, args.spec, args.parent, args.crashes));
  const attributes = compactionDecision(args.spec, decision, needed);
  if (!(needed && decision)) {
    args.parent.event('theorem.compaction', attributes);
    return undefined;
  }
  const split = await splitForCompaction(args.history, args.spec);
  if (split.toCompact.length === 0) {
    args.parent.event('theorem.compaction', attributes);
    return undefined;
  }
  const run = await runCompactor({ ...args, split });
  const { toCompact: _compacted, ...result } = compactionResult(
    split,
    run,
    decision.tokens,
    args.spec,
  );
  args.parent.event('theorem.compaction', {
    ...attributes,
    ...compactionOutcome(result, args.history.length),
  });
  return {
    type: 'compaction',
    timing: 'before',
    meter: decision.meter,
    tokensBefore: decision.tokens,
    unknownMedia: decision.unknownMedia,
    messagesBefore: args.history.length,
    messagesAfter: result.history.length,
    ...result,
  };
}

async function attachAfterCompaction(
  event: TurnEventOf<'done'>,
  args: {
    spec: CompactionSpec;
    history: TurnHistoryMessage[];
    input: TurnRequest['input'];
    seen: TurnEvent[];
    span: SpanHandle;
    crashes: TurnEventOf<'hook_failed'>[];
  },
): Promise<TurnEventOf<'done'>> {
  if (args.history.length === 0) return event;
  const prompt = lastTokensFromEvents(args.seen);
  const decision = await resolveCompactionTokens({
    spec: args.spec,
    input: args.input,
    prompt,
  });
  const needed =
    decision !== undefined &&
    (await compactionDecided(decision, args.spec, args.span, args.crashes));
  args.span.event('theorem.compaction', compactionDecision(args.spec, decision, needed));
  if (!(needed && decision)) return event;
  const signal: CompactionSignal = {
    needed: true,
    meter: decision.meter,
    tokens: decision.tokens,
    unknownMedia: decision.unknownMedia,
    history: args.history,
  };
  if (prompt && prompt.input > 0) {
    signal.promptTokens = prompt.input;
    if (prompt.estimated?.includes('input')) signal.promptTokensEstimated = true;
  }
  return { ...event, compaction: signal };
}

async function* emitTurn(args: {
  registry: KernelRegistry;
  safe: NormalizedTurnRequest;
  profile: Profile;
  generation: ResolvedGeneration;
  system: BoundSystem;
  provider: TurnModel;
  trace: TurnTraceState;
  agents: AgentCaller | undefined;
  background: ToolBackgroundSupport | undefined;
  steers: SteerQueue | undefined;
  /** Filled when the turn opens, so `post_turn` (after compaction-after, or after an abort) reuses it. */
  outState: { state?: StepExecutionState };
}): AsyncGenerator<TurnEvent> {
  const { safe, profile, generation, system, provider } = args;

  const state = openTurnState({
    tools: args.registry.tools,
    profile,
    generation,
    request: safe,
    trace: args.trace,
    ...(args.agents ? { agents: args.agents } : {}),
    ...(args.background ? { background: args.background } : {}),
    ...(args.steers ? { steers: args.steers } : {}),
  });
  args.outState.state = state;
  const opening: Pick<LateResultsAt, 'stage' | 'step'> = { stage: 'pre_turn', step: 0 };
  const late = yield* unreadLateResultsAt(state, profile, {
    ...opening,
    host: generation.host,
    ...(safe.signal ? { signal: safe.signal } : {}),
  });
  yield* landLateResultsAt(state, profile, late, opening);

  const pre = yield* applyTurnStage({
    profile,
    generation,
    state,
    stage: 'pre_turn',
    step: 1,
    onStage: safe.onStage,
    signal: safe.signal,
    host: generation.host,
  });
  if (pre.abort) {
    const stop = {
      kind: 'cancelled' as const,
      ...(typeof pre.abort === 'object' && pre.abort.reason ? { native: pre.abort.reason } : {}),
    };
    const done: TurnEvent = { type: 'done', stop, traceparent: state.trace.root.traceparent() };
    state.allEmittedEvents.push(done);
    yield done;
    yield* applyTurnStage({
      profile,
      generation,
      state,
      stage: 'post_turn',
      step: 1,
      onStage: safe.onStage,
      signal: safe.signal,
      stop,
      host: generation.host,
    });
    return;
  }

  yield* runAttemptsWithValidation(safe, profile, generation, system, provider, state);

  const tokens = sumTurnTokens(state.allEmittedEvents);
  const done = turnDoneOf(
    {
      stop: state.lastStop ?? { kind: 'completed' },
      steps: state.stepCount,
      ...(state.mediaRefused ? { mediaRefused: state.mediaRefused } : {}),
      ...(state.providerState &&
      !cutConversation(state) &&
      !(
        'providerContinuation' in profile && profile.providerContinuation?.history === 'stateless'
      ) &&
      (!state.lastStop || ['completed', 'tool', 'gate', 'step_limit'].includes(state.lastStop.kind))
        ? { providerState: withRefusedMedia(state.providerState, state) }
        : {}),
      traceparent: state.trace.root.traceparent(),
      ...(tokens ? { tokens } : {}),
    },
    cloneTurnToolSnapshot(generation.tools),
  );
  state.allEmittedEvents.push(done);
  yield done;
}

async function* streamTurnEvents(
  ctx: TraceCtx,
  profile: Profile,
  gen: ResolvedGeneration,
  provider: TurnModel,
  compactionSpec: CompactionSpec | undefined,
): AsyncGenerator<TurnEvent> {
  if (!ctx.safe || ctx.system === undefined || !ctx.trace) return;
  for await (const event of emitTurn({
    registry: ctx.registry,
    safe: ctx.safe,
    profile,
    generation: gen,
    system: ctx.system,
    provider,
    trace: ctx.trace,
    agents: ctx.agents,
    background: ctx.background,
    steers: ctx.steers,
    outState: ctx,
  })) {
    const crashes: TurnEventOf<'hook_failed'>[] = [];
    const attached = await maybeAttachAfter(event, ctx, gen, compactionSpec, crashes);
    for (const crash of crashes) yield deliver(ctx, crash);
    const out = projectForObs(attached, ctx.observability);
    yield* deliverShown(ctx, out);

    if (out.type === 'done' && ctx.state) {
      // why: Skip duplicate post_turn when pre_turn abort already emitted it inside emitTurn.
      const alreadyPost = ctx.state.allEmittedEvents.some(
        (e) => e.type === 'stage' && e.stage === 'post_turn',
      );
      if (!alreadyPost) {
        for await (const stageEv of applyTurnStage({
          profile,
          generation: gen,
          state: ctx.state,
          stage: 'post_turn',
          step: Math.max(ctx.state.stepCount, 1),
          onStage: ctx.safe.onStage,
          signal: ctx.safe.signal,
          stop: out.stop,
          host: gen.host,
        })) {
          yield* emitObservedStage(ctx, stageEv);
        }
      }
    }
  }
}

type TraceCtx = {
  /** Set with `compacting: 'self'` when the provider writes the summary, from the whole history. */
  summarize?: ModelRequest['summarize'];
  /** The scope the turn runs in; its nested compaction turn runs there too. */
  registry: KernelRegistry;
  req: TurnRequest;
  /**
   * The request's profile when the scope has it. An unknown profile fails in
   * `resolveTurnInRegistry`; until then its wording and observability are the standard ones.
   */
  known: Profile | undefined;
  seen: TurnEvent[];
  /** Set once the host has been given reply text. */
  shownText?: boolean;
  delivered: OutputFold;
  root: SpanHandle;
  /** Step-state trace handle, once the turn's model binding is known. */
  trace?: TurnTraceState;
  /**
   * Set on the compaction profile's own nested turn, which never compacts:
   * `self` when the agent summarises its own history, and then offers no tools.
   */
  compacting: false | 'self' | 'other';
  /** How many agent tool calls deep this turn runs: 0 for the host's own turn. */
  agentDepth: number;
  /**
   * Whether the host gets `thinking` in place of this turn's thoughts: its own profile keeps them,
   * or an agent that called it does, however far up.
   */
  keepsThoughts: boolean;
  canary: string;
  /** Every canary bound in this record; a nested turn shares its parent's list. */
  canaries: string[];
  system?: BoundSystem;
  generation?: ResolvedGeneration;
  safe?: NormalizedTurnRequest;
  observability?: ResolvedObservabilityPolicy;
  state?: StepExecutionState;
  agents?: AgentCaller;
  background?: ToolBackgroundSupport;
  /** Set on a detached agent call's own turn: what its host tells it while it runs. */
  steers?: SteerQueue;
};

function newTraceCtx(
  registry: KernelRegistry,
  req: TurnRequest,
  root: SpanHandle,
  canaries: string[],
): TraceCtx {
  const known = registry.profiles.find(req.profile);
  return {
    registry,
    req,
    known,
    seen: [],
    delivered: new OutputFold(),
    root,
    compacting: false,
    agentDepth: 0,
    keepsThoughts: known !== undefined && profileKeepsThoughts(known),
    canary: '',
    canaries,
  };
}

function endTurn(ctx: TraceCtx, thrown?: unknown): void {
  const calls = ctx.trace?.calls ?? 0;
  endTurnSpan(ctx.root, {
    seen: ctx.seen,
    delivered: ctx.delivered,
    attempts: calls > 0 ? (ctx.trace?.attempt ?? 0) + 1 : 0,
    calls,
    ...(thrown === undefined ? {} : { thrown }),
  });
}

/** Run a turn under `ctx.root` and close it; an abort ends as a cancelled `done`. */
async function* runTracedTurn(ctx: TraceCtx, provider: TurnModel): AsyncGenerator<TurnEvent> {
  try {
    yield* runTurnBody(ctx, provider);
  } catch (err) {
    if (isAbortError(err)) {
      yield* emitCancelledDoneAfterAbort(ctx);
      endTurn(ctx);
      return;
    }
    endTurn(ctx, err);
    throw err;
  }
  endTurn(ctx);
}

/**
 * The trace record is written however the turn ends, including when the host stops reading early;
 * spans still open then close as `ERROR` / `unclosed`.
 */
async function* tracedTurnInRegistry(
  registry: KernelRegistry,
  req: TurnRequest,
  provider: TurnModel,
  sinkOverride?: TraceSink,
): AsyncGenerator<TurnEvent> {
  const tree = startTrace(`invoke_agent ${req.profile}`, {
    ...turnSpanOptions(req),
    ...(req.traceparent ? { traceparent: req.traceparent } : {}),
  });
  const ctx = newTraceCtx(registry, req, tree.root, []);
  const { sink, policy } = resolveTraceWriter({
    override: sinkOverride,
    observability: ctx.known?.observability,
    guardrails: ctx.known?.guardrails,
  });
  ctx.observability = policy;
  const { background: service } = req;
  if (service) {
    ctx.background = {
      service,
      project: (event) =>
        withPublicLabels(projectForObs(event, ctx.observability), ctx.known?.labels),
      openTrace: () =>
        detachedTrace({
          traceparent: tree.root.traceparent(),
          write: (spans) =>
            writeTrace(
              sink,
              buildRecord({
                spans,
                policy,
                canaries: ctx.canaries,
                ...(req.metadata ? { metadata: req.metadata } : {}),
              }),
              policy,
            ),
        }),
    };
  }
  try {
    yield* runTracedTurn(ctx, provider);
  } finally {
    await writeTrace(
      sink,
      buildRecord({
        spans: tree.collect(),
        policy,
        canaries: ctx.canaries,
        ...(req.metadata ? { metadata: req.metadata } : {}),
      }),
      policy,
    );
  }
}

/** A host abort ends with a cancelled `done` + `post_turn`, not a bare throw. */
async function* emitCancelledDoneAfterAbort(ctx: TraceCtx): AsyncGenerator<TurnEvent> {
  if (ctx.seen.some((e) => e.type === 'done')) return;
  const stop = { kind: 'cancelled' as const };
  const tokens = sumTurnTokens(ctx.seen);
  const done: TurnEvent = {
    type: 'done',
    stop,
    traceparent: ctx.root.traceparent(),
    ...(tokens ? { tokens } : {}),
  };
  const outDone = projectForObs(done, ctx.observability);
  yield deliver(ctx, outDone);

  const profile = ctx.known;
  const gen = ctx.generation;
  if (!(profile && gen && ctx.safe && ctx.trace)) return;

  // why: The turn's own state when it got that far, so post_turn sees the history the model saw.
  const state =
    ctx.state ??
    openTurnState({
      tools: ctx.registry.tools,
      profile,
      generation: gen,
      trace: ctx.trace,
      allEmittedEvents: [...ctx.seen],
    });
  for await (const stageEv of applyTurnStage({
    profile,
    generation: gen,
    state,
    stage: 'post_turn',
    step: Math.max(state.stepCount, 1),
    onStage: ctx.safe.onStage,
    stop,
    host: gen.host,
  })) {
    yield* emitObservedStage(ctx, stageEv);
  }
}

/**
 * A turn's events, each read by `req.onEvent` before the caller gets it. A listener that throws
 * misses that event, and the caller gets a `hook_failed` after it, which the listener never reads.
 */
async function* runTurnInRegistry(
  registry: KernelRegistry,
  req: TurnRequest,
  provider: TurnModel,
  sinkOverride?: TraceSink,
): AsyncGenerator<TurnEvent> {
  for await (const event of tracedTurnInRegistry(registry, req, provider, sinkOverride)) {
    let crashed: TurnEvent | undefined;
    try {
      await req.onEvent?.(event);
    } catch (err) {
      throwIfAborted(req.signal);
      crashed = hookFailed('onEvent', err);
    }
    yield event;
    if (crashed) yield crashed;
  }
}

async function* runTurnBody(ctx: TraceCtx, provider: TurnModel): AsyncGenerator<TurnEvent> {
  assertBackgroundCoordinator(ctx.req.background, ctx.req.execution);
  const checkStart = performance.now();
  const sanitized = admitTurnRequest(ctx.req, ctx.registry.profiles.get(ctx.req.profile));
  const checkMs = performance.now() - checkStart;
  ctx.safe = sanitized.request;
  const hits = sanitized.events.filter((event) => event.type === 'guardrail');
  // why: The check's time rides on its last decision, or on a pass when it found nothing.
  if (hits.length === 0) {
    ctx.root.event(
      'theorem.guardrail',
      guardrailCheckAttributes('input', checkMs, undefined, { stage: 'input', trust: 'untrusted' }),
    );
  }
  for (const event of sanitized.events) {
    if (event.type === 'guardrail') {
      ctx.root.event(
        'theorem.guardrail',
        event === hits.at(-1)
          ? guardrailCheckAttributes('input', checkMs, event.guardrail, event.guardrail)
          : guardrailAttributes(event.guardrail),
      );
    }
    yield deliver(ctx, projectForObs(event, ctx.observability));
  }
  if (sanitized.refusal) throw sanitized.refusal;
  const { profile, generation: gen } = resolveTurnInRegistry(ctx.registry, ctx.safe);
  const t1Policy = await applyT1Policy(ctx.registry.tools, gen.tools, profile, ctx.safe);
  if (t1Policy) {
    yield deliver(ctx, hookFailed('tools.t1Policy', t1Policy.crashed, { span: ctx.root }));
  }
  promoteTurnTools(ctx.registry.tools, gen.tools, ctx.safe.promoted);
  if (ctx.summarize)
    Object.assign(gen, forSummary(gen, profile.labels), { summarize: ctx.summarize });
  else if (ctx.compacting === 'self') gen.tools = noTools();
  gen.builtins = gen.tools.builtins;
  if (gen.canary) gen.canary = await profileCanary(profile.id, gen.resolvedSystem);
  ctx.generation = gen;
  ctx.root.set({ 'theorem.turn.system_lines': [...gen.systemLines] });
  ctx.canary = gen.canary;
  ctx.canaries.push(gen.canary);
  const binding = profile.models[gen.model];
  ctx.trace = { root: ctx.root, attempt: 0, calls: 0, binding };
  if (!ctx.compacting) ctx.agents = agentCallerFor(ctx, provider, binding);

  throwIfAborted(ctx.safe.signal);

  const compactionSpec = ctx.compacting ? undefined : getCompactionSpec(profile, gen.model);
  const crashes: TurnEventOf<'hook_failed'>[] = [];
  const compaction = await maybeCompactBefore(ctx, profile, gen, compactionSpec, provider, crashes);
  for (const crash of crashes) yield deliver(ctx, crash);
  if (compaction) yield deliver(ctx, projectForObs(compaction, ctx.observability));

  ctx.system = bindSystem(gen.resolvedSystem, [
    canaryNote(ctx.canary, profile.labels),
    profileTypesForField('identity.system').includes(profile.type)
      ? userDataNote(profile.labels)
      : '',
    profileInputs(profile)?.context ? contextNote(profile.labels) : '',
  ]);

  yield* streamTurnEvents(
    ctx,
    profile,
    gen,
    afterCompaction(ctx, gen, provider, compaction),
    compactionSpec,
  );
}

/** The turn's model, holding the state the provider's own summary left in place of the host's. */
function afterCompaction(
  ctx: TraceCtx,
  gen: ResolvedGeneration,
  provider: TurnModel,
  compaction: TurnEventOf<'compaction'> | undefined,
): TurnModel {
  if (!(compaction?.providerState && ctx.safe)) return provider;
  const { providerState, history } = compaction;
  ctx.safe = { ...ctx.safe, providerState, input: { ...ctx.safe.input, history } };
  return nestedTurnModel(provider, ctx.safe.profile, gen.model, ctx.safe);
}

/** The turn's agent tool calls: each runs nested under its tool's span, in this record. */
function agentCallerFor(
  ctx: TraceCtx,
  provider: TurnModel,
  own: ModelBinding | undefined,
): AgentCaller {
  return createAgentCaller({
    registry: ctx.registry,
    req: ctx.safe ?? ctx.req,
    provider,
    own,
    depth: ctx.agentDepth,
    keepsThoughts: ctx.keepsThoughts,
    runNested: (nested) =>
      runNestedTurn({ ...nested, registry: ctx.registry, canaries: ctx.canaries }),
  });
}

/**
 * A host's own call's agent tools: the host's provider, or the one `onAgentCall`
 * returns, runs each. Its nested turns bind their canaries into `canaries`.
 */
function invokeAgentCaller(
  registry: KernelRegistry,
  request: InvokeToolRequest,
  canaries: string[],
): AgentCaller {
  return createAgentCaller({
    registry,
    req: request,
    provider: request.provider ? hostAgentModel(registry, request.provider) : undefined,
    own: undefined,
    depth: 0,
    runNested: (nested) => runNestedTurn({ ...nested, registry, canaries }),
  });
}

/**
 * A live session's agent tools: the session's own provider options, or those
 * `onAgentCall` returns, run each. Its nested turns bind their canaries into
 * `canaries`.
 */
function sessionAgentCaller(
  registry: KernelRegistry,
  req: Pick<SessionRequest, 'onAgentCall' | 'metadata'>,
  options: ProviderHostOptions & Pick<TurnRequest, 'execution'>,
  canaries: string[],
): AgentCaller {
  return createAgentCaller({
    registry,
    req: { ...req, execution: options.execution },
    provider: hostAgentModel(registry, options),
    own: undefined,
    depth: 0,
    runNested: (nested) => runNestedTurn({ ...nested, registry, canaries }),
  });
}

/**
 * The turn's provider runs the compactor only when it is the one the compactor
 * would get: a text profile on the same protocol and provider.
 */
function compactorProvider(
  ctx: TraceCtx,
  profile: ModelProfile,
  spec: CompactionSpec,
  provider: TurnModel,
): TurnModel {
  return nestedTurnModel(
    provider,
    spec.profile ?? profile.id,
    spec.profile ? undefined : ctx.req.model,
  );
}

async function maybeCompactBefore(
  ctx: TraceCtx,
  profile: ModelProfile,
  gen: ResolvedGeneration,
  compactionSpec: CompactionSpec | undefined,
  provider: TurnModel,
  crashes: TurnEventOf<'hook_failed'>[],
): Promise<TurnEventOf<'compaction'> | undefined> {
  if (!(compactionSpec?.timing === 'before' && ctx.safe)) return undefined;
  const compactor = compactorProvider(ctx, profile, compactionSpec, provider);
  if (!gen.history?.length) return undefined;
  const compaction = await compactHistoryBeforeTurn({
    registry: ctx.registry,
    owner: profile.id,
    model: gen.model,
    spec: compactionSpec,
    history: gen.history,
    input: ctx.safe.input,
    turn: ctx.safe,
    provider: compactor,
    parent: ctx.root,
    canaries: ctx.canaries,
    signal: ctx.safe.signal,
    crashes,
  });
  if (compaction) gen.history = compaction.history;
  return compaction;
}

async function maybeAttachAfter(
  event: TurnEvent,
  ctx: TraceCtx,
  gen: ResolvedGeneration,
  compactionSpec: CompactionSpec | undefined,
  crashes: TurnEventOf<'hook_failed'>[],
): Promise<TurnEvent> {
  if (!(event.type === 'done' && compactionSpec?.timing === 'after' && ctx.safe)) {
    return event;
  }
  return await attachAfterCompaction(event, {
    spec: compactionSpec,
    history: gen.history ?? [],
    input: ctx.safe.input,
    seen: ctx.seen,
    span: ctx.root,
    crashes,
  });
}

/**
 * `timing: 'after'`: run the compactor on the history `done.compaction` carried,
 * with the same split, failure rules, and trace as `before`. `provider` runs the
 * compactor. `undefined` when the split leaves nothing to compact.
 */
async function compactHistoryInRegistry(
  registry: KernelRegistry,
  req: CompactHistoryRequest,
  provider: TurnModel,
  sinkOverride?: TraceSink,
): Promise<CompactionResult | undefined> {
  const profile = registry.profiles.get(req.profile) as ModelProfile;
  const model = req.model ?? profile.defaultModel;
  const binding = requireModelBinding(profile, model);
  const spec = binding.compaction;
  if (!spec) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id} model '${model}' has no compaction`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const { toCompact, toRetain } = await splitForCompaction(req.history, spec);
  if (toCompact.length === 0) return undefined;
  const split = { toCompact, toRetain: [...toRetain, ...(req.following ?? [])] };

  const turnReq: TurnRequest = {
    profile: req.profile,
    input: {},
    conversationId: req.conversationId,
    projectId: req.projectId,
    links: req.links,
  };
  const tree = startTrace(`invoke_agent ${req.profile}`, {
    ...turnSpanOptions(turnReq),
    ...(req.traceparent ? { traceparent: req.traceparent } : {}),
  });
  const { sink, policy } = resolveTraceWriter({
    override: sinkOverride,
    observability: profile.observability,
    guardrails: profile.guardrails,
  });
  const canaries: string[] = [];
  try {
    const run = await runCompactor({
      registry,
      owner: profile.id,
      model,
      split,
      turn: req,
      spec,
      provider,
      parent: tree.root,
      canaries,
      ...(req.signal ? { signal: req.signal } : {}),
    });
    const result = compactionResult(split, run, req.tokens, spec);
    tree.root.event('theorem.compaction', {
      timing: spec.timing,
      meter: compactionMeter(spec),
      writer: spec.writer ?? 'compactor',
      budget: spec.maxTokens,
      threshold: spec.compactAt,
      tokens_before: req.tokens,
      ...compactionOutcome(result, split.toCompact.length + split.toRetain.length),
    });
    tree.root.end();
    return result;
  } catch (err) {
    endThrownSpan(tree.root, err);
    throw err;
  } finally {
    await writeTrace(
      sink,
      buildRecord({
        spans: tree.collect(),
        policy,
        canaries,
        ...(req.metadata ? { metadata: req.metadata } : {}),
      }),
      policy,
    );
  }
}

export { compactHistoryInRegistry, invokeAgentCaller, runTurnInRegistry, sessionAgentCaller };
