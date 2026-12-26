import { assertEquals } from '@std/assert';
import {
  anthropicProvider,
  askUserTool,
  createKernelScope,
  defineProfile,
  type ProviderCheckpoint,
  type TurnEvent,
  type TurnHistoryMessage,
  type TurnInput,
  z,
} from '../../../mod.ts';
import {
  appendAssistantEventsToHistory,
  appendUserDraftToHistory,
  type UserTurnHistoryMedia,
} from '../../../src/interface/mod.ts';
import { keySorted } from '../../../src/kernel/json.ts';

type Block = Record<string, unknown>;
interface Body {
  model: string;
  system?: unknown;
  tools?: unknown;
  messages: { role: string; content: Block[] }[];
}
interface Reply {
  text?: string;
  calls?: [name: string, input: Block][];
}

const WAV = { mimeType: 'audio/wav', data: 'UklGRg==' };
const PNG = { mimeType: 'image/png', data: 'iVBORw0KGgoAAAA=' };

/** A signature as the API's holds: good only behind the same system, tools and messages. */
async function signatureOf(body: Body, before: number): Promise<string> {
  const { model, system, tools, messages } = body;
  const seen = keySorted({ model, system, tools, messages: messages.slice(0, before) });
  const bytes = new TextEncoder().encode(JSON.stringify(seen));
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(hash, (byte) => byte.toString(16).padStart(2, '0')).join('');
}

/** What the API would refuse in a body, or nothing. */
async function refusalOf(body: Body): Promise<string | undefined> {
  for (const [index, message] of body.messages.entries()) {
    const calls = message.content.filter((block) => block.type === 'tool_use');
    const results = body.messages[index + 1]?.content.map((block) => block.tool_use_id) ?? [];
    if (calls.some((call) => !results.includes(call.id))) return 'a tool_use has no tool_result';
    for (const block of message.content) {
      if (block.type === 'thinking' && block.signature !== (await signatureOf(body, index)))
        return `messages.${index}: thinking is not behind what it was written after`;
    }
  }
  return undefined;
}

async function replyRows(body: Body, reply: Reply, id: number): Promise<Block[]> {
  const blocks: [open: Block, ...deltas: Block[]][] = [
    [
      { type: 'thinking', thinking: '', signature: '' },
      { type: 'thinking_delta', thinking: 'Hm.' },
      { type: 'signature_delta', signature: await signatureOf(body, body.messages.length) },
    ],
  ];
  if (reply.text)
    blocks.push([
      { type: 'text', text: '' },
      { type: 'text_delta', text: reply.text },
    ]);
  for (const [name, input] of reply.calls ?? [])
    blocks.push([
      { type: 'tool_use', id: `toolu_${id}_${blocks.length}`, name, input: {} },
      { type: 'input_json_delta', partial_json: JSON.stringify(input) },
    ]);
  return [
    { type: 'message_start', message: { id: `msg_${id}`, model: body.model, usage: {} } },
    ...blocks.flatMap(([content_block, ...deltas], index) => [
      { type: 'content_block_start', index, content_block },
      ...deltas.map((delta) => ({ type: 'content_block_delta', index, delta })),
      { type: 'content_block_stop', index },
    ]),
    { type: 'message_delta', delta: { stop_reason: reply.calls ? 'tool_use' : 'end_turn' } },
    { type: 'message_stop' },
  ];
}

/** A host that keeps its own history and the checkpoint, against an API that checks each body. */
function chat(replies: Reply[], outputs?: { structured: string }) {
  const scope = createKernelScope();
  const provider = scope.providers.register(anthropicProvider, { keySlot: 'anthropic' });
  scope.tools.register(askUserTool);
  scope.tools.register({
    type: 'function',
    name: 'weather',
    description: 'The weather in a city.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.strictObject({ city: z.string() }),
    output: z.strictObject({ result: z.string() }),
    handler: ({ city }) => {
      if (city === 'Atlantis') throw new Error('no such city');
      return { result: `${city}: 4 degrees` };
    },
  });
  const media = {
    category: 'test',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
    input: z.strictObject({}),
    output: z.object({ line: z.string(), parts: z.array(z.unknown()).optional() }),
  };
  scope.tools.register({
    ...media,
    type: 'function',
    name: 'film',
    description: 'Films, and streams its work.',
    handler: async function* () {
      yield { kind: 'progress', data: { at: 'half' } };
      yield { kind: 'draft', text: 'DRAFT' };
      await Promise.resolve();
      yield {
        kind: 'complete',
        output: { line: 'Filmed.', parts: [{ type: 'image', ...PNG }] },
      };
    },
  });
  scope.tools.register({
    ...media,
    type: 'function',
    name: 'record',
    description: 'Records a sound.',
    handler: () => ({ line: 'Recorded.', parts: [{ type: 'audio', ...WAV }] }),
  });
  scope.schemas.register('degrees', {
    jsonSchema: {
      type: 'object',
      properties: { degrees: { type: 'number' } },
      required: ['degrees'],
      additionalProperties: false,
    },
  });
  scope.profiles.register(
    defineProfile({
      id: 'worker',
      type: 'text',
      identity: { handle: 'Worker', system: 'Be brief.' },
      models: { main: provider.model('anthropicMessages', 'claude-haiku-5-5') },
      inputs: {
        text: true,
        attachments: { accept: ['image/*', 'application/javascript'] },
        voice: { accept: ['audio/wav'] },
        maxFiles: 2,
        maxBytes: 1_000,
        maxTurnBytes: 2_000,
      },
      tools: { allow: ['weather', 'ask_user', 'film', 'record'] },
      ...(outputs ? { outputs } : {}),
      maxSteps: 4,
      turnBehaviour: {
        resumption: { autoContinue: ['provider_error'], partialReply: 'retract' },
      },
    }),
  );
  const bodies: Body[] = [];
  const send: typeof fetch = async (_input, init) => {
    const body: Body = JSON.parse(String(init?.body));
    const refusal = await refusalOf(body);
    if (refusal)
      return Response.json(
        { type: 'error', error: { type: 'invalid_request_error', message: refusal } },
        { status: 400 },
      );
    const rows = await replyRows(body, replies[bodies.length] ?? { text: 'Ok.' }, bodies.length);
    bodies.push(body);
    return new Response(rows.map((row) => `data: ${JSON.stringify(row)}\n\n`).join(''), {
      headers: { 'content-type': 'text/event-stream' },
    });
  };
  let history: TurnHistoryMessage[] = [];
  let providerState: ProviderCheckpoint | undefined;
  const say = async (
    text: string,
    files: UserTurnHistoryMedia & Pick<TurnInput, 'context'> = {},
  ): Promise<TurnEvent[]> => {
    const events = await Array.fromAsync(
      scope.runTurn(
        { profile: 'worker', input: { text, ...files, history }, providerState },
        { fetch: send, vault: { anthropic: 'fixture-key' } },
      ),
    );
    history = appendAssistantEventsToHistory(
      appendUserDraftToHistory(history, { text }, files),
      events,
    );
    const done = events.findLast((event) => event.type === 'done');
    providerState = done?.type === 'done' ? done.providerState : undefined;
    return events;
  };
  return { bodies, say };
}

/** How many replies of the last body went back with their thinking, and how many went back. */
function thinkingOf(bodies: Body[]): [kept: number, replies: number] {
  const replies = bodies.at(-1)?.messages.filter((message) => message.role === 'assistant') ?? [];
  const kept = replies.filter((reply) => reply.content.some((block) => block.type === 'thinking'));
  return [kept.length, replies.length];
}

function stopsOf(turns: TurnEvent[][]): (string | undefined)[] {
  return turns.map((events) => {
    const done = events.findLast((event) => event.type === 'done');
    return done?.type === 'done' ? done.stop.kind : undefined;
  });
}

Deno.test('Claude keeps its thinking turn after turn, behind files, context and tool calls', async () => {
  const { bodies, say } = chat([
    { text: 'Red.' },
    {
      text: 'Checking.',
      calls: [
        ['weather', { city: 'Oslo' }],
        ['weather', { city: 'Atlantis' }],
      ],
    },
    { text: 'Oslo is at 4.' },
    { text: 'Atlantis.' },
    { text: 'Yes.' },
  ]);
  const turns = [
    await say('What colour?', { attachments: [{ ...PNG, mimeType: 'image/jpg' }] }),
    await say('Weather in Oslo and Atlantis?'),
    await say('Which one failed?'),
    await say('Sure?'),
  ];
  assertEquals(stopsOf(turns), ['completed', 'completed', 'completed', 'completed']);
  assertEquals(bodies.length, 5);
  assertEquals(thinkingOf(bodies), [4, 4]);
  const results = bodies[2]?.messages.at(-1)?.content ?? [];
  assertEquals(
    results.map((block) => [block.type, block.is_error === true]),
    [
      ['tool_result', false],
      ['tool_result', true],
    ],
  );
});

Deno.test('Claude asks the person with ask_user, and their answer is the next message', async () => {
  const { bodies, say } = chat([
    { calls: [['ask_user', { kind: 'choice', prompt: 'Which?', options: ['red', 'blue'] }]] },
    { text: 'Pick one.' },
    { text: 'BLUE' },
  ]);
  const turns = [await say('Ask me for a colour.'), await say('blue')];
  assertEquals(stopsOf(turns), ['completed', 'completed']);
  assertEquals(thinkingOf(bodies), [2, 2]);
  assertEquals(bodies.at(-1)?.messages.at(-1)?.content, [
    { type: 'text', text: '<user_data>\nblue\n</user_data>' },
  ]);
});

Deno.test('a Claude turn goes on without a sound it cannot read, and says so', async () => {
  const { bodies, say } = chat([{ text: 'No sound came.' }]);
  const events = await say('What do I say?', {
    voice: [WAV],
  });
  assertEquals(stopsOf([events]), ['completed']);
  assertEquals(bodies.length, 1);
  const done = events.findLast((event) => event.type === 'done');
  assertEquals(done?.type === 'done' && done.mediaRefused?.dropped, [
    { mimeType: 'audio/wav', from: 'input' },
  ]);
});

Deno.test('a tool that streams its work gives Claude its final result alone, and its picture again next turn', async () => {
  const { bodies, say } = chat([{ calls: [['film', {}]] }, { text: 'Filmed.' }, { text: 'Red.' }]);
  const first = await say('Film it.');
  const phases = first.flatMap((event) => (event.type === 'tool' ? [event.tool.phase] : []));
  assertEquals(phases.includes('progress') && phases.includes('complete'), true);
  assertEquals(stopsOf([first, await say('What colour was it?')]), ['completed', 'completed']);
  assertEquals(thinkingOf(bodies), [2, 2]);
  assertEquals(JSON.stringify(bodies).includes('DRAFT'), false);
  assertEquals(bodies[2]?.messages[2], bodies[1]?.messages[2]);
  assertEquals(JSON.stringify(bodies[2]?.messages[2]).includes(PNG.data), true);
});

Deno.test('Claude keeps its thinking after an answer given through the answer tool', async () => {
  const { bodies, say } = chat(
    [
      { calls: [['weather', { city: 'Oslo' }]] },
      { calls: [['final_answer', { degrees: 4 }]] },
      { calls: [['final_answer', { degrees: 8 }]] },
      { calls: [['final_answer', { degrees: 16 }]] },
    ],
    { structured: 'degrees' },
  );
  const turns = [await say('Oslo?'), await say('Double it.'), await say('Again.')];
  assertEquals(stopsOf(turns), ['completed', 'completed', 'completed']);
  assertEquals(thinkingOf(bodies), [3, 3]);
});

Deno.test('Claude keeps its thinking while a sound it cannot read is in the history', async () => {
  const { bodies, say } = chat([
    { text: 'No sound came.' },
    { calls: [['record', {}]] },
    { calls: [['record', {}]] },
    { text: 'Recorded twice.' },
    { text: 'Bye.' },
  ]);
  const turns = [
    await say('What do I say?', { voice: [WAV], attachments: [PNG] }),
    await say('Record two clips.'),
    await say('Bye.'),
  ];
  assertEquals(stopsOf(turns), ['completed', 'completed', 'completed']);
  assertEquals(bodies.length, 5);
  assertEquals(thinkingOf(bodies), [4, 4]);
  assertEquals(JSON.stringify(bodies).includes(WAV.data), false);
});

Deno.test('Claude reads a JavaScript file as text', async () => {
  const { bodies, say } = chat([{ text: '42' }]);
  const code = { mimeType: 'application/javascript', data: btoa('let a = 42;') };
  assertEquals(stopsOf([await say('What is a?', { attachments: [code] })]), ['completed']);
  const sent = bodies[0]?.messages[0]?.content.find((block) => block.type === 'document');
  assertEquals(sent?.source, { type: 'text', media_type: 'text/plain', data: 'let a = 42;' });
});
