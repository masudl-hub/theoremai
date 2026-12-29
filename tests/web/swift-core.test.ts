/**
 * The engine shims of `swift/core` beside Deno's own classes: the same hostile input to both, and
 * the same answer from both. What Deno has no clean twin of (timers, sockets, sound) is held to
 * what a browser does.
 */

import { toUnicode } from 'node:punycode';
import { assert, assertEquals, assertRejects, assertStrictEquals, assertThrows } from '@std/assert';
import * as blobs from '../../swift/core/blob.ts';
import { KINDS, UNICODE } from '../../swift/core/built/domain-table.ts';
import { LABELS } from '../../swift/core/built/encoding-tables.ts';
import * as bytes from '../../swift/core/bytes.ts';
import { structuredClone as cloned } from '../../swift/core/clone.ts';
import * as events from '../../swift/core/events.ts';
import * as exceptions from '../../swift/core/exception.ts';
import type {
  HostRequest,
  MicrophoneEvents,
  ResponseEvents,
  SocketEvents,
  SoundEvents,
  TheoremHost,
} from '../../swift/core/host.ts';
import * as http from '../../swift/core/http.ts';
import { install } from '../../swift/core/install.ts';
import type { soundOver } from '../../swift/core/sound.ts';
import * as streams from '../../swift/core/streams.ts';
import { Timers } from '../../swift/core/timers.ts';
import * as urls from '../../swift/core/url.ts';
import { differences } from '../../swift/runner/compare.ts';

/** Numbers that look random and are the same in every run. */
function numbers(seed: number): (below: number) => number {
  let state = seed;
  return (below) => {
    state = (Math.imul(state, 1_103_515_245) + 12_345) >>> 0;
    return Math.floor((state / 2 ** 32) * below);
  };
}

/** What a call gives, or the kind of error it throws: engines word their errors as they like. */
function outcome(run: () => unknown): unknown {
  try {
    return { gives: run() };
  } catch (err) {
    return { throws: err instanceof Error ? err.name : err };
  }
}

const HARD_BYTES = [
  0x00, 0x41, 0x7f, 0x80, 0x8f, 0x90, 0x9f, 0xa0, 0xbb, 0xbf, 0xc0, 0xc1, 0xc2, 0xdf, 0xe0, 0xe2,
  0x82, 0xac, 0xed, 0xef, 0xf0, 0x98, 0x84, 0xf4, 0xf5, 0xff,
];

Deno.test('TextDecoder reads any bytes as Deno does, cut anywhere', () => {
  const pick = numbers(1);
  const starts = [[], [0xef, 0xbb, 0xbf], [0xef, 0xbb], [0xef, 0xbb, 0xbf, 0xef, 0xbb, 0xbf]];
  for (let round = 0; round < 20_000; round++) {
    const body = Array.from({ length: pick(12) }, () => HARD_BYTES[pick(HARD_BYTES.length)]);
    const input = Uint8Array.from([...starts[pick(starts.length)], ...body]);
    const options = { fatal: pick(3) === 0, ignoreBOM: pick(3) === 0 };
    const ends = Array.from({ length: pick(4) }, () => pick(input.length + 1)).sort(
      (a, b) => a - b,
    );
    const read = (decoder: { decode: TextDecoder['decode'] }) => {
      const parts = [...ends, input.length].map((end, at) =>
        input.subarray(ends[at - 1] ?? 0, end),
      );
      const said = parts.map((part) => outcome(() => decoder.decode(part, { stream: true })));
      // why: The decoder is used again after its last word, to see that nothing is left in it.
      return [...said, outcome(() => decoder.decode()), outcome(() => decoder.decode(input))];
    };
    assertEquals(
      read(new bytes.TextDecoder('utf-8', options)),
      read(new TextDecoder('utf-8', options)),
      `${[...input]} cut at ${ends} with ${JSON.stringify(options)}`,
    );
  }
});

Deno.test('TextDecoder reads a long text, a buffer and a view, and knows its labels', () => {
  const text = 'a€😀é'.repeat(20_000);
  const encoded = new TextEncoder().encode(text);
  assertStrictEquals(new bytes.TextDecoder().decode(encoded), text);
  assertStrictEquals(new bytes.TextDecoder().decode(encoded.buffer), text);
  assertStrictEquals(new bytes.TextDecoder().decode(new DataView(encoded.buffer, 1, 3)), '€');
  for (const label of [
    'utf8',
    ' UTF-8\n',
    'unicode-1-1-utf-8',
    'x-unicode20utf8',
    '\u00a0utf-8',
    '',
    'replacement',
    'utf-32',
    ...Object.values(LABELS).flatMap((labels) => labels.split(' ')),
  ]) {
    assertEquals(
      outcome(() => new bytes.TextDecoder(label).encoding),
      outcome(() => new TextDecoder(label).encoding),
      label,
    );
  }
  assertThrows(() => new bytes.TextDecoder().decode('text'), TypeError);
});

Deno.test('TextDecoder reads every pair of bytes in every encoding as Deno does', () => {
  // why: A line feed after each pair ends what the pair left open.
  const pairs = new Uint8Array(3 * 2 ** 16).map((_, at) => {
    const pair = Math.floor(at / 3);
    return [pair >> 8, pair & 0xff, 0x0a][at % 3];
  });
  for (const label of Object.keys(LABELS)) {
    const [mine, theirs] = [new bytes.TextDecoder(label), new TextDecoder(label)];
    // why: A failed assertEquals would print the whole text.
    assert(mine.decode(pairs) === theirs.decode(pairs), label);
  }
});

Deno.test('TextDecoder reads any bytes of the longer encodings as Deno does, cut anywhere', () => {
  const pick = numbers(9);
  const hard: Record<string, number[]> = {
    'utf-16le': [0xff, 0xfe, 0x00, 0x41, 0xd8, 0xdb, 0xdc, 0xdf],
    'utf-16be': [0xff, 0xfe, 0x00, 0x41, 0xd8, 0xdb, 0xdc, 0xdf],
    'iso-2022-jp': [0x1b, 0x1b, 0x24, 0x28, 0x40, 0x42, 0x49, 0x4a, 0x21, 0x5c, 0x7e, 0x0e, 0xa1],
    'euc-jp': [0x8e, 0x8f, 0x8f, 0xa1, 0xb0, 0xdf, 0xe0, 0xfe, 0xff, 0x41, 0x80],
    shift_jis: [0x80, 0x81, 0x9f, 0xa0, 0xa1, 0xdf, 0xe0, 0xf0, 0xfc, 0xfd, 0x40, 0x7f],
    gb18030: [0x81, 0x84, 0x90, 0xe3, 0xfe, 0xff, 0x30, 0x31, 0x35, 0x39, 0x32, 0x9a, 0x80, 0x41],
    big5: [0x81, 0x87, 0x88, 0xfe, 0x62, 0x64, 0xa3, 0xa5, 0xa1, 0x7f, 0x41],
    'euc-kr': [0x81, 0xb0, 0xc8, 0xfe, 0xff, 0x41, 0x5b, 0x7f, 0x80, 0xa1],
  };
  for (const [label, choices] of Object.entries(hard)) {
    for (let round = 0; round < 4000; round++) {
      const input = Uint8Array.from({ length: pick(12) }, () => choices[pick(choices.length)]);
      const options = { fatal: pick(4) === 0, ignoreBOM: pick(3) === 0 };
      const cut = pick(input.length + 1);
      const read = (decoder: { decode: TextDecoder['decode'] }) => {
        const first = outcome(() => decoder.decode(input.subarray(0, cut), { stream: true }));
        const rest = outcome(() => decoder.decode(input.subarray(cut)));
        // why: Engines keep different bytes of a chunk that failed, so the rest of its text is not compared.
        const isWhole = JSON.stringify(first).startsWith('{"gives"');
        return [first, isWhole ? rest : 'after a failure', outcome(() => decoder.decode(input))];
      };
      assertEquals(
        read(new bytes.TextDecoder(label, options)),
        read(new TextDecoder(label, options)),
        `${label}: ${[...input]} cut at ${cut} with ${JSON.stringify(options)}`,
      );
    }
  }
});

Deno.test('TextDecoder reads every GB18030 character of four bytes as Deno does', () => {
  const four = (at: number) => [
    0x81 + Math.floor(at / 12_600),
    0x30 + (Math.floor(at / 1260) % 10),
    0x81 + (Math.floor(at / 10) % 126),
    0x30 + (at % 10),
  ];
  // why: Every place of the first planes, then steps through the rest to the last place there is.
  const places = [
    ...Array.from({ length: 40_000 }, (_, at) => at),
    ...Array.from({ length: 16_000 }, (_, at) => 1_587_599 - at * 97),
  ];
  const input = Uint8Array.from(places.flatMap(four));
  const [mine, theirs] = [new bytes.TextDecoder('gb18030'), new TextDecoder('gb18030')];
  assert(mine.decode(input) === theirs.decode(input));
});

/** Texts with halves of surrogate pairs, marks, and characters of every length. */
function hardText(pick: (below: number) => number, size: number): string {
  const units = [
    0, 0x41, 0x7f, 0x80, 0xe9, 0x7ff, 0x800, 0x20ac, 0xd7ff, 0xd83d, 0xde00, 0xdfff, 0xfeff, 0xffff,
  ];
  return String.fromCharCode(
    ...Array.from({ length: pick(size) }, () => units[pick(units.length)]),
  );
}

Deno.test('TextEncoder writes any text as Deno does', () => {
  const pick = numbers(2);
  for (let round = 0; round < 10_000; round++) {
    const text = hardText(pick, 10);
    assertEquals(new bytes.TextEncoder().encode(text), new TextEncoder().encode(text));
    const [mine, theirs] = [new Uint8Array(pick(12)), new Uint8Array(12)];
    const room = theirs.subarray(0, mine.length);
    assertEquals(
      new bytes.TextEncoder().encodeInto(text, mine),
      new TextEncoder().encodeInto(text, room),
    );
    assertEquals(mine, room.slice());
  }
  assertEquals(new bytes.TextEncoder().encode(), new Uint8Array(0));
});

Deno.test('atob and btoa do as Deno does, and refuse what it refuses', () => {
  const pick = numbers(3);
  const chars = 'Aa0+/=9z -_\n\t\u00e9€';
  for (let round = 0; round < 20_000; round++) {
    const text = Array.from(
      { length: pick(10) },
      () => chars[pick(round % 2 ? 6 : chars.length)],
    ).join('');
    assertEquals(
      outcome(() => bytes.atob(text)),
      outcome(() => atob(text)),
      JSON.stringify(text),
    );
    const raw = String.fromCharCode(...Array.from({ length: pick(9) }, () => pick(258)));
    assertEquals(
      outcome(() => bytes.btoa(raw)),
      outcome(() => btoa(raw)),
    );
  }
  const long = String.fromCharCode(...Array.from({ length: 50_000 }, () => pick(256)));
  assertStrictEquals(bytes.atob(bytes.btoa(long)), long);
});

const PARTS = [
  'protocol',
  'username',
  'password',
  'host',
  'hostname',
  'port',
  'pathname',
  'search',
  'hash',
  'href',
  'origin',
] as const;
type AnyURL = Pick<URL, (typeof PARTS)[number]>;
const partsOf = (url: AnyURL) => Object.fromEntries(PARTS.map((part) => [part, url[part]]));

function sameUrl(text: string, base?: string): void {
  assertEquals(
    outcome(() => partsOf(new urls.URL(text, base))),
    outcome(() => partsOf(new URL(text, base))),
    `${JSON.stringify(text)} on ${JSON.stringify(base)}`,
  );
  assertStrictEquals(urls.URL.canParse(text, base), URL.canParse(text, base));
}

const BASES = [
  undefined,
  undefined,
  'https://user:pw@example.com:8080/a/b/c?q=1#f',
  'http://h',
  'file:///C:/a/b',
  'file://srv/x/y?z',
  'mailto:me@example.com',
  'data:text/plain,hi#x',
  'app://host/a/b?c',
  'app:/a/b',
  'blob:https://a.com/id',
  'not a url',
];

/**
 * Where Deno 2.9.8 leaves the URL Standard, by what the text and its base look like. Node 26 reads
 * each of these as the standard says; the test after the next one holds an example of each.
 */
const DENO_STRAYS: ((text: string, base: string) => boolean)[] = [
  // why: Only `http` and its like read a backslash as a slash.
  (text, base) => base.startsWith('app:') && text.includes('\\'),
  // why: A space that ends an opaque path is written as %20 before a query or a hash.
  (text) => / [?#]/.test(text),
  // why: More slashes than two before a host are passed over with a base as well.
  (text, base) => base.startsWith('http') && /^[/\\]{3}/.test(text),
  // why: A drive in the text keeps the host of the base.
  (text, base) => base.startsWith('file://srv') && /^[/\\]?C[:|]/.test(text),
  // why: An empty part of a file's path stays.
  (text, base) =>
    /^file:/i.test(text || base) || base.startsWith('file:') ? /[/\\]{2}/.test(text) : false,
  // why: Only a blob of an http page has that page's origin.
  (text, base) => /^blob:(?!https?:)/.test(text) || (text === '' && base.startsWith('blob:')),
  // why: `/.` before a path that begins with two slashes is no host.
  (text, base) => base === 'app:/a/b' && text.includes('//'),
];
const denoStrays = (text: string, base = '') => {
  // why: A URL is read without the spaces at its ends, and without any tab or line end.
  const read = text.replace(/^[\0- ]+|[\0- ]+$|[\t\n\r]/g, '').replace(/[\t\n\r]/g, '');
  return DENO_STRAYS.some((stray) => stray(read, base));
};

Deno.test('URL reads any text as Deno does', () => {
  let strays = 0;
  const pick = numbers(4);
  const pieces = [
    'http:',
    'https:',
    'HTTP:',
    'ws:',
    'file:',
    'ftp:',
    'app:',
    'data:',
    'mailto:',
    'blob:',
    '/',
    '/',
    '//',
    '\\',
    ':',
    '@',
    '?',
    '#',
    '.',
    '..',
    '%2e',
    '%2E%2e',
    '%',
    '%zz',
    '%41',
    '[',
    ']',
    '[::1]',
    '[1:2::3]',
    '[::1.2.3.4]',
    '[1::2::3]',
    '1.2.3.4',
    '0x7f.1',
    '4294967296',
    '256',
    '1.2.3.08',
    '0x',
    'example.com',
    'EXAMPLE.com.',
    'a',
    'b c',
    'C:',
    'C|',
    'localhost',
    ':80',
    ':443',
    ':0',
    ':65536',
    ':8a',
    ' ',
    '\t',
    '\n',
    '\0',
    '\u007f',
    '"',
    "'",
    '<',
    '>',
    '`',
    '{',
    '}',
    '|',
    '~',
    '&',
    '=',
    '+',
    ';',
    'é',
    '€',
    '😀',
    '\ud800',
    '\ufeff',
    'xn--',
    'xn--fiq228c',
    '%00',
    '%C3%A9',
    '\u00ad',
    '。',
  ];
  for (let round = 0; round < 20_000; round++) {
    const text = Array.from({ length: 1 + pick(7) }, () => pieces[pick(pieces.length)]).join('');
    const base = BASES[pick(BASES.length)];
    if (denoStrays(text, base)) strays++;
    else sameUrl(text, base);
  }
  assert(strays < 5_000, `${strays} texts were left out`);
});

Deno.test('URL reads any address as Deno does', () => {
  const pick = numbers(5);
  const four = [
    '0',
    '1',
    '01',
    '0x1',
    '0xG',
    '08',
    '255',
    '256',
    '65536',
    '',
    '-1',
    '1e1',
    'a',
    '4294967295',
  ];
  const six = [
    '0',
    '1',
    'ffff',
    '00a',
    '12345',
    '',
    '',
    'g',
    '1.2.3.4',
    '1.2.3',
    '01.2.3.4',
    '256.1.1.1',
  ];
  for (let round = 0; round < 20_000; round++) {
    const from = (list: string[], most: number) =>
      Array.from({ length: 1 + pick(most) }, () => list[pick(list.length)]);
    sameUrl(`http://${from(four, 5).join('.')}/`);
    sameUrl(`http://[${from(six, 9).join(':')}]/`);
  }
});

/** What the table says each code point is in a name; `domain.ts` names the kinds. */
const kinds = [...KINDS.matchAll(/([0-9a-z]+)([^0-9a-z])/g)].flatMap(([, size, kind]) =>
  new Array<string>(Number.parseInt(size, 36)).fill(kind),
);

/**
 * Whether Deno's `URL` has the table's Unicode version, or a later one. Deno 2.9.8 has version 15.1
 * and Deno 2.9.10 has version 18. U+088F is new in version 17.
 */
const denoKnowsTable = URL.canParse('http://\u05d0\u088f/');

/** The marks whose direction changed: U+1171E in version 16 of Unicode, the others in version 18. */
const TURNED = new Set([0x1171e, 0x1b3a, 0x1b3c, 0x1b42]);

/** Whether Deno's Unicode version, and not its reading of a name, decides about a character. */
function denoDiffers(point: number): boolean {
  // why: The table's version has no such character. A later one may.
  if (kinds[point] === '?') return true;
  if (TURNED.has(point)) return true;
  if (denoKnowsTable || kinds[point] === '!' || point === 0x200c || point === 0x200d) return false;
  const char = String.fromCodePoint(point);
  return !['a', '\u05d0'].some((beside) => URL.canParse(`http://${beside}${char}${beside}/`));
}

/** Whether a name has such a character, also where it is written as `xn--`. */
function denoNameDiffers(name: string): boolean {
  const labels = name
    .toLowerCase()
    .split(/[.\u3002\uff0e\uff61]/)
    .map((label) => {
      try {
        return toUnicode(label);
      } catch {
        return label;
      }
    });
  return [...name, ...labels.join('')].some((char) => denoDiffers(char.codePointAt(0) ?? 0));
}

Deno.test('URL writes a name in any script as Deno does', () => {
  const pick = numbers(6);
  const groups = [
    [
      [0x61, 0x7a],
      [0x30, 0x39],
      [0x2d, 0x2e],
    ],
    [[0xa0, 0x24f]],
    [
      [0x370, 0x3ff],
      [0x1f00, 0x1fff],
    ],
    [[0x400, 0x52f]],
    [
      [0x5d0, 0x5ea],
      [0x30, 0x39],
      [0x591, 0x5c7],
    ],
    [
      [0x600, 0x6ff],
      [0x660, 0x669],
      [0x200c, 0x200d],
    ],
    [
      [0x900, 0x97f],
      [0x94d, 0x94d],
      [0x200c, 0x200d],
    ],
    [[0xe00, 0xe7f]],
    [
      [0x1100, 0x11ff],
      [0xac00, 0xd7a3],
    ],
    [
      [0x13a0, 0x13ff],
      [0xab70, 0xabbf],
    ],
    [
      [0x1800, 0x18af],
      [0x200c, 0x200d],
    ],
    [[0x2000, 0x2bff]],
    [
      [0x3000, 0x30ff],
      [0x4e00, 0x9fff],
    ],
    [[0xf900, 0xffff]],
    [[0x10000, 0x1ffff]],
    [
      [0x300, 0x36f],
      [0x61, 0x65],
    ],
    [[0, 0x2ffff]],
  ];
  let [asked, leftOut] = [0, 0];
  const same = (name: string) => {
    asked++;
    const [ours, denos] = [urls.URL, URL].map((Url) =>
      outcome(() => new Url(`https://${name}/`).hostname),
    );
    if (differences(ours, denos).length > 0 && denoNameDiffers(name)) leftOut++;
    else {
      const points = [...name].map((char) => char.codePointAt(0)?.toString(16));
      assertEquals(ours, denos, `${JSON.stringify(name)} ${points}`);
    }
  };
  for (let round = 0; round < 20_000; round++) {
    const label = () => {
      const ranges = groups[pick(groups.length)];
      return Array.from({ length: 1 + pick(5) }, () => {
        const [from, to] = ranges[pick(ranges.length)];
        const point = from + pick(to - from + 1);
        return point >= 0xd800 && point < 0xe000 ? '' : String.fromCodePoint(point);
      }).join('');
    };
    same(Array.from({ length: 1 + pick(2) }, label).join('.'));
  }
  const digits = 'abcxyz0189-';
  for (let round = 0; round < 20_000; round++) {
    same(`xn--${Array.from({ length: 1 + pick(8) }, () => digits[pick(digits.length)]).join('')}`);
  }
  for (const name of [
    'faß.de',
    'ΣΑΣ.gr',
    'نامه‌ای.com',
    'क्‍ष.in',
    'ab。cd',
    'xn--a',
    'xn--zn7c.com',
    'a\u0308.com',
    'א1.com',
    '1א.com',
    'x.א',
  ]) {
    same(name);
  }
  assert(leftOut < asked / 50, `${leftOut} of ${asked} names were left out`);
});

Deno.test('URL has a table of every character of its Unicode version', () => {
  assertEquals(UNICODE, '17.0.0');
  assertEquals(kinds.length, 0x110000);
  // why: Unicode 17 counts 159,801 characters, 65 controls, 137,468 private ones, 2,048 surrogates
  // and 66 code points that are never one. The rest are free.
  const taken = 159_801 + 65 + 137_468 + 2_048 + 66;
  assertEquals(kinds.filter((kind) => kind === '?').length, 0x110000 - taken);
});

Deno.test('URL knows the newest marks and capitals in an engine that does not', () => {
  // why: These came in versions 16 and 17 of Unicode. The JavaScript engine of Deno 2.9.8 has version
  // 16, and that of an iPhone with iOS 17 has version 15.
  for (const mark of ['\u1ad5', '\u1adc', '\u1ae3', '\u1aea', '\u{11b66}', '\u{113b8}']) {
    assertStrictEquals(urls.URL.parse(`http://${mark}/`), null);
    assert(urls.URL.canParse(`http://a${mark}/`));
  }
  for (const [capital, small] of [
    ['\u{10d50}', '\u{10d70}'],
    ['\ua7ce', '\ua7cf'],
    ['\u{16ea0}', '\u{16ebb}'],
  ]) {
    const [ours, plain] = [capital, small].map((name) => new urls.URL(`http://${name}/`).hostname);
    assertStrictEquals(ours, plain);
  }
});

Deno.test('URL knows each character, its direction and how it joins as Deno does', () => {
  const pick = numbers(7);
  const places: ((char: string) => string)[] = [
    (char) => char,
    (char) => `a${char}a`,
    (char) => `\u05d0${char}\u05d0`,
    (char) => `${char}\u05d0`,
    (char) => `\u05d0${char}`,
    (char) => `\u05d0.a${char}`,
    (char) => `\u05d0${char}\u0660`,
    (char) => `\u0915${char}\u200d\u0915`,
    (char) => `\u0628${char}\u200c\u0628`,
    (char) => `${char}\u200c\u0628`,
    (char) => `\u0628\u200c${char}`,
    (char) => `${char}\u200c\u1820`,
    (char) => `\u1820\u200c${char}`,
  ];
  let leftOut = 0;
  const start = pick(23);
  for (let point = 0x80; point < 0x110000; point++) {
    if (point >= 0xd800 && point < 0xe000) continue;
    const isPossible = !'!?'.includes(kinds[point]);
    // why: Most characters are letters from left to right, or cannot be in a name. One in 23 of them
    // tells of every run in the table.
    const isPlain = !isPossible || kinds[point] === 'L';
    if (isPlain && point % 23 !== start && kinds[point] === kinds[point - 1]) continue;
    const char = String.fromCodePoint(point);
    const wrong = (isPossible ? places : places.slice(0, 3)).find((place) => {
      const url = `http://${place(char)}/`;
      return urls.URL.parse(url)?.hostname !== URL.parse(url)?.hostname;
    });
    if (wrong === undefined) continue;
    assert(denoDiffers(point), `U+${point.toString(16)} in ${JSON.stringify(wrong(char))}`);
    leftOut++;
  }
  // invariant: Deno 2.9.8 leaves out 1,506, most of them new since its version. A Deno that has the
  // table's version leaves out one in 23 of those that came later.
  assert(leftOut < (denoKnowsTable ? 800 : 1_600), `${leftOut} characters were left out`);
});

Deno.test('URLSearchParams and the parts of a URL that can be set do as Deno does', () => {
  const pick = numbers(8);
  const pieces = [
    'a',
    'b',
    '=',
    '&',
    '+',
    '%20',
    '%',
    '%C3%A9',
    '%FF',
    'é',
    '😀',
    ' ',
    '?',
    '#',
    "'",
    '*',
    '~',
    '\ud800',
    '\ufeff',
    '%EF%BB%BF',
    '\n',
  ];
  const text = () => Array.from({ length: pick(7) }, () => pieces[pick(pieces.length)]).join('');
  for (let round = 0; round < 10_000; round++) {
    const init = text();
    const [name, value] = [text(), text()];
    const change = pick(7);
    const play = (Params: typeof URLSearchParams, Url: typeof URL) => {
      const params = new Params(init);
      const url = new Url(round % 2 ? 'https://h/p?a=1&b=2#f' : 'app:/p?a=1');
      for (const one of [params, url.searchParams]) {
        if (change === 0) one.append(name, value);
        if (change === 1) one.set('a', value);
        if (change === 2) one.delete('a');
        if (change === 3) one.sort();
      }
      if (change === 4) url.search = init;
      if (change === 5) url.hash = init;
      const seen = [params, url.searchParams].map((one) => [
        [...one],
        [...one.keys()],
        [...one.values()],
        String(one),
        one.get('a'),
        one.getAll('b'),
        one.has('a'),
        one.has('a', ''),
        one.size,
      ]);
      return [seen, url.href, JSON.stringify(url)];
    };
    assertEquals(
      play(urls.URLSearchParams as typeof URLSearchParams, urls.URL as unknown as typeof URL),
      play(URLSearchParams, URL),
      JSON.stringify([init, name, value, change]),
    );
  }
  for (const init of [
    { a: '1', b: 2 },
    [
      ['a', '1'],
      ['a', '2'],
    ],
    [['a']],
    [['a', 'b', 'c']],
    new Map([['k', 'v']]),
  ]) {
    assertEquals(
      outcome(() => String(new urls.URLSearchParams(init))),
      outcome(() => String(new URLSearchParams(init as unknown as Record<string, string>))),
    );
  }
});

Deno.test('Headers keep, join and refuse what Deno does', () => {
  const pick = numbers(9);
  const names = [
    'Accept',
    'accept',
    'X-A',
    'x-b',
    'set-cookie',
    'Set-Cookie',
    'a b',
    '',
    'é',
    'a:b',
  ];
  const values = ['1', ' 2 ', '\t3\r\n', 'a\nb', 'a\0', 'é', '€', 'a, b'];
  for (let round = 0; round < 10_000; round++) {
    const steps = Array.from(
      { length: 1 + pick(6) },
      () => [pick(4), names[pick(names.length)], values[pick(values.length)]] as const,
    );
    const play = (Made: typeof Headers) => {
      const headers = new Made({ 'X-B': 'first', accept: '*/*' });
      const said = steps.map(([step, name, value]) =>
        outcome(() => {
          if (step === 0) return headers.append(name, value);
          if (step === 1) return headers.set(name, value);
          if (step === 2) return headers.delete(name);
          return [headers.get(name), headers.has(name)];
        }),
      );
      return [
        said,
        [...headers],
        [...headers.keys()],
        [...headers.values()],
        headers.getSetCookie(),
      ];
    };
    assertEquals(
      play(http.Headers as unknown as typeof Headers),
      play(Headers),
      JSON.stringify(steps),
    );
  }
  for (const init of [
    [['a', 'b']],
    [['a']],
    null,
    'text',
    new Headers({ q: '1' }),
    { a: undefined },
  ]) {
    assertEquals(
      outcome(() => [...new http.Headers(init as unknown as Record<string, string>)]),
      outcome(() => [...new Headers(init as unknown as Record<string, string>)]),
      JSON.stringify(init),
    );
  }
});

async function settled(run: () => unknown): Promise<unknown> {
  try {
    return { gives: await run() };
  } catch (err) {
    return { throws: err instanceof Error ? err.name : err };
  }
}

type Web = {
  Response: typeof Response;
  Blob: typeof Blob;
  File: typeof File;
  ReadableStream: typeof ReadableStream;
  URLSearchParams: typeof URLSearchParams;
};
const WEB: Web = { Response, Blob, File, ReadableStream, URLSearchParams };
const MINE = {
  ...http,
  ...blobs,
  ...streams,
  URLSearchParams: urls.URLSearchParams,
} as unknown as Web;

/** Plays the same thing on Deno's classes and on ours. */
async function sameWeb(name: string, play: (web: Web) => unknown): Promise<void> {
  assertEquals(await settled(() => play(MINE)), await settled(() => play(WEB)), name);
}

Deno.test('Response gives its body and head as Deno does', async () => {
  const bodies: [string, (web: Web) => BodyInit | null | undefined][] = [
    ['none', () => undefined],
    ['null', () => null],
    ['empty', () => ''],
    ['text', () => '\ufeff{"a":"é"}'],
    ['bytes', () => Uint8Array.of(0xff, 0x41)],
    ['view', () => new DataView(Uint8Array.of(1, 65, 66).buffer, 1)],
    ['blob', (web) => new web.Blob(['x'], { type: 'Text/Plain' })],
    ['form', (web) => new web.URLSearchParams({ a: 'b c' })],
  ];
  const inits: (ResponseInit | undefined)[] = [
    undefined,
    { status: 404, statusText: 'No' },
    { status: 204 },
    { status: 199 },
    { status: 600 },
    { statusText: 'a\nb' },
    { headers: { 'Content-Type': 'a/b' } },
  ];
  for (const [name, body] of bodies) {
    for (const init of inits) {
      for (const read of ['text', 'json', 'bytes', 'arrayBuffer'] as const) {
        await sameWeb(`${name} ${JSON.stringify(init)} ${read}`, async (web) => {
          const response = new web.Response(body(web), init);
          const { status, ok, statusText, bodyUsed, url, redirected, type } = response;
          const head = {
            status,
            ok,
            statusText,
            bodyUsed,
            url,
            redirected,
            type,
            headers: [...response.headers],
          };
          return [
            head,
            response.body === null,
            await settled(() => response[read]()),
            response.bodyUsed,
            await settled(() => response.text()),
          ];
        });
      }
    }
  }
  await sameWeb('json', async (web) => {
    const response = web.Response.json({ a: [1] }, { status: 201 });
    return [response.status, [...response.headers], await response.text()];
  });
  await sameWeb('no json', (web) => web.Response.json(undefined));
  await sameWeb('a stream cut inside a character', (web) => {
    const parts = [[0xe2], [0x82, 0xac, 0xf0], [0x9f, 0x98], [0x80]];
    return new web.Response(
      new web.ReadableStream({
        pull(controller) {
          const part = parts.shift();
          if (part) controller.enqueue(Uint8Array.from(part));
          else controller.close();
        },
      }),
    ).text();
  });
  await sameWeb('a stream that breaks', (web) =>
    new web.Response(
      new web.ReadableStream({ start: (c) => c.error(new RangeError('cut')) }),
    ).text(),
  );
});

Deno.test('ReadableStream hands on, ends, fails and lets go as Deno does', async () => {
  type Controller = ReadableStreamDefaultController<number>;
  const sources: Record<string, () => UnderlyingDefaultSource<number>> = {
    closed: () => ({ start: (c) => c.close() }),
    'closed with chunks': () => ({
      start: (c) => {
        c.enqueue(1);
        c.enqueue(2);
        c.close();
      },
    }),
    'failed with chunks': () => ({
      start: (c) => {
        c.enqueue(1);
        c.error(new RangeError('x'));
      },
    }),
    'closed twice': () => ({
      start: (c) => {
        c.close();
        c.close();
      },
    }),
    'fed after its end': () => ({
      start: (c) => {
        c.close();
        c.enqueue(1);
      },
    }),
    'start throws': () => ({
      start: () => {
        throw new RangeError('x');
      },
    }),
    'start rejects': () => ({ start: () => Promise.reject(new RangeError('x')) }),
    'pull rejects': () => ({ pull: () => Promise.reject(new RangeError('x')) }),
    pulled: () => {
      let n = 0;
      return { pull: (c: Controller) => (n < 3 ? c.enqueue(n++) : c.close()) };
    },
    'pulled later': () => {
      let n = 0;
      return {
        pull: async (c: Controller) => {
          await null;
          if (n < 3) c.enqueue(n++);
          else c.close();
        },
      };
    },
    'cancel rejects': () => ({ cancel: () => Promise.reject(new RangeError('x')) }),
  };
  const uses: Record<string, (stream: ReadableStream<number>) => unknown> = {
    'read to the end': async (stream) => {
      const reader = stream.getReader();
      const said = [];
      for (let at = 0; at < 5; at++) said.push(await settled(() => reader.read()));
      return [said, await settled(() => reader.closed)];
    },
    'two reads at once': (stream) => {
      const reader = stream.getReader();
      return Promise.all([settled(() => reader.read()), settled(() => reader.read())]);
    },
    cancel: async (stream) => {
      const reader = stream.getReader();
      return [
        await settled(() => reader.cancel('why')),
        await settled(() => reader.read()),
        await settled(() => reader.closed),
      ];
    },
    'cancel while locked': async (stream) => {
      const reader = stream.getReader();
      const locked = [
        stream.locked,
        outcome(() => stream.getReader()),
        await settled(() => stream.cancel()),
      ];
      reader.releaseLock();
      return [
        locked,
        stream.locked,
        await settled(() => reader.read()),
        await settled(() => reader.closed),
        await settled(() => stream.cancel()),
      ];
    },
    'for await': async (stream) => {
      const said: number[] = [];
      for await (const one of stream) {
        said.push(one);
        if (said.length === 2) break;
      }
      return [said, stream.locked];
    },
  };
  for (const [source, make] of Object.entries(sources)) {
    for (const [use, play] of Object.entries(uses)) {
      if (source === 'cancel rejects' && /read|await/.test(use)) continue;
      await sameWeb(`${source}: ${use}`, (web) => play(new web.ReadableStream(make())));
    }
  }
});

Deno.test('Blob and File keep, cut and type their bytes as Deno does', async () => {
  const pick = numbers(10);
  const places = [undefined, 0, 1, 3, 99, -1, -3, -99, 1.7, Number.NaN];
  for (let round = 0; round < 500; round++) {
    const [start, end] = [places[pick(places.length)], places[pick(places.length)]];
    await sameWeb(`slice ${start} ${end}`, async (web) => {
      const blob = new web.Blob(['a€', Uint8Array.of(1, 2), new web.Blob(['z'])], { type: 'A/B' });
      const cut = blob.slice(start, end, ['', 'X/Y', 'é'][round % 3]);
      return [
        blob.size,
        blob.type,
        cut.size,
        cut.type,
        await cut.text(),
        new Uint8Array(await cut.arrayBuffer()),
      ];
    });
  }
  await sameWeb('File', async (web) => {
    const file = new web.File(['hi'], 'a/b.txt', { type: 'text/plain', lastModified: 5.9 });
    const chunks: Uint8Array[] = [];
    for await (const chunk of file.stream()) chunks.push(chunk);
    return [
      file.name,
      file.type,
      file.size,
      file.lastModified,
      file instanceof web.Blob,
      chunks,
      String(file),
    ];
  });
  await sameWeb('a Blob of a text', (web) => new web.Blob('text' as unknown as BlobPart[]).size);
});

Deno.test('structuredClone copies, shares and refuses as Deno does', () => {
  const round: Record<string, unknown> = { name: 'round' };
  round.self = round;
  const holes: unknown[] = new Array(3);
  holes[2] = 3;
  round.list = [round, holes];
  const shared = Uint8Array.of(1, 2, 3, 4);
  class Point {
    x = 1;
    get y() {
      return 2;
    }
  }
  const values: Record<string, unknown> = {
    round,
    holes,
    named: Object.assign([1], { extra: true }),
    nothing: [undefined, null, Number.NaN, -0, 1n],
    dates: [new Date(5), new Date(Number.NaN)],
    pattern: /a+/giu,
    boxes: [Object(1), Object('s'), Object(false), Object(2n)],
    maps: new Map<unknown, unknown>([[{ k: 1 }, new Set([1, 'a', { b: 2 }])]]),
    views: [shared, new Uint16Array(shared.buffer, 2, 1), new DataView(shared.buffer, 1, 2)],
    error: Object.assign(new RangeError('r', { cause: { a: 1 } }), { extra: 1 }),
    odd: Object.assign(new Error('m'), { name: 'Mine' }),
    point: new Point(),
    getter: {
      get a() {
        return { b: 1 };
      },
    },
    proto: JSON.parse('{"__proto__":{"a":1}}'),
    bare: Object.assign(Object.create(null), { a: 1 }),
    symbolKey: { [Symbol('s')]: 1, a: 2 },
    hidden: Object.defineProperty({ a: 1 }, 'b', { value: 2 }),
    fn: () => 1,
    symbol: Symbol('s'),
    nestedFn: { a: [() => 1] },
    promise: Promise.resolve(),
    weak: new WeakMap(),
    thrower: {
      get a() {
        throw new RangeError('x');
      },
    },
  };
  for (const [name, value] of Object.entries(values)) {
    assertEquals(
      outcome(() => cloned(value)),
      outcome(() => structuredClone(value)),
      name,
    );
  }
  const copy = cloned({ a: shared, b: shared.buffer, r: round }) as {
    a: Uint8Array;
    b: ArrayBuffer;
    r: typeof round;
  };
  assertStrictEquals(copy.a.buffer, copy.b);
  assertStrictEquals(copy.r.self, copy.r);
  assert(copy.a !== shared && copy.r !== round);
  assertThrows(() => cloned(shared, { transfer: [shared.buffer] }), exceptions.DOMException);
});

Deno.test('DOMException has the name, the code and the tag of Deno’s', () => {
  for (const name of [
    'AbortError',
    'DataCloneError',
    'InvalidStateError',
    'TimeoutError',
    'NotAllowedError',
    'Mine',
    'toString',
    undefined,
  ]) {
    const [mine, theirs] = [new exceptions.DOMException('m', name), new DOMException('m', name)];
    const seen = (err: DOMException) => [
      err.name,
      err.message,
      err.code,
      String(err),
      Object.prototype.toString.call(err),
      err instanceof Error,
    ];
    assertEquals(seen(mine as unknown as DOMException), seen(theirs));
  }
});

type Signals = {
  AbortController: typeof AbortController;
  AbortSignal: typeof AbortSignal;
  EventTarget: typeof EventTarget;
  Event: typeof Event;
};
function sameSignals(name: string, play: (web: Signals) => unknown): void {
  const [mine, theirs] = [
    events as unknown as Signals,
    { AbortController, AbortSignal, EventTarget, Event },
  ];
  assertEquals(
    outcome(() => play(mine)),
    outcome(() => play(theirs)),
    name,
  );
}

Deno.test('Events reach their listeners in Deno’s order, once, and until they are taken off', () => {
  sameSignals('order', ({ EventTarget: Target, Event: Made }) => {
    const [target, heard] = [new Target(), [] as string[]];
    const again = () => heard.push('again');
    const off = () => heard.push('off');
    target.addEventListener('x', () => heard.push('first'));
    target.addEventListener('x', again);
    target.addEventListener('x', again);
    target.addEventListener(
      'x',
      () => {
        target.removeEventListener('x', off);
        target.addEventListener('x', () => heard.push('late'));
      },
      { once: true },
    );
    target.addEventListener('x', off);
    target.addEventListener('x', { handleEvent: (event) => heard.push(event.type) });
    target.addEventListener('x', (event) => {
      heard.push('halt');
      event.preventDefault();
      event.stopImmediatePropagation();
    });
    target.addEventListener('x', () => heard.push('never'));
    target.addEventListener('y', null);
    const said = [
      target.dispatchEvent(new Made('x', { cancelable: true })),
      target.dispatchEvent(new Made('x')),
    ];
    return [heard, said];
  });
  sameSignals(
    'a listener with a signal',
    ({ EventTarget: Target, Event: Made, AbortController: Controller }) => {
      const [target, stop, heard] = [new Target(), new Controller(), [] as string[]];
      target.addEventListener('x', () => heard.push('x'), { signal: stop.signal });
      target.dispatchEvent(new Made('x'));
      stop.abort();
      target.dispatchEvent(new Made('x'));
      target.addEventListener('x', () => heard.push('too late'), { signal: stop.signal });
      target.dispatchEvent(new Made('x'));
      return heard;
    },
  );
});

Deno.test('AbortSignal ends once, with its reason, and takes those that follow it along', () => {
  sameSignals('reasons', ({ AbortController: Controller, AbortSignal: Signal }) => {
    const seen = [undefined, null, 'why', new RangeError('r')].map((reason) => {
      const stop = new Controller();
      const heard: unknown[] = [];
      stop.signal.onabort = () => heard.push('on', stop.signal.aborted);
      stop.signal.addEventListener('abort', () => heard.push('listener'));
      stop.abort(reason);
      stop.abort('again');
      return [heard, String(stop.signal.reason), outcome(() => stop.signal.throwIfAborted())];
    });
    return [seen, String(Signal.abort().reason), Signal.abort(1).reason];
  });
  sameSignals('any', ({ AbortController: Controller, AbortSignal: Signal }) => {
    const [a, b, heard] = [new Controller(), new Controller(), [] as string[]];
    const both = Signal.any([a.signal, b.signal, a.signal]);
    const deep = Signal.any([both]);
    a.signal.addEventListener('abort', () => heard.push(`a ${both.aborted} ${deep.aborted}`));
    deep.addEventListener('abort', () => heard.push(`deep ${deep.reason}`));
    both.addEventListener('abort', () => heard.push('both'));
    b.abort('b');
    a.abort('a');
    return [heard, both.reason, deep.reason, Signal.any([both]).reason, Signal.any([]).aborted];
  });
  sameSignals('made by hand', ({ AbortSignal: Signal }) => new Signal());
});

/** A host whose clock, network, sockets and sound move only when the test says. */
class FakeHost implements TheoremHost {
  readonly baseUrl = 'https://app.example/base/';
  time = 1000;
  alarm: { at: number; ring: () => void } | undefined;
  readonly uncaughts: string[] = [];
  readonly logs: string[] = [];
  readonly did: string[] = [];
  request?: HostRequest;
  reply?: ResponseEvents;
  socket?: SocketEvents;
  sound?: SoundEvents;
  microphone?: MicrophoneEvents;
  soundTime = 0;
  played: { id: number; samples: Float32Array; rate: number; at: number }[] = [];

  now = () => this.time;
  setAlarm = (ms: number, ring: () => void) => {
    this.alarm = { at: this.time + ms, ring };
  };
  randomBytes = (count: number) => new Uint8Array(count).fill(0xff).buffer;
  log = (level: string, text: string) => void this.logs.push(`${level}: ${text}`);
  uncaught = (text: string) => void this.uncaughts.push(text.split('\n')[0]);
  fetch = (request: HostRequest, events: ResponseEvents) => {
    this.request = request;
    this.reply = events;
    return { stop: () => void this.did.push('stop fetch') };
  };
  openSocket = (url: string, protocols: string[], events: SocketEvents) => {
    this.did.push(`open ${url} [${protocols}]`);
    this.socket = events;
    return {
      sendText: (text: string) => void this.did.push(`text ${text}`),
      sendBytes: (data: ArrayBuffer) => void this.did.push(`bytes ${new Uint8Array(data)}`),
      close: (code: number | undefined, reason: string) =>
        void this.did.push(`close ${code} ${reason}`),
    };
  };
  openSound = (events: SoundEvents) => {
    this.sound = events;
    return {
      time: () => this.soundTime,
      play: (id: number, samples: ArrayBuffer, rate: number, at: number) =>
        void this.played.push({ id, samples: new Float32Array(samples), rate, at }),
      stopPlaying: (id: number) => void this.did.push(`stop ${id}`),
      close: () => void this.did.push('close sound'),
    };
  };
  openMicrophone = (asked: unknown, events: MicrophoneEvents) => {
    this.did.push(`microphone ${JSON.stringify(asked)}`);
    this.microphone = events;
    return { stop: () => void this.did.push('stop microphone') };
  };
  openCamera = (): never => {
    throw new Error('These tests open no camera');
  };

  /** Moves the clock, with each alarm on the way in a turn of its own. */
  async pass(ms: number): Promise<void> {
    const end = this.time + ms;
    while (this.alarm && this.alarm.at <= end) {
      const { at, ring } = this.alarm;
      this.alarm = undefined;
      this.time = Math.max(this.time, at);
      ring();
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
    this.time = end;
  }
}

type Sound = ReturnType<typeof soundOver>;

type Installed = typeof globalThis & {
  AudioContext: Sound['AudioContext'];
  AudioWorkletNode: Sound['AudioWorkletNode'];
  navigator: { mediaDevices: { getUserMedia: Sound['getUserMedia'] } };
};
function installed(): { host: FakeHost; web: Installed } {
  const host = new FakeHost();
  const web = {} as Installed;
  install(host, web);
  return { host, web };
}

Deno.test('Timers run in the order they are due, each after the promises of the one before', async () => {
  const host = new FakeHost();
  const timers = new Timers(host, (err) => host.uncaught(String(err)));
  const heard: string[] = [];
  const say = (text: string) => void heard.push(`${text} ${host.time - 1000}`);
  timers.setTimeout(say, 10, 'ten');
  timers.setTimeout(say, 5, 'five');
  timers.setTimeout(() => {
    say('zero');
    void Promise.resolve().then(() => say('promise'));
  }, 0);
  timers.setTimeout(say, -1, 'negative');
  timers.setTimeout(say, 2 ** 31, 'too long waits the longest');
  timers.setTimeout(() => {
    throw new Error('thrown');
  }, 6);
  timers.clear(timers.setTimeout(say, 7, 'cleared'));
  timers.clear(99);
  timers.clear(undefined);
  const every = timers.setInterval(() => {
    say('every');
    if (host.time > 1011) timers.clear(every);
  }, 4);
  timers.setTimeout(() => void timers.setTimeout(say, 1, 'inner'), 8);
  await host.pass(100);
  assertEquals(heard, [
    'zero 0',
    'promise 0',
    'negative 0',
    'every 4',
    'five 5',
    'every 8',
    'inner 9',
    'ten 10',
    'every 12',
  ]);
  assertEquals(host.uncaughts, ['Error: thrown']);
  assertEquals(host.alarm !== undefined, true);
});

Deno.test('fetch sends a whole request and gives the reply as it comes', async () => {
  const { host, web } = installed();
  const sent = web.fetch('api?x=1#gone', {
    method: 'post',
    body: '{}',
    headers: { B: '2' },
    credentials: 'include',
  });
  await Promise.resolve();
  assertEquals(host.request, {
    url: 'https://app.example/base/api?x=1',
    method: 'POST',
    body: '{}',
    credentials: 'include',
    headers: [
      ['b', '2'],
      ['content-type', 'text/plain;charset=UTF-8'],
    ],
  });
  host.reply?.head({
    status: 206,
    statusText: 'Part',
    headers: [['X-Y', 'z']],
    url: 'https://app.example/moved',
  });
  const response = await sent;
  assertEquals(
    [response.status, response.ok, response.redirected, response.headers.get('x-y')],
    [206, true, true, 'z'],
  );
  const text = response.text();
  for (const part of [[0xe2, 0x82], [], [0xac]]) host.reply?.chunk(Uint8Array.from(part).buffer);
  host.reply?.end();
  assertStrictEquals(await text, '€');
  assertEquals(host.did, []);
});

Deno.test('fetch ends by an abort, a failure or a reader that leaves, and never twice', async () => {
  const { host, web } = installed();
  const stop = new web.AbortController();
  const head = { status: 200, statusText: '', headers: [], url: 'https://app.example/base/a' };
  const waiting = web.fetch('a', { signal: stop.signal });
  await Promise.resolve();
  stop.abort('enough');
  assertStrictEquals(await waiting.catch((err: unknown) => err), 'enough');
  host.reply?.head(head);
  host.reply?.fail('late');

  const again = new web.AbortController();
  const reading = web.fetch('a', { signal: again.signal });
  await Promise.resolve();
  host.reply?.head(head);
  host.reply?.chunk(Uint8Array.of(65).buffer);
  const body = (await reading).text();
  again.abort();
  assertStrictEquals(((await body.catch((err: Error) => err)) as Error).name, 'AbortError');
  assertEquals(host.did.splice(0), ['stop fetch', 'stop fetch']);

  const broken = web.fetch('a');
  await Promise.resolve();
  host.reply?.fail('no network');
  assertEquals(await settled(() => broken), { throws: 'TypeError' });

  const left = web.fetch('a');
  await Promise.resolve();
  host.reply?.head(head);
  await (await left).body?.cancel();
  host.reply?.chunk(new ArrayBuffer(1));
  assertEquals(host.did, ['stop fetch']);

  const never = await settled(() => web.fetch('a', { signal: web.AbortSignal.abort('before') }));
  assertEquals(never, { throws: 'before' });
  for (const [url, init] of [
    ['app://x', {}],
    ['https://u:p@h/', {}],
    ['a', { method: 'TRACE' }],
    ['a', { body: 'x' }],
    ['http://', {}],
  ] as const) {
    await assertRejects(() => web.fetch(url, init), TypeError);
  }
});

Deno.test('WebSocket opens, speaks and closes as a browser’s does', async () => {
  const { host, web } = installed();
  const socket = new web.WebSocket('/relay?a=1');
  const heard: unknown[] = [];
  socket.onopen = () => heard.push('open');
  socket.onmessage = (event) => heard.push(event.data);
  socket.onerror = () => heard.push('error');
  socket.onclose = (event) => heard.push([event.code, event.reason, event.wasClean]);
  assertThrows(() => socket.send('early'), exceptions.DOMException);
  host.socket?.opened('');
  assertStrictEquals(socket.readyState, web.WebSocket.OPEN);
  socket.binaryType = 'arraybuffer';
  socket.send('hi');
  socket.send(Uint8Array.of(9, 8, 7).subarray(1));
  host.socket?.text('one');
  host.socket?.bytes(Uint8Array.of(5).buffer);
  assertThrows(() => socket.close(1001), exceptions.DOMException);
  assertThrows(() => socket.close(1000, 'é'.repeat(62)), exceptions.DOMException);
  socket.close(1000, 'bye');
  socket.close();
  socket.send('late');
  host.socket?.text('late');
  host.socket?.closed(1000, 'bye', true);
  host.socket?.closed(1006, '', false);
  assertEquals(heard, ['open', 'one', Uint8Array.of(5).buffer, [1000, 'bye', true]]);
  assertEquals(host.did, [
    'open wss://app.example/relay?a=1 []',
    'text hi',
    'bytes 8,7',
    'close 1000 bye',
  ]);

  const lost = new web.WebSocket('ws://other/', ['a', 'b']);
  const ends: unknown[] = [];
  lost.onerror = () => ends.push('error');
  lost.onclose = (event) => ends.push(event.code);
  host.socket?.closed(1006, '', false);
  assertEquals([ends, lost.readyState], [['error', 1006], 3]);
  for (const url of ['mailto:x', 'ws://a/#f'])
    assertThrows(() => new web.WebSocket(url), exceptions.DOMException);
  assertThrows(() => new web.WebSocket('ws://a', ['p', 'P']), exceptions.DOMException);
  await Promise.resolve();
});

/** A WAV file of two channels and three samples each, with a chunk before them that is skipped. */
function wave(): ArrayBuffer {
  const samples = [0, 0x4000, 0x4000, 0x4000, -0x8000, 0];
  const data = new DataView(new ArrayBuffer(56 + samples.length * 2));
  const name = (at: number, text: string) =>
    new Uint8Array(data.buffer).set(new TextEncoder().encode(text), at);
  name(0, 'RIFFxxxxWAVEfmt ');
  data.setUint32(16, 16, true);
  for (const [at, value] of [1, 2].entries()) data.setUint16(20 + at * 2, value, true);
  data.setUint32(24, 24_000, true);
  data.setUint16(34, 16, true);
  name(36, 'LIST');
  data.setUint32(40, 3, true);
  name(48, 'data');
  data.setUint32(52, 0xffffffff, true);
  for (const [at, value] of samples.entries()) data.setInt16(56 + at * 2, value, true);
  return data.buffer;
}

Deno.test('A call’s sound plays through the host, is measured, and ends', async () => {
  const { host, web } = installed();
  const audio = new web.AudioContext();
  assertStrictEquals(audio.state, 'suspended');
  const refused = audio.resume();
  host.sound?.refused('NotAllowedError', 'no');
  assertEquals(await settled(() => refused), { throws: 'NotAllowedError' });
  const opening = audio.resume();
  assertStrictEquals(audio.resume(), opening);
  host.sound?.opened(48_000);
  await opening;
  assertEquals([audio.state, audio.sampleRate], ['running', 48_000]);

  const [bus, meter] = [audio.createGain(), audio.createAnalyser()];
  meter.fftSize = 32;
  bus.gain.value = 0.5;
  bus.connect(meter);
  meter.connect(audio.destination);
  const buffer = audio.createBuffer(1, 480, 48_000);
  buffer.getChannelData(0).fill(1);
  const heard: string[] = [];
  const source = () => {
    const made = audio.createBufferSource();
    made.connect(bus);
    made.onended = () => heard.push('ended');
    return made;
  };
  const first = source();
  first.buffer = buffer;
  assertThrows(() => first.stop(), exceptions.DOMException);
  first.start(0.25);
  assertThrows(() => first.start(), exceptions.DOMException);
  assertEquals(
    [host.played[0].at, host.played[0].rate, host.played[0].samples[0]],
    [0.25, 48_000, 0.5],
  );
  const level = new Uint8Array(32);
  meter.getByteTimeDomainData(level);
  assertEquals([...new Set(level)], [128]);
  host.soundTime = 0.255;
  meter.getByteTimeDomainData(level);
  assertEquals([...new Set(level)], [192]);
  host.sound?.ended(host.played[0].id);
  assertEquals(heard, ['ended']);
  first.stop();

  const second = source();
  second.buffer = await audio.decodeAudioData(wave());
  assertEquals(
    [second.buffer.numberOfChannels, second.buffer.length, second.buffer.sampleRate],
    [2, 3, 24_000],
  );
  second.start(0);
  assertEquals([host.played[1].at, [...host.played[1].samples]], [0.255, [0.125, 0.25, -0.25]]);
  second.stop();
  assertEquals([heard, host.did], [['ended'], ['stop 2']]);
  await host.pass(1);
  assertEquals(heard, ['ended', 'ended']);
  await assertRejects(() => audio.decodeAudioData(new ArrayBuffer(60)), exceptions.DOMException);
  await audio.close();
  assertStrictEquals(audio.state, 'closed');
  await assertRejects(() => audio.close(), exceptions.DOMException);
});

Deno.test('The microphone is heard by the client’s worklet until its track stops', async () => {
  const { host, web } = installed();
  const audio = new web.AudioContext();
  const asking = web.navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true } });
  host.microphone?.opened();
  const stream = await asking;
  const mic = audio.createMediaStreamSource(stream);
  assertThrows(() => audio.createMediaStreamSource({} as never), TypeError);
  assertThrows(
    () => new web.AudioWorkletNode(audio, 'mic-capture-processor'),
    exceptions.DOMException,
  );
  await assertRejects(
    () => audio.audioWorklet.addModule('https://x/other.js'),
    exceptions.DOMException,
  );
  await audio.audioWorklet.addModule(new URL('https://x/worklets/mic-capture.js'));
  const node = new web.AudioWorkletNode(audio, 'mic-capture-processor');
  const heard: number[][] = [];
  node.port.onmessage = (event: { data: ArrayBuffer }) =>
    heard.push([...new Float32Array(event.data)]);
  host.microphone?.heard(Float32Array.of(9).buffer);
  mic.connect(node);
  host.microphone?.heard(Float32Array.of(0.5, -1).buffer);
  mic.disconnect();
  host.microphone?.heard(Float32Array.of(9).buffer);
  mic.connect(node);
  for (const track of stream.getTracks()) {
    track.stop();
    track.stop();
  }
  host.microphone?.heard(Float32Array.of(9).buffer);
  assertEquals(heard, [[0.5, -1]]);
  assertEquals(host.did, ['microphone {"echoCancellation":true}', 'stop microphone']);

  const denied = web.navigator.mediaDevices.getUserMedia({ audio: true });
  host.microphone?.refused('NotAllowedError', 'no');
  assertEquals(await settled(() => denied), { throws: 'NotAllowedError' });
  await assertRejects(
    () => web.navigator.mediaDevices.getUserMedia({ video: true }),
    exceptions.DOMException,
  );
});

Deno.test('The small globals: ids, clock, frames, console, and what nothing caught', async () => {
  const { host, web } = installed();
  assertStrictEquals(web.crypto.randomUUID(), 'ffffffff-ffff-4fff-bfff-ffffffffffff');
  assertEquals(web.crypto.getRandomValues(new Uint16Array(2)), Uint16Array.of(0xffff, 0xffff));
  host.time += 5;
  assertStrictEquals(web.performance.now(), 5);
  assertStrictEquals(web.location.host, 'app.example');
  const round: Record<string, unknown> = {};
  round.self = round;
  web.console.warn('a', 1, { b: [2] }, undefined, 3n, round);
  assertEquals(host.logs, ['warn: a 1 {"b":[2]} undefined 3 [object Object]']);
  const target = new web.EventTarget();
  target.addEventListener('x', () => {
    throw new RangeError('in a listener');
  });
  target.dispatchEvent(new web.Event('x'));
  web.queueMicrotask(() => {
    throw new RangeError('in a microtask');
  });
  await new Promise((resolve) => setTimeout(resolve, 0));
  assertEquals(host.uncaughts, ['RangeError: in a listener', 'RangeError: in a microtask']);
  const timeout = web.AbortSignal.timeout(20);
  await host.pass(19);
  assertStrictEquals(timeout.aborted, false);
  await host.pass(1);
  assertStrictEquals(timeout.reason.name, 'TimeoutError');
});

Deno.test('Where Deno is behind the standard, the standard is kept', () => {
  // why: URL Standard, path percent-encode set: `^` is in it. Deno 2.9.8 leaves it as it is.
  assertStrictEquals(new urls.URL('https://h/a^b?c^d#e^f').href, 'https://h/a%5Eb?c^d#e^f');
  // why: Each text is one of `DENO_STRAYS`, in their order, with what Node 26 makes of it.
  for (const [text, base, href] of [
    ['\\x', 'app://host/a/b', 'app://host/a/\\x'],
    ['data:a #b', undefined, 'data:a%20#b'],
    ['///a.b/c', 'http://h', 'http://a.b/c'],
    ['C|/x', 'file://srv/y', 'file://srv/C:/x'],
    ['file:.//x', undefined, 'file:////x'],
  ] as const) {
    assertStrictEquals(new urls.URL(text, base).href, href);
  }
  assertStrictEquals(new urls.URL('blob:ftp://a/b').origin, 'null');
  assertEquals(
    ['host', 'pathname'].map((part) => new urls.URL('app:/.//x')[part as 'host']),
    ['', '//x'],
  );
  // why: Fetch Standard, "get, decode, and split": an empty value is joined as any other is.
  const headers = new http.Headers({ a: '' });
  headers.append('a', '1');
  assertEquals([...headers], [['a', ', 1']]);
  // why: DOM Standard, dispatch: at the target itself, capturing listeners are called first.
  const [target, heard] = [new events.EventTarget(), [] as string[]];
  target.addEventListener('x', () => heard.push('bubble'));
  target.addEventListener('x', () => heard.push('capture'), true);
  target.dispatchEvent(new events.Event('x'));
  assertEquals(heard, ['capture', 'bubble']);
});

Deno.test('The runner’s comparison sees any difference but the order of keys', () => {
  const want = { a: [1, { b: 'x' }], c: null, position: [0.1] };
  assertEquals(differences({ position: [0.1], c: null, a: [1, { b: 'x' }] }, want), []);
  const others = [
    { ...want, a: [1, { b: 'y' }] },
    { ...want, a: [1] },
    { ...want, a: [1, { b: 'x' }, null] },
    { ...want, a: { 0: 1, 1: { b: 'x' } } },
    { ...want, c: undefined },
    { ...want, d: null },
    { a: want.a, position: want.position },
    { ...want, position: [0.1 + 2 ** -52] },
    null,
  ];
  for (const other of others) assertEquals(differences(other, want).length, 1);
  assertEquals(differences({ zero: -0, no: Number.NaN }, { zero: 0, no: Number.NaN }).length, 1);
});
