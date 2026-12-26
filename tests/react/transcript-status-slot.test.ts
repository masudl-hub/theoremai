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
const { act, createElement: h, useEffect } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const prompt = { id: 'u1', kind: 'user-text', text: 'Hi' };
const words = { id: 'a2', kind: 'text', text: 'On it.' };
const call = {
  id: 'tool-op-1',
  kind: 'tool',
  tool: { name: 'book_room', callId: 'call-1', state: { phase: 'complete', output: {} } },
};
const done = {
  id: 'a9',
  kind: 'turn-done',
  stop: { kind: 'completed' },
  workedMs: 1200,
  endedAt: Date.now(),
};

/** The live reply, then the same reply saved: what the status slot was given, and how often its words mounted. */
async function liveThenSaved(reply: readonly unknown[], liveFirst: readonly unknown[] = reply) {
  const seen: { words: string; streaming: boolean }[] = [];
  let mounts = 0;
  function Words(props: { words: string }) {
    useEffect(() => {
      mounts += 1;
    }, []);
    return h('span', { 'data-words': '' }, props.words);
  }
  const status = (given: { words: string; streaming: boolean }) => {
    seen.push(given);
    return h(Words, { words: given.words });
  };
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const draw = (blocks: readonly unknown[], streaming: boolean) =>
    h(ChatTranscript, { blocks, streaming, handle: 'Concierge', slots: { status } });
  await act(() => root.render(draw([prompt, ...liveFirst], true)));
  await act(() => root.render(draw([prompt, ...reply], true)));
  await new Promise((resolve) => setTimeout(resolve, 1100));
  await act(() => root.render(draw([prompt, ...reply, done], false)));
  const shown = host.querySelector('[data-words]')?.textContent;
  await act(() => root.unmount());
  host.remove();
  return { seen, mounts, shown };
}

for (const [name, reply] of [
  ['without a trace', [words]],
  ['with a trace', [call, words]],
] as const) {
  Deno.test(`the status slot's words stay mounted from working to worked, ${name}`, async () => {
    const { seen, mounts, shown } = await liveThenSaved(reply);
    assertEquals(mounts, 1);
    assert(seen.some((given) => given.streaming && given.words.startsWith('Working')));
    const last = seen.at(-1);
    assertEquals(last?.streaming, false);
    assertEquals(last?.words, 'Worked for 1.2s');
    assertEquals(shown, last?.words);
  });
}

Deno.test("the status slot's words mount again when the first call joins the trace", async () => {
  const { mounts, seen } = await liveThenSaved([call, words], [words]);
  assertEquals(mounts, 2);
  assertEquals(seen.at(-1)?.words, 'Worked for 1.2s');
});
