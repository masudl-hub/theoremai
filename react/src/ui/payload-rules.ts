/**
 * What a payload shows, before anything is drawn: its shape, every word in it, how much of it is
 * shown, and which part starts open. The browser and an app draw the same answer.
 *
 * @module
 */

import type { InteractionPart } from '@theoremjs/agents';
import {
  fieldLabel,
  fieldReading,
  isPlain,
  isProse,
  isRow,
  json,
  type KeyNamer,
  type ListRow,
  layoutChars,
  MAX_ROWS,
  type PlainReading,
  plainReading,
  type Row,
  rowHeading,
  shapeOf,
  splitFields,
  unpacked,
  withUnit,
} from '@theoremjs/web/client';
import type { LabelText } from './labels.ts';

/** How a plain value reads: words, a link, prose (which is usually Markdown), or nothing at all. */
export type ShownReading = { kind: 'none' | 'text' | 'link' | 'prose'; text: string };

/** A field's label, and its value or the short list it holds. */
export type ShownField = { key: string; label: string; reading: ShownReading; tokens?: string[] };

/** A part of the data that opens. `value` and `units` are what `shownNode` takes for it. */
export type ShownFold = {
  key: string;
  title: string;
  tags: string[];
  value: unknown;
  units?: Row;
  startsOpen: boolean;
};

export type ShownListRow = {
  title: string;
  description: string;
  href?: string;
  tags: string[];
  extras: ShownField[];
};

/** A part of a returned list of parts. A picture or a video has a name, and shares the one viewer. */
export type ShownPart = { part: InteractionPart; name?: string };

/** One value as it is drawn. `more` says how many items are left to the JSON. */
export type ShownNode =
  | { kind: 'json'; text: string }
  | { kind: 'none'; text: string }
  | { kind: 'plain'; reading: ShownReading }
  | { kind: 'tokens'; tokens: string[]; more?: string }
  | { kind: 'list'; rows: ShownListRow[]; more?: string }
  | { kind: 'table'; headers: string[]; rows: ShownReading[][]; more?: string }
  | { kind: 'rows'; folds: ShownFold[]; more?: string }
  | { kind: 'fields'; fields: ShownField[]; folds: ShownFold[]; leadsWithFolds: boolean }
  | { kind: 'parts'; parts: ShownPart[]; more?: string };

/** A whole payload: its JSON, and how it is drawn when it can be. */
export type ShownPayload = {
  /** It has an inside, so it can switch to its JSON. */
  isStructured: boolean;
  json: string;
  /** Why only the start of its JSON shows. */
  largeNote?: string;
  /** The rules failed on it, so only its JSON shows. */
  isBroken?: boolean;
  /** Nothing when what leads the payload already shows all of it. */
  node?: ShownNode;
};

const NOTHING = '—';

/** JSON past this many characters is not laid out in full: the page stays quick however big the payload. */
const LARGE_JSON_CHARS = 200_000;

function cutJson(text: string): string {
  return text.length > LARGE_JSON_CHARS ? `${text.slice(0, LARGE_JSON_CHARS)}\n…` : text;
}

type Wording = { t: LabelText; nameOf: KeyNamer; locale: string };

function numberText(locale: string, value: number): string {
  // why: No grouping: ids and years read as written. Six significant digits: a timing reads 1.40369.
  return new Intl.NumberFormat(locale, {
    useGrouping: false,
    ...(Number.isInteger(value) ? {} : { maximumSignificantDigits: 6 }),
  }).format(value);
}

function dateText(locale: string, { kind, date }: { kind: 'date' | 'date-time'; date: Date }) {
  return new Intl.DateTimeFormat(
    locale,
    // why: A bare date is a calendar day, parsed at UTC midnight: read it in UTC, or it slips a day west of Greenwich.
    kind === 'date'
      ? { dateStyle: 'medium', timeZone: 'UTC' }
      : { dateStyle: 'medium', timeStyle: 'short' },
  ).format(date);
}

function readingOf({ t, locale }: Wording, reading: PlainReading): ShownReading {
  switch (reading.kind) {
    case 'none':
      return { kind: 'none', text: NOTHING };
    case 'boolean':
      return { kind: 'text', text: t(reading.value ? '@theorem.data.yes' : '@theorem.data.no') };
    case 'number':
      return { kind: 'text', text: withUnit(numberText(locale, reading.value), reading.unit) };
    case 'link':
      return { kind: 'link', text: reading.href };
    case 'date':
    case 'date-time':
      return { kind: 'text', text: dateText(locale, reading) };
    case 'text':
      return { kind: isProse(reading.text) ? 'prose' : 'text', text: reading.text };
  }
}

const tokenText = (item: unknown) => (item === null ? NOTHING : String(item));

function shownField(wording: Wording, [key, value]: [string, unknown], units?: Row): ShownField {
  const { label, unit } = fieldReading(key, value, units, wording.nameOf);
  const inner = unpacked(value);
  return {
    key,
    label,
    reading: readingOf(wording, plainReading(value, unit)),
    ...(Array.isArray(inner) ? { tokens: inner.map(tokenText) } : {}),
  };
}

function shownListRow(wording: Wording, { extras, href, ...row }: ListRow): ShownListRow {
  return {
    ...row,
    ...(href === undefined ? {} : { href }),
    extras: extras.map((entry) => shownField(wording, entry)),
  };
}

function rowFold({ t }: Wording, item: unknown, index: number): ShownFold {
  const { title, tags, rest } = rowHeading(item);
  return {
    key: String(index),
    title: title ?? t('@theorem.data.item', { index: String(index + 1) }),
    tags,
    value: rest,
    startsOpen: false,
  };
}

function shownFields(wording: Wording, row: Row, depth: number, units?: Row): ShownNode {
  const { plain, sections } = splitFields(row, wording.nameOf);
  return {
    kind: 'fields',
    fields: plain.map((entry) => shownField(wording, entry, units)),
    folds: sections.map(({ key, title, value, units: inner }, index) => ({
      key,
      title,
      tags: [],
      value,
      ...(inner ? { units: inner } : {}),
      // why: The top level's first section starts open: it's usually the payload. The rest wait to be asked for.
      startsOpen: depth === 0 && index === 0,
    })),
    // why: Beside a top-level section, plain fields are usually request echo (coordinates, timings): the section leads.
    leadsWithFolds: depth === 0,
  };
}

function shownParts(t: LabelText, parts: readonly InteractionPart[]): ShownPart[] {
  let seen = 0;
  return parts.map((part) => {
    if (part.type !== 'image' && part.type !== 'video') return { part };
    seen += 1;
    const key = part.type === 'image' ? '@theorem.data.image' : '@theorem.data.video';
    return { part, name: t(key, { index: String(seen) }) };
  });
}

/** One value of a payload as it is drawn. `depth` is how many values it is inside of. */
export function shownNode(
  t: LabelText,
  nameOf: KeyNamer,
  locale: string,
  raw: unknown,
  depth: number,
  units?: Row,
): ShownNode {
  const wording = { t, nameOf, locale };
  const value = unpacked(raw);
  const shape = shapeOf(value, depth);
  const more = (total: number) =>
    total > MAX_ROWS ? { more: t('@theorem.data.more', { count: String(total - MAX_ROWS) }) } : {};
  switch (shape.kind) {
    case 'json':
      return { kind: 'json', text: cutJson(json(value)) };
    case 'none':
      return { kind: 'none', text: t('@theorem.data.none') };
    case 'plain':
      return { kind: 'plain', reading: readingOf(wording, plainReading(value)) };
    case 'tokens': {
      const { items } = shape;
      return {
        kind: 'tokens',
        tokens: items.slice(0, MAX_ROWS).map(tokenText),
        ...more(items.length),
      };
    }
    case 'list': {
      const rows = shape.rows.slice(0, MAX_ROWS).map((row) => shownListRow(wording, row));
      return { kind: 'list', rows, ...more(shape.rows.length) };
    }
    case 'table': {
      const headers = shape.columns.map((key) => {
        const { label, unit } = fieldLabel(key, units, nameOf);
        return unit ? `${label} (${unit})` : label;
      });
      const rows = shape.rows
        .slice(0, MAX_ROWS)
        .map((row) => shape.columns.map((key) => readingOf(wording, plainReading(row[key]))));
      return { kind: 'table', headers, rows, ...more(shape.rows.length) };
    }
    case 'rows': {
      const folds = shape.items.slice(0, MAX_ROWS).map((item, at) => rowFold(wording, item, at));
      return { kind: 'rows', folds, ...more(shape.items.length) };
    }
    case 'fields':
      return shownFields(wording, shape.row, depth, units);
    case 'parts':
      return {
        kind: 'parts',
        parts: shownParts(t, shape.parts.slice(0, MAX_ROWS)),
        ...more(shape.parts.length),
      };
  }
}

/** What is left of the value without the fields that its lead shows. */
function withoutLed(value: unknown, ledKeys: readonly string[]): unknown {
  if (!ledKeys.length || !isRow(value)) return value;
  const left = Object.entries(value).filter(([key]) => !ledKeys.includes(key));
  return left.length ? Object.fromEntries(left) : undefined;
}

/** A payload as it is drawn. `ledKeys` are the top fields that something above it already shows. */
export function shownPayload(
  t: LabelText,
  nameOf: KeyNamer,
  locale: string,
  raw: unknown,
  ledKeys: readonly string[] = [],
): ShownPayload {
  const value = unpacked(raw);
  const isStructured = !isPlain(value);
  const text = isStructured ? json(value) : '';
  // why: Base64 media draws as a picture or a player, not as text, so only the rest counts toward the limit.
  if (text.length > LARGE_JSON_CHARS && layoutChars(value) > LARGE_JSON_CHARS) {
    const size = new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'kilobyte',
      maximumFractionDigits: 0,
    }).format(LARGE_JSON_CHARS / 1000);
    return { isStructured, json: cutJson(text), largeNote: t('@theorem.data.large', { size }) };
  }
  try {
    const rest = withoutLed(value, ledKeys);
    const isAllLed = rest === undefined && value !== undefined;
    return {
      isStructured,
      json: cutJson(text),
      ...(isAllLed ? {} : { node: shownNode(t, nameOf, locale, rest, 0) }),
    };
  } catch {
    return { isStructured, json: cutJson(isStructured ? text : json(value)), isBroken: true };
  }
}
