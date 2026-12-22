import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useCallback,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';

/** How a change of the composer's shape moves: how long it takes, and its curve. */
type MorphTiming = { duration: number; easing: string };

/** A theme duration such as `200ms` or `0.2s`, in ms; `null` when the theme sets none. */
function durationMs(value: string): number | null {
  const ms = Number.parseFloat(value);
  if (!Number.isFinite(ms)) return null;
  return value.trim().endsWith('ms') ? ms : ms * 1000;
}

/**
 * The composer's one clock: `--theorem-composer-morph-duration` and `-easing`, or the theme's
 * medium and standard. `null` when nothing is to move: reduced motion, or a page with no theme.
 */
function morphTiming(element: HTMLElement): MorphTiming | null {
  if (globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;
  const style = getComputedStyle(element);
  const token = (name: string, fallback: string) =>
    style.getPropertyValue(`--theorem-composer-morph-${name}`).trim() ||
    style.getPropertyValue(fallback).trim();
  const duration = durationMs(token('duration', '--duration-medium'));
  if (duration === null) return null;
  return { duration, easing: token('easing', '--ease-standard') || 'ease' };
}

/** `element`'s opacity as it is drawn now, mid-ease or at rest. */
function opacityNow(element: HTMLElement, atRest: number): number {
  return element.getAnimations().length > 0 ? Number(getComputedStyle(element).opacity) : atRest;
}

/**
 * How far along the change what leaves is gone, and what arrives begins, so that neither is read
 * through the other: they share the same places, as stop and attach do.
 */
const LEFT_BY = 0.5;
const ARRIVES_FROM = 0.3;
const leaving = (from: number): Keyframe[] => [
  { opacity: from },
  { opacity: 0, offset: LEFT_BY },
  { opacity: 0 },
];
const arriving = (from: number): Keyframe[] => [
  { opacity: from },
  { opacity: from, offset: ARRIVES_FROM },
  { opacity: 1 },
];
/** With nothing leaving to wait for. */
const appearing = (from: number): Keyframe[] => [{ opacity: from }, { opacity: 1 }];

/**
 * Content that may go: once `now` is empty it stays, as it last was, until `drop` is called, so it
 * can ease out.
 */
function useKept<T>(now: T | null | undefined) {
  const last = useRef<T | null>(null);
  const [isKept, setKept] = useState(false);
  if (now) last.current = now;
  if (now && !isKept) setKept(true);
  const shown = now || (isKept ? last.current : null);
  return {
    shown,
    isLeaving: !now && shown !== null,
    drop: useCallback(() => setKept(false), []),
  };
}

/** What the surface was before a change: its state, whether it was covered, and its height. */
type Settled = { state: string; isCovered: boolean; height: number };

/**
 * Eases the surface from what it was to what it is whenever `state` or `isCovered` changes: its
 * height, and what it holds. A cover fades over the content and back; a new state's content fades
 * in. A change made mid-ease goes on from where the ease was. Within one state the height follows
 * the content at once, as the text field grows line by line.
 * why: CSS cannot ease a height to `auto` in every browser, so the change is measured once it
 * lands and played back from the old height.
 */
function useMorph(
  refs: {
    box: RefObject<HTMLElement | null>;
    content: RefObject<HTMLElement | null>;
    cover: RefObject<HTMLElement | null>;
  },
  state: string,
  isCovered: boolean,
  onUncovered: () => void,
): void {
  const settled = useRef<Settled | null>(null);
  const playing = useRef<Animation[]>([]);
  useLayoutEffect(() => {
    const box = refs.box.current;
    const content = refs.content.current;
    if (!box || !content) return;
    const cover = refs.cover.current;
    const before = settled.current;
    const timing = before && morphTiming(box);
    const was = before?.isCovered ? 1 : 0;
    const from = timing && {
      height: playing.current.length > 0 ? box.offsetHeight : before.height,
      content: before.state === state ? opacityNow(content, 1 - was) : 0,
      cover: cover ? opacityNow(cover, was) : 0,
    };
    for (const animation of playing.current) animation.cancel();
    playing.current = [];
    const height = box.offsetHeight;
    settled.current = { state, isCovered, height };

    const end = () => {
      playing.current = [];
      settled.current = { state, isCovered, height: box.offsetHeight };
      if (!isCovered) onUncovered();
    };
    const isNewCover = before !== null && before.isCovered !== isCovered;
    if (timing && from && (isNewCover || from.height !== height)) {
      const contentFade = isCovered ? leaving : isNewCover ? arriving : appearing;
      const shape = box.animate(
        [
          { height: `${from.height}px`, overflow: 'clip' },
          { height: `${height}px`, overflow: 'clip' },
        ],
        timing,
      );
      shape.onfinish = end;
      playing.current = [
        shape,
        content.animate(contentFade(from.content), timing),
        ...(cover ? [cover.animate((isCovered ? arriving : leaving)(from.cover), timing)] : []),
      ];
    } else {
      end();
    }
    const observer = new ResizeObserver(() => {
      // invariant: A height read mid-ease is the ease's, not the content's.
      if (playing.current.length > 0) return;
      settled.current = { state, isCovered, height: box.offsetHeight };
    });
    observer.observe(box);
    return () => observer.disconnect();
  }, [refs.box, refs.content, refs.cover, state, isCovered, onUncovered]);
}

/** why: The surface's foot stays put as its height changes, so all it holds stands on the foot. */
const BOX: CSSProperties = {
  position: 'relative',
  display: 'flex',
  flexDirection: 'column',
  justifyContent: 'flex-end',
};
/** why: The cover reaches the surface's edges, so it is cut to the surface's own corners. */
const COVERED_BOX: CSSProperties = { ...BOX, overflow: 'clip', borderRadius: 'inherit' };
/** Out of the way while the other stands: it gives the surface no height, and holds to its foot. */
const LAID_ASIDE: CSSProperties = {
  position: 'absolute',
  insetInline: 0,
  insetBlockEnd: 0,
  opacity: 0,
};
const CONTENT: CSSProperties = { position: 'relative', flex: 'none' };
/** why: The surface is the recorder's while it shows, so what the app draws fills it all the way. */
const COVER: CSSProperties = { position: 'relative', flex: '1 0 auto', display: 'grid' };
const LEAVING_COVER: CSSProperties = { ...COVER, ...LAID_ASIDE, minHeight: '100%' };

/**
 * What the composer's surface holds, eased from one state to the next (`useMorph`): the text
 * field, a question of the card, or `cover`, what the app draws while the person records. The
 * content stays under a cover, out of reach, so the draft and its field are the same ones after.
 */
export function ComposerMorph({
  state,
  cover,
  contentStyle,
  children,
}: {
  state: string;
  cover?: ReactNode;
  contentStyle?: CSSProperties;
  children: ReactNode;
}) {
  const box = useRef<HTMLDivElement | null>(null);
  const content = useRef<HTMLDivElement | null>(null);
  const coverRef = useRef<HTMLDivElement | null>(null);
  const isCovered = Boolean(cover);
  const { shown, isLeaving, drop } = useKept(cover);
  useMorph({ box, content, cover: coverRef }, state, isCovered, drop);
  return (
    <div
      ref={box}
      data-composer-morph={isCovered ? 'recording' : state}
      style={shown ? COVERED_BOX : BOX}
    >
      <div
        ref={content}
        style={{ ...contentStyle, ...CONTENT, ...(isCovered ? LAID_ASIDE : {}) }}
        inert={isCovered}
      >
        {children}
      </div>
      {shown ? (
        // why: Out of reach from the moment it leaves: its stop, pressed again, would record again.
        <div ref={coverRef} style={isLeaving ? LEAVING_COVER : COVER} inert={isLeaving}>
          {shown}
        </div>
      ) : null}
    </div>
  );
}

/**
 * The fold at `share` of its open height. why: A share of a grid row, not a height in px, since
 * what it holds may grow while it opens, as a voice note does once its player is ready.
 */
const foldedTo = (share: number, gap: string) => ({
  gridTemplateRows: `${share}fr`,
  marginBlockEnd: `calc(${share - 1} * ${gap})`,
  opacity: share,
});

const FOLD: CSSProperties = { display: 'grid', gridTemplateRows: '1fr' };
const FOLD_CONTENT: CSSProperties = { minHeight: 0 };
const FOLD_CUT = { overflow: 'clip' };

/**
 * A part of the composer's stack that comes and goes (the tray), opening from nothing and folding
 * back to it on the surface's clock, with the `gap` after it, and its foot cut to `radius` on the
 * way. One there from the start just stands.
 */
export function ComposerFold<T>({
  item,
  gap,
  radius,
  children,
}: {
  item: T | null | undefined;
  gap: string;
  radius: string;
  children: (item: T) => ReactNode;
}) {
  const ref = useRef<HTMLDivElement | null>(null);
  const isOpen = Boolean(item);
  const { shown, isLeaving, drop } = useKept(item);
  const wasOpen = useRef<boolean | null>(null);
  const playing = useRef<Animation | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    const isChange = wasOpen.current !== null && wasOpen.current !== isOpen;
    wasOpen.current = isOpen;
    if (!element || !isChange) return;
    const timing = morphTiming(element);
    if (!timing) {
      if (!isOpen) drop();
      return;
    }
    const drawn = playing.current ? opacityNow(element, 1) : isOpen ? 0 : 1;
    playing.current?.cancel();
    const cut = { ...FOLD_CUT, borderRadius: radius };
    const ease = element.animate(
      [
        { ...foldedTo(drawn, gap), ...cut },
        { ...foldedTo(isOpen ? 1 : 0, gap), ...cut },
      ],
      timing,
    );
    playing.current = ease;
    ease.onfinish = () => {
      playing.current = null;
      if (!isOpen) drop();
    };
  }, [isOpen, gap, radius, drop]);
  if (!shown) return null;
  return (
    // why: On its way out it rests shut, so it does not stand open again before it is dropped.
    <div
      ref={ref}
      style={isLeaving ? { ...FOLD, ...FOLD_CUT, ...foldedTo(0, gap) } : FOLD}
      inert={isLeaving}
    >
      <div style={FOLD_CONTENT}>{children(shown)}</div>
    </div>
  );
}
