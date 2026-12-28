/**
 * Gives the engine what the client core needs of a browser, over one `TheoremHost`. Each global is
 * replaced even where the engine has its own, so every version of the system runs the same code.
 *
 * @module
 */

import { Blob, File } from './blob.ts';
import { atob, btoa, TextDecoder, TextEncoder } from './bytes.ts';
import { noCopyOf, structuredClone } from './clone.ts';
import {
  AbortController,
  AbortSignal,
  Event,
  EventTarget,
  reportWith,
  waitWith,
} from './events.ts';
import { DOMException, errorText } from './exception.ts';
import { fetchOver } from './fetch.ts';
import type { TheoremHost } from './host.ts';
import { Headers, Response } from './http.ts';
import { socketsOver } from './socket.ts';
import { soundOver } from './sound.ts';
import { ReadableStream } from './streams.ts';
import { Timers } from './timers.ts';
import { URL, URLSearchParams } from './url.ts';

/** How long a frame of the screen takes. */
const FRAME_MS = 16;

function said(value: unknown): string {
  if (typeof value === 'string') return value;
  if (value instanceof Error) return errorText(value);
  try {
    return JSON.stringify(value) ?? String(value);
  } catch {
    // why: A value that holds itself, or a big integer, has no JSON.
    return String(value);
  }
}

function consoleOver(host: TheoremHost) {
  const at =
    (level: 'debug' | 'info' | 'warn' | 'error') =>
    (...values: unknown[]) =>
      host.log(level, values.map(said).join(' '));
  return {
    debug: at('debug'),
    log: at('info'),
    info: at('info'),
    warn: at('warn'),
    error: at('error'),
  };
}

function cryptoOver(host: TheoremHost) {
  const random = (count: number) => new Uint8Array(host.randomBytes(count));
  return {
    getRandomValues<View extends ArrayBufferView>(view: View): View {
      if (view.byteLength > 65536) {
        throw new DOMException('More than 65536 random bytes at once', 'QuotaExceededError');
      }
      new Uint8Array(view.buffer, view.byteOffset, view.byteLength).set(random(view.byteLength));
      return view;
    },
    randomUUID(): string {
      const bytes = random(16);
      // why: These bits say that the id is version 4, made at random (RFC 9562).
      bytes[6] = (bytes[6] & 0x0f) | 0x40;
      bytes[8] = (bytes[8] & 0x3f) | 0x80;
      const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      return hex.replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
    },
  };
}

export function install(host: TheoremHost, into: object = globalThis): void {
  const report = (err: unknown) => host.uncaught(errorText(err));
  const timers = new Timers(host, report);
  const { AudioContext, AudioWorkletNode, getUserMedia } = soundOver(
    host,
    (run) => void timers.setTimeout(run),
  );
  reportWith(report);
  waitWith((ms, run) => void timers.setTimeout(run, ms));
  noCopyOf(AbortController, EventTarget, Event, Headers, ReadableStream, Response);
  noCopyOf(URL, URLSearchParams, TextDecoder, TextEncoder);

  const began = host.now();
  const globals: Record<string, unknown> = {
    self: into,
    AbortController,
    AbortSignal,
    AudioContext,
    AudioWorkletNode,
    Blob,
    DOMException,
    Event,
    EventTarget,
    File,
    Headers,
    ReadableStream,
    Response,
    TextDecoder,
    TextEncoder,
    URL,
    URLSearchParams,
    WebSocket: socketsOver(host),
    atob,
    btoa,
    clearInterval: timers.clear,
    clearTimeout: timers.clear,
    console: consoleOver(host),
    crypto: cryptoOver(host),
    fetch: fetchOver(host),
    location: new URL(host.baseUrl),
    navigator: { mediaDevices: { getUserMedia } },
    performance: { timeOrigin: Date.now(), now: () => host.now() - began },
    queueMicrotask: (run: () => void) => void Promise.resolve().then(run).catch(report),
    // why: Read when called, so a test's clock moves the frames too.
    requestAnimationFrame: (run: (time: number) => void) =>
      globalThis.setTimeout(() => run(host.now() - began), FRAME_MS),
    cancelAnimationFrame: (id: number) => globalThis.clearTimeout(id),
    setInterval: timers.setInterval,
    setTimeout: timers.setTimeout,
    structuredClone,
  };
  for (const [name, value] of Object.entries(globals)) {
    Object.defineProperty(into, name, { value, configurable: true, writable: true });
  }
}
