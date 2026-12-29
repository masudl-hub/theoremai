/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const key of ['window', 'document', 'navigator', 'Node', 'Element', 'HTMLElement', 'Text']) {
  const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// why: The frame clock is the test's, so a frame runs only when the test steps it.
let queued = new Map<number, FrameRequestCallback>();
let nextId = 0;
let asked = 0;
Object.assign(globalThis, {
  requestAnimationFrame: (callback: FrameRequestCallback) => {
    asked += 1;
    nextId += 1;
    queued.set(nextId, callback);
    return nextId;
  },
  cancelAnimationFrame: (id: number) => {
    queued.delete(id);
  },
});
let clock = 0;
function stepFrames(count: number): void {
  for (let index = 0; index < count; index++) {
    const due = queued;
    queued = new Map();
    clock += 16;
    for (const callback of due.values()) callback(clock);
  }
}

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { createRoot } = await load(`${react}/react-dom/client.js`);
const { InkWaveform } = await load('../../react/src/components/InkWaveform.tsx');
const { act, createElement: h } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

/** Gives each mounted line the `y2.baseVal` the painter writes, which happy-dom lacks. */
function paintable(root: HTMLElement): Array<{ value: number }> {
  return [...root.querySelectorAll('line')].map((line) => {
    const y2 = { baseVal: { value: 0 } };
    Object.defineProperty(line, 'y2', { value: y2, configurable: true });
    return y2.baseVal;
  });
}

Deno.test('a frozen wave stops asking for frames once its bars settle, and a thaw starts it again', async () => {
  const host = document.createElement('div') as unknown as HTMLElement;
  document.body.appendChild(host as unknown as Node);
  const root = createRoot(host);
  const draw = (frozen: boolean) =>
    h(InkWaveform, { status: 'connected', frozen, variant: 'pill' });

  // why: The painter reads a line's y2 only inside a frame, and no frame runs until the test steps one.
  await act(() => {
    root.render(draw(true));
  });
  const live = paintable(host);
  assert(live.length > 0);

  stepFrames(200);
  assertEquals(queued.size, 0, 'a settled frozen wave asks for no frame');
  const settled = asked;
  const still = live.map((bar) => bar.value);
  stepFrames(10);
  assertEquals(asked, settled);

  await act(() => {
    root.render(draw(false));
  });
  assertEquals(queued.size, 1, 'a thaw asks for a frame');
  stepFrames(30);
  assertEquals(queued.size, 1, 'a live wave keeps asking');
  assert(
    live.some((bar, index) => bar.value !== still[index]),
    'the thawed bars move',
  );

  await act(() => {
    root.render(draw(true));
  });
  stepFrames(200);
  assertEquals(queued.size, 0, 'a refrozen wave settles again');

  await act(() => {
    root.unmount();
  });
});

Deno.test('with motion reduced, the bars follow the voice slowly', async () => {
  const moved = async (matches: boolean) => {
    Object.assign(globalThis, { matchMedia: () => ({ matches }) });
    const host = document.createElement('div') as unknown as HTMLElement;
    document.body.appendChild(host as unknown as Node);
    const root = createRoot(host);
    await act(() => {
      root.render(h(InkWaveform, { status: 'speaking', variant: 'pill', getOutputLevel: () => 1 }));
    });
    const bars = paintable(host);
    clock = 0;
    stepFrames(1);
    const first = bars.map((bar) => bar.value);
    stepFrames(1);
    const by = bars.reduce((sum, bar, at) => sum + Math.abs(bar.value - (first[at] ?? 0)), 0);
    await act(() => {
      root.unmount();
    });
    return by;
  };
  const [calm, usual] = [await moved(true), await moved(false)];
  Reflect.deleteProperty(globalThis, 'matchMedia');
  assert(calm > 0, 'the bars still move');
  assert(calm < usual / 2, `${String(calm)} is much less than ${String(usual)}`);
});

Deno.test('a stretched wave keeps its line weight and its bars inside the box, at any size', async () => {
  for (const [variant, stretches] of [
    ['hero', true],
    ['pill', true],
    ['strip', true],
    ['default', false],
  ] as const) {
    const host = document.createElement('div') as unknown as HTMLElement;
    document.body.appendChild(host as unknown as Node);
    const root = createRoot(host);
    await act(() => {
      root.render(h(InkWaveform, { status: 'connected', variant }));
    });
    const svg = host.querySelector('svg');
    assert(svg);
    // why: 'slice' crops the tallest bars off the top of a box wider than the drawing.
    assertEquals(svg.getAttribute('preserveAspectRatio') === 'none', stretches, variant);
    for (const line of host.querySelectorAll('line')) {
      assertEquals(line.getAttribute('stroke-linecap'), 'butt');
      assertEquals(
        line.getAttribute('vector-effect'),
        stretches ? 'non-scaling-stroke' : null,
        variant,
      );
      assert(Number(line.getAttribute('y2')) > 0, 'a bar stops below the top of the box');
    }
    await act(() => {
      root.unmount();
    });
  }
});
