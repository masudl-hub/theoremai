/** @module Bytes to and from text: the Encoding standard's classes, and base64 as HTML has it. */

import { BAD, type Decode, decoderOf, END, encodingOf, MORE } from './encodings.ts';
import { DOMException } from './exception.ts';
import { DIGITS } from './packed.ts';

export type Bytes = Uint8Array<ArrayBuffer>;

/** The bytes a buffer or a view shows, not copied. */
export function viewOf(source: unknown): Bytes | undefined {
  if (ArrayBuffer.isView(source)) {
    return new Uint8Array(source.buffer as ArrayBuffer, source.byteOffset, source.byteLength);
  }
  return source instanceof ArrayBuffer ? new Uint8Array(source) : undefined;
}

export function joined(chunks: readonly Uint8Array[]): Bytes {
  const all = new Uint8Array(chunks.reduce((size, chunk) => size + chunk.length, 0));
  let at = 0;
  for (const chunk of chunks) {
    all.set(chunk, at);
    at += chunk.length;
  }
  return all;
}

/** The code point at `at`, with half a surrogate pair read as U+FFFD. */
function scalarAt(text: string, at: number): number {
  const point = text.codePointAt(at) ?? 0;
  return point >= 0xd800 && point <= 0xdfff ? 0xfffd : point;
}

function sizeOf(point: number): number {
  if (point < 0x80) return 1;
  if (point < 0x800) return 2;
  return point < 0x10000 ? 3 : 4;
}

const LEAD = [0, 0, 0xc0, 0xe0, 0xf0];

/** Writes what of `text` fits whole. `read` counts UTF-16 units. */
function write(text: string, into: Uint8Array): { read: number; written: number } {
  let read = 0;
  let written = 0;
  while (read < text.length) {
    const point = scalarAt(text, read);
    const size = sizeOf(point);
    if (written + size > into.length) break;
    for (let at = size - 1, rest = point; at >= 0; at--, rest >>= 6) {
      into[written + at] = at > 0 ? 0x80 | (rest & 0x3f) : LEAD[size] | rest;
    }
    written += size;
    read += size === 4 ? 2 : 1;
  }
  return { read, written };
}

export function encodeUtf8(text: string): Bytes {
  // invariant: One UTF-16 unit takes at most three bytes.
  const room = new Uint8Array(text.length * 3);
  return room.slice(0, write(text, room).written);
}

export class TextEncoder {
  get encoding(): string {
    return 'utf-8';
  }

  encode(text: unknown = ''): Bytes {
    return encodeUtf8(String(text));
  }

  encodeInto(text: unknown, into: Uint8Array): { read: number; written: number } {
    return write(String(text), into);
  }
}

const TEXT_CHUNK = 8192;

/** Decodes any encoding of the Encoding standard. */
export class TextDecoder {
  readonly #encoding: string;
  readonly #fatal: boolean;
  readonly #ignoreBOM: boolean;
  /** Whether the last call said that more comes. */
  #open = false;
  /** Whether what may be a byte order mark is still to come. */
  #atStart = true;
  #decode: Decode = () => MORE;

  constructor(label: unknown = 'utf-8', options: { fatal?: boolean; ignoreBOM?: boolean } = {}) {
    const encoding = encodingOf(String(label));
    if (encoding === undefined) {
      throw new RangeError(`The encoding label provided ('${label}') is invalid.`);
    }
    this.#encoding = encoding;
    this.#fatal = Boolean(options?.fatal);
    this.#ignoreBOM = Boolean(options?.ignoreBOM);
  }

  get encoding(): string {
    return this.#encoding;
  }

  get fatal(): boolean {
    return this.#fatal;
  }

  get ignoreBOM(): boolean {
    return this.#ignoreBOM;
  }

  decode(input?: unknown, options: { stream?: boolean } = {}): string {
    const bytes = input === undefined ? new Uint8Array(0) : viewOf(input);
    if (!bytes) throw new TypeError('TextDecoder.decode takes an ArrayBuffer or a view of one');
    if (!this.#open) {
      // why: Only a Unicode encoding has a byte order mark to leave out.
      this.#atStart = !this.#ignoreBOM && this.#encoding.startsWith('utf-');
      this.#decode = decoderOf(this.#encoding);
    }
    this.#open = Boolean(options?.stream);
    return this.#read(bytes);
  }

  #read(bytes: Uint8Array): string {
    let text = '';
    let units: number[] = [];
    const add = (point: number) => {
      const isMark = this.#atStart && point === 0xfeff;
      this.#atStart = false;
      if (isMark) return;
      if (point > 0xffff) {
        units.push(0xd7c0 + (point >> 10), 0xdc00 | (point & 0x3ff));
      } else units.push(point);
      if (units.length < TEXT_CHUNK) return;
      text += String.fromCharCode(...units);
      units = [];
    };
    const back: number[] = [];
    const take = (next: number) => {
      const said = this.#decode(next, back);
      if (typeof said !== 'number') said.forEach(add);
      else if (said >= 0) add(said);
      else if (said === BAD) {
        if (this.#fatal) throw new TypeError('The encoded data is not valid.');
        add(0xfffd);
      }
      return said;
    };
    const takeAll = (next: number) => {
      const said = take(next);
      for (let byte = back.pop(); byte !== undefined; byte = back.pop()) take(byte);
      return said;
    };
    for (const byte of bytes) takeAll(byte);
    // invariant: A decoder that has said all it had says MORE to END.
    while (!this.#open && takeAll(END) !== MORE);
    return text + String.fromCharCode(...units);
  }
}

export function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

const VALUES = new Map(Array.from(DIGITS, (digit, value) => [digit.charCodeAt(0), value]));

function badBase64(message: string): DOMException {
  return new DOMException(message, 'InvalidCharacterError');
}

/** Base64 of a text whose characters each stand for one byte. */
export function btoa(data: unknown): string {
  const text = String(data);
  const parts: string[] = [];
  for (let at = 0; at < text.length; at += 3) {
    const [a, b, c] = [text.charCodeAt(at), text.charCodeAt(at + 1), text.charCodeAt(at + 2)];
    if (a > 255 || b > 255 || c > 255) throw badBase64('btoa takes only characters of one byte');
    // invariant: A place past the end is NaN, which the bit operators read as 0.
    parts.push(
      DIGITS[a >> 2] +
        DIGITS[((a & 3) << 4) | (b >> 4)] +
        (at + 1 < text.length ? DIGITS[((b & 15) << 2) | (c >> 6)] : '=') +
        (at + 2 < text.length ? DIGITS[c & 63] : '='),
    );
  }
  return parts.join('');
}

/** The bytes of a base64 text, one character each. */
export function atob(data: unknown): string {
  let text = String(data).replace(/[\t\n\f\r ]+/g, '');
  if (text.length % 4 === 0) text = text.replace(/={1,2}$/, '');
  if (text.length % 4 === 1) throw badBase64('Failed to decode base64');
  let out = '';
  let units: number[] = [];
  let held = 0;
  let bits = 0;
  for (let at = 0; at < text.length; at++) {
    const value = VALUES.get(text.charCodeAt(at));
    if (value === undefined) throw badBase64('Failed to decode base64');
    held = ((held << 6) | value) & 0xfff;
    bits += 6;
    if (bits < 8) continue;
    bits -= 8;
    units.push((held >> bits) & 0xff);
    if (units.length < TEXT_CHUNK) continue;
    out += String.fromCharCode(...units);
    units = [];
  }
  return out + String.fromCharCode(...units);
}
