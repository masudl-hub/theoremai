import type { LiveFacingMode, LiveVideoFit } from '@theoremjs/web/client';
import type { ReactNode } from 'react';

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
