/**
 * What one tool call cost, as the tool's `cost` slot says it. Theorem holds no
 * price: the numbers are the tool's.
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

/**
 * One call's cost: `reported` is the price the service's answer stated,
 * `estimated` is the price the tool declares (a free call is `usd: 0`), and
 * `unknown` is a billed call whose amount is not known.
 */
export type ToolCallCost =
  | { kind: 'reported'; usd: number }
  | { kind: 'estimated'; usd: number }
  | { kind: 'unknown' };

/** A cost as a call's span records it: the slot's, or why there is none. */
export type ToolSpanCost = ToolCallCost | { kind: 'undeclared' } | { kind: 'not_sent' };

/** One call's cost as it becomes known: whether it was sent, then what its output cost. */
export class ToolCostMeter {
  private sent = false;
  private priced?: ToolCallCost | { kind: 'undeclared' };

  markSent(): void {
    this.sent = true;
  }

  /** Reads the cost of an output the tool's schema accepted. A bad slot is a warning, never a failed call. */
  *price<TOut>(
    base: ToolCallBase,
    cost: ((output: TOut) => ToolCallCost) | undefined,
    output: TOut,
  ): Generator<TurnEventOf<'tool'>> {
    if (!cost) {
      this.priced = { kind: 'undeclared' };
      return;
    }
    this.priced = { kind: 'unknown' };
    let said: unknown;
    try {
      said = cost(output);
    } catch (err) {
      yield costInvalid(base, `cost threw: ${messageOf(err)}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      return;
    }
    const parsed = toolCallCostSchema.safeParse(said);
    if (parsed.success) {
      this.priced = parsed.data;
      return;
    }
    const why = parsed.error.issues
      .map((issue) => `${issuePath(issue.path) || 'cost'}: ${issue.message}`)
      .join('; ');
    yield costInvalid(base, `cost not recorded: ${why}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }

  /** A call that left with no accepted output (it failed or was stopped) is `unknown`. */
  cost(): ToolSpanCost {
    if (!this.sent) return { kind: 'not_sent' };
    return this.priced ?? { kind: 'unknown' };
  }
}

function costInvalid(base: ToolCallBase, message: string): TurnEventOf<'tool'> {
  return toolEvent(base, {
    phase: 'warning',
    warning: { code: 'cost_invalid', message, severity: 'warning' },
  });
}
