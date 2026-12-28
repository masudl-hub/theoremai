import type { TurnCost, TurnTokens } from '../turn-events.ts';

/** US dollars per million tokens. Thinking tokens are billed as output. */
export interface Rates {
  input: number;
  output: number;
  cachedInput?: number;
  /**
   * Tokens written into the provider's cache, where writing costs more than plain input. Unset, a
   * written token is billed at `input`.
   */
  cacheWrite?: number;
  /** The written tokens the provider keeps for an hour. Unset, they are billed at `cacheWrite`. */
  cacheWrite1h?: number;
  /**
   * Rates for one modality's share of a side, keyed as `TurnTokens.byModality` keys it (`audio`,
   * `image`, …). A share with no rate here is billed at the side's own rate. `cachedInput` prices
   * the cached share by modality, read from `TurnTokens.byModality.cached`. Where a side's rate
   * depends on the modality, a call whose shares do not account for every token of that side is
   * left unpriced. A price with no `cachedInput` at all bills cached tokens as input, at the
   * `input` rates.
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

/** Whether the shares, by modality, account for every one of `count` tokens. */
function typesKnown(count: number, shares: Record<string, number> | undefined): boolean {
  if (count === 0) return true;
  return Object.values(shares ?? {}).reduce((sum, share) => sum + share, 0) === count;
}

/** Bills the tokens written into the cache, the hour-long ones at their own rate. */
function writtenUsd(count: number, hourLong: number, rates: Rates): number {
  const rate = rates.cacheWrite ?? rates.input;
  const long = Math.min(hourLong, count);
  return long * (rates.cacheWrite1h ?? rate) + (count - long) * rate;
}

function hasModalityRates(rates: Readonly<Record<string, number>> | undefined): boolean {
  return Object.keys(rates ?? {}).length > 0;
}

/**
 * Whether the call holds a token whose rate depends on its modality, and whose modality the
 * provider did not say. It gives none for a written token.
 */
function rateUnknown(rates: Rates, tokens: TurnTokens, cached: number, written: number): boolean {
  const modalInput = hasModalityRates(rates.byModality?.input);
  const modalCached = modalInput || hasModalityRates(rates.byModality?.cachedInput);
  return (
    (modalInput && (written > 0 || !typesKnown(tokens.input, tokens.byModality?.input))) ||
    (modalCached && !typesKnown(cached, tokens.byModality?.cached))
  );
}

/**
 * The cost of one call from its tokens, or nothing for a model the table doesn't price. Nothing,
 * too, when the model's input or cached rate depends on the modality and the provider's shares do
 * not account for every input or cached token: a token of unknown type has no known price.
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
  const written =
    rates.cacheWrite === undefined ? 0 : Math.min(tokens.cacheWrite ?? 0, tokens.input - cached);
  // invariant: no guessed rate. A token whose modality is unknown, where the rate depends on it, leaves the call unpriced.
  if (rateUnknown(rates, tokens, cached, written)) return undefined;
  const usd =
    (sideUsd(cached, rates.cachedInput ?? 0, rates.byModality?.cachedInput, cachedShares) +
      sideUsd(
        tokens.input - cached - written,
        rates.input,
        rates.byModality?.input,
        uncachedShares(tokens.byModality?.input, cachedShares),
      ) +
      writtenUsd(written, tokens.cacheWrite1h ?? 0, rates) +
      sideUsd(tokens.output, rates.output, rates.byModality?.output, tokens.byModality?.output)) /
    PER;
  return { usd, estimated: true };
}
