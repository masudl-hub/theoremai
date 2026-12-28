/** @module Photos and videos taken on another device, with the app as the host of the session. */

import {
  type AnotherDeviceCaptureView,
  type AnotherDeviceSession,
  type AnotherDeviceSessionStart,
  type AnotherDeviceStartRefused,
  startAnotherDeviceCapture,
} from '../../../react/src/client/another-device-capture.ts';
import { LISTS } from '../states.ts';
import { App, type AppFunctions, type Bridged } from './app.ts';
import { Emitter } from './emitter.ts';

export type CaptureSettings = { readEveryMs?: number };

export function capture({ readEveryMs }: CaptureSettings, functions: AppFunctions): Bridged {
  const app = new App(functions);
  const running = new AbortController();
  let view: AnotherDeviceCaptureView | null = null;
  const emitter = new Emitter(
    () => ({ view }),
    LISTS.capture,
    (change) => app.change(change),
  );
  const session = startAnotherDeviceCapture({
    host: {
      start: () => app.ask<AnotherDeviceSessionStart | AnotherDeviceStartRefused>('start'),
      read: (id) => app.ask<AnotherDeviceSession>('read', { id }),
      answer: (id, connect) => app.ask<void>('answer', { id, connect }),
      take: (id, shot) => app.ask<File>('take', { id, shot }),
      end: (id) => app.tell('end', id),
    },
    onView(next) {
      view = next;
      emitter.changed();
    },
    onFile: (file) => app.tell('file', file),
    signal: running.signal,
    ...(readEveryMs === undefined ? {} : { readEveryMs }),
  });
  const { connect, decline } = session;
  return {
    methods: { connect, decline },
    flush: emitter.flush,
    close() {
      running.abort();
      emitter.close();
    },
  };
}
