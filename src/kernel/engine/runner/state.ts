import {
  addFencedDestinations,
  addGivenDestinations,
  addResultDestinations,
  type TurnDestinations,
  turnDestinations,
} from '../../../guardrails/destinations.ts';
import { addSeenUrls, type GivenUrlSets, givenUrlSets } from '../../../guardrails/egress-urls.ts';
import { TheoremError } from '../../../guardrails/error.ts';
import { labelText } from '../../../guardrails/labels.ts';
import {
  isLateResult,
  landedInReply,
  lateResultIds,
  lateResultsMessage,
  readToolData,
} from '../../../guardrails/tool-fence.ts';
import type { OwnTools } from '../../../guardrails/tool-leak.ts';
import { isRemoteOrigin, recordTaint, wrapToolData } from '../../../guardrails/tool-result.ts';
import type { GuardrailHit, TurnTaint } from '../../../guardrails/types.ts';
import type { SpanHandle } from '../../../observability/trace-span.ts';
import type { AgentCaller } from '../../tools/agent.ts';
import type { ToolBackgroundSupport } from '../../tools/background.ts';
import { RenderedItems } from '../../tools/client-renderable.ts';
import { originOfTool } from '../../tools/execute.ts';
import { NO_TURN_CALLS, type TurnCalls } from '../../tools/loop-guard.ts';
import { isFramedToolFailure } from '../../tools/model-text.ts';
import type { ToolOperationOutcome } from '../../tools/operation.ts';
import { ownToolsOf } from '../../tools/project.ts';
import type { ToolRegistry } from '../../tools/registry.ts';
import type { SteerQueue } from '../../tools/steer.ts';
import type { ModelToolResult } from '../../tools/types.ts';
import type { MediaRefused } from '../../turn-events.ts';
import type {
  InteractionPart,
  LateResultsSource,
  ModelBinding,
  Profile,
  ResolvedGeneration,
  TurnEvent,
  TurnHistoryMessage,
  TurnRequest,
  TurnStop,
  TurnToolResult,
} from '../../types.ts';
import { partialJsonObject } from '../../util/partial-json.ts';
import type { TurnInjectStage } from '../../vocabulary.ts';
import { dropRefusedBefore, type RefusedMediaTry } from './refused-media.ts';
import type { ItemFailure } from './schema-validation.ts';
import type { CallUsage } from './usage.ts';

interface TurnTraceState {
  /** The turn's `invoke_agent` span; model calls and tools open under it. */
  root: SpanHandle;
  /** Validation / egress attempt the next model call belongs to (0-based). */
  attempt: number;
  calls: number;
  binding: ModelBinding | undefined;
}

interface StepExecutionState {
  /** The turn's scope's tools: calls and provider builtins are looked up here. */
  tools: ToolRegistry;
  /** Runs the turn's agent tools; absent where none can run (a compactor's own turn). */
  agents?: AgentCaller;
  /** Absent where every tool runs inline: a nested turn, or no background service. */
  background?: ToolBackgroundSupport;
  /** A detached agent call's own turn: what its host tells it while it runs. */
  steers?: SteerQueue;
  trace: TurnTraceState;
  currentHistory: TurnHistoryMessage[];
  /** Where this turn begins in `currentHistory`: what came before is the conversation the host passed. */
  turnStart: number;
  /** Set by a retry: from then on the model reads this turn only, from `turnStart`. */
  turnOnly?: boolean;
  /**
   * Where the turn's opening message is in `currentHistory`: the user's input with the host's and
   * the page's context before it, which a `post_step` `context` rewrites. Unset when the turn opened
   * without one (a run that goes on from a tool result).
   */
  openingAt?: number;
  /** This run goes on with a reply an earlier run began (`continuesReply`). */
  continuesReply?: boolean;
  stepCount: number;
  /** Model calls sent again this turn under the profile's resumption (`executeResumedStep`). */
  resumes: number;
  /**
   * The model call being sent goes on from the words of the one that failed before it
   * (`partialReply` `continue`): its text joins the reply with no break.
   */
  goesOnFromFailedCall?: true;
  /** The files this turn's refused calls went without: those of each type the provider named, or every file once. */
  mediaTry?: RefusedMediaTry;
  /** The files left out before the first call, of the types an earlier turn's checkpoint names. They are no try of this turn's. */
  mediaBefore?: RefusedMediaTry;
  mediaRefused?: MediaRefused;
  allEmittedEvents: TurnEvent[];
  attemptEvents: TurnEvent[];
  /**
   * If the mid-stream window tripped but the final verdict on the whole text passes, nothing was
   * streamed, so the attempt gate must release the buffered text rather than drop it.
   */
  withheldVisible?: boolean;
  /** The reply text the stream's gate released this attempt, as it released it. */
  released: string;
  /**
   * The attempt's reply text as the host has it, across `before_end` re-entries, less any draft an
   * inject dropped (`InjectUnit.released`).
   */
  replyText: string;
  /**
   * The messages in `currentHistory` that hold the model's text of `replyText`, each with where its
   * text begins there: what an inject's drop cuts.
   */
  replyMessages: { message: TurnHistoryMessage; at: number }[];
  /** The tool call this attempt was writing when the output limit cut its arguments off. */
  cutOffCall?: { name: string; text: string };
  /** Gives the late results the turn reads at its moments (`TurnRequest.lateResults`). */
  lateResults?: LateResultsSource;
  /** The canary opening the last provider call ended on, read in front of the next call's reply. */
  canaryCarry?: string;
  /** What the last provider call's thoughts ended on, read in front of the next call's thoughts. */
  thoughtCarry?: string;
  /** System-prompt leaks withheld under a host policy; they pin the end-of-attempt verdict to block. */
  promptLeaks?: GuardrailHit[];
  /** Untrusted content read so far, so a later tool call is judged against all the turn ingested. */
  taint?: TurnTaint;
  /** The model's calls so far this run, for the loop guard (`tools.loopGuard`). */
  calls: TurnCalls;
  /** What this reply's tool calls have drawn for the person, by number. */
  rendered: RenderedItems;
  /** The destinations the turn has read, by who wrote them, so a tool call's own are judged against them. */
  destinations: TurnDestinations;
  /** Every URL the model has been given this turn (`GuardrailContext.givenUrls`). */
  givenUrls: GivenUrlSets;
  /** The names of the profile's tools and of their parameters (`GuardrailContext.ownTools`). */
  ownTools?: OwnTools;
  /** Set once the model is given the canary this turn (`GuardrailContext.canaryGiven`). */
  canaryGiven: boolean;
  /** What the canary scan already read this turn (`requestGivesCanary`). */
  canaryScanned: WeakSet<object>;
  /** Every tool call the turn completed, for the checks on a reply's items (`ItemCheckTurn`). */
  toolResults: TurnToolResult[];
  /** Last provider stop from a discarded provider `done` event. */
  lastStop?: TurnStop;
  /** A `post_tool` stage ended this attempt: no model step follows, and `before_end` does not run. */
  endedByStage?: true;
  providerState?: import('../../checkpoint.ts').ProviderCheckpoint;
  /** Usage of the last model call; a continuation's prompt estimate extends it. */
  lastCall?: CallUsage;
}

/** A reply waiting on its refused items: the attempt under way is rewriting only those. */
interface PendingItemFix {
  /** The reply the items were refused in; the rewritten ones go back into it. */
  reply: unknown;
  refused: ItemFailure[];
}

interface AttemptFlowState {
  currentAttempt: number;
  currentReq: TurnRequest;
  currentGen: ResolvedGeneration;
  pendingItemFix?: PendingItemFix;
}

function recordStepEvent(event: TurnEvent, state: StepExecutionState): void {
  state.allEmittedEvents.push(event);
  state.attemptEvents.push(event);
}

/** Append user parts to turn history as one user message (plain text stays a string). */
function appendUserInput(state: StepExecutionState, parts: readonly InteractionPart[]): void {
  if (parts.length === 0) return;
  const textOnly = parts.every((p) => p.type === 'text');
  state.currentHistory.push(
    textOnly
      ? { role: 'user', content: parts.map((p) => (p.type === 'text' ? p.text : '')).join('') }
      : { role: 'user', parts: [...parts] },
  );
}

/** Whether this run goes on with a reply that an earlier run began, not with a new message. */
function continuesReply({ continueFrom, input }: TurnRequest): boolean {
  if (continueFrom) return true;
  if (input?.text || input?.attachments?.length || input?.voice?.length) return false;
  return input?.history?.at(-1)?.role === 'tool';
}

/**
 * The reply's part of the history. Late results that opened it stand before its first message; a
 * late result that landed inside it is part of it.
 */
function replyTail(history: readonly TurnHistoryMessage[]): readonly TurnHistoryMessage[] {
  let start = history.findLastIndex(
    (message) => message.role === 'user' && !landedInReply(message),
  );
  while (start > 0) {
    const before = history[start - 1] as TurnHistoryMessage;
    if (!isLateResult(before) || landedInReply(before)) break;
    start -= 1;
  }
  return history.slice(Math.max(start, 0));
}

/**
 * invariant: Taint lasts for the reply that first read the text, and a pause does not end a reply.
 * The run after a pause reads the marks back from the tool results of that reply, in the history the
 * request sent, because compaction can rewrite those results.
 */
function carryReplyReads(state: StepExecutionState, history: readonly TurnHistoryMessage[]): void {
  for (const message of replyTail(history)) {
    if (message.content === undefined) continue;
    if (message.role !== 'tool' && !isLateResult(message)) continue;
    const reads = readToolData(message.content);
    for (const read of reads) {
      state.taint = recordTaint(state.taint, read.provenance, read.suspicious);
      addFencedDestinations(state.destinations, read.text, read.provenance);
    }
    // why: A refusal names the address it refused, so its words give nothing.
    if (reads.length > 0 || isFramedToolFailure(message.content)) continue;
    const tool = message.name ? state.tools.get(message.name) : undefined;
    if (tool && !isRemoteOrigin(originOfTool(tool, state.tools))) {
      addGivenDestinations(state.destinations, message.content);
    }
  }
}

/** Numbers what the reply drew before it paused as the run before did, from the calls it made. */
function carryRenderedItems(
  state: StepExecutionState,
  history: readonly TurnHistoryMessage[],
): void {
  for (const { tool_calls } of replyTail(history)) {
    for (const { id, function: call } of tool_calls ?? []) {
      const tool = state.tools.get(call.name);
      if (tool) state.rendered.take(tool, partialJsonObject(call.arguments), id);
    }
  }
}

/**
 * Those of `outcomes` that `history` does not hold yet, each once.
 *
 * invariant: A history holds a late result once, however often the host gives it.
 */
function unreadLateResults(
  history: readonly TurnHistoryMessage[],
  outcomes: readonly ToolOperationOutcome[],
): ToolOperationOutcome[] {
  const read = new Set(history.flatMap(lateResultIds));
  return outcomes.filter(({ event }) => {
    const { operationId } = event.tool;
    if (!operationId) {
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      throw new TheoremError('request', 'A late result needs the operationId of its call');
    }
    if (read.has(operationId)) return false;
    read.add(operationId);
    return true;
  });
}

/** One late result as the model reads it, and what it read, for the reader's marks. */
export interface LateResultRead {
  readBack: string;
  result: ModelToolResult | undefined;
}

/**
 * The text the model reads for `unread`: each result fenced as a tool's result, under its tool's
 * name. A text turn and a live call land the same text.
 */
function lateResultsText(
  unread: readonly ToolOperationOutcome[],
  labels: Profile['labels'],
): { text: string; operationIds: string[]; reads: LateResultRead[] } {
  const blocks = unread.map(({ event, replay }) => {
    const { name, operationId = '', readBack = '' } = event.tool;
    const result = replay.modelResult;
    const provenance = result?.provenance ?? { origin: 'local' as const, tool: name, depth: 1 };
    const fenced =
      readToolData(readBack).length > 0 ? readBack : wrapToolData(readBack, provenance);
    return {
      operationId,
      read: { readBack, result },
      text: `${labelText('tool.late_result', { tool: name }, labels)}\n${fenced}`,
    };
  });
  return {
    text: blocks.map((block) => block.text).join('\n\n'),
    operationIds: blocks.map((block) => block.operationId),
    reads: blocks.map((block) => block.read),
  };
}

/**
 * Puts `unread` (from {@linkcode unreadLateResults}) into turn history as one message, and gives
 * what it put there. A late result is read as a tool's result, so its message is no one's word to
 * the model. Its marks count on each run.
 */
function landLateResults(
  state: StepExecutionState,
  unread: readonly ToolOperationOutcome[],
  labels: Profile['labels'],
  stage: TurnInjectStage,
): { text: string; operationIds: string[]; inReply: boolean } {
  const { text, operationIds, reads } = lateResultsText(unread, labels);
  for (const { readBack, result } of reads) {
    if (result?.provenance) {
      state.taint = recordTaint(state.taint, result.provenance, result.suspicious);
      addResultDestinations(state.destinations, result, result.provenance);
    }
    addSeenUrls(state.givenUrls.tools, readBack);
  }
  // why: At the opening, a reply is under way when the person's message came first or an earlier run began it.
  const inReply =
    stage !== 'pre_turn' ||
    state.continuesReply === true ||
    state.currentHistory.length > state.turnStart;
  const message = lateResultsMessage(text, operationIds, inReply);
  state.givenUrls.own.add(message);
  state.currentHistory.push(message);
  return { text, operationIds, inReply };
}

/**
 * Step state for one turn. A text turn's history grows inside the turn (tool
 * steps, stage injects, repair retries), so its opening input moves into turn
 * history here and everything later lands after it; `generation.input` is then
 * empty. Image and speech turns are one call that reads only the input, so
 * theirs stays put.
 */
function openTurnState(args: {
  tools: ToolRegistry;
  profile: Profile;
  generation: ResolvedGeneration;
  /** The request, on the run that opens the turn. */
  request?: TurnRequest;
  trace: TurnTraceState;
  allEmittedEvents?: TurnEvent[];
  agents?: AgentCaller;
  background?: ToolBackgroundSupport;
  steers?: SteerQueue;
}): StepExecutionState {
  const { profile, generation } = args;
  const ownTools = ownToolsOf(args.tools, profile);
  const state: StepExecutionState = {
    tools: args.tools,
    trace: args.trace,
    currentHistory: [...(generation.history ?? [])],
    turnStart: generation.history?.length ?? 0,
    stepCount: 0,
    resumes: 0,
    toolResults: [],
    calls: NO_TURN_CALLS,
    rendered: new RenderedItems(),
    allEmittedEvents: args.allEmittedEvents ?? [],
    attemptEvents: [],
    released: '',
    replyText: '',
    replyMessages: [],
    givenUrls: givenUrlSets(),
    destinations: turnDestinations(),
    canaryGiven: false,
    canaryScanned: new WeakSet(),
    ...(ownTools ? { ownTools } : {}),
    ...(args.agents ? { agents: args.agents } : {}),
    ...(args.background ? { background: args.background } : {}),
    ...(args.steers ? { steers: args.steers } : {}),
  };
  if (profile.type === 'text') {
    if (args.request && continuesReply(args.request)) {
      state.continuesReply = true;
      const history = args.request.input?.history ?? [];
      carryReplyReads(state, history);
      carryRenderedItems(state, history);
    }
    dropRefusedBefore(state, args.request?.providerState, profile.labels);
    const before = state.currentHistory.length;
    appendUserInput(state, generation.input);
    if (state.currentHistory.length > before) state.openingAt = before;
    generation.input = [];
    // why: Only a text turn reads late results: an image or speech call reads its input alone.
    if (args.request?.lateResults) state.lateResults = args.request.lateResults;
  }
  return state;
}

/** The history the next model call reads: this turn alone once a retry has cut it. */
function modelHistory(state: StepExecutionState): TurnHistoryMessage[] {
  return state.turnOnly ? state.currentHistory.slice(state.turnStart) : state.currentHistory;
}

/** Whether the turn's checkpoint covers less than the conversation the host keeps. */
function cutConversation(state: StepExecutionState): boolean {
  return state.turnOnly === true && state.turnStart > 0;
}

export type { AttemptFlowState, PendingItemFix, StepExecutionState, TurnTraceState };
export {
  appendUserInput,
  cutConversation,
  landLateResults,
  lateResultsText,
  modelHistory,
  openTurnState,
  recordStepEvent,
  unreadLateResults,
};
