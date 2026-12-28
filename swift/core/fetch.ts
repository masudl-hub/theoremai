/** @module `fetch` over the host's network. */

import { Blob } from './blob.ts';
import type { Bytes } from './bytes.ts';
import type { AbortSignal } from './events.ts';
import type { HostRequest, ResponseEvents, Running } from './host.ts';
import { bodyOf, Headers, type HeadersInit, Response } from './http.ts';
import { ReadableStream, type StreamController } from './streams.ts';
import { URL } from './url.ts';

export type RequestInit = {
  method?: string;
  headers?: HeadersInit;
  body?: unknown;
  signal?: AbortSignal | null;
  credentials?: HostRequest['credentials'];
};

export type Network = {
  readonly baseUrl: string;
  fetch(request: HostRequest, events: ResponseEvents): Running;
};

const UPPER = new Set(['DELETE', 'GET', 'HEAD', 'OPTIONS', 'POST', 'PUT']);
const FORBIDDEN = new Set(['CONNECT', 'TRACE', 'TRACK']);

function methodOf(method: unknown): string {
  const text = String(method ?? 'GET');
  if (!/^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/.test(text) || FORBIDDEN.has(text.toUpperCase())) {
    throw new TypeError(`'${text}' is not a method that fetch can use`);
  }
  return UPPER.has(text.toUpperCase()) ? text.toUpperCase() : text;
}

async function requestOf(base: string, input: unknown, init: RequestInit): Promise<HostRequest> {
  const url = new URL(String(input), base);
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new TypeError(`fetch cannot use the scheme of ${url.protocol}`);
  }
  if (url.username || url.password) throw new TypeError('fetch takes no URL with a password');
  url.hash = '';
  const method = methodOf(init.method);
  const headers = new Headers(init.headers);
  const credentials = init.credentials ?? 'same-origin';
  let body: HostRequest['body'] = null;
  if (init.body !== undefined && init.body !== null) {
    if (method === 'GET' || method === 'HEAD') throw new TypeError(`${method} takes no body`);
    if (init.body instanceof ReadableStream) throw new TypeError('fetch cannot send a stream');
    const { content, type } =
      init.body instanceof Blob
        ? { content: await init.body.bytes(), type: init.body.type || undefined }
        : bodyOf(init.body);
    body = typeof content === 'string' ? content : content.buffer;
    if (type && !headers.has('content-type')) headers.set('content-type', type);
  }
  return { url: url.href, method, headers: [...headers], body, credentials };
}

/** One request, from when it is sent until its last byte, a failure or an abort. */
class Exchange {
  readonly answered = Promise.withResolvers<Response>();
  readonly #asked: string;
  readonly #signal: AbortSignal | null | undefined;
  #running: Running | undefined;
  #body: StreamController<Bytes> | undefined;
  #over = false;

  constructor(network: Network, request: HostRequest, signal: AbortSignal | null | undefined) {
    this.#asked = request.url;
    this.#signal = signal;
    this.#running = network.fetch(request, {
      head: (head) => this.#head(head),
      chunk: (bytes) => {
        if (!this.#over && bytes.byteLength > 0) this.#body?.enqueue(new Uint8Array(bytes));
      },
      end: () => {
        if (this.#finish()) this.#body?.close();
      },
      fail: (message) => this.#fail(new TypeError(message)),
    });
    signal?.addEventListener('abort', this.#abort);
  }

  readonly #abort = () => {
    this.#running?.stop();
    this.#fail(this.#signal?.reason);
  };

  #head(head: Parameters<ResponseEvents['head']>[0]): void {
    if (this.#over || this.#body) return;
    const body = new ReadableStream<Bytes>({
      start: (controller) => {
        this.#body = controller;
      },
      cancel: () => {
        if (this.#finish()) this.#running?.stop();
      },
    });
    try {
      this.answered.resolve(Response.received(body, { ...head, asked: this.#asked }));
    } catch (err) {
      this.#running?.stop();
      this.#fail(err);
    }
  }

  #fail(reason: unknown): void {
    if (!this.#finish()) return;
    this.answered.reject(reason);
    this.#body?.error(reason);
  }

  /** Whether this call ended it. */
  #finish(): boolean {
    if (this.#over) return false;
    this.#over = true;
    this.#signal?.removeEventListener('abort', this.#abort);
    return true;
  }
}

export function fetchOver(
  network: Network,
): (input: unknown, init?: RequestInit) => Promise<Response> {
  return async (input, init = {}) => {
    const signal = init?.signal;
    const request = await requestOf(network.baseUrl, input, init ?? {});
    signal?.throwIfAborted();
    return new Exchange(network, request, signal).answered.promise;
  };
}
