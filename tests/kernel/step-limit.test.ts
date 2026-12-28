import { createKernelScope, openRouterProvider, z } from '../../mod.ts';
import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { labelText } from '../../src/guardrails/labels.ts';
import { registerProfile } from '../../src/kernel/default-scope.ts';
import { assertEquals, assertThrows } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { StepLimitMode } from '../../src/kernel/schema.ts';
import type { ModelEvent, ModelRequest, TurnEvent, TurnModel } from '../../src/kernel/types.ts';
import { finalStop } from '../fixtures/events.ts';
import { HOST_BINDINGS } from '../fixtures/models.ts';

function stepLimitProfile(id: string, maxSteps: number, atStepLimit?: StepLimitMode) {
  return defineProfile({
    type: 'text',
    identity: { handle: 'test', system: 'test' },
    id,
    models: {
      gemini35FlashLite: {
        ...HOST_BINDINGS.gemini35FlashLite,
        builtInTools: ['googleSearch'],
      },
    },
    maxSteps,
    tools: { allow: ['fetch_sensor'] },
    ...(atStepLimit ? { turnBehaviour: { atStepLimit } } : {}),
    inputs: { text: true },
    guardrails: { quota: { perDay: 100 } },
  });
}

const SENSOR_CALL: ModelEvent[] = [
  {
    type: 'tool',
    tool: { name: 'fetch_sensor', arguments: { sensor: 'room' }, callId: 'call_1' },
  },
  { type: 'done', stop: { kind: 'tool' } },
];

const ANSWER: ModelEvent[] = [
  { type: 'text', text: 'Room reads 22%.' },
  { type: 'done', stop: { kind: 'completed' } },
];

/** Runs the turn against a model that calls the sensor while it has it, and answers once it has not. */
async function runToLimit(profile: string): Promise<{
  events: TurnEvent[];
  requests: ModelRequest[];
}> {
  const requests: ModelRequest[] = [];
  const provider: TurnModel = {
    async *complete(request) {
      await Promise.resolve();
      requests.push(request);
      yield* request.wireTools?.length ? SENSOR_CALL : ANSWER;
    },
  };
  const events: TurnEvent[] = [];
  for await (const event of runTurn({ profile, input: { text: 'Check room' } }, provider)) {
    events.push(event);
  }
  return { events, requests };
}

function replyOf(events: TurnEvent[]): string {
  return events.flatMap((event) => (event.type === 'text' ? [event.text] : [])).join('');
}

Deno.test('a turn that spends its last step on tools stops as step_limit with no answer', async () => {
  registerProfile(stepLimitProfile('step_limit_stop', 2));
  const { events, requests } = await runToLimit('step_limit_stop');
  assertEquals(requests.length, 2);
  assertEquals(finalStop(events)?.kind, 'step_limit');
  assertEquals(replyOf(events), '');
  const dones = events.flatMap((event) => (event.type === 'done' ? [event] : []));
  assertEquals(dones.at(-1)?.stop.kind, 'step_limit');
  assertEquals(dones.at(-1)?.tools, undefined);
});

Deno.test("atStepLimit 'answer' sends the last step without tools, so the turn answers", async () => {
  registerProfile(stepLimitProfile('step_limit_answer', 3, 'answer'));
  const { events, requests } = await runToLimit('step_limit_answer');
  assertEquals(
    requests.map((request) => [request.wireTools?.length ?? 0, request.builtins.length]),
    [
      [1, 1],
      [1, 1],
      [0, 0],
    ],
  );
  assertEquals(
    requests.map((request) => request.withdrawnTools?.map((tool) => tool.name)),
    [undefined, undefined, ['fetch_sensor']],
  );
  assertEquals(
    requests.map((request) => request.lastStepNote),
    [undefined, undefined, labelText('turn.last_step')],
  );
  assertEquals(finalStop(events)?.kind, 'completed');
  assertEquals(replyOf(events), 'Room reads 22%.');
  const lastHistory = requests.at(-1)?.history ?? [];
  assertEquals(lastHistory.filter((message) => message.role === 'tool').length, 2);
});

Deno.test("atStepLimit 'answer' leaves a turn that answers early untouched", async () => {
  registerProfile(stepLimitProfile('step_limit_early', 3, 'answer'));
  const requests: ModelRequest[] = [];
  const provider: TurnModel = {
    async *complete(request) {
      await Promise.resolve();
      requests.push(request);
      yield* requests.length === 1 ? SENSOR_CALL : ANSWER;
    },
  };
  const events: TurnEvent[] = [];
  for await (const event of runTurn(
    { profile: 'step_limit_early', input: { text: 'Check room' } },
    provider,
  )) {
    events.push(event);
  }
  assertEquals(
    requests.map((request) => request.wireTools?.length ?? 0),
    [1, 1],
  );
  assertEquals(finalStop(events)?.kind, 'completed');
});

Deno.test("atStepLimit 'answer' is refused with maxSteps 1, and off a text profile", () => {
  assertThrows(
    () => stepLimitProfile('step_limit_one', 1, 'answer'),
    Error,
    'leaves no step that can call a tool',
  );
  assertThrows(
    () =>
      defineProfile({
        type: 'live',
        id: 'step_limit_live',
        identity: { handle: 'test', system: 'test' },
        models: { gemini31FlashLive: HOST_BINDINGS.gemini31FlashLive },
        // @ts-expect-error a live profile's turnBehaviour takes allowSteering only
        turnBehaviour: { atStepLimit: 'answer' },
      }),
    Error,
  );
});

/** A model that calls the sensor on every step, offered or not. */
async function runStubborn(profile: string) {
  const requests: ModelRequest[] = [];
  const provider: TurnModel = {
    async *complete(request) {
      await Promise.resolve();
      requests.push(request);
      yield* SENSOR_CALL;
    },
  };
  const request = { profile, input: { text: 'Check room' } };
  return { events: await Array.fromAsync(runTurn(request, provider)), requests };
}

Deno.test('a call on the last step, which can only answer, is refused in the open and never runs', async () => {
  registerProfile(stepLimitProfile('step_limit_stubborn', 2, 'answer'));
  const { events, requests } = await runStubborn('step_limit_stubborn');
  assertEquals(requests.length, 2);
  const settled = events.flatMap((event) =>
    event.type === 'tool' && event.tool.phase === 'complete'
      ? ['complete']
      : event.type === 'tool' && event.tool.phase === 'error'
        ? [event.tool.failure.code, event.tool.failure.message]
        : [],
  );
  const notOffered = labelText('tool.not_offered', { tool: 'fetch_sensor' });
  assertEquals(settled, ['complete', 'not_offered', notOffered]);
  assertEquals(finalStop(events)?.kind, 'step_limit');
});

Deno.test('the last step tells the model to answer on a provider with no wiring of its own for it', async () => {
  const scope = createKernelScope();
  const router = scope.providers.register(openRouterProvider, { id: 'router', keySlot: 'router' });
  scope.tools.register({
    type: 'function',
    name: 'lookup',
    description: 'Find the item.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.strictObject({}),
    output: z.strictObject({ result: z.string() }),
    handler: () => ({ result: 'found' }),
  });
  scope.profiles.register(
    defineProfile({
      id: 'worker',
      type: 'text',
      identity: { handle: 'Worker' },
      models: { main: router.model('openRouterOpenAi', 'vendor/model') },
      inputs: { text: true },
      tools: { allow: ['lookup'] },
      maxSteps: 2,
      turnBehaviour: { atStepLimit: 'answer' },
    }),
  );
  const call = {
    index: 0,
    id: 'call-1',
    type: 'function',
    function: { name: 'lookup', arguments: '{}' },
  };
  const replies = [
    { finish_reason: 'tool_calls', delta: { tool_calls: [call] } },
    { finish_reason: 'stop', delta: { content: 'Found it.' } },
  ];
  const bodies: string[] = [];
  const send: typeof fetch = (_input, init) => {
    const row = {
      id: 'r',
      created: 0,
      model: 'vendor/model',
      object: 'chat.completion.chunk',
      choices: [{ index: 0, ...replies[bodies.length] }],
    };
    bodies.push(String(init?.body));
    return Promise.resolve(
      new Response(`data: ${JSON.stringify(row)}\n\ndata: [DONE]\n\n`, {
        headers: { 'content-type': 'text/event-stream' },
      }),
    );
  };
  const events = await Array.fromAsync(
    scope.runTurn(
      { profile: 'worker', input: { text: 'Find it.' } },
      { fetch: send, vault: { router: 'test' } },
    ),
  );
  const note = labelText('turn.last_step', {});
  assertEquals(
    bodies.map((body) => body.includes(note)),
    [false, true],
  );
  assertEquals(finalStop(events)?.kind, 'completed');
});
