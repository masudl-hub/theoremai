#!/usr/bin/env node
/**
 * Release notes lint: the version in package.json has its notes in docs/releases/v<version>.md,
 * and every notes file there keeps the pattern in docs/releases/README.md. The publish workflow
 * writes the GitHub release from the file, so a release can never go out without its notes.
 *
 * Usage: node scripts/docs-truth/release-notes.mjs             lint every notes file
 *        node scripts/docs-truth/release-notes.mjs body X.Y.Z  print the GitHub release body
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const NOTES_DIR = 'docs/releases';

export const SECTIONS = ['Summary', "What's New", "What's Fixed", 'Breaking Changes', 'Notes'];

const RELEASE_SECTIONS = ['Summary', 'Breaking Changes', 'Notes'];
// GitHub refuses a release body over this many characters (HTTP 422, 2026-12-26).
const GITHUB_BODY_MAX = 125_000;

function sectionBodies(text) {
  return text.split(/^## .*$/m).slice(1);
}

/** The GitHub release's text: what a builder decides an upgrade on, and a link to the whole file. */
export function releaseBody(text, version) {
  const file = `https://github.com/masudl-hub/theoremai/blob/v${version}/${NOTES_DIR}/v${version}.md`;
  // A link in the file is relative to it, and the release page is somewhere else.
  const bodies = sectionBodies(text).map((body) =>
    body.replace(/\]\(([^)\s]+)\)/g, (_, href) => `](${new URL(href, file).href})`),
  );
  const sections = RELEASE_SECTIONS.map(
    (section) => `## ${section}\n\n${bodies[SECTIONS.indexOf(section)].trim()}`,
  );
  return `${[...sections, `[Everything new and fixed in v${version}](${file})`].join('\n\n')}\n`;
}

/** The ways one notes file breaks the pattern; an empty list when it keeps it. */
export function notesProblems(text, version) {
  const problems = [];
  const lines = text.split('\n');
  if (lines[0] !== `# v${version}`) problems.push(`the first line must be "# v${version}"`);
  const headings = lines
    .filter((line) => line.startsWith('## '))
    .map((line) => line.slice(3).trim());
  if (headings.join('\n') !== SECTIONS.join('\n')) {
    problems.push(
      `the sections must be exactly ${SECTIONS.map((s) => `"## ${s}"`).join(', ')}, in that order`,
    );
    return problems;
  }
  const bodies = sectionBodies(text);
  SECTIONS.forEach((section, index) => {
    if (!bodies[index]?.trim())
      problems.push(`"## ${section}" is empty; write "None." when there is nothing`);
  });
  if (/github\.com\/[^\s)]+\/pull\/\d+/.test(text)) {
    problems.push('the notes list pull requests; say what changed for the builder instead');
  }
  const { length } = releaseBody(text, version);
  if (length > GITHUB_BODY_MAX) {
    problems.push(
      `the GitHub release (${RELEASE_SECTIONS.join(', ')}) is ${length} characters; GitHub takes ${GITHUB_BODY_MAX}`,
    );
  }
  return problems;
}

function lint() {
  const { version } = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const dir = path.join(ROOT, NOTES_DIR);
  const files = fs.existsSync(dir)
    ? fs.readdirSync(dir).filter((name) => /^v\d.*\.md$/.test(name))
    : [];
  const errors = [];
  if (!files.includes(`v${version}.md`)) {
    errors.push(
      `${NOTES_DIR}/v${version}.md: package.json is at ${version} and has no release notes`,
    );
  }
  for (const name of files) {
    const fileVersion = name.slice(1, -3);
    const text = fs.readFileSync(path.join(dir, name), 'utf8');
    for (const problem of notesProblems(text, fileVersion))
      errors.push(`${NOTES_DIR}/${name}: ${problem}`);
  }
  for (const error of errors) console.error(`release notes error: ${error}`);
  console.log(`release notes: ${errors.length} errors, ${files.length} files`);
  if (errors.length > 0) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [command, version] = process.argv.slice(2);
  if (command === undefined) lint();
  else if (command === 'body' && version) {
    const notes = fs.readFileSync(path.join(ROOT, NOTES_DIR, `v${version}.md`), 'utf8');
    process.stdout.write(releaseBody(notes, version));
  } else throw new Error('usage: release-notes.mjs [body <version>]');
}
