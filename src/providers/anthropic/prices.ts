import type { PriceTable, Rates } from '../../kernel/protocols/prices.ts';

/* probed 2026-12-26: https://platform.claude.com/docs/en/about-claude/pricing, standard, US dollars
 * per million tokens. The Messages API reports no cost. A write kept 5 minutes costs 1.25 times the
 * input rate, one kept an hour twice it. Thinking is billed as output. The table names each model
 * in full: `claude-opus-5*` would also cover the cheaper claude-opus-5-5 and claude-opus-5-6.
 * claude-haiku-5-5 bills the whole call at its higher rates once the prompt, cached tokens
 * included, passes 100,000 tokens.
 */

function rates(input: number, output: number, cachedInput: number): Rates {
  return { input, output, cachedInput, cacheWrite: input * 1.25, cacheWrite1h: input * 2 };
}

const fable51 = rates(10, 50, 0.25);
const fable5 = rates(10, 50, 1);
const fable52 = rates(8, 40, 0.2);
const opus = rates(5, 25, 0.5);

/** What the Claude API charges per model. */
export const anthropicPrices: PriceTable = {
  checked: '2026-12-26',
  models: {
    'claude-fable-5-2': fable52,
    'claude-mythos-5-2': fable52,
    'claude-fable-5-1': fable51,
    'claude-mythos-5-1': fable51,
    'claude-fable-5': fable5,
    'claude-mythos-5': fable5,
    'claude-opus-5-6': rates(4, 20, 0.2),
    'claude-opus-5-5': rates(4, 20, 0.2),
    'claude-opus-5': opus,
    'claude-opus-4-8': opus,
    'claude-opus-4-7': opus,
    'claude-opus-4-6': opus,
    'claude-opus-4-5*': opus,
    'claude-sonnet-5-6': rates(2, 10, 0.1),
    'claude-sonnet-5-5': rates(2, 10, 0.1),
    'claude-sonnet-5': rates(2, 10, 0.2),
    'claude-sonnet-4-6': rates(3, 15, 0.3),
    'claude-haiku-5-5': {
      ...rates(0.1, 0.5, 0.01),
      longContext: { above: 100_000, ...rates(0.5, 2.5, 0.05) },
    },
    'claude-haiku-4-5*': rates(1, 5, 0.1),
  },
};
