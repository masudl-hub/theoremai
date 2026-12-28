/**
 * Every value that reaches the browser over a wire (NDJSON lines, live
 * envelopes) is checked against its schema here. A line or event of a kind the
 * client does not know is reported as `unsupported`, and one that fails its
 * check (not JSON, no kind, or a known kind that fails its schema) as
 * `malformed`; either way the reply goes on. A whole reply that fails its check
 * (the profile description) is `bad_response`.
 *
 * @module
 */

import { TheoremError, z } from '@theoremjs/agents';

/**
 * A line or envelope of a kind the client does not know. The server never
 * sends it; the client's parser makes it so the host sees what arrived. Theorem
 * shows nothing for it.
 */
export type UnsupportedEvent = { type: 'unsupported'; received: string; raw: unknown };

/**
 * A line or event that failed its wire check. The server never sends it; the
 * client's reader makes it, leaves the line out, and the reply goes on. `error`
 * is `bad_response`: its message names what broke, never the value, and the
 * user reads `session.part_skipped`.
 */
export type MalformedEvent = { type: 'malformed'; error: TheoremError };

/** Every kind a wire carries, and the schema a value of that kind must pass. */
export type WireLines<Line extends { type: string }> = {
  readonly [K in Line['type']]: z.ZodType<Extract<Line, { type: K }>>;
};

const wireKind = z.object({ type: z.string() });

function isKnown<Line extends { type: string }>(
  lines: WireLines<Line>,
  type: string,
): type is Line['type'] {
  return Object.hasOwn(lines, type);
}

type Issue = z.ZodError['issues'][number];

function issuesSummary(issues: readonly Issue[], at: readonly PropertyKey[]): string {
  return issues
    .map((issue) => {
      const path = [...at, ...issue.path];
      const head = `${path.map(String).join('.') || '(root)'} ${issue.code}`;
      if (issue.code !== 'invalid_union' || issue.errors.length === 0) return head;
      return `${head} [${issue.errors.map((branch) => issuesSummary(branch, path)).join(' | ')}]`;
    })
    .join('; ');
}

/**
 * Issue paths and codes only: a failure names what broke, never the value. A
 * union that matched no branch lists each branch's issues.
 */
export function issueSummary(error: z.ZodError): string {
  return issuesSummary(error.issues, []);
}

function badResponse(what: string, error: z.ZodError): TheoremError {
  // labels-exempt: internal diagnostic; the user reads error.bad_response
  return new TheoremError('bad_response', `${what} failed its wire check: ${issueSummary(error)}`);
}

type Path = readonly PropertyKey[];

/** Whether an issue is a word or a kind the schema does not list, and not a value of a wrong type. */
function isUnknownWord(issue: Issue, value: unknown): boolean {
  if (typeof value !== 'string') return false;
  return issue.code === 'invalid_value' || (issue.code === 'invalid_union' && !issue.errors.length);
}

function valueAt(raw: unknown, path: Path): unknown {
  let value = raw;
  for (const key of path) {
    if (typeof value !== 'object' || value === null) return undefined;
    value = Reflect.get(value, key);
  }
  return value;
}

/** Whether each branch of a union names its kind in one field, and none has the kind of `value`. */
function isUnknownKind(branches: readonly (readonly Issue[])[], value: unknown): boolean {
  if (branches.length === 0) return false;
  return ['type', 'kind'].some((key) =>
    branches.every((issues) =>
      issues.some(
        (issue) =>
          issue.path.length === 1 &&
          issue.path[0] === key &&
          isUnknownWord(issue, valueAt(value, issue.path)),
      ),
    ),
  );
}

/**
 * What to leave out of `raw` so that it reads: a field the schema does not know, and the value that
 * holds a word it does not know. None when anything else is wrong with it.
 */
function unknownParts(
  issues: readonly Issue[],
  raw: unknown,
  left: ReadonlySet<string>,
  at: Path = [],
): Path[] | undefined {
  const parts: Path[] = [];
  for (const issue of issues) {
    const path = [...at, ...issue.path];
    const value = valueAt(raw, path);
    if (issue.code === 'unrecognized_keys') parts.push(...issue.keys.map((key) => [...path, key]));
    else if (isUnknownWord(issue, value)) parts.push(path);
    // why: The field was left out for its word, and its holder needs it, so the holder goes too.
    else if (value === undefined && left.has(JSON.stringify(path))) parts.push(path.slice(0, -1));
    else if (issue.code === 'invalid_union' && isUnknownKind(issue.errors, value)) parts.push(path);
    else if (issue.code === 'invalid_union') {
      const branches = issue.errors.flatMap((branch) => {
        const found = unknownParts(branch, raw, left, path);
        return found ? [found] : [];
      });
      // why: The branch that leaves the smallest part out is the one the host wrote.
      const deepest = (found: Path[]) => Math.min(...found.map((part) => part.length));
      const best = branches.sort((a, b) => deepest(b) - deepest(a) || a.length - b.length)[0];
      if (!best) return undefined;
      parts.push(...best);
    } else return undefined;
  }
  return parts;
}

function without(value: unknown, path: Path): unknown {
  const [key, ...rest] = path;
  if (key === undefined || typeof value !== 'object' || value === null) return value;
  if (Array.isArray(value)) {
    if (rest.length === 0) return value.filter((_, index) => index !== key);
    return value.map((item, index) => (index === key ? without(item, rest) : item));
  }
  const entries = Object.entries(value);
  if (rest.length === 0) return Object.fromEntries(entries.filter(([name]) => name !== key));
  return Object.fromEntries(
    entries.map(([name, item]) => [name, name === key ? without(item, rest) : item]),
  );
}

/** How many times a value is read again: a word can sit this many required fields deep. */
const READS = 8;

/**
 * `raw` as `schema` reads it, past what a later host added: a new field, a new word, or a new kind
 * of block is left out, with the smallest value that needs it. The error is of the value as it came.
 */
function readPast<T>(schema: z.ZodType<T>, raw: unknown): z.ZodSafeParseResult<T> {
  const first = schema.safeParse(raw);
  let read = first;
  let value = raw;
  const left = new Set<string>();
  for (let reads = 0; !read.success && reads < READS; reads++) {
    const parts = unknownParts(read.error.issues, value, left);
    if (!parts?.length || parts.some((part) => part.length === 0)) return first;
    // why: The last item of a list goes first, so the places of the others still hold.
    const order = [...parts].sort((a, b) => Number(b.at(-1)) - Number(a.at(-1)));
    for (const part of order) {
      value = without(value, part);
      left.add(JSON.stringify(part));
    }
    read = schema.safeParse(value);
  }
  return read.success ? read : first;
}

/** `raw` as `schema` reads it; one that fails is `bad_response`, naming `what`. */
export function checkWire<T>(schema: z.ZodType<T>, raw: unknown, what: string): T {
  const parsed = readPast(schema, raw);
  if (!parsed.success) throw badResponse(what, parsed.error);
  return parsed.data;
}

function malformed(message: string): MalformedEvent {
  return {
    type: 'malformed',
    error: new TheoremError('bad_response', message, { copy: { key: 'session.part_skipped' } }),
  };
}

/** One wire value: a known kind that passed its schema, `unsupported`, or `malformed`. */
export function readWireValue<Line extends { type: string }>(
  lines: WireLines<Line>,
  raw: unknown,
): Line | UnsupportedEvent | MalformedEvent {
  const kind = wireKind.safeParse(raw);
  // labels-exempt: internal diagnostic; the user reads session.part_skipped
  if (!kind.success)
    return malformed(`a line without a kind failed its wire check: ${issueSummary(kind.error)}`);
  const { type } = kind.data;
  if (!isKnown(lines, type)) return { type: 'unsupported', received: type, raw };
  const line = readPast(lines[type], raw);
  if (line.success) return line.data;
  // labels-exempt: internal diagnostic; the user reads session.part_skipped
  return malformed(`a '${type}' line failed its wire check: ${issueSummary(line.error)}`);
}

/** Text that may hold a number past a double: an exponent of three digits, or 309 digits in a row. */
const MAY_OVERFLOW = /\d[eE]\+?\d{3}|\d{309}/;

function finite(_key: string, value: unknown): unknown {
  // labels-exempt: caught below; a line with this number reads as one that is not JSON
  if (value === Number.POSITIVE_INFINITY || value === Number.NEGATIVE_INFINITY)
    throw new SyntaxError('a number is too large');
  return value;
}

/**
 * JSON text as a value, or undefined when it is not JSON or holds a number too large for a double,
 * which JSON could not write again. The parser's own error quotes the text, so it is not kept.
 */
function jsonValue(text: string): { value: unknown } | undefined {
  try {
    return { value: JSON.parse(text, MAY_OVERFLOW.test(text) ? finite : undefined) };
  } catch (err) {
    if (err instanceof SyntaxError) return undefined;
    throw err;
  }
}

/** One wire line's text: {@link readWireValue} of its JSON, or `malformed` when it is not JSON. */
export function readWireLine<Line extends { type: string }>(
  lines: WireLines<Line>,
  text: string,
): Line | UnsupportedEvent | MalformedEvent {
  const json = jsonValue(text);
  // labels-exempt: internal diagnostic; the user reads session.part_skipped
  return json ? readWireValue(lines, json.value) : malformed('a line is not JSON');
}

/** A whole reply's JSON text as a value; text that is not JSON is `bad_response`. */
export function parseWireJson(text: string): unknown {
  const json = jsonValue(text);
  // labels-exempt: internal diagnostic; the user reads error.bad_response
  if (!json) throw new TheoremError('bad_response', 'a line is not JSON');
  return json.value;
}
