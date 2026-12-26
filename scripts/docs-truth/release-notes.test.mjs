import assert from 'node:assert/strict';
import test from 'node:test';
import { notesProblems, releaseBody, SECTIONS } from './release-notes.mjs';

const notes = (sections, body) =>
  ['# v1.2.3', '', ...sections.flatMap((section) => [`## ${section}`, '', body(section), ''])].join(
    '\n',
  );
const keeps = (body) => notes(SECTIONS, body);

test('notes with the five sections in order, each said or None., keep the pattern', () => {
  assert.deepEqual(
    notesProblems(
      keeps((s) => (s === 'Breaking Changes' ? 'None.' : `- ${s} item.`)),
      '1.2.3',
    ),
    [],
  );
});

test('a missing, extra or reordered section breaks it', () => {
  const none = () => 'None.';
  const missing = SECTIONS.filter((section) => section !== "What's Fixed");
  assert.equal(notesProblems(notes(missing, none), '1.2.3').length, 1);
  assert.equal(notesProblems(notes([...SECTIONS, 'Thanks'], none), '1.2.3').length, 1);
  assert.equal(notesProblems(notes([...SECTIONS].reverse(), none), '1.2.3').length, 1);
});

test('an empty section, a wrong title or a pull request list breaks it', () => {
  assert.match(
    notesProblems(
      keeps((s) => (s === 'Notes' ? '' : 'None.')),
      '1.2.3',
    )[0],
    /"## Notes" is empty/,
  );
  assert.match(
    notesProblems(
      keeps(() => 'None.'),
      '1.2.4',
    )[0],
    /first line/,
  );
  const listed = keeps(() => '- https://github.com/masudl-hub/theoremai/pull/27');
  assert.match(notesProblems(listed, '1.2.3')[0], /pull requests/);
});

test('the GitHub release has the summary, the breaking changes, the notes, and a link to the rest', () => {
  assert.equal(
    releaseBody(
      keeps((s) => `${s} text.`),
      '1.2.3',
    ),
    [
      '## Summary\n\nSummary text.',
      '## Breaking Changes\n\nBreaking Changes text.',
      '## Notes\n\nNotes text.',
      '[Everything new and fixed in v1.2.3](https://github.com/masudl-hub/theoremai/blob/v1.2.3/docs/releases/v1.2.3.md)\n',
    ].join('\n\n'),
  );
});

test("a link in the notes still opens from GitHub's release page", () => {
  const body = releaseBody(
    keeps((s) => (s === 'Notes' ? '[a](../b.md#c) [d](#e) [f](https://g.h/i)' : 'None.')),
    '1.2.3',
  );
  const repo = 'https://github.com/masudl-hub/theoremai/blob/v1.2.3/docs';
  assert.match(body, new RegExp(`\\[a\\]\\(${repo}/b\\.md#c\\)`));
  assert.match(body, new RegExp(`\\[d\\]\\(${repo}/releases/v1\\.2\\.3\\.md#e\\)`));
  assert.match(body, /\[f\]\(https:\/\/g\.h\/i\)/);
});

test('only the sections in the GitHub release count toward its limit', () => {
  const long = (section) =>
    notesProblems(
      keeps((s) => (s === section ? 'a'.repeat(125_000) : 'None.')),
      '1.2.3',
    );
  assert.deepEqual(long("What's New"), []);
  assert.match(long('Breaking Changes')[0], /GitHub takes 125000/);
});
