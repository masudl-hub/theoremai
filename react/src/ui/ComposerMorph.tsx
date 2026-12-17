import { type ReactNode, type RefObject, useLayoutEffect, useRef } from 'react';

/** The height a morph last settled at, and the state it settled in. */
type Settled = { state: string; height: number };

/** A theme duration such as `200ms` or `0.2s`, in ms; `null` when the theme sets none. */
function durationMs(value: string): number | null {
  const ms = Number.parseFloat(value);
  if (!Number.isFinite(ms)) return null;
  return value.trim().endsWith('ms') ? ms : ms * 1000;
}

function prefersReducedMotion(): boolean {
  return globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
}

/**
 * Eases `ref`'s height from where it stood to where it stands whenever `state` changes, on the
 * theme's `--duration-medium` and `--ease-standard`, and fades what it now holds in. Within one
 * state the height follows the content at once, as the text field grows line by line.
 * why: The composer is one surface whose content swaps between states; CSS cannot ease a height
 * to `auto` in every browser, so the change is measured once it lands and played back from the
 * old height.
 */
function useMorphHeight(ref: RefObject<HTMLElement | null>, state: string): void {
  const settled = useRef<Settled | null>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const keep = () => {
      // invariant: A height read mid-ease is the ease's, not the content's.
      if (element.getAnimations().length > 0) return;
      settled.current = { state, height: element.offsetHeight };
    };
    const before = settled.current;
    const height = element.offsetHeight;
    settled.current = { state, height };
    const style = getComputedStyle(element);
    const duration = durationMs(style.getPropertyValue('--duration-medium'));
    const easing = style.getPropertyValue('--ease-standard').trim() || 'ease';
    const moves =
      before !== null &&
      before.state !== state &&
      before.height !== height &&
      duration !== null &&
      !prefersReducedMotion();
    if (moves) {
      element.animate(
        [
          { height: `${before.height}px`, overflow: 'clip', opacity: 0 },
          { height: `${height}px`, overflow: 'clip', opacity: 1 },
        ],
        { duration, easing },
      ).onfinish = keep;
    }
    const observer = new ResizeObserver(keep);
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, state]);
}

/**
 * What the composer's surface holds in its current state: the text field, or a question of the
 * card. A new state eases the surface's height to the new content's (`useMorphHeight`), so the
 * composer grows into the card and back instead of swapping.
 */
export function ComposerMorph({ state, children }: { state: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useMorphHeight(ref, state);
  return (
    <div ref={ref} data-composer-morph={state}>
      {children}
    </div>
  );
}
