import {
  canaryNote,
  contextNote,
  USER_CLOSE,
  USER_OPEN,
  userDataNote,
} from '../../../guardrails/canary.ts';
import {
  addGivenDestinations,
  addHistoryDestinations,
  addRequestDestinations,
  addResultDestinations,
  type TurnDestinations,
  turnDestinations,
} from '../../../guardrails/destinations.ts';
import { scopeOf } from '../../../guardrails/detect-at.ts';
import {
  addHistoryUrls,
  addRequestUrls,
  addSeenUrls,
  type GivenUrlSets,
  givenUrlSets,
} from '../../../guardrails/egress-urls.ts';
import {
  describeError,
  errorKind,
  TheoremError,
  throwIfAborted,
  toErrorEvent,
  withPublicLabels,
} from '../../../guardrails/error.ts';
import { projectGuardrailTurnEvent } from '../../../guardrails/events.ts';
import { type LabelOverrides, labelText } from '../../../guardrails/labels.ts';
import {
  abortLiveOutboundTurn,
  createLiveOutboundGateSession,
  finalizeLiveOutboundTurn,
  type LiveOutboundGateSession,
  processLiveOutboundBatch,
} from '../../../guardrails/live-outbound-gate.ts';
import type { ResolveHost } from '../../../guardrails/network.ts';
import { admitTurnRequest } from '../../../guardrails/sanitize.ts';
import { lateResultsMessage } from '../../../guardrails/tool-fence.ts';
import { recordTaint } from '../../../guardrails/tool-result.ts';
import type { TurnTaint } from '../../../guardrails/types.ts';
import { resolveObservabilityPolicy } from '../../../observability/resolve-policy.ts';
import type { TraceSink } from '../../../observability/trace-sink.ts';
import { liveToolReadBack } from '../../../providers/live.ts';
import type {
  LiveConnection,
  LiveGoAway,
  LiveQueueItem,
  LiveReopen,
} from '../../../providers/types.ts';
import {
  type CredentialSource,
  isSealedSource,
  memoryCredentialSource,
} from '../../auth/credential-source.ts';
import { historyHash } from '../../checkpoint.ts';
import { hookFailed } from '../../hook-failure.ts';
import { stepReplyMessages } from '../../interaction-parts.ts';
import type { ProviderHostOptions } from '../../protocols/runtime.ts';
import { openRegisteredLiveSession } from '../../provider-live.ts';
import { assertHistoryKept } from '../../provider-runtime.ts';
import { assertTurnContext, profileTakesHostContext } from '../../registry/ingress.ts';
import type { KernelRegistry } from '../../registry/kernel-registry.ts';
import { fillOptions, turnFacts } from '../../registry/options.ts';
import { providerCompleteRequest } from '../../registry/provider-request.ts';
import { resolveTurnInRegistry } from '../../registry/resolve.ts';
import {
  type InjectUnit,
  injectedStageEvent,
  runStage,
  type StageApplyWarning,
  type StageCallBag,
  type StageHandler,
  stageEventFields,
  type ToolListOutcome,
  type ToolListRequest,
  toolListEvents,
  toolListNotApplied,
} from '../../stages.ts';
import { profileAllowsInject, stageAbortStop } from '../../stop.ts';
import { bindSystem } from '../../system-parts.ts';
import type { LabelName } from '../../tools/activity-label.ts';
import type { AgentCaller } from '../../tools/agent.ts';
import {
  assertBackgroundCoordinator,
  type ToolBackgroundService,
  type ToolBackgroundSupport,
} from '../../tools/background.ts';
import { RenderedItems } from '../../tools/client-renderable.ts';
import { callFacts, failedActivity, failureEvent } from '../../tools/events.ts';
import {
  answeredModelParts,
  executeRegisteredTool,
  shownToolArguments,
  type ToolExecuteSettlement,
} from '../../tools/execute.ts';
import {
  answerGatedCall,
  gateExpired,
  resolveGateTtlMs,
  resumeForAnswer,
} from '../../tools/gate-answer.ts';
import type { LiveToolScheduling, ToolLive } from '../../tools/live.ts';
import {
  callsBefore,
  NO_TURN_CALLS,
  recordTurnCall,
  type TurnCalls,
} from '../../tools/loop-guard.ts';
import { formatToolFailureForModel, formatToolResult } from '../../tools/model-text.ts';
import {
  heldOperation,
  type PageToolExecution,
  type ToolExecutionCoordinator,
  unresolvedOperation,
} from '../../tools/operation.ts';
import { ownToolsOf } from '../../tools/project.ts';
import type { ToolRegistry } from '../../tools/registry.ts';
import {
  applyLoadedTools,
  applyT1Policy,
  changeTurnTools,
  cloneTurnToolSnapshot,
  extractLoadedIds,
  profileToolsSpec,
  promoteTurnTools,
  removeTurnTools,
  toolListSteps,
} from '../../tools/resolve.ts';
import type { ToolStageSupport } from '../../tools/stage-run.ts';
import type {
  InvokeToolResume,
  ToolFailure,
  ToolGate,
  ToolPhaseEvent,
  TurnToolSnapshot,
  WireFunctionTool,
} from '../../tools/types.ts';
import { type ModelEvent, type RenderedItem, turnDoneOf } from '../../turn-events.ts';
import type {
  InteractionPart,
  KeyVault,
  LateResultsSource,
  LiveAnswerToolCallArgs,
  LiveAnswerToolCallResult,
  LiveExecuteToolArgs,
  LiveExecuteToolResult,
  LiveProfile,
  LiveSession,
  LiveWakeOutcome,
  ModelRequest,
  Profile,
  ResolvedGeneration,
  SessionRequest,
  ToolId,
  TurnContext,
  TurnEvent,
  TurnHistoryMessage,
  TurnRequest,
} from '../../types.ts';
import { DEFAULT_RESUMED_AFTER_MS, type TurnStage } from '../../vocabulary.ts';
import {
  type LiveInjectMessage,
  liveInjectText,
  prepareLiveContext,
  prepareLiveInboundText,
} from '../live-inbound.ts';
import { assertLiveIngress } from '../live-ingress.ts';
import { EGRESS_FILTERED_STOP } from '../runner/gates.ts';
import { sessionAgentCaller } from '../runner/mod.ts';
import { lateResultsText, unreadLateResults } from '../runner/state.ts';
import { createLineSpeech } from './line-order.ts';
import { type LiveCloser, type LiveTrace, startLiveTrace } from './session-trace.ts';

export type { LiveSession, SessionRequest };

function pageAnswerForLiveRequest(
  page: LiveExecuteToolArgs['page'],
  execution?: PageToolExecution,
) {
  return page ?? (execution ? undefined : { unanswered: true as const });
}

/** Options for opening a live session: the key vault, a provider's own settings, a WebSocket opener, how long a gated call waits for its decision, and the sign-in gate policy. */
export interface RunSessionOptions extends ProviderHostOptions {
  /** The host's keys by slot; the session uses the slots its profile names. */
  vault?: KeyVault;
  /**
   * Milliseconds a gated call waits for its decision. A later decision is refused
   * (`session.gate_expired`), and the model reads the call as abandoned. Unset, the call waits
   * until it is decided or the session closes.
   */
  gateTtlMs?: number;
  /**
   * `hold` (default): a sign-in gate waits for its decision, as any gate does. `answer`: the
   * model reads the gate's pending note at once and the call is released, for a host whose
   * sign-in finishes outside the session. A released call still takes its outcome for
   * `gateTtlMs` (`executeTool` with a decision, or `answerToolCall`), which the model reads as
   * the call's next result; unanswered by then, the model reads that the sign-in expired.
   */
  signInGate?: SignInGatePolicy;
  /**
   * Give each line of the call an id the model can cite, and hand each finished line to the
   * host. Unset, lines get no ids and the host reads them from `events()`.
   */
  lines?: LiveLines;
}

/** How a sign-in gate behaves in a live session: `hold` waits for the decision, `answer` tells the model the sign-in is pending and releases the call. */
export type SignInGatePolicy = 'hold' | 'answer';

/** Who said a line of the call. */
export type LiveLineRole = 'user' | 'assistant';

/** What the model did in its turn besides speaking, as the host received it: a thought, a tool call or a later phase of one, a citation. */
export type LiveLineWork = Extract<TurnEvent, { type: 'thought' | 'tool' | 'citation' }>;

/** One piece of a model line, in the order it was spoken: words the model said, or work it did. */
export type LiveLineEvent = { type: 'text'; text: string } | LiveLineWork;

/**
 * How a line of the call ended. `cut_off`: the session ended while the line's words were still
 * coming: the model was still generating them (it had neither called a tool nor finished
 * generating since), or the provider was still hearing the user's last words (interim). Words
 * that arrive after a call but were spoken before it (no sound of the line came after the call)
 * do not count as still coming. `interrupted`: a model line with words whose turn the user
 * interrupted by speaking over it; it holds the words as far as the transcript got. A cut-off
 * line holds the words as far as they got. `finished`: any other line.
 */
export type LiveLineEnd = 'finished' | 'cut_off' | 'interrupted';

/**
 * One line of the call: all the user said before the model acted on it, or all the model said
 * and did in one turn, and how it ended (`end`). A model line's `events` are its words and its
 * work in the order they were spoken; its words are `text` before trimming, one event for each run
 * of words between work. Words come from a transcript that lags the audio, so each piece of work
 * goes after the words its line's audio had said before it, at the end of that sentence. A turn
 * in which the model worked and said nothing is a line with empty `text`.
 */
export type LiveLine =
  | { id: string; role: 'user'; text: string; end: LiveLineEnd }
  | { id: string; role: 'assistant'; text: string; events: LiveLineEvent[]; end: LiveLineEnd };

/**
 * The host's ids and store for the lines of a live call. The model reads a user line's note
 * before the line (at the opening, then as each user line closes), so it can cite the line it
 * is hearing; it reads the model's own line's note after that line is kept.
 */
export interface LiveLines {
  /** A new id for a line still to come. A failure fails the open, or the line that needed it. */
  reserve(): Promise<string>;
  /** What the model reads to learn a line's id, in the host's words. */
  note(line: { id: string; role: LiveLineRole }): string;
  /**
   * Take a finished line. The session waits for it before the model's next tool call reaches
   * the host, so resolve once the line is the host's (queued durably), not once it is stored
   * far away. A failure ends the session with that error.
   */
  keep(line: LiveLine): Promise<void>;
  /**
   * A kept model line again, with a later phase of a call it holds: the model's turn ended before
   * that call settled (the user spoke over it, or the call ended), so the phase joins the line that
   * holds the call, never a later one. `id` is the kept line's, and `events` are all of its events
   * so far, the later ones last. A line's amends come in order, each after its `keep`. The session
   * waits for an amend before the model's next line or tool call reaches the host, and before the
   * call that carried the phase answers its runner; a failure ends the session with that error,
   * and fails that call.
   */
  amend(line: Extract<LiveLine, { role: 'assistant' }>): Promise<void>;
}

/** A call's answer to the model, kept until it can be sent. */
type HeldAnswer = {
  callId: string;
  name: string;
  readBack: string;
  parts?: InteractionPart[];
  scheduling?: LiveToolScheduling;
};

type HeldCall = {
  operationId: string;
  name: string;
  arguments: Record<string, unknown>;
  /** The step it came in, for the loop guard: the calls of one provider message share it. */
  step: number;
  /** The item it draws for the person; see `ToolCallRequest.renders`. */
  renders?: RenderedItem;
  /**
   * `running` while `executeTool` runs it; a gated call waits for its decision. A `released` call
   * has already answered the model (a sign-in's pending note) and waits for its outcome.
   */
  state: 'open' | 'running' | 'uncertain' | { gate: ToolGate; createdAt: number; released?: true };
  /** The tools this call put on the model's list, by loading them or through its stages. */
  added?: Set<string>;
  /** Settles a released call that waited past `gateTtlMs`. */
  lapse?: ReturnType<typeof setTimeout>;
};

function isUnresolvedOperationError(error: unknown): boolean {
  if (!(error instanceof TheoremError) || !error.copy) return false;
  return 'key' in error.copy
    ? error.copy.key === 'tool.execution_uncertain'
    : error.copy.some((copy) => copy.key === 'tool.execution_uncertain');
}

function isReleased(held: HeldCall): boolean {
  return typeof held.state === 'object' && held.state.released === true;
}

type SettledPhase = Extract<
  ToolPhaseEvent,
  { phase: 'complete' | 'error' | 'gate' | 'background' }
>;

function isSettledPhase(tool: ToolPhaseEvent): tool is SettledPhase {
  return (
    tool.phase === 'complete' ||
    tool.phase === 'error' ||
    tool.phase === 'gate' ||
    tool.phase === 'background'
  );
}

/**
 * The end a run answering `callId` settles: every tool event it carries is that call's, under the
 * call's own operation and name, and the last settled phase among them is the end.
 */
function answeringRunSettles(
  callId: string,
  events: LiveAnswerToolCallArgs['events'],
  owner: Pick<HeldCall, 'operationId' | 'name'>,
  labels: LabelOverrides | undefined,
): SettledPhase {
  let settled: SettledPhase | undefined;
  for (const ev of events) {
    if (ev.type !== 'tool') continue;
    if (ev.tool.phase === undefined || ev.tool.callId !== callId) {
      throw new TheoremError(
        'request',
        `the run answering call ${callId} carries a call of its own (${ev.tool.callId})`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    if (ev.tool.operationId !== owner.operationId || ev.tool.name !== owner.name) {
      throw new TheoremError('request', labelText('session.gate_expired', {}, labels), {
        copy: { key: 'session.gate_expired' },
      });
    }
    if (isSettledPhase(ev.tool)) settled = ev.tool;
  }
  if (!settled) {
    throw new TheoremError('request', `the run answering call ${callId} settled nothing`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  return settled;
}

/** What a call's settled end gives its host, as running the call would have. */
function settledResult(settled: Exclude<SettledPhase, { phase: 'gate' }>): LiveExecuteToolResult {
  if (settled.phase === 'background') return {};
  if (settled.phase === 'error') return { failure: settled.failure };
  return { outputRaw: settled.output, ...(settled.awaiting ? { awaiting: true } : {}) };
}

/**
 * The provider's close after it warned of it (`goAway`): the session's last
 * event, not a failure. Every close fact rides along for the builder; the raw
 * close text is `errorInternal`, which `forClient` strips.
 */
function sessionEndedEvent(
  closed: Extract<LiveQueueItem, { type: 'closed' }>,
  goAway: LiveGoAway,
  labels: LabelOverrides | undefined,
): TurnEvent {
  const internal = closed.error ? describeError(closed.error) : closed.reason;
  return {
    type: 'session',
    session: {
      kind: 'ended',
      ...(goAway.timeLeftMs !== undefined ? { timeLeftMs: goAway.timeLeftMs } : {}),
      message: labelText('live.session_ended', {}, labels),
      ended: {
        cause: 'go_away',
        code: closed.code,
        closedAfterMs: goAway.closedAfterMs,
        ...(closed.error ? { errorKind: errorKind(closed.error) } : {}),
      },
    },
    ...(internal ? { errorInternal: internal } : {}),
  };
}

/**
 * Live ingress takes text in the person's voice or the host's: an inject's messages, or `undefined`
 * when any is not plain user or system text (a live call cannot write the model's own words).
 */
function liveInjectMessages(
  messages: readonly TurnHistoryMessage[],
): LiveInjectMessage[] | undefined {
  const read: LiveInjectMessage[] = [];
  for (const msg of messages) {
    const role = msg.role === 'user' || msg.role === 'system' ? msg.role : undefined;
    const text = role && !msg.parts?.length ? msg.content?.trim() : undefined;
    if (!role || !text) return undefined;
    read.push({ role, text, ...(msg.from ? { from: msg.from } : {}) });
  }
  return read;
}

function assertLiveProfile(profile: Profile): asserts profile is LiveProfile {
  if (profile.type !== 'live') {
    throw new TheoremError(
      'request',
      `runSession requires profile.type 'live' (got '${profile.type}' for ${profile.id})`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/**
 * A loader's answer whose loaded ids and declarations disagree. A granted id with no declaration
 * fails the call: the model would be told it has a tool it cannot call. An id the snapshot does not
 * grant is skipped, as the process that ran the loader skips it.
 */
function loadedAnswerFailure(
  snapshot: TurnToolSnapshot,
  settled: Extract<SettledPhase, { phase: 'complete' }>,
): ToolFailure | undefined {
  const loaded = extractLoadedIds(settled.output) ?? [];
  const declared = settled.loadedTools ?? [];
  const named = new Set(declared.map((wire) => wire.name));
  const undeclared = loaded.filter(
    (id) =>
      snapshot.gated.includes(id) && !named.has(id) && !snapshot.wire.some((w) => w.name === id),
  );
  if (undeclared.length > 0 || [...named].some((name) => !loaded.includes(name))) {
    return {
      code: 'invalid_output',
      kind: 'bad_response',
      message: `the loader's answer loaded ${JSON.stringify(loaded)} and declared ${JSON.stringify([...named])}; answer with the events invokeTool gave`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    };
  }
  return undefined;
}

/**
 * Change the session's tool list as the run that answered a call changed its own, from the events it
 * sent: that run had its own snapshot, and may have run in a process whose registry this one lacks.
 */
function takeAnsweredTools(
  snapshot: TurnToolSnapshot,
  events: readonly TurnEvent[],
  profile: Profile,
): ToolFailure | undefined {
  for (const { declared, unloaded } of toolListSteps(events)) {
    const { failure } = applyLoadedTools(snapshot, declared, profile);
    if (failure) return failure;
    removeTurnTools(
      snapshot,
      unloaded.filter((id) => snapshot.onDemand?.includes(id) && !snapshot.builtins.includes(id)),
    );
  }
  return undefined;
}

/**
 * Change the call's tool list as a stage asked, less what a live call has no way to do: a provider's
 * own tool is fixed when the socket opens, and a tool this process does not hold has no declaration.
 */
function changeSessionTools(
  tools: ToolRegistry,
  snapshot: TurnToolSnapshot,
  request: ToolListRequest,
): ToolListOutcome {
  const warnings: StageApplyWarning[] = [];
  const isBuiltin = (id: ToolId) =>
    snapshot.builtins.includes(id) || tools.get(id)?.type === 'builtin';
  const possible = (field: keyof ToolListRequest): ToolId[] => {
    const ids = (request[field] ?? []).filter((id) => snapshot.onDemand?.includes(id));
    const fixed = ids.filter(isBuiltin);
    const unknown =
      field === 'demote'
        ? []
        : ids.filter((id) => !snapshot.visible.includes(id) && !tools.get(id));
    if (fixed.length > 0) {
      warnings.push(
        toolListNotApplied(field, `a live call cannot change provider tools (${fixed.join(', ')})`), // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    if (unknown.length > 0) {
      warnings.push(
        toolListNotApplied(field, `this process does not hold ${unknown.join(', ')}`), // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    return ids.filter((id) => !fixed.includes(id) && !unknown.includes(id));
  };
  const change = changeTurnTools(tools, snapshot, {
    promote: possible('promote'),
    demote: possible('demote'),
  });
  return { ...change, ...(warnings.length > 0 ? { warnings } : {}) };
}

/**
 * Accept a registry-resolved snapshot from the process that owns the tool
 * registry. The profile's `tools.allow` stays the ceiling: a custom tool id
 * outside it is refused rather than declared.
 */
function sessionSnapshotWithinAllow(
  profile: LiveProfile,
  snapshot: TurnToolSnapshot,
): TurnToolSnapshot {
  const allow = new Set<string>(profile.tools.allow);
  const builtins = new Set<string>(snapshot.builtins);
  const outside = new Set<string>();
  for (const id of [...snapshot.gated, ...snapshot.visible, ...snapshot.executable]) {
    if (!allow.has(id) && !builtins.has(id)) {
      outside.add(id);
    }
  }
  if (outside.size > 0) {
    // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    const detail = `session snapshot declares tools outside tools.allow: ${[...outside].join(', ')}`;
    throw new TheoremError('config', `Profile ${profile.id}: ${detail}`);
  }
  return cloneTurnToolSnapshot(snapshot);
}

function toTurnRequest(req: SessionRequest): TurnRequest {
  return { ...req, input: { text: '', history: req.history, options: req.inputOptions } };
}

/** The host's word on how the session opens: `new`, `continuing`, or left out. Anything else is refused. */
function assertSessionOpens(opens: unknown): void {
  if (opens !== undefined && opens !== 'new' && opens !== 'continuing') {
    throw new TheoremError(
      'request',
      `opens must be 'new' or 'continuing' (got ${JSON.stringify(opens)})`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/**
 * The prompt the session opens with: the greeting on a new call, the resume prompt when the
 * caller was away long enough to notice. The host's `opens` decides which; unset, a session with
 * no history and no native state is new. It is the profile's own copy, so no boundary reads it.
 */
function openingPrompt(
  profile: LiveProfile,
  req: SessionRequest,
  facts: Readonly<Record<string, string>>,
): string | undefined {
  const { greeting, resumed } = profile.live;
  const opensNew =
    req.opens === undefined ? !req.providerState && !req.history?.length : req.opens === 'new';
  if (opensNew) {
    return greeting ? fillOptions(profile, greeting, facts) : undefined;
  }
  if (!resumed || (req.awayMs ?? 0) < (resumed.afterMs ?? DEFAULT_RESUMED_AFTER_MS)) {
    return undefined;
  }
  return fillOptions(profile, resumed.prompt, facts);
}

/** Refuses context the profile's `inputs.context` does not take. */
function assertSessionContext(profile: Profile, context: TurnContext): void {
  assertTurnContext(profile, { profile: profile.id, input: { context } });
}

/** Context read at its boundary: the fenced texts that reach the model, and what matched. */
type OpeningContext = ReturnType<typeof prepareLiveContext> & { ms: number };

function readSessionContext(profile: Profile, context: TurnContext): OpeningContext {
  assertSessionContext(profile, context);
  const start = performance.now();
  const prepared = prepareLiveContext(profile, context);
  return { ...prepared, ms: performance.now() - start };
}

function applyVoiceOverride(
  generation: ResolvedGeneration,
  voice: string | undefined,
): ResolvedGeneration {
  if (!voice || !generation.live) {
    return generation;
  }
  return {
    ...generation,
    live: {
      ...generation.live,
      voice,
    },
  };
}

function applyInitialInput(
  generation: ResolvedGeneration,
  input: InteractionPart[] | undefined,
): ResolvedGeneration {
  if (!input || input.length === 0) {
    return generation;
  }
  return { ...generation, input };
}

async function applyOutbound(
  gate: LiveOutboundGateSession,
  events: TurnEvent[],
  turnPhase: 'streaming' | 'complete' | 'abort',
  onWithhold: () => void,
): Promise<TurnEvent[]> {
  if (turnPhase === 'abort') {
    abortLiveOutboundTurn(gate);
    return events.filter(
      (ev) =>
        ev.type === 'tool' ||
        ev.type === 'session' ||
        (ev.type === 'done' && ev.interrupted === true),
    );
  }

  const batch = await processLiveOutboundBatch(gate, events);
  if (batch.action === 'withhold') {
    onWithhold();
    return [
      ...(batch.events ?? []).filter(
        (event) => !isTurnComplete(event) && event.type !== 'provider_checkpoint',
      ),
      toErrorEvent(batch.error),
    ];
  }
  const out = batch.action === 'emit' ? batch.events : [];
  if (turnPhase !== 'complete') return out;

  // why: The response is whole only once its verdict is in: `turn_complete` and `done` follow what
  // the verdict released, and a withheld response ends on its error.
  const said = out.filter((event) => !isTurnComplete(event) && event.type !== 'done');
  const finalized = await finalizeLiveOutboundTurn(gate);
  if (finalized.action === 'withhold') {
    onWithhold();
    return [
      ...said.filter((event) => event.type !== 'provider_checkpoint'),
      ...(finalized.events ?? []),
      toErrorEvent(finalized.error),
    ];
  }
  return [
    ...said,
    ...(finalized.action === 'emit' ? finalized.events : []),
    ...out.filter(isTurnComplete),
    ...(finalized.action === 'emit' && finalized.refused ? refusedDones(out) : doneEvents(out)),
  ];
}

function doneEvents(events: TurnEvent[]): TurnEvent[] {
  return events.filter((event) => event.type === 'done');
}

/** A refused reply ends `filtered`, as a text turn does; `generation_complete` stays news. */
function refusedDones(events: TurnEvent[]): TurnEvent[] {
  const dones = doneEvents(events);
  const ending = dones.find((event) => !isGenerationDone(event));
  return [
    ...dones.filter(isGenerationDone),
    {
      ...(ending?.type === 'done' && ending.providerState
        ? { providerState: ending.providerState }
        : {}),
      type: 'done',
      stop: EGRESS_FILTERED_STOP,
    },
  ];
}

function isTurnComplete(event: TurnEvent): boolean {
  return event.type === 'session' && event.session.kind === 'turn_complete';
}

function isGenerationDone(event: TurnEvent): boolean {
  return event.type === 'done' && event.stop.kind === 'generation_complete';
}

/** The close of a reply already reported interrupted: only its checkpoint goes on. */
function checkpointOfClose(events: TurnEvent[]): TurnEvent[] {
  return events.flatMap((event): TurnEvent[] => {
    if (event.type !== 'done') return [event];
    return event.providerState
      ? [{ type: 'provider_checkpoint', providerState: event.providerState }]
      : [];
  });
}

/**
 * The output a settled Live call sends upstream, or `undefined` when nothing
 * is sent (a held gate, or no result). The model reads it as the `functionResponse`:
 * the same guarded text a turn sends, never the tool's raw output.
 */
function liveToolOutput(s: ToolExecuteSettlement): string | undefined {
  if (s.gated) return undefined;
  const result = s.modelResult ?? (s.failure ? formatToolFailureForModel(s.failure) : undefined);
  return result ? formatToolResult(result) : undefined;
}

/** What the model reads back from a Live call: the `functionResponse.response` sent. */
function liveReadBack(
  s: ToolExecuteSettlement,
): { text: string; parts?: InteractionPart[] } | undefined {
  const output = liveToolOutput(s);
  return output === undefined
    ? undefined
    : { text: liveToolReadBack(output), parts: s.modelResult?.parts };
}

/**
 * A provider batch as the host receives it: a call's `done` becomes the
 * host's (`turnDoneOf`); `response` stays with the trace, which read the batch.
 */
function hostEventsOf(events: readonly ModelEvent[], snapshot: TurnToolSnapshot): TurnEvent[] {
  return events.flatMap((ev): TurnEvent[] => {
    if (ev.type === 'response' || ev.type === 'reasoning') return [];
    if (ev.type !== 'done') return [ev];
    const { type: _done, ...done } = ev;
    return [turnDoneOf(done, snapshot)];
  });
}

function* drainPendingHostEvents(pendingHostEvents: TurnEvent[]): Generator<TurnEvent> {
  while (pendingHostEvents.length > 0) {
    const pending = pendingHostEvents.shift();
    if (pending) yield pending;
  }
}

function boundaryDoneEvents(
  doneBatch: TurnEvent[],
  turnPhase: string | undefined,
  interrupted: boolean,
  withheld: boolean,
): TurnEvent[] {
  if (doneBatch.length > 0) return doneBatch;
  if (withheld) return [{ type: 'done', stop: EGRESS_FILTERED_STOP }];
  if (turnPhase === 'abort' || interrupted) {
    return [{ type: 'done', stop: { kind: 'interrupted' }, interrupted: true }];
  }
  return [{ type: 'done', stop: { kind: 'completed' } }];
}

/** The model acted on what it heard: it spoke, wrote, or called a tool. */
function isModelAction(event: TurnEvent): boolean {
  if (event.type === 'text' || event.type === 'media') return true;
  if (event.type === 'tool') return event.tool.phase === undefined;
  return event.type === 'evidence' && event.evidence.kind === 'output_transcription';
}

/** A final transcription chunk of `kind`, or `undefined`. */
function finalTranscript(
  event: TurnEvent,
  kind: 'input_transcription' | 'output_transcription',
): string | undefined {
  if (event.type !== 'evidence' || event.evidence.kind !== kind || event.evidence.interim) return;
  return event.text || undefined;
}

/** An interim transcription chunk of `kind`: the words still being heard, or `undefined`. */
function interimTranscript(
  event: TurnEvent,
  kind: 'input_transcription' | 'output_transcription',
): string | undefined {
  if (event.type !== 'evidence' || event.evidence.kind !== kind || !event.evidence.interim) return;
  return event.text;
}

/**
 * Adds a live call to history in place. The words the model said just before
 * it are the same reply, so the call joins that message, as every API reads a
 * reply back.
 */
function joinLiveCall(
  history: TurnHistoryMessage[],
  call: { callId: string; name: string; arguments: Record<string, unknown> },
): void {
  const last = history.at(-1);
  const said =
    last?.role === 'assistant' &&
    !last.tool_calls &&
    !last.parts &&
    typeof last.content === 'string'
      ? last.content
      : undefined;
  if (said !== undefined) history.pop();
  history.push(...stepReplyMessages({ text: said ?? '', calls: [call] }));
}

async function sealLiveCheckpoints(
  events: TurnEvent[],
  history: TurnHistoryMessage[],
  calls: ReadonlyMap<string, HeldCall>,
  keepsHistory: boolean,
): Promise<TurnEvent[]> {
  const sealed: TurnEvent[] = [];
  for (const event of events) {
    if (!keepsHistory && event.type === 'provider_checkpoint') continue;
    if (!keepsHistory && event.type === 'done') {
      const { providerState: _dropped, ...standsAlone } = event;
      sealed.push(standsAlone);
      continue;
    }
    if ((event.type === 'provider_checkpoint' || event.type === 'done') && event.providerState) {
      const covered = [...history];
      for (const [callId, held] of calls) {
        if (covered.some((message) => message.tool_calls?.some((call) => call.id === callId)))
          continue;
        joinLiveCall(covered, { callId, name: held.name, arguments: held.arguments });
      }
      sealed.push({
        ...event,
        ...(event.type === 'provider_checkpoint' ? { history: structuredClone(covered) } : {}),
        providerState: {
          ...event.providerState,
          coveredHistoryLength: covered.length,
          coveredHistoryHash: await historyHash(covered),
        },
      });
    } else sealed.push(event);
  }
  return sealed;
}

function* yieldLiveNonDoneEvents(
  gated: TurnEvent[],
  includeMatch: boolean | undefined,
): Generator<TurnEvent, TurnEvent[]> {
  const doneBatch = gated.filter((ev) => ev.type === 'done');
  for (const ev of gated) {
    if (ev.type === 'done') continue;
    yield projectGuardrailTurnEvent(ev, includeMatch ?? false);
  }
  return doneBatch;
}

function buildLiveSession(args: {
  execution?: ToolExecutionCoordinator;
  background?: ToolBackgroundService;
  pageExecution?: PageToolExecution;
  tools: ToolRegistry;
  profile: LiveProfile;
  canary: string;
  connection: LiveConnection;
  gate: LiveOutboundGateSession;
  /** Every URL the model has been given this session (`GuardrailContext.givenUrls`). */
  givenUrls: GivenUrlSets;
  /** The destinations the model has been given this session, and those this cycle read remotely. */
  destinations: TurnDestinations;
  signal?: AbortSignal;
  onStage?: StageHandler;
  host?: unknown;
  credentials?: CredentialSource;
  resolveHost?: ResolveHost;
  labelName?: LabelName;
  fetch?: typeof fetch;
  now?: () => number;
  sessionPermissions?: string[];
  path?: string;
  snapshot: TurnToolSnapshot;
  /** Seed for StageContext.history (cloned). */
  historySeed?: TurnHistoryMessage[];
  openInitialCycle: boolean;
  /** What the opening request's boundaries matched (seeded history, system text), reported first. */
  requestEvents: readonly TurnEvent[];
  /** The request's context, read before setup; the provider seeds its texts before any input. */
  openingContext?: OpeningContext;
  /** The greeting or resume prompt, sent once the cycle is open. */
  opening?: string;
  trace: LiveTrace;
  /** Runs the agent tools this session's calls reach. */
  agents: AgentCaller;
  gateTtlMs: number | undefined;
  signInGate: SignInGatePolicy;
  lines?: LiveLines;
  /** The first user line's id, reserved before setup so its note rides in the opening seed. */
  firstLineId?: string;
  /** Gives the background calls that settled after their turn (`SessionRequest.lateResults`). */
  lateResults?: LateResultsSource;
}): LiveSession {
  const {
    profile,
    canary,
    connection,
    gate,
    givenUrls,
    destinations,
    signal,
    onStage,
    host: sessionHost,
    resolveHost,
    labelName,
    fetch,
    now,
    path,
    snapshot,
    trace,
    gateTtlMs,
    signInGate,
    lines,
  } = args;
  /** Grows as the user approves `session_consent` tools. */
  let sessionPermissions = args.sessionPermissions;
  /** Where keys typed at sign-in gates go when a call brings no source of its own. */
  const sessionCredentials = args.credentials ?? memoryCredentialSource();
  const calls = new Map<string, HeldCall>();
  /**
   * Calls the provider cancelled that a run may still answer (another process ran them). The model
   * reads nothing of them; an answer joins the call's line only, so the line shows what ran.
   */
  const cancelledCalls = new Map<string, { name: string; operationId: string }>();

  let closed = false;
  let withholdClose = false;
  const pendingHostEvents: TurnEvent[] = [];
  /** Wakes the host's stream when the session queues an event while the model is silent. */
  let wakeHost: (() => void) | undefined;
  const includeMatch = resolveObservabilityPolicy(profile.observability).include
    .guardrailMatchPreview;
  const background: ToolBackgroundSupport | undefined = args.background && {
    service: args.background,
    project: (event) =>
      projectGuardrailTurnEvent(withPublicLabels(event, profile.labels), includeMatch),
    openTrace: (callId) => {
      const { open, hookFailed, finish } = trace.toolRecord(callId);
      return { open, hookFailed, end: finish };
    },
  };

  let cycle: 'idle' | 'open' = 'idle';
  /** The model is answering: it spoke, wrote, or called since the cycle's last boundary. */
  let responding = false;
  /** Answers that came while the model was replying; `endReply` sends them, in order. */
  let waiting: HeldAnswer[] = [];
  /** The model called a `BLOCKING` tool in this reply, so the reply cannot end without answers. */
  let replyWaits = false;
  /** The id of the wake that started the open cycle; its stage events carry it. */
  let cycleWake: string | undefined;
  /** An interrupt ended the reply; its `turnComplete` is still to come. */
  let cutOff = false;
  /**
   * A stage stopped the reply, and the provider cannot: its output is dropped until the provider
   * ends it. `armed`: the model had not answered yet, so its next reply is the one dropped.
   */
  let muted: 'off' | 'armed' | 'on' = 'off';
  /** Input landed while this cycle was already open: if an interrupt ends it, that input opens the next. */
  let ingressInCycle = false;
  let cycleStep = 0;
  /** What this cycle's tool results read from outside the host; a cycle starts clean, as a turn does. */
  let cycleTaint: TurnTaint | undefined;
  /** The model's calls this cycle, for the loop guard; a cycle starts clean, as a turn does. */
  let cycleCalls: TurnCalls = NO_TURN_CALLS;
  /** The provider messages read so far; the calls of one are one step. */
  let callStep = 0;
  /** What this cycle's calls have drawn for the person, by number. */
  let cycleRendered = new RenderedItems();
  const history: TurnHistoryMessage[] = args.historySeed?.length
    ? (structuredClone(args.historySeed) as TurnHistoryMessage[])
    : [];
  /** Serialize stage + ingress so concurrent send* cannot interleave cycles. */
  let ingressChain: Promise<void> = Promise.resolve();
  /** The user line ids asked of the host so far, in order. */
  let reserving: Promise<void> = Promise.resolve();
  /** Sends the call's greeting before the person's first input, once; set when the call has one. */
  let greetFirst: () => void = () => {};

  const noteGiven = (text: string) => {
    addSeenUrls(givenUrls.request, text);
    addGivenDestinations(destinations, text);
  };

  /** Text the session wrote in the user's place (an inject): its own history entry, no line. */
  const recordUserText = (text: string) => {
    const trimmed = text.trim();
    if (!trimmed) return;
    history.push({ role: 'user', content: trimmed });
    noteGiven(trimmed);
  };

  /** A host's inject, kept in history as the system message it was. */
  const recordSystemText = (text: string, from?: 'server') => {
    history.push({ role: 'system', content: text, ...(from ? { from } : {}) });
    noteGiven(text);
  };

  /**
   * The user's line being heard: the id its note gave the model, the words so far, the words the
   * provider is still hearing (its latest interim transcript, until a final one replaces it), and
   * whether its `line` event went to the host.
   */
  let userLine: {
    id: Promise<string> | undefined;
    text: string;
    interim: string;
    announced: boolean;
  } = {
    id: args.firstLineId === undefined ? undefined : Promise.resolve(args.firstLineId),
    text: '',
    interim: '',
    announced: false,
  };
  /** A new line id from the host, reserved ahead of the line that takes it. */
  const reserveAhead = (host: LiveLines): Promise<string> => {
    const reserved = host.reserve();
    // why: A failure is reported where the id is needed; a line never opened needs no id.
    reserved.catch(() => undefined);
    return reserved;
  };
  /** The id of the model's next line, reserved ahead so its `line` event never waits on the host. */
  let assistantLineId: Promise<string> | undefined = lines ? reserveAhead(lines) : undefined;
  /** The model's line this turn has had its `line` event. */
  let assistantAnnounced = false;
  /** What the model has said this turn: one line, kept when the turn ends. */
  let assistantLine = '';
  /**
   * What the model has said since the person last spoke, across its turns. A reply the person cut
   * off or the host stopped counts as unsaid: they did not hear it whole.
   */
  let saidSinceUser = '';
  /** What the model has said and done this turn, in order, as the host received it. */
  let assistantEvents: LiveLineEvent[] = [];
  /** The audio of the model's line, so its work is kept where it was spoken. */
  const lineSpeech = createLineSpeech();
  /**
   * The model's words for its line are still coming: words arrived, and since them the model has
   * neither called a tool nor finished generating. A session ending now cuts those words off.
   */
  let assistantSpeaking = false;
  /** Words the model said, joined to the words before them when no work came between. */
  const sayInLine = (said: string) => {
    const last = assistantEvents.at(-1);
    if (last?.type === 'text') last.text = `${last.text}${said}`;
    else assistantEvents.push({ type: 'text', text: said });
  };
  /**
   * A model line on its way to the host or kept there. `id` is set once the host reserved it;
   * `sent` counts the events the host has of it.
   */
  type ModelLine = {
    id?: string;
    text: string;
    events: LiveLineEvent[];
    sent: number;
    end: LiveLineEnd;
  };
  /** The closed model line that holds each call, so a later phase of the call joins that line. */
  const lineOfCall = new Map<string, ModelLine>();
  /**
   * The host's line writes, in order: each line's keep, then its amends. A failed write fails
   * every write after it, and whatever waits on them.
   */
  let lineWrites: Promise<void> = Promise.resolve();
  const writeLine = (write: () => Promise<void>): Promise<void> => {
    const written = lineWrites.then(write);
    lineWrites = written;
    // why: Whoever waits on `lineWrites` (the stream, the call, the close) reports a failure.
    written.catch(() => undefined);
    return written;
  };
  /** Send the host what a closed model line has that the host does not. */
  const amendLine = (line: ModelLine) =>
    writeLine(async () => {
      if (!lines || line.id === undefined || line.sent === line.events.length) return;
      const events = [...line.events];
      line.sent = events.length;
      await lines.amend({ id: line.id, role: 'assistant', text: line.text, events, end: line.end });
    });
  /** The call a piece of work belongs to, when it belongs to one. */
  const callOfWork = (work: LiveLineWork): string | undefined =>
    work.type === 'tool' ? work.tool.callId : work.type === 'citation' ? work.callId : undefined;
  /**
   * A host's event as part of the model's line, when the host keeps lines and it is work: the
   * closed line holding its call when there is one, else the line the model is on. Settles once
   * the host has it: the amend of the closed line, or at once for the line the model is on.
   */
  const noteLineWork = (event: TurnEvent): Promise<void> => {
    if (!lines) return Promise.resolve();
    const delivered = withPublicLabels(event, profile.labels);
    if (
      delivered.type !== 'thought' &&
      delivered.type !== 'tool' &&
      delivered.type !== 'citation'
    ) {
      return Promise.resolve();
    }
    const callId = callOfWork(delivered);
    const holder = callId === undefined ? undefined : lineOfCall.get(callId);
    if (!holder) {
      assistantEvents.push(delivered);
      lineSpeech.mark(delivered, assistantLine.length);
      return Promise.resolve();
    }
    holder.events.push(delivered);
    return amendLine(holder);
  };
  /** The note of the next user line, sent to the model before its words; history keeps it once the line closes. */
  let openLineNote =
    lines && args.firstLineId !== undefined
      ? lines.note({ id: args.firstLineId, role: 'user' })
      : undefined;
  /** The context the socket holds outside history: the opening context, then the host's latest. */
  let contextGiven: readonly string[] = args.openingContext?.texts ?? [];
  const loader = profileToolsSpec(profile)?.t2Loader;
  /**
   * A declared tool's live settings, which set how the model takes each answer to its call. They
   * are read from the declaration, so a session with no registry of its own has them too.
   */
  const liveOf = (name: string): ToolLive | undefined =>
    snapshot.wire.find((tool) => tool.name === name)?.live;
  /** The function tools the open socket declares. */
  let declared = new Set(snapshot.wire.map((tool) => tool.name));
  /**
   * A reopen that declares the tools the socket lacks. Once a call that added one has answered,
   * every call's answer waits in `answers` until the model's reply ends; then the socket reopens and
   * they go to the new one. A call that adds more while the reopen runs waits in `later`, for the
   * next one. With no answer to carry, a stage asked for it: `afterTurn` waits for the open turn to
   * end, and `again` is a stage that asked while the reopen ran.
   */
  type Reopen = {
    answers: HeldAnswer[];
    started: boolean;
    sentDuring: Set<string>;
    later: HeldAnswer[];
    afterTurn: boolean;
    again: boolean;
  };
  let reopen: Reopen | undefined;
  const queueReopen = (answers: HeldAnswer[], afterTurn = false) => {
    reopen = { answers, started: false, sentDuring: new Set(), later: [], afterTurn, again: false };
    startReopen();
  };
  const socketLacks = (wire: WireFunctionTool) => !declared.has(wire.name);
  /** Whether `held` put a tool on the list that the open socket does not declare. */
  const addedToSocket = (held: HeldCall) =>
    snapshot.wire.some((wire) => held.added?.has(wire.name) && socketLacks(wire));
  /** Notes on `held` what the events of its run put on the list. */
  const noteAdded = (held: HeldCall, events: readonly TurnEvent[]) => {
    for (const { declared: added } of toolListSteps(events)) {
      held.added ??= new Set();
      for (const wire of added) held.added.add(wire.name);
    }
  };
  /**
   * Reopen for tools no answer brings. `afterTurn`: the open turn ends first, since what the person
   * says before the model answers is lost with the socket.
   */
  const declareAdded = (how: { afterTurn?: boolean } = {}) => {
    if (closed || !snapshot.wire.some(socketLacks)) return;
    if (!reopen) queueReopen([], how.afterTurn);
    else if (reopen.started) reopen.again = true;
  };

  const hearUser = (text: string, typed: boolean) => {
    saidSinceUser = '';
    userLine.text = typed && userLine.text ? `${userLine.text} ${text}` : `${userLine.text}${text}`;
    noteGiven(text);
  };

  const recordAssistantText = (text: string) => {
    if (!text) return;
    const last = history.at(-1);
    if (last?.role === 'assistant' && typeof last.content === 'string' && !last.tool_calls) {
      last.content = `${last.content}${text}`;
      return;
    }
    history.push({ role: 'assistant', content: text });
  };

  const recordToolSettle = (
    tool: { name: string; callId: string; arguments: Record<string, unknown> },
    readBack: string,
    parts?: InteractionPart[],
  ) => {
    joinLiveCall(history, tool);
    history.push({
      role: 'tool',
      tool_call_id: tool.callId,
      name: tool.name,
      content: readBack,
      ...(parts?.length ? { parts } : {}),
    });
    addSeenUrls(givenUrls.tools, readBack);
  };

  /** Hand the host an event; settles once a closed line it joins has it (`noteLineWork`). */
  const enqueuePending = (ev: TurnEvent): Promise<void> => {
    const tagged =
      ev.type === 'stage' && !('wake' in ev) && cycleWake !== undefined
        ? { ...ev, wake: cycleWake }
        : ev;
    const projected = projectGuardrailTurnEvent(tagged, includeMatch);
    const noted = noteLineWork(projected);
    pendingHostEvents.push(projected);
    const wake = wakeHost;
    wakeHost = undefined;
    wake?.();
    return noted;
  };

  for (const ev of args.requestEvents) enqueuePending(ev);

  const hostEventQueued = (): Promise<'queued'> =>
    pendingHostEvents.length > 0
      ? Promise.resolve('queued')
      : new Promise((resolve) => {
          wakeHost = () => resolve('queued');
        });

  const assertOpen = () => {
    if (closed) {
      throw new TheoremError('request', 'Live session is closed'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
  };

  const sendInput = (input: InteractionPart) => {
    assertOpen();
    connection.sendInput(input);
  };

  /**
   * Send the model a call's answer. When it has spoken since the person did, the answer ends with
   * what it said: a result prompts the model to speak, and it may give the same answer again.
   */
  const sendAnswer = ({ callId, name, readBack, parts, scheduling }: HeldAnswer) => {
    const said = saidSinceUser.trim();
    // invariant: Only the wire carries the note; history and events keep the plain read-back.
    const output =
      said && scheduling !== 'SILENT'
        ? `${readBack}\n\n${labelText('session.said_before_result', { said }, profile.labels)}`
        : readBack;
    connection.sendToolResponse(callId, name, output, parts, scheduling);
  };

  const answerModel = (
    callId: string,
    held: HeldCall,
    readBack: string,
    parts?: InteractionPart[],
  ) => {
    const scheduling = liveOf(held.name)?.scheduling;
    recordToolSettle({ name: held.name, callId, arguments: held.arguments }, readBack, parts);
    assertOpen();
    const answer: HeldAnswer = {
      callId,
      name: held.name,
      readBack,
      ...(parts ? { parts } : {}),
      ...(scheduling ? { scheduling } : {}),
    };
    const loads = addedToSocket(held);
    // why: A reopen that carries no answer holds none back: the model may be waiting on this one.
    if (reopen && !reopen.started && (loads || reopen.answers.length > 0)) {
      reopen.answers.push(answer);
      reopen.afterTurn = false;
      startReopen();
      return;
    }
    if (reopen?.started && loads) {
      reopen.later.push(answer);
      return;
    }
    if (!reopen && loads) {
      queueReopen([answer]);
      return;
    }
    if (waitsForReply(scheduling)) waiting.push(answer);
    else sendNow(answer);
  };

  const sendNow = (answer: HeldAnswer) => {
    if (reopen?.started) reopen.sentDuring.add(answer.callId);
    sendAnswer(answer);
  };

  /**
   * An answer waits while the model replies: sent sooner, it is read before the model's words are
   * all said, and the model says them again. A tool set to `INTERRUPT` or `SILENT` does not wait.
   */
  const waitsForReply = (scheduling: LiveToolScheduling | undefined): boolean =>
    responding && !replyWaits && scheduling !== 'INTERRUPT' && scheduling !== 'SILENT';

  /** The model's reply is over: the answers that waited for its end go now. */
  const endReply = (interrupted: boolean) => {
    responding = false;
    replyWaits = false;
    // why: The person did not hear a reply that was cut off, so it counts as unsaid.
    if (interrupted) saidSinceUser = '';
    const due = waiting;
    waiting = [];
    if (closed) return;
    // why: The words that cut the reply off keep a reopen waiting for the turn they open, and the
    // model needs the answers in that turn.
    const nextTurnFirst = reopen?.afterTurn && interrupted && ingressInCycle;
    // why: A stage can take off again what the reopen was to declare; then the socket stays.
    const reopens = reopen && (reopen.answers.length > 0 || snapshot.wire.some(socketLacks));
    for (const answer of due) {
      // why: The open socket closes next, so an answer sent to it would get no reply.
      if (reopen && !reopen.started && reopens && !nextTurnFirst) reopen.answers.push(answer);
      else sendNow(answer);
    }
    if (due.length > 0) landAfterAnswer();
  };

  /** What the new socket is seeded with: history, less the answers it is sent after setup, plus what is open. */
  const reseed = (answered: ReadonlySet<string>): TurnHistoryMessage[] => {
    const seed = (structuredClone(history) as TurnHistoryMessage[]).filter(
      (message) =>
        message.role !== 'tool' ||
        message.tool_call_id === undefined ||
        !answered.has(message.tool_call_id),
    );
    for (const [callId, held] of calls) {
      if (seed.some((message) => message.tool_calls?.some((call) => call.id === callId))) continue;
      joinLiveCall(seed, { callId, name: held.name, arguments: held.arguments });
    }
    if (openLineNote) seed.push({ role: 'system', content: openLineNote });
    const heard = userLine.text.trim();
    if (heard) seed.push({ role: 'user', content: heard });
    return seed;
  };

  /**
   * Once the model's reply has ended, close the socket and open one that declares the added
   * tools, seeded with the call so far; the held answers follow the seed, so the model goes on.
   */
  const startReopen = () => {
    const pending = reopen;
    if (!pending || pending.started || responding || closed) return;
    if (pending.afterTurn && cycle === 'open') return;
    // why: A stage can take off again what it was to declare, before the turn it waits for ends.
    if (pending.answers.length === 0 && !snapshot.wire.some(socketLacks)) {
      reopen = undefined;
      return;
    }
    pending.started = true;
    const end = trace.reconnect(snapshot.wire.filter(socketLacks).map((tool) => tool.name));
    const opened = connection.reopen((): LiveReopen => {
      const answered = new Set([
        ...[...pending.answers, ...waiting].map((answer) => answer.callId),
        ...pending.sentDuring,
      ]);
      const next = {
        wireTools: structuredClone(snapshot.wire),
        history: reseed(answered),
        context: [...contextGiven],
      };
      declared = new Set(next.wireTools.map((tool) => tool.name));
      trace.rebind(next);
      return next;
    });
    for (const answer of pending.answers) sendAnswer(answer);
    opened.then(
      () => {
        end();
        reopen = undefined;
        if (pending.later.length > 0) queueReopen(pending.later);
        else if (pending.again) declareAdded({ afterTurn: true });
      },
      (failure: unknown) => end(failure),
    );
  };

  /** A call that ends with nothing for the model to read; the tools it added still need a socket. */
  const letGo = (callId: string, held: HeldCall) => {
    calls.delete(callId);
    if (addedToSocket(held)) declareAdded();
  };

  /** Lands what waited for a call to settle, behind the answer just sent. */
  const landAfterAnswer = () => {
    if (hasDeferred()) {
      void withIngress(() => {
        if (cycle === 'open') landDeferred('post_tool');
      }).catch(() => undefined);
    }
    void landLateResultsBeside('post_tool', cycleStep);
  };

  const settleHeld = (
    callId: string,
    held: HeldCall,
    readBack: string,
    parts?: InteractionPart[],
  ) => {
    clearTimeout(held.lapse);
    calls.delete(callId);
    answerModel(callId, held, readBack, parts);
    // why: The call's answer is sent first, so what landed late follows it, as in a text turn; an
    // answer that waits for the reply's end lands it then.
    if (waiting.length === 0) landAfterAnswer();
  };

  /**
   * A call another process ran, whose answer the kernel refuses: the model reads the failure, and
   * `post_tool` in that process read the answer.
   */
  const settleHeldFailure = (callId: string, held: HeldCall, failure: ToolFailure) => {
    const readBack = formatToolResult(formatToolFailureForModel(failure));
    enqueuePending(
      failureEvent(
        {
          name: held.name,
          callId,
          operationId: held.operationId,
          activityFailed: failedActivity(held.name, profile.labels),
        },
        failure,
        readBack,
      ),
    );
    settleHeld(callId, held, readBack);
  };

  /**
   * A released call nobody answered in time settles as expired through its run, as a held call
   * that lapses does: `post_tool` reads it, and the model reads that it expired.
   */
  const lapseReleased = async (callId: string, held: HeldCall): Promise<void> => {
    if (closed || calls.get(callId) !== held || typeof held.state !== 'object') return;
    const signIn = held.state.gate.kind === 'auth';
    const resume = {
      granted: false as const,
      cause: 'expired' as const,
      ...(signIn ? { signIn } : {}),
    };
    await runHeld(callId, held, held.arguments, resume, {});
  };

  /** A lapse no caller waits for reports its crash on the session's events. */
  const lapseUnawaited = (callId: string, held: HeldCall) => {
    lapseReleased(callId, held).catch((error) => {
      enqueuePending(hookFailed('execution', error, { callId }));
    });
  };

  /** A closed session answers nothing more. */
  const stopLapses = () => {
    for (const held of calls.values()) clearTimeout(held.lapse);
  };

  /**
   * A call that ran into `gate`. A sign-in gate this session answers at once tells the model its
   * pending note and releases the call; a call already released stays released. Either waits for
   * its outcome, for `gateTtlMs` when it is set. False: the call is not released, and the caller holds it.
   */
  const releaseGated = (
    callId: string,
    held: HeldCall,
    wasReleased: boolean,
    gate: ToolGate,
    readBack: string | undefined,
  ): boolean => {
    const answersNow = signInGate === 'answer' && gate.kind === 'auth' && readBack !== undefined;
    if (!answersNow && !wasReleased) return false;
    if (answersNow) answerModel(callId, held, readBack);
    clearTimeout(held.lapse);
    held.state = { gate, createdAt: Date.now(), released: true };
    held.lapse =
      gateTtlMs === undefined
        ? undefined
        : setTimeout(() => lapseUnawaited(callId, held), gateTtlMs);
    return true;
  };

  /**
   * Hold each call the model makes. A provider cancel lets go of a call that is not running; with
   * `lines`, a run may still answer it, for its line only (`cancelledCalls`).
   */
  const holdCalls = (events: readonly ModelEvent[]) => {
    callStep += 1;
    for (const ev of events) {
      if (ev.type !== 'tool') continue;
      const tool = ev.tool;
      if (tool.phase === undefined) {
        if (liveOf(tool.name)?.behavior === 'BLOCKING') replyWaits = true;
        const registered = args.tools.get(tool.name);
        const renders = registered && cycleRendered.take(registered, tool.arguments, tool.callId);
        calls.set(tool.callId, {
          name: tool.name,
          arguments: tool.arguments,
          step: callStep,
          ...(renders ? { renders } : {}),
          operationId: tool.operationId ?? crypto.randomUUID(),
          state: 'open',
        });
        continue;
      }
      const held = calls.get(tool.callId);
      if (!held) continue;
      if (tool.phase === 'cancel' && held.state !== 'running' && held.state !== 'uncertain') {
        clearTimeout(held.lapse);
        calls.delete(tool.callId);
        if (lines) {
          cancelledCalls.set(tool.callId, { name: held.name, operationId: held.operationId });
        }
      }
    }
  };

  const closeSocket = (code: number, reason: string, initiator: LiveCloser) => {
    trace.socketClosed(code, reason, initiator);
    connection.close(code, reason);
  };

  /** A `done` names the response span it ends. */
  const stampDone = (ev: TurnEvent): TurnEvent => {
    if (ev.type !== 'done') return ev;
    const traceparent = trace.responseTraceparent();
    return traceparent ? { ...ev, traceparent } : ev;
  };

  /**
   * Starts `stage` beside the ingress. Its `stage` event is queued before this returns, under the
   * wake of the cycle it ran for; `settled` gives what the handler answered. No input waits on it.
   */
  const startCycleStage = async (
    stage: TurnStage,
    extra?: StageCallBag,
  ): Promise<{ settled: Promise<StageAnswer> }> => {
    const wake = cycleWake;
    const queue = (ev: TurnEvent) =>
      enqueuePending(ev.type === 'stage' && wake !== undefined ? { ...ev, wake } : ev);
    const gen = runStage({
      ...extra,
      stage,
      step: Math.max(1, cycleStep),
      history,
      handlers: onStage ? [onStage] : [],
      guardrails: profile.guardrails,
      // why: A live call has no request to refuse; a blocked inject is not sent and the call goes on.
      injectBlock: 'drop',
      injectAllowed: profileAllowsInject(profile),
      hostContextAllowed: profileTakesHostContext(profile),
      host: sessionHost,
      signal,
      span: trace.root,
    });
    // invariant: `runStage` yields its stage event before it calls a handler.
    const first = await gen.next();
    if (first.done) return { settled: Promise.resolve(first.value) };
    queue(first.value);
    const settled = trace.ingress.wait(`onStage:${stage}`, async () => {
      let step = await gen.next();
      while (!step.done) {
        queue(step.value);
        step = await gen.next();
      }
      return step.value;
    });
    settled.catch(() => undefined);
    return { settled };
  };

  /** The text to send, or `undefined` when a match blocks it: the message does not reach the model. */
  const readLiveText = (text: string): string | undefined => {
    const start = performance.now();
    const prepared = prepareLiveInboundText(profile, text);
    trace.inboundCheck(performance.now() - start, prepared.guardrail);
    if (prepared.guardrail) enqueuePending(prepared.guardrail);
    return prepared.text;
  };

  /** Context is background: it joins no history and opens no cycle, and its addresses count as given. */
  const noteContext = (read: OpeningContext) => {
    trace.inboundCheck(read.ms, read.guardrails[0]);
    for (const guardrail of read.guardrails) enqueuePending(guardrail);
    for (const text of read.texts) {
      addSeenUrls(givenUrls.request, text);
      addGivenDestinations(destinations, text);
    }
  };

  const landContext = (context: TurnContext) => {
    const read = readSessionContext(profile, context);
    noteContext(read);
    contextGiven = read.texts;
    for (const text of read.texts) {
      assertOpen();
      connection.sendContext(text);
    }
  };

  /** `record` takes the user's typed line as it crossed, unwrapped. */
  const ingestPreparedLiveText = (text: string, record: (crossed: string) => void) => {
    const safe = readLiveText(text);
    if (safe === undefined) return;
    record(safe.slice(USER_OPEN.length + 1, -(USER_CLOSE.length + 1)));
    sendInput({ type: 'text', text: safe });
    trace.ingress.write();
  };

  /**
   * Reserve the next user line's id beside the ingress, and tell the model once the host gives it.
   * No input waits on the reserve; ids are reserved in the order the lines opened.
   */
  const reserveUserLine = (host: LiveLines): Promise<string> => {
    const reserved = reserving.then(() =>
      trace.ingress.wait('lines.reserve', () => host.reserve()),
    );
    reserving = reserved.then(
      () => undefined,
      () => undefined,
    );
    const noted = reserved.then(async (id) => {
      await withIngress(() => {
        if (closed) return;
        openLineNote = host.note({ id, role: 'user' });
        connection.sendContext(openLineNote);
      });
      return id;
    });
    // why: A failure is reported where the id is needed, when its line closes; a line never
    // spoken needs no id.
    noted.catch(() => undefined);
    return noted;
  };

  /**
   * Close the user's line: one history entry, kept under the id the model was given. A session
   * ending while words are still interim keeps them too, as a cut-off line: the host showed them.
   */
  const closeUserLine = async (ending: boolean) => {
    const { id: lineId, text: heard, interim } = userLine;
    const end: LiveLineEnd = ending && interim.trim() ? 'cut_off' : 'finished';
    const text = (end === 'cut_off' ? `${heard}${interim}` : heard).trim();
    if (!text) return;
    openLineNote = undefined;
    userLine = {
      id: lines && !ending ? reserveUserLine(lines) : undefined,
      text: '',
      interim: '',
      announced: false,
    };
    if (!lines || !lineId) {
      history.push({ role: 'user', content: text });
      return;
    }
    const id = await lineId;
    history.push(
      { role: 'system', content: lines.note({ id, role: 'user' }) },
      { role: 'user', content: text },
    );
    await writeLine(() => lines.keep({ id, role: 'user', text, end }));
  };

  /** Close the model's line at the end of its turn: kept, then its note goes to the model. */
  const closeAssistantLine = async (ending: boolean, interrupted = false) => {
    const text = assistantLine.trim();
    // why: words come from the transcript, which lags the audio; work goes where it was spoken.
    const events = lineSpeech.order(assistantEvents);
    // why: words that came after a call but were spoken before it, its line's work last, end in it.
    const speaking = assistantSpeaking && events.at(-1)?.type === 'text';
    assistantLine = '';
    assistantEvents = [];
    assistantSpeaking = false;
    if (!lines || (!text && !events.some((event) => event.type !== 'text'))) return;
    const lineId = assistantLineId;
    assistantLineId = ending ? undefined : reserveAhead(lines);
    assistantAnnounced = false;
    // why: words that ended in a tool call or a finished generation were said whole, even when
    // the session ends before the turn does (the model hung up, or the user did while it worked).
    const line: ModelLine = {
      text,
      events,
      sent: 0,
      // why: the page stops playing a reply the user spoke over, so its words were not all heard.
      end: ending && speaking ? 'cut_off' : interrupted && text ? 'interrupted' : 'finished',
    };
    // why: A phase of a call this line holds may arrive from here on, while the line is being kept.
    for (const event of events) {
      if (event.type === 'tool') lineOfCall.set(event.tool.callId, line);
    }
    await writeLine(async () => {
      const id = await (lineId ?? lines.reserve());
      line.id = id;
      const kept = [...line.events];
      line.sent = kept.length;
      await lines.keep({ id, role: 'assistant', text, events: kept, end: line.end });
    });
    await amendLine(line);
    const { id } = line;
    if (id === undefined) return;
    const note = lines.note({ id, role: 'assistant' });
    history.push({ role: 'system', content: note });
    if (ending) return;
    await withIngress(() => {
      if (!closed) connection.sendContext(note);
      return Promise.resolve();
    });
  };

  /** The model's line an event opens or joins: its words, or work that no closed line holds. */
  const joinsModelLine = (event: TurnEvent): boolean => {
    if (event.type === 'text' || event.type === 'thought') return true;
    if (event.type === 'evidence') return event.evidence.kind === 'output_transcription';
    if (event.type === 'tool') return event.tool.phase === undefined;
    if (event.type !== 'citation') return false;
    return event.callId === undefined || !lineOfCall.has(event.callId);
  };

  /** The `line` event an event needs before it: the first of its line's events to reach the host. */
  const lineOpenedBy = async (event: TurnEvent): Promise<TurnEvent | undefined> => {
    if (!lines) return;
    if (event.type === 'evidence' && event.evidence.kind === 'input_transcription') {
      if (userLine.announced || !userLine.id) return;
      userLine.announced = true;
      return { type: 'line', line: { id: await userLine.id, role: 'user' } };
    }
    if (assistantAnnounced || !assistantLineId || !joinsModelLine(event)) return;
    assistantAnnounced = true;
    return { type: 'line', line: { id: await assistantLineId, role: 'assistant' } };
  };

  /**
   * Record a batch in order, and hand it back with each line's `line` event before the line's
   * first event. The user's line closes when the model acts on it, so a tool call reaches the
   * host only once the line before it is kept.
   */
  const recordLines = async (events: readonly TurnEvent[]): Promise<TurnEvent[]> => {
    await lineWrites;
    const writes = events.some((event) => event.type === 'text');
    const withLines: TurnEvent[] = [];
    for (const event of events) {
      if (isModelAction(event)) await closeUserLine(false);
      const opened = await lineOpenedBy(event);
      if (opened) withLines.push(opened);
      withLines.push(event);
      const heard = finalTranscript(event, 'input_transcription');
      if (heard) {
        hearUser(heard, false);
        userLine.interim = '';
      }
      const hearing = interimTranscript(event, 'input_transcription');
      if (hearing !== undefined) {
        userLine.interim = hearing;
        if (hearing.trim()) saidSinceUser = '';
      }
      const said =
        event.type === 'text'
          ? event.text
          : writes
            ? undefined
            : finalTranscript(event, 'output_transcription');
      if (said) {
        recordAssistantText(said);
        assistantLine += said;
        saidSinceUser += said;
        assistantSpeaking = true;
        if (lines) sayInLine(said);
      }
      if ((event.type === 'tool' && event.tool.phase === undefined) || isGenerationDone(event)) {
        assistantSpeaking = false;
      }
      void noteLineWork(projectGuardrailTurnEvent(event, includeMatch));
    }
    return withLines;
  };

  /** The turn ended: what the user said that drew no reply, then what the model said. */
  const closeTurnLines = async (interrupted = false) => {
    await closeUserLine(false);
    await closeAssistantLine(false, interrupted);
  };

  let linesEnded: Promise<void> | undefined;
  let linesEndReported = false;
  /** Keep the lines still open as the session ends, once; no note follows, the model is gone. */
  const startEndLines = (): Promise<void> => {
    if (!linesEnded) {
      linesEnded = closeUserLine(true)
        .then(() => closeAssistantLine(true))
        .then(() => lineWrites);
      // why: `endLines` reports the failure; a session no one closes has no one to tell.
      linesEnded.catch(() => undefined);
    }
    return linesEnded;
  };
  /**
   * A closed session's answer to a call: its phases join the kept line that holds the call, and
   * the model reads nothing. The lines the close keeps go first, so the call has its line.
   */
  const amendClosedLine = async (callId: string, events: readonly TurnEvent[]) => {
    await startEndLines();
    if (!lineOfCall.has(callId)) {
      throw new TheoremError('request', `no kept line holds call ${callId}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    await Promise.all(
      events
        .filter((ev) => ev.type !== 'done')
        .map((ev) => noteLineWork(projectGuardrailTurnEvent(ev, includeMatch))),
    );
  };
  /** An answer's line write, which its host waits on and which reports its own failure. */
  const answeredWrite = (write: Promise<unknown>): Promise<void> => {
    const amended = write.then(() => undefined);
    // why: The host that answered waits on `amended`; one that does not must not crash its process.
    amended.catch(() => undefined);
    return amended;
  };
  const endLines = async () => {
    try {
      await startEndLines();
    } catch (err) {
      // why: The stream and `close()` both end the session; the failure reaches the first only.
      if (linesEndReported) return;
      linesEndReported = true;
      throw err;
    }
  };

  /**
   * Write each inject whole into the open cycle (no re-entry into pre_turn),
   * then record the named ones that landed. An inject live cannot write as
   * text is refused whole with a stage warning, never written in part.
   */
  /** The `injectId`s that landed in this call, and those of them that landed in the open cycle. */
  const landedInjectIds = new Set<string>();
  let cycleInjectIds: string[] = [];
  /** A cycle that ended interrupted or cancelled was not heard whole: its injects may land again. */
  const forgetCycleInjects = () => {
    for (const id of cycleInjectIds) landedInjectIds.delete(id);
    cycleInjectIds = [];
  };
  const landInject = (
    stage: TurnStage,
    units: readonly InjectUnit[],
    extra?: { callId?: string; toolName?: string },
  ) => {
    const landed: InjectUnit[] = [];
    for (const unit of units) {
      // invariant: A named inject lands once in the call. Stages run beside the ingress, so two can
      // answer with the same item before the host learns that one landed.
      if (unit.id !== undefined && landedInjectIds.has(unit.id)) continue;
      const messages = liveInjectMessages(unit.messages);
      if (!messages) {
        enqueuePending({
          ...stageEventFields(stage, extra),
          stageWarnings: [
            {
              code: 'inject_invalid_messages',
              field: 'inject',
              message:
                'live ingress takes plain-text user or system inject messages only; inject refused', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
            },
          ],
        });
        continue;
      }
      assertLiveIngress(profile, 'text');
      // why: `runStage` read the inject at `injected`, as a turn does; a block left it out.
      for (const message of messages) {
        const { sent, kept } = liveInjectText(message);
        if (message.role === 'user') recordUserText(kept);
        else recordSystemText(kept, message.from);
        sendInput({ type: 'text', text: sent });
      }
      landed.push(unit);
      if (unit.id !== undefined) {
        landedInjectIds.add(unit.id);
        cycleInjectIds.push(unit.id);
      }
    }
    const event = injectedStageEvent(stage, landed, extra);
    if (event) enqueuePending(event);
    return landed.length;
  };

  /**
   * Asks `lateResults` at `stage`: what it gave, or `undefined` when nothing can land (no source,
   * a closed call, steering off mid-reply, or a source that threw, reported as `hook_failed`).
   * `opening` asks for the turn about to open.
   */
  const readLateResults = async (
    stage: LateStage,
    how: { opening?: boolean } = {},
  ): Promise<LateGiven | undefined> => {
    const source = args.lateResults;
    if (!source || closed) return undefined;
    if (stage !== 'pre_turn' && !profileAllowsInject(profile)) return undefined;
    const step = Math.max(1, how.opening ? cycleStep + 1 : cycleStep);
    try {
      const given = await trace.ingress.wait(`lateResults:${stage}`, () =>
        source({ stage, step, host: sessionHost, ...(signal ? { signal } : {}) }),
      );
      return closed ? undefined : given;
    } catch (err) {
      throwIfAborted(signal);
      enqueuePending(hookFailed('lateResults', err, { stage, span: trace.root }));
      return undefined;
    }
  };

  /**
   * Lands what `given` holds that the call does not hold yet: one message the model reads as tool
   * results, then the `late_results` event. True when something landed.
   */
  const landLateResults = (stage: LateStage, given: LateGiven | undefined): boolean => {
    if (!given || closed) return false;
    const unread = unreadLateResults(history, given);
    if (unread.length === 0) return false;
    const step = Math.max(1, cycleStep);
    const { text, operationIds, reads } = lateResultsText(unread, profile.labels);
    for (const { readBack, result } of reads) {
      if (result?.provenance) {
        cycleTaint = recordTaint(cycleTaint, result.provenance, result.suspicious);
        addResultDestinations(destinations, result, result.provenance);
      }
      addSeenUrls(givenUrls.tools, readBack);
    }
    const inReply = stage !== 'pre_turn';
    const message = lateResultsMessage(text, operationIds, inReply);
    givenUrls.own.add(message);
    history.push(message);
    sendInput({ type: 'text', text });
    enqueuePending({ type: 'late_results', text, operationIds, stage, step, inReply });
    return true;
  };

  /**
   * The moment a result asked for at `asked` (in the cycle numbered `step`) may land now: the open
   * turn's opening while the model has not answered, or the `post_tool` that asked while its turn
   * is open. `undefined`: it waits for the next moment.
   */
  const momentNow = (asked: TurnStage, step: number): 'pre_turn' | 'post_tool' | undefined => {
    if (cycle !== 'open') return undefined;
    if (!responding) return 'pre_turn';
    if (asked === 'post_tool' && cycleStep === step) return 'post_tool';
    return undefined;
  };

  /** Results that came after their moment, for the next one: a call's `post_tool` or the next turn. */
  let deferredInjects: InjectUnit[] = [];
  let deferredLate: LateGiven[] = [];
  const hasDeferred = () => deferredInjects.length > 0 || deferredLate.length > 0;

  /** Lands every deferred result at `at`; the count of injects and late-result messages landed. */
  const landDeferred = (at: 'pre_turn' | 'post_tool'): number => {
    const units = deferredInjects;
    const late = deferredLate;
    deferredInjects = [];
    deferredLate = [];
    let landed = units.length > 0 ? landInject(at, units) : 0;
    for (const given of late) if (landLateResults(at, given)) landed += 1;
    return landed;
  };

  /** With no turn open, what waits opens the next one, whose opening lands it. */
  const openForDeferred = () => {
    if (cycle !== 'open' && hasDeferred() && !closed) openCycleIfNeeded();
  };

  /**
   * Lands what a stage asked at `asked` answered, once it settles: now when the call allows,
   * else at the next moment. Nothing is dropped. True when something landed now.
   */
  const landArrived = (
    asked: TurnStage,
    step: number,
    units: readonly InjectUnit[],
    given?: LateGiven,
  ): boolean => {
    if (closed || (units.length === 0 && !given?.length)) return false;
    const at = momentNow(asked, step);
    if (at) {
      const injected = units.length > 0 ? landInject(at, units) : 0;
      const late = given ? landLateResults(at, given) : false;
      return injected > 0 || late;
    }
    deferredInjects.push(...units);
    if (given?.length) deferredLate.push(given);
    openForDeferred();
    return false;
  };

  /** Reads `lateResults` beside the ingress, so no input waits on it; what it gives lands as it arrives. */
  const landLateResultsBeside = (stage: LateStage, step: number): Promise<boolean> => {
    if (!args.lateResults) return Promise.resolve(false);
    const landing = readLateResults(stage).then(async (given) => {
      if (!given?.length) return false;
      let landed = false;
      await withIngress(() => {
        landed = landArrived(stage, step, [], given);
      });
      return landed;
    });
    return landing.catch(() => false);
  };

  /** Changes the call's tools as a stage beside the ingress asked, and reports it. */
  const changeCycleTools = (stage: 'pre_turn' | 'before_end', asked: StageAnswer) => {
    if (closed || !(asked.promote || asked.demote)) return;
    const change = changeSessionTools(args.tools, snapshot, asked);
    for (const event of toolListEvents(stage, change)) enqueuePending(event);
    if (change.loaded.length > 0) declareAdded({ afterTurn: stage === 'pre_turn' });
  };

  /** A stage answered `abort` after its turn ended: reported, and the call goes on. */
  const abortTooLate = (stage: TurnStage) =>
    enqueuePending({
      ...stageEventFields(stage),
      stageWarnings: [
        {
          code: 'abort_too_late',
          field: 'abort',
          message: 'abort came after its turn ended; the call went on', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        },
      ],
    });

  /** A stage's `abort` ends the open cycle: a cancelled `done`, then `post_turn`, beside the ingress. */
  const cancelCycle = (abort: true | { reason?: string }) => {
    const stop = stageAbortStop(abort);
    // why: The provider has no way to stop a reply, so the session stops passing it on.
    muted = responding ? 'on' : 'armed';
    forgetCycleInjects();
    // why: Idle first, so a boundary the provider sends meanwhile does not end the cycle again.
    cycle = 'idle';
    endReply(true);
    enqueuePending({ type: 'done', stop, interrupted: true });
    void startCycleStage('post_turn', { stop }).catch(() => undefined);
    cycleWake = undefined;
  };

  /**
   * The turn's opening moment, beside the ingress: `pre_turn`, then the late results. A wake gives
   * what it read beforehand (`given`); a turn the person opened reads them here. It settles once
   * both have landed or been put off to the next moment.
   */
  const openingMoment = async (given?: LateGiven): Promise<Opened> => {
    const step = cycleStep;
    const late = given === undefined ? landLateResultsBeside('pre_turn', step) : undefined;
    const { settled } = await startCycleStage('pre_turn');
    const pre = await settled;
    let opened: Opened = { aborted: false, landed: false };
    await withIngress(() => {
      if (pre.abort) {
        // why: The input already went; an abort still stops the turn while it is open, and a reply
        // already under way is cut off. A turn that already ended cannot be stopped.
        if (cycle === 'open' && cycleStep === step) {
          cancelCycle(pre.abort);
          opened = { aborted: true, landed: false };
        } else {
          abortTooLate('pre_turn');
        }
        return;
      }
      changeCycleTools('pre_turn', pre);
      opened = { aborted: false, landed: landArrived('pre_turn', step, pre.inject, given) };
    });
    if (late && (await late)) opened = { ...opened, landed: true };
    return opened;
  };

  /**
   * Opens a cycle when none is open, and lands what waits for it. Its opening runs beside the
   * ingress: `opening` settles once that has landed. Nothing here waits on the host.
   */
  const openCycleIfNeeded = (wake?: string, given?: LateGiven): { opening: Promise<Opened> } => {
    if (cycle === 'open') {
      ingressInCycle = true;
      return { opening: Promise.resolve({ aborted: false, landed: false }) };
    }
    cycle = 'open';
    cycleWake = wake;
    ingressInCycle = false;
    cycleStep += 1;
    cycleTaint = undefined;
    cycleCalls = NO_TURN_CALLS;
    cycleRendered = new RenderedItems();
    destinations.remote.clear();
    cycleInjectIds = [];
    const waited = landDeferred('pre_turn');
    const opening = openingMoment(given).then((opened) =>
      waited > 0 ? { ...opened, landed: true } : opened,
    );
    opening.catch(() => undefined);
    return { opening };
  };

  const endCycleAroundDone = async function* (doneEvents: TurnEvent[]): AsyncGenerator<TurnEvent> {
    if (cycle !== 'open') {
      for (const ev of doneEvents) yield ev;
      return;
    }
    const done = doneEvents.find((e) => e.type === 'done');
    const stop = done?.stop;
    const step = cycleStep;
    const interrupted = done?.interrupted === true;
    if (interrupted || stop?.kind === 'interrupted' || stop?.kind === 'cancelled') {
      forgetCycleInjects();
    }
    // why: The reply's end waits on no host read: before_end answers when it settles, and what it
    // gives lands at the next moment the call allows, which opens the next turn when none is open.
    const before = await startCycleStage('before_end', { stop });
    void landLateResultsBeside('before_end', step);
    for (const ev of doneEvents) {
      yield ev;
    }
    await startCycleStage('post_turn', { stop });
    cycle = 'idle';
    cycleWake = undefined;
    // why: Between turns is the one moment a reopen that waits for the turn has; input opens the next.
    // The words that interrupted this reply are already with the socket, so it waits for their turn.
    if (!(interrupted && ingressInCycle)) startReopen();
    void before.settled
      .then((answer) =>
        withIngress(() => {
          // why: Tools first, so the model that reads an inject landing here has them.
          if (answer.abort) abortTooLate('before_end');
          else changeCycleTools('before_end', answer);
          landArrived('before_end', step, answer.inject);
        }),
      )
      .catch(() => undefined);
    if (hasDeferred()) await withIngress(() => openForDeferred());
  };

  const withIngress = (fn: () => void | Promise<void>): Promise<void> => {
    const flush = async () => {
      await fn();
      await trace.ingress.wait('flush', () => connection.flush?.());
    };
    const settled = trace.ingress.queue();
    const next = ingressChain.then(flush, flush);
    ingressChain = next.then(settled, settled);
    return next;
  };

  /**
   * Run a held call through the registry, with stages. A gate holds it for its
   * decision; any other settlement answers the model and lets it go.
   */
  const runHeldCore = async (
    callId: string,
    held: HeldCall,
    input: unknown,
    resume: InvokeToolResume | undefined,
    per: Pick<LiveExecuteToolArgs, 'credentials' | 'host' | 'page'>,
  ): Promise<LiveExecuteToolResult> => {
    const waiting = held.state;
    const wasReleased = isReleased(held);
    held.state = 'running';
    const host = per.host ?? sessionHost;
    const record = trace.toolRecord(callId);
    let dispatched = false;
    const exec = executeRegisteredTool({
      onDispatch: () => {
        dispatched = true;
      },
      tools: args.tools,
      agents: args.agents,
      execution: args.execution,
      background,
      profile,
      name: held.name,
      input,
      callId,
      fromModel: resume === undefined,
      ...(held.renders ? { renders: held.renders } : {}),
      ctx: {
        operationId: held.operationId,
        sessionPermissions,
        credentials: per.credentials ?? sessionCredentials,
        resolveHost,
        labelName,
        fetch,
        now,
        path,
        signal,
        resume,
        host,
        // why: A call opens no second line to the page, so a call the page did not answer is not held for it.
        page: pageAnswerForLiveRequest(per.page, args.pageExecution),
        pageExecution: args.pageExecution,
        turn: {
          step: Math.max(1, cycleStep),
          taint: cycleTaint,
          destinations,
          calls: callsBefore(cycleCalls, held.step),
        },
      },
      snapshot,
      stages: {
        handlers: onStage ? [onStage] : [],
        profile,
        step: Math.max(1, cycleStep),
        history: () => history,
        injectAllowed: profileAllowsInject(profile),
        host,
        signal,
        changeTools: (_stage, request) => changeSessionTools(args.tools, snapshot, request),
        reply: replyRead(),
      },
      scope: gate.context,
      openSpan: record.open,
      readBack: liveReadBack,
    });

    let s: ToolExecuteSettlement;
    try {
      while (true) {
        const next = await exec.next();
        if (next.done) {
          s = next.value;
          break;
        }
        noteAdded(held, [next.value]);
        enqueuePending(next.value);
      }
    } catch (err) {
      // invariant: A dispatched call with no outcome cannot regain approval authority.
      const unresolved = dispatched || isUnresolvedOperationError(err);
      held.state = unresolved ? 'uncertain' : waiting;
      if (unresolved && !isUnresolvedOperationError(err))
        throw unresolvedOperation(
          errorKind(err),
          'The held call was dispatched and did not settle, so its effects are unknown', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
          err,
        );
      throw err;
    } finally {
      record.finish();
    }

    if (s.gated) {
      if (!releaseGated(callId, held, wasReleased, s.gated, s.gateReadBack)) {
        held.state = { gate: s.gated, createdAt: Date.now() };
      }
      return { gated: s.gated };
    }

    if (s.aborted) {
      // why: A stage stopped the call. The model still reads an answer, or it
      // waits for one; then the open cycle ends cancelled, as a turn does.
      const output = liveToolOutput(s);
      if (output === undefined) letGo(callId, held);
      else settleHeld(callId, held, output, s.modelResult?.parts);
      const { aborted, failure } = s;
      await withIngress(() => {
        if (cycle === 'open') cancelCycle(aborted);
      });
      return {
        outputRaw: s.outputRaw,
        outputModel: s.modelResult,
        failure,
        awaiting: s.awaiting,
      };
    }

    if (resume === undefined) {
      cycleCalls = recordTurnCall(
        cycleCalls,
        { tool: held.name, input, step: held.step },
        s.failure,
      );
    }
    if (s.modelResult?.provenance) {
      cycleTaint = recordTaint(cycleTaint, s.modelResult.provenance, s.modelResult.suspicious);
      addResultDestinations(destinations, s.modelResult, s.modelResult.provenance);
    }

    const { pendingInject } = s;
    if (pendingInject) {
      await withIngress(() => {
        openCycleIfNeeded();
        landInject('post_tool', pendingInject, { callId, toolName: held.name });
      });
    }

    const output = liveToolOutput(s);
    if (output === undefined) letGo(callId, held);
    else settleHeld(callId, held, output, s.modelResult?.parts);

    return {
      outputRaw: s.outputRaw,
      outputModel: s.modelResult,
      failure: s.failure,
      awaiting: s.awaiting,
    };
  };

  const runHeld = async (...input: Parameters<typeof runHeldCore>) => {
    const ran = runHeldCore(...input);
    // why: A phase of this call that joined a closed line is the host's before the call answers,
    // whether it answers with its outcome or fails (as it does once the session is closed).
    await ran.then(
      () => lineWrites,
      () => lineWrites,
    );
    const result = await ran;
    await connection.flush?.();
    return result;
  };

  const gateExpiredError = (callId: string) =>
    // labels-exempt: developer contract / internal diagnostic — the user reads session.gate_expired
    new TheoremError('request', `gate ${callId} expired`, {
      copy: { key: 'session.gate_expired' },
    });

  const gateLapsed = (held: HeldCall): boolean =>
    typeof held.state === 'object' && gateExpired(held.state.createdAt, Date.now(), gateTtlMs);

  /**
   * The held call `callId`, when it can run now. A gate that waited past
   * `gateTtlMs` is settled (a held one as abandoned, a released one as lapsed;
   * the model reads that), then refused.
   */
  const takeHeld = async (callId: string, operationId?: string): Promise<HeldCall> => {
    const held = calls.get(callId);
    if (!held || held.state === 'running') {
      throw new TheoremError('request', `call ${callId} is not waiting to run`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    if (operationId !== undefined && operationId !== held.operationId) {
      throw new TheoremError('request', labelText('session.gate_expired', {}, profile.labels), {
        copy: { key: 'session.gate_expired' },
      });
    }
    if (held.state === 'uncertain') throw heldOperation('uncertain');
    if (gateLapsed(held)) {
      if (isReleased(held)) await lapseReleased(callId, held);
      else
        await runHeld(callId, held, held.arguments, resumeForAnswer({ decision: 'abandon' }), {});
      throw gateExpiredError(callId);
    }
    return held;
  };

  /** How what a call makes for the person is read: as this session's reply is. */
  const replyRead = (): ToolStageSupport['reply'] => ({
    boundary: 'live_reply',
    scope: scopeOf(gate.policy, gate.context),
  });

  /** The model's call as the host is shown it: its arguments as the tool gets them. */
  const asToolGetsIt = (event: TurnEvent): TurnEvent => {
    if (event.type !== 'tool' || event.tool.phase !== undefined) return event;
    const { name, arguments: input } = event.tool;
    const shown = shownToolArguments({
      tools: args.tools,
      profile,
      name,
      input,
      scope: gate.context,
      stages: { reply: replyRead() },
    });
    const renders = calls.get(event.tool.callId)?.renders;
    return {
      ...event,
      tool: {
        ...event.tool,
        arguments: shown,
        ...callFacts(args.tools.get(name), shown, labelName),
        ...(renders ? { renders } : {}),
      },
    };
  };

  /**
   * The batch less what a stopped reply says: its words, audio, thoughts and end. Each call it makes
   * is refused, so the model does not wait on it. `ended`: this batch ends the stopped reply.
   */
  const muteBatch = (
    item: Extract<LiveQueueItem, { type: 'batch' }>,
  ): { events: ModelEvent[]; ended: boolean } => {
    const acts = item.events.some(
      (event) =>
        event.type === 'text' ||
        event.type === 'media' ||
        (event.type === 'tool' && event.tool.phase === undefined) ||
        (event.type === 'evidence' && event.evidence.kind === 'output_transcription'),
    );
    if (muted === 'armed' && acts) muted = 'on';
    const ended = item.turnPhase === 'complete' || item.turnPhase === 'abort';
    if (muted !== 'on') {
      // invariant: An armed mute waits for the model's next reply; a boundary with none keeps it.
      return { events: item.events, ended: false };
    }
    const events = item.events.filter((event) => {
      if (event.type === 'tool') {
        if (event.tool.phase === undefined) {
          const { callId, name } = event.tool;
          const readBack = formatToolResult(
            formatToolFailureForModel({
              code: 'cancelled',
              message: labelText('session.tool_aborted', { tool: name }, profile.labels),
            }),
          );
          const scheduling = liveOf(name)?.scheduling;
          sendAnswer({ callId, name, readBack, ...(scheduling ? { scheduling } : {}) });
        }
        return false;
      }
      if (event.type === 'evidence') return event.evidence.kind !== 'output_transcription';
      return !['text', 'media', 'thought', 'reasoning', 'done'].includes(event.type);
    });
    if (ended) muted = 'off';
    return { events, ended };
  };

  /** The batch's events, each new call given its operation id. A call already held is refused. */
  const identifyCalls = (events: readonly ModelEvent[]): ModelEvent[] => {
    const identities = new Map<string, string>();
    return events.map((event): ModelEvent => {
      if (event.type !== 'tool') return event;
      const { tool } = event;
      if (tool.phase === undefined) {
        if (calls.has(tool.callId) || identities.has(tool.callId)) {
          throw new TheoremError('bad_response', labelText('provider.duplicate_call'), {
            cause: { code: 'duplicate_pending_call' },
          });
        }
        identities.set(tool.callId, crypto.randomUUID());
      }
      const operationId = identities.get(tool.callId) ?? calls.get(tool.callId)?.operationId;
      return { ...event, tool: { ...tool, operationId } };
    });
  };

  /**
   * The batch's host events through the outbound gate. `closesCutOff`: this batch closes a reply
   * an interrupt already ended. `dropHeld`: it ends a stopped reply, so what the gate held goes.
   */
  const gateBatch = async (
    events: readonly ModelEvent[],
    turnPhase: Extract<LiveQueueItem, { type: 'batch' }>['turnPhase'],
    dropHeld: boolean,
  ) => {
    // why: Usage is held per response and emitted once, reported or estimated, by `settle`.
    const hostEvents = hostEventsOf(
      events.filter((ev) => ev.type !== 'tokens'),
      snapshot,
    ).map(asToolGetsIt);
    const gateStart = performance.now();
    const gated = await applyOutbound(gate, hostEvents, dropHeld ? 'abort' : turnPhase, () => {
      withholdClose = true;
    });
    // why: An abort only drops what the gate held; there is no check to time.
    if (turnPhase !== 'abort') trace.outboundTime(performance.now() - gateStart);
    // why: A withhold mid-reply ends the response here, so its holds are recorded now.
    const holds = turnPhase === 'streaming' && !withholdClose ? undefined : gate.holds.take();
    if (holds) trace.mediaHolds(holds);
    // why: A close after a cut-off reply is not a finish, and the next cycle may already be open.
    const closesCutOff = turnPhase === 'complete' && cutOff;
    if (turnPhase === 'complete') cutOff = false;
    if (turnPhase === 'abort') {
      cutOff = hostEvents.some((ev) => ev.type === 'done' && ev.interrupted);
    }
    for (const ev of gated) {
      if (ev.type === 'guardrail') trace.outbound(ev);
    }
    return { gated, closesCutOff };
  };

  /** The batch's end: at a boundary the open cycle ends around its `done`; otherwise `done`s pass. */
  const endBatch = async function* (
    doneBatch: TurnEvent[],
    turnPhase: Extract<LiveQueueItem, { type: 'batch' }>['turnPhase'],
    closesCutOff: boolean,
  ): AsyncGenerator<TurnEvent> {
    // why: `generation_complete` is news, not the end: the verdict on the reply comes after it.
    for (const ev of doneBatch.filter(isGenerationDone)) {
      yield projectGuardrailTurnEvent(stampDone(ev), includeMatch);
    }
    const ending = doneBatch.filter((ev) => !isGenerationDone(ev));
    const interrupted = ending.some((ev) => ev.type === 'done' && ev.interrupted);
    const completeBoundary =
      !closesCutOff &&
      (turnPhase === 'complete' || turnPhase === 'abort' || withholdClose || ending.length > 0);

    // why: Boundary batches (`interactionStatus: IDLE`, or bare `turnComplete` when the
    // provider sends no status) often have no folded `done` — still end the cycle.
    if (!completeBoundary || cycle !== 'open') {
      if (completeBoundary) endReply(interrupted);
      for (const ev of ending) {
        yield projectGuardrailTurnEvent(stampDone(ev), includeMatch);
      }
      return;
    }
    await closeTurnLines(interrupted);
    // why: After the line's note, which would otherwise land on the reply an answer starts.
    endReply(interrupted);
    const boundaryDone = boundaryDoneEvents(ending, turnPhase, interrupted, withholdClose);
    for await (const ev of endCycleAroundDone(boundaryDone)) {
      yield projectGuardrailTurnEvent(stampDone(ev), includeMatch);
    }
    // why: A barge-in reaches the model before its `interrupted` reaches us, so the reply
    // to it comes with no ingress left to open the cycle it belongs to.
    if (interrupted && ingressInCycle)
      await withIngress(() => {
        openCycleIfNeeded();
      });
    yield* drainPendingHostEvents(pendingHostEvents);
  };

  const deliverBatch = async function* (
    batch: Extract<LiveQueueItem, { type: 'batch' }>,
  ): AsyncGenerator<TurnEvent> {
    const quiet = muted === 'off' ? undefined : muteBatch(batch);
    // why: A stopped reply's end ends nothing here: its cycle was already cancelled.
    const turnPhase = quiet ? 'streaming' : batch.turnPhase;
    const events = identifyCalls(quiet ? quiet.events : batch.events);
    holdCalls(events);
    // why: The gate may hold audio past the work after it; the line measures speech before it.
    if (lines) lineSpeech.hear(events, assistantLine.length);
    // why: The end of a stopped reply drops what the gate still held of it.
    const { gated, closesCutOff } = await gateBatch(events, turnPhase, quiet?.ended === true);
    if (gated.some(isModelAction)) responding = true;
    const lined = await recordLines(gated);
    const sealed = await sealLiveCheckpoints(
      closesCutOff ? checkpointOfClose(lined) : lined,
      history,
      calls,
      profile.providerContinuation?.history !== 'stateless',
    );
    const doneBatch = yield* yieldLiveNonDoneEvents(sealed, includeMatch);
    const tokens = await trace.settle();
    if (tokens) yield tokens;
    yield* endBatch(doneBatch, turnPhase, closesCutOff);
    startReopen();
  };

  const streamToHost = async function* (): AsyncGenerator<TurnEvent> {
    // why: Who closes the socket when the loop ends: the host, unless THEOREM stops it.
    let closer: LiveCloser = 'host';
    let thrown: unknown;
    const provider = connection.batches();
    // why: The batch being awaited; it stays pending across wakes, so no frame is read twice.
    let nextBatch: Promise<IteratorResult<LiveQueueItem>> | undefined;
    try {
      while (true) {
        nextBatch ??= provider.next();
        // why: A tool the host ran, or a stage the session fired, reaches the host
        // now: a model waiting on a call's result sends nothing meanwhile.
        const woke = await Promise.race([nextBatch, hostEventQueued()]);
        throwIfAborted(signal);
        if (woke === 'queued') {
          yield* drainPendingHostEvents(pendingHostEvents);
          continue;
        }
        nextBatch = undefined;
        if (woke.done) break;
        const item = woke.value;
        trace.receive(item);
        yield* drainPendingHostEvents(pendingHostEvents);
        if (item.type === 'closed') {
          if (item.goAway) yield sessionEndedEvent(item, item.goAway, profile.labels);
          else if (item.error) yield toErrorEvent(item.error);
          break;
        }
        if (item.type === 'error') {
          closer = 'theorem';
          yield toErrorEvent(item.error);
          break;
        }
        if (item.type === 'row') {
          continue;
        }
        yield* deliverBatch(item);

        if (withholdClose) {
          closer = 'theorem';
          break;
        }
      }
      yield* drainPendingHostEvents(pendingHostEvents);
      await endLines();
    } catch (err) {
      thrown = err;
      throw err;
    } finally {
      closed = true;
      stopLapses();
      if (withholdClose) closeSocket(1011, 'guardrail withheld', closer);
      else closeSocket(1000, 'session-closed', closer);
      // why: The socket is closed, so a batch still awaited resolves and the provider can finish.
      await provider.return(undefined);
      // why: A stream that failed or that the host left still keeps its open lines; `close()`
      // reports a line it could not keep.
      startEndLines();
      await trace.close({ thrown });
    }
  };

  const session: LiveSession = {
    profileId: profile.id,
    canary,
    async *events(): AsyncGenerator<TurnEvent> {
      for await (const raw of streamToHost()) {
        const event = withPublicLabels(raw, profile.labels);
        // why: the host's captions drop the words still being heard on any `done`; so does the line.
        if (event.type === 'done') userLine.interim = '';
        trace.delivered(event);
        yield event;
      }
    },
    sendAudio(audio: { data: string; mimeType: string }): Promise<void> {
      if (audio.data) trace.ingress.accept();
      return withIngress(() => {
        if (!audio.data) return;
        assertLiveIngress(profile, 'audio');
        greetFirst();
        openCycleIfNeeded();
        sendInput({ type: 'audio', mimeType: audio.mimeType, data: audio.data });
        trace.ingress.write();
      });
    },
    sendVideo(video: { data: string; mimeType: string }): Promise<void> {
      trace.ingress.accept();
      return withIngress(() => {
        assertLiveIngress(profile, 'video');
        greetFirst();
        openCycleIfNeeded();
        sendInput({ type: 'video', mimeType: video.mimeType, data: video.data });
        trace.ingress.write();
      });
    },
    sendText(text: string): Promise<void> {
      trace.ingress.accept();
      return withIngress(() => {
        assertLiveIngress(profile, 'text');
        greetFirst();
        openCycleIfNeeded();
        ingestPreparedLiveText(text, (typed) => hearUser(typed, true));
      });
    },
    sendContext(context: TurnContext): Promise<void> {
      return withIngress(() => {
        landContext(context);
        return Promise.resolve();
      });
    },
    async wake(): Promise<LiveWakeOutcome> {
      let outcome: LiveWakeOutcome | undefined;
      // why: Read before the ingress takes the wake, so no input waits on the host's store. A wake
      // that folds lands none of it; the store gives it again at the moment it folds into.
      const given =
        calls.size === 0 && !responding
          ? ((await readLateResults('pre_turn', { opening: cycle !== 'open' })) ?? [])
          : [];
      let opening: Promise<Opened> | undefined;
      let wake = '';
      await withIngress(() => {
        assertOpen();
        if (calls.size > 0) {
          outcome = { outcome: 'folded', stage: 'post_tool' };
          return;
        }
        if (responding) {
          outcome = { outcome: 'folded', stage: 'before_end' };
          return;
        }
        wake = crypto.randomUUID();
        if (cycle === 'open') {
          // why: Input the model has not answered keeps the cycle open (a microphone streams
          // through silence); the wake's turn is that cycle, and it opens again for the wake.
          cycleWake = wake;
          opening = openingMoment(given);
        } else {
          opening = openCycleIfNeeded(wake, given).opening;
        }
      });
      // why: The wake waits for its opening outside the ingress, so no input waits with it.
      if (opening) {
        const opened = await opening;
        outcome = { outcome: opened.landed ? 'started' : 'nothing_landed', wake };
      }
      return outcome as LiveWakeOutcome;
    },
    async executeTool({
      callId,
      operationId,
      decision,
      input,
      secret,
      credentials,
      host,
      page,
    }: LiveExecuteToolArgs): Promise<LiveExecuteToolResult> {
      assertOpen();
      const held = await takeHeld(callId, operationId);
      const gate = typeof held.state === 'object' ? held.state.gate : undefined;
      if (!gate) {
        if (decision !== undefined || input !== undefined || secret !== undefined) {
          throw new TheoremError(
            'request',
            `call ${callId} is not waiting on a gate; it takes no decision, input, or secret`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
          );
        }
        return await runHeld(callId, held, held.arguments, undefined, { credentials, host, page });
      }
      if (decision === undefined) {
        throw new TheoremError(
          'request',
          `call ${callId} is waiting on a gate; answer it with a decision`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        );
      }
      const answered = answerGatedCall(
        { callId, decision, input, secret },
        {
          name: held.name,
          arguments: gate.preparedArguments ?? held.arguments,
          permission: gate.permission,
          gateKind: gate.kind,
          ...(gate.kind === 'auth' ? { auth: gate.authChallenge } : {}),
        },
        sessionPermissions ?? [],
      );
      if (answered.typed) {
        const source = credentials ?? sessionCredentials;
        // invariant: a sealed source keeps every key where the run cannot read it, so a key
        // typed into the run has nowhere to go; the person enters it where the keys are kept.
        if (isSealedSource(source)) {
          throw new TheoremError(
            'request',
            `call ${callId} runs with a sealed credential source, which takes no typed secret`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
          );
        }
        await source.set(answered.typed.slot, answered.typed.credential);
      }
      sessionPermissions = answered.sessionPermissions;
      return await runHeld(callId, held, answered.input, answered.resume, {
        credentials,
        host,
        page,
      });
    },
    answerToolCall({ callId, events }: LiveAnswerToolCallArgs): LiveAnswerToolCallResult {
      // why: A closed session with lines still takes an answer for the line that holds the call.
      if (!lines) assertOpen();
      const held = calls.get(callId);
      const owner = held ?? cancelledCalls.get(callId);
      if (!owner || (held && held.state !== 'open' && !isReleased(held))) {
        throw new TheoremError('request', `call ${callId} is not waiting for an answer`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      }
      if (held && !closed && gateLapsed(held)) {
        lapseUnawaited(callId, held);
        throw gateExpiredError(callId);
      }
      const settled = answeringRunSettles(callId, events, owner, profile.labels);
      const forward = () =>
        answeredWrite(Promise.all(events.filter((ev) => ev.type !== 'done').map(enqueuePending)));
      // why: The model is gone, or cancelled the call: the answer joins the call's line, the model reads nothing.
      const toLineOnly = () =>
        closed ? answeredWrite(amendClosedLine(callId, events)) : forward();
      /** The run's tool list changes on this session; a refused one fails the call. */
      const takeTools = (call: HeldCall): LiveAnswerToolCallResult | undefined => {
        const failure =
          (settled.phase === 'complete' && call.name === loader
            ? loadedAnswerFailure(snapshot, settled)
            : undefined) ?? takeAnsweredTools(snapshot, events, profile);
        if (!failure) {
          noteAdded(call, events);
          return undefined;
        }
        const amended = forward();
        settleHeldFailure(callId, call, failure);
        return { failure, amended };
      };
      if (settled.phase === 'gate') {
        const gated = { gated: settled.gate };
        // why: The call stays open for the run that answers its gate, with no lapse.
        if (closed || !held) return { ...gated, amended: toLineOnly() };
        const refused = takeTools(held);
        if (refused) return refused;
        const amended = forward();
        releaseGated(callId, held, isReleased(held), settled.gate, settled.readBack);
        return { ...gated, amended };
      }
      const { readBack } = settled;
      if (readBack === undefined) {
        throw new TheoremError('request', `the run answering call ${callId} carries no readBack`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      }
      const result = settledResult(settled);
      if (closed || !held) {
        calls.delete(callId);
        cancelledCalls.delete(callId);
        return { ...result, amended: toLineOnly() };
      }
      const refused = takeTools(held);
      if (refused) return refused;
      const amended = forward();
      settleHeld(
        callId,
        held,
        readBack,
        settled.phase === 'complete' ? answeredModelParts(settled) : undefined,
      );
      return { ...result, amended };
    },
    async close(reason = 'session-closed'): Promise<void> {
      if (!closed) {
        closed = true;
        stopLapses();
        closeSocket(1000, reason, 'host');
      }
      try {
        await endLines();
      } finally {
        // why: The session record is sealed here; frames the host reads after closing are not in it.
        await connection.flush?.();
        await trace.close({});
      }
    },
  };

  const { openingContext, opening } = args;
  if (args.openInitialCycle || openingContext || opening) {
    void withIngress(() => {
      // why: the provider already seeded these texts; only their bookkeeping is left.
      if (openingContext) noteContext(openingContext);
      if (!args.openInitialCycle && !opening) return;
      const opened = openCycleIfNeeded().opening;
      if (!opening) return;
      // why: The greeting answers what waits, so what the host has ready at the open goes first. It
      // waits for no read: it goes once the opening lands, once the reads ready now have landed, or
      // just before the person's first input, whichever is first. A later answer joins a later turn.
      let greeted = false;
      greetFirst = () => {
        if (greeted || closed) return;
        greeted = true;
        greetFirst = () => {};
        sendInput({ type: 'text', text: opening });
      };
      void opened
        .then((done) =>
          withIngress(() => {
            if (done.aborted) greeted = true;
            greetFirst();
          }),
        )
        .catch(() => undefined);
      // invariant: A timer runs after every read that was ready queued its landing on the ingress.
      setTimeout(() => {
        void withIngress(() => greetFirst()).catch(() => undefined);
      }, 0);
    });
  }

  return session;
}

type LateStage = 'pre_turn' | 'post_tool' | 'before_end';
type LateGiven = Awaited<ReturnType<LateResultsSource>>;
/** What a stage's handler answered. */
interface StageAnswer extends ToolListRequest {
  abort?: boolean | { reason?: string };
  inject: InjectUnit[];
}
/** How a turn's opening went: a stage stopped it, or something landed in it. */
interface Opened {
  aborted: boolean;
  landed: boolean;
}

/**
 * The session record is written however the session ends, including when opening fails. An unknown
 * profile fails to open and is recorded under the standard observability policy.
 */
export async function runSessionInRegistry(
  registry: KernelRegistry,
  req: SessionRequest,
  options: RunSessionOptions,
  sinkOverride?: TraceSink,
): Promise<LiveSession> {
  const trace = startLiveTrace(req, registry.profiles.find(req.profile), sinkOverride);
  try {
    return await openTracedSession(registry, req, options, trace);
  } catch (err) {
    await trace.close({ thrown: err });
    throw err;
  }
}

async function openTracedSession(
  registry: KernelRegistry,
  req: SessionRequest,
  options: RunSessionOptions,
  trace: LiveTrace,
): Promise<LiveSession> {
  const gateTtlMs = resolveGateTtlMs('runSession', options.gateTtlMs);
  const turnReq = toTurnRequest(req);
  const {
    request: safe,
    events: requestEvents,
    refusal,
  } = admitTurnRequest(turnReq, registry.profiles.get(turnReq.profile));
  if (refusal) throw refusal;
  throwIfAborted(safe.signal);

  assertBackgroundCoordinator(req.background, req.execution);
  assertSessionOpens(req.opens);
  const { profile, generation: gen0 } = resolveTurnInRegistry(registry, safe);
  assertLiveProfile(profile);
  const openingContext = req.context ? readSessionContext(profile, req.context) : undefined;
  const { lines } = options;
  const firstLineId = lines ? await lines.reserve() : undefined;
  // why: The first user line's note rides in the opening seed, so the model has it before any input.
  const seeded = [
    ...(openingContext?.texts ?? []),
    ...(lines && firstLineId !== undefined ? [lines.note({ id: firstLineId, role: 'user' })] : []),
  ];

  const opened: TurnEvent[] = [...requestEvents];
  if (req.snapshot) {
    if (req.promoted?.length) {
      throw new TheoremError(
        'config',
        'runSession takes promoted or snapshot, not both: pass promoted to prepareTurnToolSnapshot, which resolves the snapshot', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    gen0.tools = sessionSnapshotWithinAllow(profile, req.snapshot);
  } else {
    const t1Policy = await applyT1Policy(registry.tools, gen0.tools, profile, safe);
    if (t1Policy) opened.push(hookFailed('tools.t1Policy', t1Policy.crashed, { span: trace.root }));
    promoteTurnTools(registry.tools, gen0.tools, req.promoted);
  }
  gen0.builtins = gen0.tools.builtins;

  let generation = applyVoiceOverride(gen0, req.voice);
  const hasInitialInput = Boolean(req.input && req.input.length > 0);
  generation = applyInitialInput(generation, req.input);

  const system = bindSystem(generation.resolvedSystem, [
    canaryNote(generation.canary, profile.labels),
    userDataNote(profile.labels),
    profile.inputs?.context ? contextNote(profile.labels) : '',
  ]);
  const completeReq: ModelRequest = {
    ...providerCompleteRequest(registry.tools, generation, system.text),
    ...(seeded.length ? { context: seeded } : {}),
    signal: safe.signal,
    tapUpstream: trace.sent,
  };
  const binding = profile.models[generation.model];
  trace.bind({
    request: completeReq,
    generation,
    binding,
    system: system.text,
    canary: generation.canary,
  });

  const givenUrls = givenUrlSets();
  addRequestUrls(givenUrls, completeReq);
  addHistoryUrls(givenUrls, req.history ?? []);
  const destinations = turnDestinations();
  addRequestDestinations(destinations, completeReq, givenUrls.own);
  addHistoryDestinations(destinations, req.history ?? [], givenUrls.own);
  const gate = await createLiveOutboundGateSession(
    profile,
    generation.canary || undefined,
    system.private,
    givenUrls,
    ownToolsOf(registry.tools, profile),
  );
  assertHistoryKept(profile.providerContinuation, req.providerState, req.history);
  const definition = registry.providers.require(binding.provider, binding.apiId);
  const connection = await openRegisteredLiveSession(
    definition,
    { ...binding },
    completeReq,
    options,
    req.providerState,
    profile.providerContinuation,
  );
  trace.setup(connection.setup);

  return buildLiveSession({
    execution: req.execution,
    ...(req.background ? { background: req.background } : {}),
    pageExecution: req.pageExecution,
    tools: registry.tools,
    profile,
    canary: generation.canary,
    connection,
    gate,
    givenUrls,
    destinations,
    signal: safe.signal,
    onStage: req.onStage,
    host: req.host,
    credentials: req.credentials,
    resolveHost: req.resolveHost,
    labelName: req.labelName,
    fetch: req.fetch,
    now: req.now,
    sessionPermissions: req.sessionPermissions,
    path: req.path,
    snapshot: gen0.tools,
    historySeed: req.history,
    openInitialCycle: hasInitialInput,
    requestEvents: opened,
    openingContext,
    opening: hasInitialInput ? undefined : openingPrompt(profile, req, turnFacts(profile, safe)),
    trace,
    agents: sessionAgentCaller(registry, req, options, trace.agentCanaries),
    gateTtlMs,
    signInGate: options.signInGate ?? 'hold',
    ...(lines ? { lines, firstLineId } : {}),
    ...(req.lateResults ? { lateResults: req.lateResults } : {}),
  });
}
