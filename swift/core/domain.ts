/** @module Domain names in other scripts, as ASCII: UTS 46 with punycode (RFC 3492). */

import { JOINS, KINDS, MAPPED, MARKS } from './built/domain-table.ts';
import { fold } from './domain-fold.ts';

/**
 * What a code point is in a domain name. `!` cannot be in one, nor can `?`, where the table's version
 * of Unicode has no character yet. `-` is dropped. The others can be in a name, and are named for how
 * they run: `L` left to right, `R` right to left, `A` an Arabic digit, `E` a European digit, `M` a
 * mark that takes the direction before it, `N` none of these.
 */
type Kind = '!' | '?' | '-' | 'L' | 'R' | 'A' | 'E' | 'M' | 'N';

/** Reads a table of runs: how many code points in a row, in base 36, then what each of them is. */
function table<Value extends string>(runs: string): (char: string | undefined) => Value {
  const starts: number[] = [];
  const values: Value[] = [];
  let next = 0;
  for (const [, size, value] of runs.matchAll(/([0-9a-z]+)([^0-9a-z])/g)) {
    starts.push(next);
    values.push(value as Value);
    next += Number.parseInt(size, 36);
  }
  return (char = '\0') => {
    const point = pointOf(char);
    let low = 0;
    let high = starts.length - 1;
    while (low < high) {
      const middle = (low + high + 1) >> 1;
      if (starts[middle] <= point) low = middle;
      else high = middle - 1;
    }
    return values[low];
  };
}

const pointOf = (char: string) => char.codePointAt(0) ?? 0;
const kindOf = table<Kind>(KINDS);

/**
 * How a character joins its neighbours: `V` a virama, `T` lets the join through, `D` joins on both
 * sides, `B` only the character before it in the text, `F` only the one that follows, `.` none.
 */
const joinOf = table<'V' | 'T' | 'D' | 'B' | 'F' | '.'>(JOINS);

// why: `\p{M}` has the marks of the engine's own Unicode version, which is another on each system.
const markOf = table<'M' | '.'>(MARKS);

const mapped = (char: string): string => (Object.hasOwn(MAPPED, char) ? MAPPED[char] : fold(char));

const JOINER = '\u200d';
const NON_JOINER = '\u200c';

/** Whether each joiner of a label is where a script needs one. */
function joinsWell(label: string): boolean {
  const chars = [...label];
  return chars.every((char, at) => {
    if (char !== JOINER && char !== NON_JOINER) return true;
    if (joinOf(chars[at - 1]) === 'V') return true;
    if (char === JOINER) return false;
    let before = at - 1;
    while (joinOf(chars[before]) === 'T') before--;
    let after = at + 1;
    while (joinOf(chars[after]) === 'T') after++;
    return 'DF'.includes(joinOf(chars[before])) && 'DB'.includes(joinOf(chars[after]));
  });
}

const kindsOf = (label: string) => [...label].map(kindOf).join('');

/** Whether the directions of a label's characters can be shown without doubt (RFC 5893, 2). */
function runsWell(label: string): boolean {
  const kinds = kindsOf(label);
  if (/^R/.test(kinds)) {
    return /^[RAENM]*$/.test(kinds) && /[RAE]M*$/.test(kinds) && !/A.*E|E.*A/.test(kinds);
  }
  return /^L[LENM]*$/.test(kinds) && /[LE]M*$/.test(kinds);
}

function isLabel(label: string): boolean {
  if (label !== label.normalize('NFC') || markOf(label) === 'M') return false;
  const known = [...label].every((char) => !'!?-'.includes(kindOf(char)) && mapped(char) === char);
  return known && joinsWell(label);
}

const BASE = 36;
const FIRST = 128;
const digitOf = (value: number) => value.toString(36);

/** A digit is `a` to `z`, then `0` to `9`. */
const toDigit = (value: number) => (value < 26 ? digitOf(value + 10) : digitOf(value - 26));
function fromDigit(char: string | undefined): number {
  if (char === undefined || !/[0-9a-z]/i.test(char)) return Number.NaN;
  const value = Number.parseInt(char, 36);
  return value < 10 ? value + 26 : value - 10;
}

function adapt(delta: number, count: number, first: boolean): number {
  let rest = Math.floor(delta / (first ? 700 : 2));
  rest += Math.floor(rest / count);
  let bias = 0;
  for (; rest > 455; bias += BASE) rest = Math.floor(rest / 35);
  return bias + Math.floor((36 * rest) / (rest + 38));
}

const threshold = (k: number, bias: number) => Math.min(26, Math.max(1, k - bias));

function toPunycode(label: string): string {
  const points = [...label].map(pointOf);
  let out = String.fromCharCode(...points.filter((point) => point < FIRST));
  let done = out.length;
  const basic = done;
  if (basic > 0) out += '-';
  let delta = 0;
  let bias = 72;
  let last = FIRST;
  while (done < points.length) {
    const point = Math.min(...points.filter((one) => one >= last));
    delta += (point - last) * (done + 1);
    for (const one of points) {
      if (one < point) delta++;
      if (one !== point) continue;
      let rest = delta;
      for (let k = BASE; ; k += BASE) {
        const least = threshold(k, bias);
        if (rest < least) break;
        out += toDigit(least + ((rest - least) % (BASE - least)));
        rest = Math.floor((rest - least) / (BASE - least));
      }
      out += toDigit(rest);
      bias = adapt(delta, done + 1, done === basic);
      delta = 0;
      done++;
    }
    delta++;
    last = point + 1;
  }
  return out;
}

function fromPunycode(text: string): string | undefined {
  const dash = text.lastIndexOf('-');
  const points = [...text.slice(0, Math.max(0, dash))].map(pointOf);
  // why: A dash with nothing before it divides nothing, and is no digit either.
  let [at, place, point, bias] = [dash > 0 ? dash + 1 : 0, 0, FIRST, 72];
  while (at < text.length) {
    const from = place;
    let weight = 1;
    for (let k = BASE; ; k += BASE) {
      const digit = fromDigit(text[at++]);
      place += digit * weight;
      // invariant: NaN, for a character that is no digit, fails this too.
      if (!(place <= 0x7fffffff)) return undefined;
      const least = threshold(k, bias);
      if (digit < least) break;
      weight *= BASE - least;
    }
    bias = adapt(place - from, points.length + 1, from === 0);
    point += Math.floor(place / (points.length + 1));
    place %= points.length + 1;
    if (point > 0x10ffff || (point >= 0xd800 && point <= 0xdfff)) return undefined;
    points.splice(place++, 0, point);
  }
  return points.map((one) => String.fromCodePoint(one)).join('');
}

const isAscii = (text: string) => /^[\0-\x7f]*$/.test(text);

/** The label in its own script; undefined for one a name cannot have. */
function readLabel(label: string): string | undefined {
  if (!label.startsWith('xn--')) return isAscii(label) || isLabel(label) ? label : undefined;
  const read = isAscii(label) ? fromPunycode(label.slice(4)) : undefined;
  return read && !isAscii(read) && isLabel(read) ? read : undefined;
}

/** The domain in lower-case ASCII; undefined for one that is not a domain. */
export function domainToAscii(domain: string): string | undefined {
  const plain = domain.toLowerCase();
  if (isAscii(domain) && !/(?:^|\.)xn--/.test(plain)) return plain;
  let text = '';
  for (const char of domain) {
    const kind = kindOf(char);
    if (kind === '!' || kind === '?') return undefined;
    if (kind !== '-') text += mapped(char);
  }
  const labels = text.normalize('NFC').split('.').map(readLabel);
  if (labels.some((label) => label === undefined)) return undefined;
  const read = labels as string[];
  const mixed = read.some((label) => /[RA]/.test(kindsOf(label)));
  if (mixed && !read.every((label) => label === '' || runsWell(label))) return undefined;
  return read.map((label) => (isAscii(label) ? label : `xn--${toPunycode(label)}`)).join('.');
}
