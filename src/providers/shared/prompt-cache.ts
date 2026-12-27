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

/** How one protocol describes its cache settings: what a request keeps, and for how long, differ by service. */
export interface CacheWording {
  mode: string;
  /** What each mode caches. */
  modes: Record<CacheMode, string>;
  /** What no `cache` does. */
  unset: string;
  ttl: string;
  /** How long a cache with no `ttl` lives. */
  ttlUnset: string;
}

/** The `cache` option of a protocol, described in its own words. */
export function cacheOption(wording: CacheWording): z.ZodType<CacheSpec | undefined> {
  return z
    .strictObject({
      mode: z
        .enum(CACHE_MODES)
        .meta({ description: wording.mode, optionDescriptions: wording.modes }),
      ttl: z
        .enum(CACHE_TTLS)
        .optional()
        .meta({ description: wording.ttl, unset: wording.ttlUnset }),
    })
    .optional()
    .meta({ description: 'Prompt caching, for models that support it.', unset: wording.unset }); // labels-exempt: builder field description, read by the studio and docs
}

/** The `cache_control` a cache breakpoint carries. */
export function cacheControl(spec: CacheSpec): JsonObject {
  return spec.ttl ? { type: 'ephemeral', ttl: spec.ttl } : { type: 'ephemeral' };
}
