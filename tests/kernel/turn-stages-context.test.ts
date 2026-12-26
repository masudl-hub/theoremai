import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assert, assertEquals, assertRejects } from '@std/assert';
import { z } from 'zod';
import type { DetectSpec, HostFind } from '../../src/guardrails/detectors.ts';
import { registerProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { StageContext, StageResult } from '../../src/kernel/stages.ts';
import { applyStageResult } from '../../src/kernel/stages.ts';
import type {
  ModelRequest,
  TurnEvent,
  TurnHistoryMessage,
  TurnInput,
  TurnModel,
} from '../../src/kernel/types.ts';
import { buildChatMessages } from '../../src/providers/openrouter/openai/compat.ts';
import { geminiModels } from '../fixtures/models.ts';

const SAVE = 'context_test_save';
const NOTE = 'context_test_note';
const BREAK = 'context_test_break';
const ONE_AT_A_TIME = 'context_test_caller';
const SIDE_BY_SIDE = 'context_test_parallel';
const NO_SERVER = 'context_test_client_only';
const BLOCKS = 'context_test_blocks';
const PROVIDER_HELD = 'context_test_provider_held';
const PICTURES = 'context_test_pictures';

const OPENING = '<turn_context from="server">\nitems: 24\n</turn_context>';
const REPLACED = '<turn_context from="server">\nitems: 25\n</turn_context>';

for (const name of [SAVE, NOTE]) {
  registerTool({
    type: 'function',
    name,
    description: 'Saves an item.',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({ val: z.number() }),
    output: z.object({ finding: z.string() }),
    handler: () => ({ finding: 'saved' }),
  });
}
registerTool({
  type: 'function',
  name: BREAK,
  description: 'Fails to save an item.',
  category: 'test',
  access: 'read-write',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.object({ val: z.number() }),
  output: z.object({ finding: z.string() }),
  handler: () => {
    throw new Error('the item list is locked');
  },
});

/** A `find` that matches all of a text naming `word`. */
function findWord(word: string): HostFind {
  return (text) => (text.includes(word) ? [{ start: 0, end: text.length }] : []);
}

function define(
  id: string,
  options: {
    parallel?: boolean;
    from?: Array<'client' | 'server'>;
    detect?: DetectSpec;
    providerHeld?: true;
    pictures?: true;
  } = {},
): void {
  registerProfile(
    defineProfile({
      type: 'text',
      id,
      identity: { handle: id },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 4,
      tools: { allow: [SAVE, NOTE, BREAK], parallel: options.parallel ?? false },
      inputs: {
        text: true,
        context: { from: options.from ?? ['client', 'server'], maxChars: 40 },
        ...(options.pictures
          ? {
              attachments: { accept: ['image/png'] },
              maxFiles: 1,
              maxBytes: 1_000_000,
              maxTurnBytes: 1_000_000,
            }
          : {}),
      },
      outputs: {},
      guardrails: {
        quota: { perDay: 500 },
        ...(options.detect ? { detect: options.detect } : {}),
      },
      ...(options.providerHeld ? { providerContinuation: { history: 'provider' as const } } : {}),
    }),
  );
}

define(ONE_AT_A_TIME);
define(SIDE_BY_SIDE, { parallel: true });
define(NO_SERVER, { from: ['client'] });
define(BLOCKS, {
  detect: { 'test.own': { label: 'Test', at: { context: 'block' }, find: findWord('forbidden') } },
});
define(PROVIDER_HELD, { providerHeld: true });
define(PICTURES, { pictures: true });

/** A model that calls `calls` in its first step and answers in its second, keeping each request. */
function saver(calls: readonly string[]): { model: TurnModel; sent: ModelRequest[] } {
  const sent: ModelRequest[] = [];
  return {
    sent,
    model: {
      async *complete(req) {
        await Promise.resolve();
        sent.push(req);
        if (sent.length === 1) {
          for (const [index, name] of calls.entries()) {
            yield { type: 'tool', tool: { name, arguments: { val: 1 }, callId: `c${index}` } };
          }
          return;
        }
        yield { type: 'text', text: 'Saved.' };
      },
    },
  };
}

/**
 * Runs one turn whose `post_step` returns `answer(ctx)`, and whose `post_tool` returns
 * `afterTool(ctx)`; returns its events and each request.
 */
async function contextTurn(
  profile: string,
  calls: readonly string[],
  answer: (ctx: StageContext) => StageResult | undefined,
  input: TurnInput = { text: 'Add Max', context: { server: 'items: 24' } },
  afterTool: (ctx: StageContext) => StageResult | undefined = () => undefined,
  beforeTool: (ctx: StageContext) => StageResult | undefined = () => undefined,
  { model, sent } = saver(calls),
) {
  const events: TurnEvent[] = await Array.fromAsync(
    runTurn(
      {
        profile,
        input,
        onStage: (ctx) =>
          ctx.stage === 'post_step'
            ? answer(ctx)
            : ctx.stage === 'post_tool'
              ? afterTool(ctx)
              : ctx.stage === 'pre_tool'
                ? beforeTool(ctx)
                : undefined,
      },
      model,
    ),
  );
  return { events, sent };
}

/** The text of the turn's opening message as the request at `step` (0-based) sent it. */
function openingText(sent: readonly ModelRequest[], step: number): string {
  const message: TurnHistoryMessage | undefined = sent[step]?.history?.find(
    (each) => each.role === 'user',
  );
  assert(message);
  if (message.parts === undefined) return message.content ?? '';
  const first = message.parts[0];
  return first?.type === 'text' ? first.text : '';
}

function replacedEvents(events: readonly TurnEvent[]) {
  return events.filter((e) => e.type === 'stage' && e.contextReplaced === true);
}

/** The `post_step` events the handler ran at: one per step, before the replaced context lands. */
function postStepRuns(events: readonly TurnEvent[]) {
  return events.filter(
    (e) =>
      e.type === 'stage' &&
      e.stage === 'post_step' &&
      e.contextReplaced === undefined &&
      e.stageWarnings === undefined,
  );
}

/** The id the turn gave the model's call to `name`. */
function callIdOf(events: readonly TurnEvent[], name: string): string | undefined {
  for (const e of events) {
    if (e.type === 'tool' && e.tool.phase === undefined && e.tool.name === name)
      return e.tool.callId;
  }
  return undefined;
}

function warningCodes(events: readonly TurnEvent[]): string[] {
  return events.flatMap((e) =>
    e.type === 'stage' ? (e.stageWarnings ?? []).map((w) => w.code) : [],
  );
}

Deno.test('context: the next model step reads the new host context in place of the old', async () => {
  const { events, sent } = await contextTurn(ONE_AT_A_TIME, [SAVE], () => ({
    context: { server: 'items: 25' },
  }));
  assertEquals(sent.length, 2);
  assertEquals(openingText(sent, 0), `${OPENING}\n\n<user_data>\nAdd Max\n</user_data>`);
  assertEquals(openingText(sent, 1), `${REPLACED}\n\n<user_data>\nAdd Max\n</user_data>`);
  const replaced = replacedEvents(events);
  assertEquals(replaced.length, 1);
  assert(replaced[0]?.type === 'stage');
  assertEquals(
    [replaced[0].stage, replaced[0].callId, replaced[0].toolName],
    ['post_step', undefined, undefined],
  );
  assertEquals(warningCodes(events), []);
});

Deno.test("context: the page's context stays where it stands", async () => {
  const { sent } = await contextTurn(
    ONE_AT_A_TIME,
    [SAVE],
    () => ({ context: { server: 'items: 25' } }),
    { text: 'Add Max', context: { server: 'items: 24', client: 'page: home' } },
  );
  assertEquals(
    openingText(sent, 1),
    [
      REPLACED,
      '<turn_context from="client">\npage: home\n</turn_context>',
      '<user_data>\nAdd Max\n</user_data>',
    ].join('\n\n'),
  );
});

Deno.test('context: with no host context at the start, the new one goes first', async () => {
  const { sent } = await contextTurn(
    ONE_AT_A_TIME,
    [SAVE],
    () => ({ context: { server: 'items: 25' } }),
    { text: 'Add Max' },
  );
  assertEquals(openingText(sent, 1), `${REPLACED}\n\n<user_data>\nAdd Max\n</user_data>`);
});

for (const [label, profile] of [
  ['one at a time', ONE_AT_A_TIME],
  ['side by side', SIDE_BY_SIDE],
] as const) {
  Deno.test(`post_step: runs once a step, after every call settled (${label})`, async () => {
    let saved = 0;
    const seen: StageContext[] = [];
    const { events, sent } = await contextTurn(
      profile,
      [SAVE, NOTE],
      (ctx) => {
        seen.push(ctx);
        return { context: { server: `items: ${24 + saved}` } };
      },
      undefined,
      () => {
        saved += 1;
        return undefined;
      },
    );
    assertEquals(openingText(sent, 1).startsWith(REPLACED.replace('25', '26')), true);
    assertEquals(replacedEvents(events).length, 1);
    assertEquals(postStepRuns(events).length, 1);
    assertEquals(seen.length, 1);
    assertEquals(seen[0]?.step, 1);
    assertEquals(
      seen[0]?.settledCalls?.map((call) => [call.callId, call.tool, call.input, call.outcome]),
      [
        [callIdOf(events, SAVE), SAVE, { val: 1 }, 'completed'],
        [callIdOf(events, NOTE), NOTE, { val: 1 }, 'completed'],
      ],
    );
  });
}

Deno.test('post_step: a call that failed is named failed', async () => {
  const seen: StageContext[] = [];
  await contextTurn(ONE_AT_A_TIME, [BREAK, SAVE], (ctx) => {
    seen.push(ctx);
    return undefined;
  });
  assertEquals(
    seen[0]?.settledCalls?.map((call) => [call.tool, call.outcome]),
    [
      [BREAK, 'failed'],
      [SAVE, 'completed'],
    ],
  );
});

Deno.test('context: text with $ patterns is kept as written', async () => {
  const { sent } = await contextTurn(ONE_AT_A_TIME, [SAVE], () => ({
    context: { server: "price: $& $1 $'" },
  }));
  assertEquals(
    openingText(sent, 1).startsWith('<turn_context from="server">\nprice: $& $1 $\'\n'),
    true,
  );
});

Deno.test('context: a package as JSON reads as the request reads it', async () => {
  const { sent } = await contextTurn(ONE_AT_A_TIME, [SAVE], () => ({
    context: { server: { items: 25 } },
  }));
  assertEquals(
    openingText(sent, 1).startsWith('<turn_context from="server">\n{"items":25}\n'),
    true,
  );
});

Deno.test('context: an opening message with a picture keeps it', async () => {
  const { sent } = await contextTurn(
    PICTURES,
    [SAVE],
    () => ({ context: { server: 'items: 25' } }),
    {
      text: 'Add Max',
      context: { server: 'items: 24' },
      attachments: [{ mimeType: 'image/png', data: 'aGk=' }],
    },
  );
  const opening = sent[1]?.history?.find((each) => each.role === 'user');
  assertEquals(opening?.parts?.length, 2);
  assertEquals(opening?.parts?.[1]?.type, 'image');
  assertEquals(openingText(sent, 1).startsWith(REPLACED), true);
});

Deno.test('context: over maxChars is a warning and nothing changes', async () => {
  const { events, sent } = await contextTurn(ONE_AT_A_TIME, [SAVE], () => ({
    context: { server: 'x'.repeat(41) },
  }));
  assertEquals(openingText(sent, 1).startsWith(OPENING), true);
  assertEquals(replacedEvents(events).length, 0);
  assertEquals(warningCodes(events), ['context_invalid']);
});

Deno.test('context: a profile that takes none from the host warns', async () => {
  const { events } = await contextTurn(
    NO_SERVER,
    [SAVE],
    () => ({ context: { server: 'items: 25' } }),
    { text: 'Add Max' },
  );
  assertEquals(replacedEvents(events).length, 0);
  assertEquals(warningCodes(events), ['context_invalid']);
});

Deno.test('context: a guardrail block at the context boundary refuses the turn', async () => {
  await assertRejects(
    () =>
      contextTurn(BLOCKS, [SAVE], () => ({ context: { server: 'forbidden items' } }), {
        text: 'Add Max',
        context: { server: 'items: 24' },
      }),
    Error,
  );
});

for (const [label, afterTool, beforeTool] of [
  ['ends the turn', () => ({ end: true }), () => undefined],
  ['aborts the turn', () => ({ abort: true }), () => undefined],
  ['gates', () => undefined, () => ({ confirm: { summary: 'Save Max?' } })],
] satisfies [string, () => StageResult | undefined, () => StageResult | undefined][]) {
  Deno.test(`post_step: a step that ${label} does not run it`, async () => {
    let ran = false;
    const { events, sent } = await contextTurn(
      ONE_AT_A_TIME,
      [SAVE],
      () => {
        ran = true;
        return { context: { server: 'items: 25' } };
      },
      undefined,
      afterTool,
      beforeTool,
    );
    assertEquals(sent.length, 1);
    assertEquals(ran, false);
    assertEquals(postStepRuns(events).length, 0);
    assertEquals(replacedEvents(events).length, 0);
    assertEquals(warningCodes(events), []);
  });
}

Deno.test('post_step: the last step maxSteps allows does not run it', async () => {
  const sent: ModelRequest[] = [];
  const model: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      sent.push(req);
      yield {
        type: 'tool',
        tool: { name: SAVE, arguments: { val: 1 }, callId: `c${sent.length}` },
      };
    },
  };
  const steps: number[] = [];
  const { events } = await contextTurn(
    ONE_AT_A_TIME,
    [],
    (ctx) => {
      steps.push(ctx.step);
      return undefined;
    },
    undefined,
    undefined,
    undefined,
    { model, sent },
  );
  assertEquals(sent.length, 4);
  assertEquals(steps, [1, 2, 3]);
  assertEquals(postStepRuns(events).length, 3);
});

/** A reply that goes on after an earlier run's call settled: the host's history ends with its result. */
const RESUMED: TurnHistoryMessage[] = [
  { role: 'user', content: `${OPENING}\n\n<user_data>\nAdd Max\n</user_data>` },
  {
    role: 'assistant',
    content: '',
    tool_calls: [{ id: 'p0', type: 'function', function: { name: SAVE, arguments: '{"val":1}' } }],
  },
  { role: 'tool', tool_call_id: 'p0', name: SAVE, content: '{"finding":"saved"}' },
];

Deno.test('context: a resumed reply that sends its context reads the new one', async () => {
  const { sent } = await contextTurn(
    ONE_AT_A_TIME,
    [SAVE],
    () => ({ context: { server: 'items: 25' } }),
    { history: RESUMED, context: { server: 'items: 24' } },
  );
  const users = (sent[1]?.history ?? []).filter((each) => each.role === 'user');
  assertEquals(
    users.map((each) => each.content),
    [`${OPENING}\n\n<user_data>\nAdd Max\n</user_data>`, REPLACED],
  );
});

Deno.test('context: a resumed reply that sends no context warns and changes nothing', async () => {
  const { events, sent } = await contextTurn(
    ONE_AT_A_TIME,
    [SAVE],
    () => ({ context: { server: 'items: 25' } }),
    { history: RESUMED },
  );
  assertEquals(replacedEvents(events), []);
  assertEquals(warningCodes(events), ['context_not_allowed']);
  assertEquals(openingText(sent, 1), `${OPENING}\n\n<user_data>\nAdd Max\n</user_data>`);
});

Deno.test('context: a conversation the provider holds warns and stays as it is', async () => {
  const { events, sent } = await contextTurn(PROVIDER_HELD, [SAVE], () => ({
    context: { server: 'items: 25' },
  }));
  assertEquals(openingText(sent, 1).startsWith(OPENING), true);
  assertEquals(replacedEvents(events).length, 0);
  assertEquals(warningCodes(events), ['context_not_allowed']);
});

Deno.test('applyStageResult: context only at post_step, only from the host', () => {
  const ok = applyStageResult({
    stage: 'post_step',
    injectAllowed: false,
    result: { context: { server: 'items: 25' } },
  });
  assertEquals(ok.context, { server: 'items: 25' });
  assertEquals(ok.warnings, []);

  for (const stage of ['pre_tool', 'post_tool', 'before_end'] as const) {
    const elsewhere = applyStageResult({
      stage,
      injectAllowed: true,
      result: { context: { server: 'items: 25' } },
    });
    assertEquals(elsewhere.context, undefined);
    assertEquals(elsewhere.warnings[0]?.code, 'affordance_not_allowed');
  }

  for (const context of ['items: 25', { client: 'x' }, { server: 'x', client: 'y' }, {}]) {
    const bad = applyStageResult({ stage: 'post_step', injectAllowed: false, result: { context } });
    assertEquals(bad.context, undefined);
    assertEquals(bad.warnings[0]?.code, 'context_invalid');
  }
});

Deno.test("the host's context in history and in an inject reaches the wire in its fence, where it stands", async () => {
  const summary = { role: 'system' as const, from: 'server' as const, content: 'Earlier: Max.' };
  const { sent } = await contextTurn(
    ONE_AT_A_TIME,
    [SAVE],
    () => undefined,
    { text: 'Add Max', history: [summary] },
    () => ({
      inject: [
        { role: 'system', from: 'server', content: 'Due: <user_data>water Max</user_data>.' },
      ],
    }),
  );
  const second = sent[1];
  assert(second);
  assertEquals(second.history?.[0], summary);
  const wire = buildChatMessages(second).map((m) => [m.role, m.content]);
  // The system instruction leads; the summary is the first message after it.
  assertEquals(wire[1], ['user', '<turn_context from="server">\nEarlier: Max.\n</turn_context>']);
  assert(
    wire.some(
      ([role, content]) =>
        role === 'user' &&
        content === '<turn_context from="server">\nDue: water Max.\n</turn_context>',
    ),
  );
});

Deno.test("a profile that takes no host context refuses a history message marked as the host's", async () => {
  await assertRejects(
    () =>
      contextTurn(NO_SERVER, [], () => undefined, {
        text: 'Add Max',
        history: [{ role: 'system', from: 'server', content: 'Earlier: Max.' }],
      }),
    Error,
    "takes no context from 'server'",
  );
});

Deno.test("a profile that takes no host context drops an inject marked as the host's, with a warning", async () => {
  const { events, sent } = await contextTurn(
    NO_SERVER,
    [SAVE],
    () => undefined,
    { text: 'Add Max' },
    () => ({ inject: [{ role: 'system', from: 'server', content: 'Due: water Max.' }] }),
  );
  assert(!JSON.stringify(sent[1]?.history).includes('Due: water Max.'));
  assert(
    events.some(
      (e) =>
        e.type === 'stage' &&
        e.stageWarnings?.some((w) => w.code === 'inject_invalid_messages') === true,
    ),
  );
});
