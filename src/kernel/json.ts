import { z } from 'zod';

/** Any value JSON can hold. */
export type JsonValue =
  | string
  | number
  | boolean
  | null
  | JsonValue[]
  | { [key: string]: JsonValue };
export type JsonObject = { [key: string]: JsonValue };
export const jsonValueSchema: z.ZodType<JsonValue> = z.json();
export const jsonObjectSchema: z.ZodRecord<z.ZodString, z.ZodType<JsonValue>> = z.record(
  z.string(),
  jsonValueSchema,
);

/** `value` with every object's keys in order, so two values that differ only in key order encode the same. */
export function keySorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(keySorted);
  if (value && typeof value === 'object') {
    const ordered: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort())
      ordered[key] = keySorted((value as Record<string, unknown>)[key]);
    return ordered;
  }
  return value;
}
