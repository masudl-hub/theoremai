import { assertEquals } from '@std/assert';
import { costFromPrices } from '../../../src/kernel/protocols/prices.ts';
import { CLAUDE_MODELS, claudeModel } from '../../../src/providers/anthropic/models.ts';
import { anthropicPrices } from '../../../src/providers/anthropic/prices.ts';

Deno.test('every Claude model Theorem knows has a price, and every price a model', () => {
  const unpriced = CLAUDE_MODELS.filter(
    (id) => !costFromPrices(anthropicPrices, id, { input: 1, output: 1, total: 2 }),
  );
  assertEquals(unpriced, []);
  // A price for `claude-opus-4-5*` covers the dated ids, and is for the model without a date.
  const unknown = Object.keys(anthropicPrices.models).filter(
    (key) => !claudeModel(key.replace(/\*$/, '')),
  );
  assertEquals(unknown, []);
});
