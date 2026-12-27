// Usage: node scripts/mutation-plan.mjs changed <base commit>
//        node scripts/mutation-plan.mjs week [<week>]
// Prints the Stryker jobs of one mutation run as JSON: [{ name, config, mutate }].
// `changed` covers the lines that differ from <base>. `week` covers this week's share of all the
// code, or share <week> (1 to WEEKS). Each source file belongs to one week, picked by its path, so
// WEEKS weeks in a row cover every file, however many files come and go.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

export const WEEKS = 6;

// Source lines one job mutates, by config: two to three hours' work on GitHub's runners for most
// jobs, so the densest still end within the six hours a job may take. Measured on the runs of 20 and
// 26 December 2026, and for guardrails, kernel-core and kernel-tools on samples run on a Mac that
// matched GitHub's speed for auth and engine.
export const LINES_PER_JOB = {
  auth: 3700,
  cli: 3900,
  engine: 840,
  evals: 13000,
  guardrails: 200,
  interface: 13000,
  'kernel-core': 750,
  'kernel-tools': 700,
  observability: 6500,
  providers: 200,
  react: 1200,
  registry: 1000,
  studio: 400,
  'surface-host-presets': 13000,
  tools: 3400,
};

const git = (...args) =>
  execFileSync('git', ['-c', 'core.quotePath=false', ...args], {
    encoding: 'utf8',
    maxBuffer: 2 ** 28,
  });

/** The files a config mutates, as git pathspecs. */
function pathspecs(config) {
  const { mutate } = JSON.parse(readFileSync(`stryker.${config}.config.json`, 'utf8'));
  return mutate.map((glob) =>
    glob.startsWith('!') ? `:(exclude,glob)${glob.slice(1)}` : `:(glob)${glob}`,
  );
}

/** The added and edited line ranges in a `git diff --unified=0`, by file. */
export function changedRanges(diff) {
  const ranges = [];
  let path;
  let left = 0;
  for (const line of diff.split('\n')) {
    // invariant: inside a hunk, a source line can look like a header, so its lines are counted off.
    if (left > 0 && /^[-+]/.test(line)) {
      left -= 1;
      continue;
    }
    if (line.startsWith('+++ b/')) path = line.slice('+++ b/'.length).replace(/\t$/, '');
    const hunk = /^@@ -\d+(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/.exec(line);
    if (!hunk) continue;
    const added = Number(hunk[3] ?? 1);
    const start = Number(hunk[2]);
    left = Number(hunk[1] ?? 1) + added;
    if (added > 0) ranges.push({ path, start, end: start + added - 1 });
  }
  return ranges;
}

/** The line spans of a file's statements, each opened into its parts while it is over `limit`. */
function spans(source, limit) {
  const line = (position) => source.getLineAndCharacterOfPosition(position).line + 1;
  const open = (node) => {
    const span = { start: line(node.getStart(source)), end: line(node.end) };
    if (span.end - span.start < limit) return [span];
    const parts = [];
    ts.forEachChild(node, (child) => {
      parts.push(...open(child));
    });
    return parts.length > 0 ? parts : [span];
  };
  return source.statements.flatMap(open);
}

/** Cuts a file into ranges of about `limit` lines, between statements where it can. */
export function cutFile(path, text, limit) {
  const lines = text.split('\n').length;
  if (lines <= limit) return [{ path, start: 1, end: lines }];
  const source = ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true);
  const ranges = [];
  for (const { start, end } of spans(source, limit)) {
    const last = ranges.at(-1);
    // Two parts that share a line stay together: ranges are whole lines.
    if (last && (start <= last.end || end - last.start < limit)) last.end = Math.max(last.end, end);
    else ranges.push({ path, start, end });
  }
  return ranges;
}

/** Deals ranges out, longest first, to the job with the fewest lines so far. */
export function packJobs(config, ranges, limit) {
  const size = ({ start, end }) => end - start + 1;
  const total = ranges.reduce((sum, range) => sum + size(range), 0);
  const jobs = Array.from({ length: Math.ceil(total / limit) }, () => ({ lines: 0, mutate: [] }));
  for (const range of ranges.toSorted((a, b) => size(b) - size(a))) {
    const job = jobs.reduce((least, next) => (next.lines < least.lines ? next : least));
    job.lines += size(range);
    job.mutate.push(`${range.path}:${range.start}-${range.end}`);
  }
  return jobs
    .filter((job) => job.mutate.length > 0)
    .map((job, index, { length }) => ({
      name: length > 1 ? `${config} ${index + 1} of ${length}` : config,
      config,
      mutate: job.mutate.sort().join(','),
    }));
}

/** The week, 1 to WEEKS, that mutates a file. */
export function weekOf(path) {
  return (createHash('sha256').update(path).digest().readUInt32BE(0) % WEEKS) + 1;
}

/** The week, 1 to WEEKS, that a date falls in. */
export function currentWeek(now) {
  return (Math.floor(now / (7 * 24 * 60 * 60 * 1000)) % WEEKS) + 1;
}

function changedJobs(base) {
  return Object.entries(LINES_PER_JOB).flatMap(([config, limit]) => {
    const diff = git(
      ...['diff', '--unified=0', '--no-color', '--no-ext-diff', '--diff-filter=AMR'],
      ...[base, 'HEAD', '--', ...pathspecs(config)],
    );
    const whole = new Map();
    const ranges = changedRanges(diff).flatMap((range) => {
      if (range.end - range.start < limit) return [range];
      // A long added block is cut where its file would be.
      if (!whole.has(range.path)) {
        whole.set(range.path, cutFile(range.path, readFileSync(range.path, 'utf8'), limit));
      }
      return whole.get(range.path).flatMap((part) => {
        const start = Math.max(part.start, range.start);
        const end = Math.min(part.end, range.end);
        return start <= end ? [{ path: range.path, start, end }] : [];
      });
    });
    return packJobs(config, ranges, limit);
  });
}

function weekJobs(week) {
  return Object.entries(LINES_PER_JOB).flatMap(([config, limit]) => {
    const files = git('ls-files', '-z', '--', ...pathspecs(config))
      .split('\0')
      .filter(Boolean);
    const ranges = files
      .filter((path) => weekOf(path) === week)
      .flatMap((path) => cutFile(path, readFileSync(path, 'utf8'), limit));
    return packJobs(config, ranges, limit);
  });
}

function main([mode, value]) {
  if (mode === 'changed' && value) return changedJobs(value);
  const week = value ? Number(value) : currentWeek(Date.now());
  if (mode === 'week' && Number.isInteger(week) && week >= 1 && week <= WEEKS)
    return weekJobs(week);
  throw new Error(`usage: mutation-plan.mjs changed <base> | week [<1 to ${WEEKS}>]`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  console.log(JSON.stringify(main(process.argv.slice(2))));
}
