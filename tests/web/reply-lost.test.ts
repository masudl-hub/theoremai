import { assert, assertEquals } from '@std/assert';
import { defaultKernelScope, type ProfileDefinition, type TurnModel } from '../../mod.ts';
import { labelText } from '../../src/guardrails/labels.ts';
import { createChatController } from '../../web/src/client/chat.ts';
import { createHttpTransport, type TheoremTransport } from '../../web/src/client/transport.ts';
import {
  createMemoryConversationStore,
  createMemoryNotifier,
  createTheoremHandler,
} from '../../web/src/server/mod.ts';
import { onHandClock } from '../fixtures/hand-clock.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

registerFixtureProviders(defaultKernelScope);

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'reply-lost',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

/** A browser's transport to `handler`, keeping the session cookie the handler gives it. */
function browserFor(
  handler: (request: Request) => Promise<Response>,
  jar: { cookie: string },
): TheoremTransport {
  return createHttpTransport({
    endpoint: 'https://app.test/api/theorem',
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      if (jar.cookie) headers.set('cookie', jar.cookie);
      const response = await handler(new Request(url, { ...init, headers }));
      const issued = response.headers.get('set-cookie');
      if (issued) jar.cookie = issued.split(';')[0];
      return response;
    },
  });
}

Deno.test('a page whose reply lost the conversation to another message shows the loss as a failure', async () => {
  let release: (() => void) | undefined;
  let calls = 0;
  const model: TurnModel = {
    complete: () =>
      (async function* () {
        calls += 1;
        if (calls === 1) {
          yield { type: 'text' as const, text: 'Working ' };
          await new Promise<void>((resolve) => {
            release = resolve;
          });
        }
        yield { type: 'text' as const, text: `answer ${calls}` };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(model),
    conversationStore: createMemoryConversationStore(),
    notifier: createMemoryNotifier(),
  });
  const jar = { cookie: '' };
  const first = browserFor(handler, jar);
  const iface = await first.describe();
  assert(iface.type === 'text');
  let ref: string | undefined;
  const page = createChatController({
    iface,
    transport: first,
    onConversationChange: (next) => {
      ref = next;
    },
  });
  const sent = page.sendText('first');
  while (!release) await new Promise((resolve) => setTimeout(resolve, 0));
  assert(ref, 'the first message named no conversation');

  const other = createChatController({
    iface,
    transport: browserFor(handler, jar),
    conversation: ref,
  });
  await other.sendText('second');
  assertEquals(other.getState().failure, null);

  release();
  await sent;
  const failure = page.getState().failure;
  assert(failure, 'the page shows nothing of the reply it lost');
  assertEquals(failure.errorKind, 'conflict');
  assertEquals(failure.error, labelText('session.reply_lost'));
});

/** A chat with a scripted host whose first `/turn` reply reaches the page cut after its first text. */
async function chatWithCutReply(readFails: number, watched = false) {
  const model: TurnModel = {
    complete: () =>
      (async function* () {
        yield { type: 'text' as const, text: 'First half, ' };
        yield { type: 'text' as const, text: 'second half.' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(model),
    conversationStore: createMemoryConversationStore(),
    notifier: createMemoryNotifier(),
  });
  let failing = readFails;
  const transport = browserFor(
    async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname.endsWith('/conversation') && failing > 0) {
        failing -= 1;
        throw new TypeError('offline');
      }
      const response = await handler(request);
      if (!pathname.endsWith('/turn')) return response;
      const lines = (await response.text()).split('\n');
      const kept = lines.slice(0, lines.findIndex((line) => line.includes('First half')) + 1);
      return new Response(`${kept.join('\n')}\n`, response);
    },
    { cookie: '' },
  );
  const iface = await transport.describe();
  assert(iface.type === 'text');
  const chat = createChatController({ iface, transport });
  if (watched) chat.subscribe(() => {});
  await chat.sendText('hello');
  return chat;
}

const wordsOf = (chat: Awaited<ReturnType<typeof chatWithCutReply>>) =>
  chat.getState().blocks.flatMap((block) => (block.kind === 'text' ? [block.text] : []));

Deno.test('a cut reply the host finished shows whole, with no failure', async () => {
  const chat = await chatWithCutReply(0);
  assertEquals(wordsOf(chat), ['First half, second half.']);
  assertEquals(chat.getState().failure, null);
});

Deno.test('a cut reply shows its failure until a later read brings the whole of it', async () => {
  const chat = await chatWithCutReply(1);
  assertEquals(chat.getState().failure?.errorKind, 'network');
  await chat.refresh();
  assertEquals(wordsOf(chat), ['First half, second half.']);
  assertEquals(chat.getState().failure, null);
});

/** Pages of one person on one host, each of whose network fails when told to. */
function pagesOf(complete: TurnModel['complete']) {
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions({ complete }),
    conversationStore: createMemoryConversationStore(),
    notifier: createMemoryNotifier(),
  });
  const jar = { cookie: '' };
  const page = async (conversation?: string) => {
    const net: { turn: 'up' | 'down' | 'cut'; read: 'up' | 'down' } = { turn: 'up', read: 'up' };
    const reads: number[] = [];
    const transport = browserFor(async (request) => {
      const { pathname } = new URL(request.url);
      if (pathname.endsWith('/conversation')) reads.push(Date.now());
      const turn = pathname.endsWith('/turn');
      if (turn ? net.turn === 'down' : net.read === 'down') throw new TypeError('offline');
      const response = await handler(request);
      if (!turn || net.turn !== 'cut') return response;
      const lines = (await response.text()).split('\n');
      const kept = lines.slice(0, lines.findIndex((line) => line.includes('"text"')) + 1);
      return new Response(`${kept.join('\n')}\n`, response);
    }, jar);
    const iface = await transport.describe();
    assert(iface.type === 'text');
    let ref = conversation;
    const chat = createChatController({
      iface,
      transport,
      conversation,
      onConversationChange: (now) => {
        ref = now;
      },
    });
    return { net, chat, reads, ref: () => ref };
  };
  return page;
}

const says = (text: string): TurnModel['complete'] =>
  async function* () {
    yield { type: 'text', text };
    yield { type: 'done', stop: { kind: 'completed' } };
  };

const stateOf = ({ chat }: Awaited<ReturnType<ReturnType<typeof pagesOf>>>) => {
  const { blocks, outgoing, failure } = chat.getState();
  return {
    said: blocks.flatMap((block) => (block.kind === 'user-text' ? [block.text] : [])),
    outgoing: outgoing.map((message) => message.status),
    failure: failure?.errorKind ?? null,
  };
};

Deno.test("another page's whole reply never hides that this page's message was not sent", async () => {
  const page = pagesOf(says('Hello.'));
  const mine = await page();
  await mine.chat.sendText('first');
  await mine.chat.refresh();
  mine.net.turn = 'down';
  await mine.chat.sendText('never arrives');
  const before = stateOf(mine);
  assertEquals(before, { said: ['first'], outgoing: ['not_sent'], failure: null });
  const other = await page(mine.ref());
  await other.chat.refresh();
  await other.chat.sendText('from my phone');
  await mine.chat.refresh();
  assertEquals(stateOf(mine), { ...before, said: ['first', 'from my phone'] });
});

Deno.test('a cut reply the host could not finish says so once its page reads it', async () => {
  const mine = await pagesOf(async function* () {
    yield { type: 'text', text: 'Half ' };
    throw new Error('the model fell over');
  })();
  mine.net.turn = 'cut';
  mine.net.read = 'down';
  await mine.chat.sendText('hello');
  const before = stateOf(mine);
  mine.net.read = 'up';
  await mine.chat.refresh();
  assertEquals(before.failure, 'network');
  assertEquals(stateOf(mine).failure, null);
  assertEquals(
    mine.chat.getState().blocks.map((block) => block.kind),
    ['user-text', 'text', 'error'],
  );
});

Deno.test('a lost failure ends with the next message, which shows its own', async () => {
  const mine = await pagesOf(says('Hello.'))();
  mine.net.turn = 'cut';
  mine.net.read = 'down';
  await mine.chat.sendText('one');
  const one = stateOf(mine);
  mine.net.turn = 'down';
  mine.net.read = 'up';
  await mine.chat.sendText('two');
  assertEquals(one, { said: ['one'], outgoing: [], failure: 'network' });
  assertEquals(stateOf(mine), { said: ['one'], outgoing: ['not_sent'], failure: null });
});

Deno.test('a chat on screen reads a cut reply by itself once the network is back', () =>
  onHandClock(async (clock) => {
    // The read as the reply is cut, and the tries 1 and 2 seconds after, find no network.
    const chat = await chatWithCutReply(3, true);
    assertEquals(chat.getState().failure?.errorKind, 'network');
    await clock.tick(1000);
    await clock.tick(2000);
    assertEquals(chat.getState().failure?.errorKind, 'network');
    await clock.tick(3999);
    assertEquals(chat.getState().failure?.errorKind, 'network');
    await clock.tick(1);
    await clock.until(() => chat.getState().failure === null);
    assertEquals(wordsOf(chat), ['First half, second half.']);
  }));

Deno.test('a chat nobody looks at does not try the lost read again until someone does', () =>
  onHandClock(async (clock) => {
    const chat = await chatWithCutReply(1);
    await clock.tick(60_000);
    assertEquals(chat.getState().failure?.errorKind, 'network');
    const leave = chat.subscribe(() => {});
    await clock.tick(0);
    await clock.until(() => chat.getState().failure === null);
    leave();
  }));

Deno.test('the tries of a lost read slow down, and stop once one passes', () =>
  onHandClock(async (clock) => {
    const mine = await pagesOf(says('Hello.'))();
    const leave = mine.chat.subscribe(() => {});
    mine.net.turn = 'cut';
    mine.net.read = 'down';
    await mine.chat.sendText('hello');
    const from = Date.now();
    mine.reads.length = 0;
    await clock.tick(50_000);
    assertEquals(
      mine.reads.map((at) => at - from),
      [1000, 3000, 7000, 15_000, 30_000, 45_000],
    );
    mine.net.read = 'up';
    await clock.tick(10_000);
    await clock.until(() => mine.chat.getState().failure === null);
    const passed = mine.reads.length;
    await clock.tick(120_000);
    assertEquals(mine.reads.length, passed);
    leave();
  }));

Deno.test('a message queued behind a cut reply sends once the lost read brings the whole reply', () =>
  onHandClock(async (clock) => {
    const mine = await pagesOf(says('Hello.'))();
    const leave = mine.chat.subscribe(() => {});
    mine.net.turn = 'cut';
    mine.net.read = 'down';
    const sent = mine.chat.sendText('one');
    mine.chat.setDraftText('two');
    await mine.chat.enqueue('queue');
    await sent;
    assertEquals(stateOf(mine), { said: ['one'], outgoing: [], failure: 'network' });
    mine.net.turn = 'up';
    mine.net.read = 'up';
    await clock.tick(1000);
    await clock.until(
      () => stateOf(mine).said.length === 2 && mine.chat.getState().phase === 'idle',
    );
    assertEquals(stateOf(mine), { said: ['one', 'two'], outgoing: [], failure: null });
    leave();
  }));

Deno.test('a conversation that could not be read as the chat opened is drawn once the network is back', () =>
  onHandClock(async (clock) => {
    const page = pagesOf(says('Hello.'));
    const first = await page();
    await first.chat.sendText('hello');
    const opened = await page(first.ref());
    opened.net.read = 'down';
    const leave = opened.chat.subscribe(() => {});
    await clock.until(() => opened.chat.getState().failure !== null);
    assertEquals(stateOf(opened), { said: [], outgoing: [], failure: 'network' });
    opened.net.read = 'up';
    await clock.tick(1000);
    await clock.until(() => opened.chat.getState().failure === null);
    assertEquals(stateOf(opened), { said: ['hello'], outgoing: [], failure: null });
    leave();
  }));
