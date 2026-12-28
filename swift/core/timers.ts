/** @module Timers over the host's one alarm: due in order, each in a turn of its own. */

type Timer = { due: number; run: () => void; every?: number };

/** The longest wait a timer keeps. A longer one waits this long: at once, a far time would be a loop. */
const LONGEST_MS = 2 ** 31 - 1;

function waitOf(ms: unknown): number {
  const wait = Math.trunc(Number(ms));
  return wait > 0 ? Math.min(wait, LONGEST_MS) : 0;
}

export type Clock = {
  now(): number;
  setAlarm(ms: number, ring: () => void): void;
};

export class Timers {
  readonly #clock: Clock;
  readonly #report: (err: unknown) => void;
  readonly #timers = new Map<number, Timer>();
  #next = 1;
  /** When the alarm rings; undefined when it is not set. */
  #rings: number | undefined;

  constructor(clock: Clock, report: (err: unknown) => void) {
    this.#clock = clock;
    this.#report = report;
  }

  #start(run: unknown, ms: unknown, args: unknown[], repeats: boolean): number {
    if (typeof run !== 'function') throw new TypeError('a timer takes a function');
    const id = this.#next++;
    const wait = waitOf(ms);
    this.#timers.set(id, {
      due: this.#clock.now() + wait,
      run: () => void run(...args),
      // why: A repeat of 0 ms would leave no turn for anything else.
      ...(repeats ? { every: Math.max(1, wait) } : {}),
    });
    this.#wind();
    return id;
  }

  readonly setTimeout = (run: unknown, ms?: unknown, ...args: unknown[]): number =>
    this.#start(run, ms, args, false);
  readonly setInterval = (run: unknown, ms?: unknown, ...args: unknown[]): number =>
    this.#start(run, ms, args, true);
  readonly clear = (id?: unknown): void => void this.#timers.delete(Number(id));

  /** The timer that is due first; of two due together, the one set first. */
  #first(): [number, Timer] | undefined {
    let first: [number, Timer] | undefined;
    for (const entry of this.#timers) if (!first || entry[1].due < first[1].due) first = entry;
    return first;
  }

  #wind(): void {
    const due = this.#first()?.[1].due;
    if (due === undefined || (this.#rings !== undefined && this.#rings <= due)) return;
    this.#rings = due;
    this.#clock.setAlarm(Math.max(0, due - this.#clock.now()), () => this.#ring());
  }

  #ring(): void {
    this.#rings = undefined;
    const first = this.#first();
    if (first && first[1].due <= this.#clock.now()) {
      const [id, timer] = first;
      // why: Taken out and put back, a repeat goes behind the timers that are due with it.
      this.#timers.delete(id);
      if (timer.every !== undefined) {
        this.#timers.set(id, { ...timer, due: this.#clock.now() + timer.every });
      }
      try {
        timer.run();
      } catch (err) {
        this.#report(err);
      }
    }
    // invariant: One timer a ring, so what it promised runs before the next timer does.
    this.#wind();
  }
}
