import { isRecord } from '../util/record.ts';

const PLACEHOLDER = /\{\{?([^{}]*)\}\}?/g;
// why: Control and bidi-override characters would let a tool's output restyle or reorder the label.
const UNPRINTABLE = /[\p{Cc}\p{Cf}]/gu;
const INDEX = /^-?\d+$/;
const ISO_DATE =
  /^(\d{4})-(\d{2})-(\d{2})(?:[T ](\d{2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const NUMBER = new Intl.NumberFormat(undefined, { maximumFractionDigits: 2 });
// why: The forms are the author's English words, so English rules choose between them.
const PLURAL = new Intl.PluralRules('en');
// why: Dates show the wall-clock time as the tool wrote it, not converted to the server's zone.
const DAY = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeZone: 'UTC' });
const DAY_TIME = new Intl.DateTimeFormat(undefined, {
  dateStyle: 'medium',
  timeStyle: 'short',
  timeZone: 'UTC',
});

const JOINED = /^\+\s+/;
/** The colon that ends a line's condition: the first one followed by a space or the line's end. */
const WHEN_ENDS = /:(?:\s|$)/;
const CHECK = /^(\S+) is (?:(not) )?(\S.*)$/;
const HAS = /^(\S+) has (\S+)$/;

/** One line of wording, or a list of lines read top to bottom: the first that fits is shown. */
export type LabelTemplate = string | readonly string[];

type Side = 'input' | 'output';
/** `{count hit|hits}`: the word for one, and for any other number. */
type Forms = { one: string; other: string };
type Placeholder = { path: string; fallback?: string; forms?: Forms | 'unreadable' };
type Route = { side: Side; keys: string[]; prefixed: boolean };
/**
 * `when status is archived`, or `when action has erase`: whether the group at `path` holds the
 * field `has`; `when input has location` asks the whole input. `expected: null` is the check
 * "is null".
 */
export type Check =
  | { path: string; negated: boolean; expected: string | null }
  | { path: string; has: string };
export type Line = { joined: boolean; when: Check[] | 'unreadable'; text: string };
/** A line on its own, or a run of neighbouring `+` lines that show together. */
type Entry = { joined: boolean; lines: { line: Line; number: number }[] };

function parsePlaceholder(raw: string): Placeholder {
  const text = raw.trim();
  const end = text.search(/[\s|]/);
  if (end < 0) return { path: text };
  const path = text.slice(0, end);
  const rest = text.slice(end).trimStart();
  if (rest.startsWith('|')) return { path, fallback: rest.slice(1).trim() };
  const [one = '', other = '', ...fallback] = rest.split('|').map((part) => part.trim());
  const forms = one && other ? { one, other } : 'unreadable';
  return fallback.length ? { path, forms, fallback: fallback.join('|') } : { path, forms };
}

/** `input.x` and `output.x` read one side; a bare path reads the input, then the output. */
function routes(path: string, sides: readonly Side[]): Route[] {
  const keys = path.split('.');
  const [head, ...rest] = keys;
  if ((head === 'input' || head === 'output') && rest.length) {
    return [{ side: head, keys: rest, prefixed: true }];
  }
  return sides.map((side) => ({ side, keys, prefixed: false }));
}

function valueAt(source: unknown, keys: readonly string[]): unknown {
  let value = source;
  for (const key of keys) {
    if (Array.isArray(value)) {
      if (key === 'length') value = value.length;
      else if (INDEX.test(key)) value = value.at(Number(key));
      else return undefined;
    } else if (isRecord(value) && Object.hasOwn(value, key)) value = value[key];
    else return undefined;
  }
  return value;
}

function dateText(text: string): string | undefined {
  const match = ISO_DATE.exec(text);
  if (!match) return undefined;
  const [year = 0, month = 0, day = 0, hour = 0, minute = 0] = match
    .slice(1)
    .map((part) => Number(part ?? 0));
  const at = new Date(Date.UTC(year, month - 1, day, hour, minute));
  if (Number.isNaN(at.getTime()) || at.getUTCDate() !== day) return undefined;
  return (match[4] === undefined ? DAY : DAY_TIME).format(at);
}

/**
 * The host's name for a text value a label shows, such as a record's name for its id. `undefined`
 * shows the value as the call has it; `null` says the value is not for the person to read (an id
 * the host has no name for), so a line that would show it does not fit and the next line shows.
 */
export type LabelName = (value: string) => string | null | undefined;

function printable(value: string): string {
  return value.replace(UNPRINTABLE, ' ').replace(/\s+/g, ' ').trim();
}

/** The host's name for `text`, made printable; `undefined` when it has none, `null` when it holds the value back. */
function hostName(text: string, labelName: LabelName | undefined): string | null | undefined {
  if (!labelName) return undefined;
  let name: string | null | undefined;
  try {
    name = labelName(text);
  } catch {
    // why: A label is words about a call; a lookup that throws must not fail the call, so the value shows as sent.
    return undefined;
  }
  if (name === null) return null;
  return typeof name === 'string' ? printable(name) || undefined : undefined;
}

function labelValue(value: unknown, labelName?: LabelName): string | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? NUMBER.format(value) : undefined;
  if (typeof value !== 'string') return undefined;
  const text = printable(value);
  if (!text) return undefined;
  const name = hostName(text, labelName);
  if (name === null) return undefined;
  return name ?? dateText(text) ?? text;
}

function parseChecks(raw: string): Check[] | 'unreadable' {
  const checks: Check[] = [];
  // why: one space between words first, so no pattern below can try a run of spaces two ways.
  for (const part of raw.replace(/\s+/g, ' ').split(' and ')) {
    const has = HAS.exec(part.trim());
    if (has?.[1] && has[2]) {
      checks.push({ path: has[1], has: has[2] });
      continue;
    }
    const match = CHECK.exec(part.trim());
    const [, path, not, expected] = match ?? [];
    if (!path || !expected) return 'unreadable';
    const literal = expected.trim();
    checks.push({ path, negated: Boolean(not), expected: literal === 'null' ? null : literal });
  }
  return checks;
}

/** A line's head, with its text exactly as written after the condition. */
export function splitWhen(raw: string): Line {
  const joined = JOINED.test(raw);
  const rest = raw.replace(JOINED, '').trimStart();
  if (!/^when(\s|$)/.test(rest)) return { joined, when: [], text: rest };
  const end = rest.search(WHEN_ENDS);
  if (end < 0) return { joined, when: 'unreadable', text: '' };
  return { joined, when: parseChecks(rest.slice(4, end)), text: rest.slice(end + 1).trimStart() };
}

/** `+ when status is archived: archiving {name}` is a joined line, with one check, then its text. */
function parseLine(raw: string): Line {
  const line = splitWhen(raw);
  return { ...line, text: line.text.trim() };
}

function entriesOf(template: LabelTemplate): Entry[] {
  const raw = typeof template === 'string' ? [template] : template;
  const entries: Entry[] = [];
  raw.forEach((text, index) => {
    const line = parseLine(text);
    const last = entries.at(-1);
    if (line.joined && last?.joined) last.lines.push({ line, number: index + 1 });
    else entries.push({ joined: line.joined, lines: [{ line, number: index + 1 }] });
  });
  return entries;
}

/**
 * The input keys a check reads, or `undefined` when it names the output. `input has <field>`
 * asks the whole input, so a flat tool's label can say whether a top-level field was sent.
 */
function checkKeys(check: Check): string[] | undefined {
  if ('has' in check && check.path === 'input') return [];
  const [route] = routes(check.path, ['input']);
  return route?.side === 'input' ? route.keys : undefined;
}

// why: "is not" is the plain opposite of "is", so a field the model left out is not any value.
export function checkHolds(check: Check, input: unknown): boolean {
  const keys = checkKeys(check);
  if (!keys) return false;
  const value = valueAt(input, keys);
  if ('has' in check) return isRecord(value) && Object.hasOwn(value, check.has);
  const comparable =
    typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean';
  const is = check.expected === null ? value === null : comparable && `${value}` === check.expected;
  return is !== check.negated;
}

/** "a", "a and b", "a, b, and c". */
function joinedInWords(parts: readonly string[]): string {
  if (parts.length <= 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')}${parts.length > 2 ? ',' : ''} and ${parts.at(-1)}`;
}

/** A tool's name as a label shows it: `manage_alert` reads "manage alert". */
export function toolNameInWords(name: string): string {
  return name
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .trim()
    .toLowerCase();
}

function countText(found: readonly unknown[], forms: Forms | 'unreadable'): string | undefined {
  if (forms === 'unreadable') return undefined;
  const count = found.find(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
  if (count === undefined) return undefined;
  return `${NUMBER.format(count)} ${PLURAL.select(count) === 'one' ? forms.one : forms.other}`;
}

function fillText(
  template: string,
  values: { input: unknown; output?: unknown },
  sides: readonly Side[],
  labelName: LabelName | undefined,
): string | undefined {
  let missing = false;
  const filled = template.replace(PLACEHOLDER, (_, raw: string) => {
    const { path, fallback, forms } = parsePlaceholder(raw);
    const found = path
      ? routes(path, sides).map((route) => valueAt(values[route.side], route.keys))
      : [];
    const value = forms
      ? countText(found, forms)
      : found.map((each) => labelValue(each, labelName)).find(Boolean);
    if (value === undefined && fallback === undefined) missing = true;
    return value ?? fallback ?? '';
  });
  const text = filled.replace(/\s+/g, ' ').trim();
  return missing || !text ? undefined : text;
}

/**
 * Fills each `{path}`, `{path|fallback}` or `{count one|other}` from the call. Only text and numbers
 * fill, and a count fills only from a number; a line fits when every placeholder has a value or a
 * fallback and its `when` holds. A list shows its first
 * line that fits, and a run of `+` lines shows every member that fits, joined in words. When no
 * line fits the label is `undefined`, and the transcript names the tool. `labelName` gives the
 * host's name for each text value a placeholder shows; a `when` still reads the value as sent.
 */
export function fillActivityLabel(
  template: LabelTemplate | undefined,
  values: { input: unknown; output?: unknown },
  labelName?: LabelName,
): string | undefined {
  if (template === undefined) return undefined;
  const sides: Side[] = 'output' in values ? ['input', 'output'] : ['input'];
  for (const entry of entriesOf(template)) {
    const fitting = entry.lines.flatMap(({ line }) => {
      if (line.when === 'unreadable') return [];
      if (!line.when.every((check) => checkHolds(check, values.input))) return [];
      const text = fillText(line.text, values, sides, labelName);
      return text === undefined ? [] : [text];
    });
    if (fitting.length) return joinedInWords(fitting);
  }
  return undefined;
}

type Holds = { holds: 'value' | 'group' | 'flag' | 'missing'; instead?: string[] };

const HOLDS_RANK = ['value', 'group', 'flag', 'missing'] as const;

function schemaTypes(node: Record<string, unknown>): string[] {
  const types = Array.isArray(node.type) ? node.type : [node.type];
  return types.filter((type): type is string => typeof type === 'string' && type !== 'null');
}

function schemaBranches(node: Record<string, unknown>): Record<string, unknown>[] {
  return [node.anyOf, node.oneOf, node.allOf].flatMap((list) =>
    Array.isArray(list) ? list.filter(isRecord) : [],
  );
}

function mergeHolds(found: readonly Holds[]): Holds {
  const holds = HOLDS_RANK.find((rank) => found.some((entry) => entry.holds === rank)) ?? 'missing';
  const same = found.filter((entry) => entry.holds === holds);
  return { holds, instead: same.flatMap((entry) => entry.instead ?? []) };
}

/** The paths under `node` a label can show, for suggestions. */
function placeholdersAt(node: unknown, prefix: string): string[] {
  const at = (key: string) => (prefix ? `${prefix}.${key}` : key);
  if (!isRecord(node)) return [];
  const branches = schemaBranches(node);
  if (branches.length) return branches.flatMap((branch) => placeholdersAt(branch, prefix));
  // why: A list's length is a number a label can show, after its first item's fields.
  if (schemaTypes(node).includes('array')) return [...leavesAt(node.items, at('0')), at('length')];
  if (!isRecord(node.properties)) return [];
  return Object.entries(node.properties).flatMap(([key, child]) => leavesAt(child, at(key)));
}

function leavesAt(node: unknown, path: string): string[] {
  if (!isRecord(node) || '$ref' in node) return [path];
  const types = schemaTypes(node);
  if (types.length && types.every((type) => type === 'boolean')) return [];
  const branches = schemaBranches(node);
  // why: A branch of text or null (a nullable field) is still one value a label can show.
  const nested = branches.some((branch) =>
    schemaTypes(branch).some((type) => type === 'array' || type === 'object'),
  );
  const group = types.includes('array') || types.includes('object') || nested;
  if (!group && branches.length) {
    return branches.every((branch) => schemaTypes(branch).every((type) => type === 'boolean'))
      ? []
      : [path];
  }
  return group ? placeholdersAt(node, path) : [path];
}

// why: A schema that doesn't say what's there ($ref, no properties, no items) is taken on trust.
function schemaPathHolds(node: unknown, keys: readonly string[], walked: string): Holds {
  if (!isRecord(node) || '$ref' in node) return { holds: 'value' };
  const branches = schemaBranches(node);
  if (branches.length) {
    return mergeHolds(branches.map((branch) => schemaPathHolds(branch, keys, walked)));
  }
  const types = schemaTypes(node);
  const [key, ...rest] = keys;
  if (key === undefined) {
    if (types.length && types.every((type) => type === 'boolean')) return { holds: 'flag' };
    if (types.includes('array') || types.includes('object')) {
      return { holds: 'group', instead: placeholdersAt(node, walked) };
    }
    return { holds: 'value' };
  }
  const next = walked ? `${walked}.${key}` : key;
  const missing: Holds = { holds: 'missing', instead: placeholdersAt(node, walked) };
  if (types.includes('array')) {
    if (key === 'length') return rest.length ? missing : { holds: 'value' };
    if (INDEX.test(key)) {
      return isRecord(node.items) ? schemaPathHolds(node.items, rest, next) : { holds: 'value' };
    }
  }
  if (isRecord(node.properties)) {
    return Object.hasOwn(node.properties, key)
      ? schemaPathHolds(node.properties[key], rest, next)
      : missing;
  }
  return types.length === 0 || types.includes('object') ? { holds: 'value' } : missing;
}

function tryInstead(paths: readonly string[]): string {
  const shown = [...new Set(paths)].slice(0, 4).map((path) => `{${path}}`);
  if (shown.length === 0) return '';
  const list =
    shown.length === 1
      ? shown[0]
      : `${shown.slice(0, -1).join(', ')}${shown.length > 2 ? ',' : ''} or ${shown.at(-1)}`;
  return ` Try ${list}.`;
}

function placeholderProblem(
  template: string,
  schemas: { input: unknown; output?: unknown },
  sides: readonly Side[],
): string | undefined {
  for (const match of template.matchAll(PLACEHOLDER)) {
    const { path, forms } = parsePlaceholder(match[1] ?? '');
    if (!path) {
      const example = placeholdersAt(schemas.input, '')[0] ?? 'name';
      return `Put a field name between the braces, like {${example}}.`; // labels-exempt: builder diagnostic
    }
    if (forms === 'unreadable') {
      return `{${match[1]?.trim()}} needs a word for one and a word for any other number, like {${path} item|items}.`; // labels-exempt: builder diagnostic
    }
    const paths = routes(path, sides);
    const [route] = paths;
    if (!route) continue;
    if (route.prefixed && !sides.includes(route.side)) {
      return `{${path}} is only there once the call is done; use it in the Done label.`; // labels-exempt: builder diagnostic
    }
    const found = mergeHolds(
      paths.map(({ side, keys, prefixed }) =>
        schemaPathHolds(schemas[side], keys, prefixed ? side : ''),
      ),
    );
    if (found.holds === 'value') {
      const counts = paths.some(({ side, keys }) =>
        schemaLeavesAt(schemas[side], keys).some((leaf) => leaf.number),
      );
      if (forms && !counts) {
        return `{${path}} is not a number, so it has no plural. Count a list with {${path}.length ${forms.one}|${forms.other}}.`; // labels-exempt: builder diagnostic
      }
      continue;
    }
    const all = found.instead ?? [];
    const depth = route.prefixed ? 1 : 0;
    const near = all.filter((candidate) => candidate.split('.')[depth] === route.keys[0]);
    const from = route.prefixed ? route.side : sides.join(' or ');
    const reason = {
      missing: `is not a field of this tool's ${from}.`, // labels-exempt: builder diagnostic
      group: 'is a list or group; a label shows text or a number.', // labels-exempt: builder diagnostic
      flag: 'is true or false; a label shows text or a number.', // labels-exempt: builder diagnostic
    }[found.holds];
    // why: What the builder ended the path with (a length, a name) says which of the fields they meant.
    const last = route.keys.at(-1);
    const tail = (candidate: string) => (candidate.split('.').at(-1) === last ? 0 : 1);
    const ranked = (near.length ? near : all).toSorted((a, b) => tail(a) - tail(b));
    return `{${path}} ${reason}${tryInstead(ranked)}`;
  }
  return undefined;
}

type Leaf = { texts: string[] | 'any'; nullable: boolean; number: boolean };

const OPEN_LEAF: Leaf = { texts: 'any', nullable: true, number: true };

function rawTypes(node: Record<string, unknown>): string[] {
  const types = Array.isArray(node.type) ? node.type : [node.type];
  return types.filter((type): type is string => typeof type === 'string');
}

function leafOf(node: Record<string, unknown>): Leaf {
  const listed = Array.isArray(node.enum) ? node.enum : 'const' in node ? [node.const] : undefined;
  if (listed) {
    return {
      texts: listed.filter((value) => value !== null).map((value) => `${value}`),
      nullable: listed.includes(null),
      number: listed.some((value) => typeof value === 'number'),
    };
  }
  const types = rawTypes(node);
  if (types.length === 0) return OPEN_LEAF;
  const shown = types.filter((type) => type !== 'null');
  const flag = shown.every((type) => type === 'boolean');
  return {
    texts: flag ? (shown.length ? ['true', 'false'] : []) : 'any',
    nullable: types.includes('null'),
    number: shown.some((type) => type === 'number' || type === 'integer'),
  };
}

// why: A schema that doesn't say what's there ($ref, no properties, no items) is taken on trust.
function schemaLeavesAt(node: unknown, keys: readonly string[]): Leaf[] {
  if (!isRecord(node) || '$ref' in node) return [OPEN_LEAF];
  const branches = schemaBranches(node);
  if (branches.length) return branches.flatMap((branch) => schemaLeavesAt(branch, keys));
  const [key, ...rest] = keys;
  if (key === undefined) return [leafOf(node)];
  const types = schemaTypes(node);
  if (types.includes('array')) {
    if (key === 'length') {
      return rest.length ? [] : [{ texts: 'any', nullable: false, number: true }];
    }
    if (INDEX.test(key)) return schemaLeavesAt(node.items, rest);
  }
  if (isRecord(node.properties)) {
    return Object.hasOwn(node.properties, key) ? schemaLeavesAt(node.properties[key], rest) : [];
  }
  return types.length === 0 && rawTypes(node).length === 0 ? [OPEN_LEAF] : [];
}

/** The field names a group at `keys` can hold, or `'any'` when the schema doesn't say. */
function schemaFieldsAt(node: unknown, keys: readonly string[]): string[] | 'any' {
  if (!isRecord(node) || '$ref' in node) return 'any';
  const branches = schemaBranches(node);
  if (branches.length) {
    const found = branches.map((branch) => schemaFieldsAt(branch, keys));
    return found.includes('any')
      ? 'any'
      : found.flatMap((fields) => (fields === 'any' ? [] : fields));
  }
  const [key, ...rest] = keys;
  if (key === undefined) {
    if (isRecord(node.properties)) return Object.keys(node.properties);
    return schemaTypes(node).length === 0 ? 'any' : [];
  }
  if (schemaTypes(node).includes('array') && INDEX.test(key)) {
    return schemaFieldsAt(node.items, rest);
  }
  if (isRecord(node.properties)) {
    return Object.hasOwn(node.properties, key) ? schemaFieldsAt(node.properties[key], rest) : [];
  }
  return schemaTypes(node).length === 0 ? 'any' : [];
}

function hasProblem(path: string, has: string, holds: Holds['holds'], fields: string[] | 'any') {
  if (holds !== 'group') {
    return `"${path}" in the "when" is not a group, so it has no "${has}". "has" asks which field a group holds.`; // labels-exempt: builder diagnostic
  }
  if (fields === 'any' || fields.includes(has)) return undefined;
  const itHas = fields.length ? ` It has ${oneOf(fields)}.` : ''; // labels-exempt: builder diagnostic
  return `"${path}" never has "${has}".${itHas}`; // labels-exempt: builder diagnostic
}

/** The input's own field names, flags included: what a `when` can compare. */
function inputFields(node: unknown): string[] {
  if (!isRecord(node)) return [];
  const branches = schemaBranches(node).flatMap(inputFields);
  const own = isRecord(node.properties) ? Object.keys(node.properties) : [];
  return [...new Set([...own, ...branches])];
}

function oneOf(values: readonly string[]): string {
  const shown = [...new Set(values)].map((value) => `"${value}"`);
  return shown.length <= 1
    ? (shown[0] ?? '')
    : `${shown.slice(0, -1).join(', ')}${shown.length > 2 ? ',' : ''} or ${shown.at(-1)}`;
}

export function checkProblem(
  check: Check,
  input: unknown,
  reads = "this tool's input", // labels-exempt: builder diagnostic
): string | undefined {
  const keys = checkKeys(check);
  if (!keys) {
    return `A "when" reads what the model sent; "${check.path}" is only there once the call is done.`; // labels-exempt: builder diagnostic
  }
  const found = schemaPathHolds(input, keys, '');
  if (found.holds === 'missing') {
    const fields = inputFields(input).slice(0, 4);
    const tryThese = fields.length ? ` Try ${oneOf(fields)}.` : ''; // labels-exempt: builder diagnostic
    return `"${check.path}" in the "when" is not a field of ${reads}.${tryThese}`; // labels-exempt: builder diagnostic
  }
  if ('has' in check) {
    return hasProblem(check.path, check.has, found.holds, schemaFieldsAt(input, keys));
  }
  if (found.holds === 'group') {
    return `"${check.path}" in the "when" is a list or group; a "when" compares text, a number, or true or false, or says which field a group has, like "when ${check.path} has <field>".`; // labels-exempt: builder diagnostic
  }
  const leaves = schemaLeavesAt(input, keys);
  if (check.expected === null) {
    return leaves.some((leaf) => leaf.nullable) ? undefined : `"${check.path}" is never null.`; // labels-exempt: builder diagnostic
  }
  const texts: string[] = [];
  for (const leaf of leaves) {
    if (leaf.texts === 'any') return undefined;
    texts.push(...leaf.texts);
  }
  if (texts.includes(check.expected)) return undefined;
  const itIs = texts.length ? ` It is ${oneOf(texts)}.` : ''; // labels-exempt: builder diagnostic
  return `"${check.path}" is never "${check.expected}".${itIs}`; // labels-exempt: builder diagnostic
}

function lineProblem(
  line: Line,
  schemas: { input: unknown; output?: unknown },
  sides: readonly Side[],
  mustShow: boolean,
): string | undefined {
  if (line.when === 'unreadable') {
    return 'A line that opens with "when" needs a condition and a colon, like "when status is archived: archiving {name}". A condition uses "is", "is not", "is null", "has", and "and".'; // labels-exempt: builder diagnostic
  }
  for (const check of line.when) {
    const problem = checkProblem(check, schemas.input);
    if (problem) return problem;
  }
  if (!line.text && (mustShow || line.when.length)) {
    return 'It has no wording to show.'; // labels-exempt: builder diagnostic
  }
  return placeholderProblem(line.text, schemas, sides);
}

/** Whether a line shows for every call: no `when`, and a fallback on every placeholder. */
function alwaysFits(line: Line): boolean {
  if (line.when === 'unreadable' || line.when.length) return false;
  let open = false;
  const settled = line.text.replace(PLACEHOLDER, (_, raw: string) => {
    const { fallback } = parsePlaceholder(raw);
    if (fallback === undefined) open = true;
    return fallback ?? '';
  });
  return !open && settled.trim().length > 0;
}

function listProblem(entries: readonly Entry[]): string | undefined {
  const fits = entries.map((entry) => entry.lines.some(({ line }) => alwaysFits(line)));
  const early = fits.slice(0, -1).indexOf(true);
  if (early >= 0) {
    const number = entries[early]?.lines.find(({ line }) => alwaysFits(line))?.number;
    return `Line ${number} always fits, so the lines below it are never read. Move it to the end.`; // labels-exempt: builder diagnostic
  }
  if (fits.at(-1)) return undefined;
  return 'The last line must always fit, so every call gets a label: no "when", and a fallback on every {value}, like "saving the item".'; // labels-exempt: builder diagnostic
}

/**
 * Why a label can't be used with these JSON schemas, as a sentence for its author, or `undefined`
 * when it can. Pass `output` for a Done label. A list must end on a line that always fits.
 */
/** The schemas' outputs, when a check names none. */
const NO_OUTPUT = {};
/** Answers by input schema, then output schema, then template: a schema object is read, never changed. */
const answered = new WeakMap<object, WeakMap<object, Map<string, string | undefined>>>();

/** The answers already given for these schemas, when both are objects that can key them. */
function answersFor(schemas: {
  input: unknown;
  output?: unknown;
}): Map<string, string | undefined> | undefined {
  const { input } = schemas;
  const output = 'output' in schemas ? schemas.output : NO_OUTPUT;
  if (typeof input !== 'object' || input === null) return undefined;
  if (typeof output !== 'object' || output === null) return undefined;
  let byOutput = answered.get(input);
  if (!byOutput) {
    byOutput = new WeakMap();
    answered.set(input, byOutput);
  }
  let byTemplate = byOutput.get(output);
  if (!byTemplate) {
    byTemplate = new Map();
    byOutput.set(output, byTemplate);
  }
  return byTemplate;
}

// why: A studio compile checks every tool's labels for every agent that uses the tool, again on each edit that settles.
export function activityLabelProblem(
  template: LabelTemplate,
  schemas: { input: unknown; output?: unknown },
): string | undefined {
  const answers = answersFor(schemas);
  const key = JSON.stringify(template);
  if (answers?.has(key)) return answers.get(key);
  const problem = templateProblem(template, schemas);
  answers?.set(key, problem);
  return problem;
}

function templateProblem(
  template: LabelTemplate,
  schemas: { input: unknown; output?: unknown },
): string | undefined {
  const sides: Side[] = 'output' in schemas ? ['input', 'output'] : ['input'];
  const listed = typeof template !== 'string';
  const entries = entriesOf(template);
  for (const { line, number } of entries.flatMap((entry) => entry.lines)) {
    const problem = lineProblem(line, schemas, sides, listed);
    if (problem) return listed ? `Line ${number}: ${problem}` : problem; // labels-exempt: builder diagnostic
  }
  return listed ? listProblem(entries) : undefined;
}
