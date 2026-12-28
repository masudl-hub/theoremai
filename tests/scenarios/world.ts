/**
 * The world a scenario runs in: a clock that moves only when told, ids in order, files read at
 * once, and a network the scenario answers. It uses nothing of Deno, so it also runs in the
 * JavaScript engine of an iPhone.
 *
 * @module
 */

import { base64ToBytes } from '../../src/kernel/mod.ts';
import { joined } from '../../swift/core/joined.ts';
import type { Answer } from './format.ts';

/** 2026-01-01T00:00:00Z. */
const START = 1_767_225_600_000;

type Timer = { at: number; run: () => void; every?: number };

/** The clock and ids, in place of the engine's own while a scenario runs. */
export class World {
  #now = START;
  #timers = new Map<number, Timer>();
  #nextTimer = 1;
  #nextId = 0;
  #later = globalThis.setTimeout;

  /** Puts this world's clock and ids in place, with `more` globals; the return puts the engine's back. */
  install(more: Record<string, unknown> = {}): () => void {
    const set = (run: () => void, ms = 0, every?: number) => {
      const id = this.#nextTimer++;
      this.#timers.set(id, { at: this.#now + Math.max(0, ms), run, every });
      return id;
    };
    const clear = (id?: number) => void this.#timers.delete(id ?? 0);
    const undo = [
      put(globalThis, 'setTimeout', (run: () => void, ms?: number) => set(run, ms)),
      put(globalThis, 'setInterval', (run: () => void, ms = 1) => set(run, ms, Math.max(1, ms))),
      put(globalThis, 'clearTimeout', clear),
      put(globalThis, 'clearInterval', clear),
      put(globalThis, 'File', MemoryFile),
      put(Date, 'now', () => this.#now),
      put(crypto, 'randomUUID', () => this.#uuid()),
      ...Object.entries(more).map(([name, value]) => put(globalThis, name, value)),
    ];
    return () => {
      for (const back of undo.reverse()) back();
    };
  }

  #uuid(): string {
    this.#nextId += 1;
    return `00000000-0000-4000-8000-${this.#nextId.toString(16).padStart(12, '0')}`;
  }

  /** Lets every promise run on, and each timer that is due now. */
  async settle(): Promise<void> {
    for (;;) {
      await new Promise<void>((resolve) => void this.#later(() => resolve(), 0));
      if (!this.#fireNext(this.#now)) return;
    }
  }

  /** Moves the clock on by `ms`, stopping at each timer on the way. */
  async advance(ms: number): Promise<void> {
    const end = this.#now + ms;
    while (this.#fireNext(end)) await this.settle();
    this.#now = end;
    await this.settle();
  }

  /** Drops every timer, as an app that is killed does. */
  forget(): void {
    this.#timers.clear();
  }

  #fireNext(until: number): boolean {
    let next: [number, Timer] | undefined;
    for (const entry of this.#timers) {
      if (entry[1].at <= until && (!next || entry[1].at < next[1].at)) next = entry;
    }
    if (!next) return false;
    const [id, timer] = next;
    this.#now = Math.max(this.#now, timer.at);
    if (timer.every === undefined) this.#timers.delete(id);
    else timer.at = this.#now + timer.every;
    timer.run();
    return true;
  }
}

/** Replaces `target[key]`, and returns what puts it back. */
function put(target: object, key: string, value: unknown): () => void {
  const was = Object.getOwnPropertyDescriptor(target, key);
  Object.defineProperty(target, key, { value, configurable: true, writable: true });
  return () => {
    if (was) Object.defineProperty(target, key, was);
    else Reflect.deleteProperty(target, key);
  };
}

/** What the client reads of a `File`. */
export interface FileLike {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly lastModified: number;
  arrayBuffer(): Promise<ArrayBuffer>;
}

/** A file whose bytes are in memory, so reading it waits on nothing but a promise. */
export class MemoryFile implements FileLike {
  readonly name: string;
  readonly type: string;
  readonly size: number;
  readonly lastModified = START;
  #bytes: Uint8Array<ArrayBuffer>;

  constructor(
    parts: (string | ArrayBuffer | Uint8Array)[],
    name: string,
    init?: { type?: string },
  ) {
    const chunks = parts.map((part) =>
      typeof part === 'string' ? new TextEncoder().encode(part) : new Uint8Array(part),
    );
    this.#bytes = joined(chunks);
    this.name = name;
    this.type = init?.type ?? '';
    this.size = this.#bytes.length;
  }

  arrayBuffer(): Promise<ArrayBuffer> {
    return Promise.resolve(this.#bytes.slice().buffer);
  }
}

type Part = { bytes: Uint8Array } | { end: true } | { error: unknown };

/** One request the client made, and the host's side of it. */
export class Request {
  readonly method: string;
  readonly path: string;
  readonly headers: Record<string, string>;
  readonly credentials: string | undefined;
  readonly body: unknown;
  aborted = false;
  /** Whether the host may still send on it. */
  open = true;
  #parts: Part[] = [];
  #wake: () => void = () => {};
  #answered: { resolve: (response: Response) => void; reject: (err: unknown) => void } | null;

  constructor(
    url: string,
    init: RequestInit,
    answered: { resolve: (response: Response) => void; reject: (err: unknown) => void },
  ) {
    this.method = init.method ?? 'GET';
    this.path = url;
    this.headers = Object.fromEntries([...new Headers(init.headers)].sort());
    this.credentials = init.credentials;
    this.body = typeof init.body === 'string' ? JSON.parse(init.body) : undefined;
    this.#answered = answered;
    init.signal?.addEventListener('abort', () => this.#abort(init.signal?.reason));
  }

  #abort(reason: unknown): void {
    if (!this.open) return;
    this.aborted = true;
    // why: What came before the abort and was not read yet is gone, as in a browser.
    this.#parts = [];
    this.#break(reason);
  }

  #break(error: unknown): void {
    this.open = false;
    if (this.#answered) this.#answered.reject(error);
    this.#answered = null;
    this.#push({ error });
  }

  #push(part: Part): void {
    this.#parts.push(part);
    this.#wake();
  }

  /** The request stays open for good, as one of an app that was killed. */
  drop(): void {
    this.open = false;
    this.#answered = null;
  }

  send(answer: Answer): void {
    if (!this.open) throw new Error(`the request to ${this.path} is closed`);
    const broken = answer.fail === undefined ? undefined : new TypeError(answer.fail);
    const chunks = chunksOf(answer);
    if (broken && chunks.length === 0 && answer.status === undefined) {
      this.#break(broken);
      return;
    }
    this.#head(answer);
    for (const bytes of chunks) this.#push({ bytes });
    if (broken) {
      this.#break(broken);
      return;
    }
    if (answer.end || answer.json !== undefined) {
      this.open = false;
      this.#push({ end: true });
    }
  }

  #head(answer: Answer): void {
    if (!this.#answered) return;
    const status = answer.status ?? 200;
    // why: JavaScriptCore has no `Response`; the client reads only these of it.
    const response = {
      ok: status >= 200 && status < 300,
      status,
      headers: new Headers(answer.headers),
      body: { getReader: () => ({ read: () => this.#read(), cancel: () => this.#cancel() }) },
      text: async () => {
        const chunks: Uint8Array[] = [];
        for (let part = await this.#read(); !part.done; part = await this.#read())
          chunks.push(part.value);
        return new TextDecoder().decode(joined(chunks));
      },
    };
    this.#answered.resolve(response as unknown as Response);
    this.#answered = null;
  }

  async #read(): Promise<{ done: true; value?: undefined } | { done: false; value: Uint8Array }> {
    while (this.#parts.length === 0) {
      await new Promise<void>((resolve) => {
        this.#wake = resolve;
      });
    }
    const [part] = this.#parts;
    if ('error' in part) throw part.error;
    if ('end' in part) return { done: true };
    this.#parts.shift();
    return { done: false, value: part.bytes };
  }

  #cancel(): Promise<void> {
    if (this.open) this.aborted = true;
    this.open = false;
    if (!this.#parts.some((part) => 'error' in part)) this.#push({ end: true });
    return Promise.resolve();
  }
}

function chunksOf(answer: Answer): Uint8Array[] {
  const encode = (text: string) => new TextEncoder().encode(text);
  return [
    ...(answer.lines ?? []).map((line) => encode(`${JSON.stringify(line)}\n`)),
    ...(answer.text === undefined ? [] : [encode(answer.text)]),
    ...(answer.bytes === undefined ? [] : [base64ToBytes(answer.bytes)]),
    ...(answer.json === undefined ? [] : [encode(JSON.stringify(answer.json))]),
  ];
}

/** The host: every request of each route in order, and how it answers those the scenario does not. */
export class Host {
  readonly all: { route: string; nth: number; request: Request }[] = [];
  #base: string;
  #answers = new Map<string, Answer>();

  constructor(base: string, answers: Record<string, Answer> = {}) {
    this.#base = base;
    this.answer(answers);
  }

  answer(answers: Record<string, Answer | null>): void {
    for (const [route, answer] of Object.entries(answers)) {
      if (answer) this.#answers.set(route, answer);
      else this.#answers.delete(route);
    }
  }

  readonly fetch: typeof fetch = (url, init = {}) =>
    new Promise<Response>((resolve, reject) => {
      if (init.signal?.aborted) return reject(init.signal.reason);
      const request = new Request(String(url), init, { resolve, reject });
      const route = request.path.slice(this.#base.length + 1) || 'describe';
      this.all.push({ route, nth: this.of(route).length, request });
      const answer = this.#answers.get(route);
      if (answer) request.send(answer);
    });

  /** Every request stays open for good, as those of an app that was killed. */
  drop(): void {
    const drop = (request: Request) => request.drop();
    for (const sent of this.all) drop(sent.request);
  }

  of(route: string): Request[] {
    return this.all.filter((sent) => sent.route === route).map((sent) => sent.request);
  }

  /** The `nth` request of a route, else its last open one. */
  at(route: string, nth?: number): Request {
    const requests = this.of(route);
    const found = nth === undefined ? requests.findLast((r) => r.open) : requests.at(nth);
    if (!found) throw new Error(`the client has no ${nth ?? 'open'} request to ${route}`);
    return found;
  }
}
