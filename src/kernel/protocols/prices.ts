import type { TurnCost, TurnTokens } from '../turn-events.ts';

/** US dollars per million tokens. Thinking tokens are billed as output. */
export interface Rates {
  input: number;
  output: number;
  cachedInput?: number;
  /**
   * Rates for one modality's share of a side, keyed as `TurnTokens.byModality` keys it (`audio`,
   * `image`, …). A share with no rate here is billed at the side's own rate. `cachedInput` prices
   * the cached share by modality, read from `TurnTokens.byModality.cached`; a call whose cached
   * tokens come with no such split is left unpriced. A price with no `cachedInput` at all bills
   * cached tokens as input, at the `input` rates.
   */
  byModality?: {
    input?: Readonly<Record<string, number>>;
    output?: Readonly<Record<string, number>>;
    cachedInput?: Readonly<Record<string, number>>;
  };
}

/** One model's rates, and the higher ones a prompt above `longContext.above` input tokens is billed at. */
export interface ModelPrice extends Rates {
  longContext?: Rates & { above: number };
}

/**
 * A provider's prices, kept only where its API reports no cost. `models` is keyed by `apiId`; a
 * key ending in `*` covers every id that starts with what comes before it. `checked` is the date
 * the table was last checked against the provider's price page.
 */
export interface PriceTable {
  checked: string;
  models: Readonly<Record<string, ModelPrice>>;
}

/** A cost Theorem worked out from a price table, not one the API reported. */
export type EstimatedCost = TurnCost & { estimated: true };

const PER = 1_000_000;

function priceFor(table: PriceTable, apiId: string): ModelPrice | undefined {
  const exact = table.models[apiId];
  if (exact) return exact;
  let best: { prefix: string; price: ModelPrice } | undefined;
  for (const [key, price] of Object.entries(table.models))
    if (
      key.endsWith('*') &&
      apiId.startsWith(key.slice(0, -1)) &&
      key.length - 1 > (best?.prefix.length ?? -1)
    )
      best = { prefix: key.slice(0, -1), price };
  return best?.price;
}

/** Bills each priced modality's share at its rate, and the rest of the side at `rate`. */
function sideUsd(
  count: number,
  rate: number,
  modalityRates: Readonly<Record<string, number>> | undefined,
  shares: Record<string, number> | undefined,
): number {
  let rest = count;
  let usd = 0;
  for (const [modality, modalityRate] of Object.entries(modalityRates ?? {})) {
    const share = Math.min(shares?.[modality] ?? 0, rest);
    usd += share * modalityRate;
    rest -= share;
  }
  return usd + rest * rate;
}

/** Each modality's input share less its cached share, so a cached token is billed once. */
function uncachedShares(
  input: Record<string, number> | undefined,
  cached: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!input || !cached) return input;
  return Object.fromEntries(
    Object.entries(input).map(([modality, count]) => [
      modality,
      Math.max(0, count - (cached[modality] ?? 0)),
    ]),
  );
}

/**
 * The cost of one call from its tokens, or nothing for a model the table doesn't price, or for
 * cached tokens the provider did not split by modality when the model's cached rate depends on it.
 */
export function costFromPrices(
  table: PriceTable,
  apiId: string,
  tokens: TurnTokens,
): EstimatedCost | undefined {
  const price = priceFor(table, apiId);
  if (!price) return undefined;
  const rates =
    price.longContext && tokens.input > price.longContext.above ? price.longContext : price;
  // why: a price with no cached rate bills a cached token as any other input token.
  const cached = rates.cachedInput === undefined ? 0 : Math.min(tokens.cached ?? 0, tokens.input);
  const cachedShares = cached > 0 ? tokens.byModality?.cached : undefined;
  // invariant: no guessed rate. Cached tokens with no split, on a price whose cached rate differs by modality, leave the call unpriced.
  if (cached > 0 && !cachedShares && Object.keys(rates.byModality?.cachedInput ?? {}).length > 0)
    return undefined;
  const usd =
    (sideUsd(cached, rates.cachedInput ?? 0, rates.byModality?.cachedInput, cachedShares) +
      sideUsd(
        tokens.input - cached,
        rates.input,
        rates.byModality?.input,
        uncachedShares(tokens.byModality?.input, cachedShares),
      ) +
      sideUsd(tokens.output, rates.output, rates.byModality?.output, tokens.byModality?.output)) /
    PER;
  return { usd, estimated: true };
}
