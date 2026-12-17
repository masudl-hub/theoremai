import { assert, assertEquals } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const prompt = { id: 'u1', kind: 'user-text', text: 'Plan my shelf' };

const card = {
  title: 'Your herb shelf',
  questions: [
    {
      id: 'herb',
      kind: 'single_select',
      label: 'Which herb first?',
      options: [
        { id: 'basil', label: 'Basil' },
        { id: 'mint', label: 'Mint' },
      ],
    },
    { id: 'spot', kind: 'image_upload', label: 'A photo of the spot', min: 1, max: 1 },
  ],
};

const asked = {
  id: 'a1',
  kind: 'tool',
  tool: {
    name: 'ask_user_question',
    callId: 'c1',
    arguments: {},
    state: {
      name: 'ask_user_question',
      callId: 'c1',
      at: 1,
      phase: 'complete',
      output: {
        status: 'awaiting_user_input',
        kind: 'questions',
        prompt: 'Your herb shelf',
        card,
        allows: { agentDecides: true, somethingElse: true, skip: true },
        resolved: [],
      },
    },
  },
};
const said = { id: 'a2', kind: 'text', text: 'The card is open.' };

const answered = {
  callId: 'c1',
  status: 'answered',
  answers: [
    { questionId: 'herb', kind: 'single_select', mode: 'answered', value: 'mint' },
    {
      questionId: 'spot',
      kind: 'image_upload',
      mode: 'answered',
      value: [{ type: 'image', mimeType: 'image/png', uri: 'media/spot.png' }],
    },
  ],
};
const answersBlock = (answers: unknown) => ({
  id: 'u2',
  kind: 'user-text',
  text: 'Which herb first? Mint',
  answers,
});

function drawn(blocks: readonly unknown[], props: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [prompt, ...blocks],
      streaming: false,
      handle: 'Orchid',
      ...props,
    }),
  );
}

/** The page's words, tags dropped. */
const words = (html: string) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

Deno.test('a card still open says it is asking, and shows no answers', () => {
  const html = drawn([asked, said]);
  assert(words(html).includes('Asking you 2 questions'), words(html));
  assert(html.includes('aria-label="Loading"'));
  assertEquals(html.includes('data-ask-answers'), false);
});

Deno.test("a card's answers hang under the call that asked, not in a message of the person's own", () => {
  for (const stepLayout of ['trace', 'inline']) {
    const html = drawn([asked, said, answersBlock(answered)], { stepLayout });
    const text = words(html);
    assert(text.includes('Asked you 2 questions'), `${stepLayout}: ${text}`);
    assert(text.includes('Which herb first? Mint'), `${stepLayout}: the question over its answer`);
    assertEquals(text.includes('Basil'), false);
    assertEquals(html.includes('aria-label="Loading"'), false);
    // why: The answers' own words are drawn once, under the call, never again as a bubble.
    assertEquals(text.split('Which herb first?').length - 1, 1, `${stepLayout}: ${text}`);
    assert(
      text.indexOf('Asked you 2 questions') < text.indexOf('The card is open.'),
      `${stepLayout}: the call's row stays where it was asked`,
    );
  }
});

Deno.test('answers the reply took while it ran keep it one reply', () => {
  const after = { id: 'a3', kind: 'text', text: 'You chose mint.' };
  const done = { id: 'd1', kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 36_000 };
  const text = words(drawn([asked, said, answersBlock(answered), after, done]));
  assertEquals(text.split(' Orchid ').length - 1, 1, text);
  assertEquals(text.split('Worked for').length - 1, 1, text);
  assert(text.indexOf('The card is open.') < text.indexOf('You chose mint.'), text);
  const later = words(drawn([asked, { ...done, id: 'd0' }, answersBlock(answered), after, done]));
  assertEquals(later.split(' Orchid ').length - 1, 2, 'answers after the reply ended get a reply');
});

Deno.test('a running reply that took answers is drawn once, under one key', () => {
  const warned: string[] = [];
  const error = console.error;
  console.error = (...args: unknown[]) => warned.push(args.map(String).join(' '));
  try {
    const text = words(drawn([asked, said, answersBlock(answered)], { streaming: true }));
    assertEquals(text.split(' Orchid ').length - 1, 1, text);
  } finally {
    console.error = error;
  }
  assertEquals(
    warned.filter((line) => line.includes('same key')),
    [],
  );
});

Deno.test('a picture answer is drawn as a picture, not in words', () => {
  const html = drawn([asked, answersBlock(answered)]);
  const list = html.slice(html.indexOf('data-ask-answers'));
  assert(list.includes('A photo of the spot'));
  assertEquals(words(list).includes('media/spot.png'), false);
  assert(/astryx-thumbnail/.test(list), list);
});

Deno.test('a skipped card says Skipped under its call', () => {
  const html = drawn([asked, answersBlock({ callId: 'c1', status: 'skipped' })]);
  const text = words(html);
  assert(text.includes('Asked you 2 questions Skipped'), text);
  assertEquals(text.includes('Which herb first?'), false);
});

Deno.test('one question is worded as one', () => {
  const one = structuredClone(asked);
  one.tool.state.output.card.questions = [card.questions[0]];
  assert(words(drawn([one])).includes('Asking you 1 question '));
});

Deno.test("the app's askAnswers part stands in for the answers, or hides them", () => {
  const blocks = [asked, answersBlock(answered)];
  const own = drawn(blocks, {
    slots: {
      askAnswers: (shown: { response: { status: string }; delivery: string }) =>
        createElement('p', null, `${shown.response.status} and ${shown.delivery}`),
    },
  });
  assert(words(own).includes('answered and sent'));
  assertEquals(own.includes('data-ask-answers'), false);
  const none = drawn(blocks, { slots: { askAnswers: null } });
  assert(words(none).includes('Asked you 2 questions'));
  assertEquals(words(none).includes('Which herb first?'), false);
});

Deno.test('answers on their way show under the call as sending', () => {
  const html = drawn([asked, said], {
    outgoing: [
      {
        id: 'm1',
        draft: { text: 'Which herb first? Mint', answers: answered },
        at: Date.now() + 60_000,
        blocks: [answersBlock(answered)],
        status: 'sending',
      },
    ],
  });
  const text = words(html);
  assert(text.includes('Asked you 2 questions'), text);
  assertEquals(text.split('Which herb first?').length - 1, 1, text);
  assert(html.includes('aria-label="Message sending"'), text);
});

Deno.test('answers waiting to steer the reply show under the call as sending', () => {
  const html = drawn([asked, said], {
    pendingMessages: [
      {
        id: 'm1',
        kind: 'steer',
        draft: { text: 'Which herb first? Mint', answers: answered },
        createdAt: Date.now(),
        updatedAt: Date.now(),
      },
    ],
  });
  const text = words(html);
  assert(text.includes('Asked you 2 questions'), text);
  assertEquals(text.split('Which herb first?').length - 1, 1, text);
  assert(html.includes('aria-label="Message sending"'), text);
});
