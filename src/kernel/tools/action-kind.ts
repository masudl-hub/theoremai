import type { ToolActionKind } from '../schema.ts';
import { isRecord } from '../util/record.ts';
import { checkHolds, checkProblem, parseChecks } from './activity-label.ts';

/**
 * A condition on the call's input, as a label's `when` writes it (`action is erase`), and its kind.
 * With `in`, the name of a list in the input, the condition reads that list's items and the case
 * holds when any one of them does.
 */
export type ToolActionCase = { when: string; kind: ToolActionKind; in?: string };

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
  const found = rule.cases.find(({ when, in: list }) => {
    const checks = parseChecks(when);
    if (checks === 'unreadable') return false;
    const holds = (value: unknown) => checks.every((check) => checkHolds(check, value));
    if (list === undefined) return holds(input);
    const items = isRecord(input) ? input[list] : undefined;
    return Array.isArray(items) && items.some(holds);
  });
  return found?.kind ?? rule.otherwise;
}

/** The schema of each item of the input's list `name`; undefined when it is not a list. */
function itemSchema(
  inputSchema: Record<string, unknown>,
  name: string,
): Record<string, unknown> | undefined {
  const fields = inputSchema.properties;
  const list = isRecord(fields) ? fields[name] : undefined;
  return isRecord(list) && isRecord(list.items) ? list.items : undefined;
}

/** Why a rule's condition can never be read from this tool's input, if one cannot. */
export function actionKindProblem(
  rule: ToolActionKindRule | undefined,
  inputSchema: Record<string, unknown>,
): string | undefined {
  if (rule === undefined || typeof rule === 'string') return undefined;
  for (const { when, in: list } of rule.cases) {
    const read = list === undefined ? inputSchema : itemSchema(inputSchema, list);
    if (!read) {
      return `"${list}" in "in" is not a list of this tool's input.`; // labels-exempt: builder diagnostic
    }
    const checks = parseChecks(when);
    if (checks === 'unreadable') {
      return `"${when}" is not a condition; write it like "action is erase".`; // labels-exempt: builder diagnostic
    }
    for (const check of checks) {
      const problem = checkProblem(check, read);
      if (problem) return problem;
    }
  }
  return undefined;
}
