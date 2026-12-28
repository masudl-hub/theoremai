/**
 * The values a scenario writes as data and the client takes as itself: a file, a host's error, the
 * scenario's own host. And the way back: what the client gives, as JSON has it. It uses nothing of
 * Deno.
 *
 * @module
 */

import {
  type ErrorCopies,
  type ErrorKind,
  TheoremError,
} from '../../src/guardrails/theorem-error.ts';
import { base64ToBytes, TURN_EVENT_SCHEMAS } from '../../src/kernel/mod.ts';
import * as client from '../../web/src/client/index.ts';
import { errorFields } from './journal.ts';
import { type Fields, isFields, valueAt } from './match.ts';
import { type Interfaces, pageToolsOf } from './play-chat.ts';
import { MemoryFile } from './world.ts';

/** The kinds of line a stream may hold, by the name a scenario gives. */
const LINES: Fields = { turn: TURN_EVENT_SCHEMAS, chat: client.CHAT_LINES };

/** Everything the client exports. */
export const EXPORTS: Fields = { ...client };

/** What the marks of one scenario read from. */
export type Source = {
  interfaces: Interfaces;
  fetch: typeof fetch;
  /** What `$kept` finds its path in. */
  seen: () => Fields;
  /** What `$told` tells. */
  told: (said: Fields) => void;
};

/** Reads the marks in a scenario's arguments; `format.ts` lists them. */
export class Values {
  readonly #marks: Record<string, (operand: unknown) => unknown>;

  constructor({ interfaces, fetch, seen, told }: Source) {
    this.#marks = {
      $file: (file) => memoryFile(file),
      $float32: (samples) => new Float32Array(samples as number[]),
      $bytes: (bytes) => base64ToBytes(String(bytes)),
      $set: (items) => new Set(items as string[]),
      $field: (name) => (of: unknown) => valueAt(of, String(name)),
      $number: (name) => Number(name),
      $undefined: () => undefined,
      $iface: (name) => interfaces[String(name)],
      $kept: (path) => valueAt(seen(), String(path)),
      $error: (said) => thrown(said as Fields),
      $aborted: () => AbortSignal.abort(),
      $fetch: () => fetch,
      $lines: (name) => LINES[String(name)],
      $response: (body) => new Response(String(body)),
      $told: (name) => (value: unknown) => void told({ [String(name)]: plain(value) ?? null }),
      // why: `nameOf` gets a key and the words for it; the app names some keys and leaves the rest.
      $tools: (tools) => (name: string) => (tools as Fields)[name],
      /** Finds a value the client works out from others: `{ fn, args, at? }`. */
      $call: (made) => {
        const { fn, args, at } = made as { fn: string; args?: unknown[]; at?: string };
        const value = (EXPORTS[fn] as (...args: unknown[]) => unknown)(
          ...(args ?? []).map((arg) => this.read(arg)),
        );
        return at === undefined ? value : valueAt(value, at);
      },
      $pageTools: (tools) =>
        pageToolsOf(tools as Parameters<typeof pageToolsOf>[0], (name, value) =>
          told({ [name]: plain(value) ?? null }),
        ),
      $names: (names) => (key: string, words: string) => (names as Fields)[key] ?? words,
    };
  }

  /** `arg` with each mark in it read. */
  read(arg: unknown): unknown {
    if (Array.isArray(arg)) return arg.map((item) => this.read(item));
    if (!isFields(arg)) return arg;
    const [key, ...others] = Object.keys(arg);
    const mark = others.length === 0 && key !== undefined && Object.hasOwn(this.#marks, key);
    if (mark) return this.#marks[key]?.(arg[key]);
    return Object.fromEntries(Object.entries(arg).map(([name, item]) => [name, this.read(item)]));
  }
}

function memoryFile(file: unknown): unknown {
  const { name, type, text, bytes } = file as Record<string, string | undefined>;
  return new MemoryFile([bytes === undefined ? (text ?? '') : base64ToBytes(bytes)], name ?? '', {
    type,
  });
}

/** An error as the host sent it (`from: 'host'`), as the kernel threw it (a `kind`), or as the engine did. */
function thrown({ from, kind, publicMessage, message, name, copy }: Fields): Error {
  if (from === 'host') {
    return client.hostError(
      { error: publicMessage, errorKind: kind } as Parameters<typeof client.hostError>[0],
      'internal',
    );
  }
  if (kind !== undefined) {
    return new TheoremError(kind as ErrorKind, String(message), { copy: copy as ErrorCopies });
  }
  const err = name === 'TypeError' ? new TypeError(String(message)) : new Error(String(message));
  if (name) err.name = String(name);
  return err;
}

/** What an error says. Each engine words its own, which have no `kind`, in its own way. */
export function saidOf(err: unknown): Fields {
  const said = errorFields(err);
  return said.name === undefined || said.kind !== undefined ? said : { name: said.name };
}

/** `value` as JSON has it. A number JSON cannot write is written as its name. */
export function plain(value: unknown): unknown {
  if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0)))
    return { $number: Object.is(value, -0) ? '-0' : String(value) };
  if (value instanceof Date)
    return { $date: Number.isNaN(value.getTime()) ? null : value.toISOString() };
  if (value instanceof MemoryFile) return { name: value.name, type: value.type, size: value.size };
  if (value instanceof Error) return { $error: plain(saidOf(value)) };
  if (ArrayBuffer.isView(value) && !(value instanceof DataView))
    return Array.from(value as unknown as ArrayLike<number>, plain);
  if (Array.isArray(value)) return value.map((item) => plain(item) ?? null);
  if (value instanceof Set) return { $set: [...value].map((item) => plain(item) ?? null) };
  if (typeof value === 'function') return undefined;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key]) => key !== 'errorStack')
      .map(([key, item]) => [key, plain(item)])
      .filter(([, item]) => item !== undefined),
  );
}
