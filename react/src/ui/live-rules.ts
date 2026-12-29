/**
 * Which controls a live call shows. The SwiftUI screens call the same function.
 *
 * @module
 */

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
