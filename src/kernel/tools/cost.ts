/**
 * What one tool call cost, as the tool's `cost` slot says it. Theorem holds no
 * price and no unit list: the numbers and the units are the tool's.
 *
 * @module
 */

import { z } from 'zod';
import type { TurnEventOf } from '../types.ts';
import { messageOf, type ToolCallBase, toolEvent } from './events.ts';
import { issuePath } from './schema-issues.ts';

const usd = z.number().min(0);
const toolCallCostSchema = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('reported'), usd }),
  z.strictObject({ kind: z.literal('estimated'), usd }),
  z.strictObject({ kind: z.literal('unknown') }),
]);
const toolCallUsageSchema = z.strictObject({ amount: z.number().min(0), unit: z.string().min(1) });

/** What the service counted for one call, in a unit the tool names, such as credits. */
export interface ToolCallUsage {
  amount: number;
  unit: string;
}

/**
 * One call's cost: `reported` is the price the service's answer stated,
 * `estimated` is the price the tool declares (a free call is `usd: 0`), and
 * `unknown` is a billed call whose amount is not known. `usage` sits beside any
 * of them.
 */
export type ToolCallCost = (
  | { kind: 'reported'; usd: number }
  | { kind: 'estimated'; usd: number }
  | { kind: 'unknown' }
) & { usage?: ToolCallUsage };

/** A cost as a call's span records it: the slot's, or why there is none. */
export type ToolSpanCost = ToolCallCost | { kind: 'undeclared' } | { kind: 'not_sent' };

/** One call's cost as it becomes known: whether it was sent, then what its output cost. */
export interface ToolCostMeter {
  markSent(): void;
  /** Reads the cost of an output the tool's schema accepted. A bad slot is a warning, never a failed call. */
  price<TOut>(
    base: ToolCallBase,
    slot: ((output: TOut) => ToolCallCost) | undefined,
    output: TOut,
  ): Generator<TurnEventOf<'tool'>>;
  /** A call that left with no accepted output (it failed or was stopped) is `unknown`. */
  cost(): ToolSpanCost;
}

export function toolCostMeter(): ToolCostMeter {
  let sent = false;
  let priced: ToolCallCost | { kind: 'undeclared' } | undefined;
  return {
    markSent() {
      sent = true;
    },
    *price(base, slot, output) {
      if (!slot) {
        priced = { kind: 'undeclared' };
        return;
      }
      priced = { kind: 'unknown' };
      let said: unknown;
      try {
        said = slot(output);
      } catch (err) {
        yield costInvalid(base, `cost threw: ${messageOf(err)}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
        return;
      }
      const read = readCost(said);
      priced = read.cost;
      for (const problem of read.problems) yield costInvalid(base, problem);
    },
    cost() {
      if (!sent) return { kind: 'not_sent' };
      return priced ?? { kind: 'unknown' };
    },
  };
}

/** Reads the price and the usage apart, so a bad one does not drop the other. */
function readCost(said: unknown): { cost: ToolCallCost; problems: string[] } {
  let price = said;
  let counted: unknown;
  if (typeof said === 'object' && said !== null && 'usage' in said) {
    const { usage, ...rest } = said;
    price = rest;
    counted = usage;
  }
  const problems: string[] = [];
  const dollars = toolCallCostSchema.safeParse(price);
  if (!dollars.success) problems.push(`cost not recorded: ${why('cost', dollars.error)}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  const cost: ToolCallCost = dollars.success ? dollars.data : { kind: 'unknown' };
  const usage = toolCallUsageSchema.optional().safeParse(counted);
  if (!usage.success) problems.push(`usage not recorded: ${why('usage', usage.error)}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  return { cost: usage.data ? { ...cost, usage: usage.data } : cost, problems };
}

function why(root: string, error: z.ZodError): string {
  return error.issues
    .map((issue) => `${issuePath(issue.path) || root}: ${issue.message}`)
    .join('; ');
}

function costInvalid(base: ToolCallBase, message: string): TurnEventOf<'tool'> {
  return toolEvent(base, {
    phase: 'warning',
    warning: { code: 'cost_invalid', message, severity: 'warning' },
  });
}
