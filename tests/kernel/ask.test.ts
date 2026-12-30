import { assert, assertEquals } from '@std/assert';
import {
  type AskAnswer,
  type AskResponse,
  askAnswerIssues,
  askAnswerSchema,
  askResponseIssues,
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
import { askAnswered, askAnswerText, askResponseText } from '../../src/kernel/tools/ask/words.ts';

const yes = { id: 'yes', label: 'Yes' };
const no = { id: 'no', label: 'No' };
const pothos = { id: 'pothos', label: 'Golden pothos' };
const fig = { id: 'fig', label: 'Fiddle-leaf fig' };
const fern = { id: 'fern', label: 'Fern' };

/** One valid question of every kind, in kind order. */
/** One question of each kind, a select that takes `multiple`, and a date that takes `range`. */
const QUESTIONS: Record<AskQuestion['kind'] | 'select_multiple' | 'date_range', AskQuestion> = {
  textarea: { id: 'goal', kind: 'textarea', label: 'What should the plan get you to?' },
  select: {
    id: 'mix',
    kind: 'select',
    label: 'Pick the soil mix?',
    options: [yes, no],
  },
  select_multiple: {
    id: 'which',
    kind: 'select',
    multiple: true,
    label: 'Which plants?',
    options: [pothos, fig, fern],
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
  date_range: { id: 'away', kind: 'date', label: 'When are you away?', range: true },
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
  media_upload: {
    id: 'photos',
    kind: 'media_upload',
    label: 'Show each pot',
    min: 1,
    max: 4,
    slots: [pothos, fig],
  },
};

/** Every kind on one card, to test answers. */
const card: AskCard = { title: 'Repot the shelf', questions: Object.values(QUESTIONS) };

Deno.test('ask: every kind parses, and a card holds twelve of them', () => {
  for (const kind of ASK_QUESTION_KINDS) {
    assertEquals(askQuestionSchema.safeParse(QUESTIONS[kind]).success, true, kind);
  }
  const extra = Array.from({ length: 12 - card.questions.length }, (_, at) => ({
    ...QUESTIONS.textarea,
    id: `more${at}`,
  }));
  const twelve = { ...card, questions: [...card.questions, ...extra] };
  assertEquals(askCardSchema.safeParse(twelve).success, true);
});

Deno.test('ask: a question refuses what its kind does not take', () => {
  const refused: unknown[] = [
    { ...QUESTIONS.textarea, options: [yes, no] },
    { ...QUESTIONS.select, options: [pothos] },
    { ...QUESTIONS.select, options: [pothos, { id: 'pothos', label: 'Again' }] },
    { ...QUESTIONS.select, kind: 'confirm' },
    { ...QUESTIONS.select, kind: 'entity_picker' },
    { ...QUESTIONS.select, kind: 'single_select' },
    { ...QUESTIONS.select, kind: 'multi_select' },
    { ...QUESTIONS.select, multiple: 'yes' },
    { ...QUESTIONS.scale, minLabel: undefined },
    { ...QUESTIONS.number, min: 5, max: 5 },
    { ...QUESTIONS.number, step: 0 },
    { ...QUESTIONS.date, min: '2027-02-01', max: '2027-01-01' },
    { ...QUESTIONS.allocation, step: 30 },
    { ...QUESTIONS.allocation, step: 50 },
    { ...QUESTIONS.allocation, step: 4 },
    { ...QUESTIONS.media_upload, min: 5, max: 4 },
    { ...QUESTIONS.media_upload, max: 13 },
    { ...QUESTIONS.textarea, id: 'has space' },
    { ...QUESTIONS.textarea, kind: 'paragraph' },
    { ...QUESTIONS.textarea, kind: 'text' },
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
  const blank = askQuestionSchema.parse({
    ...QUESTIONS.textarea,
    description: '',
    placeholder: '  ',
  });
  assertEquals(JSON.parse(JSON.stringify(blank)), QUESTIONS.textarea);
  const card = askCardSchema.parse({
    title: 'x',
    questions: [{ ...QUESTIONS.textarea, description: ' Why ' }],
  });
  assertEquals(card.questions[0]?.description, 'Why');
});

Deno.test('ask: a card needs one to twelve questions, each with its own id', () => {
  assertEquals(askCardSchema.safeParse({ title: 'x', questions: [] }).success, false);
  const twice = { title: 'x', questions: [QUESTIONS.textarea, QUESTIONS.textarea] };
  assertEquals(askCardSchema.safeParse(twice).success, false);
  const many = Array.from({ length: 13 }, (_, at) => ({ ...QUESTIONS.textarea, id: `q${at}` }));
  assertEquals(askCardSchema.safeParse({ title: 'x', questions: many }).success, false);
});

/** A fitting answer to every question of `card`, in kind order. */
const ANSWERS: AskAnswer[] = [
  { questionId: 'goal', kind: 'textarea', mode: 'answered', value: 'A repotted shelf' },
  { questionId: 'mix', kind: 'select', mode: 'answered', value: ['yes'] },
  {
    questionId: 'which',
    kind: 'select',
    mode: 'answered',
    value: ['pothos', 'fig'],
    somethingElse: 'And the fern',
  },
  { questionId: 'roots', kind: 'scale', mode: 'answered', value: 4 },
  { questionId: 'pots', kind: 'number', mode: 'agent_decides' },
  { questionId: 'by', kind: 'date', mode: 'something_else', text: 'After the frost' },
  {
    questionId: 'away',
    kind: 'date',
    mode: 'answered',
    value: { start: '2027-03-01', end: '2027-03-14' },
  },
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
    kind: 'media_upload',
    mode: 'answered',
    value: [
      { attachment: 0, slotId: 'fig' },
      { attachment: 1, slotId: 'fig' },
      { attachment: 2, slotId: 'pothos' },
    ],
  },
];

Deno.test('ask: every kind and mode of answer parses', () => {
  for (const answer of ANSWERS) {
    assertEquals(askAnswerSchema.safeParse(answer).success, true, answer.kind);
  }
  assertEquals(askAnswerIssues(card, ANSWERS), []);
});

Deno.test('ask: own words only on the kinds that take them', () => {
  for (const kind of ['textarea', 'media_upload'] as const) {
    assertEquals(askTakesSomethingElse(kind), false);
    const own = { questionId: 'q', kind, mode: 'something_else', text: 'mine' };
    assertEquals(askAnswerSchema.safeParse(own).success, false, kind);
  }
  const added = {
    questionId: 'goal',
    kind: 'textarea',
    mode: 'answered',
    value: 'x',
    somethingElse: 'y',
  };
  assertEquals(askAnswerSchema.safeParse(added).success, false);
});

Deno.test('ask: an answer of the wrong shape does not parse', () => {
  const refused: unknown[] = [
    { questionId: 'roots', kind: 'scale', mode: 'answered', value: 6 },
    { questionId: 'which', kind: 'select', mode: 'answered', value: [] },
    { questionId: 'by', kind: 'date', mode: 'answered', value: 'March 13' },
    { questionId: 'by', kind: 'date', mode: 'answered', value: { start: '2027-03-13' } },
    {
      questionId: 'photos',
      kind: 'media_upload',
      mode: 'answered',
      value: [{ attachment: -1 }],
    },
    { questionId: 'goal', kind: 'textarea', mode: 'answered', value: '   ' },
    { questionId: 'goal', kind: 'textarea', mode: 'answered', value: 'x', extra: true },
  ];
  for (const answer of refused) {
    assertEquals(askAnswerSchema.safeParse(answer).success, false, JSON.stringify(answer));
  }
});

function issuesFor(answer: AskAnswer): string[] {
  const others = ANSWERS.filter((each) => each.questionId !== answer.questionId);
  return askAnswerIssues(card, [...others, answer]).map((issue) => issue.code);
}

/** One date, as a date answer holds it. */
function day(date: string) {
  return { start: date, end: date };
}

Deno.test('ask: answers that do not fit their card name the reason', () => {
  assertEquals(
    issuesFor({ questionId: 'mix', kind: 'select', mode: 'answered', value: ['maybe'] }),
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
    issuesFor({ questionId: 'by', kind: 'date', mode: 'answered', value: day('2026-12-31') }),
    ['out_of_range'],
  );
  assertEquals(
    issuesFor({
      questionId: 'by',
      kind: 'date',
      mode: 'answered',
      value: { start: '2027-03-01', end: '2027-03-14' },
    }),
    ['date_span'],
  );
  assertEquals(
    issuesFor({
      questionId: 'away',
      kind: 'date',
      mode: 'answered',
      value: { start: '2027-03-14', end: '2027-03-01' },
    }),
    ['date_span'],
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
    issuesFor({ questionId: 'photos', kind: 'media_upload', mode: 'answered', value: [] }),
    ['upload_count'],
  );
  assertEquals(
    issuesFor({
      questionId: 'photos',
      kind: 'media_upload',
      mode: 'answered',
      value: [{ attachment: 0, slotId: 'fern' }],
    }),
    ['upload_slot'],
  );
  // A file in no slot, where the question has slots, would answer without the model reading of it.
  assertEquals(
    issuesFor({
      questionId: 'photos',
      kind: 'media_upload',
      mode: 'answered',
      value: [{ attachment: 0 }],
    }),
    ['upload_slot'],
  );
  assertEquals(
    issuesFor({ questionId: 'mix', kind: 'ranking', mode: 'answered', value: ['yes'] }),
    ['kind_mismatch'],
  );
  assertEquals(
    issuesFor({ questionId: 'mix', kind: 'select', mode: 'answered', value: ['yes', 'no'] }),
    ['one_option'],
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

Deno.test('ask: uploads pair with the photos and videos of their message', () => {
  const asked = {
    callId: 'c1',
    card,
    allows: { skip: true, agentDecides: true, somethingElse: true },
  };
  const answered = { callId: 'c1', status: 'answered' as const, answers: ANSWERS };
  const codes = (files: string[], response: AskResponse = answered) =>
    askResponseIssues(
      asked,
      response,
      files.map((mimeType) => ({ mimeType })),
    ).map((issue) => issue.code);
  assertEquals(codes(['image/heic', 'video/mp4', 'image/png']), []);
  assertEquals(codes(['image/heic', 'video/mp4']), ['unknown_attachment']);
  assertEquals(codes(['image/heic', 'application/pdf', 'image/png']), ['unknown_attachment']);
  assertEquals(codes(['image/heic', 'video/mp4', 'image/png', 'image/png']), [
    'unnamed_attachment',
  ]);
  const twice = ANSWERS.map((answer) =>
    answer.kind === 'media_upload' && answer.mode === 'answered'
      ? { ...answer, value: [...answer.value, { attachment: 0, slotId: 'pothos' }] }
      : answer,
  );
  assertEquals(codes(['image/heic', 'video/mp4', 'image/png'], { ...answered, answers: twice }), [
    'unknown_attachment',
  ]);
  const skipped = { callId: 'c1', status: 'skipped' as const };
  assertEquals(codes([], skipped), []);
  assertEquals(codes(['image/png'], skipped), ['unnamed_attachment']);
});

Deno.test('ask: the model reads each answer in words', () => {
  const text = (questionId: string) => {
    const answer = ANSWERS.find((each) => each.questionId === questionId);
    const question = card.questions.find((each) => each.id === questionId);
    if (!answer || !question) throw new Error(questionId);
    return askAnswerText(question, answer);
  };
  assertEquals(text('pots'), 'You decide');
  assertEquals(text('mix'), 'Yes');
  assertEquals(text('which'), 'Golden pothos, Fiddle-leaf fig. Something else: And the fern');
  assertEquals(text('by'), 'Something else: After the frost');
  assertEquals(text('away'), '2027-03-01 to 2027-03-14');
  assertEquals(text('roots'), '4 of 5, from Room to spare to Roots out');
  assertEquals(text('rank'), '1. Fiddle-leaf fig, 2. Golden pothos');
  assertEquals(text('split'), 'Golden pothos 60, Fiddle-leaf fig 40');
  assertEquals(text('hold'), 'Hard: Golden pothos. Soft: Fiddle-leaf fig');
  assertEquals(
    text('photos'),
    'Golden pothos: File 3 of this message; Fiddle-leaf fig: Files 1, 2 of this message',
  );
});

Deno.test("ask: a split reads in the order of the question's options, whatever order it comes in", () => {
  const options = ['z', '2', '1'].map((id) => ({ id, label: `Pot ${id}` }));
  const question = { ...QUESTIONS.allocation, options };
  const read = (value: Record<string, number>) =>
    askAnswerText(question, {
      questionId: question.id,
      kind: 'allocation',
      mode: 'answered',
      value,
    });
  assertEquals(read({ z: 60, '2': 30, '1': 10 }), 'Pot z 60, Pot 2 30, Pot 1 10');
  assertEquals(read({ '1': 10, '2': 30, z: 60 }), 'Pot z 60, Pot 2 30, Pot 1 10');
  assertEquals(read({ '1': 40, '2': 0, z: 60 }), 'Pot z 60, Pot 1 40');
});

Deno.test('ask: a response reads in card order, or as skipped, and labels reword it', () => {
  const answered = { callId: 'c1', status: 'answered' as const, answers: [ANSWERS[1], ANSWERS[0]] };
  assertEquals(askResponseSchema.safeParse(answered).success, true);
  const small: AskCard = { title: 'x', questions: [QUESTIONS.textarea, QUESTIONS.select] };
  assertEquals(
    askResponseText(small, answered),
    'What should the plan get you to?\nA repotted shelf\n\nPick the soil mix?\nYes',
  );
  const skipped = { callId: 'c1', status: 'skipped' as const };
  assertEquals(askResponseSchema.safeParse(skipped).success, true);
  assertEquals(askResponseText(small, skipped), 'The user skipped the questions.');
  assertEquals(askResponseText(small, skipped, { 'ask.skipped': 'Skipped.' }), 'Skipped.');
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
