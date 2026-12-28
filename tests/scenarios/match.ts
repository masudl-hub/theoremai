/**
 * How a scenario's `expect` is compared: an object holds at least the fields named, a list holds
 * exactly the items named, and anything else is equal. The operators, each alone in its object:
 * `$any` (there, whatever it is), `$absent`, `$size`, `$has` (a list or text holds each),
 * `$last`, `$not`, `$from` (equal to the value at a path of what the scenario has seen).
 *
 * @module
 */

export type Fields = Record<string, unknown>;

export function isFields(value: unknown): value is Fields {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** The value at `path`, whose steps are field names and list places, `-1` being the last. */
export function valueAt(root: unknown, path: string): unknown {
  let at = root;
  for (const key of path.split('.')) {
    if (Array.isArray(at)) at = at.at(Number(key));
    else if (isFields(at)) at = at[key];
    else return undefined;
  }
  return at;
}

function sizeOf(value: unknown): number | undefined {
  if (typeof value === 'string' || Array.isArray(value)) return value.length;
  return isFields(value) ? Object.keys(value).length : undefined;
}

const show = (value: unknown) => JSON.stringify(value)?.slice(0, 600) ?? 'nothing';

type Check = (operand: unknown, actual: unknown, root: unknown, path: string) => string[];

const holdsEach: Check = (operand, actual, root, path) => {
  const wanted = Array.isArray(operand) ? operand : [operand];
  return wanted.flatMap((want) => {
    const found =
      typeof actual === 'string'
        ? actual.includes(String(want))
        : Array.isArray(actual) && actual.some((item) => mismatches(want, item, root).length === 0);
    return found ? [] : [`${path}: ${show(actual)} does not hold ${show(want)}`];
  });
};

const OPERATORS: Record<string, Check> = {
  $any: (_operand, actual, _root, path) =>
    actual === undefined || actual === null ? [`${path}: nothing is there`] : [],
  $absent: (_operand, actual, _root, path) =>
    actual === undefined ? [] : [`${path}: ${show(actual)} is there`],
  $size: (operand, actual, _root, path) =>
    sizeOf(actual) === operand
      ? []
      : [`${path}: ${show(actual)} has size ${sizeOf(actual)}, not ${show(operand)}`],
  $has: holdsEach,
  $last: (operand, actual, root, path) =>
    mismatches(operand, Array.isArray(actual) ? actual.at(-1) : undefined, root, `${path}.-1`),
  $not: (operand, actual, root, path) =>
    mismatches(operand, actual, root).length > 0 ? [] : [`${path}: is ${show(operand)}`],
  $from: (operand, actual, root, path) =>
    mismatches(valueAt(root, String(operand)), actual, root, path),
};

/** What stands for a file or an interface in the state: compared as it is written. */
const MARKS = new Set(['$file', '$iface']);

/** Each way `actual` is not as `want` says, with its path; none when it is. */
export function mismatches(want: unknown, actual: unknown, root: unknown, path = '$'): string[] {
  if (Array.isArray(want)) {
    if (!Array.isArray(actual)) return [`${path}: ${show(actual)} is not a list`];
    if (actual.length !== want.length)
      return [`${path}: has ${actual.length} items, not ${want.length}: ${show(actual)}`];
    return want.flatMap((item, i) => mismatches(item, actual[i], root, `${path}.${i}`));
  }
  if (!isFields(want))
    return Object.is(want, actual) ? [] : [`${path}: ${show(actual)}, not ${show(want)}`];
  const [key, ...others] = Object.keys(want);
  if (key?.startsWith('$') && !MARKS.has(key)) {
    const check = OPERATORS[key];
    if (!check || others.length > 0) throw new Error(`${path}: ${show(want)} is not an operator`);
    return check(want[key], actual, root, path);
  }
  if (!isFields(actual)) return [`${path}: ${show(actual)}, not ${show(want)}`];
  return Object.entries(want).flatMap(([name, item]) =>
    mismatches(item, actual[name], root, `${path}.${name}`),
  );
}
