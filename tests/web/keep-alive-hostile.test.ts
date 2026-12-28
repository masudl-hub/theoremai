import { assert } from '@std/assert';
import { defaultKernelScope, type ProfileDefinition, type TurnModel } from '../../mod.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

registerFixtureProviders(defaultKernelScope);

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'keep-alive-hostile',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A reply that is quiet for `quietMs` after its first words, on a host that beats every 2 ms. */
function quietReply(quietMs: number, end: 'done' | 'throw') {
  const model: TurnModel = {
    complete: () =>
      (async function* () {
        yield { type: 'text' as const, text: 'First ' };
        await wait(quietMs);
        if (end === 'throw') throw new Error('the model fell over');
        yield { type: 'text' as const, text: 'last.' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(model),
    conversationStore: createMemoryConversationStore(),
    keepAliveMs: 2,
  });
  return (signal?: AbortSignal) =>
    handler(
      new Request('https://app.test/api/theorem/turn', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ turnId: crypto.randomUUID(), input: { text: 'hello' } }),
        signal,
      }),
    );
}

// why: These lean on Deno's own checks: a beat that outlives its stream is a leaked timer, and one
// that writes to a closed stream is an uncaught error. Either fails the test.

Deno.test('beats fill the quiet of a reply, and stop with it, whether it ends well or not', async () => {
  for (const end of ['done', 'throw'] as const) {
    const response = await quietReply(60, end)();
    const lines = (await response.text()).split('\n');
    assert(lines.filter((line) => line === '').length > 5, 'no beats');
    const events = lines.filter(Boolean).map((line) => JSON.parse(line).type);
    assert(events.includes(end === 'done' ? 'done' : 'error'), events.join());
  }
});

Deno.test('beats stop when the browser leaves mid-quiet, and the reply still ends', async () => {
  for (const end of ['done', 'throw'] as const) {
    const response = await quietReply(40, end)();
    const reader = response.body?.getReader();
    await reader?.read();
    await reader?.cancel();
    await wait(80);
  }
});

Deno.test('beats stop when the request is aborted mid-quiet', async () => {
  for (const end of ['done', 'throw'] as const) {
    const leave = new AbortController();
    const response = await quietReply(40, end)(leave.signal);
    const read = response.text().catch(() => 'closed');
    await wait(10);
    leave.abort();
    await read;
    await wait(60);
  }
});
