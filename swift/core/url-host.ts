/** @module The host of a URL: a name, an IPv4 or IPv6 address, or any text for a scheme that is not special. */

import { decodeUtf8, encodeUtf8 } from './bytes.ts';
import { domainToAscii } from './domain.ts';

/** Percent-encodes controls, what is not ASCII, and the characters of `unsafe`. */
export function percentEncode(text: string, unsafe: string): string {
  let out = '';
  for (const char of text) {
    if (char > '\x1f' && char < '\x7f' && !unsafe.includes(char)) out += char;
    else {
      for (const byte of encodeUtf8(char)) {
        out += `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
      }
    }
  }
  return out;
}

export function percentDecode(text: string): string {
  if (!text.includes('%')) return decodeWhole(encodeUtf8(text));
  const bytes = encodeUtf8(text);
  const out: number[] = [];
  for (let at = 0; at < bytes.length; at++) {
    const digits = bytes[at] === 0x25 ? String.fromCharCode(...bytes.subarray(at + 1, at + 3)) : '';
    if (/^[0-9A-Fa-f]{2}$/.test(digits)) {
      out.push(Number.parseInt(digits, 16));
      at += 2;
    } else out.push(bytes[at]);
  }
  return decodeWhole(Uint8Array.from(out));
}

/** Decodes with a byte order mark kept. */
function decodeWhole(bytes: Uint8Array): string {
  const mark = bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf;
  return (mark ? '\ufeff' : '') + decodeUtf8(bytes);
}

const FORBIDDEN = new Set('\0\t\n\r #/:<>?@[\\]^|');
const forbiddenInDomain = (char: string) =>
  FORBIDDEN.has(char) || char <= '\x1f' || char === '%' || char === '\x7f';

/** One number of an IPv4 address: decimal, `0x` or octal. NaN when it is none. */
function numberOf(part: string): number {
  if (/^0[xX][0-9A-Fa-f]*$/.test(part)) return Number.parseInt(`0${part.slice(2)}`, 16);
  if (/^0[0-7]+$/.test(part)) return Number.parseInt(part, 8);
  return /^(?:0|[1-9]\d*)$/.test(part) ? Number(part) : Number.NaN;
}

/** The address a name that ends in a number stands for; undefined when it is no address. */
function ipv4(parts: string[]): string | undefined {
  const numbers = parts.map(numberOf);
  const last = numbers.pop() ?? Number.NaN;
  if (numbers.length > 3 || numbers.some((number) => !(number <= 255))) return undefined;
  if (!(last < 256 ** (4 - numbers.length))) return undefined;
  const address = numbers.reduce((sum, number, at) => sum + number * 256 ** (3 - at), last);
  return [3, 2, 1, 0].map((at) => Math.floor(address / 256 ** at) % 256).join('.');
}

/** The groups of a part of an IPv6 address; undefined when one is wrong. */
function groupsOf(text: string, mayEndInIpv4: boolean): number[] | undefined {
  if (text === '') return [];
  const parts = text.split(':');
  const groups: number[] = [];
  for (const [at, part] of parts.entries()) {
    if (/^[0-9A-Fa-f]{1,4}$/.test(part)) groups.push(Number.parseInt(part, 16));
    else {
      const bytes = part.split('.');
      const whole = bytes.every((byte) => /^(?:0|[1-9]\d{0,2})$/.test(byte) && Number(byte) < 256);
      if (!mayEndInIpv4 || at < parts.length - 1 || bytes.length !== 4 || !whole) return undefined;
      const [a, b, c, d] = bytes.map(Number);
      groups.push(a * 256 + b, c * 256 + d);
    }
  }
  return groups;
}

function ipv6(text: string): string | undefined {
  const [before, after, ...more] = text.split('::');
  const head = groupsOf(before, after === undefined);
  const tail = groupsOf(after ?? '', true);
  if (!head || !tail || more.length > 0) return undefined;
  const missing = 8 - head.length - tail.length;
  if (after === undefined ? missing !== 0 : missing < 1) return undefined;
  const groups = [...head, ...new Array<number>(missing).fill(0), ...tail];
  return `[${shortest(groups)}]`;
}

/** Writes the groups with the first longest run of two zeros or more as `::`. */
function shortest(groups: number[]): string {
  let from = -1;
  let size = 1;
  for (let at = 0; at < 8; at++) {
    let run = 0;
    while (groups[at + run] === 0) run++;
    if (run > size) [from, size] = [at, run];
    at += run;
  }
  const text = (some: number[]) => some.map((group) => group.toString(16)).join(':');
  return from < 0
    ? text(groups)
    : `${text(groups.slice(0, from))}::${text(groups.slice(from + size))}`;
}

/** The host as a URL's text has it; undefined for one no URL can have. */
export function hostOf(text: string, special: boolean): string | undefined {
  if (text[0] === '[') return text.endsWith(']') ? ipv6(text.slice(1, -1)) : undefined;
  if (!special) {
    return [...text].some((char) => FORBIDDEN.has(char)) ? undefined : percentEncode(text, '');
  }
  const domain = domainToAscii(percentDecode(text));
  if (!domain || [...domain].some(forbiddenInDomain)) return undefined;
  const parts = domain.split('.');
  if (parts.length > 1 && parts.at(-1) === '') parts.pop();
  const last = parts.at(-1) ?? '';
  const ends = /^\d+$/.test(last) || /^0[xX][0-9A-Fa-f]*$/.test(last);
  return ends ? ipv4(parts) : domain;
}
