import { assert, assertEquals } from '@std/assert';
import {
  defaultKernelScope,
  type ModelRequest,
  type ProfileDefinition,
  type TurnModel,
} from '../../mod.ts';
import { createComposerPendingMessage } from '../../src/interface/mod.ts';
import { createChatController } from '../../web/src/client/chat.ts';
import { createHttpTransport, type TheoremTransport } from '../../web/src/client/transport.ts';
import {
  createMemoryNotifier,
  createSealedConversationStore,
  createTheoremHandler,
  type TheoremConversationStore,
  type TheoremHandlerOptions,
  tellEveryResult,
} from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

registerFixtureProviders(defaultKernelScope);

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'steer-late',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

/** More model requests than any test here needs: past it the model throws, so a loop ends. */
const TOO_MANY = 6;

function gate(): { open: Promise<void>; free(): void } {
  let free = () => {};
  const open = new Promise<void>((resolve) => {
    free = resolve;
  });
  return { open, free };
}

function waitFor(what: string, check: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - started > 2000) return reject(new Error(`the wait ran out: ${what}`));
      setTimeout(tick, 1);
    };
    tick();
  });
}

/** A browser on the handler: keeps the session cookie it issues. */
function browserFor(handler: (request: Request) => Promise<Response>): TheoremTransport {
  let cookie = '';
  return createHttpTransport({
    endpoint: 'https://app.test/api/theorem',
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      if (cookie) headers.set('cookie', cookie);
      const response = await handler(new Request(url, { ...init, headers }));
      const issued = response.headers.get('set-cookie');
      if (issued) cookie = issued.split(';')[0];
      return response;
    },
  });
}

/**
 * A chat on a store whose ref changes with each write, held at two moments: while the model
 * writes its first reply (`answering`), and as that reply closes (`closing`), after its last read
 * of the inbox. The steer's answer reaches the page once `steerLands` is free.
 */
async function lateChat(options: Pick<TheoremHandlerOptions, 'lateResultsDecider'> = {}) {
  const requests: ModelRequest[] = [];
  const answering = { reached: gate(), goOn: gate() };
  const closing = { reached: gate(), goOn: gate() };
  const steerSaved = gate();
  const steerLands = gate();
  const model: TurnModel = {
    complete: (request) =>
      (async function* () {
        requests.push(request);
        const nth = requests.length;
        if (nth > TOO_MANY) throw new Error('the chat runs the model again and again');
        if (nth === 1) {
          answering.reached.free();
          await answering.goOn.open;
        }
        yield { type: 'text' as const, text: `answer ${nth}` };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
  const sealed = createSealedConversationStore({ keys: { 1: 'k'.repeat(40) }, keyVersion: 1 });
  const refs: string[] = [];
  const store: TheoremConversationStore = {
    ...sealed,
    write: async (...args) => {
      const result = await sealed.write(...args);
      if (result.written) refs.push(result.ref);
      return result;
    },
  };
  const inner = browserFor(
    createTheoremHandler({
      operationRetentionMs: TEST_OPERATION_RETENTION_MS,
      profile: PROFILE,
      provider: () => fixtureHostOptions(model),
      conversationStore: store,
      notifier: createMemoryNotifier(),
      prepare: (turn) => ({
        ...turn,
        onStage: async ({ stage }) => {
          if (stage !== 'post_turn') return undefined;
          closing.reached.free();
          await closing.goOn.open;
          return undefined;
        },
      }),
      ...options,
    }),
  );
  const transport: TheoremTransport = {
    ...inner,
    steer: async (request) => {
      const answer = await inner.steer(request);
      steerSaved.free();
      await steerLands.open;
      return answer;
    },
  };
  const iface = await transport.describe();
  assert(iface.type === 'text');
  let ref: string | undefined;
  const chat = createChatController({
    iface: { ...iface, allowSteering: true },
    transport,
    onConversationChange: (next) => {
      ref = next;
    },
  });
  return {
    chat,
    requests,
    refs,
    answering,
    closing,
    steerSaved,
    steerLands,
    ref: () => ref,
    steer: () =>
      chat.pend(createComposerPendingMessage({ kind: 'steer', draft: { text: 'go north' } })),
    shown: (text: string) =>
      chat.getState().blocks.filter((block) => block.kind === 'user-text' && block.text === text)
        .length,
    /** The requests that hold `text`, by their place among all of them. */
    asked: (text: string) =>
      requests.flatMap((request, at) => (JSON.stringify(request).includes(text) ? [at + 1] : [])),
  };
}

/** Lets a wake that should not run show itself: each one is a read, a request and a save. */
const settled = () => new Promise((resolve) => setTimeout(resolve, 50));

for (const [host, options] of [
  ['with no late results decider', {}],
  ['with a late results decider', { lateResultsDecider: tellEveryResult }],
] as const) {
  Deno.test(`a steer that arrives after the reply's last read is read by one wake, ${host}`, async () => {
    const late = await lateChat(options);
    const leave = late.chat.subscribe(() => {});
    late.answering.goOn.free();
    late.steerLands.free();
    const sent = late.chat.sendText('hello');
    await late.closing.reached.open;
    const steered = late.steer();
    await late.steerSaved.open;
    late.closing.goOn.free();
    await Promise.all([sent, steered]);
    await waitFor('the wake', () => late.requests.length > 1);
    await waitFor('the chat at rest', () => late.chat.getState().phase === 'idle');
    await settled();
    assertEquals(late.asked('go north'), [2], 'the wake asks the model for the steer');
    assertEquals(late.requests.length, 2, 'a wake with nothing left to answer runs no request');
    assertEquals(late.shown('go north'), 1);
    assertEquals(late.chat.getState().pendingMessages, []);
    leave();
  });
}

Deno.test('a steer whose answer lands after its reply saved leaves the page on the newer conversation', async () => {
  const late = await lateChat();
  const leave = late.chat.subscribe(() => {});
  const sent = late.chat.sendText('hello');
  await late.answering.reached.open;
  const steered = late.steer();
  await late.steerSaved.open;
  late.answering.goOn.free();
  late.closing.goOn.free();
  await sent;
  assertEquals(late.shown('go north'), 1);
  late.steerLands.free();
  await steered;
  await settled();
  assert(late.ref() === late.refs.at(-1), 'the page goes back to an older conversation');
  assertEquals(late.shown('go north'), 1, 'the steer leaves the page');
  assertEquals(late.requests.length, 2);
  await late.chat.sendText('and then?');
  assertEquals(late.asked('go north'), [2, 3], 'the next message is asked without the steer');
  assertEquals(late.shown('go north'), 1);
  leave();
});
