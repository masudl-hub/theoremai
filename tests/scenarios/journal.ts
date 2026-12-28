/**
 * What a chat or a controller scenario did: the requests it sent, what the app was told, what its
 * calls gave, and what changed at each step. It uses nothing of Deno.
 *
 * @module
 */

import type { StepTrace } from './format.ts';
import type { Fields } from './match.ts';
import type { Host, Request } from './world.ts';

export type Played = { failures: string[]; trace: StepTrace[] };

export interface Player<Step> {
  readonly journal: Journal;
  /** Plays one step and lets all it starts run; each way an `expect` does not hold. */
  play(step: Step): Promise<string[]>;
  changes(): StepTrace;
}

/** Plays `steps` in order, up to one that throws. */
export async function playSteps<Step extends object>(
  player: Player<Step>,
  steps: readonly Step[],
): Promise<Played> {
  const failures: string[] = [];
  const trace: StepTrace[] = [player.changes()];
  for (const [at, step] of steps.entries()) {
    try {
      failures.push(...(await player.play(step)).map((failure) => `step ${at}: ${failure}`));
    } catch (err) {
      failures.push(`step ${at}: ${err instanceof Error ? err.message : String(err)}`);
      break;
    }
    // why: An `expect` changes nothing; its place keeps the trace in line with the steps.
    trace.push('expect' in step ? {} : player.changes());
  }
  return { failures: [...failures, ...player.journal.unexpected], trace };
}

export class Journal {
  /** Failures of calls no step keeps the result of. */
  readonly unexpected: string[] = [];
  /** What the app's callbacks were told, each as `{ [callback]: value }`. */
  readonly told: Fields[] = [];
  /** By the `as` of its step; `undefined` while the call is pending. */
  readonly results: Fields = {};
  /** How many times the listeners were called. */
  heard = 0;
  #host: Host;
  /** What the last trace saw. */
  #seen = {
    state: {} as Fields,
    sent: 0,
    told: 0,
    heard: 0,
    results: new Set<string>(),
    aborted: new Set<Request>(),
  };

  constructor(host: Host) {
    this.#host = host;
  }

  /** Keeps what the call `name` gives under `as`, as `plain` writes it. */
  keep(
    { do: name, as }: { do: string; as?: string },
    call: Promise<unknown>,
    plain: (value: unknown) => unknown,
  ): void {
    if (as) this.results[as] = undefined;
    call.then(
      (value) => {
        if (as) this.results[as] = { value: plain(value) ?? null };
      },
      (err) => {
        const said = plain(errorFields(err));
        if (as) this.results[as] = { failed: said };
        else this.unexpected.push(`${name} failed: ${JSON.stringify(said)}`);
      },
    );
  }

  /** What was told since the start, in order, by callback. */
  toldByName(): Record<string, unknown[]> {
    return grouped(this.told.flatMap((one) => Object.entries(one)));
  }

  /** The requests of each route since the start, in order, each as `read` gives it. */
  sentByRoute(read: (request: Request) => Fields): Record<string, unknown[]> {
    return grouped(this.#host.all.map(({ route, request }) => [route, read(request)]));
  }

  /** What changed since the last call. */
  changes(state: Fields, again: readonly string[] = []): StepTrace {
    const seen = this.#seen;
    const changed = Object.entries(state).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(seen.state[key]),
    );
    const gone = Object.keys(seen.state).filter((key) => !(key in state));
    const sent = this.#host.all
      .slice(seen.sent)
      .map(({ route, request }) => ({ route, ...requestFields(request) }));
    const aborted = this.#host.all.filter((s) => s.request.aborted && !seen.aborted.has(s.request));
    const told = this.told.slice(seen.told);
    const results = Object.entries(this.results).filter(
      ([key, value]) => value !== undefined && !seen.results.has(key),
    );
    const heard = this.heard - seen.heard;
    this.#seen = {
      state,
      sent: this.#host.all.length,
      told: this.told.length,
      heard: this.heard,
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
      ...(again.length ? { again: [...again] } : {}),
      ...(heard ? { heard } : {}),
    });
  }
}

function grouped(entries: readonly (readonly [string, unknown])[]): Record<string, unknown[]> {
  const groups: Record<string, unknown[]> = {};
  for (const [name, value] of entries) groups[name] = [...(groups[name] ?? []), value];
  return groups;
}

export function requestFields(request: Request): Fields {
  const { method, path, headers, credentials, body } = request;
  return { method, path, headers, credentials, ...(body === undefined ? {} : { body }) };
}

/** What a thrown error says of itself, whichever engine made it. */
export function errorFields(err: unknown): Fields {
  if (!(err instanceof Error)) return { thrown: String(err) };
  const { kind, publicMessage, copy } = err as Error & Fields;
  return { name: err.name, message: err.message, kind, publicMessage, copy };
}
