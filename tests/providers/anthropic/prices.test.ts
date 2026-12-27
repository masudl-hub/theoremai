import { assertAlmostEquals, assertEquals } from '@std/assert';
import { costFromPrices } from '../../../src/kernel/protocols/prices.ts';
import { anthropicPrices } from '../../../src/providers/anthropic/prices.ts';

const TOKENS = { input: 1_000_000, output: 1_000_000, total: 2_000_000 };

Deno.test('a dated Claude id is billed as the model without its date', () => {
  const cost = (id: string) => costFromPrices(anthropicPrices, id, TOKENS);
  assertAlmostEquals(cost('claude-haiku-4-5')?.usd ?? 0, 6);
  assertEquals(cost('claude-haiku-4-5-20251001'), cost('claude-haiku-4-5'));
  assertEquals(cost('claude-opus-4-5-20251101'), cost('claude-opus-4-5'));
});

Deno.test('a Claude model with no price has no cost', () => {
  assertEquals(costFromPrices(anthropicPrices, 'claude-next-1', TOKENS), undefined);
});
