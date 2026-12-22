import '../fixtures/test-host.ts';
import { assertEquals } from '@std/assert';
import { z } from 'zod';
import { createMemoryToolExecution } from '../../mod.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { ToolExecutionCoordinator } from '../../src/kernel/tools/operation.ts';
import { toolEventsOf } from '../fixtures/events.ts';
import { geminiModels } from '../fixtures/models.ts';
import { createTestKernelScope } from '../fixtures/provider-scope.ts';

const TOOL = 'order_lookup';
const CALL = { name: TOOL, input: {}, operationId: 'op_order', callId: 'call_order' };

/** A tool the model gets on demand, a profile that allows it and one that does not. */
function onDemandTool() {
  const scope = createTestKernelScope();
  const ran = { times: 0 };
  scope.tools.register({
    type: 'function',
    name: TOOL,
    description: 'Looks up an order.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T2',
    permission: 'auto',
    input: z.strictObject({}),
    output: z.object({ finding: z.string() }),
    handler: () => ({ finding: `run ${++ran.times}` }),
  });
  for (const [id, allow] of [
    ['orders', [TOOL]],
    ['no_orders', []],
  ] as const) {
    scope.profiles.register(
      defineProfile({
        type: 'text',
        id,
        identity: { handle: id, system: 'You look up orders.' },
        ...geminiModels('gemini35FlashLite'),
        maxSteps: 1,
        tools: { allow: [...allow] },
        inputs: { text: true },
      }),
    );
  }
  const invoke = (
    execution: ToolExecutionCoordinator,
    over: { profile?: string; promoted?: string[] } = {},
  ) =>
    Array.fromAsync(
      scope.invokeTool({ profile: 'orders', promoted: [TOOL], ...CALL, execution, ...over }),
    );
  return { ran, invoke };
}

Deno.test('a repeated call to a promoted tool gets its saved answer and does not run again', async () => {
  const { ran, invoke } = onDemandTool();
  const execution = createMemoryToolExecution();
  const [first] = toolEventsOf(await invoke(execution), 'complete');
  const [again] = toolEventsOf(await invoke(execution), 'complete');
  assertEquals(first?.output, { finding: 'run 1' });
  assertEquals(again?.output, first?.output);
  assertEquals(ran.times, 1);
});

Deno.test('a saved answer stays refused where the tool is not promoted, or not allowed', async () => {
  const { ran, invoke } = onDemandTool();
  const execution = createMemoryToolExecution();
  await invoke(execution);
  const refusals = [
    { over: { promoted: [] }, kind: 'request' },
    { over: { profile: 'no_orders' }, kind: 'blocked' },
  ];
  for (const { over, kind } of refusals) {
    const events = await invoke(execution, over);
    assertEquals(toolEventsOf(events, 'complete'), []);
    assertEquals(
      events.flatMap((event) => (event.type === 'error' ? [event.errorKind] : [])),
      [kind],
    );
  }
  assertEquals(ran.times, 1);
});
