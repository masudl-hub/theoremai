import type { ErrorKind } from '../../guardrails/error.ts';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { keySorted } from '../json.ts';
import type { ToolFailure } from '../turn-events.ts';
import type { ProfileLoopGuard } from './types.ts';

/**
 * What a turn's model calls have done so far, as the loop guard reads it: the call before this one,
 * and how many times each tool has failed since its last success.
 */
export interface TurnCalls {
  /** The model's call before this one, and whether it failed in a way the same call cannot fix. */
  readonly last?: { readonly tool: string; readonly input: string; readonly failed: boolean };
  /** Each tool's failures since its last success, by tool. */
  readonly failures: Readonly<Record<string, number>>;
}

/** A turn before its first model call. */
export const NO_TURN_CALLS: TurnCalls = { failures: {} };

/**
 * invariant: These kinds say the same call may work later, so they never count: retrying them is
 * not a loop. Every other kind is a call the model must change.
 */
const PASSING_KINDS: ReadonlySet<ErrorKind> = new Set([
  'rate_limit',
  'busy',
  'unavailable',
  'network',
  'timeout',
  'cancelled',
]);

function inputKey(input: unknown): string {
  return JSON.stringify(keySorted(input ?? null));
}

/** `calls` with one more model call: `failure` is how it settled, absent when it did what it was asked. */
export function recordTurnCall(
  calls: TurnCalls,
  call: { tool: string; input: unknown },
  failure: Pick<ToolFailure, 'kind'> | undefined,
): TurnCalls {
  const counted = failure !== undefined && !PASSING_KINDS.has(failure.kind);
  const last = { tool: call.tool, input: inputKey(call.input), failed: counted };
  if (counted) {
    return {
      last,
      failures: { ...calls.failures, [call.tool]: (calls.failures[call.tool] ?? 0) + 1 },
    };
  }
  if (failure !== undefined) return { last, failures: calls.failures };
  const { [call.tool]: _cleared, ...failures } = calls.failures;
  return { last, failures };
}

/**
 * Why the loop guard refuses this model call, or `undefined` when it may run: the call before it
 * was the same tool with the same input and failed, or the tool has failed `toolFailures` times
 * since its last success.
 */
export function loopGuardFailure(args: {
  guard: ProfileLoopGuard | undefined;
  calls: TurnCalls | undefined;
  tool: string;
  input: unknown;
  labels: LabelOverrides | undefined;
}): ToolFailure | undefined {
  const { guard, calls, tool } = args;
  if (!guard || !calls) return undefined;
  const failures = calls.failures[tool] ?? 0;
  if (guard.toolFailures !== undefined && failures >= guard.toolFailures) {
    return {
      code: 'tool_failing',
      kind: 'blocked',
      message: labelText('tool.failing', { tool, count: String(failures) }, args.labels),
    };
  }
  const { last } = calls;
  if (
    guard.sameCall === true &&
    last?.failed === true &&
    last.tool === tool &&
    last.input === inputKey(args.input)
  ) {
    return {
      code: 'same_call',
      kind: 'blocked',
      message: labelText('tool.same_call', { tool }, args.labels),
    };
  }
  return undefined;
}
