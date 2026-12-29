/**
 * Which controls a live call shows, and what each does now. The SwiftUI screens call the same
 * functions.
 *
 * @module
 */

import type { LabelText } from './labels.ts';

/** The controls a live view draws, by name. */
export type LiveControlId =
  | 'mic'
  | 'video'
  | 'snapshot'
  | 'minimize'
  | 'captions'
  | 'call'
  | 'expand';

/** The controls a call shows, in Theorem's order. */
export function liveControlIds(
  call: { voiceAvailable: boolean; videoAvailable: boolean },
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

/** A control that is on or off. `tip` says what a press does. */
export type LiveToggle = { isOn: boolean; label: string; tip: string };

/** The button that starts or ends the call. */
export type LiveCallPress = { does: 'start' | 'end'; label: string; canPress: boolean };

/** What the controls of a call do now. */
export type LiveControlStates = {
  /** Whether the mic, the camera, a snapshot and End can be pressed: only while the call is on. */
  isActive: boolean;
  mic: LiveToggle;
  camera: LiveToggle;
  /** Whether the camera can be turned around. */
  hasFlip: boolean;
  /** Whether a picture of the video can be taken. */
  hasSnapshot: boolean;
  call: LiveCallPress;
};

export function liveControlStates(
  t: LabelText,
  call: {
    sessionActive: boolean;
    isMuted: boolean;
    isVideoOn: boolean;
    snapshotAvailable: boolean;
    canRestart: boolean;
  },
): LiveControlStates {
  const { sessionActive, isMuted, isVideoOn } = call;
  return {
    isActive: sessionActive,
    mic: {
      isOn: !isMuted,
      label: t('@theorem.live.microphone'),
      tip: t(isMuted ? '@theorem.live.unmute' : '@theorem.live.mute'),
    },
    camera: {
      isOn: isVideoOn,
      label: t('@theorem.live.camera'),
      tip: t(isVideoOn ? '@theorem.live.camera_off' : '@theorem.live.camera_on'),
    },
    hasFlip: isVideoOn,
    hasSnapshot: call.snapshotAvailable && isVideoOn,
    call: call.canRestart
      ? { does: 'start', label: t('@theorem.live.start_call'), canPress: true }
      : { does: 'end', label: t('@theorem.live.end_call'), canPress: sessionActive },
  };
}

/** When the call's clock started, or `null` while a step or the call's state shows in its place. */
export function liveClockStart(
  call: { sessionActive: boolean; connectedAt: number | null },
  step: string | null,
): number | null {
  return call.sessionActive && step === null ? call.connectedAt : null;
}
