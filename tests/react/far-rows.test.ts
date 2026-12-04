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

type Entry = { target: Element; isIntersecting: boolean; boundingClientRect: DOMRect };

/** Every watcher the transcript made: what it watches, how far out, and how to report to it. */
type Watcher = {
  rows: Set<Element>;
  /** Whether each row was within reach when last reported; a row watched anew has no entry. */
  known: Map<Element, boolean>;
  rootMargin: string;
  open: boolean;
  report: (entries: Entry[]) => void;
};
const watchers: Watcher[] = [];
Object.assign(globalThis, {
  IntersectionObserver: class {
    #watcher: Watcher;
    constructor(seen: (entries: Entry[]) => void, options?: { rootMargin?: string }) {
      this.#watcher = {
        rows: new Set(),
        known: new Map(),
        rootMargin: options?.rootMargin ?? '',
        open: true,
        report: seen,
      };
      watchers.push(this.#watcher);
    }
    observe(row: Element) {
      this.#watcher.rows.add(row);
    }
    unobserve(row: Element) {
      this.#watcher.rows.delete(row);
      this.#watcher.known.delete(row);
    }
    disconnect() {
      this.#watcher.open = false;
      this.#watcher.rows.clear();
    }
  },
});

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { createRoot } = await load(`${react}/react-dom/client.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { ToolMediaProvider, useResolvedMedia } = await load('../../react/src/ui/tool-media.tsx');
const { act, createElement: h } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const ROW = 100;
const VIEW = 300;
const LINE = 30;
const LOADING = 'Loading earlier messages…';
const FAR = '[data-theorem-far-row]';

/** Replies `from` up to `to`: the person's message, then the answer, each a message of its own. */
function replies(from: number, to: number) {
  return Array.from({ length: to - from }, (_, k) => from + k).flatMap((n) => [
    { id: `user-${n}`, kind: 'user-text', text: `message ${n}.` },
    { id: `text-${n}`, kind: 'text', text: `answer ${n}.` },
    { id: `done-${n}`, kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 1, endedAt: 1 },
  ]);
}

/** Whether `row` reads `text`, and not a longer number that starts the same ("message 1" in "message 12."). */
const reads = (row: Element, text: string) => row.textContent?.includes(`${text}.`) === true;

/**
 * A page with no layout of its own, laid out here: a view `VIEW` tall scrolls the transcript, each
 * message is `ROW` tall unless `tall` says otherwise, empty room is as tall as its style says, and
 * the loading line is `LINE`, top to bottom in the order they are drawn.
 */
function laidOut(scroller: HTMLElement) {
  let scrollTop = 0;
  const tall = new Map<string, number>();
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
    ) as HTMLElement[];
  };
  const heightOf = (row: HTMLElement) => {
    if (row.matches(FAR)) return Number.parseFloat(row.style.height);
    for (const [text, height] of tall) if (reads(row, text)) return height;
    return ROW;
  };
  const loadingShown = () => scroller.textContent?.includes(LOADING) === true;
  const box = (top: number, height: number) =>
    ({ top, bottom: top + height, left: 0, right: 0, width: 0, height, x: 0, y: top }) as DOMRect;
  const original = HTMLElement.prototype.getBoundingClientRect;
  HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
    if (this === scroller) return box(0, VIEW);
    let top = (loadingShown() ? LINE : 0) - scrollTop;
    for (const row of rowsOf()) {
      if (row === this) return box(top, heightOf(row));
      top += heightOf(row);
    }
    return original.call(this);
  };
  const topOf = (text: string) =>
    rowsOf()
      .find((row) => !row.matches(FAR) && reads(row, text))
      ?.getBoundingClientRect().top;
  return {
    rows: rowsOf,
    topOf,
    /** Where the row at `at` sits in the view, drawn or not. */
    topAt: (at: number) => rowsOf()[at]?.getBoundingClientRect().top,
    tall,
    get scrollTop() {
      return scrollTop;
    },
    scrollTo: (top: number) => {
      scrollTop = top;
      scroller.dispatchEvent(new Event('scroll'));
    },
    restore: () => {
      HTMLElement.prototype.getBoundingClientRect = original;
    },
  };
}

/** The watcher that decides which rows are drawn: its margin names no left or right of its own. */
const drawing = () =>
  watchers.find((watcher) => watcher.open && watcher.rootMargin.split(' ').length === 2);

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
  /**
   * Tells the drawing watcher of its rows that crossed the edge of `within` views from the view, or
   * that it watches anew, as a browser would.
   */
  const tell = (within: number) => {
    const watcher = drawing();
    if (!watcher) return;
    const margin = within * VIEW;
    const entries = [...watcher.rows].flatMap((target) => {
      const boundingClientRect = target.getBoundingClientRect();
      const isIntersecting =
        boundingClientRect.bottom > -margin && boundingClientRect.top < VIEW + margin;
      if (watcher.known.get(target) === isIntersecting) return [];
      watcher.known.set(target, isIntersecting);
      return [{ target, isIntersecting, boundingClientRect }];
    });
    if (entries.length > 0) watcher.report(entries);
  };
  const report = (within: number) => act(() => tell(within));
  const unmount = async () => {
    await act(() => root.unmount());
    layout.restore();
    scroller.remove();
  };
  return { scroller, layout, draw, tell, report, unmount };
}

/** Whether a message that reads `text` is drawn. */
const drawn = (scroller: HTMLElement, text: string) => reads(scroller, text);

Deno.test('messages far from the view give way to room as tall as they were, and the view stays still', async () => {
  const { scroller, layout, draw, report, unmount } = mounted();
  await draw({ blocks: replies(0, 20), drawWithin: 1 });
  assertEquals(
    scroller.querySelectorAll(FAR).length,
    0,
    'a message was undrawn before it was seen',
  );
  layout.scrollTo(40 * ROW - VIEW);
  const read = layout.topOf('answer 18');
  await report(1);
  const room = [...scroller.querySelectorAll<HTMLElement>(FAR)];
  // Rows 1 to 33 end more than one view above it; the first row is always drawn.
  assertEquals(room.length, 33);
  assert(room.every((row) => row.style.height === `${String(ROW)}px`));
  assertEquals(drawn(scroller, 'message 1'), false);
  assertEquals(drawn(scroller, 'answer 16'), false);
  assertEquals(drawn(scroller, 'message 0'), true, 'the first message was undrawn');
  assertEquals(drawn(scroller, 'message 17'), true);
  assertEquals(layout.rows().length, 40, 'a row lost its place');
  assertEquals(layout.topOf('answer 18'), read, 'the message read moved');
  await unmount();
});

Deno.test('messages coming back within reach are drawn again from the blocks held, with nothing asked of the server', async () => {
  const { scroller, layout, draw, report, unmount } = mounted();
  let asked = 0;
  const onLoadEarlier = () => {
    asked += 1;
  };
  await draw({ blocks: replies(0, 20), earlier: 'more', onLoadEarlier, drawWithin: 1 });
  layout.scrollTo(40 * ROW - VIEW);
  await report(1);
  assertEquals(drawn(scroller, 'message 8'), false);
  layout.scrollTo(16 * ROW);
  // Row 17 is the second in view; it was undrawn until now.
  const read = layout.topAt(17);
  await report(1);
  assertEquals(drawn(scroller, 'message 8'), true, 'a message in reach stayed undrawn');
  assertEquals(drawn(scroller, 'answer 6'), true);
  assertEquals(drawn(scroller, 'answer 5'), false, 'a message out of reach was drawn');
  assertEquals(drawn(scroller, 'answer 19'), true, 'the last message was undrawn');
  assertEquals(layout.topOf('answer 8'), read, 'the message read moved');
  assertEquals(asked, 0, 'drawing a message again asked for a page');
  await unmount();
});

Deno.test('a message that comes back taller than its room keeps the message read where it was', async () => {
  const { layout, draw, report, unmount } = mounted();
  await draw({ blocks: replies(0, 20), drawWithin: 1 });
  layout.scrollTo(40 * ROW - VIEW);
  await report(1);
  // The view changed width while row 12 was undrawn: it is drawn 60 taller than its room.
  layout.tall.set('message 6', ROW + 60);
  layout.scrollTo(15 * ROW);
  const read = layout.topAt(16);
  const before = layout.scrollTop;
  await report(1);
  assertEquals(layout.topOf('message 8'), read, 'the taller message pushed the one read down');
  assertEquals(layout.scrollTop, before + 60);
  await unmount();
});

Deno.test('older pages still load and land above the message read while far messages are undrawn', async () => {
  const { scroller, layout, draw, report, unmount } = mounted();
  let asked = 0;
  const onLoadEarlier = () => {
    asked += 1;
  };
  const props = { onLoadEarlier, drawWithin: 1, loadEarlierWithin: 2 };
  await draw({ blocks: replies(10, 20), earlier: 'more', ...props });
  layout.scrollTo(20 * ROW - VIEW);
  await report(1);
  layout.scrollTo(4 * ROW);
  await report(1);
  const loader = watchers.find(
    (watcher) => watcher.open && watcher.rootMargin === '200% 0px 0px 0px',
  );
  assert(loader, 'no watcher loads older pages');
  assertEquals([...loader.rows][0]?.textContent?.includes('message 10'), true);
  for (const entry of [...loader.rows]) {
    loader.report([{ target: entry, isIntersecting: true, boundingClientRect: new DOMRect() }]);
  }
  assertEquals(asked, 1);
  const read = layout.topOf('message 12');
  await draw({ blocks: replies(10, 20), earlier: 'loading', ...props });
  await draw({ blocks: replies(5, 20), earlier: 'more', ...props });
  assertEquals(layout.topOf('message 12'), read, 'the page pushed the message read down');
  await report(1);
  assertEquals(layout.topOf('message 12'), read, 'undrawing the far messages moved the one read');
  assertEquals(drawn(scroller, 'message 5'), true, 'the new first message was undrawn');
  assertEquals(drawn(scroller, 'answer 19'), true, 'the last message was undrawn');
  assert(scroller.querySelectorAll(FAR).length > 0, 'nothing was undrawn');
  await unmount();
});

Deno.test('a message that is no longer the last gives way to room once far', async () => {
  const { scroller, layout, draw, report, unmount } = mounted();
  await draw({ blocks: replies(0, 20), drawWithin: 1 });
  await report(1);
  assertEquals(drawn(scroller, 'answer 19'), true, 'the last message was undrawn');
  await draw({ blocks: replies(0, 21), drawWithin: 1 });
  await report(1);
  assertEquals(drawn(scroller, 'answer 19'), false, 'the message that was last stayed drawn');
  assertEquals(drawn(scroller, 'answer 20'), true, 'the new last message was undrawn');
  assertEquals(layout.scrollTop, 0);
  await unmount();
});

Deno.test('the message that holds the focus stays drawn however far it is', async () => {
  const { scroller, layout, draw, report, unmount } = mounted();
  await draw({ blocks: replies(0, 20), drawWithin: 1 });
  const row = layout.rows().find((each) => reads(each, 'answer 3'));
  assert(row);
  row.tabIndex = 0;
  row.focus();
  assertEquals(document.activeElement, row);
  layout.scrollTo(40 * ROW - VIEW);
  await report(1);
  assertEquals(drawn(scroller, 'answer 3'), true);
  assertEquals(drawn(scroller, 'message 3'), false);
  await unmount();
});

Deno.test('without drawWithin every message is drawn and nothing watches for it', async () => {
  const { scroller, layout, draw, unmount } = mounted();
  await draw({ blocks: replies(0, 20) });
  layout.scrollTo(40 * ROW - VIEW);
  assertEquals(drawing(), undefined);
  assertEquals(scroller.querySelectorAll(FAR).length, 0);
  assertEquals(drawn(scroller, 'message 1'), true);
  await unmount();
});

Deno.test('taking drawWithin away draws every message again', async () => {
  const { scroller, layout, draw, report, unmount } = mounted();
  await draw({ blocks: replies(0, 20), drawWithin: 1 });
  layout.scrollTo(40 * ROW - VIEW);
  await report(1);
  assert(scroller.querySelectorAll(FAR).length > 0);
  await draw({ blocks: replies(0, 20) });
  assertEquals(scroller.querySelectorAll(FAR).length, 0);
  assertEquals(drawing(), undefined);
  await unmount();
});

Deno.test('a scroll between a report and the draw it asks for is kept', async () => {
  const { layout, draw, tell, report, unmount } = mounted();
  await draw({ blocks: replies(0, 20), drawWithin: 1 });
  layout.scrollTo(40 * ROW - VIEW);
  await report(1);
  layout.scrollTo(15 * ROW);
  await act(() => {
    tell(1);
    layout.scrollTo(15 * ROW - 50);
  });
  assertEquals(layout.scrollTop, 15 * ROW - 50, 'the draw pulled the view back');
  await unmount();
});

Deno.test('dividers, a failure before any reply and a reply on its way still let far messages go', async () => {
  const { scroller, layout, draw, report, unmount } = mounted();
  const blocks = [
    ...replies(0, 5),
    { id: 'user-5', kind: 'user-text', text: 'message 5.' },
    { id: 'error-5', kind: 'error', message: 'failed 5.' },
    ...replies(6, 20),
    { id: 'user-20', kind: 'user-text', text: 'message 20.' },
  ];
  await draw({ blocks, streaming: true, dividers: { 'user-10': 'Earlier today' }, drawWithin: 1 });
  layout.scrollTo(layout.rows().length * ROW - VIEW);
  await report(1);
  assert(scroller.querySelectorAll(FAR).length > 20, 'far messages stayed drawn');
  assertEquals(drawn(scroller, 'message 1'), false);
  assertEquals(drawn(scroller, 'message 20'), true);
  assertEquals(layout.rows().at(-1)?.matches(FAR), false, 'the reply on its way was undrawn');
  await unmount();
});

Deno.test('a message drawn again shows the address its media had, without asking the resolver again', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  let asked = 0;
  const resolveMedia = (reference: { uri: string }) => {
    asked += 1;
    return `https://media.test/${reference.uri}`;
  };
  const reference = { type: 'image', mimeType: 'image/png', uri: 'plant.png' };
  const Shown = () => h('span', null, useResolvedMedia(reference) ?? 'waiting');
  const show = (drawnNow: boolean) =>
    act(async () => {
      root.render(h(ToolMediaProvider, { resolveMedia }, drawnNow ? h(Shown) : null));
      await Promise.resolve();
    });
  await show(true);
  assertEquals(host.textContent, 'https://media.test/plant.png');
  await show(false);
  await show(true);
  assertEquals(host.textContent, 'https://media.test/plant.png');
  assertEquals(asked, 1, 'the resolver was asked again');
  await act(() => root.unmount());
  host.remove();
});
