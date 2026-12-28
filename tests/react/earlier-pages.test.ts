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
  Object.defineProperty(globalThis, key, { value: bound, configurable: true, writable: true });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

/** Every watcher the transcript made: what it watches, from which view, and how far out. */
type Watcher = {
  rows: Element[];
  root: Element | null;
  rootMargin: string;
  open: boolean;
  fire: (isIntersecting: boolean) => void;
};
const watchers: Watcher[] = [];
Object.assign(globalThis, {
  IntersectionObserver: class {
    #watcher: Watcher;
    constructor(
      seen: (entries: { isIntersecting: boolean }[]) => void,
      options: { root?: Element | null; rootMargin?: string },
    ) {
      this.#watcher = {
        rows: [],
        root: options.root ?? null,
        rootMargin: options.rootMargin ?? '',
        open: true,
        fire: (isIntersecting) => seen([{ isIntersecting }]),
      };
      watchers.push(this.#watcher);
    }
    observe(row: Element) {
      this.#watcher.rows.push(row);
    }
    disconnect() {
      this.#watcher.open = false;
    }
  },
});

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

const ROW = 100;
const LINE = 30;
const LOADING = 'Loading earlier messages…';
const FAILED = "Couldn't load earlier messages.";

/**
 * A page with no layout of its own, laid out here: in the view that scrolls the transcript, each
 * message is `ROW` tall and the line above them `LINE`, top to bottom in the order they are drawn.
 */
function laidOut(scroller: HTMLElement) {
  let scrollTop = 0;
  Object.defineProperty(scroller, 'scrollTop', {
    get: () => scrollTop,
    set: (value: number) => {
      scrollTop = value;
    },
  });
  const rowsOf = () => {
    const list = scroller.querySelector('[role="log"]');
    return [...(list?.firstElementChild?.children ?? [])].filter(
      (row) => row.getAttribute('aria-hidden') !== 'true',
    );
  };
  const loadingShown = () => scroller.textContent?.includes(LOADING) === true;
  const failedShown = () => scroller.textContent?.includes(FAILED) === true;
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    const at = rowsOf().indexOf(this);
    if (at < 0) return original.call(this);
    const top = (loadingShown() || failedShown() ? LINE : 0) + at * ROW - scrollTop;
    return {
      top,
      bottom: top + ROW,
      left: 0,
      right: 0,
      width: 0,
      height: ROW,
      x: 0,
      y: top,
    } as DOMRect;
  };
  return {
    rows: rowsOf,
    /** Where the message that reads `text` sits in the view. */
    topOf: (text: string) =>
      rowsOf()
        .find((row) => row.textContent?.includes(text))
        ?.getBoundingClientRect().top,
    scrollTo: (top: number) => {
      scrollTop = top;
      scroller.dispatchEvent(new Event('scroll'));
    },
    loadingShown,
    failedShown,
    restore: () => {
      HTMLElement.prototype.getBoundingClientRect = original;
    },
  };
}

/** Replies `from` up to `to`: the person's message, then the answer, each a message of its own. */
function replies(from: number, to: number) {
  return Array.from({ length: to - from }, (_, k) => from + k).flatMap((n) => [
    { id: `user-${n}`, kind: 'user-text', text: `message ${n}` },
    { id: `text-${n}`, kind: 'text', text: `answer ${n}` },
    { id: `done-${n}`, kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 1, endedAt: 1 },
  ]);
}

/** A transcript in a view that scrolls it, drawn by `draw` each time a test changes its props. */
function mounted() {
  watchers.length = 0;
  const scroller = document.body.appendChild(document.createElement('div'));
  scroller.style.overflowY = 'auto';
  const host = scroller.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const layout = laidOut(scroller);
  const draw = (props: Record<string, unknown>) =>
    act(() => root.render(h(ChatTranscript, { handle: 'Concierge', ...props })));
  const unmount = async () => {
    await act(() => root.unmount());
    layout.restore();
    scroller.remove();
  };
  return { scroller, layout, draw, unmount };
}

Deno.test('a transcript with older messages loads them once its first message comes within the view heights the app names', async () => {
  const { scroller, layout, draw, unmount } = mounted();
  let asked = 0;
  const onLoadEarlier = () => {
    asked += 1;
  };
  await draw({ blocks: replies(3, 5), earlier: 'more', onLoadEarlier, loadEarlierWithin: 1.5 });
  const open = watchers.filter((watcher) => watcher.open);
  assertEquals(open.length, 1);
  assertEquals(open[0]?.root, scroller);
  assertEquals(open[0]?.rootMargin, '150% 0px 0px 0px');
  assertEquals(open[0]?.rows, [layout.rows()[0]]);
  open[0]?.fire(false);
  assertEquals(asked, 0);
  open[0]?.fire(true);
  assertEquals(asked, 1);
  await unmount();
});

Deno.test('a page that fails says so above the messages, and asks again only when the person does', async () => {
  const { scroller, layout, draw, unmount } = mounted();
  let asked = 0;
  const onLoadEarlier = () => {
    asked += 1;
  };
  await draw({ blocks: replies(3, 5), earlier: 'more', onLoadEarlier });
  const [watcher] = watchers;
  watcher?.fire(true);
  await draw({ blocks: replies(3, 5), earlier: 'loading', onLoadEarlier });
  watcher?.fire(true);
  assertEquals(asked, 1, 'a page on its way was asked for again');
  const read = layout.topOf('message 3');
  await draw({ blocks: replies(3, 5), earlier: 'failed', onLoadEarlier });
  assertEquals(layout.loadingShown(), false);
  assertEquals(layout.failedShown(), true);
  assertEquals(layout.topOf('message 3'), read, 'the failed line moved the messages');
  watcher?.fire(false);
  watcher?.fire(true);
  assertEquals(asked, 1, 'a page that failed was asked for with no press');
  const press = [...scroller.querySelectorAll('button, a')].find(
    (one) => one.textContent === 'Try again',
  );
  await act(() => (press as HTMLElement).click());
  assertEquals(asked, 2);
  await unmount();
});

Deno.test('a transcript that starts the conversation watches nothing and shows nothing above it', async () => {
  const { layout, draw, unmount } = mounted();
  await draw({ blocks: replies(0, 2), earlier: 'none', onLoadEarlier: () => {} });
  await draw({ blocks: replies(0, 2) });
  assertEquals(
    watchers.filter((watcher) => watcher.open),
    [],
  );
  assertEquals(layout.loadingShown(), false);
  await unmount();
});

Deno.test('a page that lands above keeps the message read where it was, through the loading line and a scroll', async () => {
  const { layout, draw, unmount } = mounted();
  const onLoadEarlier = () => {};
  await draw({ blocks: replies(3, 5), earlier: 'more', onLoadEarlier });
  const before = layout.topOf('message 3');
  await draw({ blocks: replies(3, 5), earlier: 'loading', onLoadEarlier });
  assertEquals(layout.loadingShown(), true);
  assertEquals(layout.topOf('message 3'), before, 'the loading line pushed the messages down');
  layout.scrollTo(LINE + 40);
  const scrolled = layout.topOf('message 3');
  await draw({ blocks: replies(1, 5), earlier: 'more', onLoadEarlier });
  assertEquals(layout.loadingShown(), false);
  assertEquals(layout.topOf('message 3'), scrolled, 'the page pushed the messages down');
  // The new first message is the one watched next.
  const open = watchers.filter((watcher) => watcher.open);
  assertEquals(open.at(-1)?.rows[0]?.textContent?.includes('message 1'), true);
  await draw({ blocks: replies(0, 5), earlier: 'none', onLoadEarlier });
  assertEquals(layout.topOf('message 3'), scrolled, 'the last page pushed the messages down');
  await unmount();
});

Deno.test("the loading line is Theorem's, or the app's, or nothing", async () => {
  for (const [slots, shown] of [
    [undefined, LOADING],
    [{ loadingEarlier: () => h('em', null, 'Fetching') }, 'Fetching'],
    [{ loadingEarlier: () => null }, ''],
  ] as const) {
    const { scroller, draw, unmount } = mounted();
    await draw({ blocks: replies(3, 4), earlier: 'loading', onLoadEarlier: () => {}, slots });
    const top = scroller.firstElementChild?.firstElementChild;
    const line = top?.getAttribute('role') === 'log' ? '' : (top?.textContent ?? '');
    assertEquals(line, shown);
    await unmount();
  }
});

Deno.test("the failed line is the app's when it draws one, and asks again from it", async () => {
  const { scroller, draw, unmount } = mounted();
  let asked = 0;
  const onLoadEarlier = () => {
    asked += 1;
  };
  const slots = {
    earlierFailed: ({ retry }: { retry: () => void }) => h('button', { onClick: retry }, 'Again'),
  };
  await draw({ blocks: replies(3, 4), earlier: 'failed', onLoadEarlier, slots });
  assertEquals(scroller.textContent?.includes(FAILED), false);
  const press = [...scroller.querySelectorAll('button')].find((one) => one.textContent === 'Again');
  await act(() => press?.click());
  assertEquals(asked, 1);
  await unmount();
});
