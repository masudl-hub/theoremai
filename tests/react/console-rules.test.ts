import { assertEquals } from '@std/assert';
import {
  bytesText,
  choiceShares,
  decisionStanding,
  documentFileTypes,
  documentGroups,
  documentName,
  documentsStanding,
  hostCallActivity,
  hostCallStanding,
  hostFinishedLine,
  hostRequestStanding,
  indexingLine,
  indexStanding,
  inputFileDetail,
  inputIssue,
  readDecisionState,
  scoreReading,
  searchStanding,
} from '../../react/src/ui/console-rules.ts';
import { defaultLabels as t } from './default-labels.ts';

const NO_LIMIT = undefined;

Deno.test('bytesText - bytes under a kilobyte, else kilobytes, as the locale writes them', () => {
  assertEquals(bytesText('en', 1023), '1,023B');
  assertEquals(bytesText('en', 1536), '1.5kB');
  assertEquals(bytesText('de', 1536).startsWith('1,5'), true);
});

Deno.test('readDecisionState - measures the JSON on one line in bytes, not characters', () => {
  assertEquals(readDecisionState('{ "a":  1.0 }'), { kind: 'value', bytes: 7 });
  assertEquals(readDecisionState('"é/"'), { kind: 'value', bytes: 5 });
  assertEquals(readDecisionState(' null '), { kind: 'null', bytes: 4 });
  assertEquals(readDecisionState('{'), { kind: 'invalid', bytes: 0 });
});

Deno.test('decisionStanding - says what is missing first, and only a bad state is invalid', () => {
  const small = { kind: 'value', bytes: 10 } as const;
  assertEquals(decisionStanding(t, 'en', small, [], NO_LIMIT), { isReady: true, isInvalid: false });
  const missing = decisionStanding(t, 'en', small, ['City', 'Day'], 400);
  assertEquals([missing.isReady, missing.isInvalid], [false, false]);
  assertEquals(missing.note, t('@theorem.host.missing', { fields: 'City, Day' }));
  const large = decisionStanding(t, 'en', { kind: 'value', bytes: 401 }, [], 400);
  assertEquals([large.isReady, large.isInvalid], [false, true]);
  assertEquals(large.note, t('@theorem.decision.too_large', { limit: '400B' }));
  assertEquals(decisionStanding(t, 'en', { kind: 'value', bytes: 400 }, [], 400).isReady, true);
  const empty = decisionStanding(t, 'en', { kind: 'null', bytes: 4 }, [], 400);
  assertEquals([empty.isReady, empty.note], [false, t('@theorem.decision.null_state')]);
  const broken = decisionStanding(t, 'en', { kind: 'invalid', bytes: 0 }, [], 400);
  assertEquals([broken.isInvalid, broken.note], [true, t('@theorem.decision.invalid_json')]);
});

Deno.test('hostRequestStanding - needs an object with every required field', () => {
  assertEquals(hostRequestStanding(t, true, []), { isReady: true });
  assertEquals(
    hostRequestStanding(t, true, ['City']).note,
    t('@theorem.host.missing', { fields: 'City' }),
  );
  assertEquals(hostRequestStanding(t, false, []).isReady, false);
});

Deno.test('hostCallStanding - a call with nothing back waits, and one that stopped is settled', () => {
  const waiting = hostCallStanding(t, { call: null, failure: null, isRunning: true });
  assertEquals(waiting, {
    status: 'running',
    label: t('@theorem.host.status.running'),
    tone: 'accent',
    isSettled: false,
    isWaiting: true,
  });
  const stopped = hostCallStanding(t, { call: null, failure: null, isRunning: false });
  assertEquals([stopped.status, stopped.tone], ['cancel', 'neutral']);
  assertEquals([stopped.isSettled, stopped.isWaiting], [true, false]);
});

Deno.test('hostFinishedLine - names how long a call ran only where that is known', () => {
  assertEquals(hostCallActivity(t, 'send', null, 'sentence'), 'send');
  assertEquals(hostFinishedLine(t, 'Sent'), 'Sent');
  assertEquals(hostFinishedLine(t, 'Sent', 2000).includes('2'), true);
});

Deno.test("choiceShares - as likely options keep the question's order", () => {
  const shares = choiceShares({ z: 0.2, b: 0.2, a: 0.2, c: 0.4 }, ['b', 'a', 'c']);
  assertEquals(
    shares.map((each) => each.label),
    ['c', 'b', 'a', 'z'],
  );
});

Deno.test('scoreReading - names the nearest level and keeps the mark inside', () => {
  const labels = ['Low: easy to undo', 'High — hard to undo', `${'x'.repeat(33)}: long`];
  const reading = scoreReading(1.4, { 1: 0.6 }, labels);
  assertEquals(
    reading.levels.map((level) => level.name),
    ['Low', 'High', labels[2]],
  );
  assertEquals(
    reading.levels.map((level) => level.share),
    [0, 0.6, 0],
  );
  assertEquals([reading.nearest, reading.place], [1, 1.9 / 3]);
  assertEquals(scoreReading(9, {}, labels).place, 1);
  assertEquals(scoreReading(1, {}, []), { levels: [], nearest: 0, place: 0 });
});

Deno.test('inputIssue - names the input that is refused', () => {
  assertEquals(
    inputIssue(t, { ok: false, reason: 'too_many_inputs', max: 3, inputs: [] }, 'Query'),
    t('@theorem.embedding.too_many', { max: 3 }),
  );
});

Deno.test('searchStanding - the query is at fault first, then the index', () => {
  assertEquals(indexStanding(false), 'fresh');
  assertEquals(indexStanding(false, 'a'), 'stale');
  assertEquals(indexStanding(true, 'a', 'b'), 'model');
  assertEquals(searchStanding(t, 'fresh'), { isReady: true });
  assertEquals(searchStanding(t, 'stale', 'Empty').note, 'Empty');
  assertEquals(searchStanding(t, 'model').note, t('@theorem.embedding.remodelled'));
});

Deno.test('indexingLine - counts the document it is on, up to the last', () => {
  assertEquals(indexingLine(t), t('@theorem.embedding.indexing'));
  const last = t('@theorem.embedding.indexing_progress', { done: 4, total: 4 });
  assertEquals(indexingLine(t, { done: 4, total: 4 }), last);
  assertEquals(indexingLine(t, { done: 3, total: 4 }), last);
});

Deno.test('documentFileTypes - what the profile attaches, then text where it takes text', () => {
  assertEquals(documentFileTypes(false, ['image/*']), ['image/*']);
  assertEquals(documentFileTypes(true), ['text/*', '.md', '.csv', '.json']);
});

Deno.test('documentsStanding - the first thing the documents lack, else what they make', () => {
  const ready = { isInvalid: false, count: 2, requests: 1 };
  assertEquals(documentsStanding(t, ready), {
    isReady: true,
    note: t('@theorem.embedding.ready', { count: 2, requests: 1 }),
  });
  const note = (over: object) => documentsStanding(t, { ...ready, issue: 'Too long', ...over });
  assertEquals(note({}), { isReady: false, note: 'Too long' });
  assertEquals(note({ count: 0 }).note, t('@theorem.embedding.no_documents'));
  assertEquals(note({ count: 0, isInvalid: true }).note, t('@theorem.embedding.invalid_json'));
});

Deno.test('documentName - its words, else its file, else its number', () => {
  assertEquals(documentName(t, { words: 'Fern', hasFile: true, from: 'a.png' }, 1), 'Fern');
  assertEquals(documentName(t, { words: '', hasFile: true, from: 'a.png' }, 1), 'a.png');
  assertEquals(
    documentName(t, { words: '', hasFile: true }, 3),
    t('@theorem.embedding.document', { number: 3 }),
  );
  assertEquals(documentName(t, { words: '', hasFile: false }, 3), '');
});

Deno.test('inputFileDetail - a file with no size here is one the provider holds', () => {
  assertEquals(inputFileDetail(t, 'en', 'image/png', 1536), 'image/png · 1.5kB');
  assertEquals(
    inputFileDetail(t, 'en', 'image/png'),
    `image/png · ${t('@theorem.embedding.held_file')}`,
  );
});

Deno.test('documentGroups - by file as each first appears, with three shown', () => {
  const from = (name: string, ...at: number[]) => at.map((index) => ({ index, from: name }));
  const added = [...from('a.md', 0), { index: 1 }, ...from('a.md', 2, 3, 4)];
  const [first, second] = documentGroups(t, added);
  assertEquals(first?.documents.length, 4);
  assertEquals(
    first?.shown.map(({ index }) => index),
    [0, 2, 3],
  );
  assertEquals(first?.more, t('@theorem.embedding.more', { count: 1 }));
  assertEquals([second?.source, second?.more], [t('@theorem.embedding.from_json'), undefined]);
});
