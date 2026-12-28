import { assertEquals } from '@std/assert';
import type { ToolPermission } from '../../src/kernel/vocabulary.ts';
import type { HostTransport, TheoremInvokeRequest } from '../../web/src/client/index.ts';
import { createHostController } from '../../web/src/client/index.ts';

/** A host that pauses each call at a gate and keeps each answer whole, `replay` too, as the studio's does. */
function pausingHost(permission: ToolPermission, prepared?: Record<string, unknown>) {
  const answers: TheoremInvokeRequest[] = [];
  let calls = 0;
  const transport: HostTransport = {
    describe: () => Promise.reject(new Error('not asked')),
    call: ({ name, input }, onEvent) => {
      calls += 1;
      const call = { name, callId: `c${calls}`, operationId: `op-${calls}` };
      onEvent({ type: 'tool', tool: { ...call, arguments: { input }, stepId: 's1' } });
      onEvent({
        type: 'tool',
        tool: {
          ...call,
          at: 1,
          phase: 'gate',
          gate: {
            kind: 'permission',
            tool: name,
            permission,
            ...(prepared ? { preparedArguments: prepared } : {}),
          },
        },
      });
      return Promise.resolve();
    },
    invoke: (request) => {
      answers.push(request);
      return Promise.resolve();
    },
  };
  return { host: createHostController({ transport }), answers };
}

Deno.test('a tool allowed for the session stays allowed in each later answer, and a refused one is not added', async () => {
  const { host, answers } = pausingHost('session_consent');
  await host.answer(host.run('send', 1), { action: 'deny' });
  await host.answer(host.run('look', 2), { action: 'allow' });
  await host.answer(host.run('send', 3), { action: 'deny' });
  assertEquals(
    answers.map(({ decision, replay }) => [decision, replay?.sessionPermissions]),
    [
      ['deny', []],
      ['approve', ['look']],
      ['deny', ['look']],
    ],
  );
});

Deno.test('a host that replays a paused call gets its input, or what a hook made of it', async () => {
  const asSent = pausingHost('always_confirm');
  await asSent.host.answer(asSent.host.run('look', { q: 1 }), { action: 'allow' });
  assertEquals(asSent.answers[0]?.replay?.input, { q: 1 });
  const prepared = pausingHost('always_confirm', { q: 'one' });
  await prepared.host.answer(prepared.host.run('look', { q: 1 }), { action: 'allow' });
  assertEquals(prepared.answers[0]?.replay?.input, { q: 'one' });
});
