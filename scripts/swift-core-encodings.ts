/**
 * Writes `swift/core/built/encoding-tables.ts`: every encoding a `TextDecoder` reads. JavaScriptCore
 * has no `TextDecoder`, so the names come from the Encoding standard's own list and the characters
 * from Deno's `TextDecoder`, asked for each place of each table.
 *
 *   deno run --allow-net=encoding.spec.whatwg.org --allow-write scripts/swift-core-encodings.ts
 *
 * @module
 */

import { z } from 'zod';
import { DIGITS } from '../swift/core/packed.ts';

const OUT = new URL('../swift/core/built/encoding-tables.ts', import.meta.url);
const LIST = 'https://encoding.spec.whatwg.org/encodings.json';
const encoding = z.object({ name: z.string(), labels: z.array(z.string()) });
const groups = z.array(z.object({ heading: z.string(), encodings: z.array(encoding) }));

/** Writes points as `unpack` reads them. */
function pack(points: readonly number[]): string {
  let text = '';
  let last = 0;
  for (const point of points) {
    let left = 0;
    if (point > 0) {
      const step = point - last;
      left = (step < 0 ? -step * 2 - 1 : step * 2) + 1;
      last = point;
    }
    for (; left > 31; left >>= 5) text += DIGITS[32 | (left & 31)];
    text += DIGITS[left];
  }
  return text;
}

/** The code point some bytes stand for; 0 when they stand for none, or for more than one. */
function pointOf(decoder: TextDecoder, bytes: number[]): number {
  const [char, ...more] = decoder.decode(Uint8Array.from(bytes));
  const point = char?.codePointAt(0) ?? 0;
  return more.length > 0 || point === 0xfffd ? 0 : point;
}

function table(label: string, size: number, bytesAt: (place: number) => number[]): number[] {
  const decoder = new TextDecoder(label);
  return Array.from({ length: size }, (_, place) => pointOf(decoder, bytesAt(place)));
}

/** The second byte of a pair, which steps over 0x7F and what follows it. */
const trail = (at: number, second: number) => at + (at < 0x3f ? 0x40 : second);

/** Where GB18030's four-byte characters stop following each other: each place, and its code point. */
function ranges(): [number[], number[]] {
  const points = table('gb18030', 39_420, (at) => [
    0x81 + Math.floor(at / 12_600),
    0x30 + (Math.floor(at / 1260) % 10),
    0x81 + (Math.floor(at / 10) % 126),
    0x30 + (at % 10),
  ]);
  const starts = points.flatMap((point, at) => (at > 0 && point === points[at - 1] + 1 ? [] : at));
  return [starts, starts.map((at) => points[at])];
}

const labels: Record<string, string> = {};
const singles: Record<string, string> = {};
for (const { heading, encodings } of groups.parse(await (await fetch(LIST)).json())) {
  for (const one of encodings) {
    // why: The standard gives a `TextDecoder` no `replacement` encoding.
    if (one.name === 'replacement') continue;
    const name = one.name.toLowerCase();
    labels[name] = one.labels.join(' ');
    if (heading.includes('single-byte')) {
      singles[name] = pack(table(name, 128, (at) => [0x80 + at]));
    }
  }
}

const [starts, points] = ranges();
const pairs = {
  big5: table('big5', 126 * 157, (at) => [0x81 + Math.floor(at / 157), trail(at % 157, 0x62)]),
  euckr: table('euc-kr', 126 * 190, (at) => [0x81 + Math.floor(at / 190), 0x41 + (at % 190)]),
  gb18030: table('gb18030', 126 * 190, (at) => [
    0x81 + Math.floor(at / 190),
    trail(at % 190, 0x41),
  ]),
  jis0208: table('shift_jis', 60 * 188, (at) => {
    const lead = Math.floor(at / 188);
    return [lead + (lead < 0x1f ? 0x81 : 0xc1), trail(at % 188, 0x41)];
  }),
  jis0212: table('euc-jp', 94 * 94, (at) => [0x8f, 0xa1 + Math.floor(at / 94), 0xa1 + (at % 94)]),
  gb18030Starts: starts,
  gb18030Points: points,
};
const packed = Object.fromEntries(Object.entries(pairs).map(([name, list]) => [name, pack(list)]));

await Deno.writeTextFile(
  OUT,
  `/** @module Written by \`scripts/swift-core-encodings.ts\` from Deno ${Deno.version.deno}. Do not edit. */

/** What each encoding is called, by its name in lower case. */
export const LABELS: Record<string, string> = ${JSON.stringify(labels, null, 2)};

/** The characters of the bytes from 0x80 up, as \`packed.ts\` writes them. */
export const SINGLES: Record<string, string> = ${JSON.stringify(singles, null, 2)};

/** The characters of more than one byte, in the order of the standard's indexes. */
export const PAIRS = ${JSON.stringify(packed, null, 2)};
`,
);
