import { assert, assertEquals } from '@std/assert';
import { defaultKernelScope, type ProfileDefinition, type TurnModel } from '../../mod.ts';
import { createChatController } from '../../web/src/client/chat.ts';
import { createHttpTransport } from '../../web/src/client/transport.ts';
import {
  createMemoryConversationStore,
  createMemoryNotifier,
  createTheoremHandler,
} from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

registerFixtureProviders(defaultKernelScope);

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'reply-cut-anywhere',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

const WORDS = ['Zoë says 🌱 ', 'line\u2028two "quoted" \\n ', '家族 👩‍👩‍👧 end.'];

const model: TurnModel = {
  complete: () =>
    (async function* () {
      for (const text of WORDS) yield { type: 'text' as const, text };
      yield { type: 'done' as const, stop: { kind: 'completed' } };
    })(),
};

/** Sends one message to a real handler, whose `/turn` bytes pass through `wire` on their way back. */
async function chatOver(wire: (bytes: Uint8Array) => ReadableStream<Uint8Array>) {
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(model),
    conversationStore: createMemoryConversationStore(),
    notifier: createMemoryNotifier(),
  });
  let cookie = '';
  let length = 0;
  let turns = 0;
  const transport = createHttpTransport({
    endpoint: 'https://app.test/api/theorem',
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      if (cookie) headers.set('cookie', cookie);
      const response = await handler(new Request(url, { ...init, headers }));
      cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      if (!String(url).endsWith('/turn')) return response;
      turns += 1;
      const bytes = new Uint8Array(await response.arrayBuffer());
      length = bytes.length;
      return new Response(wire(bytes), response);
    },
  });
  const iface = await transport.describe();
  assert(iface.type === 'text');
  const chat = createChatController({ iface, transport });
  await chat.sendText('hello');
  const state = chat.getState();
  return {
    chat,
    length,
    turns,
    words: state.blocks.flatMap((block) => (block.kind === 'text' ? [block.text] : [])),
    failure: state.failure?.errorKind ?? null,
    outgoing: state.outgoing.map((message) => message.status),
  };
}

const chunks = (...parts: Uint8Array[]) =>
  new ReadableStream<Uint8Array>({
    start(controller) {
      for (const part of parts) if (part.length > 0) controller.enqueue(part);
      controller.close();
    },
  });

Deno.test('a reply cut after any byte ends whole or says it was lost, never short and silent', async () => {
  const whole = await chatOver((bytes) => chunks(bytes));
  assertEquals([whole.words, whole.failure], [[WORDS.join('')], null]);
  const wrong: number[] = [];
  const cuts = Array.from({ length: whole.length }, (_, cut) => cut);
  await Promise.all(
    cuts.map(async (cut) => {
      const got = await chatOver((bytes) => chunks(bytes.subarray(0, cut)));
      const complete = got.words.join('') === WORDS.join('');
      const ok = complete ? got.failure === null : got.failure !== null || got.outgoing.length > 0;
      if (!ok) wrong.push(cut);
    }),
  );
  assertEquals(wrong, []);
});

Deno.test('a reply split between any two bytes, or into single bytes, reads the same', async () => {
  const whole = await chatOver((bytes) => chunks(bytes));
  const splits = Array.from({ length: whole.length }, (_, at) => at);
  const read = await Promise.all([
    ...splits.map((at) => chatOver((bytes) => chunks(bytes.subarray(0, at), bytes.subarray(at)))),
    chatOver((bytes) => chunks(...Array.from(bytes, (byte) => Uint8Array.of(byte)))),
  ]);
  for (const got of read) assertEquals([got.words, got.failure], [whole.words, null]);
});
