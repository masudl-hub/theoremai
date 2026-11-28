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
