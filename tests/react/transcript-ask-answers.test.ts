import { assert, assertEquals } from '@std/assert';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { withCards } from '../fixtures/awaiting.ts';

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
  title: 'your herb shelf',
  questions: [
    {
      id: 'herb',
      kind: 'select',
      label: 'Which herb first?',
      options: [
        { id: 'basil', label: 'Basil' },
        { id: 'mint', label: 'Mint' },
      ],
    },
    { id: 'spot', kind: 'media_upload', label: 'A photo of the spot', min: 1, max: 2 },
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
    { questionId: 'herb', kind: 'select', mode: 'answered', value: ['mint'] },
    {
      questionId: 'spot',
      kind: 'media_upload',
      mode: 'answered',
      value: [{ attachment: 0 }, { attachment: 1 }],
    },
  ],
};
const answersBlock = (answers: unknown) => ({
  id: 'u2',
  kind: 'user-text',
  text: 'Which herb first? Mint',
  answers,
});

/** The photo and the video the answers message carries, which its upload names by place. */
const spotFiles = [
  {
    id: 'u2-f1',
    kind: 'user-attachment',
    name: 'spot.png',
    mimeType: 'image/png',
    sizeBytes: 3,
    data: btoa('png'),
  },
  {
    id: 'u2-f2',
    kind: 'user-attachment',
    name: 'spot.mp4',
    mimeType: 'video/mp4',
    sizeBytes: 3,
    data: btoa('mp4'),
  },
];

function drawn(blocks: readonly unknown[], props: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: withCards([prompt, ...blocks] as TranscriptBlock[]),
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
  assert(words(html).includes('Asking about your herb shelf'), words(html));
  assert(html.includes('aria-label="Loading"'));
  assertEquals(html.includes('data-ask-answers'), false);
});

Deno.test("a card's answers hang under the call that asked, not in a message of the person's own", () => {
  for (const stepLayout of ['trace', 'inline']) {
    const html = drawn([asked, said, answersBlock(answered)], { stepLayout });
    const text = words(html);
    assert(text.includes('Asked about your herb shelf'), `${stepLayout}: ${text}`);
    assert(text.includes('Which herb first? Mint'), `${stepLayout}: the question over its answer`);
    assertEquals(text.includes('Basil'), false);
    assertEquals(html.includes('aria-label="Loading"'), false);
    // why: The answers' own words are drawn once, under the call, never again as a bubble.
    assertEquals(text.split('Which herb first?').length - 1, 1, `${stepLayout}: ${text}`);
    assert(
      text.indexOf('Asked about your herb shelf') < text.indexOf('The card is open.'),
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

Deno.test("an upload's photo and video are drawn once, under their question, from the message's files", () => {
  const html = drawn([asked, answersBlock(answered), ...spotFiles]);
  const list = html.slice(html.indexOf('data-ask-answers'));
  assert(list.includes('A photo of the spot'));
  assertEquals(html.split(`data:image/png;base64,${btoa('png')}`).length - 1, 1, html);
  assertEquals(list.match(/class="astryx-thumbnail /g)?.length, 2, list);
  assert(list.includes('spot.mp4'), list);
  assertEquals(
    html.split('aria-label="Message from user"').length - 1,
    1,
    'no message of their own',
  );
});

Deno.test('answers the running reply took keep their photo and video with them', () => {
  const after = { id: 'a3', kind: 'text', text: 'Thanks, the spot gets morning sun.' };
  const html = drawn([asked, said, answersBlock(answered), ...spotFiles, after], {
    streaming: true,
  });
  const list = html.slice(html.indexOf('data-ask-answers'));
  assertEquals(list.match(/class="astryx-thumbnail /g)?.length, 2, list);
  assertEquals(
    html.split('aria-label="Message from user"').length - 1,
    1,
    'no message of their own',
  );
});

Deno.test('a skipped card says Skipped under its call', () => {
  const html = drawn([asked, answersBlock({ callId: 'c1', status: 'skipped' })]);
  const text = words(html);
  assert(text.includes('Asked about your herb shelf Skipped'), text);
  assertEquals(text.includes('Which herb first?'), false);
});

Deno.test("the row says what the card asks about, in the card's title", () => {
  const other = structuredClone(asked);
  other.tool.state.output.card.title = 'your balcony';
  assert(words(drawn([other])).includes('Asking about your balcony'));
});

/** A card of one range of days, answered Saturday 19 to Sunday 20 December 2026. */
const datesAsked = structuredClone(asked);
const datesCard: Record<string, unknown> = datesAsked.tool.state.output.card;
datesCard.questions = [{ id: 'weekend', kind: 'date', label: 'Which weekend?', range: true }];
const datesAnswered = answersBlock({
  callId: 'c1',
  status: 'answered',
  answers: [
    {
      questionId: 'weekend',
      kind: 'date',
      mode: 'answered',
      value: { start: '2026-12-19', end: '2026-12-20' },
    },
  ],
});

Deno.test('a picked range reads as days, each on its own calendar day, never as the model reads it', () => {
  const text = words(drawn([datesAsked, datesAnswered]));
  assert(text.includes('Which weekend?'), text);
  assert(
    text.includes('Sat') && text.includes('19') && text.includes('Sun') && text.includes('20'),
    text,
  );
  assertEquals(text.includes('2026-12-19'), false);
});

Deno.test("the app's askDate words each picked day", () => {
  const text = words(
    drawn([datesAsked, datesAnswered], { slots: { askDate: (date: string) => `day ${date}` } }),
  );
  assert(text.includes('day 2026-12-19 to day 2026-12-20'), text);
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
  assert(words(none).includes('Asked about your herb shelf'));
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
  assert(text.includes('Asked about your herb shelf'), text);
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
  assert(text.includes('Asked about your herb shelf'), text);
  assertEquals(text.split('Which herb first?').length - 1, 1, text);
  assert(html.includes('aria-label="Message sending"'), text);
});
