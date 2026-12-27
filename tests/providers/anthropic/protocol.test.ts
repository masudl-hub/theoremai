import { assertAlmostEquals, assertEquals, assertMatch, assertRejects } from '@std/assert';
import { TheoremError } from '../../../src/guardrails/error.ts';
import type { JsonObject } from '../../../src/kernel/json.ts';
import {
  type CallSetup,
  callProtocol,
  checkBinding,
  createProviderRegistry,
  type ProtocolEvent,
  type ProtocolRequest,
} from '../../../src/kernel/protocols/mod.ts';
import type { WireFunctionTool } from '../../../src/kernel/types.ts';
import type { SavedReplies } from '../../../src/providers/anthropic/messages.ts';
import { anthropicMessages } from '../../../src/providers/anthropic/protocol.ts';
import { anthropicProvider } from '../../../src/providers/anthropic/provider.ts';
import { failureOf } from '../../fixtures/failure.ts';

/** What claude-sonnet-5-6 streamed on 2026-12-26: thinking and one call, then thinking and text. */
const TOOLS_REPLY = await Deno.readTextFile(
  new URL('./fixtures/stream-tools.sse', import.meta.url),
);
const TEXT_REPLY = await Deno.readTextFile(new URL('./fixtures/stream-text.sse', import.meta.url));

const MODEL = 'claude-sonnet-5-6';
const CALL_ID = 'toolu_01SvSV4QiFtnoMgVrVu5TvyJ';

type Request = ProtocolRequest<SavedReplies>;
type Event = ProtocolEvent<SavedReplies>;

function streamed(text: string): Response {
  return new Response(text, { headers: { 'content-type': 'text/event-stream' } });
}

function sse(rows: JsonObject[]): Response {
  return streamed(
    rows.map((row) => `event: ${row.type}\ndata: ${JSON.stringify(row)}\n\n`).join(''),
  );
}

function setup(
  answer: (count: number) => Response,
  { apiId = MODEL, options = {} }: { apiId?: string; options?: JsonObject } = {},
) {
  const sent: { url: string; headers: Headers; body: JsonObject }[] = [];
  const send: typeof fetch = (input, init) => {
    sent.push({
      url: String(input),
      headers: new Headers(init?.headers),
      body: JSON.parse(String(init?.body)) as JsonObject,
    });
    return Promise.resolve(answer(sent.length));
  };
  const registry = createProviderRegistry();
  registry.register(anthropicProvider, { keySlot: 'main', fallbackKeySlot: 'spare' });
  const provider = registry.require('anthropic', apiId);
  const call: CallSetup = {
    provider,
    binding: checkBinding(
      provider,
      { protocol: 'anthropicMessages', provider: 'anthropic', apiId, options },
      'text',
    ),
    profileType: 'text',
    vault: { main: 'k-main', spare: 'k-spare' },
    fetch: send,
    wait: async () => {},
  };
  return { sent, call };
}

const WEATHER: WireFunctionTool = {
  type: 'function',
  name: 'weather',
  description: 'Weather.',
  parameters: { type: 'object' },
};

function requestOf(more: Partial<Request> = {}): Request {
  return {
    system: 'Be brief.',
    input: [{ type: 'text', text: 'Weather in Lisbon?' }],
    builtins: [],
    structured: null,
    image: null,
    ...more,
  } as unknown as Request;
}

async function complete(call: CallSetup, request: Request): Promise<Event[]> {
  const out: Event[] = [];
  for await (const event of callProtocol(call).complete(request)) out.push(event as Event);
  return out;
}

function doneOf(events: Event[]) {
  const done = events.at(-1);
  if (done?.type !== 'done') throw new Error(`no done: ${JSON.stringify(done)}`);
  return done;
}

function textOf(events: Event[], type: 'text' | 'thought'): string {
  return events.flatMap((event) => (event.type === type ? [event.text] : [])).join('');
}

/** The body one request sends, whatever the answer. */
async function bodyOf(
  more: Partial<Request>,
  binding: { apiId?: string; options?: JsonObject } = {},
): Promise<JsonObject> {
  const { sent, call } = setup(() => streamed(TEXT_REPLY), binding);
  await complete(call, requestOf(more));
  return sent[0]?.body ?? {};
}

const ASKED = { role: 'user', content: 'Weather in Lisbon?' };
const CALLED = {
  role: 'assistant',
  content: null,
  tool_calls: [{ id: CALL_ID, type: 'function', function: { name: 'weather', arguments: '{}' } }],
};
const RESULT = { role: 'tool', tool_call_id: CALL_ID, content: '18 degrees' };

/** The tool loop's second step, after the recorded tool call. */
async function secondStep(
  change: (request: Request) => Request = (request) => request,
  asked = 'Weather in Lisbon?',
) {
  const { sent, call } = setup((count) => streamed(count === 1 ? TOOLS_REPLY : TEXT_REPLY));
  const wireTools = [WEATHER];
  const first = await complete(
    call,
    requestOf({ wireTools, input: [{ type: 'text', text: asked }] }),
  );
  const next = requestOf({
    input: [],
    wireTools,
    history: [ASKED, CALLED, RESULT] as Request['history'],
    state: doneOf(first).state,
  });
  const second = await complete(call, change(next));
  return { first, second, body: sent[1]?.body ?? {} };
}

function replyBlocks(body: JsonObject): JsonObject[] {
  const messages = body.messages as { role: string; content: JsonObject[] }[];
  return messages.find((message) => message.role === 'assistant')?.content ?? [];
}

Deno.test('anthropicMessages signs with x-api-key and sends the version', async () => {
  const { sent, call } = setup(() => streamed(TEXT_REPLY));
  await complete(call, requestOf());
  assertEquals(sent[0]?.url, 'https://api.anthropic.com/v1/messages');
  assertEquals(sent[0]?.headers.get('x-api-key'), 'k-main');
  assertEquals(sent[0]?.headers.get('authorization'), null);
  assertEquals(sent[0]?.headers.get('anthropic-version'), '2026-10-21');
  assertEquals(sent[0]?.body, {
    model: MODEL,
    max_tokens: 128_000,
    stream: true,
    system: [{ type: 'text', text: 'Be brief.' }],
    messages: [{ role: 'user', content: [{ type: 'text', text: 'Weather in Lisbon?' }] }],
  });
});

Deno.test('anthropicMessages reads a recorded call: thoughts, drafts, the call, tokens, cost', async () => {
  const { call } = setup(() => streamed(TOOLS_REPLY));
  const events = await complete(call, requestOf({ wireTools: [WEATHER], summaries: 'auto' }));
  assertMatch(textOf(events, 'thought'), /^I'm counting the letters/);
  assertEquals(
    events.some((event) => event.type === 'tool_draft'),
    true,
  );
  const calls = events.flatMap((event) => (event.type === 'tool_call' ? [event.call] : []));
  assertEquals(
    calls.map((made) => [made.name, made.wireCallId]),
    [['weather', CALL_ID]],
  );
  const tokens = events.flatMap((event) => (event.type === 'tokens' ? [event.tokens] : []));
  const total = tokens.at(-1);
  assertEquals([total?.input, total?.output, total?.thinking], [464, 201, 149]);
  assertAlmostEquals(total?.cost?.usd ?? 0, (464 * 2 + 201 * 10) / 1e6);
  assertEquals([total?.estimated, total?.cost?.partial], [undefined, undefined]);
  assertEquals(doneOf(events).stop, { kind: 'tool', native: 'tool_use' });
});

Deno.test('anthropicMessages hides thoughts when summaries are none', async () => {
  const { call } = setup(() => streamed(TOOLS_REPLY));
  const events = await complete(call, requestOf({ wireTools: [WEATHER], summaries: 'none' }));
  assertEquals(textOf(events, 'thought'), '');
});

Deno.test('anthropicMessages sends a reply back word for word, its thinking signed', async () => {
  const { first, second, body } = await secondStep();
  const saved = doneOf(first).state?.replies[0]?.content ?? [];
  assertEquals(
    saved.map((block) => block.type),
    ['thinking', 'tool_use'],
  );
  assertEquals(typeof saved[0]?.signature === 'string' && saved[0].signature !== '', true);
  assertEquals(replyBlocks(body), saved);
  assertEquals((body.messages as JsonObject[])[2], {
    role: 'user',
    content: [
      {
        type: 'tool_result',
        tool_use_id: CALL_ID,
        content: [{ type: 'text', text: '18 degrees' }],
      },
    ],
  });
  const state = doneOf(second).state;
  assertEquals(
    state?.replies.map((reply) => reply.at),
    [1, 3],
  );
});

Deno.test('anthropicMessages drops every thinking block when anything before it changed', async () => {
  const changes: [change: (request: Request) => Request, promptChanged?: true][] = [
    [(request) => ({ ...request, system: 'Be long.' }), true],
    [(request) => ({ ...request, wireTools: [WEATHER, { ...WEATHER, name: 'tides' }] }), true],
    // The kernel says this one itself, from the history's hashes.
    [
      (request) => ({
        ...request,
        history: [{ role: 'user', content: 'Edited' }, ...(request.history ?? []).slice(1)],
      }),
    ],
  ];
  for (const [change, promptChanged] of changes) {
    const { body, second } = await secondStep(change);
    assertEquals(doneOf(second).promptChanged, promptChanged);
    assertEquals(
      replyBlocks(body).map((block) => block.type),
      ['tool_use'],
    );
    const kept = doneOf(second).state?.replies ?? [];
    assertEquals(
      kept[0]?.content.map((block) => block.type),
      ['tool_use'],
    );
    assertEquals(
      kept[1]?.content.map((block) => block.type),
      ['thinking', 'text'],
    );
  }
});

Deno.test('anthropicMessages keeps thinking when the history has the message without its tags', async () => {
  const tagged = '<user_data id="m1">\nWeather in Lisbon?\n</user_data>';
  const same = await secondStep(undefined, tagged);
  assertEquals((same.body.messages as JsonObject[])[0], {
    role: 'user',
    content: [{ type: 'text', text: tagged }],
  });
  assertEquals(
    replyBlocks(same.body).map((block) => block.type),
    ['thinking', 'tool_use'],
  );
  assertEquals(doneOf(same.second).state?.asked, [{ at: 0, text: tagged, block: 0 }]);
  const edited = await secondStep(
    (request) => ({
      ...request,
      history: [{ role: 'user', content: 'Edited' }, ...(request.history ?? []).slice(1)],
    }),
    tagged,
  );
  assertEquals((edited.body.messages as JsonObject[])[0], {
    role: 'user',
    content: [{ type: 'text', text: 'Edited' }],
  });
  assertEquals(
    replyBlocks(edited.body).map((block) => block.type),
    ['tool_use'],
  );
});

Deno.test('anthropicMessages keeps withdrawn tools on an answer-only step, so thinking holds', async () => {
  const { body } = await secondStep((request) => ({
    ...request,
    wireTools: [],
    withdrawnTools: [WEATHER],
  }));
  assertEquals(
    (body.tools as JsonObject[]).map((tool) => tool.name),
    ['weather'],
  );
  assertEquals(body.tool_choice, { type: 'none' });
  assertEquals(
    replyBlocks(body).map((block) => block.type),
    ['thinking', 'tool_use'],
  );
});

Deno.test('anthropicMessages refuses saved replies without the history they stand in', async () => {
  await assertRejects(
    () => secondStep((request) => ({ ...request, history: [] })),
    TheoremError,
    'send the history',
  );
});

Deno.test('anthropicMessages puts parallel results in one message and marks no success as an error', async () => {
  const twin = { ...CALLED.tool_calls[0], id: 'host.call:2' };
  const body = await bodyOf({
    input: [],
    wireTools: [WEATHER],
    history: [
      ASKED,
      { ...CALLED, tool_calls: [CALLED.tool_calls[0], twin] },
      RESULT,
      { ...RESULT, tool_call_id: 'host.call:2', content: '' },
    ] as Request['history'],
  });
  const messages = body.messages as { role: string; content: JsonObject[] }[];
  assertEquals(
    messages.map((message) => message.role),
    ['user', 'assistant', 'user'],
  );
  assertEquals(
    messages[1]?.content.map((block) => block.id),
    [CALL_ID, 'hex_686f73742e63616c6c3a32'],
  );
  assertEquals(messages[2]?.content, [
    { type: 'tool_result', tool_use_id: CALL_ID, content: [{ type: 'text', text: '18 degrees' }] },
    { type: 'tool_result', tool_use_id: 'hex_686f73742e63616c6c3a32' },
  ]);
});

Deno.test('anthropicMessages maps thinking levels to effort', async () => {
  const low = await bodyOf({ thinking: 'low' });
  assertEquals(low.output_config, { effort: 'low' });
  assertEquals(low.thinking, { type: 'adaptive', display: 'omitted' });
  const shown = await bodyOf({ thinking: 'high', summaries: 'auto' });
  assertEquals(shown.thinking, { type: 'adaptive', display: 'summarized' });
  assertEquals((await bodyOf({ thinking: 'none' })).thinking, { type: 'disabled' });
});

Deno.test('anthropicMessages refuses settings the API does not take, before it sends', async () => {
  const cases: [Partial<Request>, string, RegExp][] = [
    [{ temperature: 0.5 }, MODEL, /temperature/],
    [{ thinking: 'minimal' }, MODEL, /'low'/],
    [{ thinking: 'low' }, 'claude-haiku-4-5-20251001', /no thinking level/],
  ];
  for (const [more, apiId, message] of cases) {
    const { sent, call } = setup(() => streamed(TEXT_REPLY), { apiId });
    const failure = await assertRejects(() => complete(call, requestOf(more)), TheoremError);
    assertEquals(failure.kind, 'config');
    assertMatch(failure.message, message);
    assertEquals(sent.length, 0);
  }
});

Deno.test('anthropicMessages caps output at the model’s own limit unless the profile sets one', async () => {
  assertEquals((await bodyOf({}, { apiId: 'claude-haiku-4-5-20251001' })).max_tokens, 64_000);
  assertEquals((await bodyOf({ maxOutputTokens: 900 })).max_tokens, 900);
});

Deno.test("anthropicMessages keeps a summary to the profile's own output limit", async () => {
  const history = [ASKED, { role: 'assistant', content: '18.' }] as Request['history'];
  const summary = { input: [], history, summarize: { messages: 1, instructions: 'Summarize.' } };
  assertEquals((await bodyOf({ ...summary, maxOutputTokens: 900 })).max_tokens, 900);
  assertEquals((await bodyOf(summary)).max_tokens, 128_000);
});

Deno.test('anthropicMessages asks for a limit where it does not know the model', async () => {
  const at = { apiId: 'claude-next-1' };
  assertEquals((await bodyOf({ maxOutputTokens: 900 }, at)).max_tokens, 900);
  await assertRejects(() => bodyOf({}, at), TheoremError, 'set maxOutputTokens');
});

Deno.test('anthropicMessages has the API summarize only where the model can', () => {
  const can = (apiId: string) => anthropicMessages.summarizes?.(apiId);
  for (const apiId of [
    'claude-haiku-5-5',
    'claude-opus-5-6',
    'claude-sonnet-4-6',
    'claude-opus-4-7',
    'claude-next-1',
  ])
    assertEquals([apiId, can(apiId)], [apiId, true]);
  for (const apiId of ['claude-haiku-4-5-20251001', 'claude-opus-4-5'])
    assertEquals([apiId, can(apiId)], [apiId, false]);
});

Deno.test('anthropicMessages sends the same tools whether or not it streams', async () => {
  const wireTools = [
    {
      type: 'function' as const,
      name: 'save',
      description: 'Saves.',
      parameters: { type: 'object' },
    },
  ];
  const eager = async (stream: boolean) =>
    ((await bodyOf({ wireTools, stream })).tools as JsonObject[])[0]?.eager_input_streaming;
  assertEquals([await eager(true), await eager(false)], [true, true]);
});

Deno.test('anthropicMessages places the cache breakpoint by mode', async () => {
  const automatic = await bodyOf({}, { options: { cache: { mode: 'automatic', ttl: '1h' } } });
  assertEquals(automatic.cache_control, { type: 'ephemeral', ttl: '1h' });
  assertEquals(automatic.system, [
    { type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral', ttl: '1h' } },
  ]);
  const system = await bodyOf({}, { options: { cache: { mode: 'system' } } });
  assertEquals(system.cache_control, undefined);
  assertEquals(system.system, [
    { type: 'text', text: 'Be brief.', cache_control: { type: 'ephemeral' } },
  ]);
});

Deno.test('anthropicMessages counts cached and written tokens in input, and bills each at its rate', async () => {
  const usage = {
    input_tokens: 100,
    cache_read_input_tokens: 1000,
    cache_creation_input_tokens: 500,
    cache_creation: { ephemeral_5m_input_tokens: 200, ephemeral_1h_input_tokens: 300 },
    output_tokens: 1,
  };
  const { cache_creation: _split, ...last } = { ...usage, output_tokens: 10 };
  const { call } = setup(() =>
    sse([
      { type: 'message_start', message: { id: 'msg_1', model: MODEL, usage } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Hi' } },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' }, usage: last },
    ]),
  );
  const events = await complete(call, requestOf());
  const tokens = events.flatMap((event) => (event.type === 'tokens' ? [event.tokens] : [])).at(-1);
  assertEquals(
    [tokens?.input, tokens?.cached, tokens?.cacheWrite, tokens?.cacheWrite1h],
    [1600, 1000, 500, 300],
  );
  assertAlmostEquals(
    tokens?.cost?.usd ?? 0,
    (100 * 2 + 1000 * 0.1 + 200 * 2.5 + 300 * 4 + 10 * 10) / 1e6,
  );
});

Deno.test('anthropicMessages reads a whole reply', async () => {
  const { sent, call } = setup(() =>
    Response.json({
      type: 'message',
      id: 'msg_1',
      model: MODEL,
      content: [
        { type: 'text', text: 'Checking.' },
        { type: 'tool_use', id: 'toolu_1', name: 'weather', input: { city: 'Lisbon' } },
      ],
      stop_reason: 'tool_use',
      usage: { input_tokens: 5, output_tokens: 6 },
    }),
  );
  const events = await complete(call, requestOf({ stream: false, wireTools: [WEATHER] }));
  assertEquals(sent[0]?.body.stream, false);
  assertEquals(sent[0]?.body.tools, [
    {
      name: 'weather',
      description: 'Weather.',
      input_schema: { type: 'object' },
      eager_input_streaming: true,
    },
  ]);
  assertEquals(textOf(events, 'text'), 'Checking.');
  const calls = events.flatMap((event) => (event.type === 'tool_call' ? [event.call] : []));
  assertEquals(calls[0]?.arguments, { city: 'Lisbon' });
  assertEquals(doneOf(events).state?.replies[0]?.content.length, 2);
});

Deno.test('anthropicMessages runs no call from a reply cut short, and keeps none of it', async () => {
  for (const [reason, kind] of [
    ['max_tokens', 'length'],
    ['refusal', 'filtered'],
    ['schema_enforcement_failed', 'provider_error'],
    [undefined, 'stream_incomplete'],
  ] as const) {
    const cut = reason
      ? TOOLS_REPLY.replace('"stop_reason":"tool_use"', `"stop_reason":"${reason}"`)
      : TOOLS_REPLY.slice(0, TOOLS_REPLY.indexOf('event: message_delta'));
    const { call } = setup(() => streamed(cut));
    const events = await complete(call, requestOf({ wireTools: [WEATHER] }));
    assertEquals(
      events.some((event) => event.type === 'tool_call'),
      false,
    );
    assertEquals(doneOf(events).stop.kind, kind);
    assertEquals(doneOf(events).state, undefined);
  }
});

Deno.test('anthropicMessages asks for structured output with a schema the API takes', async () => {
  const structured = {
    jsonSchema: {
      type: 'object',
      properties: { score: { type: 'number', minimum: 0, maximum: 1 } },
      required: ['score'],
    },
  } as unknown as Request['structured'];
  const { sent, call } = setup(() =>
    sse([
      { type: 'message_start', message: { id: 'msg_1', model: MODEL } },
      {
        type: 'content_block_start',
        index: 0,
        content_block: { type: 'text', text: '{"score":0.5}' },
      },
      { type: 'message_delta', delta: { stop_reason: 'end_turn' } },
    ]),
  );
  const events = await complete(call, requestOf({ structured }));
  assertEquals(sent[0]?.body.output_config, {
    format: {
      type: 'json_schema',
      schema: {
        type: 'object',
        properties: { score: { type: 'number', description: '(minimum: 0, maximum: 1)' } },
        required: ['score'],
        additionalProperties: false,
      },
    },
  });
  const output = events.find((event) => event.type === 'structured');
  assertEquals(output?.type === 'structured' && output.structured, { score: 0.5 });
});

Deno.test('anthropicMessages sends images and PDFs, and names a file it cannot', async () => {
  const body = await bodyOf({
    input: [
      { type: 'image', mimeType: 'image/png', data: 'AAAA' },
      { type: 'document', mimeType: 'application/pdf', data: 'BBBB' },
      { type: 'document', mimeType: 'text/csv', data: btoa('a,b') },
      { type: 'text', text: 'Read these.' },
    ],
  });
  assertEquals((body.messages as { content: JsonObject[] }[])[0]?.content, [
    { type: 'image', source: { type: 'base64', media_type: 'image/png', data: 'AAAA' } },
    { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: 'BBBB' } },
    { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'a,b' } },
    { type: 'text', text: 'Read these.' },
  ]);
  const { call } = setup(() => {
    throw new Error('a file the API cannot read must not be sent');
  });
  const refused = await complete(
    call,
    requestOf({ input: [{ type: 'audio', mimeType: 'audio/wav', data: 'AAAA' }] }),
  );
  const error = refused.find((event) => event.type === 'error');
  assertEquals(error?.type === 'error' && [error.errorKind, error.refusedMedia], [
    'unsupported',
    ['audio/wav'],
  ]);
});

Deno.test('anthropicMessages sends JSON and code as text, and an image by its real type', async () => {
  const body = await bodyOf({
    input: [
      { type: 'image', mimeType: 'image/jpg', data: 'AAAA' },
      { type: 'document', mimeType: 'application/json', data: btoa('{"k":1}') },
      { type: 'document', mimeType: 'application/x-python', data: btoa('k = 1') },
      { type: 'image', mimeType: 'image/jpeg', data: 'iVBORw0KGgoAAAA=' },
    ],
  });
  assertEquals((body.messages as { content: JsonObject[] }[])[0]?.content, [
    { type: 'image', source: { type: 'base64', media_type: 'image/jpeg', data: 'AAAA' } },
    { type: 'document', source: { type: 'text', media_type: 'text/plain', data: '{"k":1}' } },
    { type: 'document', source: { type: 'text', media_type: 'text/plain', data: 'k = 1' } },
    {
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: 'iVBORw0KGgoAAAA=' },
    },
  ]);
});

Deno.test('anthropicMessages keeps the API’s words on an HTTP error', async () => {
  const { call } = setup(() =>
    Response.json(
      { type: 'error', error: { type: 'not_found_error', message: 'model: nope' } },
      { status: 404 },
    ),
  );
  const failure = failureOf(await complete(call, requestOf()));
  assertMatch(failure.message, /Messages HTTP 404: model: nope/);
});

Deno.test('anthropicMessages fails a stream whose row is an error', async () => {
  const { call } = setup(() =>
    sse([
      { type: 'message_start', message: { id: 'msg_1', model: MODEL } },
      { type: 'content_block_start', index: 0, content_block: { type: 'text', text: 'Hi' } },
      { type: 'error', error: { type: 'overloaded_error', message: 'Overloaded' } },
    ]),
  );
  const failure = failureOf(await complete(call, requestOf()));
  assertEquals(failure.kind, 'busy');
  assertEquals(failure.message, 'Overloaded');
});

const WHOLE_REPLY = {
  type: 'message',
  id: 'msg_2',
  model: MODEL,
  content: [{ type: 'text', text: '18 degrees.' }],
  stop_reason: 'end_turn',
  usage: { input_tokens: 5, output_tokens: 6 },
};

Deno.test('anthropicMessages keeps thinking when the next call does not stream', async () => {
  const { sent, call } = setup((count) =>
    count === 1 ? streamed(TOOLS_REPLY) : Response.json(WHOLE_REPLY),
  );
  const wireTools = [WEATHER];
  const first = await complete(call, requestOf({ wireTools }));
  await complete(
    call,
    requestOf({
      input: [],
      stream: false,
      wireTools,
      history: [ASKED, CALLED, RESULT] as Request['history'],
      state: doneOf(first).state,
    }),
  );
  assertEquals(sent[1]?.body.tools, sent[0]?.body.tools);
  assertEquals(
    replyBlocks(sent[1]?.body ?? {}).map((block) => block.type),
    ['thinking', 'tool_use'],
  );
});

Deno.test('anthropicMessages keeps two host call ids apart', async () => {
  const ids = ['call.1', 'call_1', 'call:1', 'hex_63616c6c2e31'];
  const [made] = CALLED.tool_calls;
  const body = await bodyOf({
    input: [],
    wireTools: [WEATHER],
    history: [
      ASKED,
      { ...CALLED, tool_calls: ids.map((id) => ({ ...made, id })) },
      ...ids.map((id) => ({ ...RESULT, tool_call_id: id })),
    ] as Request['history'],
  });
  const sent = replyBlocks(body).map((block) => String(block.id));
  assertEquals(new Set(sent).size, ids.length);
  assertEquals(sent[1], 'call_1');
  for (const id of sent) assertMatch(id, /^[A-Za-z0-9_-]+$/);
  const [, , results] = body.messages as { content: JsonObject[] }[];
  assertEquals(
    results?.content.map((block) => block.tool_use_id),
    sent,
  );
});

Deno.test('anthropicMessages sends a leading system message written in parts, and names a file in one', async () => {
  const rule = { type: 'text', text: 'RULE' };
  const history = (parts: JsonObject[]) => [{ role: 'system', parts }, ASKED] as Request['history'];
  const body = await bodyOf({ input: [], history: history([rule]) });
  assertEquals(JSON.stringify(body.system).includes('RULE'), true);
  await assertRejects(
    () =>
      bodyOf({
        input: [],
        history: history([rule, { type: 'image', mimeType: 'image/png', data: 'AAAA' }]),
      }),
    TheoremError,
    'image/png',
  );
});

Deno.test('anthropicMessages reports what the prompt cost when a stream is cut short', async () => {
  const { call } = setup(() =>
    streamed(TOOLS_REPLY.slice(0, TOOLS_REPLY.indexOf('event: message_delta'))),
  );
  const events = await complete(call, requestOf({ wireTools: [WEATHER] }));
  const [tokens, ...more] = events.flatMap((event) =>
    event.type === 'tokens' ? [event.tokens] : [],
  );
  assertEquals(more, []);
  assertEquals([tokens?.input, tokens?.estimated], [464, ['output']]);
  assertAlmostEquals(tokens?.cost?.usd ?? 0, (464 * 2) / 1e6);
  assertEquals(tokens?.cost?.partial, true);
});
