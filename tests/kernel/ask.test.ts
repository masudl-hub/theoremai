import { assert, assertEquals } from '@std/assert';
import {
  type AskAnswer,
  askAnswerIssues,
  askAnswerSchema,
  askResponseSchema,
} from '../../src/kernel/tools/ask/answers.ts';
import {
  ASK_QUESTION_KINDS,
  type AskCard,
  type AskQuestion,
  askCardSchema,
  askNumberStart,
  askQuestionSchema,
  askTakesSomethingElse,
} from '../../src/kernel/tools/ask/questions.ts';
import { askAnswerText, askResponseText } from '../../src/kernel/tools/ask/words.ts';

const yes = { id: 'yes', label: 'Yes' };
const no = { id: 'no', label: 'No' };
const pothos = { id: 'pothos', label: 'Golden pothos' };
const fig = { id: 'fig', label: 'Fiddle-leaf fig' };
const fern = { id: 'fern', label: 'Fern' };

/** One valid question of every kind, in kind order. */
const QUESTIONS: Record<AskQuestion['kind'], AskQuestion> = {
  text: { id: 'goal', kind: 'text', label: 'What should the plan get you to?' },
  textarea: { id: 'leave', kind: 'textarea', label: 'Anything to leave alone?' },
  confirm: { id: 'mix', kind: 'confirm', label: 'Pick the soil mix?', options: [yes, no] },
  single_select: {
    id: 'time',
    kind: 'single_select',
    label: 'How much time?',
    options: [pothos, fig],
  },
  multi_select: {
    id: 'which',
    kind: 'multi_select',
    label: 'Which plants?',
    options: [pothos, fig, fern],
  },
  entity_picker: {
    id: 'shelf',
    kind: 'entity_picker',
    label: 'Which shelf?',
    options: [pothos, fig],
  },
  scale: {
    id: 'roots',
    kind: 'scale',
    label: 'Root-bound?',
    minLabel: 'Room to spare',
    maxLabel: 'Roots out',
  },
  number: { id: 'pots', kind: 'number', label: 'Spare pots?', min: 0, max: 12, step: 1 },
  date: { id: 'by', kind: 'date', label: 'Done by?', min: '2027-01-01' },
  ranking: { id: 'rank', kind: 'ranking', label: 'Rank these', options: [pothos, fig, fern] },
  allocation: {
    id: 'split',
    kind: 'allocation',
    label: 'Split 100',
    options: [pothos, fig],
    total: 100,
    step: 10,
  },
  constraint_list: {
    id: 'hold',
    kind: 'constraint_list',
    label: 'What must hold?',
    options: [pothos, fig],
  },
  image_upload: {
    id: 'photos',
    kind: 'image_upload',
    label: 'Show each pot',
    min: 1,
    max: 4,
    slots: [pothos, fig],
  },
};

/** Every kind on one card: one more question than a card the model sends may hold, to test answers. */
const card: AskCard = { title: 'Repot the shelf', questions: Object.values(QUESTIONS) };

Deno.test('ask: every kind parses, and a card holds twelve of them', () => {
  for (const kind of ASK_QUESTION_KINDS) {
    assertEquals(askQuestionSchema.safeParse(QUESTIONS[kind]).success, true, kind);
  }
  const twelve = { ...card, questions: card.questions.slice(0, 12) };
  assertEquals(askCardSchema.safeParse(twelve).success, true);
});

Deno.test('ask: a question refuses what its kind does not take', () => {
  const refused: unknown[] = [
    { ...QUESTIONS.text, options: [yes, no] },
    { ...QUESTIONS.single_select, options: [pothos] },
    { ...QUESTIONS.single_select, options: [pothos, { id: 'pothos', label: 'Again' }] },
    { ...QUESTIONS.confirm, options: [yes, no, fig] },
    { ...QUESTIONS.scale, minLabel: undefined },
    { ...QUESTIONS.number, min: 5, max: 5 },
    { ...QUESTIONS.number, step: 0 },
    { ...QUESTIONS.date, min: '2027-02-01', max: '2027-01-01' },
    { ...QUESTIONS.allocation, step: 30 },
    { ...QUESTIONS.allocation, step: 50 },
    { ...QUESTIONS.allocation, step: 5 },
    { ...QUESTIONS.image_upload, min: 5, max: 4 },
    { ...QUESTIONS.image_upload, max: 13 },
    { ...QUESTIONS.text, id: 'has space' },
    { ...QUESTIONS.text, kind: 'paragraph' },
    { ...QUESTIONS.number, placeholder: 'days' },
    { ...QUESTIONS.number, placeholder: 13 },
    { ...QUESTIONS.number, placeholder: 2.5 },
  ];
  for (const question of refused) {
    assertEquals(askQuestionSchema.safeParse(question).success, false, JSON.stringify(question));
  }
});

Deno.test("ask: a number question shows the model's number, else 0, else its least", () => {
  const spare = askQuestionSchema.parse({ ...QUESTIONS.number, placeholder: 4 });
  assert(spare.kind === 'number');
  assertEquals(askNumberStart(spare), 4);
  assertEquals(askNumberStart({ min: 0, max: 12, step: 1 }), 0);
  assertEquals(askNumberStart({ min: -5, max: 5, step: 2 }), -5, '0 is off its steps');
  assertEquals(askNumberStart({ min: 1, max: 30, step: 1 }), 1, '0 is below its least');
});

Deno.test('ask: words left blank are left out', () => {
  const blank = askQuestionSchema.parse({ ...QUESTIONS.text, description: '', placeholder: '  ' });
  assertEquals(JSON.parse(JSON.stringify(blank)), QUESTIONS.text);
  const card = askCardSchema.parse({
    title: 'x',
    questions: [{ ...QUESTIONS.text, description: ' Why ' }],
  });
  assertEquals(card.questions[0]?.description, 'Why');
});

Deno.test('ask: a card needs one to twelve questions, each with its own id', () => {
  assertEquals(askCardSchema.safeParse({ title: 'x', questions: [] }).success, false);
  const twice = { title: 'x', questions: [QUESTIONS.text, QUESTIONS.text] };
  assertEquals(askCardSchema.safeParse(twice).success, false);
  const many = Array.from({ length: 13 }, (_, at) => ({ ...QUESTIONS.text, id: `q${at}` }));
  assertEquals(askCardSchema.safeParse({ title: 'x', questions: many }).success, false);
});

/** A fitting answer to every question of `card`, in kind order. */
const ANSWERS: AskAnswer[] = [
  { questionId: 'goal', kind: 'text', mode: 'answered', value: 'A repotted shelf' },
  { questionId: 'leave', kind: 'textarea', mode: 'agent_decides' },
  { questionId: 'mix', kind: 'confirm', mode: 'answered', value: 'yes' },
  { questionId: 'time', kind: 'single_select', mode: 'something_else', text: 'Two hours' },
  { questionId: 'which', kind: 'multi_select', mode: 'answered', value: ['pothos', 'fig'] },
  {
    questionId: 'shelf',
    kind: 'entity_picker',
    mode: 'answered',
    value: 'fig',
    somethingElse: 'Or the sill',
  },
  { questionId: 'roots', kind: 'scale', mode: 'answered', value: 4 },
  { questionId: 'pots', kind: 'number', mode: 'answered', value: 3 },
  { questionId: 'by', kind: 'date', mode: 'answered', value: '2027-03-13' },
  { questionId: 'rank', kind: 'ranking', mode: 'answered', value: ['fig', 'pothos'] },
  { questionId: 'split', kind: 'allocation', mode: 'answered', value: { pothos: 60, fig: 40 } },
  {
    questionId: 'hold',
    kind: 'constraint_list',
    mode: 'answered',
    value: { hard: ['pothos'], soft: ['fig'] },
  },
  {
    questionId: 'photos',
    kind: 'image_upload',
    mode: 'answered',
    value: [{ uri: 'media://1', mimeType: 'image/heic', slotId: 'fig' }],
  },
];

Deno.test('ask: every kind and mode of answer parses', () => {
  for (const answer of ANSWERS) {
    assertEquals(askAnswerSchema.safeParse(answer).success, true, answer.kind);
  }
  assertEquals(askAnswerIssues(card, ANSWERS), []);
});

Deno.test('ask: own words only on the kinds that take them', () => {
  for (const kind of ['text', 'textarea', 'image_upload'] as const) {
    assertEquals(askTakesSomethingElse(kind), false);
    const own = { questionId: 'q', kind, mode: 'something_else', text: 'mine' };
    assertEquals(askAnswerSchema.safeParse(own).success, false, kind);
  }
  const added = {
    questionId: 'goal',
    kind: 'text',
    mode: 'answered',
    value: 'x',
    somethingElse: 'y',
  };
  assertEquals(askAnswerSchema.safeParse(added).success, false);
});

Deno.test('ask: an answer of the wrong shape does not parse', () => {
  const refused: unknown[] = [
    { questionId: 'roots', kind: 'scale', mode: 'answered', value: 6 },
    { questionId: 'which', kind: 'multi_select', mode: 'answered', value: [] },
    { questionId: 'by', kind: 'date', mode: 'answered', value: 'March 13' },
    {
      questionId: 'photos',
      kind: 'image_upload',
      mode: 'answered',
      value: [{ uri: 'x', mimeType: 'text/plain' }],
    },
    { questionId: 'goal', kind: 'text', mode: 'answered', value: '   ' },
    { questionId: 'goal', kind: 'text', mode: 'answered', value: 'x', extra: true },
  ];
  for (const answer of refused) {
    assertEquals(askAnswerSchema.safeParse(answer).success, false, JSON.stringify(answer));
  }
});

function issuesFor(answer: AskAnswer): string[] {
  const others = ANSWERS.filter((each) => each.questionId !== answer.questionId);
  return askAnswerIssues(card, [...others, answer]).map((issue) => issue.code);
}

Deno.test('ask: answers that do not fit their card name the reason', () => {
  assertEquals(
    issuesFor({ questionId: 'mix', kind: 'confirm', mode: 'answered', value: 'maybe' }),
    ['unknown_option'],
  );
  assertEquals(
    issuesFor({ questionId: 'rank', kind: 'ranking', mode: 'answered', value: ['fig', 'fig'] }),
    ['repeated_option'],
  );
  assertEquals(issuesFor({ questionId: 'pots', kind: 'number', mode: 'answered', value: 13 }), [
    'out_of_range',
  ]);
  assertEquals(issuesFor({ questionId: 'pots', kind: 'number', mode: 'answered', value: 2.5 }), [
    'out_of_range',
  ]);
  assertEquals(
    issuesFor({ questionId: 'by', kind: 'date', mode: 'answered', value: '2026-12-31' }),
    ['out_of_range'],
  );
  assertEquals(
    issuesFor({
      questionId: 'split',
      kind: 'allocation',
      mode: 'answered',
      value: { pothos: 60, fig: 30 },
    }),
    ['total_mismatch'],
  );
  assertEquals(
    issuesFor({
      questionId: 'split',
      kind: 'allocation',
      mode: 'answered',
      value: { pothos: 55, fig: 45 },
    }),
    ['total_mismatch'],
  );
  assertEquals(
    issuesFor({
      questionId: 'hold',
      kind: 'constraint_list',
      mode: 'answered',
      value: { hard: [], soft: [] },
    }),
    ['empty'],
  );
  assertEquals(
    issuesFor({
      questionId: 'hold',
      kind: 'constraint_list',
      mode: 'answered',
      value: { hard: ['fig'], soft: ['fig'] },
    }),
    ['repeated_option'],
  );
  assertEquals(
    issuesFor({ questionId: 'photos', kind: 'image_upload', mode: 'answered', value: [] }),
    ['image_count'],
  );
  assertEquals(
    issuesFor({
      questionId: 'photos',
      kind: 'image_upload',
      mode: 'answered',
      value: [{ uri: 'media://1', mimeType: 'image/png', slotId: 'fern' }],
    }),
    ['image_count'],
  );
  assertEquals(
    issuesFor({ questionId: 'mix', kind: 'single_select', mode: 'answered', value: 'yes' }),
    ['kind_mismatch'],
  );
  const missing = askAnswerIssues(card, ANSWERS.slice(1));
  assertEquals(missing, [{ questionId: 'goal', code: 'missing' }]);
  const extra = askAnswerIssues(card, [
    ...ANSWERS,
    ANSWERS[0],
    { ...ANSWERS[0], questionId: 'nope' },
  ]);
  assertEquals(
    extra.map((issue) => issue.code),
    ['duplicate', 'unknown_question'],
  );
});

Deno.test('ask: the model reads each answer in words', () => {
  const text = (questionId: string) => {
    const answer = ANSWERS.find((each) => each.questionId === questionId);
    const question = card.questions.find((each) => each.id === questionId);
    if (!answer || !question) throw new Error(questionId);
    return askAnswerText(question, answer);
  };
  assertEquals(text('leave'), 'You decide');
  assertEquals(text('mix'), 'Yes');
  assertEquals(text('time'), 'Something else: Two hours');
  assertEquals(text('which'), 'Golden pothos, Fiddle-leaf fig');
  assertEquals(text('shelf'), 'Fiddle-leaf fig. Something else: Or the sill');
  assertEquals(text('roots'), '4 of 5, from Room to spare to Roots out');
  assertEquals(text('rank'), '1. Fiddle-leaf fig, 2. Golden pothos');
  assertEquals(text('split'), 'Golden pothos 60, Fiddle-leaf fig 40');
  assertEquals(text('hold'), 'Hard: Golden pothos. Soft: Fiddle-leaf fig');
  assertEquals(text('photos'), '1 image');
});

Deno.test('ask: a response reads in card order, or as skipped, and labels reword it', () => {
  const answered = { callId: 'c1', status: 'answered' as const, answers: [ANSWERS[2], ANSWERS[0]] };
  assertEquals(askResponseSchema.safeParse(answered).success, true);
  const small: AskCard = { title: 'x', questions: [QUESTIONS.text, QUESTIONS.confirm] };
  assertEquals(
    askResponseText(small, answered),
    'What should the plan get you to?\nA repotted shelf\n\nPick the soil mix?\nYes',
  );
  const skipped = { callId: 'c1', status: 'skipped' as const };
  assertEquals(askResponseSchema.safeParse(skipped).success, true);
  assertEquals(askResponseText(small, skipped), 'The user skipped the questions.');
  assertEquals(askResponseText(small, skipped, { 'ask.skipped': 'Skipped.' }), 'Skipped.');
});
