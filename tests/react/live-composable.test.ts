import { assertEquals, assertThrows } from '@std/assert';
import { TheoremError } from '../../mod.ts';
import {
  liveVideoFrame,
  resolveVideoOptions,
  startLiveVideoCapture,
} from '../../react/src/client/live/live-video.ts';
import { liveFramePointInPreview } from '../../react/src/client/live/live-video-view.ts';
import type { LiveCall } from '../../react/src/components/live/use-live-call.ts';
import {
  liveControlIds,
  renderLiveControls,
  renderLiveSlot,
} from '../../react/src/ui/live-slots.ts';
import {
  composerActionState,
  composerShowsEmptyAction,
} from '../../web/src/client/composer-primary.ts';
import { resolveLiveTuning } from '../../web/src/client/live/live-options.ts';

Deno.test('live tuning left out keeps Theorem values; a value set wins', () => {
  assertEquals(resolveLiveTuning({}), {
    reconnectDelaysMs: [500, 1000, 2000, 4000, 8000],
    connectTimeoutMs: 20_000,
    resumeOnEnded: true,
    microphone: {
      channelCount: 1,
      echoCancellation: true,
      noiseSuppression: true,
      autoGainControl: true,
    },
    bargeInRms: 0.05,
    inputSampleRate: 16_000,
    outputSampleRate: 24_000,
  });
  const set = resolveLiveTuning({
    reconnectDelaysMs: [],
    connectTimeoutMs: 1,
    resumeOnEnded: false,
    audio: { microphone: { echoCancellation: false }, bargeInRms: 0, inputSampleRate: 48_000 },
  });
  assertEquals(set.reconnectDelaysMs, []);
  assertEquals(set.connectTimeoutMs, 1);
  assertEquals(set.resumeOnEnded, false);
  assertEquals(set.microphone, { echoCancellation: false });
  assertEquals(set.bargeInRms, 0);
  assertEquals(set.inputSampleRate, 48_000);
  assertEquals(set.outputSampleRate, 24_000);
});

Deno.test('live video options left out keep Theorem values; one that cannot work is a config error', () => {
  assertEquals(resolveVideoOptions(), {
    frameIntervalMs: 400,
    mimeType: 'image/jpeg',
    quality: 0.62,
    camera: { width: { ideal: 640 }, height: { ideal: 480 } },
    initialFacingMode: 'user',
  });
  assertEquals(
    resolveVideoOptions({ frameIntervalMs: 1000, mimeType: 'image/webp', quality: 1 })
      .frameIntervalMs,
    1000,
  );
  for (const options of [
    { frameIntervalMs: 0 },
    { frameIntervalMs: 2.5 },
    { frameIntervalMs: 2_147_483_648 },
    { quality: -0.1 },
    { quality: Number.NaN },
  ]) {
    const err = assertThrows(() => resolveVideoOptions(options), TheoremError);
    assertEquals(err.kind, 'config');
  }
});

Deno.test('a sent frame carries its bytes, size and id; a canvas with no image is no frame', () => {
  const frame = liveVideoFrame({
    dataUrl: 'data:image/jpeg;base64,AQID',
    width: 640,
    height: 480,
    facingMode: 'environment',
    capturedAt: 42,
    id: 'f-1',
  });
  assertEquals(frame, {
    id: 'f-1',
    bytes: new Uint8Array([1, 2, 3]),
    data: 'AQID',
    mimeType: 'image/jpeg',
    width: 640,
    height: 480,
    capturedAt: 42,
    facingMode: 'environment',
  });
  assertEquals(
    liveVideoFrame({
      dataUrl: 'data:,',
      width: 0,
      height: 0,
      facingMode: 'user',
      capturedAt: 0,
      id: 'f-2',
    }),
    null,
  );
});

Deno.test('a frame point maps into the preview box for cover, contain, and a mirrored camera', () => {
  const view = { frameWidth: 640, frameHeight: 480, aspectRatio: 4 / 3, mirrored: false };
  // Same shape: the point is where it is.
  assertEquals(liveFramePointInPreview({ x: 0.25, y: 0.5 }, { ...view, fit: 'cover' }), {
    x: 0.25,
    y: 0.5,
  });
  // Mirrored: left is right.
  assertEquals(
    liveFramePointInPreview({ x: 0.25, y: 0.5 }, { ...view, fit: 'cover', mirrored: true }),
    { x: 0.75, y: 0.5 },
  );
  // A 2:1 frame in a 1:1 box. Cover crops the sides; contain bands top and bottom.
  const wide = { frameWidth: 200, frameHeight: 100, aspectRatio: 1, mirrored: false };
  assertEquals(liveFramePointInPreview({ x: 0, y: 0.5 }, { ...wide, fit: 'cover' }), {
    x: -0.5,
    y: 0.5,
  });
  assertEquals(liveFramePointInPreview({ x: 0.75, y: 0.5 }, { ...wide, fit: 'cover' }), {
    x: 1,
    y: 0.5,
  });
  assertEquals(liveFramePointInPreview({ x: 0, y: 0 }, { ...wide, fit: 'contain' }), {
    x: 0,
    y: 0.25,
  });
  // A 1:2 frame in a 1:1 box. Cover crops top and bottom.
  const tall = { frameWidth: 100, frameHeight: 200, aspectRatio: 1, mirrored: false };
  assertEquals(liveFramePointInPreview({ x: 0.5, y: 0 }, { ...tall, fit: 'cover' }), {
    x: 0.5,
    y: -0.5,
  });
  assertEquals(liveFramePointInPreview({ x: 0, y: 0 }, { ...tall, fit: 'contain' }), {
    x: 0.25,
    y: 0,
  });
  // No size yet: the box itself.
  assertEquals(
    liveFramePointInPreview(
      { x: 0.2, y: 0.3 },
      { frameWidth: 0, frameHeight: 0, aspectRatio: 1, fit: 'cover', mirrored: false },
    ),
    { x: 0.2, y: 0.3 },
  );
});

const call = { voiceAvailable: true, videoAvailable: true } as LiveCall;

Deno.test('a slot left out draws Theorem part, null draws nothing, a function gets the part', () => {
  assertEquals(renderLiveSlot(undefined, call, 'standard'), 'standard');
  assertEquals(renderLiveSlot(null, call, 'standard'), null);
  assertEquals(
    renderLiveSlot((got, standard) => [got === call, standard], call, 'standard'),
    [true, 'standard'],
  );
});

Deno.test('the controls slot gets Theorem controls by id, in order', () => {
  const controls = [
    { id: 'mic' as const, node: 'mic-node' },
    { id: 'call' as const, node: 'call-node' },
  ];
  assertEquals(renderLiveControls(undefined, call, controls), ['mic-node', 'call-node']);
  assertEquals(renderLiveControls(null, call, controls), null);
  assertEquals(
    renderLiveControls(
      (_call, got) => got.filter((control) => control.id !== 'mic').map((control) => control.node),
      call,
      controls,
    ),
    ['call-node'],
  );
});

Deno.test('a live view shows the controls the call has, in Theorem order', () => {
  assertEquals(liveControlIds(call, { minimize: true, captions: true, expand: false }), [
    'mic',
    'video',
    'minimize',
    'captions',
    'call',
  ]);
  assertEquals(
    liveControlIds(
      { voiceAvailable: false, videoAvailable: false },
      { minimize: false, captions: false, expand: true },
    ),
    ['call', 'expand'],
  );
});

Deno.test('the snapshot control shows only when the host asks for it and the call has video', () => {
  const has = { minimize: false, captions: false, expand: false };
  assertEquals(liveControlIds(call, has), ['mic', 'video', 'call']);
  assertEquals(liveControlIds(call, { ...has, snapshot: true }), [
    'mic',
    'video',
    'snapshot',
    'call',
  ]);
  assertEquals(
    liveControlIds({ voiceAvailable: true, videoAvailable: false }, { ...has, snapshot: true }),
    ['mic', 'call'],
  );
});

Deno.test('the empty-state action stands in for send only while there is nothing to send', () => {
  assertEquals(
    composerShowsEmptyAction({ hasPayload: false, primary: 'send', opensMenu: false }),
    true,
  );
  assertEquals(
    composerShowsEmptyAction({ hasPayload: true, primary: 'send', opensMenu: false }),
    false,
  );
  assertEquals(
    composerShowsEmptyAction({ hasPayload: false, primary: 'stop', opensMenu: false }),
    false,
  );
  assertEquals(
    composerShowsEmptyAction({ hasPayload: false, primary: 'send', opensMenu: true }),
    false,
  );
  const iface = { allowSteering: false } as Parameters<typeof composerActionState>[0]['iface'];
  const state = (draftText: string) =>
    composerActionState({
      iface,
      phase: 'idle',
      draftText,
      pendingFiles: [],
      pendingVoice: [],
      recording: false,
    });
  assertEquals(state('   ').hasPayload, false);
  assertEquals(state('hi').hasPayload, true);
});

function cameraHarness() {
  const intervals: Array<{ run: () => void; ms: number; id: number }> = [];
  const real = {
    document: Reflect.get(globalThis, 'document'),
    navigator: Object.getOwnPropertyDescriptor(globalThis, 'navigator'),
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
  };
  const track = { stop() {} };
  const stream = { getTracks: () => [track] };
  const video = {
    videoWidth: 4,
    videoHeight: 2,
    srcObject: null as unknown,
    muted: false,
    playsInline: false,
    setAttribute() {},
    play: () => Promise.resolve(),
  };
  const canvas = {
    width: 0,
    height: 0,
    getContext: () => ({ drawImage() {} }),
    toDataURL: (mimeType: string) => `data:${mimeType};base64,AQID`,
  };
  Reflect.set(globalThis, 'document', {
    createElement: (tag: string) => (tag === 'video' ? video : canvas),
  });
  Object.defineProperty(globalThis, 'navigator', {
    configurable: true,
    value: { mediaDevices: { getUserMedia: () => Promise.resolve(stream) } },
  });
  Reflect.set(globalThis, 'setInterval', (run: () => void, ms: number) => {
    const id = intervals.length + 1;
    intervals.push({ run, ms, id });
    return id;
  });
  Reflect.set(globalThis, 'clearInterval', (id: number) => {
    const at = intervals.findIndex((timer) => timer.id === id);
    if (at !== -1) intervals.splice(at, 1);
  });
  return {
    intervals,
    restore() {
      Reflect.set(globalThis, 'document', real.document);
      if (real.navigator) Object.defineProperty(globalThis, 'navigator', real.navigator);
      Reflect.set(globalThis, 'setInterval', real.setInterval);
      Reflect.set(globalThis, 'clearInterval', real.clearInterval);
    },
  };
}

Deno.test('the camera sends at the set rate, takes a new rate at once, and reports only sent frames', async () => {
  const camera = cameraHarness();
  try {
    let open = false;
    const sent: string[] = [];
    const heard: Array<{ width: number; mimeType: string }> = [];
    const capture = await startLiveVideoCapture(
      (data, mimeType) => {
        if (!open) return false;
        sent.push(`${mimeType}:${data}`);
        return true;
      },
      {
        frameIntervalMs: 250,
        mimeType: 'image/webp',
        onFrame: (frame) => void heard.push({ width: frame.width, mimeType: frame.mimeType }),
      },
    );
    await Promise.resolve();
    assertEquals(
      camera.intervals.map((timer) => timer.ms),
      [250],
    );

    camera.intervals[0].run();
    assertEquals(heard, []);
    open = true;
    camera.intervals[0].run();
    assertEquals(sent, ['image/webp:AQID']);
    assertEquals(heard, [{ width: 4, mimeType: 'image/webp' }]);

    const grabbed = capture.grab();
    assertEquals(
      grabbed && { data: grabbed.data, mimeType: grabbed.mimeType, width: grabbed.width },
      { data: 'AQID', mimeType: 'image/webp', width: 4 },
    );
    assertEquals(sent, ['image/webp:AQID'], 'a grabbed picture is not sent');
    assertEquals(heard.length, 1, 'a grabbed picture does not reach onFrame');

    capture.setFrameIntervalMs(1000);
    assertEquals(
      camera.intervals.map((timer) => timer.ms),
      [1000],
    );
    capture.setFrameIntervalMs(undefined);
    assertEquals(
      camera.intervals.map((timer) => timer.ms),
      [400],
    );
    const err = assertThrows(() => capture.setFrameIntervalMs(0), TheoremError);
    assertEquals(err.kind, 'config');

    capture.stop();
    assertEquals(camera.intervals, []);
  } finally {
    camera.restore();
  }
});
