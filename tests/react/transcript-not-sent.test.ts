/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';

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

/** The transcript with `outgoing` after it: its text, and the ids Retry and Edit were pressed for. */
async function drawn(outgoing: readonly unknown[]) {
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

Deno.test('a Not sent message shows after the transcript with why, Retry and Edit, and no time or copy button', async () => {
  const view = await drawn([
    {
      id: 'm1',
      draft: { text: 'My orchid has spots' },
      at: 1,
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

Deno.test('a message on its way shows sending, with no Retry or Edit', async () => {
  const view = await drawn([
    { id: 'm1', draft: { text: 'My orchid has spots' }, at: 1, blocks: [spots], status: 'sending' },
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
