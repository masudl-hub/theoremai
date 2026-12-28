/**
 * Plays a scenario of one controller: what is made, what a person and the host then do, and what
 * the state says after each step. It uses nothing of Deno.
 *
 * @module
 */

import type {
  Answer,
  ControllerScenario,
  ControllerStep,
  FunctionCall,
  StepTrace,
} from './format.ts';
import { Journal, type Played, playSteps, requestFields } from './journal.ts';
import { type Fields, isFields, mismatches, valueAt } from './match.ts';
import type { Interfaces } from './play-chat.ts';
import { EXPORTS, plain, Values } from './values.ts';
import { Host, World } from './world.ts';

/** Plays `scenario`; `failures` says each way it did not go as written, and `trace` all it did. */
export async function playControllers(
  scenario: ControllerScenario,
  interfaces: Interfaces,
): Promise<Played> {
  const world = new World();
  const player = new ControllerPlayer(scenario, interfaces, world);
  const restore = world.install({
    console: { ...console, warn: (said: unknown) => player.tell({ warned: plain(said) }) },
    performance: { now: () => Date.now() },
  });
  try {
    player.make(scenario.make);
    await world.settle();
    return await playSteps(player, scenario.steps);
  } finally {
    world.forget();
    restore();
  }
}

type Act = Extract<ControllerStep, { do: string }>;
type Followed = { getState?: () => unknown; subscribe: (listener: () => void) => () => void };

class ControllerPlayer {
  #world: World;
  #host: Host;
  #values: Values;
  #made: Fields = {};
  #last = '';
  #leave: (() => void)[] = [];
  readonly journal: Journal;

  constructor(scenario: ControllerScenario, interfaces: Interfaces, world: World) {
    this.#world = world;
    this.#host = new Host(scenario.endpoint ?? '/api/theorem', scenario.answers);
    this.journal = new Journal(this.#host);
    this.#values = new Values({
      interfaces,
      fetch: this.#host.fetch,
      seen: () => ({ ...this.#made, state: this.#target().getState?.() }),
      told: (said) => this.tell(said),
    });
  }

  tell(said: Fields): void {
    this.journal.told.push(said);
  }

  make(calls: readonly (FunctionCall & { as: string })[]): void {
    for (const { call, on, args = [], as } of calls) {
      const target = on === undefined ? EXPORTS : valueAt(this.#made, on);
      const found = target instanceof Object ? Reflect.get(target, call) : undefined;
      if (typeof found !== 'function') throw new Error(`${on ?? 'the client'} has no ${call}`);
      const kept = args.map((arg) => this.#values.read(arg));
      this.#made[as] = found.apply(on === undefined ? undefined : target, kept);
      this.#last = as;
    }
  }

  #target(): Followed {
    return this.#made[this.#last] as Followed;
  }

  async play(step: ControllerStep): Promise<string[]> {
    if ('expect' in step) {
      const root = this.#root();
      return mismatches(step.expect, root, root);
    }
    if ('clock' in step) {
      await this.#world.advance(step.clock);
      return [];
    }
    if ('do' in step) this.#act(step);
    else if ('together' in step) for (const act of step.together) this.#act(act);
    else if ('answers' in step) this.#host.answer(step.answers);
    else this.#host.at(step.host, step.nth).send(step as Answer);
    await this.#world.settle();
    return [];
  }

  #act(act: Act): void {
    this.journal.keep(act, this.#call(act.do, act.on, act.args ?? []), plain);
  }

  /** Calls the controller at once, as an app does, so what it throws or returns is told by the promise. */
  #call(name: string, on: string | undefined, args: unknown[]): Promise<unknown> {
    try {
      const target = on === undefined ? this.#target() : this.#made[on];
      if (name === 'subscribe') {
        this.#leave.push(
          (target as Followed).subscribe(() => {
            this.journal.heard += 1;
          }),
        );
        return Promise.resolve();
      }
      if (name === 'unsubscribe') return Promise.resolve(this.#leave.shift()?.());
      const [owner, key] = this.#owner(target, name);
      const found = Reflect.get(owner, key);
      if (typeof found !== 'function') throw new Error(`the controller has no ${name}`);
      return Promise.resolve(
        found.apply(
          owner,
          args.map((arg) => this.#values.read(arg)),
        ),
      );
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /** What holds the function at the path `name`: the controller, else its state. */
  #owner(target: unknown, name: string): [object, string] {
    const [key = '', ...path] = name.split('.').reverse();
    if (path.length === 0) return [target as object, key];
    const owner = valueAt(this.#target().getState?.(), path.reverse().join('.'));
    if (!isFields(owner)) throw new Error(`the state has no ${name}`);
    return [owner, key];
  }

  #root() {
    const sent = this.journal.sentByRoute((request) => ({
      ...requestFields(request),
      aborted: request.aborted,
    }));
    return {
      state: this.#state(),
      sent,
      told: this.journal.toldByName(),
      results: this.journal.results,
      heard: this.journal.heard,
    };
  }

  #state(): Fields {
    return plain(this.#target().getState?.()) as Fields;
  }

  changes(): StepTrace {
    return this.journal.changes(this.#state());
  }
}
