import { assertEquals } from '@std/assert';
import {
  anthropicProvider,
  askUserQuestionTool,
  type CompactionResult,
  type CompactionSpec,
  compactedTurn,
  createKernelScope,
  defineProfile,
  type ProviderCheckpoint,
  type TraceRecord,
  type TurnEvent,
  type TurnHistoryMessage,
  type TurnInput,
  type TurnRequest,
  z,
} from '../../../mod.ts';
import { labelText } from '../../../src/guardrails/labels.ts';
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
  lastStep?: number,
  toolFailures?: number,
) {
  const now: { compact: boolean; system?: string; summarySystem?: string } = { compact: false };
  const scope = createKernelScope();
  const provider = scope.providers.register(anthropicProvider, { keySlot: 'anthropic' });
  scope.tools.register(askUserQuestionTool());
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
                  writer: 'provider',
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
      tools: {
        allow: ['weather', 'ask_user_question', 'film', 'record', 'glance'],
        ...(toolFailures ? { loopGuard: { toolFailures } } : {}),
      },
      ...(outputs ? { outputs } : {}),
      maxSteps: lastStep ?? 4,
      turnBehaviour: {
        ...(lastStep ? { atStepLimit: 'answer' as const } : {}),
        resumption: { autoContinue: ['provider_error'], partialReply: 'retract' },
      },
    }),
  );
  const { bodies, summaries, send } = strictAnthropic(replies, compaction?.fails);
  const records: TraceRecord[] = [];
  const compactions: (CompactionResult | undefined)[] = [];
  let history: TurnHistoryMessage[] = [];
  let providerState: ProviderCheckpoint | undefined;
  const host = { fetch: send, vault: { anthropic: 'fixture-key' } };
  const say = async (
    text: string,
    files: UserTurnHistoryMedia & Pick<TurnInput, 'context'> = {},
  ): Promise<TurnEvent[]> => {
    const turn: TurnRequest = {
      profile: 'worker',
      input: { text, ...files, history },
      providerState,
      system: now.system,
    };
    const events = await Array.fromAsync(scope.runTurn(turn, host, catalogedSink(records)));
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
          ...compactedTurn(turn),
          ...(now.summarySystem ? { system: now.summarySystem } : {}),
          profile: 'worker',
          history: due.history,
          following: history.slice(due.history.length),
          tokens: due.tokens,
          providerState,
        },
        host,
        catalogedSink(records),
      );
      compactions.push(result);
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
  return { now, bodies, summaries, records, compactions, say, edit, compact };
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

Deno.test('Claude asks the person with a card of questions, and their answer is the next message', async () => {
  const card = {
    title: 'Colour',
    questions: [
      {
        id: 'colour',
        kind: 'select',
        label: 'Which?',
        options: [
          { id: 'red', label: 'Red' },
          { id: 'blue', label: 'Blue' },
        ],
      },
    ],
  };
  const { bodies, say } = chat([
    { calls: [['ask_user_question', card]] },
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

for (const structured of [false, true]) {
  Deno.test(`Claude is told its last step is the last, and keeps its thinking after it, structured ${structured}`, async () => {
    const answer = (degrees: number): Reply =>
      structured
        ? { calls: [['final_answer', { degrees }]] }
        : { text: `${degrees} degrees. I did not look at Rome.` };
    const { bodies, say } = chat(
      [{ calls: [['weather', { city: 'Oslo' }]] }, answer(4), answer(8), answer(16)],
      structured ? { structured: 'degrees' } : undefined,
      undefined,
      2,
    );
    const turns = [await say('Oslo, then Rome?'), await say('Double it.'), await say('Again.')];
    assertEquals(stopsOf(turns), ['completed', 'completed', 'completed']);
    assertEquals(turns.flatMap(warningsOf), []);
    const note = labelText('turn.last_step');
    const notes = bodies.map((body) => JSON.stringify(body.messages).split(note).length - 1);
    assertEquals(notes, [0, 1, 1, 1]);
    assertEquals(bodies[1]?.messages.at(-1)?.content.at(-1), { type: 'text', text: note });
    assertEquals(bodies[2]?.messages.slice(0, 3), bodies[1]?.messages);
    assertEquals(bodies[1]?.tools, bodies[0]?.tools);
    assertEquals(thinkingOf(bodies), [3, 3]);
  });
}

Deno.test('Claude keeps its thinking behind a summary of a turn that answered on its last step', async () => {
  const { bodies, summaries, say, compact } = chat(
    [{ calls: [['weather', { city: 'Oslo' }]] }, { text: 'Oslo: 4.' }, { text: '8.' }],
    undefined,
    { timing: 'before', previousExchanges: 1 },
    2,
  );
  await say('Hello.');
  await say('Oslo, then Rome?');
  const turn = await compact('Double it.');
  assertEquals(stopsOf([turn]), ['completed']);
  assertEquals(warningsOf(turn), []);
  assertEquals(summaries.length, 1);
  const [kept, replies] = thinkingOf(bodies);
  assertEquals(kept, replies - 1);
});

for (const structured of [false, true]) {
  Deno.test(`Claude keeps its thinking when the loop guard closes a tool, structured ${structured}`, async () => {
    const { bodies, say } = chat(
      [
        { calls: [['weather', { city: 'Atlantis' }]] },
        { calls: [['weather', { city: 'Oslo' }]] },
        structured ? { calls: [['final_answer', { degrees: 4 }]] } : { text: 'I could not look.' },
      ],
      structured ? { structured: 'degrees' } : undefined,
      undefined,
      undefined,
      1,
    );
    const events = await say('Atlantis?');
    assertEquals(stopsOf([events]), ['completed']);
    assertEquals(warningsOf(events), []);
    const refused = events.flatMap((event) =>
      event.type === 'tool' && event.tool.phase === 'error' ? [event.tool.failure?.code] : [],
    );
    assertEquals(refused.at(-1), 'tool_failing');
    assertEquals(refused.length, 2);
    assertEquals(bodies[1]?.tools, bodies[0]?.tools);
    assertEquals(bodies[2]?.tools, bodies[0]?.tools);
    assertEquals('tool_choice' in (bodies[1] ?? {}), false);
    assertEquals(thinkingOf(bodies), [2, 2]);
  });
}

Deno.test('a call Claude makes on its last step to a tool taken away never runs', async () => {
  const { bodies, say } = chat(
    [
      { calls: [['weather', { city: 'Oslo' }]] },
      { text: 'Now Rome.', calls: [['weather', { city: 'Rome' }]] },
    ],
    { structured: 'degrees' },
    undefined,
    2,
  );
  const events = await say('Oslo, then Rome?');
  assertEquals(stopsOf([events]), ['step_limit']);
  assertEquals(bodies.length, 2);
  const ran = events.flatMap((event) =>
    event.type === 'tool' && event.tool.phase === 'complete' ? [event.tool.output] : [],
  );
  assertEquals(ran, [{ result: 'Oslo: 4 degrees' }]);
  const refused = events.flatMap((event) =>
    event.type === 'tool' && event.tool.phase === 'error' ? [event.tool.failure?.code] : [],
  );
  assertEquals(refused, ['not_offered']);
  await say('And now?');
  assertEquals(bodies.length, 3, 'the API refused what the turn left behind');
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

Deno.test('a turn whose system text changed says once that the thinking before it is left out', async () => {
  const { now, bodies, say } = chat([]);
  await say('One.');
  assertEquals(warningsOf(await say('Two.')), []);
  now.system = 'Be long.';
  const changed = await say('Three.');
  assertEquals(stopsOf([changed]), ['completed']);
  assertEquals(warningsOf(changed), ['prompt_changed']);
  assertEquals(thinkingOf(bodies), [0, 2]);
  assertEquals(warningsOf(await say('Four.')), []);
  assertEquals(thinkingOf(bodies), [1, 3]);
});

Deno.test('a summary written behind another system text says that the thinking after it is lost', async () => {
  for (const [summarySystem, reason] of [
    [undefined, undefined],
    ['Be long.', 'prompt_changed'],
  ] as const) {
    const { now, summaries, records, compactions, say, compact } = chat([], undefined, {
      timing: 'after',
      previousExchanges: 1,
    });
    now.summarySystem = summarySystem;
    await say('One.');
    await say('Two.');
    await compact('Three.');
    assertEquals(summaries.length, 1);
    assertEquals(compactions[0]?.providerWarning?.reason, reason);
    const traced = records
      .flatMap((record) => record.spans)
      .flatMap((span) => span.events)
      .findLast((event) => event.name === 'theorem.compaction');
    assertEquals(traced?.attributes?.provider_state_rebuilt, reason);
    assertEquals(stopsOf([await say('Four.')]), ['completed']);
  }
});

Deno.test('a compaction before a turn tells of the lost thinking on its own event, and the turn not again', async () => {
  const { now, summaries, say, compact } = chat([], undefined, {
    timing: 'before',
    previousExchanges: 1,
  });
  await say('One.');
  await say('Two.');
  now.system = 'Be long.';
  const turn = await compact('Three.');
  assertEquals(summaries.length, 1);
  const compacted = turn.find((event) => event.type === 'compaction');
  assertEquals(
    compacted?.type === 'compaction' ? compacted.providerWarning?.reason : undefined,
    'prompt_changed',
  );
  assertEquals(warningsOf(turn), []);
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
    assertEquals(thinkingOf(bodies), timing === 'before' ? [2, 3] : [3, 4]);
    const compacted = turns[2]?.find((event) => event.type === 'compaction');
    assertEquals(
      compacted?.type === 'compaction' ? compacted.providerFailure : undefined,
      timing === 'before' ? { notAsked: true } : undefined,
    );
  });
}

Deno.test('Claude keeps the thinking of a turn that stopped at its step limit', async () => {
  const oslo: Reply = { calls: [['weather', { city: 'Oslo' }]] };
  const { bodies, say } = chat([oslo, oslo, oslo, oslo, { text: 'Four degrees.' }]);
  const turns = [await say('Oslo, again and again.'), await say('Go on.')];
  assertEquals(stopsOf(turns), ['step_limit', 'completed']);
  assertEquals(thinkingOf(bodies), [4, 4]);
});

catalogGate();
