/**
 * Drawing only the transcript's messages near the view: a message far from it gives way to empty
 * room of its last drawn height, and is drawn again from the blocks in memory as it comes back.
 *
 * @module
 */

import { type RefObject, useLayoutEffect, useRef, useState } from 'react';
import { holdStill, rowsOf, scrollerOf } from './earlier-pages.ts';

/** Messages drawn as room, by key, with the height each had when last drawn. */
export type FarRows = ReadonlyMap<string, number>;

const NONE: FarRows = new Map();

/** Where a message sits in the view, by its key: its element may be drawn anew. */
type Held = { key: string; top: number };

/** The first of `rows` whose foot is below the top of the view: its place among them and its top. */
function firstInView(
  rows: readonly HTMLElement[],
  top: number,
): { at: number; top: number } | null {
  // why: Rows lie top to bottom, so a halving search reads a few boxes, not one per message.
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const mid = (low + high) >> 1;
    const row = rows[mid];
    if (row && row.getBoundingClientRect().bottom <= top) low = mid + 1;
    else high = mid;
  }
  const row = rows[low];
  return row ? { at: low, top: row.getBoundingClientRect().top } : null;
}

/** The message read now, by key, when the list's rows match `keys`. */
function heldOf(list: HTMLElement | null, keys: readonly string[]): Held | null {
  const rows = rowsOf(list);
  if (rows.length !== keys.length) return null;
  const scroller = list && scrollerOf(list);
  const seen = firstInView(rows, scroller ? scroller.getBoundingClientRect().top : 0);
  const key = seen ? keys[seen.at] : undefined;
  return seen && key !== undefined ? { key, top: seen.top } : null;
}

/** What a report of the watcher is read against: the rows it names, and those always drawn. */
type Reading = { keyOf: ReadonlyMap<Element, string>; pinned: ReadonlySet<string | undefined> };

/** The height to keep for a row that left reach, or `undefined` when it stays drawn. */
function roomFor(entry: IntersectionObserverEntry, key: string, pinned: Reading['pinned']) {
  const { height } = entry.boundingClientRect;
  // why: A box with no height has not been laid out (its view is hidden): no height to keep.
  if (pinned.has(key) || height <= 0) return undefined;
  const focused = document.activeElement;
  return focused && entry.target.contains(focused) ? undefined : height;
}

/** How one report changes a row: drawn again (`null`), drawn as room of a height, or unchanged. */
function changeOf(
  entry: IntersectionObserverEntry,
  far: FarRows,
  { keyOf, pinned }: Reading,
): [string, number | null] | undefined {
  const key = keyOf.get(entry.target);
  if (key === undefined || far.has(key) !== entry.isIntersecting) return undefined;
  if (entry.isIntersecting) return [key, null];
  const height = roomFor(entry, key, pinned);
  return height === undefined ? undefined : [key, height];
}

/** The rows drawn as room after a report: `far` changed, or `undefined` when nothing changed. */
function farAfter(
  far: FarRows,
  entries: readonly IntersectionObserverEntry[],
  reading: Reading,
): FarRows | undefined {
  let next: Map<string, number> | undefined;
  for (const entry of entries) {
    const change = changeOf(entry, next ?? far, reading);
    if (!change) continue;
    next ??= new Map(far);
    const [key, height] = change;
    if (height === null) next.delete(key);
    else next.set(key, height);
  }
  return next;
}

/** Stops watching rows no longer drawn; watches each row drawn anew or that left an end. */
function watchRows(
  seen: IntersectionObserver,
  watched: Map<Element, string>,
  rows: readonly HTMLElement[],
  keys: readonly string[],
  leftEnd: (key: string) => boolean,
): void {
  const drawn = new Set<Element>(rows);
  for (const row of watched.keys()) {
    if (drawn.has(row)) continue;
    seen.unobserve(row);
    watched.delete(row);
  }
  rows.forEach((row, at) => {
    const key = keys[at];
    const was = watched.get(row);
    if (key === undefined || (was === key && !leftEnd(key))) return;
    if (was !== undefined) seen.unobserve(row);
    watched.set(row, key);
    seen.observe(row);
  });
}

/**
 * Which of the transcript's messages, named by `keys` in the order the list draws them, are drawn
 * as room: those more than `within` heights of the view that scrolls the transcript above or below
 * it. With `within` undefined, none. The first and last messages are always drawn, as is a message
 * that holds the focus or has not yet been drawn with a height. A message that comes back mounts
 * again, and the message read stays where it was if its height changed while it was undrawn.
 */
export function useFarRows(
  list: RefObject<HTMLElement | null>,
  keys: readonly string[],
  within: number | undefined,
): FarRows {
  const [far, setFar] = useState(NONE);
  // why: Two reports can come before the transcript draws again; each builds on the last one's.
  const farNow = useRef<FarRows>(NONE);
  const keysNow = useRef(keys);
  const watcher = useRef<IntersectionObserver | null>(null);
  const keyOf = useRef(new Map<Element, string>());
  const anchor = useRef<Held | null>(null);
  const endsNow = useRef(new Set<string | undefined>());

  useLayoutEffect(() => {
    if (within === undefined || !list.current) {
      if (farNow.current !== NONE) {
        farNow.current = NONE;
        setFar(NONE);
      }
      return;
    }
    const watched = keyOf.current;
    const root = scrollerOf(list.current);
    const seen = new IntersectionObserver(
      (entries) => {
        const shown = keysNow.current;
        const pinned = new Set([shown[0], shown.at(-1)]);
        const next = farAfter(farNow.current, entries, { keyOf: watched, pinned });
        if (!next) return;
        // why: A message drawn again may not be as tall as the room it had, as after the view
        // changed width; the message read is held where it is now.
        anchor.current = heldOf(list.current, shown);
        farNow.current = next;
        setFar(next);
      },
      { root, rootMargin: `${String(within * 100)}% 0px` },
    );
    watcher.current = seen;
    // why: The view may scroll between a report and the draw it asks for; the message held is the
    // one read just before that draw.
    const scroller = root ?? globalThis;
    const scrolled = () => {
      if (anchor.current) anchor.current = heldOf(list.current, keysNow.current);
    };
    scroller.addEventListener('scroll', scrolled, { passive: true });
    return () => {
      scroller.removeEventListener('scroll', scrolled);
      seen.disconnect();
      watcher.current = null;
      watched.clear();
    };
  }, [list, within]);

  useLayoutEffect(() => {
    keysNow.current = keys;
    const seen = watcher.current;
    if (!seen) return;
    const held = anchor.current;
    anchor.current = null;
    const rows = rowsOf(list.current);
    // why: A list that draws anything else among its messages, such as its empty state, cannot be
    // matched to the keys, so nothing new is watched.
    if (rows.length !== keys.length) return;
    const read = held && rows[keys.indexOf(held.key)];
    if (held && read) holdStill({ row: read, top: held.top });
    // why: A watcher reports a row only when it crosses the edge of reach, so a row that was
    // first or last, and is no longer, is watched anew to be told where it is now.
    const ends = new Set([keys[0], keys.at(-1)]);
    const was = endsNow.current;
    watchRows(seen, keyOf.current, rows, keys, (key) => was.has(key) && !ends.has(key));
    endsNow.current = ends;
  });

  return within === undefined ? NONE : far;
}
