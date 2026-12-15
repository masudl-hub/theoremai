import { assertEquals, assertRejects } from '@std/assert';
import { z } from 'zod';
import { TheoremError } from '../../../src/guardrails/error.ts';
import type { JsonObject } from '../../../src/kernel/json.ts';
import {
  callProtocol,
  checkBinding,
  createProviderRegistry,
  defineProvider,
  type ProtocolRequest,
  query,
} from '../../../src/kernel/protocols/mod.ts';
import { geminiLive } from '../../../src/providers/gemini/live-protocol.ts';

// Frames follow the shapes recorded from gemini-3.1-flash-live (23/09/2026); text is synthetic.

/** A WebSocket that opens on the next tick and answers each frame it is sent from a script. */
class FakeSocket extends EventTarget {
  readyState: number = WebSocket.CONNECTING;
  sent: JsonObject[] = [];
  constructor(
    readonly url: string,
    private readonly answer: (frame: JsonObject, socket: FakeSocket) => void,
  ) {
    super();
    setTimeout(() => {
      this.readyState = WebSocket.OPEN;
      this.dispatchEvent(new Event('open'));
    }, 0);
  }
  send(text: string) {
    const frame = JSON.parse(text) as JsonObject;
    this.sent.push(frame);
    this.answer(frame, this);
  }
  receive(frame: JsonObject | string, binary = false) {
    const text = typeof frame === 'string' ? frame : JSON.stringify(frame);
    const data = binary ? new Blob([text]) : text;
    this.dispatchEvent(new MessageEvent('message', { data }));
  }
  fail() {
    this.dispatchEvent(new Event('error'));
  }
  close(code = 1000, reason = '') {
    if (this.readyState === WebSocket.CLOSED) return;
    this.readyState = WebSocket.CLOSED;
    this.dispatchEvent(new CloseEvent('close', { code, reason }));
  }
}

const google = defineProvider({
  id: 'google-test',
  name: 'Google',
  description: 'A test Gemini host.',
  key: z.string(),
  authorize: query('key'),
  serves: () => [{ protocol: geminiLive, baseUrl: 'wss://gemini.test/ws' }],
});

const request = {
  system: 'Be brief.',
  input: [{ type: 'text', text: 'Hello' }],
  builtins: [],
  structured: null,
  image: null,
} as unknown as ProtocolRequest;

function open(
  answer: (frame: JsonObject, socket: FakeSocket) => void,
  turn: Partial<ProtocolRequest> = {},
  vault: Record<string, string> = { main: 'k-main' },
  fallbackKeySlot?: string,
  signal?: AbortSignal,
  options?: JsonObject,
) {
  const sockets: FakeSocket[] = [];
  const registry = createProviderRegistry();
  registry.register(google, { keySlot: 'main', ...(fallbackKeySlot ? { fallbackKeySlot } : {}) });
  const provider = registry.require('google-test', 'gemini-live');
  const call = callProtocol({
    provider,
    binding: checkBinding(
      provider,
      {
        protocol: 'geminiLive',
        provider: 'google-test',
        apiId: 'gemini-live',
        ...(options ? { options } : {}),
      },
      'live',
    ),
    profileType: 'live',
    vault,
    ...(signal ? { signal } : {}),
    openWebSocket: (url) => {
      const socket = new FakeSocket(url, answer);
      sockets.push(socket);
      return Promise.resolve(socket as unknown as WebSocket);
    },
    wait: async () => {},
  });
  return { sockets, session: () => call.openSession({ ...request, ...turn }) };
}

/** Answers setup, then speaks one turn after the first input. */
function script(frame: JsonObject, socket: FakeSocket) {
  if (frame.setup) queueMicrotask(() => socket.receive({ setupComplete: {} }, true));
  if (frame.realtimeInput)
    queueMicrotask(() => {
      socket.receive({ serverContent: { modelTurn: { parts: [{ text: 'Hi there.' }] } } });
      socket.receive({ sessionResumptionUpdate: { newHandle: 'h-1', resumable: true } });
      socket.receive({
        serverContent: { turnComplete: true },
        usageMetadata: { promptTokenCount: 3, responseTokenCount: 2 },
      });
      socket.close(1000, 'bye');
    });
}

Deno.test('geminiLive signs in with the key in the query, waits for setup, and speaks a turn', async () => {
  const { sockets, session } = open(script);
  const live = await session();
  const events = await Array.fromAsync(live.events());
  const url = new URL(sockets[0]?.url ?? '');
  assertEquals(
    url.origin + url.pathname,
    'wss://gemini.test/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent',
  );
  assertEquals(url.searchParams.get('key'), 'k-main');
  const setup = sockets[0]?.sent[0]?.setup as JsonObject;
  assertEquals(setup.model, 'models/gemini-live');
  assertEquals(setup.inputAudioTranscription, {});
  assertEquals(sockets[0]?.sent[1], { realtimeInput: { text: 'Hello' } });
  assertEquals(
    events.filter((event) => event.type === 'text'),
    [{ type: 'text', text: 'Hi there.' }],
  );
  const done = events.filter((event) => event.type === 'done');
  assertEquals(done, [{ type: 'done', stop: { kind: 'completed' }, state: { liveHandle: 'h-1' } }]);
  assertEquals(live.closeInfo?.(), { code: 1000, reason: 'bye' });
});

Deno.test("a binding's proactivity goes into setup as given; without one, setup has none", async () => {
  const proactive = open(script, {}, undefined, undefined, undefined, {
    proactivity: { proactiveVideo: true },
  });
  await Array.fromAsync((await proactive.session()).events());
  const setup = proactive.sockets[0]?.sent[0]?.setup as JsonObject;
  assertEquals(setup.proactivity, { proactiveVideo: true });

  const plain = open(script);
  await Array.fromAsync((await plain.session()).events());
  const plainSetup = plain.sockets[0]?.sent[0]?.setup as JsonObject;
  assertEquals('proactivity' in plainSetup, false);
});

Deno.test('a quota close at setup reopens on the fallback key', async () => {
  const { sockets, session } = open(
    (frame, socket) => {
      if (frame.setup && new URL(socket.url).searchParams.get('key') === 'k-main')
        queueMicrotask(() => socket.close(1011, 'You exceeded your current quota.'));
      else script(frame, socket);
    },
    {},
    { main: 'k-main', spare: 'k-spare' },
    'spare',
  );
  const live = await session();
  await Array.fromAsync(live.events());
  assertEquals(
    sockets.map((socket) => new URL(socket.url).searchParams.get('key')),
    ['k-main', 'k-spare'],
  );
});

Deno.test('a bad key closing setup is an auth error', async () => {
  const { session } = open((frame, socket) => {
    if (frame.setup)
      queueMicrotask(() => socket.close(1007, 'API key not valid. Please pass a valid API key.'));
  });
  const error = await assertRejects(() => session(), TheoremError);
  assertEquals(error.kind, 'auth');
});

Deno.test('a resumed session sends its handle and only what came after it', async () => {
  const { sockets, session } = open(script, {
    state: { liveHandle: 'h-0' },
    stateHistoryLength: 2,
    history: [
      { role: 'user', content: 'one' },
      { role: 'assistant', content: 'two' },
      { role: 'user', content: 'three' },
    ],
  });
  const live = await session();
  await Array.fromAsync(live.events());
  const setup = sockets[0]?.sent[0]?.setup as JsonObject;
  assertEquals(setup.sessionResumption, { handle: 'h-0' });
  const content = sockets[0]?.sent[1]?.clientContent as JsonObject;
  assertEquals((content.turns as JsonObject[]).length, 1);
});

Deno.test('at setup, a socket error is network, an error frame its status kind, a garbled frame bad_response', async () => {
  const kinds = [];
  for (const trouble of [
    (socket: FakeSocket) => socket.fail(),
    (socket: FakeSocket) => socket.receive({ error: { code: 403, message: 'key rejected' } }),
    (socket: FakeSocket) => socket.receive('{not json'),
  ]) {
    const { session } = open((frame, socket) => {
      if (frame.setup) queueMicrotask(() => trouble(socket));
    });
    kinds.push((await assertRejects(() => session(), TheoremError)).kind);
  }
  assertEquals(kinds, ['network', 'auth', 'bad_response']);
});

Deno.test('a slot with no key in the vault is an auth error, and no socket opens', async () => {
  const { sockets, session } = open(script, {}, {});
  assertEquals((await assertRejects(() => session(), TheoremError)).kind, 'auth');
  assertEquals(sockets.length, 0);
});

Deno.test('a session aborted before it opens rejects', async () => {
  const controller = new AbortController();
  controller.abort();
  const { session } = open(script, {}, undefined, undefined, controller.signal);
  const error = await assertRejects(() => session());
  assertEquals((error as Error).name, 'AbortError');
});

/** Answers setup, then on the first input sends `before` and closes with `code`. */
function closing(code: number, reason: string, before: JsonObject[] = []) {
  return (frame: JsonObject, socket: FakeSocket) => {
    if (frame.setup) queueMicrotask(() => socket.receive({ setupComplete: {} }));
    if (frame.realtimeInput)
      queueMicrotask(() => {
        for (const sent of before) socket.receive(sent);
        socket.close(code, reason);
      });
  };
}

Deno.test('a session close: normal carries no error, abnormal the kind of its code', async () => {
  const kinds = [];
  for (const code of [1000, 1006, 1008, 1011, 4000]) {
    const { session } = open(closing(code, 'closed'));
    const live = await session();
    await Array.fromAsync(live.events());
    const error = live.closeInfo?.()?.error;
    kinds.push([code, error instanceof TheoremError ? error.kind : error]);
  }
  assertEquals(kinds, [
    [1000, undefined],
    [1006, 'network'],
    [1008, 'unsupported'],
    [1011, 'unavailable'],
    [4000, 'unavailable'],
  ]);
});

Deno.test('a close after goAway carries the warning beside the close facts; without one, none', async () => {
  const warned = open(closing(1008, 'session limit', [{ goAway: { timeLeft: '50s' } }]));
  const live = await warned.session();
  await Array.fromAsync(live.events());
  const info = live.closeInfo?.();
  assertEquals(
    [info?.code, info?.reason, info?.error instanceof TheoremError ? info.error.kind : info?.error],
    [1008, 'session limit', 'unsupported'],
  );
  assertEquals(info?.warning?.timeLeftMs, 50_000);
  assertEquals(typeof info?.warning?.closedAfterMs, 'number');
  const quiet = await open(closing(1008, 'idle')).session();
  await Array.fromAsync(quiet.events());
  assertEquals(quiet.closeInfo?.()?.warning, undefined);
});

Deno.test("a tool's picture waits for the reply under way to end, and goes at once when none is", async () => {
  const picture = { type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgo=' } as const;
  let speak: (frame: JsonObject) => void = () => {};
  const { sockets, session } = open((frame, socket) => {
    if (frame.setup) queueMicrotask(() => socket.receive({ setupComplete: {} }, true));
    speak = (said) => socket.receive(said);
  });
  const live = await session();
  const events = live.events()[Symbol.asyncIterator]();
  const sent = () => (sockets[0]?.sent ?? []).slice(2).map((frame) => Object.keys(frame)[0]);
  const hear = async (frame: JsonObject) => {
    speak(frame);
    await events.next();
  };
  await hear({ serverContent: { modelTurn: { parts: [{ text: 'Let me look' }] } } });
  await live.sendToolResult({ callId: 'c1', name: 'look', text: 'Here.', parts: [picture] });
  assertEquals(sent(), ['toolResponse']);
  await hear({ serverContent: { modelTurn: { parts: [{ text: ' at it.' }] } } });
  assertEquals(sent(), ['toolResponse']);
  await hear({ serverContent: { turnComplete: true } });
  assertEquals(sent(), ['toolResponse', 'clientContent']);
  await live.sendToolResult({ callId: 'c2', name: 'look', text: 'Again.', parts: [picture] });
  assertEquals(sent(), ['toolResponse', 'clientContent', 'toolResponse', 'clientContent']);
  await hear({ serverContent: { modelTurn: { parts: [{ text: 'Cut' }] } } });
  await live.sendToolResult({ callId: 'c3', name: 'look', text: 'Late.', parts: [picture] });
  await hear({ serverContent: { interrupted: true } });
  assertEquals(sent().slice(4), ['toolResponse', 'clientContent']);
  await live.close();
});
