/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { withCards } from '../fixtures/awaiting.ts';

const win = new Window({ url: 'http://localhost/' });
for (const key of [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLDivElement',
  'Text',
  'Range',
  'Selection',
  'MutationObserver',
  'getComputedStyle',
  'matchMedia',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'NodeFilter',
  'DocumentFragment',
  'Event',
  'KeyboardEvent',
  'InputEvent',
  'MouseEvent',
]) {
  const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
  const bound = /^(get|request|cancel|match)/.test(key)
    ? (value as (...args: unknown[]) => unknown).bind(win)
    : value;
  Object.defineProperty(globalThis, key, { value: bound, configurable: true, writable: true });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { createRoot } = await load(`${react}/react-dom/client.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { act, createElement: h } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test

const prompt = { id: 'u1', kind: 'user-text', text: 'Hi' };
const failure = { error: 'Orchid could not be reached.', errorKind: 'unavailable' };

/** The transcript with `outgoing` among it: its text, and the ids Retry and Edit were pressed for. */
async function drawn(outgoing: readonly unknown[], props: Record<string, unknown> = {}) {
  const retried: string[] = [];
  const edited: string[] = [];
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(() =>
    root.render(
      h(ChatTranscript, {
        blocks: [prompt],
        handle: 'Orchid',
        outgoing,
        onRetry: (id: string) => retried.push(id),
        onEdit: (id: string) => edited.push(id),
        ...props,
      }),
    ),
  );
  const press = async (name: string) => {
    const button = [...host.querySelectorAll('button')].find((b) => b.textContent === name);
    assert(button, `a ${name} button`);
    await act(() => button.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  };
  const close = async () => {
    await act(() => root.unmount());
    host.remove();
  };
  return { host, retried, edited, press, close };
}

const spots = { id: 'm1', kind: 'user-text', text: 'My orchid has spots' };

// why: Sent after the transcript was drawn, as a message sent from the page is.
const later = Date.now() + 60_000;

Deno.test('a Not sent message shows after the transcript with why, Retry and Edit, and no time or copy button', async () => {
  const view = await drawn([
    {
      id: 'm1',
      draft: { text: 'My orchid has spots' },
      at: later,
      blocks: [spots],
      status: 'not_sent',
      failure,
    },
  ]);
  const text = view.host.textContent ?? '';
  assert(text.indexOf('Hi') < text.indexOf('My orchid has spots'), 'after the transcript');
  assert(text.includes('Not sent'));
  assert(text.includes('Orchid could not be reached.'));
  // why: It was never sent, so it has no sent time and nothing to copy as sent.
  assertEquals(
    text.slice(text.indexOf('My orchid has spots')),
    'My orchid has spotsNot sentRetryEditOrchid could not be reached.',
  );
  await view.press('Retry');
  await view.press('Edit');
  assertEquals(view.retried, ['m1']);
  assertEquals(view.edited, ['m1']);
  await view.close();
});

Deno.test('a Not sent message has no Edit where the chat cannot edit, and no line for no reason', async () => {
  const message = { id: 'm1', draft: { text: spots.text }, at: later, blocks: [spots] };
  const unnamed = { ...message, status: 'not_sent', failure: { ...failure, error: '' } };
  const view = await drawn([unnamed], { onEdit: undefined });
  const text = view.host.textContent ?? '';
  assertEquals(text.slice(text.indexOf(spots.text)), 'My orchid has spotsNot sentRetry');
  await view.close();
});

Deno.test('answers to a card that were not sent offer Retry only: they change on the card', async () => {
  const answers = { callId: 'call-1', status: 'skipped' };
  const card = {
    title: 'your light',
    questions: [
      {
        id: 'sun',
        kind: 'select',
        label: 'Does it get afternoon sun?',
        options: [
          { id: 'yes', label: 'Yes' },
          { id: 'no', label: 'No' },
        ],
      },
    ],
  };
  const asked = {
    id: 'a0',
    kind: 'tool',
    tool: {
      name: 'ask_user_question',
      callId: 'call-1',
      arguments: {},
      state: {
        name: 'ask_user_question',
        callId: 'call-1',
        at: 1,
        phase: 'complete',
        output: {
          status: 'awaiting_user_input',
          kind: 'questions',
          prompt: 'Light',
          card,
          allows: { agentDecides: true, somethingElse: true, skip: true },
          resolved: [],
        },
      },
    },
  };
  const view = await drawn(
    [
      {
        id: 'm1',
        draft: { text: 'I skipped these questions.', answers },
        at: later,
        blocks: [{ id: 'a1', kind: 'user-text', text: 'I skipped these questions.', answers }],
        status: 'not_sent',
        failure,
      },
    ],
    { blocks: withCards([prompt, asked] as TranscriptBlock[]) },
  );
  const text = view.host.textContent ?? '';
  // why: The answers hang under the call that asked, not in a message of the person's own.
  assert(
    text.includes('Asked about your lightSkippedNot sentRetryOrchid could not be reached.'),
    text,
  );
  assertEquals(text.includes('I skipped these questions.'), false);
  assertEquals(
    [...view.host.querySelectorAll('button')].some((b) => b.textContent === 'Edit'),
    false,
  );
  await view.press('Retry');
  assertEquals(view.retried, ['m1']);
  await view.close();
});

Deno.test('a message on its way shows sending, with no Retry or Edit', async () => {
  const view = await drawn([
    {
      id: 'm1',
      draft: { text: 'My orchid has spots' },
      at: later,
      blocks: [spots],
      status: 'sending',
    },
  ]);
  const text = view.host.textContent ?? '';
  assert(text.includes('My orchid has spots'));
  assert(!text.includes('Not sent'));
  assertEquals(
    [...view.host.querySelectorAll('button')].filter((b) => b.textContent === 'Retry').length,
    0,
  );
  await view.close();
});

Deno.test('a Not sent message stays where it was sent, among the messages said before and after it', async () => {
  const said = (id: string, kind: string, text: string, at: number) => ({
    id,
    kind,
    text,
    host: { at },
  });
  const view = await drawn(
    [
      {
        id: 'm1',
        draft: { text: 'My orchid has spots' },
        at: 200,
        blocks: [spots],
        status: 'not_sent',
        failure,
      },
    ],
    {
      blocks: [
        said('u1', 'user-text', 'First', 100),
        said('a1', 'text', 'An answer', 150),
        said('u2', 'user-text', 'Second', 300),
        said('a2', 'text', 'Another answer', 350),
      ],
      turnTimeOf: (host: { at: number }) => host.at,
    },
  );
  const text = view.host.textContent ?? '';
  const order = ['First', 'An answer', 'My orchid has spots', 'Second', 'Another answer'].map(
    (words) => text.indexOf(words),
  );
  assert(
    order.every((at, i) => at >= 0 && (i === 0 || at > (order[i - 1] ?? 0))),
    `in the order said: ${order}`,
  );
  await view.close();
});
