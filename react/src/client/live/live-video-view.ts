import type { ReactNode } from 'react';
import type { LiveFacingMode } from './live-video.ts';

/** How the camera preview fills its box: `cover` crops the picture, `contain` shows all of it. */
export type LiveVideoFit = 'cover' | 'contain';

/** What a camera overlay is drawn over: the live picture, and how the preview shows it. */
export type LiveVideoView = {
  /** The capture element. */
  video: HTMLVideoElement;
  /** The size of each sent frame, in pixels; `0` until the camera's first picture. */
  frameWidth: number;
  frameHeight: number;
  facingMode: LiveFacingMode;
  /** `true` when the preview is drawn mirrored (the user-facing camera); sent frames never are. */
  mirrored: boolean;
  fit: LiveVideoFit;
  /** The preview box's width over its height. */
  aspectRatio: number;
};

/** A camera overlay: drawn over the preview, in a box that takes no clicks; give a child `pointer-events: auto` to make it take them. */
export type LiveVideoOverlay = (view: LiveVideoView) => ReactNode;

/**
 * Where a point of a sent frame shows in the preview box. Pass the overlay's view as `view`. `x` and `y` are fractions of the frame
 * (0 to 1, from its top left); the answer is fractions of the box, which fall outside 0 to 1 for
 * a point that `cover` crops away. A frame with no size yet maps as the box itself.
 */
export function liveFramePointInPreview(
  point: { x: number; y: number },
  view: {
    frameWidth: number;
    frameHeight: number;
    aspectRatio: number;
    fit: LiveVideoFit;
    mirrored: boolean;
  },
): { x: number; y: number } {
  const x = view.mirrored ? 1 - point.x : point.x;
  if (view.frameWidth <= 0 || view.frameHeight <= 0) return { x, y: point.y };
  const frameRatio = view.frameWidth / view.frameHeight;
  const wider = frameRatio > view.aspectRatio;
  const scaleByHeight = view.fit === 'cover' ? wider : !wider;
  if (scaleByHeight) {
    const shown = frameRatio / view.aspectRatio;
    return { x: (x - 0.5) * shown + 0.5, y: point.y };
  }
  const shown = view.aspectRatio / frameRatio;
  return { x, y: (point.y - 0.5) * shown + 0.5 };
}
