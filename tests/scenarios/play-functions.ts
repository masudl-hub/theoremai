/**
 * Plays a scenario of plain functions: each call with its arguments, and what it returned, threw,
 * told and sent. It uses nothing of Deno.
 *
 * @module
 */

import { liveCaptionLines } from '../../react/src/client/live/live-captions.ts';
import { backgroundJobs } from '../../react/src/client/transcript-groups.ts';
import {
  type ErrorCopies,
  type ErrorKind,
  TheoremError,
} from '../../src/guardrails/theorem-error.ts';
import { base64ToBytes, TURN_EVENT_SCHEMAS } from '../../src/kernel/mod.ts';
import * as client from '../../web/src/client/index.ts';
import type { FunctionCall, FunctionScenario, FunctionTrace } from './format.ts';
import { type Fields, isFields, valueAt } from './match.ts';
import { errorFields, type Interfaces, requestFields } from './play-chat.ts';
import { Host, MemoryFile, World } from './world.ts';

/** The kinds of line a stream may hold, by the name a scenario gives. */
const LINES: Fields = { turn: TURN_EVENT_SCHEMAS, chat: client.CHAT_LINES };

/** Everything the client exports, and what the React package exports of the shared core. */
export const EXPORTS: Fields = { ...client, backgroundJobs, liveCaptionLines };

/** Plays `scenario`, and gives what each of its calls did. */
export async function playFunctions(
  scenario: FunctionScenario,
  interfaces: Interfaces,
): Promise<FunctionTrace[]> {
  const world = new World();
  const player = new FunctionPlayer(scenario, interfaces, world);
  const restore = world.install({
    console: { ...console, warn: (said: unknown) => player.warned(said) },
    // why: Work that yields each few milliseconds yields after each step here, on every machine.
    performance: { now: () => player.tick() },
  });
  try {
    const trace: FunctionTrace[] = [];
    for (const call of scenario.calls) trace.push(await player.play(call));
    return trace;
  } finally {
    world.forget();
    restore();
  }
}

class FunctionPlayer {
  #world: World;
  #host: Host;
  #interfaces: Interfaces;
  #kept: Fields = {};
  #told: Fields[] = [];
  #sent = 0;
  #ticks = 0;
  #marks: Record<string, (operand: unknown) => unknown>;

  constructor(scenario: FunctionScenario, interfaces: Interfaces, world: World) {
    this.#world = world;
    this.#interfaces = interfaces;
    this.#host = new Host(scenario.endpoint ?? '/api/theorem', scenario.answers);
    const { fetch } = this.#host;
    this.#marks = {
      $file: (file) => memoryFile(file),
      $float32: (samples) => new Float32Array(samples as number[]),
      $bytes: (bytes) => base64ToBytes(String(bytes)),
      $number: (name) => Number(name),
      $undefined: () => undefined,
      $iface: (name) => this.#interfaces[String(name)],
      $kept: (path) => valueAt(this.#kept, String(path)),
      $error: (said) => thrown(said as Fields),
      $aborted: () => AbortSignal.abort(),
      $fetch: () => fetch,
      $lines: (name) => LINES[String(name)],
      $response: (body) => new Response(String(body)),
      $told: (name) => (value: unknown) =>
        void this.#told.push({ [String(name)]: plain(value) ?? null }),
      // why: `nameOf` gets a key and the words for it; the app names some keys and leaves the rest.
      $tools: (tools) => (name: string) => (tools as Fields)[name],
      $names: (names) => (key: string, words: string) => (names as Fields)[key] ?? words,
    };
  }

  warned(said: unknown): void {
    this.#told.push({ warned: plain(said) });
  }

  tick(): number {
    this.#ticks += 1000;
    return this.#ticks;
  }

  async play({ call, on, args = [], as }: FunctionCall): Promise<FunctionTrace> {
    const target = on === undefined ? EXPORTS : valueAt(this.#kept, on);
    const found = target instanceof Object ? Reflect.get(target, call) : undefined;
    if (found === undefined) throw new Error(`${on ?? 'the client'} has no ${call}`);
    if (typeof found !== 'function') return { returns: plain(found) };
    const values = args.map((arg) => this.#value(arg));
    let result: FunctionTrace = {};
    try {
      const made: unknown = found.apply(on === undefined ? undefined : target, values);
      const value = await this.#settled(made);
      if (as) this.#kept[as] = value;
      const said = plain(value);
      result = said === undefined ? {} : { returns: said };
    } catch (err) {
      result = { throws: plain(saidOf(err)) };
    }
    const told = this.#told.splice(0);
    const sent = this.#host.all.slice(this.#sent).map(({ route, request }) => ({
      route,
      ...requestFields(request),
    }));
    this.#sent = this.#host.all.length;
    return JSON.parse(
      JSON.stringify({
        ...result,
        ...(told.length ? { told } : {}),
        ...(sent.length ? { sent } : {}),
      }),
    );
  }

  /** The value a call gives, with the world run on until a promise of one settles. */
  async #settled(made: unknown): Promise<unknown> {
    if (!(made instanceof Promise)) return made;
    let over = false;
    const done = made.finally(() => {
      over = true;
    });
    done.catch(() => {});
    await this.#world.settle();
    if (!over) throw new Error('the call still waits');
    return done;
  }

  #value(arg: unknown): unknown {
    if (Array.isArray(arg)) return arg.map((item) => this.#value(item));
    if (!isFields(arg)) return arg;
    const [key, ...others] = Object.keys(arg);
    const mark = others.length === 0 && key !== undefined ? this.#marks[key] : undefined;
    if (mark && key !== undefined) return mark(arg[key]);
    return Object.fromEntries(Object.entries(arg).map(([name, item]) => [name, this.#value(item)]));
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
function saidOf(err: unknown): Fields {
  const said = errorFields(err);
  return said.name === undefined || said.kind !== undefined ? said : { name: said.name };
}

/** `value` as JSON has it. A number JSON cannot write is written as its name. */
function plain(value: unknown): unknown {
  if (typeof value === 'number' && (!Number.isFinite(value) || Object.is(value, -0)))
    return { $number: Object.is(value, -0) ? '-0' : String(value) };
  if (value instanceof Date)
    return { $date: Number.isNaN(value.getTime()) ? null : value.toISOString() };
  if (value instanceof MemoryFile) return { name: value.name, type: value.type, size: value.size };
  if (value instanceof Error) return { $error: plain(saidOf(value)) };
  if (ArrayBuffer.isView(value) && !(value instanceof DataView))
    return Array.from(value as unknown as ArrayLike<number>, plain);
  if (Array.isArray(value)) return value.map((item) => plain(item) ?? null);
  if (typeof value === 'function') return undefined;
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, item]) => key !== 'errorStack' && plain(item) !== undefined)
      .map(([key, item]) => [key, plain(item)]),
  );
}
