/**
 * A function tool's stream handler reports the steps of its work. The kernel words each with the
 * step's declared labels and sends it as the call's progress, as an agent tool's steps are sent,
 * so `toolCallsOf` folds both into the call's `steps`.
 */

import '../fixtures/test-host.ts';
import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { toolCallsOf } from '../../src/interface/mod.ts';
import { registerTool } from '../../src/kernel/default-scope.ts';
import { assertEquals, assertThrows } from '../../src/kernel/engine/assert.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import { executeFunction } from '../../src/kernel/tools/execute.ts';
import type { FunctionToolDef, ToolContext, ToolStepDef } from '../../src/kernel/tools/types.ts';
import type { Profile, TurnEvent } from '../../src/kernel/types.ts';

const base = { name: 'find_shops', callId: 'c1' };

const SEARCH: ToolStepDef = {
  input: z.object({ shop: z.string() }),
  output: z.object({ found: z.number() }),
  labels: {
    activity: 'checking {shop}',
    activityPast: 'found {found item|items} at {shop}',
    activityFailed: "couldn't check {shop}",
  },
};

function tool(handler: () => AsyncGenerator<unknown>): FunctionToolDef {
  return {
    type: 'function',
    name: base.name,
    description: 'finds shops',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ done: z.boolean() }),
    inputSchema: {},
    outputSchema: {},
    steps: { search: SEARCH },
    handler,
  } as unknown as FunctionToolDef;
}

async function run(def: FunctionToolDef): Promise<TurnEvent[]> {
  const profile = { id: 'tool-steps', type: 'text', tools: { allow: [base.name] } } as Profile;
  const ctx = { profile, callId: base.callId } as ToolContext;
  const events: TurnEvent[] = [{ type: 'tool', tool: { ...base, arguments: {} } }];
  const gen = executeFunction(defaultKernelScope.tools, def, {}, ctx, base);
  for (;;) {
    const next = await gen.next();
    if (next.done) return events;
    events.push(next.value);
  }
}

Deno.test("a function tool's steps are worded by their labels and fold into its call", async () => {
  const events = await run(
    tool(async function* () {
      await Promise.resolve();
      yield { kind: 'step', id: 'a', step: 'search', status: 'running', input: { shop: 'Fern' } };
      yield { kind: 'step', id: 'b', step: 'search', status: 'running', input: { shop: 'Moss' } };
      yield { kind: 'step', id: 'a', status: 'complete', output: { found: 1 } };
      yield { kind: 'step', id: 'b', status: 'complete', output: { found: 3 } };
      yield { kind: 'complete', output: { done: true } };
    }),
  );
  const [call] = toolCallsOf(events);
  assertEquals(
    call?.steps?.map((step) => [step.name, step.activity, step.state?.phase]),
    [
      ['search', 'checking Fern', 'complete'],
      ['search', 'checking Moss', 'complete'],
    ],
  );
  assertEquals(
    call?.steps?.map((step) => step.activityPast),
    ['found 1 item at Fern', 'found 3 items at Moss'],
  );
  assertEquals(call?.state?.phase, 'complete');
});

Deno.test('a failed step carries its failure and its failed label', async () => {
  const events = await run(
    tool(async function* () {
      await Promise.resolve();
      yield { kind: 'step', id: 'a', step: 'search', status: 'running', input: { shop: 'Fern' } };
      yield {
        kind: 'step',
        id: 'a',
        status: 'error',
        failure: { code: 'site_gone', kind: 'failed', message: 'no site' },
      };
      yield { kind: 'complete', output: { done: true } };
    }),
  );
  const step = toolCallsOf(events)[0]?.steps?.[0];
  assertEquals(step?.state?.phase, 'error');
  assertEquals(step?.activityPast, "couldn't check Fern");
});

Deno.test('a step still open when its handler fails is cancelled with the call', async () => {
  const events = await run(
    tool(async function* () {
      await Promise.resolve();
      yield { kind: 'step', id: 'a', step: 'search', status: 'running', input: { shop: 'Fern' } };
      throw new Error('upstream down');
    }),
  );
  const [call] = toolCallsOf(events);
  assertEquals(call?.steps?.[0]?.state?.phase, 'cancel');
  assertEquals(call?.state?.phase, 'error');
});

Deno.test('a step the tool does not declare, or whose input its schema refuses, fails the call', async () => {
  for (const reported of [
    { kind: 'step', id: 'a', step: 'guess', status: 'running', input: {} },
    { kind: 'step', id: 'a', step: 'search', status: 'running', input: { shop: 4 } },
    { kind: 'step', id: 'z', status: 'complete', output: { found: 1 } },
  ]) {
    const events = await run(
      tool(async function* () {
        await Promise.resolve();
        yield reported;
        yield { kind: 'complete', output: { done: true } };
      }),
    );
    const [call] = toolCallsOf(events);
    assertEquals(call?.state?.phase, 'error');
    assertEquals(call?.steps, undefined);
  }
});

Deno.test('a step label that reads what its step does not have is refused at registration', () => {
  assertThrows(
    () =>
      registerTool({
        type: 'function',
        name: 'find_shops_bad_step',
        description: 'finds shops',
        category: 'test',
        access: 'read-only',
        paths: ['*'],
        loadTier: 'T0',
        permission: 'auto',
        input: z.object({}),
        output: z.object({ done: z.boolean() }),
        steps: { search: { ...SEARCH, labels: { activity: 'checking {found}' } } },
        handler: () => ({ done: true }),
      }),
    TheoremError,
    'step "search" activity label',
  );
});
