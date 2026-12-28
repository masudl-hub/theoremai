/** @module `Blob` and `File`, with their bytes in memory. */

import { type Bytes, decodeUtf8, encodeUtf8, joined, viewOf } from './bytes.ts';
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

export class Blob {
  readonly #bytes: Bytes;
  readonly #type: string;

  constructor(parts: Iterable<unknown> = [], options: { type?: string } = {}) {
    if (typeof parts !== 'object' || parts === null || !(Symbol.iterator in parts)) {
      throw new TypeError('A Blob is made from a list of parts');
    }
    this.#bytes = joined(
      Array.from(parts, (part) =>
        part instanceof Blob ? part.#bytes : (viewOf(part) ?? encodeUtf8(String(part))),
      ),
    );
    this.#type = typeOf(options?.type);
  }

  get size(): number {
    return this.#bytes.length;
  }

  get type(): string {
    return this.#type;
  }

  slice(start?: number, end?: number, type?: string): Blob {
    const from = place(start, this.size, 0);
    const to = place(end, this.size, this.size);
    return new Blob([this.#bytes.subarray(from, Math.max(from, to))], { type });
  }

  arrayBuffer(): Promise<ArrayBuffer> {
    return Promise.resolve(this.#bytes.slice().buffer);
  }

  bytes(): Promise<Bytes> {
    return Promise.resolve(this.#bytes.slice());
  }

  text(): Promise<string> {
    return Promise.resolve(decodeUtf8(this.#bytes));
  }

  stream(): ReadableStream<Bytes> {
    return new ReadableStream({
      start: (controller) => {
        if (this.size > 0) controller.enqueue(this.#bytes.slice());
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
    options: { type?: string; lastModified?: number } = {},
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
