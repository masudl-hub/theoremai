/**
 * Loading a transcript's older pages as the person scrolls back to them, with what they read held
 * still while each page joins above it.
 *
 * @module
 */

import type { ChatState } from '@theoremjs/web/client';
import { type RefObject, useEffect, useLayoutEffect, useRef, useState } from 'react';

/** How the transcript's older pages load (`ChatTranscriptProps`). */
export type EarlierPages = {
  /** Whether the chat holds blocks older than those drawn (`ChatState.earlier`). */
  earlier: ChatState['earlier'];
  /** Loads the page before the drawn blocks. */
  onLoadEarlier: (() => void) | undefined;
  /** How near the top, in heights of the view that scrolls the transcript, the next page loads. */
  within: number;
};

/** The nearest box above `element` that scrolls it; `null` when the page itself does. */
export function scrollerOf(element: Element): HTMLElement | null {
  for (let box = element.parentElement; box; box = box.parentElement) {
    const { overflowY } = getComputedStyle(box);
    if (overflowY === 'auto' || overflowY === 'scroll' || overflowY === 'overlay') return box;
  }
  return null;
}

/** Whether a child of the list is a message: not the spacer, nor anything else the list hides. */
function isRow(child: Element): child is HTMLElement {
  return child instanceof HTMLElement && child.getAttribute('aria-hidden') !== 'true';
}

/** The messages the list draws, in order. */
export function rowsOf(list: HTMLElement | null): HTMLElement[] {
  return [...(list?.firstElementChild?.children ?? [])].filter(isRow);
}

/** The first message the list draws. */
function firstRow(list: HTMLElement | null): HTMLElement | null {
  for (const child of list?.firstElementChild?.children ?? []) if (isRow(child)) return child;
  return null;
}

/** Where a row of the transcript sits in the view, as last seen. */
type Anchor = { row: HTMLElement; top: number };

/** Scrolls the row's view so the row sits where `anchor` last saw it. */
function holdStill({ row, top }: Anchor): void {
  // why: A browser that anchors scrolling has already kept the row still; then it has not moved.
  const shift = row.isConnected ? row.getBoundingClientRect().top - top : 0;
  if (shift === 0) return;
  const scroller = scrollerOf(row);
  if (scroller) scroller.scrollTop += shift;
  else globalThis.scrollBy(0, shift);
}

/**
 * Loads the page before the transcript's blocks once its first message comes within `within` view
 * heights of the top, and keeps that message where it was when the page lands above it, or when
 * the line above it comes, goes or changes. `top` names what the transcript starts with: its first
 * block's key, and whether older blocks are loading or did not load.
 */
export function useEarlierPages(
  list: RefObject<HTMLElement | null>,
  top: string,
  { earlier, onLoadEarlier, within }: EarlierPages,
): void {
  const anchor = useRef<Anchor | null>(null);
  const shownTop = useRef(top);
  // why: The watcher and the scroll listener follow the first row, which a page that lands replaces.
  const [first, setFirst] = useState<HTMLElement | null>(null);
  const asks = useRef({ earlier, onLoadEarlier });
  const pages = earlier !== 'none' && onLoadEarlier !== undefined;

  // why: One watcher serves a first row through its loads, and asks only while `earlier` is `more`.
  // A page that failed waits for the person to ask again: the row is still in reach, so asking here
  // would repeat a request that fails each time they scroll.
  useEffect(() => {
    const row = first;
    if (!pages || !row) return;
    const watcher = new IntersectionObserver(
      ([entry]) => {
        const now = asks.current;
        if (entry?.isIntersecting && now.earlier === 'more') now.onLoadEarlier?.();
      },
      { root: scrollerOf(row), rootMargin: `${String(within * 100)}% 0px 0px 0px` },
    );
    watcher.observe(row);
    return () => watcher.disconnect();
  }, [first, pages, within]);

  // why: The anchor must hold where the row sat just before a page lands, so every scroll moves it.
  useEffect(() => {
    const row = first;
    if (!row || earlier === 'none') return;
    const scroller = scrollerOf(row) ?? globalThis;
    const seen = () => {
      const held = anchor.current;
      if (held) held.top = held.row.getBoundingClientRect().top;
    };
    scroller.addEventListener('scroll', seen, { passive: true });
    return () => scroller.removeEventListener('scroll', seen);
  }, [first, earlier]);

  useLayoutEffect(() => {
    asks.current = { earlier, onLoadEarlier };
    const held = anchor.current;
    const moved = shownTop.current !== top;
    shownTop.current = top;
    // why: A transcript that starts the conversation takes no page above it; nothing to hold or measure.
    if (!moved && earlier === 'none') {
      anchor.current = null;
      setFirst(null);
      return;
    }
    if (moved && held) holdStill(held);
    const row = firstRow(list.current);
    anchor.current = row ? { row, top: row.getBoundingClientRect().top } : null;
    setFirst(row);
  });
}
