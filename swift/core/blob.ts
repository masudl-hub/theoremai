/** @module `Blob` and `File`, with their bytes in memory. */

import { type Bytes, decodeUtf8, encodeUtf8, viewOf } from './bytes.ts';
import { joined } from './joined.ts';
import { ReadableStream } from './streams.ts';

/** A media type is kept in lower case, and dropped when it has a character that is not printable. */
function typeOf(type: unknown): string {
  const text = String(type ?? '');
  return /^[ -~]*$/.test(text) ? text.toLowerCase() : '';
}

/** The nearest whole number, and of two as near the even one, as a browser takes a place. */
function nearest(number: number): number {
  const below = Math.floor(number);
  if (number - below === 0.5) return below + (below % 2 === 0 ? 0 : 1);
  return Math.round(number) || 0;
}

/** Where a slice starts or ends: a negative place counts from the end. */
function place(at: number | undefined, size: number, missing: number): number {
  const whole = at === undefined ? missing : nearest(Number(at));
  return whole < 0 ? Math.max(0, size + whole) : Math.min(whole, size);
}

/** Bytes that Swift holds, read when they are asked for. `core.js` makes files of them. */
export type NativeBytes = { size: number; read(from: number, to: number): ArrayBuffer };

/** Where a file's bytes come from: `files.ts` is in another script, and has only this name. */
export const NATIVE_BYTES = Symbol.for('theorem.native-bytes');
/** Gives a blob's bytes at once, not as a promise. */
export const BYTES_NOW = Symbol.for('theorem.bytes-now');

export class Blob {
  readonly #bytes: Bytes | NativeBytes;
  readonly #type: string;

  constructor(
    parts: Iterable<unknown> = [],
    options: { type?: string; [NATIVE_BYTES]?: NativeBytes } = {},
  ) {
    if (typeof parts !== 'object' || parts === null || !(Symbol.iterator in parts)) {
      throw new TypeError('A Blob is made from a list of parts');
    }
    this.#bytes =
      options?.[NATIVE_BYTES] ??
      joined(
        Array.from(parts, (part) =>
          part instanceof Blob ? part.#read() : (viewOf(part) ?? encodeUtf8(String(part))),
        ),
      );
    this.#type = typeOf(options?.type);
  }

  /** The bytes, not copied when the core holds them. */
  #read(from = 0, to = this.size): Bytes {
    const bytes = this.#bytes;
    return bytes instanceof Uint8Array
      ? bytes.subarray(from, to)
      : new Uint8Array(bytes.read(from, to));
  }

  [BYTES_NOW](): Bytes {
    return this.#read();
  }

  get size(): number {
    const bytes = this.#bytes;
    return bytes instanceof Uint8Array ? bytes.length : bytes.size;
  }

  get type(): string {
    return this.#type;
  }

  slice(start?: number, end?: number, type?: string): Blob {
    const from = place(start, this.size, 0);
    const to = Math.max(from, place(end, this.size, this.size));
    const bytes = this.#bytes;
    if (bytes instanceof Uint8Array) return new Blob([bytes.subarray(from, to)], { type });
    const part = {
      size: to - from,
      read: (a: number, b: number) => bytes.read(from + a, from + b),
    };
    return new Blob([], { type, [NATIVE_BYTES]: part });
  }

  arrayBuffer(): Promise<ArrayBuffer> {
    return new Promise((resolve) => resolve(this.#read().slice().buffer));
  }

  bytes(): Promise<Bytes> {
    return new Promise((resolve) => resolve(this.#read().slice()));
  }

  text(): Promise<string> {
    return new Promise((resolve) => resolve(decodeUtf8(this.#read())));
  }

  stream(): ReadableStream<Bytes> {
    return new ReadableStream({
      start: (controller) => {
        if (this.size > 0) controller.enqueue(this.#read().slice());
        controller.close();
      },
    });
  }

  get [Symbol.toStringTag](): string {
    return 'Blob';
  }
}

export class File extends Blob {
  readonly #name: string;
  readonly #lastModified: number;

  constructor(
    parts: Iterable<unknown>,
    name: string,
    options: { type?: string; lastModified?: number; [NATIVE_BYTES]?: NativeBytes } = {},
  ) {
    super(parts, options);
    this.#name = String(name);
    this.#lastModified = Math.trunc(Number(options?.lastModified ?? Date.now())) || 0;
  }

  get name(): string {
    return this.#name;
  }

  get lastModified(): number {
    return this.#lastModified;
  }

  get webkitRelativePath(): string {
    return '';
  }

  override get [Symbol.toStringTag](): string {
    return 'File';
  }
}
