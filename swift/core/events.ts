/** @module Events and abort signals, as the DOM standard has them, without a tree. */

import { DOMException } from './exception.ts';

/** Tells what a listener threw. `install.ts` gives it to the host. */
export type Report = (err: unknown) => void;
let report: Report = (err) => {
  throw err;
};
export function reportWith(next: Report): void {
  report = next;
}

export class Event {
  readonly type: string;
  readonly cancelable: boolean;
  readonly bubbles: boolean;
  target: EventTarget | null = null;
  currentTarget: EventTarget | null = null;
  defaultPrevented = false;
  /** Whether a listener asked that no other hears it. */
  halted = false;

  constructor(type: string, init: { bubbles?: boolean; cancelable?: boolean } = {}) {
    this.type = String(type);
    this.bubbles = Boolean(init?.bubbles);
    this.cancelable = Boolean(init?.cancelable);
  }

  preventDefault(): void {
    if (this.cancelable) this.defaultPrevented = true;
  }

  stopPropagation(): void {}

  stopImmediatePropagation(): void {
    this.halted = true;
  }
}

/** An event with more fields, as a message or a close has. */
export function eventWith<Fields extends object>(type: string, fields: Fields): Event & Fields {
  return Object.assign(new Event(type), fields);
}

export type Callback = ((event: Event) => unknown) | { handleEvent(event: Event): unknown };
export type ListenerOptions = boolean | { capture?: boolean; once?: boolean; signal?: AbortSignal };
type Listener = {
  type: string;
  callback: Callback;
  capture: boolean;
  once: boolean;
  gone: boolean;
};

const captures = (options: ListenerOptions | undefined) =>
  typeof options === 'object' ? Boolean(options?.capture) : Boolean(options);

export class EventTarget {
  #listeners: Listener[] = [];

  addEventListener(type: string, callback: Callback | null, options?: ListenerOptions): void {
    const capture = captures(options);
    const { once = false, signal } = typeof options === 'object' ? (options ?? {}) : {};
    if (!callback || signal?.aborted || this.#find(type, callback, capture)) return;
    this.#listeners.push({ type, callback, capture, once: Boolean(once), gone: false });
    signal?.addEventListener('abort', () => this.removeEventListener(type, callback, options), {
      once: true,
    });
  }

  removeEventListener(type: string, callback: Callback | null, options?: ListenerOptions): void {
    const found = callback && this.#find(type, callback, captures(options));
    if (found) this.#drop(found);
  }

  #find(type: string, callback: Callback, capture: boolean): Listener | undefined {
    return this.#listeners.find(
      (one) => one.type === type && one.callback === callback && one.capture === capture,
    );
  }

  #drop(listener: Listener): void {
    listener.gone = true;
    this.#listeners = this.#listeners.filter((one) => one !== listener);
  }

  dispatchEvent(event: Event): boolean {
    event.target = this;
    event.currentTarget = this;
    const heard = this.#listeners.filter(({ type }) => type === event.type);
    // why: A target hears its capturing listeners before the others.
    for (const listener of [
      ...heard.filter((l) => l.capture),
      ...heard.filter((l) => !l.capture),
    ]) {
      if (listener.gone) continue;
      if (listener.once) this.#drop(listener);
      const { callback } = listener;
      try {
        if (typeof callback === 'function') callback.call(this, event);
        else callback.handleEvent(event);
      } catch (err) {
        report(err);
      }
      if (event.halted) break;
    }
    event.currentTarget = null;
    return !event.defaultPrevented;
  }
}

/** Keeps the handler of an `on…` property in line with the other listeners. */
export class Handler {
  readonly #target: EventTarget;
  readonly #type: string;
  #handler: ((event: Event) => unknown) | null = null;
  readonly #run = (event: Event) => this.#handler?.call(this.#target, event);

  constructor(target: EventTarget, type: string) {
    this.#target = target;
    this.#type = type;
  }

  get(): ((event: Event) => unknown) | null {
    return this.#handler;
  }

  set(handler: unknown): void {
    const next = typeof handler === 'function' ? (handler as (event: Event) => unknown) : null;
    // invariant: A handler keeps its place when another replaces it, and loses it when set to null.
    if (next && !this.#handler) this.#target.addEventListener(this.#type, this.#run);
    if (!next) this.#target.removeEventListener(this.#type, this.#run);
    this.#handler = next;
  }
}

/** The right to make and to end a signal, which only this module has. */
const INNER = Symbol('inner');

/** Waits before `AbortSignal.timeout` gives up. `install.ts` gives the engine's timer. */
let after: (ms: number, run: () => void) => void = (ms, run) => void setTimeout(run, ms);
export function waitWith(next: typeof after): void {
  after = next;
}

export class AbortSignal extends EventTarget {
  #aborted = false;
  #reason: unknown;
  #dependents: AbortSignal[] = [];
  readonly #onabort = new Handler(this, 'abort');

  constructor(key?: symbol) {
    super();
    if (key !== INNER) throw new TypeError('Illegal constructor');
  }

  get aborted(): boolean {
    return this.#aborted;
  }

  get reason(): unknown {
    return this.#reason;
  }

  get onabort(): ((event: Event) => unknown) | null {
    return this.#onabort.get();
  }

  set onabort(handler: unknown) {
    this.#onabort.set(handler);
  }

  throwIfAborted(): void {
    if (this.#aborted) throw this.#reason;
  }

  /** Aborts it, once. Only a controller, a timeout or a signal it follows can. */
  end(key: symbol, reason: unknown): void {
    if (key !== INNER) throw new TypeError('Illegal invocation');
    if (this.#aborted) return;
    const ended = [this, ...this.#dependents].filter((signal) => !signal.#aborted);
    // invariant: Every signal that follows this one is aborted before any listener hears of it.
    for (const signal of ended) {
      signal.#aborted = true;
      signal.#reason = reason;
    }
    for (const signal of ended) signal.dispatchEvent(new Event('abort'));
  }

  static abort(reason?: unknown): AbortSignal {
    const signal = new AbortSignal(INNER);
    signal.end(INNER, reason === undefined ? aborted() : reason);
    return signal;
  }

  static timeout(ms: number): AbortSignal {
    const signal = new AbortSignal(INNER);
    after(ms, () => signal.end(INNER, new DOMException('Signal timed out.', 'TimeoutError')));
    return signal;
  }

  static any(signals: Iterable<AbortSignal>): AbortSignal {
    const all = [...signals];
    const signal = new AbortSignal(INNER);
    const over = all.find((one) => one.aborted);
    if (over) signal.end(INNER, over.reason);
    else for (const one of new Set(all)) one.#follow(signal);
    return signal;
  }

  #sources: AbortSignal[] = [];

  /** `dependent` ends when this does. It follows what this one follows, so one abort tells all in order. */
  #follow(dependent: AbortSignal): void {
    for (const source of this.#sources.length ? this.#sources : [this]) {
      if (dependent.#sources.includes(source)) continue;
      source.#dependents.push(dependent);
      dependent.#sources.push(source);
    }
  }
}

function aborted(): DOMException {
  return new DOMException('The signal has been aborted', 'AbortError');
}

export class AbortController {
  readonly #signal = new AbortSignal(INNER);

  get signal(): AbortSignal {
    return this.#signal;
  }

  abort(reason?: unknown): void {
    this.#signal.end(INNER, reason === undefined ? aborted() : reason);
  }
}
