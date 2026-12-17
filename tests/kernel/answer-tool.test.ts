import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assertRejects } from '@std/assert';
import { z } from 'zod';
import { labelText } from '../../src/guardrails/labels.ts';
import { ANSWER_TOOL } from '../../src/kernel/answer-tool.ts';
import {
  registerProfile,
  registerStructured,
  registerTool,
} from '../../src/kernel/default-scope.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { PARTIAL_REPLY_MODES } from '../../src/kernel/schema.ts';
import { keptReply } from '../../src/kernel/turn-events.ts';
import type {
  ModelEvent,
  ModelRequest,
  ProfileTurnResumptionSpec,
  ProfileValidationSpec,
  TurnEvent,
  TurnEventOf,
  TurnModel,
} from '../../src/kernel/types.ts';
import { memorySink } from '../../src/observability/trace.ts';
import type { TraceRecord } from '../../src/observability/trace-schema.ts';
import { geminiModels } from '../fixtures/models.ts';

function registerAnswerProfile(
  id: string,
  options: {
    tools?: string[];
    validation?: ProfileValidationSpec;
    resumption?: ProfileTurnResumptionSpec;
  } = {},
): string {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: options.tools ?? ['fetch_sensor'] },
      inputs: { text: true },
      outputs: {
        structured: 'chatTurn',
        ...(options.validation ? { validation: options.validation } : {}),
      },
      guardrails: { quota: { perDay: 100 } },
      ...(options.resumption ? { turnBehaviour: { resumption: options.resumption } } : {}),
    }),
  );
  return id;
}

/** Answers each call with the next script, and keeps every request it got. */
function scripted(scripts: ModelEvent[][]): { model: TurnModel; requests: ModelRequest[] } {
  const requests: ModelRequest[] = [];
  return {
    requests,
    model: {
      async *complete(req) {
        await Promise.resolve();
        requests.push(req);
        yield* scripts[Math.min(requests.length - 1, scripts.length - 1)] ?? [];
      },
    },
  };
}

function call(name: string, args: Record<string, unknown>, callId = `${name}_1`): ModelEvent {
  return { type: 'tool', tool: { name, callId, arguments: args } };
}

const answered = (args: Record<string, unknown>): ModelEvent[] => [
  { type: 'tool_draft', callId: 'answer_1', name: ANSWER_TOOL, text: JSON.stringify(args) },
  call(ANSWER_TOOL, args, 'answer_1'),
  { type: 'done', stop: { kind: 'tool' } },
];

const of = <K extends TurnEvent['type']>(events: readonly TurnEvent[], type: K) =>
  events.filter((e): e is TurnEventOf<K> => e.type === type);

async function collect(profile: string, model: TurnModel): Promise<TurnEvent[]> {
  return await Array.fromAsync(runTurn({ profile, input: { text: 'Check room' } }, model));
}

Deno.test('a structured turn with tools offers the answer tool in place of a response format', async () => {
  const { model, requests } = scripted([answered({ message: 'Dry' })]);
  await collect(registerAnswerProfile('answer_offered'), model);
  const [request] = requests;
  assertEquals(request?.structured, null);
  const tool = request?.wireTools?.find((t) => t.name === ANSWER_TOOL);
  assertEquals(tool?.parameters, {
    type: 'object',
    properties: { message: { type: 'string' }, body: { type: 'string' } },
    required: ['message'],
  });
});

Deno.test('text streams as progress, and the answer tool drafts and gives the structured output', async () => {
  const { model } = scripted([
    [
      { type: 'text', text: 'Reading the sensor.' },
      call('fetch_sensor', { sensor: 'room' }),
      { type: 'done', stop: { kind: 'tool' } },
    ],
    [{ type: 'text', text: 'It is dry.' }, ...answered({ message: 'Dry' })],
  ]);
  const events = await collect(registerAnswerProfile('answer_progress'), model);
  assertEquals(
    of(events, 'text')
      .map((e) => e.text)
      .join(''),
    'Reading the sensor.\n\nIt is dry.',
  );
  assertEquals(
    of(events, 'structured_draft')
      .map((e) => e.text)
      .join(''),
    '{"message":"Dry"}',
  );
  assertEquals(
    of(events, 'structured').map((e) => e.structured),
    [{ message: 'Dry' }],
  );
  assertEquals([...new Set(of(events, 'tool').map((e) => e.tool.name))], ['fetch_sensor']);
  assertEquals(of(events, 'done').at(-1)?.stop.kind, 'completed');
  assertEquals(
    events.some((e) => e.type === 'tool_draft'),
    false,
  );
});

Deno.test('an answer ends the turn: the calls beside it do not run', async () => {
  const { model, requests } = scripted([
    [
      call('fetch_sensor', { sensor: 'room' }),
      call(ANSWER_TOOL, { message: 'Wet' }, 'answer_1'),
      { type: 'done', stop: { kind: 'tool' } },
    ],
  ]);
  const events = await collect(registerAnswerProfile('answer_ends'), model);
  assertEquals(requests.length, 1);
  assertEquals(of(events, 'tool'), []);
  assertEquals(
    of(events, 'structured').map((e) => e.structured),
    [{ message: 'Wet' }],
  );
});

Deno.test('the step that must answer keeps the answer tool when its own tools are gone', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'answer_last_step',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: ['fetch_sensor'] },
      inputs: { text: true },
      outputs: { structured: 'chatTurn' },
      turnBehaviour: { atStepLimit: 'answer' },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  const { model, requests } = scripted([
    [call('fetch_sensor', { sensor: 'room' }), { type: 'done', stop: { kind: 'tool' } }],
    answered({ message: 'Dry' }),
  ]);
  const events = await collect('answer_last_step', model);
  assertEquals(
    requests[1]?.wireTools?.map((t) => t.name),
    [ANSWER_TOOL],
  );
  assertEquals(requests[1]?.structured, null);
  assertEquals(
    of(events, 'structured').map((e) => e.structured),
    [{ message: 'Dry' }],
  );
});

Deno.test('a reply that never calls the answer tool fails as a bad response, stopping answer_missing', async () => {
  const { model } = scripted([
    [
      { type: 'text', text: 'It is dry.' },
      { type: 'done', stop: { kind: 'completed' } },
    ],
  ]);
  const records: TraceRecord[] = [];
  const events = await Array.fromAsync(
    runTurn(
      { profile: registerAnswerProfile('answer_missing'), input: { text: 'Check room' } },
      model,
      memorySink(records),
    ),
  );
  assertEquals(
    of(events, 'error').map((e) => e.errorKind),
    ['bad_response'],
  );
  assertEquals(of(events, 'done').at(-1)?.stop.kind, 'answer_missing');
  const root = records[0]?.spans.find((span) => span.name.startsWith('invoke_agent'));
  assertEquals(root?.status, { code: 'ERROR', message: 'bad_response' });
});

Deno.test('with a validation retry left, a missed answer is repaired', async () => {
  const { model, requests } = scripted([
    [
      { type: 'text', text: 'It is dry.' },
      { type: 'done', stop: { kind: 'completed' } },
    ],
    answered({ message: 'Dry' }),
  ]);
  const events = await collect(
    registerAnswerProfile('answer_repaired', { validation: { maxRetries: 1 } }),
    model,
  );
  assertEquals(
    of(events, 'attempt').map((e) => e.reason),
    ['validation'],
  );
  assertEquals(JSON.stringify(requests[1]?.history).includes(ANSWER_TOOL), true);
  assertEquals(
    of(events, 'structured').map((e) => e.structured),
    [{ message: 'Dry' }],
  );
  assertEquals(of(events, 'error'), []);
});

Deno.test('an answer whose value breaks the schema is repaired with the field it broke', async () => {
  const { model, requests } = scripted([
    answered({ message: ['Dry'] }),
    answered({ message: 'Dry' }),
  ]);
  const events = await collect(
    registerAnswerProfile('answer_wrong_type', { validation: { maxRetries: 1 } }),
    model,
  );
  assertEquals(
    of(events, 'attempt').map((e) => e.reason),
    ['validation'],
  );
  assertEquals(JSON.stringify(requests[1]?.history).includes("field 'message'"), true);
  assertEquals(
    of(events, 'structured').map((e) => e.structured),
    [{ message: 'Dry' }],
  );
});

Deno.test('with no retry left, an answer that breaks the schema goes out marked failed', async () => {
  const { model } = scripted([answered({ message: ['Dry'] })]);
  const events = await collect(
    registerAnswerProfile('answer_wrong_type_last', { validation: { maxRetries: 0 } }),
    model,
  );
  const [out] = of(events, 'structured');
  assertEquals(
    out?.failed?.map((f) => f.path),
    ['message'],
  );
});

Deno.test('a rewrite keeps the tools byte for byte, and merges a partial answer', async () => {
  registerStructured('rewrittenTurn', {
    jsonSchema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        claims: { type: 'array', items: { type: 'object' } },
      },
      required: ['message', 'claims'],
    },
  });
  const cited = (item: unknown) =>
    typeof item === 'object' && item !== null && 'source' in item
      ? { isValid: true as const }
      : { isValid: false as const, error: 'a claim needs a source' };
  const profile = 'answer_fix_cached';
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: profile,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['fetch_sensor'] },
      inputs: { text: true },
      outputs: {
        structured: 'rewrittenTurn',
        validation: { maxRetries: 1, items: { claims: { check: cited, onFail: 'fix' } } },
      },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  const { model, requests } = scripted([
    answered({ message: 'Dry', claims: [{ claim: 'bare' }] }),
    answered({ claims: [{ claim: 'bare', source: 'b' }] }),
  ]);
  const events = await collect(profile, model);
  assertEquals(requests.length, 2);
  assertEquals(requests[1]?.wireTools?.find((t) => t.name === ANSWER_TOOL)?.parameters, {
    type: 'object',
    properties: {
      message: { type: 'string' },
      claims: { type: 'array', items: { type: 'object' } },
    },
    required: ['message', 'claims'],
  });
  assertEquals(JSON.stringify(requests[1]?.wireTools), JSON.stringify(requests[0]?.wireTools));
  assertEquals(requests[1]?.structured, null);
  assertEquals(requests[1]?.system, requests[0]?.system);
  // The request is the runtime's, not the person's, and names the tool the answer goes through.
  const asked = String(requests[1]?.history?.at(-1)?.content);
  assertEquals(asked.includes('<user_data'), false);
  assertEquals(asked.includes(labelText('repair.answer_tool', { tool: ANSWER_TOOL })), true);
  assertEquals(of(events, 'error'), []);
  assertEquals(
    of(keptReply(events), 'structured').map((e) => e.structured),
    [{ message: 'Dry', claims: [{ claim: 'bare', source: 'b' }] }],
  );
});

/** Registers a profile whose `claims` items must be cited, fixed once by the model. */
function registerClaimsFix(id: string): string {
  registerStructured(`${id}_reply`, {
    jsonSchema: {
      type: 'object',
      properties: {
        message: { type: 'string' },
        claims: { type: 'array', items: { type: 'object' } },
      },
      required: ['message'],
    },
  });
  const cited = (item: unknown) =>
    typeof item === 'object' && item !== null && 'source' in item
      ? { isValid: true as const }
      : { isValid: false as const, error: 'a claim needs a source' };
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['fetch_sensor'] },
      inputs: { text: true },
      outputs: {
        structured: `${id}_reply`,
        validation: { maxRetries: 1, items: { claims: { check: cited, onFail: 'fix' } } },
      },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  return id;
}

Deno.test('a rewrite that never calls the answer tool, with no JSON in its text, removes the refused items and keeps the reply', async () => {
  const profile = registerClaimsFix('answer_fix_missed');
  const { model } = scripted([
    answered({ message: 'Dry', claims: [{ claim: 'bare' }, { claim: 'cited', source: 'a' }] }),
    [
      { type: 'text', text: 'The claim stands because of the room.' },
      { type: 'done', stop: { kind: 'completed' } },
    ],
  ]);
  const events = await collect(profile, model);
  assertEquals(of(events, 'error').length, 0);
  assertEquals(of(events, 'done').at(-1)?.stop?.kind, 'completed');
  const structured = of(keptReply(events), 'structured');
  assertEquals(structured.length, 1);
  assertEquals(structured[0]?.structured, {
    message: 'Dry',
    claims: [{ claim: 'cited', source: 'a' }],
  });
  assertEquals(structured[0]?.removed, [
    {
      path: 'claims',
      reason: 'a claim needs a source',
      item: { claim: 'bare' },
      cause: { kind: 'rewrite_unreadable', message: labelText('repair.rewrite_unreadable') },
    },
  ]);
});

const TEXT_REWRITES = {
  'a fenced JSON block after prose':
    'The quote is now from the page I read.\n\n```json\n{"claims":[{"claim":"bare","source":"b"}]}\n```',
  'bare JSON after prose': 'Both are now supported:\n\n{"claims":[{"claim":"bare","source":"b"}]}',
};

for (const [shape, text] of Object.entries(TEXT_REWRITES)) {
  Deno.test(`a rewrite written as text, as ${shape}, with no answer tool call, is read`, async () => {
    const profile = registerClaimsFix(
      `answer_fix_text_${Object.keys(TEXT_REWRITES).indexOf(shape)}`,
    );
    const { model, requests } = scripted([
      answered({ message: 'Dry', claims: [{ claim: 'bare' }, { claim: 'cited', source: 'a' }] }),
      [
        { type: 'text', text },
        { type: 'done', stop: { kind: 'completed' } },
      ],
    ]);
    const events = await collect(profile, model);
    assertEquals(requests.length, 2);
    assertEquals(of(events, 'error').length, 0);
    const structured = of(keptReply(events), 'structured');
    assertEquals(structured.length, 1);
    assertEquals(structured[0]?.structured, {
      message: 'Dry',
      claims: [
        { claim: 'bare', source: 'b' },
        { claim: 'cited', source: 'a' },
      ],
    });
    assertEquals(structured[0]?.removed, undefined);
  });
}

for (const partialReply of PARTIAL_REPLY_MODES) {
  Deno.test(`a failed call's answer draft is taken back whole when it is sent again (${partialReply})`, async () => {
    const { model, requests } = scripted([
      [
        { type: 'text', text: 'Reading.' },
        { type: 'tool_draft', callId: 'answer_1', name: ANSWER_TOOL, text: '{"message":"Dr' },
        { type: 'error', errorKind: 'unavailable', errorInternal: 'HTTP 503: busy' },
      ],
      answered({ message: 'Dry' }),
    ]);
    const events = await collect(
      registerAnswerProfile(`answer_resent_${partialReply}`, {
        resumption: { autoContinue: ['provider_error'], maxContinues: 1, partialReply },
      }),
      model,
    );
    assertEquals(requests.length, 2);
    assertEquals(
      requests[1]?.history?.some((message) => message.role === 'assistant'),
      false,
    );
    const resendAt = events.findIndex((e) => e.type === 'resend');
    const shown = events.slice(0, resendAt).map((e) => e.type);
    assertEquals(shown.includes('structured_draft'), true);
    assertEquals(
      of(events, 'resend').map((e) => e.reply),
      ['retracted'],
    );
    const kept = keptReply(events);
    assertEquals(
      of(kept, 'structured_draft')
        .map((e) => e.text)
        .join(''),
      '{"message":"Dry"}',
    );
    assertEquals(of(kept, 'text'), []);
    assertEquals(
      of(kept, 'structured').map((e) => e.structured),
      [{ message: 'Dry' }],
    );
  });
}

Deno.test('a structured turn without tools keeps its response format', async () => {
  const { model, requests } = scripted([
    [
      { type: 'text', text: '{"message":"Hi"}' },
      { type: 'structured', structured: { message: 'Hi' } },
      { type: 'done', stop: { kind: 'completed' } },
    ],
  ]);
  const events = await collect(registerAnswerProfile('answer_native', { tools: [] }), model);
  assertEquals(requests[0]?.structured?.id, 'chatTurn');
  assertEquals(requests[0]?.wireTools?.some((t) => t.name === ANSWER_TOOL) ?? false, false);
  assertEquals(
    of(events, 'structured_draft')
      .map((e) => e.text)
      .join(''),
    '{"message":"Hi"}',
  );
});

Deno.test('a structured profile cannot offer a tool of its own named as the answer tool', async () => {
  registerTool({
    type: 'function',
    name: ANSWER_TOOL,
    description: 'A host tool',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({}),
    handler: () => ({}),
  });
  const { model } = scripted([answered({ message: 'Dry' })]);
  await assertRejects(
    () => collect(registerAnswerProfile('answer_clash', { tools: [ANSWER_TOOL] }), model),
    Error,
    `answers through '${ANSWER_TOOL}'`,
  );
});

const EARLIER = [
  { role: 'user' as const, content: 'Check the lamp' },
  { role: 'assistant' as const, content: 'The lamp is on.' },
];

Deno.test('a repair reads this turn alone: the conversation before it is left out', async () => {
  const { model, requests } = scripted([
    [call('fetch_sensor', { sensor: 'room' }), { type: 'done', stop: { kind: 'tool' } }],
    [
      { type: 'text', text: 'It is dry.' },
      { type: 'done', stop: { kind: 'completed' } },
    ],
    answered({ message: 'Dry' }),
  ]);
  const profile = registerAnswerProfile('answer_repair_turn', { validation: { maxRetries: 1 } });
  const events = await Array.fromAsync(
    runTurn({ profile, input: { text: 'Check room', history: EARLIER } }, model),
  );
  const said = (index: number) => JSON.stringify(requests[index]?.history);
  assertEquals(said(1).includes('The lamp is on.'), true);
  assertEquals(said(2).includes('The lamp is on.'), false);
  assertEquals(JSON.stringify(requests[2]?.history?.[0]).includes('Check room'), true);
  assertEquals(
    requests[2]?.history?.map((message) => message.role),
    ['user', 'assistant', 'tool', 'user'],
  );
  assertEquals(
    of(events, 'structured').map((e) => e.structured),
    [{ message: 'Dry' }],
  );
});
