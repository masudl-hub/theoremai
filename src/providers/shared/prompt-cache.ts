import { z } from 'zod';
import type { JsonObject } from '../../kernel/json.ts';

/** What is cached: the whole request (`automatic`) or the system instruction only (`system`). */
export const CACHE_MODES = ['automatic', 'system'] as const;
/** One of {@linkcode CACHE_MODES}. */
export type CacheMode = (typeof CACHE_MODES)[number];
/** How long a cached prompt is kept. */
export const CACHE_TTLS = ['5m', '1h'] as const;
/** One of {@linkcode CACHE_TTLS}. */
export type CacheTtl = (typeof CACHE_TTLS)[number];

/**
 * Prompt-cache policy (`models.*.options.cache`).
 *
 * - `automatic` — top-level `cache_control`; breakpoint advances with the conversation.
 * - `system` — explicit breakpoint on the system instruction only.
 */
export interface CacheSpec {
  mode: CacheMode;
  /** How long the cache lives. Omit → the upstream's default, typically 5 minutes on Anthropic. */
  ttl?: CacheTtl;
}

// labels-exempt: builder field description, read by the studio and docs
export const cache: z.ZodType<CacheSpec> = z
  .strictObject({
    mode: z
      .enum(CACHE_MODES)
      .describe(
        'What is cached: the whole request (`automatic`) or the system instruction only (`system`).',
      ),
    ttl: z
      .enum(CACHE_TTLS)
      .optional()
      .describe('How long the cache is kept. Absent: the upstream default.'),
  })
  .describe('Prompt caching, for models that support it.');

/** The `cache_control` a cache breakpoint carries. */
export function cacheControl(spec: CacheSpec): JsonObject {
  return spec.ttl ? { type: 'ephemeral', ttl: spec.ttl } : { type: 'ephemeral' };
}
