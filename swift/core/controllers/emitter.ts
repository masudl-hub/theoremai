/** @module Tells Swift what changed in a state, and no more. */

/** One field's change: its new value, or new items in place of those from `from` to `to`. */
export type FieldChange = { v: unknown } | { from: number; to: number; items: unknown[] };
export type StateChange = Record<string, FieldChange>;

/** A frame of the screen. A change that comes sooner than this after the last waits for it. */
const FRAME_MS = 16;

/** The items that differ, by identity: the core makes a new object for what it changes. */
function spliced(before: readonly unknown[], after: readonly unknown[]): FieldChange {
  const least = Math.min(before.length, after.length);
  let from = 0;
  while (from < least && before[from] === after[from]) from += 1;
  let kept = 0;
  while (
    kept < least - from &&
    before[before.length - 1 - kept] === after[after.length - 1 - kept]
  ) {
    kept += 1;
  }
  return { from, to: before.length - kept, items: after.slice(from, after.length - kept) };
}

export class Emitter<State extends object> {
  readonly #read: () => State;
  readonly #lists: ReadonlySet<string>;
  readonly #tell: (change: StateChange) => void;
  #told: Record<string, unknown> = {};
  #timer: ReturnType<typeof setTimeout> | undefined;
  #next = Number.NEGATIVE_INFINITY;
  #closed = false;

  /** `lists` are the fields that Swift takes in parts. */
  constructor(read: () => State, lists: readonly string[], tell: (change: StateChange) => void) {
    this.#read = read;
    this.#lists = new Set(lists);
    this.#tell = tell;
  }

  /** Something changed. Swift hears of it within a frame, with all else that changes meanwhile. */
  readonly changed = (): void => {
    if (this.#timer !== undefined || this.#closed) return;
    const wait = Math.max(0, this.#next - performance.now());
    this.#timer = setTimeout(this.flush, wait);
  };

  /** Tells what changed now, as before the answer to a call that changed it. */
  readonly flush = (): void => {
    clearTimeout(this.#timer);
    this.#timer = undefined;
    if (this.#closed) return;
    const start = performance.now();
    const next = this.#read() as Record<string, unknown>;
    const change: StateChange = {};
    for (const key of new Set([...Object.keys(this.#told), ...Object.keys(next)])) {
      const [before, after] = [this.#told[key], next[key]];
      if (before === after && key in this.#told) continue;
      change[key] =
        this.#lists.has(key) && Array.isArray(before) && Array.isArray(after)
          ? spliced(before, after)
          : { v: after ?? null };
    }
    this.#told = { ...next };
    if (Object.keys(change).length > 0) this.#tell(change);
    // why: Swift reads the change before `tell` returns. A reply that holds a large picture takes
    // longer than a frame, so the next waits long enough to leave the core time for its own work.
    const end = performance.now();
    this.#next = Math.max(start + FRAME_MS, end + 3 * (end - start));
  };

  close(): void {
    this.#closed = true;
    clearTimeout(this.#timer);
  }
}
