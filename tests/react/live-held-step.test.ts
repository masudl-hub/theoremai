/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assertEquals } from '@std/assert';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const key of ['window', 'document', 'navigator', 'Node', 'Element', 'HTMLElement', 'Text']) {
  const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// why: The hold's clock is the test's, so a hold ends only when the test moves time on.
let timers = new Map<number, { at: number; run: () => void }>();
let now = 0;
let nextId = 0;
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
Object.assign(globalThis, {
  setTimeout: (run: () => void, ms: number) => {
    nextId += 1;
    timers.set(nextId, { at: now + ms, run });
    return nextId;
  },
  clearTimeout: (id: number) => {
    timers.delete(id);
  },
});
function advance(ms: number): void {
  now += ms;
  const due = [...timers.entries()].filter(([, timer]) => timer.at <= now);
  timers = new Map([...timers].filter(([, timer]) => timer.at > now));
  for (const [, timer] of due) timer.run();
}

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { createRoot } = await load(`${react}/react-dom/client.js`);
const { useHeldStep } = await load('../../react/src/components/live/use-held-step.ts');
const { act, createElement: h } = React.default ?? React;

type Step = { callId: string; name: string };
let shown: Step | null = null;
function Probe({ step, holdMs }: { step: Step | null; holdMs: number | undefined }) {
  shown = useHeldStep(step, holdMs);
  return null;
}

Deno.test('a held step stays for its hold, a later one starts its own, and no hold holds none', async () => {
  const host = document.createElement('div') as unknown as HTMLElement;
  const root = createRoot(host);
  const draw = (step: Step | null, holdMs: number | undefined) =>
    act(() => {
      root.render(h(Probe, { step, holdMs }));
    });
  const first = { callId: 'c1', name: 'search_shops' };
  const second = { callId: 'c2', name: 'write_note' };

  await draw(first, 60_000);
  assertEquals(shown, first);
  await act(() => advance(59_999));
  assertEquals(shown, first);
  await draw(second, 60_000);
  await act(() => advance(1));
  assertEquals(shown, second);
  await act(() => advance(60_000));
  assertEquals(shown, null);

  await draw(first, undefined);
  assertEquals(shown, null);
  await act(() => root.unmount());
  Object.assign(globalThis, { setTimeout: realSetTimeout, clearTimeout: realClearTimeout });
});
