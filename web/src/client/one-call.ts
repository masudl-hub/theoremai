import type { TraceRecord } from '@theoremjs/agents';
import { failedTraces } from './decision-transport.ts';
import { type ClientFailure, clientFailure } from './failure.ts';
import type { TraceFeed } from './trace-feed.ts';

/** The last call's state: its result is kept while the next one runs and when it fails. */
export type OneCallState<Busy extends string, Result> = {
  status: 'idle' | Busy | 'done' | 'error';
  result: Result | null;
  /** How long the last call took, round trip, in milliseconds. */
  elapsedMs: number | null;
  /** When the call now running began, as `Date.now()`; null while none runs. */
  startedAt: number | null;
  failure: ClientFailure | null;
};

/** The state before the first call. */
export const NOT_CALLED = {
  status: 'idle',
  result: null,
  elapsedMs: null,
  startedAt: null,
  failure: null,
} as const;

/** Hands a call's trace records to the transport's feed, when it has one. */
function feed(traces: TraceFeed | undefined, records: readonly TraceRecord[] | undefined): void {
  for (const record of records ?? []) traces?.push(record);
}

/** Where a call keeps its state: the controller's store. */
export type Kept<Busy extends string, Result> = {
  get: () => OneCallState<Busy, Result>;
  set: (change: Partial<OneCallState<Busy, Result>>) => void;
};

/**
 * One call at a time: a new call aborts the one still running, and the last result stays while
 * the next one runs.
 */
export class OneCall<Busy extends string, Result> {
  #running: AbortController | null = null;
  readonly #busy: Busy;
  readonly #kept: Kept<Busy, Result>;

  constructor(busy: Busy, kept: Kept<Busy, Result>) {
    this.#busy = busy;
    this.#kept = kept;
  }

  /** Runs `send`. Its trace records go to `traces`, as a failed call's do. It never rejects. */
  async run(
    traces: TraceFeed | undefined,
    send: (signal: AbortSignal) => Promise<{ result: Result; traces?: readonly TraceRecord[] }>,
  ): Promise<void> {
    this.#running?.abort();
    const running = new AbortController();
    this.#running = running;
    this.#kept.set({ status: this.#busy, startedAt: Date.now(), failure: null });
    const started = performance.now();
    try {
      const reply = await send(running.signal);
      if (running.signal.aborted) return;
      feed(traces, reply.traces);
      this.#kept.set({
        status: 'done',
        result: reply.result,
        elapsedMs: performance.now() - started,
        startedAt: null,
        failure: null,
      });
    } catch (err) {
      if (running.signal.aborted) return;
      feed(traces, failedTraces(err));
      this.#kept.set({ status: 'error', startedAt: null, failure: clientFailure(err) });
    } finally {
      if (this.#running === running) this.#running = null;
    }
  }

  cancel(): void {
    this.#running?.abort();
    this.#running = null;
    const { status, result } = this.#kept.get();
    if (status !== this.#busy) return;
    this.#kept.set({ status: result === null ? 'idle' : 'done', startedAt: null });
  }
}
