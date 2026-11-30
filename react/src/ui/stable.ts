import { useState } from 'react';

/**
 * Whether two values read the same, `depth` levels down: arrays and plain objects by their
 * entries; functions, class instances, and anything deeper by identity.
 */
export function sameShape(a: unknown, b: unknown, depth: number): boolean {
  if (Object.is(a, b)) return true;
  if (depth === 0 || !isListOrRecord(a) || !isListOrRecord(b)) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameShape(a[key], b[key], depth - 1))
  );
}

function isListOrRecord(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

/** `value`, as the object last given while it still reads the same `depth` levels down. */
export function useStable<T>(value: T, depth: number): T {
  const [held] = useState(() => ({ value }));
  if (!sameShape(held.value, value, depth)) held.value = value;
  return held.value;
}
