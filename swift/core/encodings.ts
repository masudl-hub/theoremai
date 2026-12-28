/**
 * How each encoding of the Encoding standard reads its bytes: the decoders behind `TextDecoder`. The
 * client reads a tool's text file in the encoding that the file names, so it can be any of them.
 *
 * @module
 */

import { LABELS, PAIRS, SINGLES } from './built/encoding-tables.ts';
import { unpack } from './packed.ts';

/** Given in place of a byte when no more come. */
export const END = -1;
/**
 * What a decoder says when it needs another byte, or has said all it had.
 * invariant: It is `END` itself, so a decoder that holds nothing gives `END` back as it gives ASCII.
 */
export const MORE = END;
/** What a decoder says of bytes that stand for nothing. */
export const BAD = -2;

/**
 * Reads one byte: a code point, a few of them, `MORE` or `BAD`. It puts the bytes it has yet to read
 * for themselves on `back`, the next one last.
 */
export type Decode = (byte: number, back: number[]) => number | readonly number[];

const tables = new Map<string, readonly number[]>();

/** The code points of a packed table, unpacked once: a decoder is made for each text. */
function tableOf(packed: string): readonly number[] {
  const table = tables.get(packed) ?? unpack(packed);
  tables.set(packed, table);
  return table;
}

const isBetween = (byte: number, from: number, to: number) => byte >= from && byte <= to;
const isAscii = (byte: number) => isBetween(byte, 0, 0x7f);

function readUtf8(): Decode {
  let [point, needed, lower, upper] = [0, 0, 0x80, 0xbf];
  const expect = (count: number, start: number, from = 0x80, to = 0xbf) => {
    [needed, point, lower, upper] = [count, start, from, to];
    return MORE;
  };
  return (byte, back) => {
    if (needed > 0) {
      if (isBetween(byte, lower, upper)) {
        expect(needed - 1, (point << 6) | (byte & 0x3f));
        return needed === 0 ? point : MORE;
      }
      expect(0, 0);
      if (byte !== END) back.push(byte);
      return BAD;
    }
    if (byte < 0x80) return byte;
    if (isBetween(byte, 0xc2, 0xdf)) return expect(1, byte & 0x1f);
    // why: These bounds leave out a character written too long, and halves of a surrogate pair.
    if (isBetween(byte, 0xe0, 0xef)) {
      return expect(2, byte & 0xf, byte === 0xe0 ? 0xa0 : 0x80, byte === 0xed ? 0x9f : 0xbf);
    }
    if (isBetween(byte, 0xf0, 0xf4)) {
      return expect(3, byte & 7, byte === 0xf0 ? 0x90 : 0x80, byte === 0xf4 ? 0x8f : 0xbf);
    }
    return BAD;
  };
}

function readUtf16(bigEndian: boolean): Decode {
  let first = END;
  let high = 0;
  return (byte, back) => {
    if (byte === END) {
      const cut = first !== END || high > 0;
      first = END;
      high = 0;
      return cut ? BAD : MORE;
    }
    if (first === END) {
      first = byte;
      return MORE;
    }
    const pair = [first, byte];
    const unit = bigEndian ? (first << 8) | byte : (byte << 8) | first;
    first = END;
    if (high > 0) {
      const before = high;
      high = 0;
      if (isBetween(unit, 0xdc00, 0xdfff))
        return 0x10000 + ((before & 0x3ff) << 10) + (unit & 0x3ff);
      back.push(pair[1], pair[0]);
      return BAD;
    }
    if (isBetween(unit, 0xdc00, 0xdfff)) return BAD;
    if (!isBetween(unit, 0xd800, 0xdbff)) return unit;
    high = unit;
    return MORE;
  };
}

function readSingle(table: readonly number[]): Decode {
  return (byte) => (byte < 0x80 ? byte : table[byte - 0x80] || BAD);
}

const readUserDefined: Decode = (byte) => (byte < 0x80 ? byte : 0xf780 + byte - 0x80);

/** How an encoding whose characters have one byte or two reads each. */
interface Pairs {
  /** What a byte that starts no pair stands for; `MORE` when it starts one. */
  alone: (byte: number) => number;
  /** What a pair stands for; 0 or undefined when nothing. */
  pair: (lead: number, byte: number) => number | readonly number[] | undefined;
}

function readPairs({ alone, pair }: Pairs): Decode {
  let lead = 0;
  return (byte, back) => {
    if (lead === 0) {
      const said = byte === END ? MORE : alone(byte);
      if (said === MORE && byte !== END) lead = byte;
      return said;
    }
    const point = pair(lead, byte);
    lead = 0;
    if (point) return point;
    if (isAscii(byte)) back.push(byte);
    return BAD;
  };
}

/** What ASCII and the bytes that start a pair are in most encodings. */
function asciiOrLead(byte: number): number {
  if (byte < 0x80) return byte;
  return isBetween(byte, 0x81, 0xfe) ? MORE : BAD;
}

/** The place of a second byte that steps over 0x7F, and over what follows it up to `high`. */
function trailAt(byte: number, high: number, last: number): number {
  if (isBetween(byte, 0x40, 0x7e)) return byte - 0x40;
  return isBetween(byte, high, last) ? byte - high + 0x3f : Number.NaN;
}

/** The Big5 pairs that stand for a letter and a mark after it. */
const BIG5_MARKED = new Map([
  [1133, [0xca, 0x304]],
  [1135, [0xca, 0x30c]],
  [1164, [0xea, 0x304]],
  [1166, [0xea, 0x30c]],
]);

function readBig5(): Decode {
  const points = tableOf(PAIRS.big5);
  return readPairs({
    alone: asciiOrLead,
    pair: (lead, byte) => {
      const at = (lead - 0x81) * 157 + trailAt(byte, 0xa1, 0xfe);
      return BIG5_MARKED.get(at) ?? points[at];
    },
  });
}

function readEucKr(): Decode {
  const points = tableOf(PAIRS.euckr);
  return readPairs({
    alone: asciiOrLead,
    pair: (lead, byte) =>
      isBetween(byte, 0x41, 0xfe) ? points[(lead - 0x81) * 190 + byte - 0x41] : undefined,
  });
}

/** The place in JIS X 0208 where Shift_JIS has characters of the user's own, and where they end. */
const [OWN_FROM, OWN_TO] = [8836, 10_715];

function readShiftJis(): Decode {
  const points = tableOf(PAIRS.jis0208);
  return readPairs({
    alone: (byte) => {
      if (byte <= 0x80) return byte;
      if (isBetween(byte, 0xa1, 0xdf)) return 0xff61 - 0xa1 + byte;
      return isBetween(byte, 0x81, 0x9f) || isBetween(byte, 0xe0, 0xfc) ? MORE : BAD;
    },
    pair: (lead, byte) => {
      const at = (lead - (lead < 0xa0 ? 0x81 : 0xc1)) * 188 + trailAt(byte, 0x80, 0xfc);
      return isBetween(at, OWN_FROM, OWN_TO) ? 0xe000 - OWN_FROM + at : points[at];
    },
  });
}

function readEucJp(): Decode {
  const [common, rare] = [tableOf(PAIRS.jis0208), tableOf(PAIRS.jis0212)];
  let isRare = false;
  const kanji = readPairs({
    alone: (byte) => {
      if (byte < 0x80) return byte;
      return byte === 0x8e || byte === 0x8f || isBetween(byte, 0xa1, 0xfe) ? MORE : BAD;
    },
    pair: (lead, byte) => {
      if (lead === 0x8e) return isBetween(byte, 0xa1, 0xdf) ? 0xff61 - 0xa1 + byte : undefined;
      if (lead === 0x8f || !isBetween(byte, 0xa1, 0xfe)) return undefined;
      return (isRare ? rare : common)[(lead - 0xa1) * 94 + byte - 0xa1];
    },
  });
  let afterMark = false;
  return (byte, back) => {
    if (afterMark && isBetween(byte, 0xa1, 0xfe)) {
      // why: 0x8F says that the pair after it is of the rare table, so it is not itself the first of a pair.
      afterMark = false;
      isRare = true;
      kanji(END, back);
      return kanji(byte, back);
    }
    const said = kanji(byte, back);
    afterMark = said === MORE && byte === 0x8f && !afterMark;
    if (said !== MORE) isRare = false;
    return said;
  };
}

/** A GB18030 character of four bytes, by its place. */
function rangePoint(starts: readonly number[], points: readonly number[], at: number): number {
  if (isBetween(at, 189_000, 1_237_575)) return 0x10000 + at - 189_000;
  if (at > 39_419) return 0;
  const run = starts.findLastIndex((start) => start <= at);
  return points[run] + at - starts[run];
}

function readGb18030(): Decode {
  const points = tableOf(PAIRS.gb18030);
  const [starts, firsts] = [tableOf(PAIRS.gb18030Starts), tableOf(PAIRS.gb18030Points)];
  let held: number[] = [];
  return (byte, back) => {
    const [first, second, third] = held;
    if (byte === END) {
      const cut = held.length > 0;
      held = [];
      return cut ? BAD : MORE;
    }
    if (first === undefined) {
      if (byte === 0x80) return 0x20ac;
      const said = asciiOrLead(byte);
      if (said === MORE) held = [byte];
      return said;
    }
    const goesOn =
      second === undefined || third !== undefined
        ? isBetween(byte, 0x30, 0x39)
        : isBetween(byte, 0x81, 0xfe);
    if (goesOn && third === undefined) {
      held.push(byte);
      return MORE;
    }
    held = [];
    if (second === undefined) {
      const point = points[(first - 0x81) * 190 + trailAt(byte, 0x80, 0xfe)];
      if (point) return point;
      if (isAscii(byte)) back.push(byte);
      return BAD;
    }
    if (third === undefined) {
      back.push(byte, second);
      return BAD;
    }
    if (!goesOn) {
      back.push(byte, third, second);
      return BAD;
    }
    const at = ((first - 0x81) * 10 + second - 0x30) * 1260 + (third - 0x81) * 10 + byte - 0x30;
    return rangePoint(starts, firsts, at) || BAD;
  };
}

type JisSet = 'ascii' | 'roman' | 'katakana' | 'kanji';

/** The sets of ISO-2022-JP by the two bytes that follow an escape. */
const JIS_SETS: Record<string, JisSet> = {
  '40,66': 'ascii',
  '40,74': 'roman',
  '40,73': 'katakana',
  '36,64': 'kanji',
  '36,66': 'kanji',
};

function readIso2022Jp(): Decode {
  const points = tableOf(PAIRS.jis0208);
  let set: JisSet = 'ascii';
  /** The first byte of a pair, or of what follows an escape. */
  let lead = 0;
  let isEscape = false;
  /** Whether nothing was read since the last escape. */
  let isEmpty = false;

  const readEscape = (byte: number, back: number[]) => {
    if (lead === 0 && (byte === 0x24 || byte === 0x28)) {
      lead = byte;
      return MORE;
    }
    const next = JIS_SETS[`${lead},${byte}`];
    const first = lead;
    [isEscape, lead] = [false, 0];
    if (next) {
      const wasEmpty = isEmpty;
      [set, isEmpty] = [next, true];
      return wasEmpty ? BAD : MORE;
    }
    if (byte !== END) back.push(byte);
    if (first > 0) back.push(first);
    isEmpty = false;
    return BAD;
  };

  const single = (byte: number) => {
    if (set === 'katakana') return isBetween(byte, 0x21, 0x5f) ? 0xff61 - 0x21 + byte : BAD;
    if (!isAscii(byte) || byte === 0x0e || byte === 0x0f) return BAD;
    if (set === 'roman' && byte === 0x5c) return 0xa5;
    return set === 'roman' && byte === 0x7e ? 0x203e : byte;
  };

  return (byte, back) => {
    if (isEscape) return readEscape(byte, back);
    const first = lead;
    lead = 0;
    if (byte === 0x1b) {
      isEscape = true;
      return first > 0 ? BAD : MORE;
    }
    if (byte === END) return first > 0 ? BAD : MORE;
    isEmpty = false;
    if (set !== 'kanji') return single(byte);
    if (!isBetween(byte, 0x21, 0x7e)) return BAD;
    if (first > 0) return points[(first - 0x21) * 94 + byte - 0x21] || BAD;
    lead = byte;
    return MORE;
  };
}

const READERS: Record<string, () => Decode> = {
  'utf-8': readUtf8,
  'utf-16le': () => readUtf16(false),
  'utf-16be': () => readUtf16(true),
  'x-user-defined': () => readUserDefined,
  'iso-2022-jp': readIso2022Jp,
  'euc-jp': readEucJp,
  'euc-kr': readEucKr,
  shift_jis: readShiftJis,
  gb18030: readGb18030,
  gbk: readGb18030,
  big5: readBig5,
};

const names = new Map(
  Object.entries(LABELS).flatMap(([name, labels]) =>
    labels.split(' ').map((label) => [label, name]),
  ),
);
const EDGE_SPACE = /^[\t\n\f\r ]+|[\t\n\f\r ]+$/g;

/** The name of the encoding a label stands for. */
export function encodingOf(label: string): string | undefined {
  return names.get(label.replace(EDGE_SPACE, '').toLowerCase());
}

/** A decoder for an encoding that `encodingOf` named, at the start of a text. */
export function decoderOf(name: string): Decode {
  return READERS[name]?.() ?? readSingle(tableOf(SINGLES[name]));
}
