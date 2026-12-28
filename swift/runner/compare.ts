/** @module What two values, plain as JSON has them, differ in. The order of an object's keys is no difference. */

type Fields = Record<string, unknown>;

const isObject = (value: unknown): value is Fields => typeof value === 'object' && value !== null;

function shown(value: unknown): string {
  const text = JSON.stringify(value) ?? String(value);
  return text.length > 200 ? `${text.slice(0, 200)}…` : text;
}

/** One line for each place where `got` is not what `want` is. */
export function differences(got: unknown, want: unknown, path = '$'): string[] {
  if (Object.is(got, want)) return [];
  if (!isObject(got) || !isObject(want) || Array.isArray(got) !== Array.isArray(want)) {
    return [`${path} is ${shown(got)}, not ${shown(want)}`];
  }
  const keys = new Set([...Object.keys(want), ...Object.keys(got)]);
  return [...keys].flatMap((key) => {
    const at = Array.isArray(want) ? `${path}[${key}]` : `${path}.${key}`;
    if (!Object.hasOwn(got, key)) return [`${at} is missing; it is ${shown(want[key])}`];
    if (!Object.hasOwn(want, key)) return [`${at} is ${shown(got[key])}, and should not be there`];
    return differences(got[key], want[key], at);
  });
}
