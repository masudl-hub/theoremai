/** True for a non-null object that is not an array. */
export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Whether two values read the same, `depth` levels down: arrays and plain objects by their
 * entries, whatever order the keys are in; functions, class instances, and anything deeper by
 * identity.
 */
export function sameShape(a: unknown, b: unknown, depth = Number.POSITIVE_INFINITY): boolean {
  if (a === b || Object.is(a, b)) return true;
  if (depth === 0 || !isListOrPlain(a) || !isListOrPlain(b)) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keys = Object.keys(a);
  return (
    keys.length === Object.keys(b).length &&
    keys.every((key) => Object.hasOwn(b, key) && sameShape(a[key], b[key], depth - 1))
  );
}

function isListOrPlain(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value)) return true;
  const proto = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}
