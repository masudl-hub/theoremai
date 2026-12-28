/** @module `Headers` and `Response`, as the Fetch standard has them. No `clone` and no `formData`. */

import { Blob } from './blob.ts';
import { type Bytes, decodeUtf8, encodeUtf8, viewOf } from './bytes.ts';
import { joined } from './joined.ts';
import { ReadableStream } from './streams.ts';
import { URLSearchParams } from './url.ts';

const NAME = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
const EDGE = /^[\t\n\r ]+|[\t\n\r ]+$/g;
/** The characters no header value may have: a line end, U+0000, and any above one byte. */
const badValue = (value: string) =>
  value.split('').some((char) => '\0\n\r'.includes(char) || char > '\xff');

function nameOf(name: unknown): string {
  const text = String(name);
  if (!NAME.test(text)) throw new TypeError(`'${text}' is not a header name`);
  return text.toLowerCase();
}

function textOf(value: unknown): string {
  const text = String(value).replace(EDGE, '');
  if (badValue(text)) throw new TypeError('A header value has a character it cannot have');
  return text;
}

export type HeadersInit = Headers | Iterable<Iterable<unknown>> | Record<string, unknown>;

function pairOf(pair: Iterable<unknown>): [unknown, unknown] {
  const [name, value, ...more] = [...pair];
  if (value === undefined || more.length) throw new TypeError('A header is a name and a value');
  return [name, value];
}

export class Headers {
  #pairs: [name: string, value: string][] = [];

  constructor(init?: HeadersInit) {
    if (init === undefined) return;
    if (init === null || typeof init !== 'object') {
      throw new TypeError('Headers are made from a list or an object');
    }
    const pairs = Symbol.iterator in init ? Array.from(init, pairOf) : Object.entries(init);
    for (const [name, value] of pairs) this.append(name, value);
  }

  append(name: unknown, value: unknown): void {
    this.#pairs.push([nameOf(name), textOf(value)]);
  }

  set(name: unknown, value: unknown): void {
    const [key, text] = [nameOf(name), textOf(value)];
    const at = this.#pairs.findIndex(([held]) => held === key);
    this.#pairs = this.#pairs.filter(([held], index) => held !== key || index === at);
    if (at < 0) this.#pairs.push([key, text]);
    else this.#pairs[at] = [key, text];
  }

  delete(name: unknown): void {
    const key = nameOf(name);
    this.#pairs = this.#pairs.filter(([held]) => held !== key);
  }

  has(name: unknown): boolean {
    const key = nameOf(name);
    return this.#pairs.some(([held]) => held === key);
  }

  get(name: unknown): string | null {
    const values = this.#all(nameOf(name));
    return values.length ? values.join(', ') : null;
  }

  getSetCookie(): string[] {
    return this.#all('set-cookie');
  }

  #all(key: string): string[] {
    return this.#pairs.filter(([held]) => held === key).map(([, value]) => value);
  }

  /** In the order of their names, each name once, but every `set-cookie` by itself. */
  *entries(): Generator<[string, string], void, void> {
    for (const name of [...new Set(this.#pairs.map(([held]) => held))].sort()) {
      const values = this.#all(name);
      for (const value of name === 'set-cookie' ? values : [values.join(', ')]) yield [name, value];
    }
  }

  *keys(): Generator<string, void, void> {
    for (const [name] of this.entries()) yield name;
  }

  *values(): Generator<string, void, void> {
    for (const [, value] of this.entries()) yield value;
  }

  forEach(run: (value: string, name: string, headers: Headers) => void, self?: unknown): void {
    for (const [name, value] of this.entries()) run.call(self, value, name, this);
  }

  [Symbol.iterator](): Generator<[string, string], void, void> {
    return this.entries();
  }

  get [Symbol.toStringTag](): string {
    return 'Headers';
  }
}

/** What a body is sent as, and the type it has when the headers name none. */
export function bodyOf(body: unknown): { content: string | Bytes; type?: string } {
  const bytes = viewOf(body);
  if (bytes) return { content: bytes.slice() };
  if (body instanceof URLSearchParams) {
    return {
      content: String(body),
      type: 'application/x-www-form-urlencoded;charset=UTF-8',
    };
  }
  return { content: String(body), type: 'text/plain;charset=UTF-8' };
}

function streamOf(body: unknown): { stream: ReadableStream<Bytes>; type?: string } {
  if (body instanceof ReadableStream) {
    if (body.locked || ReadableStream.used(body)) {
      throw new TypeError('The stream is already read or locked');
    }
    return { stream: body as ReadableStream<Bytes> };
  }
  if (body instanceof Blob) return { stream: body.stream(), type: body.type || undefined };
  const { content, type } = bodyOf(body);
  const bytes = typeof content === 'string' ? encodeUtf8(content) : content;
  return { stream: new Blob([bytes]).stream(), type };
}

const NO_BODY = new Set([101, 103, 204, 205, 304]);

export type ResponseInit = { status?: number; statusText?: string; headers?: HeadersInit };

function statusOf(init: ResponseInit): number {
  const status = init?.status === undefined ? 200 : Math.trunc(Number(init.status));
  if (status >= 200 && status <= 599) return status;
  throw new RangeError(`The status (${init?.status}) is outside 200 to 599`);
}

function statusTextOf(init: ResponseInit): string {
  const text = String(init?.statusText ?? '');
  if (!/[^\t\x20-\x7e\x80-\xff]/.test(text)) return text;
  throw new TypeError('The status text has a character it cannot have');
}

export class Response {
  readonly headers: Headers;
  readonly status: number;
  readonly statusText: string;
  readonly body: ReadableStream<Bytes> | null = null;
  readonly type: string = 'default';
  #url = '';
  #redirected = false;

  constructor(body: unknown = null, init: ResponseInit = {}) {
    this.status = statusOf(init);
    this.statusText = statusTextOf(init);
    this.headers = new Headers(init?.headers);
    if (body === null || body === undefined) return;
    if (NO_BODY.has(this.status)) {
      throw new TypeError(`A response of status ${this.status} has no body`);
    }
    const { stream, type } = streamOf(body);
    this.body = stream;
    if (type && !this.headers.has('content-type')) this.headers.set('content-type', type);
  }

  /** The response a request got, with where it came from. */
  static received(
    body: ReadableStream<Bytes>,
    init: ResponseInit & { url: string; asked: string },
  ): Response {
    const response = new Response(NO_BODY.has(init.status ?? 200) ? null : body, init);
    response.#url = init.url;
    response.#redirected = init.url !== init.asked;
    return response;
  }

  static json(value: unknown, init: ResponseInit = {}): Response {
    const text = JSON.stringify(value);
    if (text === undefined) throw new TypeError('The value has no JSON');
    const headers = new Headers(init?.headers);
    if (!headers.has('content-type')) headers.set('content-type', 'application/json');
    return new Response(text, { ...init, headers });
  }

  get ok(): boolean {
    return this.status >= 200 && this.status < 300;
  }

  get url(): string {
    return this.#url;
  }

  get redirected(): boolean {
    return this.#redirected;
  }

  get bodyUsed(): boolean {
    return this.body !== null && ReadableStream.used(this.body);
  }

  async bytes(): Promise<Bytes> {
    if (!this.body) return new Uint8Array(0);
    if (this.bodyUsed || this.body.locked) throw new TypeError('The body is already read');
    const chunks: Uint8Array[] = [];
    for await (const chunk of this.body) {
      const bytes = viewOf(chunk);
      if (!bytes) throw new TypeError('The body has a chunk that is not bytes');
      chunks.push(bytes);
    }
    return joined(chunks);
  }

  async arrayBuffer(): Promise<ArrayBuffer> {
    return (await this.bytes()).buffer;
  }

  async text(): Promise<string> {
    return decodeUtf8(await this.bytes());
  }

  async json(): Promise<unknown> {
    return JSON.parse(await this.text());
  }

  async blob(): Promise<Blob> {
    return new Blob([await this.bytes()], { type: this.headers.get('content-type') ?? '' });
  }

  get [Symbol.toStringTag](): string {
    return 'Response';
  }
}
