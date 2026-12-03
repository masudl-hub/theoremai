/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assertEquals } from '@std/assert';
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
]) {
  const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
  const bound = /^(get|request|cancel|match)/.test(key)
    ? (value as (...args: unknown[]) => unknown).bind(win)
    : value;
  Object.defineProperty(globalThis, key, {
    value: bound,
    configurable: true,
    writable: true,
  });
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

type Part = {
  sender: string;
  blocks: { id: string }[];
  message: unknown[];
  streaming: boolean;
};

/** What the slot was given for each part, and the text the transcript drew. */
async function draw(blocks: readonly unknown[]) {
  const parts: Part[] = [];
  const afterPart = (part: Part) => {
    parts.push(part);
    return h('span', { 'data-after': '' }, `after ${part.blocks.map((b) => b.id).join('+')}`);
  };
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(() =>
    root.render(
      h(ChatTranscript, {
        blocks,
        handle: 'Harbor',
        stepLayout: 'inline',
        slots: { afterPart },
      }),
    ),
  );
  const drawn = [...host.querySelectorAll('[data-after]')].map((node) => node.textContent);
  await act(() => root.unmount());
  host.remove();
  return { parts, drawn };
}

const call = {
  id: 'tool-op-1',
  kind: 'tool',
  tool: {
    name: 'book_room',
    callId: 'call-1',
    state: { phase: 'complete', output: {} },
  },
};

Deno.test("the afterPart slot draws after each of the person's blocks in a shared message", async () => {
  const first = { id: 'u1', kind: 'user-text', text: 'Hi' };
  const second = { id: 'u2', kind: 'user-text', text: 'Still there?' };
  const { parts, drawn } = await draw([first, second]);
  assertEquals(drawn, ['after u1', 'after u2']);
  assertEquals(
    parts.map((part) => [part.sender, part.message.length, part.streaming]),
    [
      ['user', 2, false],
      ['user', 2, false],
    ],
  );
});

Deno.test('the afterPart slot draws after each part of a reply, a run of calls as one part', async () => {
  const prompt = { id: 'u1', kind: 'user-text', text: 'Book it' };
  const before = { id: 'a1', kind: 'text', text: 'On it.' };
  const second = {
    ...call,
    id: 'tool-op-2',
    tool: { ...call.tool, callId: 'call-2' },
  };
  const after = { id: 'a2', kind: 'text', text: 'Booked.' };
  const { drawn } = await draw([prompt, before, call, second, after]);
  assertEquals(drawn, ['after u1', 'after a1', 'after tool-op-1+tool-op-2', 'after a2']);
});
