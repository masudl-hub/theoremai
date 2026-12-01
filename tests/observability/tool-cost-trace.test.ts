import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assertEquals } from '@std/assert';
import { z } from 'zod';
import { registerProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { ToolCallCost } from '../../src/kernel/tools/cost.ts';
import type { ModelEvent, TurnEvent, TurnModel } from '../../src/kernel/types.ts';
import type { TraceRecord } from '../../src/observability/trace-record.ts';
import { geminiModels } from '../fixtures/models.ts';
import { catalogedSink, catalogGate } from '../fixtures/trace-catalog.ts';

const PROFILE = 'tool_cost_probe';

const shape = {
  category: 'test',
  access: 'read-only' as const,
  paths: ['*'],
  loadTier: 'T0' as const,
  permission: 'auto' as const,
  input: z.object({}),
  output: z.object({ spent: z.number() }),
};

function costTool(
  name: string,
  cost: ((output: { spent: number }) => ToolCallCost) | undefined,
  handler: () => { spent: number } = () => ({ spent: 0.004 }),
): void {
  registerTool({ ...shape, type: 'function', name, description: name, handler, cost });
}

costTool('cost_reported', (output) => ({ kind: 'reported', usd: output.spent }));
costTool('cost_free', () => ({ kind: 'estimated', usd: 0 }));
costTool('cost_unknown', () => ({ kind: 'unknown' }));
costTool('cost_undeclared', undefined);
costTool('cost_throws', () => {
  throw new Error('no price');
});
costTool('cost_negative', () => ({ kind: 'estimated', usd: -1 }));
costTool(
  'cost_failed',
  () => ({ kind: 'estimated', usd: 1 }),
  () => {
    throw new Error('upstream failed');
  },
);
registerTool({
  ...shape,
  type: 'function',
  name: 'cost_gated',
  description: 'cost_gated',
  permission: 'always_confirm',
  handler: () => ({ spent: 1 }),
  cost: () => ({ kind: 'estimated', usd: 1 }),
});
registerTool({
  ...shape,
  type: 'http',
  name: 'cost_http',
  description: 'cost_http',
  endpoint: 'https://api.example.com/priced',
  method: 'GET',
  cost: (output) => ({ kind: 'reported', usd: output.spent }),
});

costTool('cost_credits', () => ({
  kind: 'estimated',
  usd: 0,
  usage: { amount: 5, unit: 'credits' },
}));
costTool('cost_unknown_credits', () => ({
  kind: 'unknown',
  usage: { amount: 0, unit: 'credits' },
}));
costTool('cost_bad_usage', () => ({
  kind: 'reported',
  usd: 0.5,
  usage: { amount: -1, unit: 'credits' },
}));
costTool('cost_bad_price', () => ({
  kind: 'estimated',
  usd: -1,
  usage: { amount: 2, unit: 'credits' },
}));

const NAMES = [
  'cost_credits',
  'cost_unknown_credits',
  'cost_bad_usage',
  'cost_bad_price',
  'cost_reported',
  'cost_free',
  'cost_unknown',
  'cost_undeclared',
  'cost_throws',
  'cost_negative',
  'cost_failed',
  'cost_gated',
  'cost_http',
];

registerProfile(
  defineProfile({
    type: 'text',
    identity: { handle: 'test', system: 'test' },
    id: PROFILE,
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: NAMES },
    inputs: { text: true },
    guardrails: { quota: { perDay: 10_000 } },
  }),
);

async function recordOf(...events: ModelEvent[]): Promise<[TraceRecord, TurnEvent[]]> {
  const model: TurnModel = {
    async *complete() {
      yield* events;
      yield { type: 'tokens', tokens: { input: 1, output: 0, total: 1 } };
    },
  };
  const into: TraceRecord[] = [];
  const seen = await Array.fromAsync(
    runTurn({ profile: PROFILE, input: { text: 'go' } }, model, catalogedSink(into)),
  );
  const [record] = into;
  if (!record) throw new Error('no record');
  return [record, seen];
}

async function toolCallOf(name: string) {
  const [record] = await recordOf({ type: 'tool', tool: { callId: 'c1', name, arguments: {} } });
  const span = record.spans.find((s) => s.name === `execute_tool ${name}`);
  if (!span) throw new Error('no execute_tool span');
  return {
    record,
    kind: span.attributes['theorem.usage.cost_kind'],
    usd: span.attributes['theorem.usage.cost_usd'],
    warnings: span.events
      .filter((e) => e.name === 'theorem.tool.warning')
      .map((e) => e.attributes.code),
    outcome: span.attributes['theorem.tool.outcome'],
    usage: [
      span.attributes['theorem.tool.usage.amount'],
      span.attributes['theorem.tool.usage.unit'],
    ],
  };
}

Deno.test("a tool's cost slot is recorded on its call, and not added to the turn", async () => {
  const call = await toolCallOf('cost_reported');
  assertEquals([call.kind, call.usd], ['reported', 0.004]);
  assertEquals(call.record.spans[0]?.attributes['theorem.usage.cost_usd'], undefined);
});

Deno.test('usage is recorded beside any kind, and a bad side does not drop the other', async () => {
  const none = [undefined, undefined];
  for (const [name, kind, usd, usage, warnings] of [
    ['cost_reported', 'reported', 0.004, none, []],
    ['cost_credits', 'estimated', 0, [5, 'credits'], []],
    ['cost_unknown_credits', 'unknown', undefined, [0, 'credits'], []],
    ['cost_bad_usage', 'reported', 0.5, none, ['cost_invalid']],
    ['cost_bad_price', 'unknown', undefined, [2, 'credits'], ['cost_invalid']],
  ] as const) {
    const call = await toolCallOf(name);
    assertEquals(
      [call.kind, call.usd, call.usage, call.warnings],
      [kind, usd, [...usage], [...warnings]],
      name,
    );
  }
});

Deno.test('a free call is estimated at 0', async () => {
  const call = await toolCallOf('cost_free');
  assertEquals([call.kind, call.usd], ['estimated', 0]);
});

Deno.test('a call with no amount writes its kind and no cost', async () => {
  for (const [name, kind] of [
    ['cost_unknown', 'unknown'],
    ['cost_undeclared', 'undeclared'],
    ['cost_failed', 'unknown'],
    ['cost_gated', 'not_sent'],
  ] as const) {
    const call = await toolCallOf(name);
    assertEquals([call.kind, call.usd], [kind, undefined], name);
  }
});

Deno.test('a cost slot that throws or answers a wrong shape warns and records unknown', async () => {
  for (const name of ['cost_throws', 'cost_negative']) {
    const call = await toolCallOf(name);
    assertEquals([call.kind, call.usd, call.outcome], ['unknown', undefined, 'ok'], name);
    assertEquals(call.warnings, ['cost_invalid'], name);
  }
});

Deno.test('an http tool is priced from its parsed answer, and unknown when the answer fails', async () => {
  const original = globalThis.fetch;
  try {
    globalThis.fetch = () => Promise.resolve(Response.json({ spent: 0.25 }));
    const paid = await toolCallOf('cost_http');
    assertEquals([paid.kind, paid.usd], ['reported', 0.25]);
    globalThis.fetch = () => Promise.resolve(new Response('down', { status: 500 }));
    const failed = await toolCallOf('cost_http');
    assertEquals([failed.kind, failed.usd], ['unknown', undefined]);
  } finally {
    globalThis.fetch = original;
  }
});

Deno.test('the chat span records the upstream a provider names, beside the id and model', async () => {
  const [record] = await recordOf(
    { type: 'response', response: { id: 'gen-1', model: 'm-1' } },
    { type: 'response', response: { upstreamProvider: 'Upstream A' } },
    { type: 'text', text: 'hi' },
  );
  const call = record.spans.find((s) => 'gen_ai.response.id' in s.attributes);
  assertEquals(
    [
      call?.attributes['gen_ai.response.id'],
      call?.attributes['gen_ai.response.model'],
      call?.attributes['theorem.response.upstream_provider'],
    ],
    ['gen-1', 'm-1', 'Upstream A'],
  );
});

catalogGate();

Deno.test('a model call and its turn say whether their cost was reported or estimated', async () => {
  for (const [cost, kind] of [
    [{ usd: 0.002 }, 'reported'],
    [{ usd: 0.002, estimated: true }, 'estimated'],
    [undefined, undefined],
  ] as const) {
    const model: TurnModel = {
      async *complete() {
        yield { type: 'text', text: 'done' };
        yield { type: 'tokens', tokens: { input: 1, output: 1, total: 2, ...(cost && { cost }) } };
      },
    };
    const into: TraceRecord[] = [];
    await Array.fromAsync(
      runTurn({ profile: PROFILE, input: { text: 'go' } }, model, catalogedSink(into)),
    );
    const spans = into[0]?.spans ?? [];
    const call = spans.find((s) => /^(chat|generate_content) /.test(s.name));
    const [root] = spans;
    if (!root || !call) throw new Error('no turn or model call span');
    for (const span of [root, call]) {
      assertEquals(
        [span.attributes['theorem.usage.cost_usd'], span.attributes['theorem.usage.cost_kind']],
        [cost?.usd, kind],
      );
    }
  }
});
