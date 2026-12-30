/// <reference lib="dom" />
import { assert, assertEquals } from '@std/assert';
import type { AskCard } from '../../mod.ts';
import type { AskSend } from '../../web/src/client/ask-draft.ts';
import { installDom, loadReact } from '../fixtures/react-page.ts';

installDom();
const { React, createRoot, source } = await loadReact();
const { ChatComposerBar } = await source('ui/ChatComposerBar.tsx');
const { AskHeading } = await source('ui/AskComposer.tsx');
const { act, createElement } = React;

const CARD: AskCard = {
  title: 'Your trip',
  questions: [
    {
      id: 'when',
      kind: 'select',
      label: 'When do you go?',
      description: 'The season decides the route.',
      options: [
        { id: 'spring', label: 'Spring' },
        { id: 'fall', label: 'Fall' },
      ],
    },
    { id: 'who', kind: 'textarea', label: 'Who comes?' },
  ],
};

const ALLOWS = { agentDecides: true, somethingElse: true, skip: true };

const IFACE = { identity: { handle: 'helper' }, inputs: { text: true } };

/** The composer, as the props it is given draw it; `ask` makes it the card. */
function composer(layout: 'stacked' | 'row') {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const render = (ask: Record<string, unknown> | undefined, more: Record<string, unknown> = {}) =>
    act(() =>
      root.render(
        createElement(ChatComposerBar, {
          iface: IFACE,
          layout,
          pendingFiles: [],
          pendingVoice: [],
          pendingMessages: [],
          issues: [],
          failure: null,
          isStreaming: false,
          draftText: '',
          onDraftTextChange: () => {},
          onPendingFilesChange: () => {},
          onPendingVoiceChange: () => {},
          onSubmit: () => {},
          ask,
          ...more,
        }),
      ),
    );
  const close = async () => {
    await act(() => root.unmount());
    host.remove();
  };
  return { host, render, close };
}

function askOf(card: AskCard, more: Record<string, unknown> = {}) {
  const asked = {
    name: 'ask_user_question',
    callId: 'call-1',
    arguments: {},
    prompt: card.title,
    card,
    allows: ALLOWS,
    ...((more.asked as object) ?? {}),
  };
  return { onAnswer: () => {}, ...more, asked };
}

async function draw(card: AskCard, more: Record<string, unknown> = {}): Promise<string> {
  const drawn = await composer('stacked');
  await drawn.render(askOf(card, more));
  const html = drawn.host.innerHTML;
  await drawn.close();
  return html;
}

Deno.test('the card shows one question, its subtitle and numbered choices, and no kind', async () => {
  const html = await draw(CARD);
  assert(html.includes('When do you go?'));
  assert(html.includes('The season decides the route.'));
  assert(!html.includes('Who comes?'));
  assert(html.includes('1/2'));
  assert(html.includes('Spring') && html.includes('Fall'));
  assert(html.includes('>1<') && html.includes('>2<'));
  assert(!html.includes('select') && !html.includes('single select'));
  assert(!html.includes('astryx-kbd') && !html.includes('<kbd'));
});

Deno.test("the count and close sit in the question's own row", async () => {
  const html = await draw(CARD);
  const heading = html.indexOf('When do you go?');
  const count = html.indexOf('1/2');
  const choices = html.indexOf('Spring');
  assert(heading < count && count < choices);
});

Deno.test('the first question has no Back, and the row marks the question and its buttons as two lines', async () => {
  assert(!(await draw(CARD)).includes('>Back<'));
  const drawn = await composer('row');
  await drawn.render(askOf(CARD));
  const surface = drawn.host.querySelector('.theorem-composer-surface');
  assert(surface?.querySelector('[data-ask-lines]'), 'the question and the buttons are two lines');
  assert(!surface?.querySelector('[data-ask-back]'));
  await drawn.close();
  const later = await draw(CARD, { defaultDraft: { step: 1, answers: {} } });
  assert(later.includes('>Back<'));
});

Deno.test('the main button leaves an unanswered question to the agent, and skip shows', async () => {
  const html = await draw(CARD);
  assert(html.includes('You decide'));
  assert(html.includes('Skip and continue'));
  assert(html.includes('Something else…'));
});

Deno.test('what the card does not allow, it does not show', async () => {
  const html = await draw(CARD, {
    asked: { allows: { agentDecides: false, somethingElse: false, skip: false } },
  });
  assert(!html.includes('You decide'));
  assert(html.includes('Next'));
  assert(!html.includes('Skip and continue'));
  assert(!html.includes('Something else'));
});

Deno.test('a one-question card sends from its first question, with its own button words', async () => {
  const card: AskCard = {
    title: 'One',
    submitLabel: 'Plan it',
    questions: [{ id: 'who', kind: 'textarea', label: 'Who comes?' }],
  };
  const html = await draw(card, { asked: { allows: { ...ALLOWS, agentDecides: false } } });
  assert(html.includes('Plan it'));
  assert(!html.includes('1/1'));
  assert(!html.includes('Something else'));
});

Deno.test('a host draws a kind and a slot its own way', async () => {
  const html = await draw(CARD, {
    fields: { select: () => createElement('p', null, 'my picker') },
    slots: {
      heading: (props: { question: { label: string } }) =>
        createElement('h2', null, `Q: ${props.question.label}`),
      progress: () => null,
    },
  });
  assert(html.includes('my picker'));
  assert(html.includes('<h2>Q: When do you go?</h2>'));
  assert(!html.includes('Spring'));
  assert(!html.includes('1/2'));
});

Deno.test('every kind draws', async () => {
  const option = (id: string) => ({ id, label: id.toUpperCase() });
  const kinds: AskCard['questions'] = [
    { id: 'a', kind: 'textarea', label: 'A' },
    { id: 'b', kind: 'textarea', label: 'B' },
    { id: 'd', kind: 'select', label: 'D', options: [option('x'), option('y')] },
    { id: 'e', kind: 'select', multiple: true, label: 'E', options: [option('x'), option('y')] },
    { id: 'g', kind: 'scale', label: 'G', minLabel: 'low', maxLabel: 'high' },
    { id: 'h', kind: 'number', label: 'H', min: 0, max: 10, step: 1 },
    { id: 'i', kind: 'date', label: 'I', min: '2026-01-01' },
    { id: 'i2', kind: 'date', label: 'I2', range: true },
    { id: 'j', kind: 'ranking', label: 'J', options: [option('x'), option('y')] },
    {
      id: 'k',
      kind: 'allocation',
      label: 'K',
      options: [option('x'), option('y')],
      total: 100,
      step: 10,
    },
    { id: 'l', kind: 'constraint_list', label: 'L', options: [option('x'), option('y')] },
    { id: 'm', kind: 'media_upload', label: 'M', min: 1, max: 3 },
  ];
  for (const question of kinds) {
    const html = await draw({ title: 't', questions: [question] });
    assert(html.includes(`>${question.label}<`), question.kind);
  }
  assertEquals(typeof AskHeading, 'function');
});

Deno.test("an upload question takes the photos and videos the profile's messages take, or says it can't", async () => {
  const photo: AskCard = {
    title: 'The spot',
    questions: [{ id: 'spot', kind: 'media_upload', label: 'A photo of the spot', min: 1, max: 1 }],
  };
  const without = await draw(photo);
  assert(without.includes("Photos and videos can't be added here"));
  assert(!without.includes('Drop photos or videos here'));
  const drawn = composer('stacked');
  await drawn.render(askOf(photo), {
    iface: {
      ...IFACE,
      inputs: { text: true, attachments: { accept: ['image/*', 'video/*', 'text/plain'] } },
    },
  });
  assert(drawn.host.innerHTML.includes('Drop photos or videos here'));
  assertEquals(
    drawn.host.querySelector('input[type="file"]')?.getAttribute('accept'),
    'image/*,video/*',
  );
  await drawn.close();
});

Deno.test('a number question shows a likely number, and − and + count from it', async () => {
  const drawn = composer('stacked');
  const sun = {
    id: 'sun',
    kind: 'number',
    label: 'Hours of sun?',
    min: 0,
    max: 12,
    step: 1,
  } as const;
  const field = () => drawn.host.querySelector<HTMLInputElement>('[data-ask-figure] input');
  const press = (name: string) =>
    act(() => drawn.host.querySelector<HTMLButtonElement>(`button[aria-label="${name}"]`)?.click());
  await drawn.render(askOf({ title: 't', questions: [sun] }));
  assertEquals(field()?.placeholder, '0', 'with no number from the model, 0');
  await drawn.render(askOf({ title: 't', questions: [{ ...sun, placeholder: 6 }] }));
  assertEquals(field()?.placeholder, '6');
  assertEquals(field()?.value, '', 'the number is shown, not answered');
  await press('More');
  assertEquals(field()?.value, '7');
  await drawn.close();
});

Deno.test('a ranked row keeps its words, so ranking moves rows and nothing else', async () => {
  const ranking: AskCard = {
    title: 't',
    questions: [
      {
        id: 'tasks',
        kind: 'ranking',
        label: 'Most urgent first',
        options: [
          { id: 'water', label: 'Water', description: 'Check the soil first.' },
          { id: 'mist', label: 'Mist', description: 'Spray the leaves.' },
        ],
      },
    ],
  };
  const drawn = composer('stacked');
  await drawn.render(askOf(ranking));
  const rows = () => [...drawn.host.querySelectorAll('[data-ask-fill]')];
  await act(() => (rows()[1] as HTMLElement).click());
  assertEquals(
    rows().map((row) => [row.getAttribute('data-ask-fill'), row.textContent?.includes('Spray')]),
    [
      ['filled', true],
      ['open', false],
    ],
  );
  assert(rows()[1]?.textContent?.includes('Check the soil first.'));
  await drawn.close();
});

const PLANTS = [
  { id: 'monstera', label: 'Monstera' },
  { id: 'pothos', label: 'Pothos' },
  { id: 'fig', label: 'Fig' },
];

/** One question with more after it, so the main button is Next. */
function oneOf(question: AskCard['questions'][number]): AskCard {
  return { title: 't', questions: [question, { id: 'after', kind: 'textarea', label: 'After' }] };
}

async function press(host: HTMLElement, selector: string, at = 0) {
  await act(() => host.querySelectorAll<HTMLElement>(selector)[at]?.click());
}

Deno.test('a ranking puts a Not ranked yet line between the ranked and the rest', async () => {
  const drawn = composer('stacked');
  await drawn.render(
    askOf(oneOf({ id: 'r', kind: 'ranking', label: 'Rank them', options: PLANTS })),
  );
  const line = () => drawn.host.querySelector('[data-ask-line]');
  assertEquals(line(), null, 'with nothing ranked, no line');
  await press(drawn.host, '[data-ask-fill]', 1);
  assertEquals(line()?.textContent, 'Not ranked yet');
  const rows = [...drawn.host.querySelectorAll('[data-theorem-ask] li')].map(
    (row) => row.getAttribute('data-ask-fill') ?? 'line',
  );
  assertEquals(rows, ['filled', 'line', 'open', 'open']);
  await press(drawn.host, '[data-ask-fill="open"]');
  await press(drawn.host, '[data-ask-fill="open"]');
  assertEquals(line(), null, 'with all ranked, no line');
  await drawn.close();
});

Deno.test('several choices are checkbox rows, a picked one filled', async () => {
  const drawn = composer('stacked');
  await drawn.render(
    askOf(oneOf({ id: 'm', kind: 'select', multiple: true, label: 'Which?', options: PLANTS })),
  );
  const boxes = () => [...drawn.host.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')];
  assertEquals(boxes().length, 3);
  await act(() => boxes()[1]?.click());
  assertEquals(
    [...drawn.host.querySelectorAll('[data-ask-fill]')].map((row) =>
      row.getAttribute('data-ask-fill'),
    ),
    ['plain', 'filled', 'plain'],
  );
  await drawn.close();
});

Deno.test("several choices are answered in the card's order, whichever was picked first", async () => {
  const drawn = composer('stacked');
  const sent: AskSend[] = [];
  const onAnswer = (send: AskSend) => {
    sent.push(send);
  };
  const plants = {
    id: 'm',
    kind: 'select' as const,
    multiple: true,
    label: 'Which?',
    options: PLANTS,
  };
  await drawn.render(askOf({ title: 't', questions: [plants] }, { onAnswer }));
  for (const at of [2, 0]) await press(drawn.host, 'input[type="checkbox"]', at);
  await press(drawn.host, '[data-ask-primary]');
  const [answer] = sent[0]?.response.status === 'answered' ? sent[0].response.answers : [];
  assertEquals(answer?.mode === 'answered' && answer.value, [PLANTS[0]?.id, PLANTS[2]?.id]);
  await drawn.close();
});

Deno.test('each end of a scale says its words, and the stop picked says so', async () => {
  const drawn = composer('stacked');
  await drawn.render(
    askOf(oneOf({ id: 's', kind: 'scale', label: 'How sure?', minLabel: 'Not', maxLabel: 'Very' })),
  );
  const stops = () => [...drawn.host.querySelectorAll('button[aria-pressed]')];
  await act(() => (stops()[0] as HTMLElement).click());
  assertEquals(
    [stops()[0], stops()[1], stops().at(-1)].map(
      (stop) => stop?.getAttribute('aria-label') ?? stop?.textContent,
    ),
    ['1, Not', '2', `${String(stops().length)}, Very`],
  );
  assertEquals(
    stops().map((stop) => stop.getAttribute('aria-pressed')),
    stops().map((_, at) => String(at === 0)),
  );
  await drawn.close();
});

Deno.test('an answer the chat refuses brings the card back to its question', async () => {
  const drawn = composer('stacked');
  const onAnswer = () => Promise.resolve([{ questionId: 'when', message: 'Pick a season.' }]);
  await drawn.render(
    askOf(CARD, {
      onAnswer,
      defaultDraft: {
        step: 1,
        answers: {
          when: { questionId: 'when', kind: 'select', mode: 'answered', value: ['spring'] },
          who: { questionId: 'who', kind: 'textarea', mode: 'answered', value: 'Two of us' },
        },
      },
    }),
  );
  assert(drawn.host.textContent?.includes('2/2'));
  await press(drawn.host, '[data-ask-primary]');
  assert(drawn.host.textContent?.includes('1/2'), 'the card shows the question refused');
  await drawn.close();
});

Deno.test('every list of options shows the line an option has, and none when it has none', async () => {
  const lined = [
    { id: 'monstera', label: 'Monstera', description: 'By the window' },
    { id: 'pothos', label: 'Pothos' },
  ];
  const listed: AskCard['questions'] = [
    { id: 'a', kind: 'select', label: 'A', options: lined },
    { id: 'b', kind: 'select', multiple: true, label: 'B', options: lined },
    { id: 'c', kind: 'ranking', label: 'C', options: lined },
    { id: 'd', kind: 'allocation', label: 'D', options: lined, total: 100, step: 10 },
    { id: 'e', kind: 'constraint_list', label: 'E', options: lined },
    { id: 'f', kind: 'media_upload', label: 'F', min: 1, max: 2, slots: lined },
  ];
  for (const question of listed) {
    const html = await draw({ title: 't', questions: [question] });
    assertEquals(html.split('By the window').length - 1, 1, question.kind);
    assert(html.includes('Pothos'), question.kind);
  }
});

Deno.test("a choice's words are never cut to one line, in any list of options", async () => {
  const css = await Deno.readTextFile(
    new URL(import.meta.resolve('../../react/node_modules/@astryxdesign/core/dist/astryx.css')),
  );
  const oneLine = [...css.matchAll(/\.([\w-]+)[^{},]*\{white-space:nowrap\}/g)].map((m) => m[1]);
  assert(oneLine.length > 0);
  const options = [{ id: 'a', label: 'Only the ones still growing', description: 'By the window' }];
  const lists = [
    { id: 'q', kind: 'select', label: 'Which?', options },
    { id: 'q', kind: 'select', multiple: true, label: 'Which?', options },
    { id: 'q', kind: 'ranking', label: 'Which first?', options },
  ] as AskCard['questions'];
  for (const question of lists) {
    const drawn = await composer('row');
    await drawn.render(askOf({ title: 'Plants', questions: [question] }));
    const words = [...drawn.host.querySelectorAll('[data-ask-fill] span')].filter((span) =>
      ['Only the ones still growing', 'By the window'].includes(span.textContent ?? ''),
    );
    assert(words.length >= 2, question.kind);
    for (const span of words)
      assert(!oneLine.some((name) => span.classList.contains(name)), question.kind);
    await drawn.close();
  }
});

Deno.test('a budget not all placed says how much is left, at its count, and nothing else', async () => {
  const drawn = composer('stacked');
  await drawn.render(
    askOf(
      oneOf({ id: 'a', kind: 'allocation', label: 'Spend', options: PLANTS, total: 100, step: 10 }),
      { asked: { allows: { ...ALLOWS, agentDecides: false } } },
    ),
  );
  await press(drawn.host, 'button[aria-label="More"]');
  await press(drawn.host, '[data-ask-primary]');
  assert(drawn.host.textContent?.includes('Spend'), 'the card stays on the question');
  assertEquals(drawn.host.querySelector('[data-ask-why]')?.textContent, '90 left to place');
  assert(
    !drawn.host.textContent?.includes('Answer this to go on.'),
    'the card adds no line of its own',
  );
  await drawn.close();
});

Deno.test('a card opens on the draft it is given, answers and all', async () => {
  const html = await draw(CARD, {
    defaultDraft: {
      step: 1,
      answers: {
        who: { questionId: 'who', kind: 'textarea', mode: 'answered', value: 'Two of us' },
      },
    },
  });
  assert(html.includes('Who comes?'));
  assert(html.includes('2/2'));
  assert(html.includes('Two of us'));
  assert(html.includes('>Back<'));
  assert(!html.includes('←'));
  assert(html.includes('Send answers'));
});

Deno.test('the composer is the card: one surface, the same element, in either layout', async () => {
  for (const [layout, surface] of [
    ['stacked', '.astryx-chat-composer'],
    ['row', '.theorem-composer-surface'],
  ] as const) {
    const drawn = await composer(layout);
    await drawn.render(undefined);
    const before = drawn.host.querySelector(surface);
    assert(before, layout);
    assert(!before.hasAttribute('data-theorem-ask'));
    await drawn.render(askOf(CARD));
    const asked = drawn.host.querySelector(surface);
    assertEquals(asked, before, `${layout}: the card is the composer grown, not another one`);
    assert(asked?.hasAttribute('data-theorem-ask'));
    assert(drawn.host.textContent?.includes('When do you go?'));
    await drawn.render(undefined);
    assertEquals(drawn.host.querySelector(surface), before);
    assert(!before.hasAttribute('data-theorem-ask'));
    await drawn.close();
  }
});

Deno.test("the row's attach button is a part with a class of its own, which the card has not", async () => {
  const drawn = composer('row');
  const more = {
    iface: { ...IFACE, inputs: { text: true, attachments: { accept: ['image/*'] } } },
  };
  const attach = () =>
    drawn.host.querySelector('.theorem-composer-surface .theorem-composer-attach');
  await drawn.render(undefined, more);
  assert(attach()?.querySelector('button'), 'the attach button is in it');
  assert(!attach()?.querySelector('textarea, [contenteditable]'), 'and the field is not');
  await drawn.render(askOf(CARD), more);
  assertEquals(attach(), null);
  await drawn.close();
});

Deno.test('answers waiting to go have no Edit: they change on their card', async () => {
  const waiting = (id: string, draft: Record<string, unknown>) => ({
    id,
    kind: 'queue',
    draft,
    createdAt: 1,
    updatedAt: 1,
  });
  const drawn = await composer('stacked');
  await drawn.render(undefined, {
    isStreaming: true,
    pendingMessages: [
      waiting('words', { text: 'And the soil?' }),
      waiting('answers', {
        text: 'When do you go?\nFall',
        answers: { callId: 'call-1', status: 'skipped' },
      }),
    ],
  });
  const edits = drawn.host.querySelectorAll('button[aria-label="Edit"]');
  assertEquals(edits.length, 1);
  await drawn.close();
});
