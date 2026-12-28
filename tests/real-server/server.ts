/**
 * A Theorem server on this machine whose models are scripted: no key, and no request leaves it. Each
 * client has handlers of its own under `/<client>/`, so two clients that do the same meet the same
 * host. A message holds the fault it wants: `[refuse]` is answered 503 the first time it comes, and
 * the reply to `[cut]` loses its connection half way.
 *
 * @module
 */

import { z } from 'zod';
import {
  defaultKernelScope,
  getProfile,
  type ModelEvent,
  type ModelRequest,
  type ProfileDefinition,
  registerProfile,
  registerTool,
  TheoremError,
  type TurnModel,
} from '../../mod.ts';
import { clientProfileInterface } from '../../src/interface/mod.ts';
import { createStudioLiveHandler } from '../../studio/server/live.ts';
import {
  createMemoryConversationStore,
  createTheoremDecisionHandler,
  createTheoremEmbeddingHandler,
  createTheoremHandler,
  createTheoremHostHandler,
} from '../../web/src/server/mod.ts';
import { MockLiveWebSocket } from '../fixtures/live-socket.ts';
import { FIXTURE_VAULT, fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

type Handler = (request: Request) => Promise<Response>;

/** Longer than a client gathers changes for, so each piece of a reply shows by itself. */
const PIECE_MS = 150;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

registerTool({
  type: 'function',
  name: 'real_lookup',
  description: 'Look a record up',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.object({ id: z.string() }),
  output: z.object({ id: z.string(), size: z.number() }),
  handler: ({ id }: { id: string }) => ({ id, size: id.length }),
});
registerTool({
  type: 'function',
  name: 'real_delete',
  description: 'Delete a record',
  category: 'test',
  access: 'destructive',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'always_confirm',
  input: z.object({ id: z.string() }),
  output: z.object({ deleted: z.string() }),
  handler: ({ id }: { id: string }) => ({ deleted: id }),
});

/** What the model answers, piece by piece. It says what reached it, so a lost part shows. */
function replyTo(req: ModelRequest): string[] {
  const history = req.history ?? [];
  const last = history.at(-1);
  if (last?.role === 'tool') return ['The tool said ', `${JSON.stringify(last.content)}.`];
  const picture = /"data":"([^"]+)"/.exec(askedIn(req))?.[1];
  if (picture) return ['I got a picture ', `of ${atob(picture).length} bytes.`];
  const asked = history.filter(({ role }) => role === 'user').length;
  return [`After ${asked}: `, 'one, ', 'two, ', 'three.'];
}

/** The newest message, wherever the kernel put it, as JSON. */
function askedIn(req: ModelRequest): string {
  return JSON.stringify([req.history?.at(-1), req.input]);
}

const model: TurnModel = {
  complete: async function* (req): AsyncGenerator<ModelEvent> {
    if (req.history?.at(-1)?.role !== 'tool' && askedIn(req).includes('delete 7')) {
      yield {
        type: 'tool',
        tool: { name: 'real_delete', arguments: { id: '7' }, callId: 'call-1' },
      };
      yield { type: 'done', stop: { kind: 'tool' } };
      return;
    }
    for (const text of replyTo(req)) {
      yield { type: 'text', text };
      await wait(PIECE_MS);
    }
    yield { type: 'done', stop: { kind: 'completed' } };
  },
};

function chatProfile(id: string): ProfileDefinition {
  return {
    type: 'text',
    id,
    identity: { handle: 'helper', system: 'Answer in few words.' },
    models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
    tools: { allow: ['real_delete'] },
    inputs: {
      text: true,
      attachments: { accept: ['image/png'] },
      maxFiles: 2,
      maxBytes: 10_000,
      maxTurnBytes: 20_000,
    },
    guardrails: { detect: 'ignore' },
  };
}

function chatHandler(): Handler {
  const store = createMemoryConversationStore();
  let ends = 0;
  return withFaults(
    createTheoremHandler({
      conversationStore: {
        ...store,
        async write(...args) {
          const result = await store.write(...args);
          if (result.written && args[3].transcript.at(-1)?.kind === 'turn-done') ends += 1;
          return result;
        },
      },
      operationRetentionMs: TEST_OPERATION_RETENTION_MS,
      profile: chatProfile('real-chat'),
      provider: () => fixtureHostOptions(model),
    }),
    () => ends,
  );
}

/**
 * `handler` behind a network that fails where a message asks for it. `ends` counts the replies that
 * the host has saved with their end.
 */
function withFaults(handler: Handler, ends: () => number): Handler {
  const refused = new Set<string>();
  return async (request) => {
    if (request.method !== 'POST' || !request.url.endsWith('/turn')) return handler(request);
    const body = await request.clone().text();
    const marked = /\[refuse\][^"]*/.exec(body)?.[0];
    if (marked && !refused.has(marked)) {
      refused.add(marked);
      return new Response('The host is away', { status: 503 });
    }
    const isCut = body.includes('[cut]');
    if (!isCut && !body.includes('[lost]')) return handler(request);
    const before = ends();
    const gone = new AbortController();
    return cutAfter(
      await handler(new Request(request, { signal: gone.signal })),
      'one, ',
      async (rest) => {
        // why: The host ends a reply as cancelled when its client is gone, which the request says.
        if (isCut) gone.abort();
        while (!(await rest.read().catch(() => ({ done: true }))).done);
        while (ends() === before) await wait(5);
      },
    );
  };
}

type Rest = ReadableStreamDefaultReader<Uint8Array>;

/**
 * `response`, whose connection breaks once `text` has gone out. `end` says what becomes of the rest.
 *
 * why: The client reads the conversation again as soon as it sees the break, so the host has ended
 * the reply before it. Else what the client draws would hang on which of the two came first.
 */
function cutAfter(response: Response, text: string, end: (rest: Rest) => Promise<void>): Response {
  const reader = response.body?.getReader();
  if (!reader) return response;
  let isOut = false;
  const body = new ReadableStream<Uint8Array>({
    async pull(controller) {
      if (isOut) {
        await end(reader);
        // why: The client has time to draw the last piece, so what it drew does not hang on speed.
        await wait(PIECE_MS);
        controller.error(new Error('the connection broke'));
        return;
      }
      const { value, done } = await reader.read();
      if (done) return controller.close();
      isOut = new TextDecoder().decode(value).includes(text);
      controller.enqueue(value);
    },
  });
  return new Response(body, response);
}

function decisionHandler(): Handler {
  return createTheoremDecisionHandler({
    profile: {
      type: 'decision',
      id: 'real-decision',
      identity: { handle: 'triage' },
      models: {
        jev: { protocol: 'systemOne', provider: 'typesafe', apiId: 'jev-latest', timeoutMs: 1000 },
      },
      inputs: { state: 'json', maxStateBytes: 200 },
      decision: { contract: 'test.v1' },
    },
    questions: {
      next: {
        type: 'choice',
        instructions: 'Choose the safest next action.',
        criteria: { ask_user: 'Ask first.', execute: 'Do it.' },
      },
      risk: {
        type: 'score',
        instructions: 'How risky?',
        criteria: ['low: fine', 'high: not fine'],
      },
    },
    vault: { slot_a: 'k' },
    fetch: (_url, init) => {
      const isRisky = String(init?.body).includes('delete');
      const choice = isRisky ? 'ask_user' : 'execute';
      return Promise.resolve(
        Response.json({
          model: 'jev-1.13.0',
          answers: {
            next: {
              type: 'choice',
              choice,
              confidence: 0.9,
              probabilities: isRisky
                ? { ask_user: 0.9, execute: 0.1 }
                : { ask_user: 0.1, execute: 0.9 },
            },
            risk: {
              type: 'score',
              score: isRisky ? 1 : 0,
              confidence: 0.8,
              legend: { 0: 'low', 1: 'high' },
              probabilities: isRisky ? { 0: 0.1, 1: 0.9 } : { 0: 0.9, 1: 0.1 },
            },
          },
          usage: { input_tokens: 1000, output_tokens: 5 },
        }),
      );
    },
  });
}

function embeddingHandler(): Handler {
  return createTheoremEmbeddingHandler({
    profile: {
      type: 'embedding',
      id: 'real-embedding',
      identity: { handle: 'search' },
      inputs: { text: true },
      models: {
        gemini: {
          protocol: 'geminiEmbeddings',
          provider: 'gemini',
          apiId: 'gemini-embedding-2',
        },
      },
    },
    vault: FIXTURE_VAULT,
    fetch: (_url, init) => {
      const { requests } = JSON.parse(String(init?.body)) as { requests: unknown[] };
      // Each vector is made from its own input, so two that change places show.
      const embeddings = requests.map((one) => ({
        values: [0.125, JSON.stringify(one).length / 1024],
      }));
      return Promise.resolve(Response.json({ embeddings }));
    },
  });
}

/**
 * The samples that the case speaks, at the 16,000 a second that the model hears. The model answers
 * once it has them all: a wait for silence would end early while this machine is busy.
 */
const SPOKEN = 6_400;

/** The model of a live call. It says how much sound it heard, and answers in sound of its own. */
class ScriptedVoice extends MockLiveWebSocket {
  #samples = 0;
  #loudest = 0;

  override send(data: string): void {
    super.send(data);
    const { realtimeInput } = JSON.parse(data);
    if (typeof realtimeInput?.text === 'string') this.#answer(`You wrote ${realtimeInput.text}.`);
    const sound = realtimeInput?.audio?.data;
    if (typeof sound === 'string') this.#hear(sound);
  }

  #hear(sound: string): void {
    const bytes = Uint8Array.from(atob(sound), (char) => char.charCodeAt(0));
    const view = new DataView(bytes.buffer);
    this.#samples += bytes.length / 2;
    for (let at = 0; at + 1 < bytes.length; at += 2)
      this.#loudest = Math.max(this.#loudest, Math.abs(view.getInt16(at, true)));
    if (this.#samples < SPOKEN) return;
    const heard = `${this.#samples} samples, the loudest ${this.#loudest}`;
    this.deliver({ serverContent: { inputTranscription: { text: heard } } });
    this.#answer('I heard you.');
  }

  #answer(text: string): void {
    const data = btoa(
      String.fromCharCode(...new Uint8Array(new Int16Array(2400).fill(8000).buffer)),
    );
    this.deliver({ serverContent: { outputTranscription: { text } } });
    this.deliver({
      serverContent: {
        modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data } }] },
      },
    });
    this.deliver({ serverContent: { generationComplete: true } });
    this.deliver({ serverContent: { turnComplete: true } });
  }
}

registerProfile({
  type: 'live',
  id: 'real-live',
  identity: { handle: 'Line' },
  models: {
    main: {
      protocol: 'geminiLive',
      provider: 'gemini',
      apiId: 'gemini-3.8-live',
      keySlot: 'identity',
    },
  },
  tools: { allow: [] },
  live: { voice: 'Aoede', ingress: { text: true, audio: true, video: false } },
});
const voice = getProfile('real-live');

function liveHandler(): Handler {
  const calls = createStudioLiveHandler(
    voice,
    {
      vault: { identity: 'fixture-key' },
      openWebSocket: () => {
        const socket = new ScriptedVoice();
        setTimeout(() => socket.open(), 0);
        return Promise.resolve(socket as unknown as WebSocket);
      },
    },
    (request) => Deno.upgradeWebSocket(request),
    { session: () => 'caller' },
  );
  return (request) =>
    request.headers.has('upgrade')
      ? calls(request)
      : Promise.resolve(
          Response.json({ interface: clientProfileInterface(voice, defaultKernelScope.tools) }),
        );
}

const PARTS: Record<string, () => Handler> = {
  chat: chatHandler,
  busy: () =>
    createTheoremHandler({
      conversationStore: createMemoryConversationStore(),
      operationRetentionMs: TEST_OPERATION_RETENTION_MS,
      profile: chatProfile('real-busy'),
      provider: () => {
        throw new TheoremError('rate_limit', 'the scripted provider is busy');
      },
    }),
  decision: decisionHandler,
  embedding: embeddingHandler,
  host: () =>
    createTheoremHostHandler({
      operationRetentionMs: TEST_OPERATION_RETENTION_MS,
      profile: {
        type: 'host',
        id: 'real-host',
        tools: { allow: ['real_lookup', 'real_delete'] },
        guardrails: { detect: { injection: 'ignore' } },
      },
    }),
  live: liveHandler,
};

/** Serves every part to each client until `close`. */
export function serveScripted(): { url: string; close: () => Promise<void> } {
  const made = new Map<string, Handler>();
  const server = Deno.serve({ hostname: '127.0.0.1', port: 0, onListen: () => {} }, (request) => {
    const [client = '', part = ''] = new URL(request.url).pathname.split('/').slice(1);
    const key = `${client}/${part}`;
    const handler = made.get(key) ?? PARTS[part]?.();
    if (!handler) return new Response('No such part', { status: 404 });
    made.set(key, handler);
    return handler(request);
  });
  return { url: `http://127.0.0.1:${server.addr.port}`, close: () => server.shutdown() };
}
