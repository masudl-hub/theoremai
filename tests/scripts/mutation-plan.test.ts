import { assert, assertEquals } from '@std/assert';
import {
  changedRanges,
  currentWeek,
  cutFile,
  LINES_PER_JOB,
  packJobs,
  WEEKS,
  weekOf,
} from '../../scripts/mutation-plan.mjs';

const plan = (...args: string[]) =>
  new Deno.Command('node', { args: ['scripts/mutation-plan.mjs', ...args] }).output();

Deno.test('changed lines are the added and edited ones; a deletion has none', () => {
  const diff = [
    'diff --git a/src/a.ts b/src/a.ts',
    '--- a/src/a.ts',
    '+++ b/src/a.ts',
    '@@ -3 +3,2 @@ function a() {',
    '-old',
    '+new',
    '+newer',
    '@@ -9,2 +9,0 @@',
    '-gone',
    '-gone too',
    'diff --git a/src/b.ts b/src/b.ts',
    '--- a/src/b.ts',
    '+++ b/src/b.ts',
    '@@ -0,0 +7 @@',
    '+one',
  ].join('\n');
  assertEquals(changedRanges(diff), [
    { path: 'src/a.ts', start: 3, end: 4 },
    { path: 'src/b.ts', start: 7, end: 7 },
  ]);
});

Deno.test('a changed source line that looks like a diff header is read as source', () => {
  const diff = [
    '+++ b/src/a.ts',
    '@@ -1,0 +2,2 @@',
    '+++ b/src/not-a-file.ts',
    '+x',
    '@@ -5,0 +8 @@',
    '+y',
  ].join('\n');
  assertEquals(
    changedRanges(diff).map(({ path }) => path),
    ['src/a.ts', 'src/a.ts'],
  );
});

Deno.test('a file that fits in a job stays whole, and a longer one is cut between statements', () => {
  const statement = 'export function f() {\n  return 1;\n}\n';
  assertEquals(cutFile('a.ts', statement, 10), [{ path: 'a.ts', start: 1, end: 4 }]);
  assertEquals(cutFile('a.ts', statement.repeat(4), 6), [
    { path: 'a.ts', start: 1, end: 6 },
    { path: 'a.ts', start: 7, end: 12 },
  ]);
});

Deno.test('a statement longer than a job is cut between the statements inside it', () => {
  const body = Array.from({ length: 12 }, (_, index) => `  call(${index});`).join('\n');
  const ranges = cutFile('a.ts', `export function f() {\n${body}\n}\n`, 5);
  assert(ranges.length > 1);
  assert(ranges.every(({ start, end }) => end - start < 5));
  for (let line = 2; line <= 13; line++) {
    assertEquals(ranges.filter(({ start, end }) => start <= line && line <= end).length, 1);
  }
});

Deno.test('every range lands in exactly one job, and jobs stay near the limit', () => {
  const ranges = [40, 30, 30, 20, 10].map((size, index) => ({
    path: `${index}.ts`,
    start: 1,
    end: size,
  }));
  const jobs = packJobs('cli', ranges, 50);
  assertEquals(
    jobs.map(({ name }) => name),
    ['cli 1 of 3', 'cli 2 of 3', 'cli 3 of 3'],
  );
  assertEquals(jobs.flatMap(({ mutate }) => mutate.split(',')).sort(), [
    '0.ts:1-40',
    '1.ts:1-30',
    '2.ts:1-30',
    '3.ts:1-20',
    '4.ts:1-10',
  ]);
  assertEquals(packJobs('cli', [], 50), []);
});

Deno.test('the week moves on by one every seven days and comes round again', () => {
  const day = 24 * 60 * 60 * 1000;
  const start = Date.parse('2026-12-27T05:41:00Z');
  const weeks = Array.from({ length: WEEKS + 1 }, (_, index) =>
    currentWeek(start + index * 7 * day),
  );
  assertEquals(new Set(weeks).size, WEEKS);
  assertEquals(weeks[WEEKS], weeks[0]);
});

Deno.test('every Stryker config has a job size', async () => {
  const configs: string[] = [];
  for await (const { name } of Deno.readDir('.')) {
    const config = /^stryker\.(.+)\.config\.json$/.exec(name)?.[1];
    // Runs one guardrails file by hand; the guardrails config covers it.
    if (config && config !== 'guardrails-targeted') configs.push(config);
  }
  assertEquals(configs.sort(), Object.keys(LINES_PER_JOB).sort());
});

Deno.test('the weeks together cover every file a config mutates, each in its own week', async () => {
  const seen = new Map<string, Set<number>>();
  for (let week = 1; week <= WEEKS; week++) {
    const { success, stdout } = await plan('week', String(week));
    assert(success);
    const jobs: { config: string; mutate: string }[] = JSON.parse(new TextDecoder().decode(stdout));
    assert(jobs.length < 256, 'GitHub runs at most 256 jobs from one matrix');
    for (const path of jobs.flatMap(({ mutate }) => mutate.split(','))) {
      const file = path.replace(/:\d+-\d+$/, '');
      seen.set(file, (seen.get(file) ?? new Set()).add(week));
    }
  }
  for (const [file, weeks] of seen) assertEquals([...weeks], [weekOf(file)]);
  for (const file of [
    'src/guardrails/injection.ts',
    'web/src/client/chat.ts',
    'studio/compile.ts',
  ]) {
    assert(seen.has(file), file);
  }
  assert(!seen.has('src/guardrails/egress-automata.ts'));
});

Deno.test('an unknown base commit or week fails instead of planning no jobs', async () => {
  for (const args of [['changed', '0'.repeat(40)], ['changed'], ['week', '0'], ['week', 'x'], []]) {
    assertEquals((await plan(...args)).success, false, args.join(' '));
  }
});
