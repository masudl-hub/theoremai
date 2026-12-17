import type { PriceTable } from '../../kernel/protocols/prices.ts';

/* probed 2026-12-02: https://aistudio.google.com/docs/pricing, paid tier, US dollars per
 * million tokens. The Gemini API reports no cost. On 2027-01-01 gemini-3.8-flash and
 * gemini-3.6-flash rise to $1.50 input and $7.50 output, and gemini-3.8-flash-tts and
 * gemini-3.8-flash-lite-tts double. Cached input is one rate here, so gemini-3.1-flash-lite's cached audio
 * ($0.05) is billed at its cached text rate. Gemma, gemini-3.7-flash and gemini-3.5-flash list no paid price;
 * gemini-2.5-flash-image's output is all image, $30 per million tokens. gemini-2.5-flash is no
 * longer on the page, so its row keeps the price probed 2026-10-15.
 * probed 2026-12-16: gemini-live-1, from the same page. Its cached input is $0.0375 text, $0.15
 * audio and $0.05 image or video (implicit caching only); the table has one cached rate and the
 * usage row no cached split by modality, so every cached token is billed at the text rate.
 */

const live = {
  input: 0.75,
  output: 4.5,
  byModality: { input: { audio: 3, image: 1, video: 1 }, output: { audio: 12 } },
};

/** What the Gemini API charges per model. */
export const geminiPrices: PriceTable = {
  checked: '2026-12-02',
  models: {
    'gemini-3.8-flash': { input: 0.75, output: 3.75, cachedInput: 0.075 },
    'gemini-3.6-flash': { input: 0.75, output: 3.75, cachedInput: 0.075 },
    'gemini-live-1': { ...live, cachedInput: 0.0375 },
    'gemini-4-live': live,
    'gemini-3.8-live': live,
    'gemini-3.8-live-extended-thinking': live,
    'gemini-3.1-flash-live-preview': live,
    'gemini-3.5-flash-lite': { input: 0.3, output: 2.5, cachedInput: 0.03 },
    'gemini-3.1-flash-lite': {
      input: 0.25,
      output: 1.5,
      cachedInput: 0.025,
      byModality: { input: { audio: 0.5 } },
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
      byModality: { input: { audio: 1 } },
    },
    'gemini-2.5-flash': {
      input: 0.3,
      output: 2.5,
      cachedInput: 0.03,
      byModality: { input: { audio: 1 } },
    },
    'gemini-2.5-flash-lite': {
      input: 0.1,
      output: 0.4,
      cachedInput: 0.01,
      byModality: { input: { audio: 0.3 } },
    },
    'gemini-2.5-flash-preview-tts': { input: 0.5, output: 10 },
    'gemini-2.5-flash-image': { input: 0.3, output: 30 },
  },
};
