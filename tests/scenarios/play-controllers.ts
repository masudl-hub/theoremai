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
import { type Fields, isFields, mismatches, valueAt } from './match.ts';
import { errorFields, type Interfaces, type Played, requestFields } from './play-chat.ts';
import { EXPORTS, plain, Values } from './values.ts';
import { Host, type Request, World } from './world.ts';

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
  const failures: string[] = [];
  const trace: StepTrace[] = [];
  try {
    player.make(scenario.make);
    await world.settle();
    trace.push(player.changes());
    for (const [at, step] of scenario.steps.entries()) {
      try {
        failures.push(...(await player.play(step)).map((failure) => `step ${at}: ${failure}`));
      } catch (err) {
        failures.push(`step ${at}: ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
      trace.push('expect' in step ? {} : player.changes());
    }
    failures.push(...player.unexpected);
  } finally {
    world.forget();
    restore();
  }
  return { failures, trace };
}

type Act = Extract<ControllerStep, { do: string }>;
type Followed = { getState?: () => unknown; subscribe: (listener: () => void) => () => void };

class ControllerPlayer {
  readonly unexpected: string[] = [];
  #world: World;
  #host: Host;
  #values: Values;
  #made: Fields = {};
  #last = '';
  #leave: (() => void)[] = [];
  #told: Fields[] = [];
  #results: Fields = {};
  #heard = 0;
  #seen = {
    state: {} as Fields,
    sent: 0,
    told: 0,
    heard: 0,
    results: new Set<string>(),
    aborted: new Set<Request>(),
  };

  constructor(scenario: ControllerScenario, interfaces: Interfaces, world: World) {
    this.#world = world;
    this.#host = new Host(scenario.endpoint ?? '/api/theorem', scenario.answers);
    this.#values = new Values({
      interfaces,
      fetch: this.#host.fetch,
      seen: () => ({ ...this.#made, state: this.#target().getState?.() }),
      told: (said) => this.tell(said),
    });
  }

  tell(said: Fields): void {
    this.#told.push(said);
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

  #act({ do: name, on, args = [], as }: Act): void {
    this.#call(name, on, args).then(
      (value) => {
        if (as) this.#results[as] = { value: plain(value) ?? null };
      },
      (err) => {
        const said = plain(errorFields(err));
        if (as) this.#results[as] = { failed: said };
        else this.unexpected.push(`${name} failed: ${JSON.stringify(said)}`);
      },
    );
  }

  /** Calls the controller at once, as an app does, so what it throws or returns is told by the promise. */
  #call(name: string, on: string | undefined, args: unknown[]): Promise<unknown> {
    try {
      const target = on === undefined ? this.#target() : this.#made[on];
      if (name === 'subscribe') {
        this.#leave.push(
          (target as Followed).subscribe(() => {
            this.#heard += 1;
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
    const sent: Record<string, unknown[]> = {};
    for (const { route, request } of this.#host.all) {
      sent[route] = [
        ...(sent[route] ?? []),
        { ...requestFields(request), aborted: request.aborted },
      ];
    }
    const told: Record<string, unknown[]> = {};
    for (const [name, value] of this.#told.flatMap((one) => Object.entries(one))) {
      told[name] = [...(told[name] ?? []), value];
    }
    return { state: this.#state(), sent, told, results: this.#results, heard: this.#heard };
  }

  #state(): Fields {
    return plain(this.#target().getState?.()) as Fields;
  }

  /** What changed since the last call. */
  changes(): StepTrace {
    const seen = this.#seen;
    const state = this.#state();
    const changed = Object.entries(state).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(seen.state[key]),
    );
    const gone = Object.keys(seen.state).filter((key) => !(key in state));
    const sent = this.#host.all
      .slice(seen.sent)
      .map(({ route, request }) => ({ route, ...requestFields(request) }));
    const aborted = this.#host.all.filter((s) => s.request.aborted && !seen.aborted.has(s.request));
    const told = this.#told.slice(seen.told);
    const results = Object.entries(this.#results).filter(([key]) => !seen.results.has(key));
    const heard = this.#heard - seen.heard;
    this.#seen = {
      state,
      sent: this.#host.all.length,
      told: this.#told.length,
      heard: this.#heard,
      results: new Set([...seen.results, ...results.map(([key]) => key)]),
      aborted: new Set([...seen.aborted, ...aborted.map((s) => s.request)]),
    };
    return structuredClone({
      ...(changed.length ? { state: Object.fromEntries(changed) } : {}),
      ...(gone.length ? { gone } : {}),
      ...(sent.length ? { sent } : {}),
      ...(aborted.length ? { aborted: aborted.map((s) => `${s.route}.${s.nth}`) } : {}),
      ...(told.length ? { told } : {}),
      ...(results.length ? { results: Object.fromEntries(results) } : {}),
      ...(heard ? { heard } : {}),
    });
  }
}
