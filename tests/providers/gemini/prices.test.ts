import { assertAlmostEquals } from '@std/assert';
import { costFromPrices } from '../../../src/kernel/protocols/prices.ts';
import { geminiPrices } from '../../../src/providers/gemini/prices.ts';

const M = 1_000_000;

Deno.test('gemini-live-1 bills each kind of token at its own rate, cached ones included', () => {
  const cost = costFromPrices(geminiPrices, 'gemini-live-1', {
    input: 6 * M,
    output: 2 * M,
    cached: 3 * M,
    total: 8 * M,
    byModality: {
      input: { text: 2 * M, audio: 2 * M, image: 2 * M },
      cached: { text: M, audio: M, image: M },
      output: { audio: M },
    },
  });
  // cached: text 0.0375 + audio 0.15 + image 0.05; input: text 0.75 + audio 3 + image 1;
  // output: audio 12 + text 4.5
  assertAlmostEquals(cost?.usd ?? 0, 0.0375 + 0.15 + 0.05 + 0.75 + 3 + 1 + 12 + 4.5);
});

Deno.test('cached audio bills at its own rate on the Gemini rows that list one', () => {
  const tokens = {
    input: M,
    output: 0,
    cached: M,
    total: M,
    byModality: { input: { audio: M }, cached: { audio: M } },
  };
  for (const [model, usd] of [
    ['gemini-3.1-flash-lite', 0.05],
    ['gemini-3-flash-preview', 0.1],
    ['gemini-2.5-flash-lite', 0.03],
  ] as const) {
    assertAlmostEquals(costFromPrices(geminiPrices, model, tokens)?.usd ?? 0, usd);
  }
});
