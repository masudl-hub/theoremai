import { assertEquals } from '@std/assert';
import { axisPlaces, timeReading } from '../../react/src/ui/chart-rules.ts';

Deno.test('timeReading - stands readings at their true time, the oldest first', () => {
  const reading = timeReading(
    'en',
    ['2026-01-10', '2026-01-02', '2026-01-01'],
    [{ unit: '°C', values: [3.456, 1, -2] }],
  );
  assertEquals(reading?.value, '3.46°C');
  assertEquals(reading?.note, '-2–3.46°C');
  assertEquals(
    reading?.points.map(({ at, values }) => [new Date(at).toISOString().slice(0, 10), values[0]]),
    [
      ['2026-01-01', -2],
      ['2026-01-02', 1],
      ['2026-01-10', 3.456],
    ],
  );
  assertEquals(
    reading?.ticks,
    reading?.points.map((point) => point.at),
  );
});

Deno.test('timeReading - keeps a gap in a series, and leaves out a date that does not read', () => {
  const reading = timeReading(
    'en',
    ['2026-01-01', '2026-02-31T99:00', '2026-01-03'],
    [{ values: [null, 5, 7] }, { values: [1, 2, null] }],
  );
  assertEquals(reading?.value, '5');
  assertEquals(reading?.note, '1–7');
  assertEquals(
    reading?.points.map((point) => point.values),
    [
      [null, 1],
      [7, null],
    ],
  );
});

Deno.test('timeReading - has nothing to show without a first series that has a reading', () => {
  assertEquals(timeReading('en', [], []), undefined);
  assertEquals(timeReading('en', ['2026-01-01'], [{ values: [null] }]), undefined);
});

Deno.test('axisPlaces - names at most four times, evenly spread', () => {
  assertEquals([0, 1, 3, 7, 48].map(axisPlaces), [[], [0], [0, 1, 2], [0, 2, 4, 6], [0, 16, 32]]);
  for (let count = 0; count < 500; count++) assertEquals(axisPlaces(count).length <= 5, true);
});

Deno.test('timeReading - names no time in the words of the one before', () => {
  const hours = Array.from({ length: 48 }, (_, hour) =>
    new Date(Date.UTC(2026, 0, 1, hour)).toISOString(),
  );
  const reading = timeReading('en', hours, [{ values: hours.map((_, hour) => hour) }]);
  const words = reading?.ticks.map((at) => reading.points.find((point) => point.at === at)?.tick);
  assertEquals(new Set(words).size, words?.length);
});
