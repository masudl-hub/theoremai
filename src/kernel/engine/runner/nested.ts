import type { ErrorKind } from '../../../guardrails/error.ts';
import {
  errorCopyText,
  isAbortError,
  TheoremError,
  throwIfAborted,
  toErrorEvent,
} from '../../../guardrails/error.ts';
import { labelText } from '../../../guardrails/labels.ts';
import type { SpanHandle } from '../../../observability/trace-span.ts';
import { hookCrashFailure, hookFailed } from '../../hook-failure.ts';
import { nestedTurnModel, resolveRegisteredTurnModel } from '../../provider-dispatch.ts';
import type { KernelRegistry } from '../../registry/kernel-registry.ts';
import { profileKeepsThoughts } from '../../registry/profile-outputs.ts';
import { profileAllowsInject } from '../../stop.ts';
import {
  type AgentCaller,
  type AgentRun,
  agentProfileProblem,
  agentToolOutputOf,
  splitHostInput,
} from '../../tools/agent.ts';
import type { ToolFailureCode } from '../../tools/failure-codes.ts';
import type { SteerQueue } from '../../tools/steer.ts';
import type { AgentCallRequest, ToolFailure } from '../../tools/types.ts';
import type {
  ModelBinding,
  Profile,
  TurnEvent,
  TurnEventOf,
  TurnModel,
  TurnRequest,
} from '../../types.ts';
import { findLast } from '../../util/find-last.ts';
import { sumEventTokens } from '../usage.ts';

/** Errors only the host can fix: a nested turn throws them rather than failing quietly every call. */
const NESTED_THROWS: ReadonlySet<ErrorKind> = new Set(['config', 'request', 'auth', 'internal']);

function turnError(events: readonly TurnEvent[]): TurnEventOf<'error'> | undefined {
  return events.find((e): e is TurnEventOf<'error'> => e.type === 'error');
}

/** Runs one turn of a profile under a parent span, sharing the parent's record and canaries. */
type RunNestedTurn = (args: {
  req: TurnRequest;
  provider: TurnModel;
  parent: SpanHandle;
  agentDepth: number;
  keepsThoughts: boolean;
  steers?: SteerQueue;
}) => AsyncGenerator<TurnEvent>;

/**
 * Agent tool calls for one turn. `own` is the turn's model binding: its
 * provider runs a called agent on the same provider and protocol, and the
 * host's hook supplies any other. Without `own` (an invoke) the provider is
 * the host's own choice and runs as given.
 */
function createAgentCaller(args: {
  registry: KernelRegistry;
  req: Pick<TurnRequest, 'onAgentCall' | 'metadata' | 'execution' | 'pageExecution'>;
  provider: TurnModel | undefined;
  own: ModelBinding | undefined;
  /** 0 for the host's own turn or invoke. */
  depth: number;
  /** Set when the calling turn keeps its thoughts for an agent above it; a call's own `caller` profile is read for each call. */
  keepsThoughts?: boolean;
  runNested: RunNestedTurn;
}): AgentCaller {
  const calls = new Map<string, number>();
  const { registry, req } = args;
  return {
    takesSteers(tool) {
      const profile = registry.profiles.find(tool.profile);
      return profile !== undefined && profileAllowsInject(profile);
    },
    async *run({
      tool,
      callId,
      input,
      caller,
      span,
      signal,
      steers,
    }): AsyncGenerator<TurnEvent, AgentRun> {
      const labels = caller.labels;
      const settled = (
        code: ToolFailureCode,
        kind: ToolFailure['kind'],
        message: string,
      ): AgentRun => ({
        failure: { code, kind, message },
      });
      const made = calls.get(tool.name) ?? 0;
      if (tool.maxCallsPerTurn !== undefined && made >= tool.maxCallsPerTurn) {
        return settled(
          'call_limit',
          'declined',
          labelText('tool.agent_call_limit', { tool: tool.name }, labels),
        );
      }
      calls.set(tool.name, made + 1);

      const profile = registry.profiles.get(tool.profile);
      const problem = agentProfileProblem(profile, (name) => registry.tools.get(name));
      if (problem) {
        throw new TheoremError(
          'config',
          `Agent tool "${tool.name}" can't run '${tool.profile}': ${problem}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        );
      }

      const { sent: modelInput, hostInput } = splitHostInput(tool, input);
      if (hostInput && !req.onAgentCall) {
        throw new TheoremError(
          'config',
          `Agent tool "${tool.name}" declares host fields, which need the request's onAgentCall`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        );
      }
      let shaped: Awaited<ReturnType<NonNullable<typeof req.onAgentCall>>>;
      try {
        shaped = await req.onAgentCall?.({
          tool: tool.name,
          callId,
          profile: tool.profile,
          input: modelInput,
          ...(hostInput ? { hostInput } : {}),
          caller: caller.id,
          depth: args.depth + 1,
          ...(req.metadata ? { metadata: req.metadata } : {}),
          ...(signal ? { signal } : {}),
        });
      } catch (err) {
        throwIfAborted(signal);
        // why: The hook threw before the agent was sent, so no agent turn ran.
        yield hookFailed('onAgentCall', err, { callId, span });
        return { failure: hookCrashFailure(err, labels) };
      }
      if (shaped && 'refuse' in shaped) {
        return settled('refused_by_host', 'declined', shaped.refuse);
      }
      const { provider: hostProvider, ...fields }: AgentCallRequest = shaped ?? {};
      const provider = agentProvider(args, profile.id, fields.model, hostProvider);
      if (!span) {
        throw new TheoremError('internal', `Agent tool "${tool.name}" ran without a span`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      }

      const { speech, ...sent } = modelInput;
      const events = yield* nestedEvents(
        args.runNested({
          req: {
            ...(speech ? { speech } : {}),
            ...fields,
            profile: tool.profile,
            execution: req.execution,
            pageExecution: req.pageExecution,
            input: fields.input ?? sent,
            ...(signal ? { signal } : {}),
            ...(req.onAgentCall ? { onAgentCall: req.onAgentCall } : {}),
          },
          provider,
          parent: span,
          agentDepth: args.depth + 1,
          // why: The agent's events go out as this call's progress, so what the caller keeps from the host, its agents keep too.
          keepsThoughts: args.keepsThoughts || profileKeepsThoughts(caller),
          ...(steers ? { steers } : {}),
        }),
      );
      throwIfAborted(signal);
      return agentRunOf(events, tool.name, tool.profile, labels);
    },
  };
}

/** Relays an agent's turn and keeps its events; a turn refused before it starts ends in its error event. */
async function* nestedEvents(
  turn: AsyncGenerator<TurnEvent>,
): AsyncGenerator<TurnEvent, TurnEvent[]> {
  const events: TurnEvent[] = [];
  try {
    for await (const event of turn) {
      events.push(event);
      yield event;
    }
  } catch (err) {
    // why: A turn refused before it starts (a file the agent does not take) throws; the caller's model reads it like any other failed call.
    if (!(err instanceof TheoremError) || NESTED_THROWS.has(err.kind) || isAbortError(err)) {
      throw err;
    }
    events.push(toErrorEvent(err));
  }
  return events;
}

/** The provider an agent's turn runs on: the host's for this call, else the caller's, else the registry's. */
function agentProvider(
  from: { registry: KernelRegistry; provider: TurnModel | undefined },
  profileId: string,
  model: AgentCallRequest['model'],
  hostProvider: AgentCallRequest['provider'],
): TurnModel {
  if (hostProvider)
    return resolveRegisteredTurnModel(from.registry, profileId, model, hostProvider);
  if (from.provider) return nestedTurnModel(from.provider, profileId, model);
  return resolveRegisteredTurnModel(from.registry, profileId, model, {});
}

/** The agent's reply, or why there is none. Errors only the host can fix are thrown. */
function agentRunOf(
  events: readonly TurnEvent[],
  toolName: string,
  profileId: string,
  labels: Profile['labels'],
): AgentRun {
  const done = findLast(events, (e): e is TurnEventOf<'done'> => e.type === 'done');
  const tokens = done?.tokens ?? sumEventTokens(events);
  const usage = tokens ? { tokens } : {};
  const reported = turnError(events);
  if (reported && NESTED_THROWS.has(reported.errorKind)) {
    throw new TheoremError(
      reported.errorKind,
      `Agent '${profileId}' failed: ${reported.errorInternal ?? reported.error}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const stop = done?.stop.kind;
  if (stop !== 'completed' || reported) {
    const failed = labelText('tool.agent_failed', { tool: toolName }, labels);
    // why: Reasons the agent's turn named (a file it does not take, a model that is busy) let the caller's model correct the call or say why.
    const reason = reported?.errorCopy
      ? errorCopyText(reported.errorCopy, labels)
      : reported?.error;
    return {
      failure: {
        code: 'agent_failed',
        kind: reported?.errorKind ?? 'failed',
        message: reason ? `${failed}\n${reason}` : failed,
        details: {
          agent: profileId,
          ...(stop ? { stop } : {}),
          ...(reported?.errorCopy ? { reasons: reported.errorCopy } : {}),
        },
      },
      ...usage,
    };
  }
  return { output: agentToolOutputOf(events), ...usage };
}

export type { RunNestedTurn };
export { createAgentCaller, NESTED_THROWS, turnError };
