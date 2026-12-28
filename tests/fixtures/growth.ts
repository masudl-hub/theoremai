import process from 'node:process';

/** The processor time this thread has used, in microseconds. */
function threadTime(): number {
  const { user, system } = process.threadCpuUsage();
  return user + system;
}

/**
 * The least processor time a reading may span, in microseconds: ten steps of the timer on Linux,
 * which moves 10 ms at a time. A shorter reading is mostly the step it fell on.
 */
const LEAST_READING = 100_000;

/** The most times one reading repeats the work before the work is too short to measure. */
const MOST_REPEATS = 10_000;

/**
 * How many times longer `work` takes at `long` than at `short`.
 *
 * It reads this thread's processor time, not the clock, so a wait for a busy machine does not
 * count. A reading repeats the work until it spans `LEAST_READING`, and gives the time of one
 * repeat. It throws when `MOST_REPEATS` do not span it. The two sizes take turns, and the fastest
 * of `runs` readings counts, three when unset.
 *
 * `prepare` makes what `work` reads, once for each repeat, outside the measure. `timer` stands in
 * for the thread's processor time.
 */
export async function growth<T>(args: {
  short: number;
  long: number;
  prepare: (size: number) => T | Promise<T>;
  work: (prepared: T) => unknown;
  runs?: number;
  timer?: () => number;
}): Promise<number> {
  const timer = args.timer ?? threadTime;
  const spent = async (size: number, repeats: number) => {
    const prepared: T[] = [];
    for (let made = 0; made < repeats; made++) prepared.push(await args.prepare(size));
    const started = timer();
    for (const one of prepared) await args.work(one);
    return timer() - started;
  };
  const sizeOf = (size: number) => ({ size, repeats: 1, fastest: Number.POSITIVE_INFINITY });
  const read = async (of: ReturnType<typeof sizeOf>) => {
    let took = await spent(of.size, of.repeats);
    while (took < LEAST_READING) {
      if (of.repeats >= MOST_REPEATS)
        throw new Error(
          `too short to measure: ${of.repeats} repeats at ${of.size} took ${took} µs`,
        );
      const wanted = Math.ceil((of.repeats * LEAST_READING * 1.5) / Math.max(took, 1));
      of.repeats = Math.min(wanted, of.repeats * 8, MOST_REPEATS);
      took = await spent(of.size, of.repeats);
    }
    of.fastest = Math.min(of.fastest, took / of.repeats);
  };
  const short = sizeOf(args.short);
  const long = sizeOf(args.long);
  for (let run = 0; run < (args.runs ?? 3); run++) {
    await read(short);
    await read(long);
  }
  return long.fastest / short.fastest;
}

/** `linear` for a growth under `limit`, or the growth, for a test to compare. */
export function growthName(ratio: number, limit: number): string {
  return ratio < limit ? 'linear' : `grew ${ratio.toFixed(1)}x`;
}
