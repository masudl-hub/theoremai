import { assert, assertEquals } from '@std/assert';
import {
  type AnotherDeviceCaptureHost,
  type AnotherDeviceCaptureRun,
  type AnotherDeviceCaptureView,
  type AnotherDeviceSession,
  anotherDeviceAccept,
  startAnotherDeviceCapture,
} from '../../react/src/client/another-device-capture.ts';
import { qrShape } from '../../react/src/client/qr-code.ts';
import {
  anotherDeviceStatusWords,
  captureButtons,
} from '../../react/src/ui/another-device-status.ts';
import { defaultLabels } from './default-labels.ts';

type Step = AnotherDeviceSession | Error;

/** A host that answers each read with the next step, and records what the composer asked of it. */
function scriptedHost(steps: Step[], shots: Record<string, string> = {}) {
  const calls = {
    reads: 0,
    answers: [] as boolean[],
    taken: [] as string[],
    ended: [] as string[],
    takeFailures: new Set<string>(),
  };
  const host: AnotherDeviceCaptureHost = {
    start: () =>
      Promise.resolve({
        id: 's1',
        address: 'https://app.test/capture#bon_capture_x',
        expiresAt: 0,
      }),
    read: () => {
      const step = steps[Math.min(calls.reads, steps.length - 1)];
      calls.reads += 1;
      return step instanceof Error ? Promise.reject(step) : Promise.resolve(step);
    },
    answer: (_id, connect) => {
      calls.answers.push(connect);
      return Promise.resolve();
    },
    take: (_id, shot) => {
      if (calls.takeFailures.has(shot)) {
        calls.takeFailures.delete(shot);
        return Promise.reject(new Error('dropped'));
      }
      calls.taken.push(shot);
      return Promise.resolve(
        new File([shots[shot] ?? shot], `${shot}.jpg`, { type: 'image/jpeg' }),
      );
    },
    end: (id) => {
      calls.ended.push(id);
    },
  };
  return { host, calls };
}

/** Runs a session to its end with a clock that never waits; `between` runs before each read. */
async function runToEnd(
  host: AnotherDeviceCaptureHost,
  options: {
    between?: (views: AnotherDeviceCaptureView[], run: AnotherDeviceCaptureRun) => void;
    abortAfterReads?: number;
  } = {},
) {
  const views: AnotherDeviceCaptureView[] = [];
  const files: File[] = [];
  const controller = new AbortController();
  let sleeps = 0;
  const box: { run?: AnotherDeviceCaptureRun } = {};
  const between = () => {
    if (box.run) options.between?.(views, box.run);
  };
  const run = startAnotherDeviceCapture({
    host,
    onView: (view) => views.push(view),
    onFile: (file) => files.push(file),
    signal: controller.signal,
    sleep: () => {
      sleeps += 1;
      between();
      if (options.abortAfterReads !== undefined && sleeps >= options.abortAfterReads) {
        controller.abort();
        return Promise.reject(controller.signal.reason);
      }
      return Promise.resolve();
    },
  });
  box.run = run;
  between();
  await run.done;
  return { views, files };
}

const ASKING: AnotherDeviceSession = {
  state: 'asking',
  device: 'iPhone · Safari',
};
const connected = (...shots: string[]): AnotherDeviceSession => ({
  state: 'connected',
  device: 'iPhone · Safari',
  shots,
});

Deno.test('a code that no device opens ends as expired, and the host already closed it', async () => {
  const { host, calls } = scriptedHost([
    { state: 'waiting' },
    {
      state: 'ended',
      reason: 'expired',
      shots: [],
    },
  ]);
  const { views } = await runToEnd(host);
  assertEquals(
    views.map((v) => v.phase),
    ['starting', 'showing', 'ended'],
  );
  assertEquals(views.at(-1), {
    phase: 'ended',
    reason: 'expired',
    received: 0,
  });
  assertEquals(calls.ended, [], 'a session the host ended is not ended twice');
});

Deno.test('no shot is taken before the person connects the device that asks', async () => {
  const { host, calls } = scriptedHost([
    ASKING,
    ASKING,
    {
      state: 'ended',
      reason: 'expired',
      shots: [],
    },
  ]);
  const { views, files } = await runToEnd(host);
  assertEquals(files, []);
  assertEquals(calls.taken, []);
  assertEquals(
    views.filter((v) => v.phase === 'asking').length,
    1,
    'asking shows once, not each read',
  );
});

Deno.test('connect answers the host once; a second press does nothing', async () => {
  const { host, calls } = scriptedHost([
    ASKING,
    ASKING,
    connected(),
    {
      state: 'ended',
      reason: 'ended_there',
      shots: [],
    },
  ]);
  let pressed = false;
  await runToEnd(host, {
    between: (views, run) => {
      if (!pressed && views.at(-1)?.phase === 'asking') {
        pressed = true;
        run.connect();
        run.connect();
      }
    },
  });
  assertEquals(calls.answers, [true]);
});

Deno.test('not mine answers no, and the session ends as declined', async () => {
  const { host, calls } = scriptedHost([
    ASKING,
    {
      state: 'ended',
      reason: 'declined',
      shots: [],
    },
  ]);
  const { views } = await runToEnd(host, {
    between: (views, run) => {
      if (views.at(-1)?.phase === 'asking') run.decline();
    },
  });
  assertEquals(calls.answers, [false]);
  assertEquals(views.at(-1), {
    phase: 'ended',
    reason: 'declined',
    received: 0,
  });
});

Deno.test('each shot is taken once and staged, across many reads', async () => {
  const { host, calls } = scriptedHost([
    connected(),
    connected('a'),
    connected('a', 'b'),
    connected('b', 'c'),
    { state: 'ended', reason: 'idle', shots: [] },
  ]);
  const { views, files } = await runToEnd(host);
  assertEquals(calls.taken, ['a', 'b', 'c']);
  assertEquals(
    files.map((f) => f.name),
    ['a.jpg', 'b.jpg', 'c.jpg'],
  );
  assertEquals(views.at(-1), { phase: 'ended', reason: 'idle', received: 3 });
  assert(views.some((v) => v.phase === 'connected' && v.received === 2));
});

Deno.test('a shot that arrived just before the session ended is still taken', async () => {
  const { host, calls } = scriptedHost([
    connected('a'),
    { state: 'ended', reason: 'ended_there', shots: ['a', 'b'] },
  ]);
  const { views, files } = await runToEnd(host);
  assertEquals(calls.taken, ['a', 'b']);
  assertEquals(files.length, 2);
  assertEquals(views.at(-1), { phase: 'ended', reason: 'ended_there', received: 2 });
});

Deno.test('a shot the host could not hand over is taken on a later read', async () => {
  const { host, calls } = scriptedHost([
    connected('a'),
    connected('a'),
    {
      state: 'ended',
      reason: 'time_up',
      shots: [],
    },
  ]);
  calls.takeFailures.add('a');
  const { files } = await runToEnd(host);
  assertEquals(
    files.map((f) => f.name),
    ['a.jpg'],
  );
});

Deno.test('reads that keep failing show failed and end the session with the host', async () => {
  const down = new Error('offline');
  const { host, calls } = scriptedHost([down, down, down, down]);
  const { views } = await runToEnd(host);
  assertEquals(views.at(-1), { phase: 'failed' });
  assertEquals(calls.ended, ['s1']);
});

Deno.test('a dropped read or two is ridden out', async () => {
  const down = new Error('offline');
  const { host } = scriptedHost([
    down,
    down,
    connected('a'),
    {
      state: 'ended',
      reason: 'ended_there',
      shots: [],
    },
  ]);
  const { views, files } = await runToEnd(host);
  assertEquals(files.length, 1);
  assertEquals(views.at(-1), {
    phase: 'ended',
    reason: 'ended_there',
    received: 1,
  });
});

Deno.test('the composer stopping ends the session with the host, quietly', async () => {
  const { host, calls } = scriptedHost([connected()]);
  const { views } = await runToEnd(host, { abortAfterReads: 3 });
  assertEquals(calls.ended, ['s1']);
  assert(!views.some((v) => v.phase === 'failed'));
});

Deno.test('another device may send only photos and videos the profile takes', () => {
  assertEquals(anotherDeviceAccept(['image/jpeg', 'application/pdf', 'video/mp4', 'text/plain']), [
    'image/jpeg',
    'video/mp4',
  ]);
});

Deno.test('a code with a mark clears an odd square at its centre, clear of the eyes', () => {
  const shape = qrShape('https://askorchid.app/capture#bon_capture_0123456789ABCDEFGHJKMNPQRS', {
    hasMark: true,
  });
  const area = shape.markArea;
  assert(area !== null);
  assertEquals(area.span % 2, 1);
  assertEquals(area.start * 2 + area.span, shape.size, 'centred');
  for (const { x, y } of shape.modules) {
    const end = area.start + area.span;
    const inMark = x >= area.start && x < end && y >= area.start && y < end;
    assert(!inMark, `module ${x},${y} sits under the mark`);
  }
  assertEquals(shape.eyes, [
    { x: 0, y: 0 },
    { x: shape.size - 7, y: 0 },
    { x: 0, y: shape.size - 7 },
  ]);
});

Deno.test('a code without a mark keeps its centre', () => {
  const shape = qrShape('https://askorchid.app/capture#x', { hasMark: false });
  assertEquals(shape.markArea, null);
});

Deno.test('a start the host refuses shows when a code may be made, and reads nothing', async () => {
  const { host, calls } = scriptedHost([{ state: 'waiting' }]);
  host.start = () => Promise.resolve({ refused: 'too_many_codes', retryAt: 120_000 });
  const { views } = await runToEnd(host);

  assertEquals(views, [{ phase: 'starting' }, { phase: 'refused', retryAt: 120_000 }]);
  assertEquals(calls.reads, 0);
  assertEquals(calls.ended, []);
});

Deno.test('the dialog says where each session stands, with its minutes and shots', () => {
  const now = 1_000_000;
  const words = (view: AnotherDeviceCaptureView) =>
    anotherDeviceStatusWords(defaultLabels, view, now);
  const device = 'iPhone · Safari';
  assertEquals(words({ phase: 'starting' }), { line: 'Making your code…' });
  assertEquals(words({ phase: 'showing', address: 'x', expiresAt: now + 3 * 60_000 }), {
    line: "Scan this code with your phone's camera.",
    under: 'It connects one phone, and stops working in 3 minutes.',
  });
  // why: a code in its last seconds still reads as a minute, never as none.
  assertEquals(
    words({ phase: 'showing', address: 'x', expiresAt: now + 5_000 }).under,
    'It connects one phone, and stops working in 1 minute.',
  );
  assertEquals(words({ phase: 'asking', device }), {
    line: 'iPhone · Safari wants to connect.',
    under: "Connect it only if it's your phone.",
  });
  const connected = words({ phase: 'connected', device, received: 2 });
  assertEquals(
    connected.line,
    'iPhone · Safari is connected. Each photo or video you take there is attached here.',
  );
  assertEquals(connected.under, defaultLabels('@theorem.capture.received', { count: 2 }));
  assertEquals(words({ phase: 'ended', reason: 'declined', received: 0 }), {
    line: "That phone wasn't connected, and this code no longer works.",
    under: undefined,
  });
  assertEquals(
    words({ phase: 'ended', reason: 'ended_there', received: 1 }).under,
    defaultLabels('@theorem.capture.received', { count: 1 }),
  );
  assertEquals(
    words({ phase: 'refused', retryAt: now + 20 * 60_000 }).line,
    defaultLabels('@theorem.capture.too_many_codes', { minutes: 20 }),
  );
  assertEquals(words({ phase: 'failed' }), {
    line: "Couldn't reach your phone's page. Try a new code.",
  });
});

Deno.test('the dialog has the buttons that fit where the session stands, and the second leads', () => {
  const does = (view: AnotherDeviceCaptureView) =>
    captureButtons(defaultLabels, view).map((button) => [button.does, button.isMain]);
  assertEquals(does({ phase: 'starting' }), [['cancel', false]]);
  assertEquals(does({ phase: 'asking', device: 'iPhone' }), [
    ['decline', false],
    ['connect', true],
  ]);
  assertEquals(does({ phase: 'failed' }), [
    ['close', false],
    ['new_code', true],
  ]);
  // why: The host makes no code until later, so asking for one again would only fail.
  assertEquals(does({ phase: 'refused', retryAt: 0 }), [['close', false]]);
});
