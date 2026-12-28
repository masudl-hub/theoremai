import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { keySorted } from '../json.ts';
import type { ToolFailure } from '../turn-events.ts';
import type { ToolId } from '../types.ts';
import type { ProfileLoopGuard } from './types.ts';

/** One settled model call, as the loop guard reads it. */
export interface SettledTurnCall {
  tool: string;
  key: string;
  /** The step the model made it in. */
  step: number;
  worked: boolean;
}

/** What a turn's model calls have done so far, in the order they settled. */
export type TurnCalls = readonly SettledTurnCall[];

/** A turn before its first model call. */
export const NO_TURN_CALLS: TurnCalls = [];

/** One call's tool and input as text; key order in the input makes no difference. */
function callKey(call: { tool: string; input: unknown }): string {
  return JSON.stringify([call.tool, keySorted(call.input ?? null)]);
}

/** `calls` with one more model call: `failure` is how it settled, absent when it did what it was asked. */
export function recordTurnCall(
  calls: TurnCalls,
  call: { tool: string; input: unknown; step: number },
  failure: ToolFailure | undefined,
): TurnCalls {
  const { tool, step } = call;
  return [...calls, { tool, key: callKey(call), step, worked: failure === undefined }];
}

/** The calls made before `step`: a step's calls are never read against each other. */
export function callsBefore(calls: TurnCalls, step: number): TurnCalls {
  return calls.filter((call) => call.step < step);
}

/** How many steps in a row `tool` has failed in, up to its last call. A step works when one of its calls to the tool did. */
function failedSteps(calls: TurnCalls, tool: string): number {
  const steps = new Map<number, boolean>();
  for (const call of calls) {
    if (call.tool === tool) steps.set(call.step, call.worked || steps.get(call.step) === true);
  }
  // why: A live call can settle after one the model made later, so the steps are put in order here.
  const newestFirst = [...steps].sort(([a], [b]) => b - a);
  const lastWorked = newestFirst.findIndex(([, worked]) => worked);
  return lastWorked === -1 ? newestFirst.length : lastWorked;
}

/** Whether this call failed, with neither it nor another tool having succeeded since. */
function stillFailed(calls: TurnCalls, tool: string, key: string): boolean {
  // why: Another tool's success may have changed what a failed call needed. Its own tool working on
  // other input has not, so that call stays refused.
  const last = calls.findLast((call) => call.key === key || (call.worked && call.tool !== tool));
  return last?.key === key && !last.worked;
}

/** The tools `guard` has closed: each failed in `toolFailures` steps in a row. */
export function closedTools(guard: ProfileLoopGuard | undefined, calls: TurnCalls): ToolId[] {
  const limit = guard?.toolFailures;
  if (limit === undefined) return [];
  const called = [...new Set(calls.map(({ tool }) => tool))];
  return called.filter((tool) => failedSteps(calls, tool) >= limit);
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
  const count = String(failedSteps(calls, tool));
  return {
    code: 'tool_failing',
    kind: 'blocked',
    message: labelText('tool.failing', { tool, count }, labels),
  };
}

/** The refusal of a call that failed before, with no other tool having succeeded since. */
export function sameCallFailure(args: LoopGuardArgs & { input: unknown }): ToolFailure | undefined {
  const { guard, calls, tool, labels } = args;
  if (guard?.sameCall !== true || !calls || !stillFailed(calls, tool, callKey(args)))
    return undefined;
  return {
    code: 'same_call',
    kind: 'blocked',
    message: labelText('tool.same_call', { tool }, labels),
  };
}
