import { assert, assertEquals } from '@std/assert';
import { defaultKernelScope, type ProfileDefinition, type TurnModel } from '../../mod.ts';
import { createComposerPendingMessage } from '../../src/interface/mod.ts';
import { createChatController } from '../../web/src/client/chat.ts';
import { createHttpTransport, type TheoremTransport } from '../../web/src/client/transport.ts';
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
  id: 'steer-owner',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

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

function held(): { promise: Promise<void>; free(): void } {
  let free = () => {};
  const promise = new Promise<void>((resolve) => {
    free = resolve;
  });
  return { promise, free };
}

function waitFor(check: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - started > 2000) return reject(new Error('the wait ran out'));
      setTimeout(tick, 1);
    };
    tick();
  });
}

/**
 * A steer whose request is still out when the page's run ends. `reaches` says when the request
 * gets to the server, if the page has sent the message again by then: while the reply to that
 * copy runs, or once it ended.
 */
async function lateSteer(reaches: 'while the copy runs' | 'after the copy ran') {
  const first = held();
  const copyRuns = held();
  const copyGoesOn = held();
  let calls = 0;
  const model: TurnModel = {
    complete: () =>
      (async function* () {
        calls += 1;
        const call = calls;
        if (call === 1) {
          yield { type: 'text' as const, text: 'Working ' };
          await first.promise;
        }
        if (call === 2) {
          copyRuns.free();
          if (reaches === 'while the copy runs') await copyGoesOn.promise;
        }
        yield { type: 'text' as const, text: `answer ${call}` };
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
  const inner = browserFor(handler);
  const out = held();
  const steerSent = held();
  const transport: TheoremTransport = {
    ...inner,
    steer: async (request) => {
      steerSent.free();
      await out.promise;
      try {
        return await inner.steer(request);
      } finally {
        copyGoesOn.free();
      }
    },
  };
  const iface = await transport.describe();
  assert(iface.type === 'text');
  const chat = createChatController({ iface: { ...iface, allowSteering: true }, transport });
  const leave = chat.subscribe(() => {});
  const sent = chat.sendText('hello');
  await waitFor(() => calls === 1 && chat.getState().phase === 'streaming');
  const message = createComposerPendingMessage({ kind: 'steer', draft: { text: 'go north' } });
  const steered = chat.pend(message);
  await steerSent.promise;
  first.free();
  await sent;
  const ownCopy = chat.getState().pendingMessages.find((m) => m.id === message.id);
  if (ownCopy?.kind !== 'steer') {
    // The page sent its own copy again while the steer was out.
    await copyRuns.promise;
    if (reaches === 'after the copy ran') await waitFor(() => chat.getState().phase === 'idle');
  }
  out.free();
  await steered;
  await waitFor(() => chat.getState().phase === 'idle' && calls >= 2);
  const shown = chat
    .getState()
    .blocks.filter((b) => b.kind === 'user-text' && b.text === 'go north');
  const state = chat.getState();
  leave();
  return { shown: shown.length, state, calls };
}

Deno.test('a steer whose request is out when the run ends shows once, never also as a copy the page sends again', async () => {
  const { shown, state } = await lateSteer('while the copy runs');
  assertEquals(shown, 1, 'the steer shows twice');
  assertEquals(state.pendingMessages, []);
});

Deno.test('a steer refused after its run ended is sent again, and the refusal leaves the composer', async () => {
  const { shown, state, calls } = await lateSteer('after the copy ran');
  assertEquals(shown, 1);
  assertEquals(calls, 2);
  assertEquals(state.failure, null, 'the refusal still shows after the steer was sent again');
  assertEquals(state.pendingMessages, []);
});
