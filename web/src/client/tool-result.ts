/**
 * What a tool's result leads with, above its data: the figures that answer it,
 * the series worth a chart, and the images it links. Plain decisions over the
 * value alone, so any tool's output gets them without a schema saying so; the
 * data itself still reads in full below, drawn by `ShapedData`.
 *
 * @module
 */

import {
  MEDIA_INPUT_KIND_VALUES,
  type MediaInputKind,
  type ToolOutputRefPart,
} from '@theoremjs/agents';
import {
  columnStore,
  fieldLabel,
  humanize,
  ISO_DATE,
  isPlain,
  isRow,
  type KeyNamer,
  printableUnit,
  type Row,
  shownEntries,
  storeRows,
  titleKey,
  unitsOf,
  unpacked,
} from './shaped-data.ts';

/** One number that answers the call, as a stat card shows it. */
export type ResultFigure = { key: string; label: string; value: number; unit?: string };

/** One numeric field drawn across a chart's rows. */
export type ResultSeries = { key: string; label: string; unit?: string };

/** A time chart draws its series over dates; a category chart ranks rows by one series. */
export type ResultChart =
  | { kind: 'time'; key: string; title: string; x: string; series: ResultSeries[]; rows: Row[] }
  | {
      kind: 'category';
      key: string;
      title: string;
      series: ResultSeries;
      rows: { label: string; value: number }[];
    };

export type ResultImage = { src: string; alt: string };

export type ResultLayout = {
  figures: ResultFigure[];
  charts: ResultChart[];
};

/** Media a tool returned beside its value, as the complete event carries it: bytes, or a reference (`uri`). */
export type ResultMedia = {
  type: string;
  mimeType?: string;
  data?: string;
  uri?: string;
  description?: string;
  metadata?: Record<string, unknown>;
};

/** What a call returned to see or hear: its image parts and its audio parts. */
export type ReturnedMedia = { images: ResultImage[]; audio: { src: string; mimeType?: string }[] };

const MAX_FIGURES = 4;
const MAX_CHARTS = 3;
/** Series one time chart overlays, when they share a unit. */
const MAX_SERIES = 3;
/** Bars a category chart ranks. */
const MAX_BARS = 8;
/** Rows a list needs before it reads as a chart. */
const MIN_POINTS = 3;
/** Levels searched for charts. */
const MAX_SEARCH_DEPTH = 3;

/** Numbers that locate or name a thing rather than measure it. */
const NOT_A_MEASURE =
  /(^|_)(id|ids|lat|lon|lng|latitude|longitude|offset|interval|index|rank|order)$|Id$|^(generationtime_ms|utc_offset_seconds)$/i;
function isMeasure(key: string): boolean {
  return !NOT_A_MEASURE.test(key);
}

/** A code-like key (`USD`, `EUR`) keeps its case; others read as words. */
const CODE_KEY = /^[A-Z][A-Z0-9]{1,5}$/;

function keyLabel(key: string, nameOf: KeyNamer): string {
  return nameOf(key, CODE_KEY.test(key) ? key : humanize(key));
}

/** A field's reading, unless its units say it's a code (`wmo code`, `iso8601`, a flag with no unit). */
function measured(
  key: string,
  units: Row | undefined,
  nameOf: KeyNamer,
): { label: string; unit?: string } | undefined {
  if (!isMeasure(key)) return undefined;
  if (units && key in units && printableUnit(units[key]) === undefined) return undefined;
  const { label, unit } = fieldLabel(key, units, nameOf);
  return { label: CODE_KEY.test(key) ? keyLabel(key, nameOf) : label, unit };
}

function figuresOf(row: Row, units: Row | undefined, nameOf: KeyNamer): ResultFigure[] {
  const figures: ResultFigure[] = [];
  for (const [key, value] of shownEntries(row)) {
    if (typeof value !== 'number' || !Number.isFinite(value)) continue;
    const reading = measured(key, units, nameOf);
    if (reading) figures.push({ key, value, ...reading });
  }
  // why: Numbers with a unit say more at a glance: they lead.
  return figures
    .sort((a, b) => Number(b.unit !== undefined) - Number(a.unit !== undefined))
    .slice(0, MAX_FIGURES);
}

/**
 * The figures: the numbers of the first nested object of plain fields (the
 * `current` reading beside a forecast, a conversion's `rates`), else the
 * value's own top-level numbers. Beside a nested reading, top-level numbers
 * are usually the request echoed back.
 */
function leadFigures(value: unknown, nameOf: KeyNamer): ResultFigure[] {
  if (!isRow(value)) return [];
  for (const [key, entry] of shownEntries(value)) {
    const inner = unpacked(entry);
    if (!isRow(inner) || columnStore(inner)) continue;
    const plain = Object.values(inner);
    if (plain.length === 0 || !plain.every(isPlain)) continue;
    const figures = figuresOf(inner, unitsOf(value, key), nameOf);
    if (figures.length > 0) return figures;
  }
  return figuresOf(value, undefined, nameOf);
}

function distinct(rows: readonly Row[], key: string): number {
  return new Set(rows.map((row) => row[key])).size;
}

/** Fields every row holds as a number, that measure something and vary. */
function numericSeries(
  rows: readonly Row[],
  skip: string,
  units: Row | undefined,
  nameOf: KeyNamer,
): ResultSeries[] {
  const keys = [...new Set(rows.flatMap((row) => Object.keys(row)))].filter(
    (key) =>
      key !== skip &&
      rows.every((row) => typeof row[key] === 'number' || row[key] === null) &&
      distinct(rows, key) > 1,
  );
  return keys.flatMap((key) => {
    const reading = measured(key, units, nameOf);
    return reading ? [{ key, ...reading }] : [];
  });
}

/** The field every row holds as an ISO date, if one does. */
function dateKey(rows: readonly Row[]): string | undefined {
  const [first] = rows;
  if (!first) return undefined;
  return Object.keys(first).find((key) =>
    rows.every((row) => typeof row[key] === 'string' && ISO_DATE.test(row[key] as string)),
  );
}

/** Series that share leading words ("Temperature 2m max", "… min") are titled by them, and each keeps the rest. */
function sharedWords(
  series: readonly ResultSeries[],
): { title: string; series: ResultSeries[] } | undefined {
  const words = series.map((one) => one.label.split(' '));
  const [first = []] = words;
  let shared = 0;
  while (
    shared < first.length &&
    words.every((one) => one.length > shared + 1 && one[shared] === first[shared])
  )
    shared++;
  if (!shared) return undefined;
  return {
    title: first.slice(0, shared).join(' '),
    series: series.map((one, at) => {
      const rest = (words[at] ?? []).slice(shared).join(' ');
      return { ...one, label: rest.charAt(0).toUpperCase() + rest.slice(1) };
    }),
  };
}

/** Series over time, one chart per unit they share, each overlaying up to MAX_SERIES. */
function timeCharts(
  path: string,
  title: string,
  rows: Row[],
  x: string,
  units: Row | undefined,
  nameOf: KeyNamer,
): ResultChart[] {
  const byUnit = new Map<string, ResultSeries[]>();
  for (const series of numericSeries(rows, x, units, nameOf)) {
    const group = byUnit.get(series.unit ?? '') ?? [];
    group.push(series);
    byUnit.set(series.unit ?? '', group);
  }
  return [...byUnit.values()].map((group) => {
    const shown = group.slice(0, MAX_SERIES);
    const shared = shown.length > 1 ? sharedWords(shown) : undefined;
    return {
      kind: 'time',
      key: `${path}:${shown.map((series) => series.key).join('+')}`,
      title:
        shown.length === 1
          ? (shown[0]?.label ?? title)
          : (shared?.title ?? (title || shown.map((series) => series.label).join(' · '))),
      x,
      series: shared?.series ?? shown,
      rows,
    };
  });
}

/** The field that tells rows apart: their title field, or else the shortest text field that differs on every row ("Paris" ×4 → city, suburb, town). */
function labelKey(rows: readonly Row[]): string | undefined {
  const [first] = rows;
  const title = first ? titleKey(first) : undefined;
  if (
    !first ||
    !title ||
    !rows.every((row) => typeof row[title] === 'string' || typeof row[title] === 'number')
  )
    return undefined;
  if (distinct(rows, title) === rows.length) return title;
  const length = (key: string) => rows.reduce((sum, row) => sum + String(row[key]).length, 0);
  const [unique] = Object.keys(first)
    .filter(
      (key) =>
        rows.every((row) => typeof row[key] === 'string') && distinct(rows, key) === rows.length,
    )
    .sort((a, b) => length(a) - length(b));
  return unique ?? title;
}

/** Rows named by a title field, ranked by each series that varies, most varied first. */
function categoryCharts(
  path: string,
  title: string,
  rows: Row[],
  units: Row | undefined,
  nameOf: KeyNamer,
): ResultChart[] {
  const label = labelKey(rows);
  if (!label) return [];
  return numericSeries(rows, label, units, nameOf)
    .sort((a, b) => distinct(rows, b.key) - distinct(rows, a.key))
    .map((series) => ({
      kind: 'category',
      key: `${path}:${series.key}`,
      title: title ? `${title} · ${series.label}` : series.label,
      series,
      rows: rows
        .filter((row) => typeof row[series.key] === 'number')
        .map((row) => ({ label: String(row[label]), value: row[series.key] as number }))
        .sort((a, b) => b.value - a.value)
        .slice(0, MAX_BARS),
    }));
}

function rowsCharts(
  path: string,
  title: string,
  rows: Row[],
  units: Row | undefined,
  nameOf: KeyNamer,
): ResultChart[] {
  if (rows.length < MIN_POINTS) return [];
  const x = dateKey(rows);
  return x
    ? timeCharts(path, title, rows, x, units, nameOf)
    : categoryCharts(path, title, rows, units, nameOf);
}

/** Charts anywhere in the value, to MAX_SEARCH_DEPTH: lists of rows, column stores, and objects of numbers. */
function chartsIn(
  value: unknown,
  path: string,
  title: string,
  units: Row | undefined,
  depth: number,
  nameOf: KeyNamer,
): ResultChart[] {
  if (depth > MAX_SEARCH_DEPTH) return [];
  if (Array.isArray(value)) {
    const rows = value.map(unpacked);
    return rows.every(isRow) ? rowsCharts(path, title, rows, units, nameOf) : [];
  }
  if (!isRow(value)) return [];
  const store = columnStore(value);
  if (store) return rowsCharts(path, title, storeRows(value, store), units, nameOf);
  const entries = shownEntries(value);
  const numbers = entries.filter(([key, entry]) => typeof entry === 'number' && isMeasure(key));
  if (depth > 0 && numbers.length >= MIN_POINTS && numbers.length === entries.length) {
    const rows = numbers.map(([key, entry]) => ({
      label: keyLabel(key, nameOf),
      value: entry as number,
    }));
    return [
      {
        kind: 'category',
        key: path,
        title,
        series: { key: 'value', label: title },
        rows: rows.sort((a, b) => b.value - a.value).slice(0, MAX_BARS),
      },
    ];
  }
  return entries.flatMap(([key, entry]) =>
    chartsIn(
      unpacked(entry),
      path ? `${path}.${key}` : key,
      depth === 0 ? nameOf(key, humanize(key)) : `${title} › ${nameOf(key, humanize(key))}`,
      unitsOf(value, key),
      depth + 1,
      nameOf,
    ),
  );
}

/** What a tool's output leads with. Empty when nothing stands out: the data alone reads best. */
export function layoutResult(
  output: unknown,
  nameOf: KeyNamer = (_, words) => words,
): ResultLayout {
  const value = unpacked(output);
  return {
    figures: leadFigures(value, nameOf),
    charts: chartsIn(value, '', '', undefined, 0, nameOf).slice(0, MAX_CHARTS),
  };
}

function mediaSrc(part: ResultMedia): string | undefined {
  return part.mimeType && part.data ? `data:${part.mimeType};base64,${part.data}` : undefined;
}

/** The images and audio a call returned, each with its bytes; parts without them (references) are left out. */
export function returnedMedia(parts: readonly ResultMedia[], imageAlt: string): ReturnedMedia {
  const sourced = parts.flatMap((part) => {
    const src = mediaSrc(part);
    return src ? [{ type: part.type, src, mimeType: part.mimeType }] : [];
  });
  return {
    images: sourced
      .filter((part) => part.type === 'image')
      .map(({ src }) => ({ src, alt: imageAlt })),
    audio: sourced
      .filter((part) => part.type === 'audio')
      .map(({ src, mimeType }) => ({ src, ...(mimeType ? { mimeType } : {}) })),
  };
}

/** The references a call returned, which only the app's resolver turns into something to show. */
export function referencesIn(parts: readonly ResultMedia[]): ToolOutputRefPart[] {
  return parts.flatMap((part) =>
    part.uri !== undefined && part.mimeType !== undefined && isMediaKind(part.type)
      ? [
          {
            type: part.type,
            mimeType: part.mimeType,
            uri: part.uri,
            ...(part.description === undefined ? {} : { description: part.description }),
            ...(part.metadata ? { metadata: part.metadata } : {}),
          },
        ]
      : [],
  );
}

function isMediaKind(type: string): type is MediaInputKind {
  return (MEDIA_INPUT_KIND_VALUES as readonly string[]).includes(type);
}

/** Whether the result has anything to lead with above its data. */
export function hasLead(layout: ResultLayout, media: ReturnedMedia): boolean {
  return (
    layout.figures.length + layout.charts.length + media.images.length + media.audio.length > 0
  );
}

const DAY_MS = 86_400_000;
/** Days a time chart names by weekday; longer runs read as dates. */
const MAX_WEEKDAYS = 10;

/**
 * How a time chart's dates read, on its axis and in its tooltip: hours within
 * a day, else dates. A bare date is a calendar day, parsed at UTC midnight, so
 * it reads in UTC and doesn't slip a day.
 */
export function timeFormats(dates: readonly string[]): {
  tick: Intl.DateTimeFormatOptions;
  when: Intl.DateTimeFormatOptions;
} {
  if (dates.some((date) => date.includes('T'))) {
    const span = Math.abs(Date.parse(dates.at(-1) ?? '') - Date.parse(dates[0] ?? ''));
    return {
      tick: span <= DAY_MS ? { hour: 'numeric' } : { month: 'short', day: 'numeric' },
      when: { dateStyle: 'medium', timeStyle: 'short' },
    };
  }
  return {
    tick:
      dates.length <= MAX_WEEKDAYS
        ? { weekday: 'short', timeZone: 'UTC' }
        : { month: 'short', day: 'numeric', timeZone: 'UTC' },
    when: { dateStyle: 'medium', timeZone: 'UTC' },
  };
}
