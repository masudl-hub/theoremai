import type { PriceTable } from '../../kernel/protocols/prices.ts';

/* probed 2026-12-16: https://aistudio.google.com/docs/pricing, paid tier, standard, US dollars
 * per million tokens. The Gemini API reports no cost. On 2027-01-01 gemini-3.8-flash and
 * gemini-3.6-flash rise to $1.50 input, $0.15 cached and $7.50 output, and gemini-3.8-flash-tts and
 * gemini-3.8-flash-lite-tts double. The page lists no cached price for gemini-4-live, the 3.x live models, the
 * image models or the speech models, so their cached tokens are billed as input. Gemma,
 * gemini-3.7-flash and gemini-3.5-flash list no paid price; gemini-2.5-flash-image's output is all
 * image, $30 per million tokens. gemini-2.5-flash is shut down and its requests route to
 * gemini-3.5-flash-lite, billed at that model's rates (aistudio.google.com/docs/models/gemini-2.5-flash).
 * Thinking tokens are text output, recorded as `text` in the output shares (`thoughtShare` in
 * ../google/usage.ts): the gemini-live-1 row reads "Output price (including thinking tokens)"
 * $4.50 (text) / $12.00 (audio), a model writes its thoughts as text, and the Duplex 1 docs bill
 * "that reasoning as text input, cached input, and output tokens (including thoughts and function
 * calls)".
 */

const live = {
  input: 0.75,
  output: 4.5,
  byModality: { input: { audio: 3, image: 1, video: 1 }, output: { audio: 12 } },
};

/** What the Gemini API charges per model. */
export const geminiPrices: PriceTable = {
  checked: '2026-12-16',
  models: {
    'gemini-3.8-flash': { input: 0.75, output: 3.75, cachedInput: 0.075 },
    'gemini-3.6-flash': { input: 0.75, output: 3.75, cachedInput: 0.075 },
    'gemini-live-1': {
      ...live,
      cachedInput: 0.0375,
      byModality: { ...live.byModality, cachedInput: { audio: 0.15, image: 0.05, video: 0.05 } },
    },
    'gemini-4-live': live,
    'gemini-3.8-live': live,
    'gemini-3.8-live-extended-thinking': live,
    'gemini-3.1-flash-live-preview': live,
    'gemini-3.5-flash-lite': { input: 0.3, output: 2.5, cachedInput: 0.03 },
    'gemini-3.1-flash-lite': {
      input: 0.25,
      output: 1.5,
      cachedInput: 0.025,
      byModality: { input: { audio: 0.5 }, cachedInput: { audio: 0.05 } },
    },
    'gemini-3.1-pro-preview': {
      input: 2,
      output: 12,
      cachedInput: 0.2,
      longContext: { above: 200_000, input: 4, output: 18, cachedInput: 0.4 },
    },
    'gemini-3.1-flash-lite-image': {
      input: 0.25,
      output: 1.5,
      byModality: { output: { image: 30 } },
    },
    'gemini-3.8-flash-tts': { input: 0.5, output: 9 },
    'gemini-3.8-flash-lite-tts': { input: 0.5, output: 6 },
    'gemini-3.1-flash-tts-preview': { input: 1, output: 20 },
    'gemini-3-flash-preview': {
      input: 0.5,
      output: 3,
      cachedInput: 0.05,
      byModality: { input: { audio: 1 }, cachedInput: { audio: 0.1 } },
    },
    'gemini-2.5-flash': { input: 0.3, output: 2.5, cachedInput: 0.03 },
    'gemini-2.5-flash-lite': {
      input: 0.1,
      output: 0.4,
      cachedInput: 0.01,
      byModality: { input: { audio: 0.3 }, cachedInput: { audio: 0.03 } },
    },
    'gemini-2.5-flash-preview-tts': { input: 0.5, output: 10 },
    'gemini-2.5-flash-image': { input: 0.3, output: 30 },
  },
};
