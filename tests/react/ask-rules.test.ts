import { assertEquals } from '@std/assert';
import type { AskAsked } from '../../mod.ts';
import {
  askAnswered,
  askCardIssues,
  askCardPress,
  askDaysText,
  askDayText,
  askMarkPress,
  askPrimaryLabel,
  askRankMove,
  askSelectPress,
  askShares,
  askSharesWith,
  askStep,
} from '../../react/src/ui/ask-rules.ts';
import { askDraftAnswer, askDraftGo, askDraftStart } from '../../web/src/client/ask-draft.ts';
import { defaultLabels as t } from './default-labels.ts';

Deno.test('askStep - goes a whole step or not at all, and adds decimals up exactly', () => {
  const step = { value: 0.2, step: 0.1, min: 0, max: 0.3 };
  assertEquals(askStep({ ...step, isMore: true }), { value: 0.3, isOff: false });
  assertEquals(askStep({ ...step, value: 0.3, isMore: true }).isOff, true);
  assertEquals(askStep({ value: 9, step: 5, min: 0, max: 10, isMore: true }).isOff, true);
  assertEquals(askStep({ value: 1e-7, step: 1e-7, min: 0, max: 1, isMore: true }).value, 2e-7);
  assertEquals(askStep({ value: 0, step: 1, min: 0, max: 1, isMore: false }).isOff, true);
});

Deno.test('askSelectPress - one choice replaces, several toggle in the card’s order', () => {
  const options = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
  assertEquals(askSelectPress({ options }, ['a'], 'b'), ['b']);
  assertEquals(askSelectPress({ options, multiple: true }, ['c'], 'a'), ['a', 'c']);
  assertEquals(askSelectPress({ options, multiple: true }, ['a', 'c'], 'a'), ['c']);
});

Deno.test('askRankMove - moves, adds and lets go', () => {
  assertEquals(askRankMove(['a', 'b', 'c'], 'a', 2), ['b', 'c', 'a']);
  assertEquals(askRankMove(['a', 'b'], 'c', 0), ['c', 'a', 'b']);
  assertEquals(askRankMove(['a', 'b'], 'a', null), ['b']);
});

Deno.test('askShares - each option can take only what is left', () => {
  const question = { options: [{ id: 'a' }, { id: 'b' }], total: 10, step: 4 };
  const { placed, left, boxes, options } = askShares(question, { a: 8 });
  assertEquals([placed, left, boxes], [8, 2, 2]);
  assertEquals(options, [
    {
      id: 'a',
      amount: 8,
      filled: 2,
      less: { value: 4, isOff: false },
      more: { value: 12, isOff: true },
    },
    {
      id: 'b',
      amount: 0,
      filled: 0,
      less: { value: -4, isOff: true },
      more: { value: 4, isOff: true },
    },
  ]);
  assertEquals(askSharesWith(question, { a: 8 }, 'a', 4), { a: 4, b: 0 });
});

Deno.test('askMarkPress - an option is a requirement or a preference, or neither', () => {
  const marked = { hard: ['a'], soft: ['b'] };
  assertEquals(askMarkPress(marked, 'a', 'soft'), { hard: [], soft: ['b', 'a'] });
  assertEquals(askMarkPress(marked, 'a', 'hard'), { hard: [], soft: ['b'] });
});

const ASKED: AskAsked = {
  callId: 'call-1',
  card: {
    title: 'Trip',
    questions: [
      { id: 'who', kind: 'textarea', label: 'Who?' },
      { id: 'why', kind: 'textarea', label: 'Why?' },
    ],
  },
  allows: { agentDecides: false, somethingElse: false, skip: false },
};
const told = (questionId: string) =>
  ({ questionId, kind: 'textarea', mode: 'answered', value: 'Us' }) as const;

Deno.test('askCardPress - marks an open question, goes on from an answered one, then sends', () => {
  const start = askDraftStart();
  assertEquals(askCardPress(ASKED, start, []), { draft: start, invalid: ['who'], send: null });
  const first = askDraftAnswer(start, told('who'));
  const next = askCardPress(ASKED, first, []);
  assertEquals([next.draft.step, next.send], [1, null]);
  const last = askCardPress(ASKED, askDraftAnswer(next.draft, told('why')), []);
  assertEquals(last.send?.response.status, 'answered');
});

Deno.test('askCardPress - sending goes back to the first question that is open', () => {
  const skipped = askDraftAnswer(askDraftGo(ASKED, askDraftStart(), 1), told('why'));
  const press = askCardPress(ASKED, skipped, []);
  assertEquals([press.draft.step, press.invalid, press.send], [0, ['who'], null]);
});

Deno.test('askCardPress - leaves an open question to the agent where the card allows it', () => {
  const asked = { ...ASKED, allows: { ...ASKED.allows, agentDecides: true } };
  const press = askCardPress(asked, askDraftStart(), []);
  assertEquals([press.draft.step, press.draft.answers.who?.mode], [1, 'agent_decides']);
});

Deno.test('askCardIssues - an issue of no question on the card moves nothing', () => {
  assertEquals(askCardIssues(ASKED, askDraftStart(), []), null);
});

Deno.test('askPrimaryLabel - the card’s own words are for sending only', () => {
  assertEquals(askPrimaryLabel('next', 'Book', t), t('@theorem.ask.next'));
  assertEquals(askPrimaryLabel('submit', 'Book', t), 'Book');
  assertEquals(askPrimaryLabel('submit', undefined, t), t('@theorem.ask.submit'));
});

Deno.test('askAnswered - follows the card, not the answers, and leaves out what has none', () => {
  const question = (id: string) => ({ id, kind: 'textarea', label: id }) as const;
  const answer = (questionId: string) =>
    ({ questionId, kind: 'textarea', mode: 'answered', value: questionId }) as const;
  const card = { title: 'Plants', questions: [question('a'), question('b'), question('c')] };
  const read = askAnswered(card, [answer('c'), answer('a'), answer('gone')]);
  assertEquals(
    read.map((one) => [one.question.id, one.answer.questionId]),
    [
      ['a', 'a'],
      ['c', 'c'],
    ],
  );
});

Deno.test('askDayText - the day itself in any time zone, and what is no day as it is', () => {
  assertEquals(askDayText('en-US', '2026-03-14'), 'Sat, Mar 14, 2026');
  assertEquals(askDayText('en-US', 'soon'), 'soon');
});

Deno.test('askDaysText - one day once, and more from the first to the last', () => {
  const said = { start: 'Monday', end: 'Friday' };
  assertEquals(askDaysText(t, { start: '2026-03-14', end: '2026-03-14' }, said), 'Monday');
  assertEquals(
    askDaysText(t, { start: '2026-03-14', end: '2026-03-18' }, said),
    t('@theorem.ask.answer_date_range', said),
  );
});
