/**
 * Choices made from a seed, and the values a hostile host or a careless person sends. Nothing
 * here asks the platform for anything, so every JavaScript engine makes the same ones.
 *
 * @module
 */

import type { Answer } from './format.ts';

export type Json = string | number | boolean | null | Json[] | { [key: string]: Json };
export type JsonObject = { [key: string]: Json };

const PLAIN_TEXTS = ['Hello', 'What now?', 'a', 'one two three', '# Title\n\n- a\n- b', '`code`'];

/** Text that breaks what cuts, joins, trims or looks up strings. */
const HOSTILE_TEXTS = [
  '',
  ' ',
  '\n',
  '\u0000',
  '\ud83d',
  '\udc00',
  'cut \ud83d',
  '👨‍👩‍👧‍👦',
  'مرحبا \u202eabc\u202c',
  'e\u0301\u0301\u0301\u0301',
  '\u2028\u2029',
  '__proto__',
  'constructor',
  'toString',
  'hasOwnProperty',
  '<script>alert(1)</script>',
  '```\nnever closed',
  '[a](javascript:alert(1))',
  '{"type":"done"}',
  'x'.repeat(3000),
];

const NUMBERS = [0, -1, 1, 0.5, 1e21, 1e308, -1e308, 2 ** 53 + 2, 2 ** 31, -(2 ** 31) - 1, 5e-324];

/** Names that every object already answers to. `__proto__` needs a raw line: see `rawLine`. */
const KEYS = ['constructor', 'toString', 'hasOwnProperty', 'valueOf', 'then', 'length', '', '0'];

const isObject = (value: Json): value is JsonObject =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export const copy = <Value>(value: Value): Value => JSON.parse(JSON.stringify(value));

export class Pick {
  #state: number;

  constructor(seed: number) {
    this.#state = seed >>> 0;
  }

  /** mulberry32: at least 0 and below 1. */
  next(): number {
    this.#state = (this.#state + 0x6d2b79f5) >>> 0;
    let mixed = this.#state;
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61);
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296;
  }

  /** A whole number from `least` to `most`, both included. */
  int(least: number, most: number): number {
    return least + Math.floor(this.next() * (most - least + 1));
  }

  chance(of: number): boolean {
    return this.next() < of;
  }

  of<Item>(items: readonly Item[]): Item {
    return items[this.int(0, items.length - 1)];
  }

  /** One of the makers, each as likely as its weight. */
  weighted<Item>(makers: readonly (readonly [number, () => Item])[]): Item {
    let left = this.next() * makers.reduce((sum, [weight]) => sum + weight, 0);
    for (const [weight, make] of makers) {
      left -= weight;
      if (left < 0) return make();
    }
    return makers[makers.length - 1][1]();
  }

  text(): string {
    return this.chance(0.65) ? this.of(PLAIN_TEXTS) : this.of(HOSTILE_TEXTS);
  }

  number(): number {
    return this.chance(0.5) ? this.int(0, 2000) : this.of(NUMBERS);
  }

  /** Any JSON value, now and then nested deep. */
  junk(depth = 3): Json {
    if (this.chance(0.03)) {
      let deep: Json = this.text();
      for (let level = this.int(20, 150); level > 0; level--) {
        deep = this.chance(0.5) ? { data: deep } : [deep];
      }
      return deep;
    }
    const kind = this.int(0, depth > 0 ? 6 : 4);
    if (kind === 0) return null;
    if (kind === 1) return this.chance(0.5);
    if (kind === 2) return this.number();
    if (kind < 5) return this.text();
    if (kind === 5) return Array.from({ length: this.int(0, 3) }, () => this.junk(depth - 1));
    return Object.fromEntries(
      Array.from({ length: this.int(0, 3) }, () => [
        this.chance(0.5) ? this.of(KEYS) : this.of(['id', 'type', 'text', 'kind', 'data']),
        this.junk(depth - 1),
      ]),
    );
  }

  /** The value with one part, at any depth, left out, put in twice, or replaced. */
  mutate(value: Json): Json {
    const changed = copy(value);
    let at: Json = changed;
    for (;;) {
      if (Array.isArray(at)) {
        if (at.length === 0) {
          at.push(this.junk());
          return changed;
        }
        const index = this.int(0, at.length - 1);
        const inner: Json = at[index];
        if (this.chance(0.5) && typeof inner === 'object' && inner !== null) {
          at = inner;
          continue;
        }
        if (this.chance(0.3)) at.splice(index, 1);
        else if (this.chance(0.4)) at.push(copy(inner));
        else at[index] = this.junk();
        return changed;
      }
      if (!isObject(at)) return this.junk();
      const keys = Object.keys(at);
      if (keys.length === 0 || this.chance(0.1)) {
        at[this.of(KEYS)] = this.junk();
        return changed;
      }
      const key = this.of(keys);
      const inner: Json = at[key];
      if (this.chance(0.6) && typeof inner === 'object' && inner !== null) {
        at = inner;
        continue;
      }
      if (this.chance(0.4)) delete at[key];
      else at[key] = this.junk();
      return changed;
    }
  }

  /** What a host could say in place of these messages: some twice, late, missing, or wrong. */
  disturb(messages: readonly Json[]): Json[] {
    const said = [...messages];
    for (let changes = this.chance(0.35) ? 0 : this.int(1, 4); changes > 0; changes--) {
      const index = this.int(0, Math.max(0, said.length - 1));
      this.weighted<void>([
        [3, () => void said.splice(this.int(0, said.length), 0, copy(said[index] ?? null))],
        [3, () => void said.splice(this.int(0, said.length), 0, ...said.splice(index, 1))],
        [2, () => void said.splice(index, 1)],
        [4, () => void said.splice(index, 1, this.mutate(said[index] ?? null))],
        [1, () => void said.splice(index, 0, this.junk())],
        [1, () => void said.splice(index)],
      ]);
    }
    return said;
  }

  /** A line as text only a raw one can hold: a `__proto__` key, a number past the largest, or half. */
  rawLine(value: Json): string {
    const line = JSON.stringify(value);
    return this.weighted([
      [
        3,
        () =>
          line
            .replaceAll('{', () => (this.chance(0.5) ? '{"__proto__":{"evil":1},' : '{'))
            .replaceAll(',}', '}'),
      ],
      [2, () => line.replace(/:-?\d+(\.\d+)?/, ':1e999')],
      [2, () => line.slice(0, this.int(0, line.length))],
      [1, () => `${line}${line}`],
      [1, () => `\ufeff${line}`],
      [1, () => `  ${line}\r`],
    ]);
  }

  /** The parts these lines arrive in: whole, cut in the middle of a line, or in one of a character. */
  parts(lines: readonly Json[]): Answer[] {
    const parts: Answer[] = [];
    let left = [...lines];
    while (left.length > 0) {
      const some = left.slice(0, this.int(1, 4));
      left = left.slice(some.length);
      this.weighted<void>([
        [6, () => void parts.push({ lines: some })],
        [
          2,
          () => {
            const text = some.map((line) => `${JSON.stringify(line)}\n`).join('');
            const cut = this.int(1, text.length - 1);
            parts.push({ text: text.slice(0, cut) }, { text: text.slice(cut) });
          },
        ],
        [
          2,
          () => {
            const bytes = utf8(some.map((line) => `${unescaped(line)}\n`).join(''));
            const inside = bytes.findIndex((byte) => (byte & 0xc0) === 0x80);
            const cut = inside > 0 ? inside : this.int(1, bytes.length - 1);
            parts.push({ bytes: base64(bytes.slice(0, cut)) }, { bytes: base64(bytes.slice(cut)) });
          },
        ],
        [
          1,
          () => void parts.push({ text: `${some.map((line) => this.rawLine(line)).join('\n')}\n` }),
        ],
      ]);
    }
    return parts;
  }
}

/** JSON whose text has more than one byte in some characters. */
const unescaped = (line: Json): string => JSON.stringify(line).replace('"text":"', '"text":"é👋');

/** A lone surrogate becomes U+FFFD, as every encoder writes it. */
function utf8(text: string): number[] {
  const bytes: number[] = [];
  for (const character of text) {
    let point = character.codePointAt(0) ?? 0;
    if (point >= 0xd800 && point <= 0xdfff) point = 0xfffd;
    if (point < 0x80) bytes.push(point);
    else if (point < 0x800) bytes.push(0xc0 | (point >> 6), 0x80 | (point & 63));
    else if (point < 0x10000) {
      bytes.push(0xe0 | (point >> 12), 0x80 | ((point >> 6) & 63), 0x80 | (point & 63));
    } else {
      bytes.push(
        0xf0 | (point >> 18),
        0x80 | ((point >> 12) & 63),
        0x80 | ((point >> 6) & 63),
        0x80 | (point & 63),
      );
    }
  }
  return bytes;
}

const SIXTY_FOUR = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function base64(bytes: readonly number[]): string {
  let text = '';
  for (let at = 0; at < bytes.length; at += 3) {
    const three = (bytes[at] << 16) | ((bytes[at + 1] ?? 0) << 8) | (bytes[at + 2] ?? 0);
    text += SIXTY_FOUR[three >> 18] + SIXTY_FOUR[(three >> 12) & 63];
    text += at + 1 < bytes.length ? SIXTY_FOUR[(three >> 6) & 63] : '=';
    text += at + 2 < bytes.length ? SIXTY_FOUR[three & 63] : '=';
  }
  return text;
}
