import type { ErrorKind } from '../../guardrails/error.ts';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { keySorted } from '../json.ts';
import type { ToolFailure } from '../turn-events.ts';
import type { ToolId } from '../types.ts';
import type { ProfileLoopGuard } from './types.ts';

/**
 * What a turn's model calls have done so far, as the loop guard reads it: the calls that failed
 * with no other tool succeeding since, and how many times each tool has failed since its own last success.
 */
export interface TurnCalls {
  /** The tool of each failed call, by `callKey`. Another tool's success takes a call out. */
  readonly failed: ReadonlyMap<string, string>;
  /** Each tool's failures since its last success, by tool. */
  readonly failures: Readonly<Record<string, number>>;
}

/** A turn before its first model call. */
export const NO_TURN_CALLS: TurnCalls = { failed: new Map(), failures: {} };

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

/** One call's tool and input as text; key order in the input makes no difference. */
function callKey(call: { tool: string; input: unknown }): string {
  return JSON.stringify([call.tool, keySorted(call.input ?? null)]);
}

/** `calls` with one more model call: `failure` is how it settled, absent when it did what it was asked. */
export function recordTurnCall(
  calls: TurnCalls,
  call: { tool: string; input: unknown },
  failure: Pick<ToolFailure, 'kind'> | undefined,
): TurnCalls {
  if (failure !== undefined) {
    if (PASSING_KINDS.has(failure.kind)) return calls;
    return {
      failed: new Map([...calls.failed, [callKey(call), call.tool]]),
      failures: { ...calls.failures, [call.tool]: (calls.failures[call.tool] ?? 0) + 1 },
    };
  }
  const { [call.tool]: _cleared, ...failures } = calls.failures;
  const worked = callKey(call);
  // why: Another tool's success may have changed what a failed call needed. Its own tool working on
  // other input has not, so that call stays refused.
  const failed = [...calls.failed].filter(([key, tool]) => tool === call.tool && key !== worked);
  return { failed: new Map(failed), failures };
}

/** The tools `guard` has closed: each failed `toolFailures` times since its last success. */
export function closedTools(guard: ProfileLoopGuard | undefined, calls: TurnCalls): ToolId[] {
  const limit = guard?.toolFailures;
  if (limit === undefined) return [];
  return Object.entries(calls.failures).flatMap(([tool, count]) => (count >= limit ? [tool] : []));
}

/** What a loop guard check reads. */
export interface LoopGuardArgs {
  guard: ProfileLoopGuard | undefined;
  calls: TurnCalls | undefined;
  tool: string;
  labels: LabelOverrides | undefined;
}

/**
 * The refusal of a call to a closed tool (`closedTools`), or `undefined` when it is open. A closed
 * tool is withdrawn from the step, so this answers a call the model makes to it all the same.
 */
export function closedToolFailure(args: LoopGuardArgs): ToolFailure | undefined {
  const { guard, calls, tool, labels } = args;
  if (!calls || !closedTools(guard, calls).includes(tool)) return undefined;
  const count = String(calls.failures[tool]);
  return {
    code: 'tool_failing',
    kind: 'blocked',
    message: labelText('tool.failing', { tool, count }, labels),
  };
}

/** The refusal of a call that failed before, with no other tool having succeeded since. */
export function sameCallFailure(args: LoopGuardArgs & { input: unknown }): ToolFailure | undefined {
  const { guard, calls, tool, labels } = args;
  if (guard?.sameCall !== true || !calls?.failed.has(callKey(args))) return undefined;
  return {
    code: 'same_call',
    kind: 'blocked',
    message: labelText('tool.same_call', { tool }, labels),
  };
}
