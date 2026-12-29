import { assertEquals } from '@std/assert';
import { liveClockStart, liveControlStates } from '../../react/src/ui/live-rules.ts';
import { defaultLabels as t } from './default-labels.ts';

const CALL = {
  sessionActive: true,
  isMuted: false,
  isVideoOn: true,
  snapshotAvailable: true,
  canRestart: false,
};

Deno.test('liveControlStates - while the call is on, each control says what a press does', () => {
  const on = liveControlStates(t, CALL);
  assertEquals([on.isActive, on.hasFlip, on.hasSnapshot], [true, true, true]);
  assertEquals([on.mic.isOn, on.mic.tip], [true, t('@theorem.live.mute')]);
  assertEquals([on.camera.isOn, on.camera.tip], [true, t('@theorem.live.camera_off')]);
  assertEquals([on.call.does, on.call.canPress], ['end', true]);
  const muted = liveControlStates(t, { ...CALL, isMuted: true });
  assertEquals([muted.mic.isOn, muted.mic.tip], [false, t('@theorem.live.unmute')]);
});

Deno.test('liveControlStates - no picture and no turning around with the camera off', () => {
  const off = liveControlStates(t, { ...CALL, isVideoOn: false });
  assertEquals([off.hasFlip, off.hasSnapshot], [false, false]);
});

Deno.test('liveControlStates - a call that ended can start again, and one still opening cannot end', () => {
  const ended = liveControlStates(t, { ...CALL, sessionActive: false, canRestart: true });
  assertEquals([ended.isActive, ended.call.does, ended.call.canPress], [false, 'start', true]);
  const opening = liveControlStates(t, { ...CALL, sessionActive: false });
  assertEquals([opening.call.does, opening.call.canPress], ['end', false]);
});

Deno.test('liveClockStart - the clock gives way to a step, and to a call that is not on', () => {
  assertEquals(liveClockStart({ sessionActive: true, connectedAt: 5 }, null), 5);
  assertEquals(liveClockStart({ sessionActive: true, connectedAt: 5 }, 'Looking it up'), null);
  assertEquals(liveClockStart({ sessionActive: false, connectedAt: 5 }, null), null);
});
