/**
 * How a tool result's time chart reads: where each reading stands in time, what the chart leads
 * with, and which times its axis names. The SwiftUI chart calls the same function.
 *
 * @module
 */

import { timeFormats, withUnit } from '@theoremjs/web/client';

/** One series of a time chart: its values in the order of the rows, null where a row has none. */
export type TimeSeriesValues = { unit?: string; values: (number | null)[] };

/** One row on the time axis: when it was, how that reads, and each series' value. */
export type TimePoint = { at: number; tick: string; when: string; values: (number | null)[] };

/** A time chart, the oldest reading first. */
export type TimeReading = {
  /** The first row's reading, with its unit: a list leads with what it is about. */
  value: string;
  /** From the least reading of every series to the greatest. */
  note: string;
  points: TimePoint[];
  /** The times the axis names. */
  ticks: number[];
};

/** Which of a time axis's `count` times it names, by place: at most four, evenly spread. */
export function axisPlaces(count: number): number[] {
  const step = Math.max(1, Math.floor((count + 1) / 3));
  return Array.from({ length: Math.ceil(count / step) }, (_, index) => index * step);
}

/** The times the axis names, none in the words of the one before. */
function axisTimes(points: readonly TimePoint[]): number[] {
  const shown = points.filter(
    (point, index) =>
      point.at !== points[index - 1]?.at && point.values.some((value) => value !== null),
  );
  const named = axisPlaces(shown.length).flatMap((place) => shown[place] ?? []);
  return named
    .filter((point, index) => point.tick !== named[index - 1]?.tick)
    .map((point) => point.at);
}

/**
 * Reads a time chart from each row's date and each series' values. A reading stands at its true
 * time, so uneven gaps look uneven and a list written newest first still reads left to right. A
 * row whose date does not read is left out. Undefined with no reading to lead with.
 */
export function timeReading(
  locale: string,
  dates: readonly string[],
  series: readonly TimeSeriesValues[],
): TimeReading | undefined {
  const [lead] = series;
  const first = lead?.values.find((value) => value !== null);
  if (!lead || first === undefined || first === null) return undefined;
  const all = series.flatMap(({ values }) => values).filter((value) => value !== null);
  const decimal = new Intl.NumberFormat(locale, { maximumFractionDigits: 2 });
  const rows = dates
    .map((text, row) => ({ at: Date.parse(text), text, row }))
    .filter(({ at }) => !Number.isNaN(at))
    .sort((a, b) => a.at - b.at);
  const options = timeFormats(rows.map(({ text }) => text));
  const tick = new Intl.DateTimeFormat(locale, options.tick);
  const when = new Intl.DateTimeFormat(locale, options.when);
  const points = rows.map(({ at, row }) => ({
    at,
    tick: tick.format(at),
    when: when.format(at),
    values: series.map(({ values }) => values[row] ?? null),
  }));
  const [low, high] = [Math.min(...all), Math.max(...all)];
  return {
    value: withUnit(decimal.format(first), lead.unit),
    note: `${decimal.format(low)}–${withUnit(decimal.format(high), lead.unit)}`,
    points,
    ticks: axisTimes(points),
  };
}
