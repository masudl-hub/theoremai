/** A clock a test moves by hand, in place of `Date.now` and the timers. */
export type HandClock = {
  /** Moves the clock, running each timer at its time, and lets the work each starts settle. */
  tick(ms: number): Promise<void>;
  /** Moves the clock a millisecond at a time until `done`, for work that settles outside it. */
  until(done: () => boolean): Promise<void>;
};

/** Runs `body` on a clock it moves by hand, and puts the real one back. */
export async function onHandClock(body: (clock: HandClock) => Promise<void>): Promise<void> {
  const real = {
    now: Date.now,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
  };
  let now = real.now();
  let ids = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  Date.now = () => now;
  globalThis.setTimeout = ((run: () => void, ms = 0) => {
    ids += 1;
    timers.set(ids, { at: now + Math.max(0, ms), run });
    return ids;
  }) as typeof setTimeout;
  globalThis.clearTimeout = ((id: number) => {
    timers.delete(id);
  }) as typeof clearTimeout;

  const settle = async () => {
    for (let turn = 0; turn < 5; turn++)
      await new Promise<void>((resolve) => real.setTimeout(resolve, 0));
  };
  const nextBy = (end: number) =>
    [...timers].filter(([, { at }]) => at <= end).sort(([, a], [, b]) => a.at - b.at)[0];
  const tick = async (ms: number) => {
    const end = now + ms;
    await settle();
    for (let next = nextBy(end); next; next = nextBy(end)) {
      const [id, { at, run }] = next;
      timers.delete(id);
      now = Math.max(now, at);
      run();
      await settle();
    }
    now = end;
  };
  const until = async (done: () => boolean) => {
    for (let turn = 0; turn < 500 && !done(); turn++) await tick(1);
    if (!done()) throw new Error('what the test waited for never came');
  };

  try {
    await body({ tick, until });
  } finally {
    Date.now = real.now;
    globalThis.setTimeout = real.setTimeout;
    globalThis.clearTimeout = real.clearTimeout;
  }
}
