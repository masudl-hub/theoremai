import { assertEquals } from '@std/assert';
import {
  anthropicProvider,
  askUserTool,
  type CompactionSpec,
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
  compaction?: { type: string; instructions: string };
}
interface Reply {
  text?: string;
  calls?: [name: string, input: Block][];
}

const WAV = { mimeType: 'audio/wav', data: 'UklGRg==' };
const PNG = { mimeType: 'image/png', data: 'iVBORw0KGgoAAAA=' };

/** What each summary the API wrote stands for, by its signature. */
const summarized = new Map<unknown, Body['messages']>();

/** The messages a body stands for: a summary the API wrote is the messages it was written from. */
function meant(messages: Body['messages']): Body['messages'] {
  return messages.flatMap((message) => {
    const from = summarized.get(message.content[0]?.signature);
    if (!from) return [message];
    // why: the API joins a closing tool result to the next question, so no thinking after it fits.
    return from.at(-1)?.role === 'user' ? [...from, { role: 'joined', content: [] }] : from;
  });
}

/** A signature as the API's holds: good only behind the same system, tools and messages. */
async function signatureOf(body: Body, before: number): Promise<string> {
  const { model, system, tools, messages } = body;
  const seen = keySorted({ model, system, tools, messages: meant(messages.slice(0, before)) });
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
      if (block.type === 'compaction' && !summarized.has(block.signature)) return 'not a summary';
      if (block.type === 'thinking' && block.signature !== (await signatureOf(body, index)))
        return `messages.${index}: thinking is not behind what it was written after`;
    }
  }
  return undefined;
}

/** The API's own summary: one signed block, whole as it opens. */
function summaryRows(body: Body, id: number): Block[] {
  const signature = `summary-${id}-${crypto.randomUUID()}`;
  summarized.set(signature, meant(body.messages));
  const content_block = {
    type: 'compaction',
    content: 'So far.',
    encrypted_content: null,
    signature,
  };
  const iterations = [{ type: 'compaction', input_tokens: 90, output_tokens: 7 }];
  return [
    { type: 'message_start', message: { id: `msg_${id}`, model: body.model, usage: {} } },
    { type: 'content_block_start', index: 0, content_block },
    { type: 'content_block_stop', index: 0 },
    { type: 'message_delta', delta: { stop_reason: 'compaction' }, usage: { iterations } },
    { type: 'message_stop' },
  ];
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
function chat(
  replies: Reply[],
  outputs?: { structured: string },
  compaction?: Pick<CompactionSpec, 'timing' | 'previousExchanges'> & { refused?: true },
) {
  const now = { compact: false };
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
  scope.tools.register({
    ...media,
    type: 'function',
    name: 'glance',
    description: 'Looks once.',
    keepsMedia: false,
    handler: () => ({ line: 'Seen.', parts: [{ type: 'image', ...PNG }] }),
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
      models: {
        main: {
          ...provider.model('anthropicMessages', 'claude-haiku-5-5'),
          ...(compaction
            ? {
                compaction: {
                  timing: compaction.timing,
                  previousExchanges: compaction.previousExchanges,
                  maxTokens: 100_000,
                  compactAt: 0.5,
                  trigger: () => now.compact,
                },
              }
            : {}),
        },
      },
      inputs: {
        text: true,
        attachments: { accept: ['image/*', 'application/javascript'] },
        voice: { accept: ['audio/wav'] },
        maxFiles: 2,
        maxBytes: 1_000,
        maxTurnBytes: 2_000,
      },
      tools: { allow: ['weather', 'ask_user', 'film', 'record', 'glance'] },
      ...(outputs ? { outputs } : {}),
      maxSteps: 4,
      turnBehaviour: {
        resumption: { autoContinue: ['provider_error'], partialReply: 'retract' },
      },
    }),
  );
  const bodies: Body[] = [];
  const summaries: Body[] = [];
  let answered = 0;
  const send: typeof fetch = async (_input, init) => {
    const body: Body = JSON.parse(String(init?.body));
    const beta = new Headers(init?.headers).get('anthropic-beta');
    const summary =
      body.compaction ?? body.messages.some(({ content }) => content[0]?.type === 'compaction');
    const refusal =
      summary && beta !== 'compact-2026-09-04'
        ? 'compaction needs its beta'
        : body.compaction && compaction?.refused
          ? 'no summary today'
          : await refusalOf(body);
    if (refusal)
      return Response.json(
        { type: 'error', error: { type: 'invalid_request_error', message: refusal } },
        { status: 400 },
      );
    const id = bodies.length + summaries.length;
    const rows = body.compaction
      ? summaryRows(body, id)
      : await replyRows(body, replies[answered++] ?? { text: 'Ok.' }, id);
    (body.compaction ? summaries : bodies).push(body);
    return new Response(rows.map((row) => `data: ${JSON.stringify(row)}\n\n`).join(''), {
      headers: { 'content-type': 'text/event-stream' },
    });
  };
  let history: TurnHistoryMessage[] = [];
  let providerState: ProviderCheckpoint | undefined;
  const host = { fetch: send, vault: { anthropic: 'fixture-key' } };
  const say = async (
    text: string,
    files: UserTurnHistoryMedia & Pick<TurnInput, 'context'> = {},
  ): Promise<TurnEvent[]> => {
    const events = await Array.fromAsync(
      scope.runTurn({ profile: 'worker', input: { text, ...files, history }, providerState }, host),
    );
    const compacted = events.find((event) => event.type === 'compaction');
    const base = compacted?.type === 'compaction' ? compacted.history : history;
    history = appendAssistantEventsToHistory(
      appendUserDraftToHistory(base, { text }, files),
      events,
    );
    const done = events.findLast((event) => event.type === 'done');
    providerState = done?.type === 'done' ? done.providerState : undefined;
    const due = done?.type === 'done' ? done.compaction : undefined;
    if (due) {
      const result = await scope.compactHistory(
        {
          profile: 'worker',
          history: due.history,
          following: history.slice(due.history.length),
          tokens: due.tokens,
          providerState,
        },
        host,
      );
      history = result?.history ?? history;
      providerState = result?.providerState ?? providerState;
    }
    return events;
  };
  const edit = (change: (history: TurnHistoryMessage[]) => TurnHistoryMessage[]) => {
    history = change(history);
  };
  /** A turn that compacts. */
  const compact = async (text: string) => {
    now.compact = true;
    const events = await say(text);
    now.compact = false;
    return events;
  };
  return { bodies, summaries, say, edit, compact };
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

function warningsOf(events: TurnEvent[]): string[] {
  return events.flatMap((event) =>
    event.type === 'provider_warning' ? [event.warning.reason] : [],
  );
}

Deno.test('Claude keeps the thinking before an edited message, and what it thinks after', async () => {
  const { bodies, say, edit } = chat([]);
  for (const text of ['One.', 'Two.', 'Three.']) await say(text);
  edit((history) => history.with(2, { role: 'user', content: 'Two, edited.' }));
  const edited = await say('Four.');
  assertEquals(warningsOf(edited), ['history_changed']);
  assertEquals(thinkingOf(bodies), [1, 3]);
  assertEquals(warningsOf(await say('Five.')), []);
  assertEquals(thinkingOf(bodies), [2, 4]);
});

Deno.test('Claude keeps its thinking when a host cuts the end off the history', async () => {
  const { bodies, say, edit } = chat([]);
  for (const text of ['One.', 'Two.', 'Three.']) await say(text);
  edit((history) => history.slice(0, 4));
  assertEquals(warningsOf(await say('Three again.')), []);
  assertEquals(thinkingOf(bodies), [2, 2]);
});

Deno.test('Claude keeps the thinking before a file its tool does not keep', async () => {
  const { bodies, say } = chat([{ text: 'Hi.' }, { calls: [['glance', {}]] }, { text: 'Red.' }]);
  const turns = [await say('Hi.'), await say('Look.'), await say('Sure?'), await say('Bye.')];
  assertEquals(stopsOf(turns), ['completed', 'completed', 'completed', 'completed']);
  // The reply that read the picture is the one without: hi, the call, and `Sure?` keep theirs.
  assertEquals(thinkingOf(bodies), [3, 4]);
});

for (const timing of ['before', 'after'] as const) {
  Deno.test(`Claude keeps the kept turns' thinking when it compacts ${timing} a turn, twice`, async () => {
    const { bodies, summaries, say, compact } = chat(
      [{ text: 'A.' }, { calls: [['weather', { city: 'Oslo' }]] }, { text: 'Four.' }],
      undefined,
      { timing, previousExchanges: 1 },
    );
    await say('One.');
    await say('Oslo?');
    await say('Three.');
    assertEquals(warningsOf(await compact('Four.')), []);
    assertEquals(summaries.length, 1);
    await say('Five.');
    const [kept, replies] = thinkingOf(bodies);
    // The summary is the one reply with no thinking of its own.
    assertEquals([kept, replies], [2, 3]);
    assertEquals(warningsOf(await compact('Six.')), []);
    assertEquals(summaries.length, 2);
    assertEquals(warningsOf(await say('Seven.')), []);
    assertEquals(thinkingOf(bodies), [2, 3]);
    const instructions = summaries[0]?.compaction?.instructions ?? '';
    assertEquals(instructions.endsWith('Call no tools, and reply with the summary only.'), true);
    assertEquals(summaries[0]?.tools, bodies[0]?.tools);
  });
}

Deno.test('Claude compacts after answers given through the answer tool, and thinks on', async () => {
  const answer: Reply = { calls: [['final_answer', { degrees: 4 }]] };
  const { bodies, summaries, say, compact } = chat(
    [answer, answer, answer, answer, answer],
    { structured: 'degrees' },
    { timing: 'before', previousExchanges: 1 },
  );
  await say('One.');
  await say('Two.');
  assertEquals(stopsOf([await compact('Three.'), await say('Four.')]), ['completed', 'completed']);
  assertEquals(summaries.length, 1);
  assertEquals(thinkingOf(bodies), [1, 3]);
});

Deno.test('the agent writes the summary when Claude refuses to', async () => {
  const { bodies, summaries, say, compact } = chat([], undefined, {
    timing: 'before',
    previousExchanges: 1,
    refused: true,
  });
  await say('One.');
  await say('Two.');
  const events = await compact('Three.');
  const compacted = events.find((event) => event.type === 'compaction');
  assertEquals(compacted?.type === 'compaction' && compacted.outcome, 'compacted');
  assertEquals(compacted?.type === 'compaction' && compacted.providerState, undefined);
  assertEquals(summaries.length, 0);
  assertEquals(stopsOf([events, await say('Four.')]), ['completed', 'completed']);
  assertEquals(thinkingOf(bodies), [1, 3]);
});
