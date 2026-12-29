import type { AnotherDeviceCaptureView } from '../client/another-device-capture.ts';
import type { LabelText } from './labels.ts';

const MS_PER_MINUTE = 60_000;

/** Whole minutes until `at`, never under one, so a code shown in its last seconds still reads as a minute. */
function minutesUntil(at: number, now: number): number {
  return Math.max(1, Math.round((at - now) / MS_PER_MINUTE));
}

/**
 * The dialog's words for where the session stands: a line, and a quieter one under it. `now` is
 * the time the minutes left are counted from.
 */
export function anotherDeviceStatusWords(
  t: LabelText,
  view: AnotherDeviceCaptureView,
  now: number,
): { line: string; under?: string } {
  switch (view.phase) {
    case 'starting':
      return { line: t('@theorem.capture.starting') };
    case 'showing':
      return {
        line: t('@theorem.capture.waiting'),
        under: t('@theorem.capture.lasts', {
          minutes: minutesUntil(view.expiresAt, now),
        }),
      };
    case 'asking':
      return {
        line: t('@theorem.capture.asking', { device: view.device }),
        under: t('@theorem.capture.asking.under'),
      };
    case 'connected':
      return {
        line: t('@theorem.capture.connected', { device: view.device }),
        under: t('@theorem.capture.received', { count: view.received }),
      };
    case 'ended':
      return {
        line: t(`@theorem.capture.ended.${view.reason}`),
        under:
          view.received > 0 ? t('@theorem.capture.received', { count: view.received }) : undefined,
      };
    case 'refused':
      return {
        line: t('@theorem.capture.too_many_codes', { minutes: minutesUntil(view.retryAt, now) }),
      };
    case 'failed':
      return { line: t('@theorem.capture.failed') };
  }
}

/** What a button of the dialog does. */
export type CapturePress = 'cancel' | 'decline' | 'connect' | 'end' | 'done' | 'close' | 'new_code';

export type CaptureButton = { does: CapturePress; label: string; isMain: boolean };

const CAPTURE_BUTTONS: Record<AnotherDeviceCaptureView['phase'], readonly CapturePress[]> = {
  starting: ['cancel'],
  showing: ['cancel'],
  asking: ['decline', 'connect'],
  connected: ['end', 'done'],
  ended: ['close', 'new_code'],
  failed: ['close', 'new_code'],
  refused: ['close'],
};

/** The dialog's buttons for where the session stands, in order. The second of two is the main one. */
export function captureButtons(t: LabelText, view: AnotherDeviceCaptureView): CaptureButton[] {
  return CAPTURE_BUTTONS[view.phase].map((does, index) => ({
    does,
    label: t(`@theorem.capture.${does}`),
    isMain: index > 0,
  }));
}
