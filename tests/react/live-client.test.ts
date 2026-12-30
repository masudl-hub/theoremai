/// <reference lib="dom" />

import { assertEquals, assertInstanceOf, assertThrows } from '@std/assert';
import { labelText, TheoremError, type ToolGate, type TurnEvent } from '../../mod.ts';
import { bytesToBase64 } from '../../src/kernel/util/base64.ts';
import { wrapPcmAsWav } from '../../src/providers/shared/pcm.ts';
import {
  float32Rms,
  float32RmsToLevel,
  INPUT_LEVEL_GAIN,
  timeDomainBytesToLevel,
} from '../../web/src/client/audio-level.ts';
import { clientFailure } from '../../web/src/client/failure.ts';
import {
  applyLiveTurnToolEvent,
  type LiveActiveTool,
  nextActiveTool,
} from '../../web/src/client/live/apply-live-turn-tool-event.ts';
import { pageToolMismatch } from '../../web/src/client/live/live-page-tool.ts';
import { runLiveToolCall } from '../../web/src/client/live/run-live-tool-call.ts';
import {
  LiveSessionClient,
  type LiveSocket,
  prepareLiveAudio,
} from '../../web/src/client/live-client.ts';
import { isPermissionDeniedError } from '../../web/src/client/live-errors.ts';
import {
  type ExecuteToolOnRelay,
  parseLiveServerEnvelope,
} from '../../web/src/client/live-messages.ts';
import {
  downsampleAndConvertToInt16,
  pcm16BytesToFloat32,
} from '../../web/src/client/pcm-downsample.ts';
import type { HostErrorBody } from '../../web/src/client/transport.ts';
import { liveHostEnvelope } from '../../web/src/server/live-envelopes.ts';
import {
  parseLiveClientMessage,
  parseLiveOpenMessage,
} from '../../web/src/server/request-check.ts';
import { liveSessionOpen } from '../../web/src/server/turn-input.ts';
import { assertMalformed } from '../fixtures/malformed.ts';
import { checkpointFixture } from '../fixtures/provider-checkpoint.ts';

Deno.test('isPermissionDeniedError detects permission denial variants', () => {
  assertEquals(isPermissionDeniedError(null), false);
  assertEquals(isPermissionDeniedError('not an error'), false);
  assertEquals(isPermissionDeniedError(new Error('Normal error')), false);

  const notAllowed = new Error('Permission not allowed');
  notAllowed.name = 'NotAllowedError';
  assertEquals(isPermissionDeniedError(notAllowed), true);

  const permDenied = new Error('Permission denied');
  permDenied.name = 'PermissionDeniedError';
  assertEquals(isPermissionDeniedError(permDenied), true);

  assertEquals(isPermissionDeniedError(new Error('User denied audio permission')), true);
});

/** An envelope as the relay sends it: its JSON text. */
function readEnvelope(raw: unknown) {
  return parseLiveServerEnvelope(JSON.stringify(raw));
}

/** A relay envelope that fails its check: `malformed`, and the call goes on. */
function assertBadEnvelope(raw: unknown): void {
  assertMalformed(readEnvelope(raw));
}

Deno.test('parseLiveServerEnvelope reads a line event as a line, and a line without an id as malformed', () => {
  const line = { type: 'line', line: { id: 'msg.1', role: 'assistant' } } as const;
  assertEquals(readEnvelope({ type: 'events', events: [line] }), {
    type: 'events',
    events: [line],
  });
  const read = readEnvelope({
    type: 'events',
    events: [{ type: 'line', line: { id: '', role: 'user' } }],
  });
  assertEquals(read.type === 'events' ? read.events.map((event) => event.type) : read.type, [
    'malformed',
  ]);
});

Deno.test('parseLiveServerEnvelope parses ready, events, error, and tool result payloads', () => {
  assertEquals(
    readEnvelope({
      type: 'ready',
      profile: 'chat',
      sessionId: 'sess_1',
    }),
    {
      type: 'ready',
      profile: 'chat',
      sessionId: 'sess_1',
    },
  );

  assertEquals(
    readEnvelope({
      type: 'events',
      events: [{ type: 'thought', text: 'thinking' }],
    }),
    {
      type: 'events',
      events: [{ type: 'thought', text: 'thinking' }],
    },
  );

  assertEquals(readEnvelope({ type: 'error', error: 'Relay disconnected' }), {
    type: 'error',
    error: 'Relay disconnected',
  });

  assertEquals(
    readEnvelope({
      type: 'executeToolResult',
      callId: 'call_1',
      operationId: 'call_1',
      status: 'settled',
    }),
    {
      type: 'executeToolResult',
      callId: 'call_1',
      operationId: 'call_1',
      status: 'settled',
    },
  );
  const gate: ToolGate = { kind: 'confirmation', tool: 'getWeather' };
  assertEquals(
    readEnvelope({
      type: 'executeToolResult',
      callId: 'call_1',
      operationId: 'call_1',
      status: 'gated',
      gate,
    }),
    { type: 'executeToolResult', callId: 'call_1', operationId: 'call_1', status: 'gated', gate },
  );
  const body: HostErrorBody = {
    error: 'Sorry, that step is no longer waiting for approval.',
    errorKind: 'request',
  };
  assertEquals(
    readEnvelope({
      type: 'executeToolResult',
      callId: 'call_1',
      operationId: 'call_1',
      status: 'refused',
      body,
    }),
    { type: 'executeToolResult', callId: 'call_1', operationId: 'call_1', status: 'refused', body },
  );
});

Deno.test('an envelope or event of a kind this client does not know arrives as unsupported', () => {
  const envelope = { type: 'presence', who: 'relay' };
  assertEquals(readEnvelope(envelope), {
    type: 'unsupported',
    received: 'presence',
    raw: envelope,
  });
  const event = { type: 'sparkle', level: 3 };
  assertEquals(readEnvelope({ type: 'events', events: [event] }), {
    type: 'events',
    events: [{ type: 'unsupported', received: 'sparkle', raw: event }],
  });
});

Deno.test('a malformed envelope or gate arrives as malformed', () => {
  assertMalformed(parseLiveServerEnvelope('{not json'));
  assertBadEnvelope(null);
  assertBadEnvelope('string');
  assertBadEnvelope([]);
  assertBadEnvelope({ type: 'ready', profile: 7 });
  // A gated reply without its gate, a gate that fails its schema, or a status the relay does not send.
  assertBadEnvelope({
    type: 'executeToolResult',
    callId: 'call_1',
    operationId: 'call_1',
    status: 'gated',
  });
  assertBadEnvelope({
    type: 'executeToolResult',
    callId: 'call_1',
    operationId: 'call_1',
    status: 'gated',
    gate: { kind: 'confirmation', tool: 7 },
  });
  assertBadEnvelope({
    type: 'executeToolResult',
    callId: 'call_1',
    operationId: 'call_1',
    status: 'complete',
  });
});

Deno.test('an error of a kind the client does not know arrives as an error without its kind', () => {
  const read = readEnvelope({ type: 'error', error: 'it broke', errorKind: 'secret-value' });
  assertEquals(read, { type: 'error', error: 'it broke' });
});

Deno.test("a malformed event arrives as malformed in its place; the envelope's other events stand", () => {
  const parsed = readEnvelope({
    type: 'events',
    events: [
      { type: 'thought', text: 'before' },
      { type: 'text', text: { secret: 'secret-value' } },
      { text: 'no kind' },
      { type: 'thought', text: 'after' },
    ],
  });
  if (parsed.type !== 'events') throw new Error('expected an events envelope');
  const [before, badText, noKind, after] = parsed.events;
  assertEquals(
    [before, after],
    [
      { type: 'thought', text: 'before' },
      { type: 'thought', text: 'after' },
    ],
  );
  assertEquals(assertMalformed(badText), "a 'text' line failed its wire check: text invalid_type");
  assertEquals(
    assertMalformed(noKind),
    'a line without a kind failed its wire check: type invalid_type',
  );
});

Deno.test('audio-level calculates RMS and scales levels within bounds', () => {
  assertEquals(float32Rms(new Float32Array([])), 0);
  assertEquals(timeDomainBytesToLevel(new Uint8Array([])), 0);

  const silent = new Float32Array([0, 0, 0, 0]);
  assertEquals(float32Rms(silent), 0);
  assertEquals(float32RmsToLevel(silent), 0);

  const tones = new Float32Array([0.5, -0.5, 0.5, -0.5]);
  assertEquals(float32Rms(tones), 0.5);
  assertEquals(float32RmsToLevel(tones), Math.min(1, 0.5 * INPUT_LEVEL_GAIN));

  const byteSilence = new Uint8Array([128, 128, 128, 128]);
  assertEquals(timeDomainBytesToLevel(byteSilence), 0);
});

Deno.test('downsampleAndConvertToInt16 converts sample rates and round-trips with pcm16BytesToFloat32', () => {
  const float32 = new Float32Array([0, 0.5, -0.5, 1, -1]);
  const int16SameRate = downsampleAndConvertToInt16(float32, 16000, 16000);
  assertEquals(int16SameRate.length, float32.length);

  const float32Downsampled = downsampleAndConvertToInt16(float32, 48000, 16000);
  assertEquals(float32Downsampled.length, Math.round(float32.length / 3));

  const bytes = new Uint8Array(int16SameRate.buffer);
  const recoveredFloat32 = pcm16BytesToFloat32(bytes);
  assertEquals(recoveredFloat32.length, float32.length);
  assertEquals(Math.abs(recoveredFloat32[0] - float32[0]) < 0.001, true);
  assertEquals(Math.abs(recoveredFloat32[1] - float32[1]) < 0.001, true);
});

Deno.test('a live tool keeps its activity label through its later phases', () => {
  let shown: LiveActiveTool | null = null;
  const args = {
    gateCallId: undefined,
    withdrawGate: () => {},
    clearInterim: () => {},
    clearActiveTool: () => {},
    reportFailure: () => {},
    setActiveTool: (tool: LiveActiveTool) => {
      shown = nextActiveTool(shown, tool);
    },
  };
  const base = { name: 'search_web', callId: 'call-1', operationId: 'call-1', at: 0 } as const;
  applyLiveTurnToolEvent(
    { type: 'tool', tool: { ...base, phase: 'running', activity: 'Searching the web' } },
    args,
  );
  applyLiveTurnToolEvent({ type: 'tool', tool: { ...base, phase: 'progress', data: {} } }, args);
  assertEquals(shown, { name: 'search_web', activity: 'Searching the web' });
});

function liveToolFailure(event: TurnEvent) {
  const reported: unknown[] = [];
  applyLiveTurnToolEvent(event, {
    gateCallId: undefined,
    withdrawGate: () => {},
    clearInterim: () => {},
    clearActiveTool: () => {},
    reportFailure: (err) => reported.push(err),
    setActiveTool: () => {},
  });
  assertEquals(reported.length, 1);
  return clientFailure(reported[0], { 'error.failed': 'Tool failed.' });
}

Deno.test('a live tool error shows the user wording, never the model message', () => {
  const failure = liveToolFailure({
    type: 'tool',
    tool: {
      name: 'search',
      callId: 'call-1',
      operationId: 'call-1',
      at: 0,
      phase: 'error',
      failure: {
        code: 'upstream',
        kind: 'unavailable',
        message: 'model: retry later',
        error: 'Search is down.',
      },
    },
  });
  assertEquals(failure, {
    error: 'Search is down.',
    errorKind: 'unavailable',
    errorInternal: 'model: retry later',
  });
});

Deno.test('a live gate closes when the model cancels its call, with nothing reported', () => {
  const seen: string[] = [];
  const args = {
    gateCallId: 'call-gated',
    withdrawGate: () => seen.push('withdraw'),
    clearInterim: () => {},
    clearActiveTool: () => seen.push('clear'),
    reportFailure: () => seen.push('report'),
    setActiveTool: () => {},
  };
  applyLiveTurnToolEvent(
    {
      type: 'tool',
      tool: {
        name: 'search',
        callId: 'call-other',
        operationId: 'call-other',
        at: 0,
        phase: 'cancel',
      },
    },
    args,
  );
  assertEquals(seen, []);
  applyLiveTurnToolEvent(
    {
      type: 'tool',
      tool: {
        name: 'lookup',
        callId: 'call-gated',
        operationId: 'call-gated',
        at: 0,
        phase: 'cancel',
      },
    },
    args,
  );
  assertEquals(seen, ['withdraw', 'clear']);
});

/** A relay that holds every call on a permission gate until it is answered. */
function gatedRelay(sent: unknown[]): ExecuteToolOnRelay {
  return (args) => {
    sent.push(args);
    return Promise.resolve({
      status: 'gated',
      gate: { kind: 'permission', tool: 'lookup', permission: 'always_confirm' },
    });
  };
}

Deno.test('a live call the model withdrew at its gate sends nothing more', async () => {
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: gatedRelay(sent),
    name: 'lookup',
    toolArgs: {},
    callId: 'call-gated',
    operationId: 'call-gated',
    onGate: () => Promise.resolve('withdrawn'),
  });
  assertEquals(sent, [{ callId: 'call-gated', operationId: 'call-gated' }]);
});

Deno.test('a live deny goes to the session, which settles the call; nothing else is sent', async () => {
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: gatedRelay(sent),
    name: 'lookup',
    toolArgs: {},
    callId: 'call-gated',
    operationId: 'call-gated',
    onGate: () => Promise.resolve({ decision: 'deny' }),
  });
  assertEquals(sent, [
    { callId: 'call-gated', operationId: 'call-gated' },
    { callId: 'call-gated', operationId: 'call-gated', decision: 'deny' },
  ]);
});

Deno.test('a page tool answers its call with the page output; any other call runs on the relay', async () => {
  const sent: unknown[] = [];
  const seen: unknown[] = [];
  const call = (name: string, callId: string) =>
    runLiveToolCall({
      executeToolOnRelay: (args) => {
        sent.push(args);
        return Promise.resolve(
          args.callId === 'call-page' && args.grantId === undefined
            ? { status: 'dispatched', grantId: 'grant', arguments: { target: 'pricing-final' } }
            : { status: 'settled' },
        );
      },
      pageTools: {
        highlight: (args, made) => {
          seen.push([args, made]);
          return { output: { success: true } };
        },
      },
      name,
      toolArgs: { target: 'pricing' },
      callId,
      operationId: callId,
      onGate: () => Promise.resolve('withdrawn'),
    });
  await call('highlight', 'call-page');
  await call('lookup', 'call-relay');
  // A name the model made up is not looked up on the object's prototype.
  await call('toString', 'call-proto');
  assertEquals(seen, [
    [{ target: 'pricing-final' }, { callId: 'call-page', operationId: 'call-page' }],
  ]);
  assertEquals(sent, [
    { callId: 'call-page', operationId: 'call-page' },
    {
      callId: 'call-page',
      operationId: 'call-page',
      grantId: 'grant',
      output: { success: true },
    },
    { callId: 'call-relay', operationId: 'call-relay' },
    { callId: 'call-proto', operationId: 'call-proto' },
  ]);
});

Deno.test('a relay reads each live message by its schema; a malformed one is a request error', () => {
  assertEquals(parseLiveClientMessage(JSON.stringify({ type: 'text', text: 'hi', extra: 1 })), {
    type: 'text',
    text: 'hi',
  });
  assertEquals(
    parseLiveClientMessage(JSON.stringify({ type: 'context', context: { page: '/' } })),
    { type: 'context', context: { page: '/' } },
  );
  // The open message is the call's first, and only its first.
  assertThrows(() => parseLiveClientMessage(JSON.stringify({ type: 'open' })), TheoremError);
  assertEquals(
    parseLiveClientMessage(
      JSON.stringify({
        type: 'executeTool',
        callId: 'c',
        operationId: 'c',
        decision: 'approve',
        input: { id: 2 },
      }),
    ),
    { type: 'executeTool', callId: 'c', operationId: 'c', decision: 'approve', input: { id: 2 } },
  );
  for (const [text, message] of [
    ['{nope', labelText('error.request')],
    [
      JSON.stringify({ type: 'video', data: 'x' }),
      'live message failed its check: mimeType invalid_type',
    ],
    [
      JSON.stringify({ type: 'executeTool', callId: '', operationId: '' }),
      'live message failed its check: callId too_small; operationId too_small',
    ],
    [
      JSON.stringify({ type: 'executeTool', callId: 'c', operationId: 'c', decision: 'maybe' }),
      'live message failed its check: decision invalid_value',
    ],
    [JSON.stringify({ type: 'wave' }), 'live message failed its check: type invalid_union'],
  ] as const) {
    const err = assertThrows(() => parseLiveClientMessage(text), TheoremError);
    assertEquals([err.kind, err.message], ['request', message]);
  }
});

/** The provider's resumption handle, as the session sends it. */
function handleEvent(handle: string): TurnEvent {
  return {
    type: 'provider_checkpoint',
    providerState: { ...checkpointFixture, data: { liveHandle: handle } },
  };
}

/** A socket the test drives, and timers it fires by hand. */
function liveHarness() {
  const sockets: Array<LiveSocket & { sent: unknown[]; state: number }> = [];
  const timers: Array<{ run: () => void; ms: number; id: number }> = [];
  const real = {
    AudioContext: Reflect.get(globalThis, 'AudioContext'),
    location: Reflect.get(globalThis, 'location'),
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    now: Date.now,
  };
  let now = 1_000_000;
  Reflect.set(
    globalThis,
    'AudioContext',
    class {
      state = 'running';
      close() {}
    },
  );
  Reflect.set(globalThis, 'location', { protocol: 'https:', host: 'example.test' });
  Reflect.set(globalThis, 'setTimeout', (run: () => void, ms: number) => {
    const id = timers.length + 1;
    timers.push({ run, ms, id });
    return id;
  });
  Reflect.set(globalThis, 'clearTimeout', (id: number) => {
    const at = timers.findIndex((timer) => timer.id === id);
    if (at !== -1) timers.splice(at, 1);
  });
  Date.now = () => now;
  return {
    sockets,
    createSocket: (): LiveSocket => {
      const socket = {
        state: WebSocket.CONNECTING as number,
        get readyState() {
          return this.state;
        },
        binaryType: 'blob' as BinaryType,
        sent: [] as unknown[],
        send(data: string) {
          this.sent.push(JSON.parse(data));
        },
        close: () => {},
        onopen: null,
        onmessage: null,
        onclose: null,
        onerror: null,
      } as LiveSocket & { sent: unknown[]; state: number };
      sockets.push(socket);
      return socket;
    },
    /** The socket opens, and the relay says the session is ready. */
    async ready(
      socket: LiveSocket & { state: number },
      events: unknown[] = [],
      ready: Record<string, unknown> = {},
    ) {
      socket.state = WebSocket.OPEN;
      socket.onopen?.call(socket as never, new Event('open'));
      const say = (envelope: unknown) =>
        socket.onmessage?.call(
          socket as never,
          new MessageEvent('message', { data: JSON.stringify(envelope) }),
        );
      say({ type: 'ready', ...ready });
      if (events.length) say({ type: 'events', events });
      await new Promise<void>((resolve) => real.setTimeout(resolve, 0));
    },
    /** The relay sends one envelope, and the client reads what it can. */
    async say(socket: LiveSocket, envelope: unknown) {
      socket.onmessage?.call(
        socket as never,
        new MessageEvent('message', { data: JSON.stringify(envelope) }),
      );
      await new Promise<void>((resolve) => real.setTimeout(resolve, 0));
    },
    drop(socket: LiveSocket & { state: number }) {
      socket.state = WebSocket.CLOSED;
      socket.onclose?.call(socket as never, new CloseEvent('close'));
    },
    /** The reconnect waits, without the 20 second connect timeout. */
    waits: () => timers.filter((timer) => timer.ms !== 20_000).map((timer) => timer.ms),
    advance(ms: number) {
      now += ms;
    },
    fire(ms: number) {
      const at = timers.findIndex((timer) => timer.ms === ms);
      const [timer] = timers.splice(at, 1);
      timer.run();
    },
    realSetTimeout: real.setTimeout,
    restore() {
      Reflect.set(globalThis, 'AudioContext', real.AudioContext);
      Reflect.set(globalThis, 'location', real.location);
      Reflect.set(globalThis, 'setTimeout', real.setTimeout);
      Reflect.set(globalThis, 'clearTimeout', real.clearTimeout);
      Date.now = real.now;
    },
  };
}

Deno.test('a call opens with its options, context, and host message; a changed context follows once', async () => {
  const live = liveHarness();
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    openMessage: { type: 'draft' },
    options: { language: 'fr' },
    context: { page: '/docs' },
    voiceIngress: false,
  });
  try {
    await client.connect();
    const [socket] = live.sockets;
    client.sendText('hello');
    // Set before the call is through: it goes with the opening.
    client.setContext({ page: '/pricing' });
    assertEquals(socket.sent, []);

    await live.ready(socket);
    client.sendText('hello');
    client.setContext({ page: '/pricing' });
    client.setContext({ page: '/pricing', cart: 2 });
    assertEquals(socket.sent, [
      {
        type: 'open',
        options: { language: 'fr' },
        context: { page: '/pricing' },
        host: { type: 'draft' },
      },
      { type: 'text', text: 'hello' },
      { type: 'context', context: { page: '/pricing', cart: 2 } },
    ]);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a video frame goes to the open call; a muted call says so', async () => {
  const live = liveHarness();
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    openMessage: { type: 'draft' },
    voiceIngress: false,
  });
  try {
    await client.connect();
    const [socket] = live.sockets;
    await live.ready(socket);
    client.sendVideo('frame');
    assertEquals(socket.sent.at(-1), { type: 'video', data: 'frame', mimeType: 'image/jpeg' });
    assertEquals(client.toggleMute(), true);
    assertEquals(client.toggleMute(), false);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a dropped call with a resumption handle reconnects, and reports the time away', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    context: { page: '/docs' },
    voiceIngress: false,
    onStatusChange: (status) => void statuses.push(status),
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    live.drop(live.sockets[0]);
    assertEquals(statuses, ['connecting', 'listening', 'reconnecting']);
    assertEquals(live.waits(), [500]);

    // The first try fails before it is ready: the next waits longer.
    live.advance(500);
    live.fire(500);
    await Promise.resolve();
    live.drop(live.sockets[1]);
    assertEquals(live.waits(), [1000]);

    // The page moved on while the call was away.
    client.setContext({ page: '/pricing' });
    live.advance(1000);
    live.fire(1000);
    await Promise.resolve();
    await live.ready(live.sockets[2]);
    assertEquals(live.sockets[2].sent, [
      {
        type: 'open',
        context: { page: '/pricing' },
        resume: { providerState: checkpointFixture, awayMs: 1500 },
      },
    ]);
    assertEquals(statuses.slice(3), ['reconnecting', 'reconnecting', 'listening']);
  } finally {
    client.disconnect();
    live.restore();
  }
});

const ENDED_EVENT = {
  type: 'session',
  session: {
    kind: 'ended',
    message: 'The call ended.',
    ended: { cause: 'go_away', code: 1000, closedAfterMs: 10 },
  },
};

Deno.test('a call the provider ends at its limit is taken up again when it has a handle', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  let ended = 0;
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onStatusChange: (status) => void statuses.push(status),
    onSessionEnded: () => void ended++,
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1'), ENDED_EVENT]);
    assertEquals(statuses, ['connecting', 'listening', 'reconnecting']);
    assertEquals(ended, 0);
    live.fire(500);
    await Promise.resolve();
    await live.ready(live.sockets[1]);
    assertEquals(live.sockets[1].sent, [
      { type: 'open', resume: { providerState: checkpointFixture, awayMs: 0 } },
    ]);
    assertEquals(statuses.at(-1), 'listening');
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a changed pick takes an open call up again with the lines it chooses', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    stated: { options: { plan: 'free' } },
    onStatusChange: (status) => void statuses.push(status),
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    assertEquals(live.sockets[0].sent, [{ type: 'open', stated: { options: { plan: 'free' } } }]);
    client.setStated({ options: { plan: 'free' } });
    assertEquals(statuses.at(-1), 'listening');
    client.setStated({ options: { plan: 'paid' } });
    assertEquals(statuses.at(-1), 'reconnecting');
    live.fire(500);
    await Promise.resolve();
    await live.ready(live.sockets[1]);
    assertEquals(live.sockets[1].sent, [
      {
        type: 'open',
        stated: { options: { plan: 'paid' } },
        resume: { providerState: checkpointFixture, awayMs: 0 },
      },
    ]);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a changed option takes an open call up again with it; with no handle the next call has it', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    options: { language: 'en' },
    onStatusChange: (status) => void statuses.push(status),
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0]);
    client.setOptions({ language: 'fr' });
    assertEquals(statuses, ['connecting', 'listening']);

    await client.connect();
    await live.ready(live.sockets[1], [handleEvent('handle-1')]);
    assertEquals(live.sockets[1].sent, [{ type: 'open', options: { language: 'fr' } }]);
    client.setOptions({ language: 'fr' });
    assertEquals(statuses.at(-1), 'listening');
    client.setOptions({ language: 'en' });
    assertEquals(statuses.at(-1), 'reconnecting');
    live.fire(500);
    await Promise.resolve();
    await live.ready(live.sockets[2]);
    assertEquals(live.sockets[2].sent, [
      {
        type: 'open',
        options: { language: 'en' },
        resume: { providerState: checkpointFixture, awayMs: 0 },
      },
    ]);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a drop with no handle, or after the session ended, ends the call; five failed tries fail it', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  const errors: string[] = [];
  const options = {
    createSocket: live.createSocket,
    voiceIngress: false,
    onStatusChange: (status: string) => void statuses.push(status),
    onError: (err: Error) => void errors.push(err instanceof TheoremError ? err.kind : 'other'),
  };
  const client = new LiveSessionClient(options);
  try {
    await client.connect();
    await live.ready(live.sockets[0]);
    live.drop(live.sockets[0]);
    assertEquals(statuses, ['connecting', 'listening', 'disconnected']);

    await client.connect();
    await live.ready(live.sockets[1], [ENDED_EVENT]);
    live.drop(live.sockets[1]);
    assertEquals(statuses.slice(3), ['connecting', 'listening', 'disconnected']);

    await client.connect();
    await live.ready(live.sockets[2], [handleEvent('handle-3')]);
    live.drop(live.sockets[2]);
    for (const [index, ms] of [500, 1000, 2000, 4000, 8000].entries()) {
      assertEquals(live.waits(), [ms]);
      live.fire(ms);
      await Promise.resolve();
      live.drop(live.sockets[3 + index]);
    }
    assertEquals(live.waits(), []);
    assertEquals(statuses.at(-1), 'error');
    assertEquals(errors, ['network']);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('the call after one that could not reconnect takes it up again; a refused handle starts a new call', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  const history = [{ role: 'user' as const, content: 'Remember the earlier call.' }];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onStatusChange: (status) => void statuses.push(status),
  });
  /** The open socket drops, and all five tries to reconnect fail. */
  const lose = async (open: number) => {
    live.drop(live.sockets[open]);
    for (const [index, ms] of [500, 1000, 2000, 4000, 8000].entries()) {
      live.advance(ms);
      live.fire(ms);
      await Promise.resolve();
      live.drop(live.sockets[open + 1 + index]);
    }
    assertEquals(statuses.at(-1), 'error');
  };
  try {
    await client.connect();
    await live.ready(live.sockets[0], [{ ...handleEvent('handle-1'), history }]);
    await lose(0);

    live.advance(4500);
    await client.connect();
    await live.ready(live.sockets[6], [handleEvent('handle-2')]);
    assertEquals(live.sockets[6].sent, [
      { type: 'open', history, resume: { providerState: checkpointFixture, awayMs: 20_000 } },
    ]);

    // The provider refuses the handle: the call opens as a new one.
    await lose(6);
    await client.connect();
    live.drop(live.sockets[12]);
    await live.ready(live.sockets[13]);
    assertEquals(live.sockets[13].sent, [{ type: 'open', history }]);
    assertEquals(statuses.at(-1), 'listening');
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a relay reads the open message into the session request, with the host context as server', () => {
  const pickable = {
    id: 'pickable',
    allowModelSelect: true,
    models: {
      free: { protocol: 'scripted', provider: 'scripted', apiId: 'free', allowEffortSelect: true },
    },
  };
  const open = parseLiveOpenMessage(
    JSON.stringify({
      type: 'open',
      options: { language: 'fr' },
      context: { page: '/docs' },
      model: 'free',
      effort: 'deep',
      resume: { providerState: checkpointFixture, awayMs: 4200 },
      host: { type: 'draft' },
    }),
  );
  assertEquals(liveSessionOpen(open, pickable, { tier: 'pro' }), {
    inputOptions: { language: 'fr' },
    context: { client: { page: '/docs' }, server: { tier: 'pro' } },
    model: 'free',
    effort: 'deep',
    providerState: checkpointFixture,
    awayMs: 4200,
  });
  assertEquals(liveSessionOpen(parseLiveOpenMessage('{"type":"open"}'), { id: 'fixed' }), {});
  assertEquals(
    assertThrows(() => liveSessionOpen(open, { id: 'fixed' }), TheoremError).kind,
    'request',
  );
  for (const bad of [
    '{not json',
    '{"type":"text","text":"hi"}',
    '{"type":"open","resume":{"handle":"","awayMs":0}}',
    '{"type":"open","resume":{"handle":"h","awayMs":-1}}',
    '{"type":"open","options":{"language":2}}',
  ]) {
    assertEquals(assertThrows(() => parseLiveOpenMessage(bad), TheoremError).kind, 'request');
  }
});

Deno.test('pageToolMismatch names a page tool with no handler, and a handler for no page tool', () => {
  assertEquals(pageToolMismatch(['highlight', 'scroll'], ['highlight', 'lookup']), {
    unanswered: ['scroll'],
    unused: ['lookup'],
  });
  assertEquals(pageToolMismatch([], []), { unanswered: [], unused: [] });
});

Deno.test('a live reconnect sends portable history alongside its checkpoint and the relay preserves both', async () => {
  const live = liveHarness();
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
  });
  const history = [
    { role: 'user' as const, content: 'remember this' },
    { role: 'assistant' as const, content: 'remembered' },
  ];
  const providerState = { ...checkpointFixture, coveredHistoryLength: history.length };
  try {
    await client.connect();
    await live.ready(live.sockets[0], [{ type: 'provider_checkpoint', providerState, history }]);
    live.drop(live.sockets[0]);
    live.fire(1000);
    await live.ready(live.sockets[1]);
    const opened = parseLiveOpenMessage(JSON.stringify(live.sockets[1].sent[0]));
    assertEquals(opened.history, history);
    assertEquals(opened.resume?.providerState, providerState);
    assertEquals(liveSessionOpen(opened, { id: 'live' }).history, history);
  } finally {
    await client.disconnect();
    live.restore();
  }
});

Deno.test('a refused live permission gate never invokes page code', async () => {
  let effects = 0;
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: (args) => {
      sent.push(args);
      return Promise.resolve(
        args.decision === 'deny'
          ? { status: 'settled' }
          : {
              status: 'gated',
              gate: { kind: 'permission', tool: 'write', permission: 'always_confirm' },
            },
      );
    },
    pageTools: {
      write: () => {
        effects++;
        return { output: true };
      },
    },
    name: 'write',
    toolArgs: {},
    callId: 'call',
    operationId: 'issued',
    onGate: () => Promise.resolve({ decision: 'deny' }),
  });
  assertEquals(effects, 0);
  assertEquals(sent, [
    { callId: 'call', operationId: 'issued' },
    { callId: 'call', operationId: 'issued', decision: 'deny' },
  ]);
});

Deno.test('a live page callback follows approval and a claimed dispatch grant', async () => {
  const order: string[] = [];
  let request = 0;
  await runLiveToolCall({
    executeToolOnRelay: (args) => {
      request++;
      order.push(`relay:${request}:${args.grantId ? 'result' : (args.decision ?? 'check')}`);
      return Promise.resolve(
        request === 1
          ? {
              status: 'gated',
              gate: { kind: 'permission', tool: 'write', permission: 'always_confirm' },
            }
          : request === 2
            ? { status: 'dispatched', grantId: 'claimed', arguments: { final: true } }
            : { status: 'settled' },
      );
    },
    pageTools: {
      write: () => {
        order.push('page');
        return { output: true };
      },
    },
    name: 'write',
    toolArgs: {},
    callId: 'call',
    operationId: 'issued',
    onGate: () => {
      order.push('approval');
      return Promise.resolve({ decision: 'approve' });
    },
  });
  assertEquals(order, ['relay:1:check', 'approval', 'relay:2:approve', 'page', 'relay:3:result']);
});

Deno.test('an old page gate cannot execute a browser callback', async () => {
  let effects = 0;
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: (args) => {
      sent.push(args);
      return Promise.resolve(
        sent.length === 1
          ? { status: 'gated', gate: { kind: 'page', tool: 'legacy' } }
          : { status: 'settled' },
      );
    },
    pageTools: {
      legacy: () => {
        effects++;
        return { output: true };
      },
    },
    name: 'legacy',
    toolArgs: {},
    callId: 'c',
    operationId: 'o',
    onGate: () => Promise.resolve('withdrawn'),
  });
  assertEquals(effects, 0);
  assertEquals(sent, [
    { callId: 'c', operationId: 'o' },
    { callId: 'c', operationId: 'o', decision: 'deny' },
  ]);
});

Deno.test('live approval shows the prepared arguments that its later dispatch executes', async () => {
  let request = 0;
  let effects = 0;
  await runLiveToolCall({
    executeToolOnRelay: () => {
      request++;
      return Promise.resolve(
        request === 1
          ? {
              status: 'gated',
              gate: {
                kind: 'confirmation',
                tool: 'write',
                preparedArguments: { recipient: 'approved' },
              },
            }
          : request === 2
            ? { status: 'dispatched', grantId: 'grant', arguments: { recipient: 'approved' } }
            : { status: 'settled' },
      );
    },
    name: 'write',
    toolArgs: { recipient: 'original' },
    callId: 'call',
    operationId: 'operation',
    onGate: (prompt) => {
      assertEquals(prompt.input, { recipient: 'approved' });
      assertEquals(effects, 0);
      return Promise.resolve({ decision: 'approve' });
    },
    pageTools: {
      write: (input) => {
        assertEquals(input, { recipient: 'approved' });
        effects++;
        return { output: true };
      },
    },
  });
  assertEquals(effects, 1);
});

Deno.test('a page call with no handler is answered at once with no answer, so nothing waits on it', async () => {
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: (args) => {
      sent.push(args);
      return Promise.resolve(
        sent.length === 1
          ? { status: 'dispatched', grantId: 'grant', arguments: {} }
          : { status: 'settled' },
      );
    },
    pageTools: {},
    name: 'highlight',
    toolArgs: {},
    callId: 'c',
    operationId: 'o',
  });
  assertEquals(sent, [
    { callId: 'c', operationId: 'o' },
    { callId: 'c', operationId: 'o', grantId: 'grant', unanswered: true },
  ]);
});

Deno.test('a page tool that throws answers with no answer', async () => {
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: (args) => {
      sent.push(args);
      return Promise.resolve(
        sent.length === 1
          ? { status: 'dispatched', grantId: 'grant', arguments: {} }
          : { status: 'settled' },
      );
    },
    pageTools: {
      highlight: () => {
        throw new Error('no such block');
      },
    },
    name: 'highlight',
    toolArgs: {},
    callId: 'c',
    operationId: 'o',
  });
  assertEquals(sent.at(-1), { callId: 'c', operationId: 'o', grantId: 'grant', unanswered: true });
});

Deno.test('with no onGate, a gate is refused rather than left open', async () => {
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: gatedRelay(sent),
    name: 'lookup',
    toolArgs: {},
    callId: 'call-gated',
    operationId: 'call-gated',
  });
  assertEquals(sent, [
    { callId: 'call-gated', operationId: 'call-gated' },
    { callId: 'call-gated', operationId: 'call-gated', decision: 'deny' },
  ]);
});

Deno.test('the host sets the reconnect waits; [] never tries again', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  const errors: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    reconnectDelaysMs: [0, 250],
    onStatusChange: (status) => void statuses.push(status),
    onError: (err) => void errors.push(err instanceof TheoremError ? err.kind : 'other'),
  });
  const never = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    reconnectDelaysMs: [],
    onError: (err) => void errors.push(err instanceof TheoremError ? err.kind : 'other'),
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    live.drop(live.sockets[0]);
    for (const [index, ms] of [0, 250].entries()) {
      assertEquals(live.waits(), [ms]);
      live.fire(ms);
      await Promise.resolve();
      live.drop(live.sockets[1 + index]);
    }
    assertEquals(live.waits(), []);
    assertEquals(statuses.at(-1), 'error');
    assertEquals(errors, ['network']);

    await never.connect();
    await live.ready(live.sockets[3], [handleEvent('handle-2')]);
    live.drop(live.sockets[3]);
    assertEquals(live.waits(), []);
    assertEquals(live.sockets.length, 4);
    assertEquals(errors, ['network', 'network']);
  } finally {
    client.disconnect();
    never.disconnect();
    live.restore();
  }
});

Deno.test('the host sets the connect timeout', async () => {
  const live = liveHarness();
  const errors: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    connectTimeoutMs: 3000,
    onError: (err) => void errors.push(err instanceof TheoremError ? err.kind : 'other'),
  });
  try {
    await client.connect();
    assertEquals(live.waits(), [3000]);
    live.fire(3000);
    assertEquals(errors, ['timeout']);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('with resumeOnEnded false, a call the provider ends is over even with a handle', async () => {
  const live = liveHarness();
  const statuses: string[] = [];
  let ended = 0;
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    resumeOnEnded: false,
    onStatusChange: (status) => void statuses.push(status),
    onSessionEnded: () => void ended++,
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1'), ENDED_EVENT]);
    assertEquals(ended, 1);
    assertEquals(statuses.includes('reconnecting'), false);
    assertEquals(live.waits(), []);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('createSocket gets the relay URL; sendVideo says whether the frame went', async () => {
  const live = liveHarness();
  const urls: string[] = [];
  const client = new LiveSessionClient({
    createSocket: (url) => {
      urls.push(url);
      return live.createSocket();
    },
    relayUrl: 'wss://relay.example.test/live',
    voiceIngress: false,
  });
  try {
    assertEquals(client.sendVideo('frame'), false);
    await client.connect();
    assertEquals(urls, ['wss://relay.example.test/live']);
    assertEquals(client.sendVideo('frame'), false);
    await live.ready(live.sockets[0]);
    assertEquals(client.sendVideo('frame', 'image/webp'), true);
    assertEquals(live.sockets[0].sent.at(-1), {
      type: 'video',
      data: 'frame',
      mimeType: 'image/webp',
    });
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a reconnect wait or connect timeout a timer cannot hold is a config error', () => {
  for (const options of [
    { reconnectDelaysMs: [500, -1] },
    { reconnectDelaysMs: [1.5] },
    { reconnectDelaysMs: [2_147_483_648] },
    { connectTimeoutMs: 0 },
    { audio: { bargeInRms: 2 } },
    { audio: { inputSampleRate: 0 } },
  ]) {
    const err = assertThrows(
      () => new LiveSessionClient({ voiceIngress: false, ...options }),
      TheoremError,
    );
    assertEquals(err.kind, 'config');
  }
});

Deno.test('a host message reaches onHostMessage as it comes; without it, onTurnEvent reads it as unsupported', async () => {
  const live = liveHarness();
  const heard: unknown[] = [];
  const unsupported: unknown[] = [];
  const statuses: string[] = [];
  const client: LiveSessionClient = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onHostMessage: (message) => {
      heard.push(message);
      if ((message as { kind?: string }).kind === 'hang_up') client.disconnect();
    },
    onStatusChange: (status) => void statuses.push(status),
  });
  const plain = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onTurnEvent: (event) => void (event.type === 'unsupported' && unsupported.push(event.received)),
  });
  try {
    await client.connect();
    await live.say(live.sockets[0], { type: 'host', message: { kind: 'before_open' } });
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    await live.say(live.sockets[0], { type: 'host', message: { kind: 'hang_up', reason: 'r' } });
    live.drop(live.sockets[0]);
    assertEquals(heard, [{ kind: 'before_open' }, { kind: 'hang_up', reason: 'r' }]);
    assertEquals(statuses.at(-1), 'disconnected');
    assertEquals(statuses.includes('reconnecting'), false);
    assertEquals(live.sockets.length, 1);

    await plain.connect();
    await live.ready(live.sockets[1]);
    await live.say(live.sockets[1], { type: 'host', message: [1, 'two'] });
    assertEquals(unsupported, ['host']);
  } finally {
    client.disconnect();
    plain.disconnect();
    live.restore();
  }
});

Deno.test('a host message lands while the client still waits on the microphone', async () => {
  const live = liveHarness();
  const heard: unknown[] = [];
  const real = Object.getOwnPropertyDescriptor(navigator, 'mediaDevices');
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia: () => new Promise(() => {}) },
  });
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    onHostMessage: (message) => void heard.push(message),
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0]);
    await live.say(live.sockets[0], { type: 'host', message: 'ended' });
    assertEquals(heard, ['ended']);
  } finally {
    client.disconnect();
    if (real) Object.defineProperty(navigator, 'mediaDevices', real);
    else Reflect.deleteProperty(navigator, 'mediaDevices');
    live.restore();
  }
});

Deno.test('createSocket may wait, and is asked again for each reconnect', async () => {
  const live = liveHarness();
  const opens: boolean[] = [];
  const client = new LiveSessionClient({
    createSocket: async (_url, open) => {
      opens.push(open.reconnect);
      await Promise.resolve();
      return live.createSocket();
    },
    voiceIngress: false,
    reconnectDelaysMs: [0],
  });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    live.drop(live.sockets[0]);
    live.fire(0);
    await new Promise<void>((resolve) => queueMicrotask(resolve));
    await Promise.resolve();
    assertEquals(opens, [false, true]);
    assertEquals(live.sockets.length, 2);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a socket that arrives after its open was given up is closed, never used', async () => {
  const live = liveHarness();
  const late = Promise.withResolvers<LiveSocket>();
  let closed = 0;
  const client = new LiveSessionClient({
    createSocket: () => late.promise,
    voiceIngress: false,
  });
  try {
    const connecting = client.connect();
    client.disconnect();
    const socket = live.createSocket();
    socket.close = () => void closed++;
    late.resolve(socket);
    await connecting;
    assertEquals(closed, 1);
    assertEquals(socket.onmessage, null);
    assertEquals(client.sendVideo('frame'), false);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test("a hang-up closes the socket with code 1000 and the host's reason, read as it hangs up", async () => {
  const live = liveHarness();
  let reason = 'first';
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    hangUpReason: () => reason,
  });
  try {
    await client.connect();
    const [socket] = live.sockets;
    if (socket === undefined) throw new Error('no socket');
    const closes: unknown[][] = [];
    socket.close = (...args: unknown[]) => void closes.push(args);
    await live.ready(socket);
    reason = 'the host hung up';
    client.disconnect();
    assertEquals(closes, [[1000, 'the host hung up']]);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a hang-up with no reason from the host still closes with code 1000', async () => {
  const live = liveHarness();
  const client = new LiveSessionClient({ createSocket: live.createSocket, voiceIngress: false });
  try {
    await client.connect();
    const [socket] = live.sockets;
    if (socket === undefined) throw new Error('no socket');
    const closes: unknown[][] = [];
    socket.close = (...args: unknown[]) => void closes.push(args);
    await live.ready(socket);
    client.disconnect();
    assertEquals(closes, [[1000, undefined]]);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a reason no close frame can carry still hangs up, with no reason, and is reported after', async () => {
  const live = liveHarness();
  const errors: Error[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    hangUpReason: () => 'x'.repeat(124),
    onError: (error) => void errors.push(error),
  });
  try {
    await client.connect();
    const [socket] = live.sockets;
    if (socket === undefined) throw new Error('no socket');
    const closes: unknown[][] = [];
    socket.close = (...args: unknown[]) => void closes.push(args);
    await live.ready(socket);
    client.disconnect();
    assertEquals(closes, [[1000, undefined]]);
    assertEquals(client.sendVideo('frame'), false);
    assertEquals(errors.length, 1);
    assertInstanceOf(errors[0], TheoremError);
  } finally {
    live.restore();
  }
});

Deno.test('a createSocket that hangs times out; one that refuses keeps its kind, as the cause once the retries run out', async () => {
  const live = liveHarness();
  const errors: Error[] = [];
  const hangs = new LiveSessionClient({
    createSocket: () => new Promise<LiveSocket>(() => {}),
    voiceIngress: false,
    connectTimeoutMs: 1000,
    onError: (err) => void errors.push(err),
  });
  let opens = 0;
  const refuses = new LiveSessionClient({
    createSocket: () => {
      opens++;
      if (opens === 1) return live.createSocket();
      return Promise.reject(new TheoremError('auth', 'no token'));
    },
    voiceIngress: false,
    reconnectDelaysMs: [0],
    onError: (err) => void errors.push(err),
  });
  try {
    void hangs.connect();
    await Promise.resolve();
    live.fire(1000);
    assertEquals((errors[0] as TheoremError).kind, 'timeout');

    await refuses.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    live.drop(live.sockets[0]);
    live.fire(0);
    await new Promise<void>((resolve) => live.realSetTimeout(resolve, 0));
    const failed = errors[1] as TheoremError;
    assertEquals(failed.kind, 'network');
    assertEquals((failed.cause as TheoremError).kind, 'auth');
  } finally {
    hangs.disconnect();
    refuses.disconnect();
    live.restore();
  }
});

/** The model's call, as the relay sends it in the session's events. */
function callEvent(callId: string, name: string, operationId = `op-${callId}`): unknown {
  return { type: 'tool', tool: { callId, name, arguments: { a: 1 }, operationId } };
}

Deno.test('with a relay that starts each call, the page sends nothing until the relay sends it a step', async () => {
  const live = liveHarness();
  const errors: string[] = [];
  const gates: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    pageTools: { highlight: (input) => ({ output: { lit: input.target } }) },
    onGate: (prompt) => {
      gates.push(prompt.gate.kind);
      return Promise.resolve({ decision: 'approve', secret: 'typed' });
    },
    onError: (err) => void errors.push(err.message),
  });
  try {
    await client.connect();
    const socket = live.sockets[0];
    await live.ready(
      socket,
      [callEvent('server', 'search'), callEvent('page', 'highlight'), callEvent('sign', 'mail')],
      { startsToolCalls: 'relay' },
    );
    const sent = () => socket.sent.filter((m) => (m as { type: string }).type === 'executeTool');
    assertEquals(sent(), []);

    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'page',
      operationId: 'op-page',
      status: 'dispatched',
      grantId: 'g1',
      arguments: { target: 'title' },
    });
    assertEquals(sent(), [
      {
        type: 'executeTool',
        callId: 'page',
        operationId: 'op-page',
        grantId: 'g1',
        output: { lit: 'title' },
      },
    ]);
    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'page',
      operationId: 'op-page',
      status: 'settled',
    });

    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'sign',
      operationId: 'op-sign',
      status: 'gated',
      gate: {
        kind: 'auth',
        tool: 'mail',
        permission: 'auto',
        authChallenge: {
          service: 'Mail',
          slot: 'mail',
          authType: 'api_key',
          message: 'Sign in to Mail.',
        },
      },
    });
    assertEquals(gates, ['auth']);
    assertEquals(sent().at(-1), {
      type: 'executeTool',
      callId: 'sign',
      operationId: 'op-sign',
      decision: 'approve',
      secret: 'typed',
    });

    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'nobody',
      operationId: 'op-nobody',
      status: 'gated',
      gate: { kind: 'permission', tool: 'x', permission: 'always_confirm' },
    });
    await live.say(socket, {
      type: 'events',
      events: [
        {
          type: 'tool',
          tool: { callId: 'page', name: 'highlight', at: 1, phase: 'complete', output: {} },
        },
      ],
    });
    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'page',
      operationId: 'op-page',
      status: 'dispatched',
      grantId: 'g2',
      arguments: {},
    });
    assertEquals(errors, [
      'the relay sent a step for call nobody, which the page is not waiting to answer',
      'the relay sent a step for call page, which the page is not waiting to answer',
    ]);
    assertEquals(sent().length, 2);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('with no startsToolCalls, the page starts each call and an unasked step is left alone', async () => {
  const live = liveHarness();
  const errors: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onError: (err) => void errors.push(err.message),
  });
  try {
    await client.connect();
    const socket = live.sockets[0];
    await live.ready(socket, [callEvent('server', 'search')]);
    assertEquals(socket.sent.at(-1), {
      type: 'executeTool',
      callId: 'server',
      operationId: 'op-server',
    });
    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'other',
      operationId: 'op-other',
      status: 'dispatched',
      grantId: 'g',
      arguments: {},
    });
    assertEquals(errors, []);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('liveHostEnvelope makes the host envelope the page reads', () => {
  for (const message of [{ type: 'call.ended', reason: 'minutes_ran_out' }, 'x', 3, null, [true]]) {
    assertEquals(parseLiveServerEnvelope(liveHostEnvelope(message)), { type: 'host', message });
  }
});

Deno.test('a relay-started page step runs at once, while another call waits on its gate', async () => {
  const live = liveHarness();
  const gates: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    pageTools: { highlight: () => ({ output: { lit: true } }) },
    onGate: (prompt) => {
      gates.push(prompt.callId);
      return new Promise(() => {});
    },
  });
  try {
    await client.connect();
    const socket = live.sockets[0];
    await live.ready(
      socket,
      [callEvent('one', 'mail'), callEvent('two', 'mail'), callEvent('page', 'highlight')],
      { startsToolCalls: 'relay' },
    );
    const gate = { kind: 'permission', tool: 'mail', permission: 'always_confirm' };
    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'one',
      operationId: 'op-one',
      status: 'gated',
      gate,
    });
    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'two',
      operationId: 'op-two',
      status: 'gated',
      gate,
    });
    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'page',
      operationId: 'op-page',
      status: 'dispatched',
      grantId: 'g',
      arguments: {},
    });
    assertEquals(gates, ['one']);
    assertEquals(
      socket.sent.filter((m) => (m as { type: string }).type === 'executeTool'),
      [
        {
          type: 'executeTool',
          callId: 'page',
          operationId: 'op-page',
          grantId: 'g',
          output: { lit: true },
        },
      ],
    );
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a relay-started page tool asks the person first, then runs once approved', async () => {
  const live = liveHarness();
  const errors: string[] = [];
  const prompts: { kind: string; toolName: string }[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    pageTools: { capture_frame: () => ({ output: { photoId: 'p1' } }) },
    onGate: (prompt) => {
      prompts.push({ kind: prompt.gate.kind, toolName: prompt.toolName });
      return Promise.resolve({ decision: 'approve' });
    },
    onError: (err) => void errors.push(err.message),
  });
  try {
    await client.connect();
    const socket = live.sockets[0];
    await live.ready(socket, [callEvent('cap', 'capture_frame', 'op-cap')], {
      startsToolCalls: 'relay',
    });
    const sent = () => socket.sent.filter((m) => (m as { type: string }).type === 'executeTool');

    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'cap',
      operationId: 'op-cap',
      status: 'gated',
      gate: { kind: 'permission', tool: 'capture_frame', permission: 'always_confirm' },
    });
    assertEquals(prompts, [{ kind: 'permission', toolName: 'capture_frame' }]);
    assertEquals(sent(), [
      { type: 'executeTool', callId: 'cap', operationId: 'op-cap', decision: 'approve' },
    ]);

    await live.say(socket, {
      type: 'executeToolResult',
      callId: 'cap',
      operationId: 'op-cap',
      status: 'dispatched',
      grantId: 'g1',
      arguments: {},
    });
    assertEquals(sent().at(-1), {
      type: 'executeTool',
      callId: 'cap',
      operationId: 'op-cap',
      grantId: 'g1',
      output: { photoId: 'p1' },
    });
    assertEquals(errors, []);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a socket that opened while createSocket was awaited still gets the open message, once', async () => {
  const live = liveHarness();
  const client = new LiveSessionClient({
    createSocket: () => {
      const socket = live.createSocket() as LiveSocket & { state: number };
      socket.state = WebSocket.OPEN;
      return Promise.resolve(socket);
    },
    openMessage: { type: 'draft' },
    voiceIngress: false,
  });
  try {
    await client.connect();
    await new Promise<void>((resolve) => live.realSetTimeout(resolve, 0));
    const [socket] = live.sockets;
    assertEquals(
      (socket.sent as { type: string }[]).map((message) => message.type),
      ['open'],
    );
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a live page tool that fails the call sends its failure, with no output', async () => {
  const sent: unknown[] = [];
  const failed = { code: 'camera_off', message: 'The camera is off.' };
  await runLiveToolCall({
    executeToolOnRelay: (args) => {
      sent.push(args);
      return Promise.resolve(
        sent.length === 1
          ? { status: 'dispatched', grantId: 'grant', arguments: {} }
          : { status: 'settled' },
      );
    },
    pageTools: { capture: () => ({ failed }) },
    name: 'capture',
    toolArgs: {},
    callId: 'c',
    operationId: 'o',
  });
  assertEquals(sent, [
    { callId: 'c', operationId: 'o' },
    { callId: 'c', operationId: 'o', grantId: 'grant', failed },
  ]);
});

/** A client whose ends the test reads, each as its cause, and a failure's kind. */
function endingClient(live: ReturnType<typeof liveHarness>, extra: Record<string, unknown> = {}) {
  const ends: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onCallEnded: (end) => {
      if (end.cause === 'failed') ends.push(`failed:${(end.error as TheoremError).kind}`);
      else if (end.cause === 'agent') ends.push(end.session ? 'agent:session' : 'agent');
      else ends.push(end.cause);
    },
    ...extra,
  });
  return { client, ends };
}

/** The relay closes the socket, as a server closes it. */
function closeCleanly(socket: LiveSocket & { state: number }) {
  socket.state = WebSocket.CLOSED;
  socket.onclose?.call(socket as never, new CloseEvent('close', { wasClean: true, code: 1000 }));
}

Deno.test('a call ended before it connects ends once, as cancelled', async () => {
  const live = liveHarness();
  const { client, ends } = endingClient(live);
  try {
    await client.connect();
    client.disconnect();
    client.disconnect();
    assertEquals(ends, ['cancelled']);
  } finally {
    live.restore();
  }
});

Deno.test('a call the person ends after it connects ends once, as the user, also while it reconnects', async () => {
  const live = liveHarness();
  const { client, ends } = endingClient(live);
  try {
    await client.connect();
    await live.ready(live.sockets[0]);
    client.disconnect();
    client.disconnect();
    assertEquals(ends, ['user']);
    await client.connect();
    await live.ready(live.sockets[1], [handleEvent('handle-1')]);
    live.drop(live.sockets[1]);
    client.disconnect();
    assertEquals(ends, ['user', 'user']);
  } finally {
    live.restore();
  }
});

Deno.test('a provider failure ends the call once, as failed, with its kind', async () => {
  const live = liveHarness();
  const { client, ends } = endingClient(live);
  try {
    await client.connect();
    await live.ready(live.sockets[0], [
      { type: 'error', errorKind: 'rate_limit', error: 'Too many requests.' },
    ]);
    closeCleanly(live.sockets[0]);
    client.disconnect();
    assertEquals(ends, ['failed:rate_limit']);
  } finally {
    live.restore();
  }
});

Deno.test("a relay's error and the close after it end the call once, as failed", async () => {
  const live = liveHarness();
  const { client, ends } = endingClient(live);
  try {
    await client.connect();
    await live.ready(live.sockets[0]);
    await live.say(live.sockets[0], { type: 'error', errorKind: 'unavailable', error: 'Gone.' });
    closeCleanly(live.sockets[0]);
    client.disconnect();
    assertEquals(ends, ['failed:unavailable']);
  } finally {
    live.restore();
  }
});

/** A sound queued to play in the page: it counts how often it was stopped. */
function queuedSound() {
  return {
    stops: 0,
    stop() {
      this.stops += 1;
    },
    disconnect() {},
  };
}

Deno.test('a reply the guardrails withhold stops the queued sound and ends the call, with or without a handle', async () => {
  for (const handle of [[], [handleEvent('handle-1')]]) {
    const live = liveHarness();
    const { client, ends } = endingClient(live);
    try {
      await client.connect();
      await live.ready(live.sockets[0], handle);
      const sound = queuedSound();
      Reflect.set(client, 'playbackNodes', [sound]);
      // What the session sends on a withhold: its error, then a 1011 close.
      await live.say(live.sockets[0], {
        type: 'events',
        events: [{ type: 'error', errorKind: 'safety', error: 'The reply was withheld.' }],
      });
      live.sockets[0].state = WebSocket.CLOSED;
      live.sockets[0].onclose?.call(
        live.sockets[0] as never,
        new CloseEvent('close', { wasClean: true, code: 1011 }),
      );
      assertEquals(sound.stops, 1);
      // A resumption handle does not take the call up again: the call ends with no wait.
      assertEquals([ends, live.waits(), live.sockets.length], [['failed:safety'], [], 1]);
    } finally {
      client.disconnect();
      live.restore();
    }
  }
});

Deno.test('a call the other side closes ends as the agent; a broken socket with no handle fails it', async () => {
  const live = liveHarness();
  const { client, ends } = endingClient(live, { resumeOnEnded: false });
  try {
    await client.connect();
    await live.ready(live.sockets[0]);
    closeCleanly(live.sockets[0]);
    await client.connect();
    await live.ready(live.sockets[1], [handleEvent('handle-1'), ENDED_EVENT]);
    closeCleanly(live.sockets[1]);
    await client.connect();
    await live.ready(live.sockets[2]);
    live.drop(live.sockets[2]);
    client.disconnect();
    assertEquals(ends, ['agent', 'agent:session', 'failed:network']);
  } finally {
    live.restore();
  }
});

Deno.test('a call taken up again after a drop or a changed option does not end', async () => {
  const live = liveHarness();
  const { client, ends } = endingClient(live, { options: { language: 'en' } });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    live.drop(live.sockets[0]);
    live.fire(500);
    await Promise.resolve();
    await live.ready(live.sockets[1], [handleEvent('handle-2')]);
    client.setOptions({ language: 'fr' });
    live.fire(500);
    await Promise.resolve();
    await live.ready(live.sockets[2]);
    assertEquals(ends, []);
    client.disconnect();
    assertEquals(ends, ['user']);
  } finally {
    live.restore();
  }
});

Deno.test('a call whose reconnects run out ends once, as failed', async () => {
  const live = liveHarness();
  const { client, ends } = endingClient(live, { reconnectDelaysMs: [500] });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    live.drop(live.sockets[0]);
    live.fire(500);
    await Promise.resolve();
    live.drop(live.sockets[1]);
    client.disconnect();
    assertEquals(ends, ['failed:network']);
  } finally {
    live.restore();
  }
});

/** An audio output that counts how often the page opens one, and what each was asked. */
function countedAudio() {
  const opened: Array<{ state: string; resumes: number; closes: number }> = [];
  Reflect.set(
    globalThis,
    'AudioContext',
    class {
      state = 'suspended';
      resumes = 0;
      constructor() {
        opened.push(this);
      }
      resume() {
        this.resumes += 1;
        this.state = 'running';
        return Promise.resolve();
      }
      closes = 0;
      close() {
        this.closes += 1;
        this.state = 'closed';
        return Promise.resolve();
      }
    },
  );
  return opened;
}

Deno.test('prepareLiveAudio opens and resumes the audio at once, and the call plays through it without opening its own', async () => {
  const live = liveHarness();
  const opened = countedAudio();
  const { client } = endingClient(live);
  try {
    const audio = prepareLiveAudio();
    assertEquals(
      opened.map((a) => [a.state, a.resumes]),
      [['running', 1]],
    );
    await client.connect({ audio });
    await live.ready(live.sockets[0]);
    assertEquals(opened.length, 1);
    client.disconnect();
    assertEquals(audio.state, 'closed');
  } finally {
    live.restore();
  }
});

Deno.test('a call started without prepared audio opens its own at connect, as before', async () => {
  const live = liveHarness();
  const opened = countedAudio();
  const { client } = endingClient(live);
  try {
    await client.connect();
    assertEquals(
      opened.map((a) => [a.state, a.resumes]),
      [['running', 1]],
    );
    await live.ready(live.sockets[0]);
    assertEquals(opened.length, 1);
    client.disconnect();
    assertEquals(opened[0].state, 'closed');
  } finally {
    live.restore();
  }
});

Deno.test('a reconnect plays through the same audio output, prepared or not, and the call closes it once as it ends', async () => {
  for (const prepared of [true, false]) {
    const live = liveHarness();
    const opened = countedAudio();
    const { client, ends } = endingClient(live);
    try {
      await client.connect(prepared ? { audio: prepareLiveAudio() } : {});
      await live.ready(live.sockets[0], [handleEvent('handle-1')]);
      live.drop(live.sockets[0]);
      live.fire(500);
      await live.ready(live.sockets[1], [handleEvent('handle-2')]);
      live.drop(live.sockets[1]);
      live.fire(500);
      await live.ready(live.sockets[2]);
      assertEquals(
        opened.map((a) => [a.state, a.closes]),
        [['running', 0]],
      );
      client.disconnect();
      client.disconnect();
      assertEquals(
        opened.map((a) => [a.state, a.closes]),
        [['closed', 1]],
      );
      assertEquals(ends, ['user']);
    } finally {
      live.restore();
    }
  }
});

Deno.test('the audio output closes once however the call ends: it fails, or the other side closes it', async () => {
  const live = liveHarness();
  const opened = countedAudio();
  const { client, ends } = endingClient(live, { reconnectDelaysMs: [500] });
  try {
    await client.connect();
    await live.ready(live.sockets[0], [handleEvent('handle-1')]);
    live.drop(live.sockets[0]);
    live.fire(500);
    live.drop(live.sockets[1]);
    assertEquals(
      opened.map((a) => [a.state, a.closes]),
      [['closed', 1]],
    );
    assertEquals(ends, ['failed:network']);
    const far = endingClient(live);
    await far.client.connect();
    await live.ready(live.sockets[2]);
    closeCleanly(live.sockets[2]);
    far.client.disconnect();
    assertEquals(
      opened.map((a) => [a.state, a.closes]),
      [
        ['closed', 1],
        ['closed', 1],
      ],
    );
    assertEquals(far.ends, ['agent']);
  } finally {
    live.restore();
  }
});

Deno.test('afterDelivered runs once the relay has the page answer, and never goes to the relay', async () => {
  const order: string[] = [];
  const sent: unknown[] = [];
  await runLiveToolCall({
    executeToolOnRelay: (args) => {
      sent.push(args);
      order.push(args.grantId ? 'relay has the answer' : 'relay checks');
      return Promise.resolve(
        sent.length === 1
          ? { status: 'dispatched', grantId: 'grant', arguments: {} }
          : { status: 'settled' },
      );
    },
    pageTools: {
      hang_up: () => ({
        output: { ended: true },
        afterDelivered: () => void order.push('after delivered'),
      }),
    },
    name: 'hang_up',
    toolArgs: {},
    callId: 'c',
    operationId: 'o',
  });
  assertEquals(order, ['relay checks', 'relay has the answer', 'after delivered']);
  assertEquals(sent.at(-1), {
    callId: 'c',
    operationId: 'o',
    grantId: 'grant',
    output: { ended: true },
  });
});

Deno.test('afterDelivered does not run when the answer never reaches the relay', async () => {
  let ran = 0;
  let request = 0;
  const done = runLiveToolCall({
    executeToolOnRelay: () => {
      request++;
      return request === 1
        ? Promise.resolve({ status: 'dispatched', grantId: 'grant', arguments: {} })
        : Promise.reject(new TheoremError('network', 'lost'));
    },
    pageTools: { hang_up: () => ({ output: {}, afterDelivered: () => void ran++ }) },
    name: 'hang_up',
    toolArgs: {},
    callId: 'c',
    operationId: 'o',
  });
  await done.catch(() => undefined);
  assertEquals(ran, 0);
});

/** An audio output whose sounds end when the test says: `finish` ends the oldest still playing. */
function heldAudio() {
  const playing: Array<{ onended: (() => void) | null }> = [];
  const real = {
    raf: Reflect.get(globalThis, 'requestAnimationFrame'),
    caf: Reflect.get(globalThis, 'cancelAnimationFrame'),
  };
  const node = () => ({ connect() {}, disconnect() {} });
  Reflect.set(
    globalThis,
    'AudioContext',
    class {
      state = 'running';
      currentTime = 0;
      destination = node();
      close() {}
      createGain() {
        return node();
      }
      createAnalyser() {
        return { ...node(), getByteTimeDomainData() {} };
      }
      createBuffer(_channels: number, length: number, rate: number) {
        const data = new Float32Array(length);
        return { duration: length / rate, getChannelData: () => data };
      }
      createBufferSource() {
        const source = {
          buffer: null,
          onended: null as (() => void) | null,
          connect() {},
          disconnect() {},
          start: () => void playing.push(source),
          stop() {},
        };
        return source;
      }
    },
  );
  Reflect.set(globalThis, 'requestAnimationFrame', () => 0);
  Reflect.set(globalThis, 'cancelAnimationFrame', () => {});
  return {
    playing: () => playing.length,
    finish() {
      playing.shift()?.onended?.();
    },
    restore() {
      Reflect.set(globalThis, 'requestAnimationFrame', real.raf);
      Reflect.set(globalThis, 'cancelAnimationFrame', real.caf);
    },
  };
}

const sound = { type: 'media', media: { data: 'AAAA', mimeType: 'audio/pcm;rate=24000' } };
const settles = (callId: string, operationId: string) => ({
  type: 'executeToolResult',
  callId,
  operationId,
  status: 'settled',
});

/** A call whose page tool `hang_up` answers, and pushes `heard` from `afterHeard`. */
async function hangUpCall(order: string[]) {
  const live = liveHarness();
  const audio = heldAudio();
  const ends: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    pageTools: {
      hang_up: () => ({
        output: { ended: true },
        afterDelivered: () => void order.push('delivered'),
        afterHeard: () => void order.push('heard'),
      }),
    },
    onCallEnded: (end) => void ends.push(end.cause),
  });
  await client.connect();
  const socket = live.sockets[0];
  await live.ready(socket, [sound, callEvent('c', 'hang_up')], { startsToolCalls: 'relay' });
  await live.say(socket, {
    type: 'executeToolResult',
    callId: 'c',
    operationId: 'op-c',
    status: 'dispatched',
    grantId: 'g',
    arguments: {},
  });
  await live.say(socket, settles('c', 'op-c'));
  return { live, audio, client, socket, ends };
}

Deno.test('afterHeard runs once the reply has ended and its sound has played, not when the relay has the answer', async () => {
  const order: string[] = [];
  const { live, audio, client, socket } = await hangUpCall(order);
  try {
    assertEquals(order, ['delivered']);
    await live.say(socket, { type: 'events', events: [sound, sound] });
    await live.say(socket, {
      type: 'events',
      events: [{ type: 'done', stop: { kind: 'generation_complete' } }],
    });
    assertEquals(order, ['delivered']);
    await live.say(socket, {
      type: 'events',
      events: [sound, { type: 'done', stop: { kind: 'completed' } }],
    });
    assertEquals(audio.playing(), 4);
    audio.finish();
    audio.finish();
    audio.finish();
    assertEquals(order, ['delivered']);
    audio.finish();
    await live.say(socket, { type: 'events', events: [] });
    assertEquals(order, ['delivered', 'heard']);
  } finally {
    client.disconnect();
    audio.restore();
    live.restore();
  }
});

Deno.test('afterHeard waits for the reply to a call that ended its turn, and for a reply that starts before the sound has played', async () => {
  const order: string[] = [];
  const { live, audio, client, socket } = await hangUpCall(order);
  try {
    await live.say(socket, { type: 'events', events: [{ type: 'done', stop: { kind: 'tool' } }] });
    audio.finish();
    await live.say(socket, { type: 'events', events: [] });
    assertEquals(order, ['delivered']);
    await live.say(socket, {
      type: 'events',
      events: [sound, { type: 'done', stop: { kind: 'completed' } }],
    });
    await live.say(socket, { type: 'events', events: [sound] });
    audio.finish();
    await live.say(socket, { type: 'events', events: [] });
    assertEquals(order, ['delivered']);
    await live.say(socket, {
      type: 'events',
      events: [{ type: 'done', stop: { kind: 'completed' } }],
    });
    audio.finish();
    await live.say(socket, { type: 'events', events: [] });
    assertEquals(order, ['delivered', 'heard']);
  } finally {
    client.disconnect();
    audio.restore();
    live.restore();
  }
});

Deno.test('afterHeard runs at once when the reply is interrupted, and once when it hangs up', async () => {
  const order: string[] = [];
  const { live, audio, client, socket, ends } = await hangUpCall(order);
  try {
    await live.say(socket, {
      type: 'events',
      events: [sound, { type: 'done', stop: { kind: 'completed' }, interrupted: true }],
    });
    assertEquals(order, ['delivered', 'heard']);
    client.disconnect();
    assertEquals(order, ['delivered', 'heard']);
    assertEquals(ends, ['user']);
  } finally {
    client.disconnect();
    audio.restore();
    live.restore();
  }
});

Deno.test('afterHeard runs once when the call ends before the reply is heard', async () => {
  const order: string[] = [];
  const { live, audio, client, socket } = await hangUpCall(order);
  try {
    await live.say(socket, { type: 'events', events: [sound] });
    assertEquals(order, ['delivered']);
    client.disconnect();
    client.disconnect();
    assertEquals(order, ['delivered', 'heard']);
  } finally {
    audio.restore();
    live.restore();
  }
});

Deno.test('A WAV of one sample plays with no error, and a broken WAV gives one error and no sound', async () => {
  const live = liveHarness();
  const audio = heldAudio();
  const errors: string[] = [];
  const wav = (file: Uint8Array) => ({
    type: 'media',
    media: { data: bytesToBase64(file), mimeType: 'audio/wav' },
  });
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onError: (err) => void errors.push(err.name),
  });
  try {
    await client.connect();
    const [socket] = live.sockets;
    const short = wrapPcmAsWav(new Uint8Array(2), { sampleRate: 24_000, channels: 1 });
    await live.ready(socket, [wav(short)]);
    assertEquals([audio.playing(), errors], [1, []]);
    await live.say(socket, { type: 'events', events: [wav(new Uint8Array(60))] });
    assertEquals([audio.playing(), errors], [1, ['EncodingError']]);
  } finally {
    client.disconnect();
    audio.restore();
    live.restore();
  }
});

Deno.test("the host's own disconnect cancels a step still waiting on the relay, with no onError", async () => {
  const live = liveHarness();
  const errors: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onError: (err) => void errors.push(err.message),
  });
  try {
    await client.connect();
    const socket = live.sockets[0];
    await live.ready(socket, [callEvent('server', 'search')]);
    assertEquals(
      socket.sent.filter((m) => (m as { type: string }).type === 'executeTool').length,
      1,
    );
    client.disconnect();
    await live.say(socket, { type: 'events', events: [] });
    assertEquals(errors, []);
  } finally {
    client.disconnect();
    live.restore();
  }
});

Deno.test('a lost socket still fails a step waiting on the relay as network', async () => {
  const live = liveHarness();
  const kinds: string[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onError: (err) => void kinds.push(err instanceof TheoremError ? err.kind : 'other'),
  });
  try {
    await client.connect();
    const socket = live.sockets[0];
    await live.ready(socket, [callEvent('server', 'search')]);
    live.drop(socket);
    await live.say(socket, { type: 'events', events: [] });
    assertEquals(kinds.includes('network'), true);
  } finally {
    client.disconnect();
    live.restore();
  }
});

/** A call that plays through `heldAudio`, and each status it goes through. */
async function speakingCall() {
  const live = liveHarness();
  const audio = heldAudio();
  const statuses: string[] = [];
  const errors: Error[] = [];
  const client = new LiveSessionClient({
    createSocket: live.createSocket,
    voiceIngress: false,
    onError: (err) => errors.push(err),
    onStatusChange: (status) => {
      if (status !== statuses.at(-1)) statuses.push(status);
    },
  });
  await client.connect();
  const socket = live.sockets[0];
  await live.ready(socket);
  statuses.length = 0;
  const say = (...events: unknown[]) => live.say(socket, { type: 'events', events });
  const leave = () => {
    client.disconnect();
    audio.restore();
    live.restore();
  };
  /** The last sound ends, and the status that follows it settles. */
  const finish = async () => {
    audio.finish();
    await say();
  };
  return { client, live, socket, errors, finish, audio, statuses, say, leave };
}

const ENDED = { type: 'done', stop: { kind: 'completed' } };

Deno.test('a call stays speaking after the reply is written, until its last sound has played', async () => {
  const { finish, statuses, say, leave } = await speakingCall();
  try {
    await say(sound);
    await say(sound, ENDED);
    await finish();
    assertEquals(statuses, ['speaking']);
    await finish();
    assertEquals(statuses, ['speaking', 'listening']);
  } finally {
    leave();
  }
});

Deno.test('a call listens at once when the reply ends with no sound left, or is interrupted', async () => {
  const { finish, statuses, say, leave } = await speakingCall();
  try {
    await say(sound);
    await finish();
    await say(ENDED);
    assertEquals(statuses.at(-1), 'listening');
    await say(sound);
    assertEquals(statuses.at(-1), 'speaking');
    await say({ ...ENDED, stop: { kind: 'cancelled' }, interrupted: true });
    assertEquals(statuses.at(-1), 'listening');
  } finally {
    leave();
  }
});

const badSound = { type: 'media', media: { data: '%%%', mimeType: 'audio/pcm;rate=24000' } };
const INTERRUPTED = { ...ENDED, stop: { kind: 'cancelled' }, interrupted: true };

Deno.test('audio that cannot be decoded never leaves a call stuck on speaking', async () => {
  for (const kind of ['completed', 'tool', 'generation_complete']) {
    const { statuses, errors, say, leave } = await speakingCall();
    try {
      await say(badSound);
      await say({ type: 'done', stop: { kind } });
      assertEquals([statuses.at(-1), errors.length], ['listening', 1], kind);
    } finally {
      leave();
    }
  }
});

Deno.test('sound that arrives together with its own interruption is not played', async () => {
  const { audio, statuses, say, leave } = await speakingCall();
  try {
    await say(sound, INTERRUPTED);
    assertEquals([audio.playing(), statuses.at(-1)], [0, 'listening']);
    await say(INTERRUPTED, sound);
    assertEquals([audio.playing(), statuses.at(-1)], [1, 'speaking']);
  } finally {
    leave();
  }
});

Deno.test('a reply ended twice, or ended after its sound, listens once', async () => {
  for (const early of [true, false]) {
    const { finish, statuses, say, leave } = await speakingCall();
    try {
      await say(sound);
      if (early) await say(ENDED, ENDED);
      await finish();
      await say(ENDED);
      await say(ENDED);
      assertEquals(statuses, ['speaking', 'listening']);
    } finally {
      leave();
    }
  }
});

Deno.test('a sound that ends after the call is over does not bring its status back', async () => {
  for (const end of ['drop', 'hang up']) {
    const { client, live, socket, finish, statuses, say, leave } = await speakingCall();
    try {
      await say(sound, ENDED);
      if (end === 'drop') live.drop(socket);
      else client.disconnect();
      await finish();
      assertEquals(statuses, ['speaking', 'disconnected'], end);
    } finally {
      leave();
    }
  }
});
