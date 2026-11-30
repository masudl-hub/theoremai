import type { ToolActionKind } from '../schema.ts';
import { checkHolds, checkProblem, parseChecks } from './activity-label.ts';

/** A condition on the call's input, as a label's `when` writes it (`action is erase`), and its kind. */
export type ToolActionCase = { when: string; kind: ToolActionKind };

/**
 * What a call does: one kind for every call of the tool, or the kind of the first case whose
 * condition the input holds, else `otherwise`. A call that does several things at once takes the
 * first case that holds, so list the case to be seen first.
 */
export type ToolActionKindRule =
  | ToolActionKind
  | { cases: readonly ToolActionCase[]; otherwise: ToolActionKind };

/** The kind of the call with this input; `undefined` when the tool declares none. */
export function callActionKind(
  rule: ToolActionKindRule | undefined,
  input: unknown,
): ToolActionKind | undefined {
  if (rule === undefined || typeof rule === 'string') return rule;
  const found = rule.cases.find(({ when }) => {
    const checks = parseChecks(when);
    return checks !== 'unreadable' && checks.every((check) => checkHolds(check, input));
  });
  return found?.kind ?? rule.otherwise;
}

/** Why a rule's condition can never be read from this tool's input, if one cannot. */
export function actionKindProblem(
  rule: ToolActionKindRule | undefined,
  inputSchema: Record<string, unknown>,
): string | undefined {
  if (rule === undefined || typeof rule === 'string') return undefined;
  for (const { when } of rule.cases) {
    const checks = parseChecks(when);
    if (checks === 'unreadable') {
      return `"${when}" is not a condition; write it like "action is erase".`; // labels-exempt: builder diagnostic
    }
    for (const check of checks) {
      const problem = checkProblem(check, inputSchema);
      if (problem) return problem;
    }
  }
  return undefined;
}
