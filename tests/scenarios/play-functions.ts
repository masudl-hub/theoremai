/**
 * Plays a scenario of plain functions: each call with its arguments, and what it returned, threw,
 * told and sent. It uses nothing of Deno.
 *
 * @module
 */

import type { FunctionCall, FunctionScenario, FunctionTrace } from './format.ts';
import { requestFields } from './journal.ts';
import { type Fields, valueAt } from './match.ts';
import type { Interfaces } from './play-chat.ts';
import { EXPORTS, plain, saidOf, Values } from './values.ts';
import { Host, World } from './world.ts';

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
  #kept: Fields = {};
  #told: Fields[] = [];
  #sent = 0;
  #ticks = 0;
  #values: Values;

  constructor(scenario: FunctionScenario, interfaces: Interfaces, world: World) {
    this.#world = world;
    this.#host = new Host(scenario.endpoint ?? '/api/theorem', scenario.answers);
    this.#values = new Values({
      interfaces,
      fetch: this.#host.fetch,
      seen: () => this.#kept,
      told: (said) => void this.#told.push(said),
    });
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
    const values = args.map((arg) => this.#values.read(arg));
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
}
