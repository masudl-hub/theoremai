import { assertEquals, assertRejects } from '@std/assert';
import { growth, growthName } from './growth.ts';

/** `growth` over work that uses `cost(size)` microseconds, on a timer that moves in `step`s. */
function measured(cost: (size: number) => number, step = 10_000): Promise<number> {
  let used = 0;
  return growth({
    short: 5_000,
    long: 40_000,
    prepare: (size) => size,
    work: (size) => {
      used += cost(size);
    },
    timer: () => Math.floor(used / step) * step,
  });
}

Deno.test('growth: linear work reads as linear on a timer that moves in 10 ms steps', async () => {
  for (const each of [0.01, 0.09, 0.3, 1.7, 5, 40]) {
    const ratio = await measured((size) => size * each);
    assertEquals([each, ratio > 6.3 && ratio < 9.7], [each, true]);
    assertEquals(growthName(ratio, 24), 'linear');
  }
});

Deno.test('growth: work that grows with the square is caught on a timer that moves in 10 ms steps', async () => {
  for (const each of [0.01, 0.09, 0.3, 1.7, 5, 40]) {
    const ratio = await measured((size) => (size * size * each) / 5_000);
    assertEquals([each, ratio > 50 && ratio < 78], [each, true]);
    assertEquals(growthName(ratio, 24), `grew ${ratio.toFixed(1)}x`);
  }
});

Deno.test('growth: work the timer never sees fails as too short to measure', async () => {
  await assertRejects(() => measured(() => 0), Error, 'too short to measure');
  await assertRejects(() => measured((size) => size / 100_000), Error, 'too short to measure');
});
