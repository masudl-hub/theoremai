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
  'HTMLButtonElement',
  'Text',
  'Range',
  'Selection',
  'MutationObserver',
  'getComputedStyle',
  'matchMedia',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'IntersectionObserver',
  'NodeFilter',
  'DocumentFragment',
  'Event',
  'FocusEvent',
  'PointerEvent',
  'KeyboardEvent',
  'MouseEvent',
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
const { act, createElement: h } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const HOUR_MS = 3_600_000;
// why: Times an hour old draw Astryx's relative time, not the first minute's "now".
const clock = { timeOf: () => Date.now() - HOUR_MS, replyStart: () => undefined };

/** `count` exchanges, each a prompt and its reply. */
function exchanges(count: number): unknown[] {
  return Array.from({ length: count }, (_, index) => [
    { id: `u${String(index)}`, kind: 'user-text', text: `Question ${String(index)}` },
    { id: `a${String(index)}`, kind: 'text', text: `Answer ${String(index)}` },
  ]).flat();
}

/** Intervals started and not yet cleared, counted from here on. */
function countIntervals(): { live: () => number; restore: () => void } {
  const live = new Set<unknown>();
  const { setInterval: start, clearInterval: clear } = globalThis;
  globalThis.setInterval = ((...args: Parameters<typeof start>) => {
    const id = start(...args);
    live.add(id);
    return id;
  }) as typeof start;
  globalThis.clearInterval = ((id: Parameters<typeof clear>[0]) => {
    live.delete(id);
    clear(id);
  }) as typeof clear;
  return {
    live: () => live.size,
    restore: () => {
      globalThis.setInterval = start;
      globalThis.clearInterval = clear;
    },
  };
}

type Drawn = {
  host: HTMLElement;
  tooltips: () => number;
  times: () => number;
  intervals: () => number;
  copyButtons: () => HTMLButtonElement[];
  done: () => Promise<void>;
};

async function draw(count: number): Promise<Drawn> {
  const intervals = countIntervals();
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(() =>
    root.render(h(ChatTranscript, { blocks: exchanges(count), streaming: false, clock })),
  );
  return {
    host,
    tooltips: () => host.querySelectorAll('[role="tooltip"]').length,
    times: () => host.querySelectorAll('time').length,
    intervals: intervals.live,
    copyButtons: () => [...host.querySelectorAll<HTMLButtonElement>('button[aria-label="Copy"]')],
    done: async () => {
      await act(() => root.unmount());
      host.remove();
      intervals.restore();
    },
  };
}

/** Draws `count` exchanges, runs `check` on them, and always takes them down again. */
async function withDrawn(
  count: number,
  check: (drawn: Drawn) => void | Promise<void>,
): Promise<void> {
  const drawn = await draw(count);
  try {
    await check(drawn);
  } finally {
    await drawn.done();
  }
}

const pointer = (type: string) =>
  new PointerEvent(type, { bubbles: true, pointerType: 'mouse', relatedTarget: null });

const touch = (type: string) => new PointerEvent(type, { bubbles: true, pointerType: 'touch' });

/** A finger's tap: it goes down and up on `target`, and its click lands on `clicked`. */
async function tap(target: Element, clicked: Element = target): Promise<void> {
  await act(() => target.dispatchEvent(touch('pointerdown')));
  await act(() => target.dispatchEvent(touch('pointerup')));
  await act(async () => {
    clicked.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
    await Promise.resolve();
  });
}

/** Runs `check` on a page whose pointer can or cannot hover, with what it copies. */
async function withPointer(
  canHover: boolean,
  check: (copied: readonly string[]) => Promise<void>,
): Promise<void> {
  const { matchMedia } = globalThis;
  const { clipboard } = navigator;
  const copied: string[] = [];
  globalThis.matchMedia = ((query: string) =>
    query === '(hover: none)'
      ? { ...matchMedia(query), matches: !canHover }
      : matchMedia(query)) as typeof matchMedia;
  Object.defineProperty(navigator, 'clipboard', {
    value: { writeText: (text: string) => Promise.resolve(void copied.push(text)) },
    configurable: true,
  });
  try {
    await check(copied);
  } finally {
    globalThis.matchMedia = matchMedia;
    Object.defineProperty(navigator, 'clipboard', { value: clipboard, configurable: true });
  }
}

/** Astryx's default tooltip show delay, in ms (`delay` in its `useTooltip`). */
const TOOLTIP_DELAY_MS = 200;

/** A mouse that comes onto `target` and moves there, held past the tooltip's show delay. */
async function hover(target: Element): Promise<void> {
  await act(() => target.dispatchEvent(pointer('pointerover')));
  // why: Astryx opens a tooltip only on a pointer that enters and then moves over its trigger.
  for (const type of ['pointerenter', 'mouseenter', 'pointermove']) {
    await act(() =>
      target.dispatchEvent(
        new PointerEvent(type, { pointerType: 'mouse', clientX: 1, clientY: 1 }),
      ),
    );
  }
  await act(() => new Promise((settle) => setTimeout(settle, TOOLTIP_DELAY_MS + 50)));
}

Deno.test('a message nobody shows holds no tooltip and runs no clock', async () => {
  let fewCost: { tooltips: number; intervals: number } | undefined;
  await withDrawn(5, (few) => {
    assertEquals(few.times(), 10);
    fewCost = { tooltips: few.tooltips(), intervals: few.intervals() };
  });
  await withDrawn(40, (many) => {
    assertEquals(many.times(), 80);
    // why: Only the newest message shows its details as it lands; the other 79 cost nothing more.
    assertEquals({ tooltips: many.tooltips(), intervals: many.intervals() }, fewCost);
  });
});

Deno.test('hovering a message mounts its tooltips and live time; leaving it lets them go', async () => {
  await withDrawn(20, async (drawn) => {
    const before = { tooltips: drawn.tooltips(), intervals: drawn.intervals() };
    const button = drawn.copyButtons()[0];
    assert(button);
    await hover(button);
    assert(drawn.tooltips() > before.tooltips);
    assertEquals(drawn.intervals(), before.intervals + 1);
    assertEquals(drawn.copyButtons()[0], button);
    await act(() => button.dispatchEvent(pointer('pointerout')));
    assertEquals({ tooltips: drawn.tooltips(), intervals: drawn.intervals() }, before);
  });
});

Deno.test('focus that shows a message stays on its copy button', async () => {
  await withDrawn(20, async (drawn) => {
    const button = drawn.copyButtons()[0];
    assert(button);
    const before = drawn.tooltips();
    await act(() => button.focus());
    assertEquals(document.activeElement, button);
    assertEquals(drawn.copyButtons()[0], button);
    assert(drawn.tooltips() > before);
    assert(
      [...drawn.host.querySelectorAll('[role="tooltip"]')].some(
        (tip) => tip.textContent === 'Copy',
      ),
    );
  });
});

Deno.test('a tap opens no tooltip on the copy button, though the browser then acts as a mouse', async () => {
  await withPointer(false, () =>
    withDrawn(20, async (drawn) => {
      const button = drawn.copyButtons()[0];
      const message = button?.closest('article');
      assert(button && message);
      const before = drawn.tooltips();
      await tap(message, button);
      assertEquals(button.style.pointerEvents, '');
      // The mouse events a browser sends after a tap carry no pointer type.
      await act(async () => {
        for (const type of ['mouseenter', 'mousemove'])
          button.dispatchEvent(new MouseEvent(type, { bubbles: true, movementX: 1 }));
        await new Promise((resolve) => setTimeout(resolve, TOOLTIP_DELAY_MS + 50));
      });
      assertEquals(drawn.tooltips(), before);
    }),
  );
});

Deno.test('a tap on a shown time keeps the details and its hover card', async () => {
  await withDrawn(20, async (drawn) => {
    const time = drawn.host.querySelector('time');
    assert(time);
    await tap(time.parentElement ?? time);
    const shown = drawn.host.querySelector('time[tabindex]');
    assert(shown, 'a tap shows the details');
    const intervals = drawn.intervals();
    await tap(shown);
    assertEquals(drawn.host.querySelector('time[tabindex]'), shown);
    assertEquals(drawn.intervals(), intervals);
  });
});

Deno.test('on a touch screen a hidden copy button takes no tap, and the tap that shows it does not copy', async () => {
  await withPointer(false, (copied) =>
    withDrawn(20, async (drawn) => {
      const button = drawn.copyButtons()[0];
      const message = button?.closest('article');
      assert(button && message);
      assertEquals(button.style.pointerEvents, 'none');

      await tap(message, button);
      assertEquals(button.style.pointerEvents, '');
      assertEquals(copied, []);

      await tap(button);
      assertEquals(copied, ['Question 0']);

      await tap(message);
      assertEquals(button.style.pointerEvents, 'none');
    }),
  );
});

Deno.test('a hidden copy button on a touch screen stays named, and takes focus and a press with no pointer', async () => {
  await withPointer(false, (copied) =>
    withDrawn(20, async (drawn) => {
      const button = drawn.copyButtons()[0];
      assert(button);
      assertEquals(button.closest('[aria-hidden="true"], [inert]'), null);
      assert(button.tabIndex >= 0);
      await act(async () => {
        button.click();
        await Promise.resolve();
      });
      assertEquals(copied, ['Question 0']);
      await act(() => button.focus());
      assertEquals(button.style.pointerEvents, '');
    }),
  );
});

Deno.test('where a pointer can hover, a hidden copy button takes the pointer', async () => {
  await withPointer(true, () =>
    withDrawn(20, (drawn) => {
      assertEquals(drawn.copyButtons()[0]?.style.pointerEvents, '');
    }),
  );
});
