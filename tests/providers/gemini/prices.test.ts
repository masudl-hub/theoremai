import { assertAlmostEquals } from '@std/assert';
import { costFromPrices } from '../../../src/kernel/protocols/prices.ts';
import { geminiPrices } from '../../../src/providers/gemini/prices.ts';

Deno.test('gemini-live-1 bills audio and text at its own rates, and cached input at its text rate', () => {
  const cost = costFromPrices(geminiPrices, 'gemini-live-1', {
    input: 3_000_000,
    output: 2_000_000,
    cached: 1_000_000,
    total: 5_000_000,
    byModality: { input: { audio: 1_000_000 }, output: { audio: 1_000_000 } },
  });
  // 1M cached × 0.0375 + 1M audio × 3 + 1M text × 0.75 + 1M audio out × 12 + 1M text out × 4.5
  assertAlmostEquals(cost?.usd ?? 0, 0.0375 + 3 + 0.75 + 12 + 4.5);
});
