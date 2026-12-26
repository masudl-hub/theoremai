/* probed 2026-09-23:
 * Google usage lists, in the spellings the wire sends:
 *
 * - Interactions: `input_tokens_by_modality` / `output_tokens_by_modality`,
 *   `[{ modality: 'text', tokens }]`; `cached_tokens_by_modality` in the same
 *   shape on a cache hit (probed 2026-12-16, gemini-3.1-flash-lite); `grounding_tool_count`,
 *   `[{ type, count, search_query_count }]`.
 * - Live: `promptTokensDetails` / `responseTokensDetails`,
 *   `[{ modality: 'TEXT', tokenCount }]`; `cacheTokensDetails` in the same shape
 *   on a cache hit (probed 2026-12-16, gemini-live-1).
 *
 * Both list only some modalities (Live listed 126 text of 144 prompt tokens;
 * an image reply listed 1,120 image of 1,378 output tokens), so the shares
 * are kept as reported and never filled to the total.
 */

import { asRecord } from '../../kernel/engine/record.ts';
import { usageCount } from '../../kernel/engine/usage.ts';
import type { TurnGroundingCount, TurnTokens } from '../../kernel/types.ts';

export function modalityCounts(
  raw: unknown,
  countKey: 'tokens' | 'tokenCount',
): Record<string, number> | undefined {
  if (!Array.isArray(raw)) return undefined;
  const counts: Record<string, number> = {};
  for (const entry of raw) {
    const rec = asRecord(entry);
    const count = usageCount(rec?.[countKey]);
    if (typeof rec?.modality === 'string' && count !== undefined) {
      const modality = rec.modality.toLowerCase();
      counts[modality] = (counts[modality] ?? 0) + count;
    }
  }
  return Object.keys(counts).length > 0 ? counts : undefined;
}

/** Two lists of shares by modality, added together; `undefined` when both are. */
export function addCounts(
  a: Record<string, number> | undefined,
  b: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!a || !b) return a ?? b;
  const sum = { ...a };
  for (const [modality, count] of Object.entries(b)) sum[modality] = (sum[modality] ?? 0) + count;
  return sum;
}

/**
 * Thought tokens as output text. Neither usage list counts them (Live: `thoughtsTokenCount`;
 * Interactions: `total_thought_tokens`, probed 2026-12-16). A model writes its thoughts as text,
 * and Google bills them as text output: see the note in `gemini/prices.ts`.
 */
export function thoughtShare(thoughts: number): Record<string, number> | undefined {
  return thoughts > 0 ? { text: thoughts } : undefined;
}

export function byModality(
  input: Record<string, number> | undefined,
  output: Record<string, number> | undefined,
  cached?: Record<string, number>,
): TurnTokens['byModality'] {
  if (!input && !output && !cached) return undefined;
  return {
    ...(input ? { input } : {}),
    ...(output ? { output } : {}),
    ...(cached ? { cached } : {}),
  };
}

export function groundingCounts(raw: unknown): TurnGroundingCount[] | undefined {
  if (!Array.isArray(raw)) return undefined;
  const counts = raw.flatMap((entry): TurnGroundingCount[] => {
    const rec = asRecord(entry);
    const count = usageCount(rec?.count);
    if (typeof rec?.type !== 'string' || count === undefined) return [];
    const queries = usageCount(rec.search_query_count);
    return [
      { type: rec.type, count, ...(queries === undefined ? {} : { searchQueryCount: queries }) },
    ];
  });
  return counts.length > 0 ? counts : undefined;
}
