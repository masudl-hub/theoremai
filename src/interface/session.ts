import type { AskAllows, AskCard } from '../kernel/tools/ask/questions.ts';
import type { ToolGateAuth } from '../kernel/tools/gate-answer.ts';
import type { ToolGate, TurnToolSnapshot } from '../kernel/tools/types.ts';
import { isAwaitingUserInput, type ReasoningPart } from '../kernel/turn-events.ts';
import type { ModelId, ToolId, TurnEvent, TurnHistoryMessage } from '../kernel/types.ts';
import { findLast } from '../kernel/util/find-last.ts';
import { historyFromTranscriptBlocks } from './history.ts';
import { toolCallsOf } from './tool-calls.ts';
import { promotedToolIdsFromEvents, toolSnapshotFromEvents } from './tool-invoke.ts';
import type { ToolCall, TranscriptBlock, UserTurnDraft } from './types.ts';

export type { ToolGateAuth };

/** A tool call held at a gate: the tool, its call id, and arguments. */
export type GatedToolContext = {
  operationId?: string;
  name: string;
  callId: string;
  arguments: Record<string, unknown>;
  /** The call's `ToolCallRequest.reasoning`, for recording the call in history. */
  reasoning?: ReasoningPart[];
  gateKind: ToolGate['kind'];
  permission?: ToolGate['permission'];
  summary?: string;
  /** Set on a sign-in gate. */
  auth?: ToolGateAuth;
};

/** A tool call that asked the user a card of questions: the tool, its call id, and the card to show. */
export type AwaitingToolContext = {
  name: string;
  callId: string;
  arguments: Record<string, unknown>;
  prompt: string;
  card: AskCard;
  allows: AskAllows;
};

/** The state a client keeps between turns: portable history, native checkpoint, and permissions. */
export type InterfaceTurnSession = {
  history: TurnHistoryMessage[];
  providerState?: import('../kernel/checkpoint.ts').ProviderCheckpoint;
  sessionPermissions: string[];
  /** Last turn `tokens.input` for compaction meter `timing: 'before'`. */
  inputTokens?: number;
  /** Host override for compaction meter `history`. */
  historyTokens?: number;
  /** Active pre_tool gate awaiting host resume. */
  gatedTool: GatedToolContext | null;
  /** A completed ask_user_question call awaiting the user's answers; the turn may already be done. */
  awaitingTool: AwaitingToolContext | null;
  /** Kernel events for the assistant segment still in flight (gate / resume / continue). */
  assistantEvents: TurnEvent[];
  /** User draft for the turn that produced `assistantEvents`. */
  pendingUserDraft: UserTurnDraft | null;
  /** Snapshot from the last gate `done` event — pass to `invokeTool({ snapshot })`. */
  toolSnapshot?: TurnToolSnapshot;
  /** T2 tool ids promoted during the current assistant segment (loader `loaded` outputs). */
  promotedToolIds: ToolId[];
  /** User-selected model id when `allowModelSelect` is enabled on the profile. */
  selectedModel?: ModelId;
  /** Selected effort alias when the active model has `allowEffortSelect`. */
  selectedEffort?: string;
};

/** A session with no history and no permissions. */
function emptyInterfaceTurnSession(): InterfaceTurnSession {
  return {
    history: [],
    sessionPermissions: [],
    gatedTool: null,
    awaitingTool: null,
    assistantEvents: [],
    pendingUserDraft: null,
    promotedToolIds: [],
  };
}

/**
 * Every call still waiting on its gate, in the order the model made them. One
 * step can leave several: a gate holds only its own call.
 */
function gatedToolsFromEvents(events: readonly TurnEvent[]): GatedToolContext[] {
  const paused = events.some(
    (event) => event.type === 'done' && (event.stop.kind === 'gate' || event.stop.kind === 'tool'),
  );
  if (!paused) return [];
  return toolCallsOf(events).flatMap((call) => {
    if (call.state?.phase !== 'gate') return [];
    const { gate } = call.state;
    return [
      {
        name: call.name,
        callId: call.callId,
        ...(call.operationId ? { operationId: call.operationId } : {}),
        arguments: gate.preparedArguments ?? call.arguments,
        ...(call.reasoning ? { reasoning: call.reasoning } : {}),
        gateKind: gate.kind,
        permission: gate.permission,
        summary: gate.summary,
        ...(gate.kind === 'auth'
          ? {
              auth: {
                slot: gate.authChallenge.slot,
                authType: gate.authChallenge.authType,
                service: gate.authChallenge.service,
              },
            }
          : {}),
      },
    ];
  });
}

/** The gate the user answers next: the first call still waiting. */
function gatedToolFromEvents(events: readonly TurnEvent[]): GatedToolContext | null {
  return gatedToolsFromEvents(events)[0] ?? null;
}

/**
 * The last call of a turn that completed asking the user, or `null`. The turn may go on after it
 * with other calls; the card still waits (as `askedIn` reads it from a transcript).
 */
function awaitingFromEvents(events: readonly TurnEvent[]): AwaitingToolContext | null {
  return awaitingOf(findLast(toolCallsOf(events), (call) => awaitingOf(call) !== null));
}

/** `call` as the card it asks, when it completed with an `awaiting_user_input` output. */
function awaitingOf(call: ToolCall | undefined): AwaitingToolContext | null {
  if (call?.state?.phase !== 'complete') return null;
  const { output } = call.state;
  if (!isAwaitingUserInput(output)) return null;
  return {
    name: call.name,
    callId: call.callId,
    arguments: call.arguments,
    prompt: output.prompt,
    card: output.card,
    allows: output.allows,
  };
}

/** The session after the turn events are applied to it. */
function applyTurnEventsToSession(
  session: InterfaceTurnSession,
  events: readonly TurnEvent[],
): InterfaceTurnSession {
  let providerState = session.providerState;
  let inputTokens = session.inputTokens;
  let historyTokens = session.historyTokens;
  let toolSnapshot = session.toolSnapshot;
  let promotedToolIds = session.promotedToolIds;

  for (const event of events) {
    if (event.type === 'provider_checkpoint') providerState = event.providerState;
    if (event.type === 'done' && event.providerState) providerState = event.providerState;
    if (event.type === 'provider_warning') providerState = undefined;
    // why: A call's own input size, not the turn's sum (`done.tokens`).
    if (event.type === 'tokens' && event.tokens.input) {
      inputTokens = event.tokens.input;
    }
    if (event.type === 'done' && event.compaction?.tokens !== undefined) {
      historyTokens = event.compaction.tokens;
    }
  }

  const snapshotFromDone = toolSnapshotFromEvents(events);
  if (snapshotFromDone) {
    toolSnapshot = snapshotFromDone;
  }
  const newPromoted = promotedToolIdsFromEvents(events);
  if (newPromoted.length > 0) {
    promotedToolIds = [...new Set([...promotedToolIds, ...newPromoted])];
  }

  const gated = gatedToolFromEvents(events);
  return {
    ...session,
    providerState,
    inputTokens,
    historyTokens,
    gatedTool: gated,
    awaitingTool: awaitingFromEvents(events),
    toolSnapshot,
    promotedToolIds,
  };
}

/** Drops native provider state so the next turn sends the rebuilt history, not a stale handle. */
function branchInterfaceTurnSession(
  session: InterfaceTurnSession,
  blocks: readonly TranscriptBlock[],
): InterfaceTurnSession {
  return {
    ...emptyInterfaceTurnSession(),
    history: historyFromTranscriptBlocks(blocks),
    sessionPermissions: [...session.sessionPermissions],
    inputTokens: session.inputTokens,
    historyTokens: session.historyTokens,
    selectedModel: session.selectedModel,
    selectedEffort: session.selectedEffort,
  };
}

export {
  applyTurnEventsToSession,
  awaitingFromEvents,
  awaitingOf,
  branchInterfaceTurnSession,
  emptyInterfaceTurnSession,
  gatedToolFromEvents,
  gatedToolsFromEvents,
};
