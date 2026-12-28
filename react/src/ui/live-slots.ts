import type { LiveVideoFit } from '@theoremjs/web/client';
import type { ReactNode } from 'react';
import type { LiveVideoOverlay } from '../client/live/live-video-view.ts';
import type { LiveCall } from '../components/live/use-live-call.ts';

/**
 * A part of a live view the host can change. Left out, Theorem draws its own part. `null` draws
 * nothing there. A function is drawn in its place: it gets the call and Theorem's part, to keep,
 * wrap, or leave out.
 */
export type LiveSlot = null | ((call: LiveCall, standard: ReactNode) => ReactNode);

/**
 * What a host pins on the call screen, above the controls: a node, or a function of the call that
 * returns one. Theorem draws nothing there by default. The host decides what shows, what replaces
 * it, and when it goes.
 */
export type LivePin = ReactNode | ((call: LiveCall) => ReactNode);

/** The controls a live view draws, by name. */
export type LiveControlId =
  | 'mic'
  | 'video'
  | 'snapshot'
  | 'minimize'
  | 'captions'
  | 'call'
  | 'expand';

/** One of Theorem's call controls, for a host that reorders, drops, or adds to them. */
export type LiveControl = { id: LiveControlId; node: ReactNode };

/**
 * The call controls. Left out, Theorem's controls are drawn in their order. `null` draws no
 * controls. A function gets the call and Theorem's controls, and its answer is drawn where they go.
 */
export type LiveControlsSlot =
  | null
  | ((call: LiveCall, controls: readonly LiveControl[]) => ReactNode);

/** How a live view draws the camera preview. Each field left out keeps Theorem's. */
export type LiveVideoPreviewOptions = {
  /** The preview box's width over its height. Default `4 / 3`. */
  aspectRatio?: number;
  /** Default `cover`. */
  fit?: LiveVideoFit;
  /** `false` never mirrors the user-facing camera. Default `true`. */
  mirrorUserCamera?: boolean;
  /** Drawn over the picture, such as marks the model placed on the frame. */
  overlay?: LiveVideoOverlay;
};

/** What a slot draws: Theorem's part when left out, nothing for `null`, else the host's. */
export function renderLiveSlot(
  slot: LiveSlot | undefined,
  call: LiveCall,
  standard: ReactNode,
): ReactNode {
  if (slot === undefined) return standard;
  if (slot === null) return null;
  return slot(call, standard);
}

/** What a pin draws: the host's node, or what its function returns for the call. */
export function renderLivePin(pin: LivePin, call: LiveCall): ReactNode {
  return typeof pin === 'function' ? pin(call) : pin;
}

/** What the controls slot draws, as `renderLiveSlot` does for one part. */
export function renderLiveControls(
  slot: LiveControlsSlot | undefined,
  call: LiveCall,
  controls: readonly LiveControl[],
): ReactNode {
  if (slot === undefined) return controls.map((control) => control.node);
  if (slot === null) return null;
  return slot(call, controls);
}

/** The controls a call shows, in Theorem's order. */
export function liveControlIds(
  call: Pick<LiveCall, 'voiceAvailable' | 'videoAvailable'>,
  has: { minimize: boolean; captions: boolean; expand: boolean; snapshot?: boolean },
): LiveControlId[] {
  const ids: LiveControlId[] = [];
  if (call.voiceAvailable) ids.push('mic');
  if (call.videoAvailable) ids.push('video');
  if (call.videoAvailable && has.snapshot) ids.push('snapshot');
  if (has.minimize) ids.push('minimize');
  if (has.captions) ids.push('captions');
  ids.push('call');
  if (has.expand) ids.push('expand');
  return ids;
}
