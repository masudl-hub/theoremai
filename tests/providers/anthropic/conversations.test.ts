import { assertEquals } from '@std/assert';
import {
  anthropicProvider,
  askUserTool,
  type CompactionSpec,
  createKernelScope,
  defineProfile,
  type ProviderCheckpoint,
  type TraceRecord,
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
import { type Reply, strictAnthropic, thinkingOf } from '../../fixtures/anthropic-api.ts';
import { catalogedSink, catalogGate } from '../../fixtures/trace-catalog.ts';

const WAV = { mimeType: 'audio/wav', data: 'UklGRg==' };
const PNG = { mimeType: 'image/png', data: 'iVBORw0KGgoAAAA=' };

/** A host that keeps its own history and the checkpoint, against an API that checks each body. */
function chat(
  replies: Reply[],
  outputs?: { structured: string },
  compaction?: Pick<CompactionSpec, 'timing' | 'previousExchanges'> & {
    fails?: 'refused' | 'tool_use';
  },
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
  const { bodies, summaries, send } = strictAnthropic(replies, compaction?.fails);
  const records: TraceRecord[] = [];
  let history: TurnHistoryMessage[] = [];
  let providerState: ProviderCheckpoint | undefined;
  const host = { fetch: send, vault: { anthropic: 'fixture-key' } };
  const say = async (
    text: string,
    files: UserTurnHistoryMedia & Pick<TurnInput, 'context'> = {},
  ): Promise<TurnEvent[]> => {
    const events = await Array.fromAsync(
      scope.runTurn(
        { profile: 'worker', input: { text, ...files, history }, providerState },
        host,
        catalogedSink(records),
      ),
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
  return { bodies, summaries, records, say, edit, compact };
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

// why: The turn that compacts is kept after its reply. Before one, nothing is, so no thinking is at risk.
for (const [timing, written] of [
  ['before', 0],
  ['after', 1],
] as const) {
  Deno.test(`a summary of the whole history, ${timing} a turn, loses no later thinking`, async () => {
    const { bodies, summaries, say, compact } = chat([], undefined, {
      timing,
      previousExchanges: 0,
    });
    const turns = [await say('One.'), await say('Two.'), await compact('Three.')];
    turns.push(await say('Four.'), await say('Five.'));
    assertEquals(stopsOf(turns), Array(5).fill('completed'));
    assertEquals(summaries.length, written);
    assertEquals(thinkingOf(bodies), [2, 3]);
  });
}

catalogGate();
