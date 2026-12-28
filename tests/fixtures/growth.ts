import process from 'node:process';

/** The processor time this thread has used, in microseconds. */
function threadTime(): number {
  const { user, system } = process.threadCpuUsage();
  return user + system;
}

/**
 * How many times longer `work` takes at `long` than at `short`.
 *
 * It reads this thread's processor time, not the clock, so a wait for a busy machine does not
 * count. The two sizes take turns, so code the engine has yet to optimize slows both, and the
 * fastest of `runs` counts, ten when unset.
 *
 * `prepare` makes what `work` reads, outside the measure.
 */
export async function growth<T>(args: {
  short: number;
  long: number;
  prepare: (size: number) => T | Promise<T>;
  work: (prepared: T) => unknown;
  runs?: number;
}): Promise<number> {
  const time = async (size: number) => {
    const prepared = await args.prepare(size);
    const started = threadTime();
    await args.work(prepared);
    return threadTime() - started;
  };
  let short = Number.POSITIVE_INFINITY;
  let long = Number.POSITIVE_INFINITY;
  for (let run = 0; run < (args.runs ?? 10); run++) {
    short = Math.min(short, await time(args.short));
    long = Math.min(long, await time(args.long));
  }
  return long / Math.max(short, 1);
}

/** `linear` for a growth under `limit`, or the growth, for a test to compare. */
export function growthName(ratio: number, limit: number): string {
  return ratio < limit ? 'linear' : `grew ${ratio.toFixed(1)}x`;
}
