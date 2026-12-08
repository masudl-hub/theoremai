import { runScopedTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { z } from 'zod';
import { foldTurnEvents } from '../../src/interface/blocks.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { KernelScope } from '../../src/kernel/scope.ts';
import type { ToolCallEvent, TurnEvent, TurnModel } from '../../src/kernel/types.ts';
import { transcriptBlockSchema } from '../../web/src/client/transcript-schema.ts';
import { geminiModels } from '../fixtures/models.ts';
import { createTestKernelScope } from '../fixtures/provider-scope.ts';

const PROFILE = 'call_activity_bot';

function scopeWithTools(): KernelScope {
  const scope = createTestKernelScope();
  for (const [name, activity] of [
    ['book_room', 'Booking {room}'],
    ['unlabelled', undefined],
  ] as const) {
    scope.tools.register({
      type: 'function',
      name,
      description: name,
      category: 'test',
      access: 'read-only',
      paths: ['*'],
      loadTier: 'T0',
      permission: 'auto',
      input: z.object({ room: z.string() }),
      output: z.object({ ok: z.boolean() }),
      ...(activity ? { labels: { activity } } : {}),
      handler: () => ({ ok: true }),
    });
  }
  scope.tools.register({
    type: 'function',
    name: 'reads_or_sends',
    description: 'reads a note, or sends it',
    category: 'test',
    access: {
      values: ['read-only', 'read-write'],
      of: (input) => {
        if (input.action === 'lost') throw new Error('no access for this action');
        return input.action === 'send' ? 'read-write' : 'read-only';
      },
    },
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({ action: z.enum(['read', 'send', 'lost']) }),
    output: z.object({ ok: z.boolean() }),
    handler: () => ({ ok: true }),
  });
  scope.profiles.register(
    defineProfile({
      type: 'text',
      identity: { handle: 'bot', system: 'system' },
      id: PROFILE,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: ['book_room', 'unlabelled', 'reads_or_sends'] },
      inputs: { text: true },
    }),
  );
  return scope;
}

function toolEvents(events: readonly TurnEvent[]): ToolCallEvent[] {
  return events.flatMap((event) => (event.type === 'tool' ? [event.tool] : []));
}

/** Each call's first event, then its `running` phase, as `[name, phase, activity]`. */
function worded(events: readonly TurnEvent[]) {
  return toolEvents(events)
    .filter((tool) => tool.phase === undefined || tool.phase === 'running')
    .map((tool) => [tool.name, tool.phase ?? 'call', 'activity' in tool ? tool.activity : 'none']);
}

Deno.test("a turn's call carries its activity from its first event", async () => {
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      step += 1;
      if (step === 1) {
        yield {
          type: 'tool',
          tool: { name: 'book_room', arguments: { room: 'Kew' }, callId: 'c1' },
        };
        yield {
          type: 'tool',
          tool: { name: 'unlabelled', arguments: { room: 'Kew' }, callId: 'c2' },
        };
      } else yield { type: 'text', text: 'booked' };
    },
  };
  const events = await Array.fromAsync(
    runScopedTurn(scopeWithTools(), { profile: PROFILE, input: { text: 'Book Kew' } }, model),
  );
  assertEquals(worded(events), [
    ['book_room', 'call', 'Booking Kew'],
    ['unlabelled', 'call', 'none'],
    ['book_room', 'running', 'Booking Kew'],
    ['unlabelled', 'running', 'none'],
  ]);
  const blocks = foldTurnEvents(events);
  const pending = foldTurnEvents(
    events.filter((event) => event.type !== 'tool' || event.tool.phase === undefined),
  );
  const activities = (shown: typeof blocks) =>
    shown.flatMap((block) => (block.kind === 'tool' ? [block.tool.activity] : []));
  assertEquals(activities(pending), ['Booking Kew', undefined]);
  assertEquals(activities(blocks), ['Booking Kew', undefined]);
  assertEquals(
    blocks.flatMap((block) => (block.kind === 'tool' ? [block.tool.access] : [])),
    ['read-only', 'read-only'],
  );
});

Deno.test("a turn's labelName names the values its calls' labels show, from the first event", async () => {
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      step += 1;
      if (step === 1) {
        yield {
          type: 'tool',
          tool: { name: 'book_room', arguments: { room: 'r.7' }, callId: 'c1' },
        };
      } else yield { type: 'text', text: 'booked' };
    },
  };
  const named: string[] = [];
  const labelName = (value: string) => {
    named.push(value);
    return value === 'r.7' ? 'Kew' : undefined;
  };
  const events = await Array.fromAsync(
    runScopedTurn(
      scopeWithTools(),
      { profile: PROFILE, input: { text: 'Book r.7' }, labelName },
      model,
    ),
  );
  assertEquals(worded(events), [
    ['book_room', 'call', 'Booking Kew'],
    ['book_room', 'running', 'Booking Kew'],
  ]);
  assertEquals(new Set(named), new Set(['r.7']));
  const call = toolEvents(events).find((tool) => tool.phase === undefined);
  assertEquals(call?.arguments, { room: 'r.7' });
});

Deno.test('a call refused for its arguments still carries its access', async () => {
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      step += 1;
      if (step === 1) {
        yield { type: 'tool', tool: { name: 'book_room', arguments: { room: 1 }, callId: 'c1' } };
      } else yield { type: 'text', text: 'not booked' };
    },
  };
  const events = await Array.fromAsync(
    runScopedTurn(scopeWithTools(), { profile: PROFILE, input: { text: 'Book 1' } }, model),
  );
  assertEquals(
    foldTurnEvents(events).flatMap((block) =>
      block.kind === 'tool' ? [[block.tool.state?.phase, block.tool.access]] : [],
    ),
    [['error', 'read-only']],
  );
});

Deno.test("a call carries its tool's access from its first event into its block", async () => {
  const events = await Array.fromAsync(
    scopeWithTools().invokeTool({ profile: PROFILE, name: 'book_room', input: { room: 'Kew' } }),
  );
  assertEquals(
    toolEvents(events)
      .filter((tool) => tool.phase === undefined || tool.phase === 'running')
      .map((tool) => ('access' in tool ? tool.access : 'none')),
    ['read-only', 'read-only'],
  );
  const saved = foldTurnEvents(events).flatMap((block) =>
    block.kind === 'tool' ? [transcriptBlockSchema.parse(block)] : [],
  );
  assertEquals(
    saved.map((block) => block.kind === 'tool' && block.tool.access),
    ['read-only'],
  );
});

Deno.test("a host's own call carries its activity from its first event, alone and in a step", async () => {
  const scope = scopeWithTools();
  const alone = await Array.fromAsync(
    scope.invokeTool({ profile: PROFILE, name: 'book_room', input: { room: 'Kew' } }),
  );
  assertEquals(worded(alone), [
    ['book_room', 'call', 'Booking Kew'],
    ['book_room', 'running', 'Booking Kew'],
  ]);
  const step = await Array.fromAsync(
    scope.invokeToolStep({
      profile: PROFILE,
      calls: [
        { name: 'book_room', input: { room: 'Kew' } },
        { name: 'unlabelled', input: { room: 'Kew' } },
      ],
    }),
  );
  assertEquals(
    worded(step).filter(([, phase]) => phase === 'call'),
    [
      ['book_room', 'call', 'Booking Kew'],
      ['unlabelled', 'call', 'none'],
    ],
  );
});

Deno.test('a running phase words the call again, and its own words win', () => {
  const at = Date.now();
  const blocks = foldTurnEvents([
    {
      type: 'tool',
      tool: {
        name: 'book_room',
        callId: 'c1',
        arguments: { room: 'Kew' },
        activity: 'Booking Kew',
      },
    },
    { type: 'tool', tool: { name: 'book_room', callId: 'c1', at, phase: 'running' } },
  ]);
  const [block] = blocks;
  assertEquals(block?.kind === 'tool' ? block.tool.activity : 'no block', undefined);
});

Deno.test('each call carries the access its tool picks for it, and none when it cannot pick', async () => {
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      step += 1;
      if (step === 1) {
        for (const [callId, action] of [
          ['c1', 'read'],
          ['c2', 'send'],
          ['c3', 'lost'],
        ]) {
          yield { type: 'tool', tool: { name: 'reads_or_sends', arguments: { action }, callId } };
        }
      } else yield { type: 'text', text: 'done' };
    },
  };
  const events = await Array.fromAsync(
    runScopedTurn(scopeWithTools(), { profile: PROFILE, input: { text: 'Send it' } }, model),
  );
  // why: The kernel gives each call its own id, so a row names its call by the action it asked for.
  const actionOf = new Map(
    toolEvents(events).flatMap((tool) =>
      tool.phase === undefined ? [[tool.callId, String(tool.arguments?.action)] as const] : [],
    ),
  );
  assertEquals(
    toolEvents(events)
      .filter((tool) => tool.phase === undefined || tool.phase === 'running')
      .map((tool) => [
        actionOf.get(tool.callId),
        tool.phase ?? 'call',
        'access' in tool ? tool.access : 'none',
      ]),
    [
      ['read', 'call', 'read-only'],
      ['send', 'call', 'read-write'],
      ['lost', 'call', 'none'],
      ['read', 'running', 'read-only'],
      ['send', 'running', 'read-write'],
      ['lost', 'running', 'none'],
    ],
  );
  const saved = foldTurnEvents(events).flatMap((block) =>
    block.kind === 'tool' ? [transcriptBlockSchema.parse(block)] : [],
  );
  assertEquals(
    saved.map((block) => (block.kind === 'tool' ? (block.tool.access ?? 'none') : 'no call')),
    ['read-only', 'read-write', 'none'],
  );
});
