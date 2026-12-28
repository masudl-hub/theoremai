import { assert, assertEquals } from '@std/assert';
import {
  anthropicProvider,
  type CompactionResult,
  compactHistory,
  defaultKernelScope,
  type ProfileDefinition,
  z,
} from '../../mod.ts';
import {
  createMemoryConversationStore,
  createMemorySessionStore,
  createTheoremConversationCore,
  type ReplyCompaction,
  type ReplyLine,
  type TheoremConversationCoreOptions,
} from '../../web/src/server/mod.ts';
import { strictAnthropic, thinkingOf } from '../fixtures/anthropic-api.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const now = { compact: false };
const claude = defaultKernelScope.providers.register(anthropicProvider, { keySlot: 'anthropic' });

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'web-compaction',
  identity: { handle: 'helper', system: 'You help.' },
  models: {
    main: {
      ...claude.model('anthropicMessages', 'claude-haiku-5-5'),
      compaction: {
        timing: 'after',
        writer: 'provider',
        previousExchanges: 1,
        maxTokens: 100_000,
        compactAt: 0.5,
        trigger: () => now.compact,
      },
    },
  },
  tools: { allow: [] },
  inputs: { text: true },
};

/** A chat the core keeps, against an API that checks each body. */
function chat(options: Partial<TheoremConversationCoreOptions> = {}, fails?: 'refused') {
  const api = strictAnthropic([], fails);
  const core = createTheoremConversationCore({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => ({ fetch: api.send, vault: { anthropic: 'fixture-key' } }),
    conversationStore: createMemoryConversationStore(),
    sessionStore: createMemorySessionStore(),
    ...options,
  });
  let ref: string | undefined;
  /** Sends a message, and answers with how its reply stopped. */
  const say = async (text: string, compact = false, effort?: string) => {
    now.compact = compact;
    const lines: ReplyLine[] = [];
    const reply = await core.message(
      { sessionId: 'person-1', signal: new AbortController().signal },
      { ...(ref ? { ref } : {}), ...(effort ? { generation: { effort } } : {}), input: { text } },
    );
    for (let next = await reply.next(); !next.done; next = await reply.next())
      lines.push(next.value);
    now.compact = false;
    for (const line of lines) if (line.type === 'conversation') ref = line.ref;
    const done = lines.findLast((line) => line.type === 'done');
    return done?.type === 'done' ? done.stop.kind : undefined;
  };
  return { ...api, say };
}

Deno.test("a saved chat compacts with Claude's own summary, and keeps the thinking after it", async () => {
  const { bodies, summaries, say } = chat();
  const stops = [
    await say('One.'),
    await say('Two.'),
    await say('Three.', true),
    await say('Four.'),
    await say('Five.'),
  ];
  assertEquals(stops, Array(5).fill('completed'));
  assertEquals(summaries.length, 1);
  assertEquals(bodies.at(-1)?.messages[0]?.content[0]?.type, 'compaction');
  const [kept, replies] = thinkingOf(bodies);
  assertEquals(kept, replies - 1, 'a reply after the summary lost its thinking');
});

Deno.test('a compaction runs with the prompt that the app prepared for the reply', async () => {
  const { bodies, summaries, say } = chat({
    prepare: (turn) => ({ ...turn, system: 'You help Ada.' }),
  });
  await say('One.');
  await say('Two.');
  await say('Three.', true);
  assertEquals(await say('Four.'), 'completed');
  assertEquals(summaries.length, 1);
  assertEquals(summaries[0]?.system, bodies[0]?.system);
  assert(JSON.stringify(summaries[0]?.system).includes('You help Ada.'));
  const [kept, replies] = thinkingOf(bodies);
  assertEquals(kept, replies - 1);
});

Deno.test('a saved chat goes on when Claude gives no summary', async () => {
  const { bodies, summaries, say } = chat({}, 'refused');
  await say('One.');
  await say('Two.');
  await say('Three.', true);
  assertEquals([await say('Four.'), await say('Five.')], ['completed', 'completed']);
  assertEquals(summaries.length, 0);
  assert(JSON.stringify(bodies.at(-1)?.messages[0]).includes('Ok.'), "the agent's summary is gone");
});

Deno.test("the app's own compaction is given what compactHistory needs to keep the thinking", async () => {
  const given: ReplyCompaction[] = [];
  const own: (CompactionResult | undefined)[] = [];
  const api = strictAnthropic([]);
  const { say } = chat({
    prepare: (turn) => ({ ...turn, system: 'You help Ada.', path: '/notes' }),
    provider: () => ({ fetch: api.send, vault: { anthropic: 'fixture-key' } }),
    compact: async (_at, due) => {
      given.push(due);
      own.push(
        await compactHistory(
          { ...due, profile: PROFILE.id },
          { fetch: api.send, vault: { anthropic: 'fixture-key' } },
        ),
      );
    },
  });
  await say('One.');
  await say('Two.');
  await say('Three.', true);
  const [due] = given;
  assertEquals(given.length, 1);
  assertEquals([due?.history.length, due?.following.length], [4, 2]);
  assert(due?.providerState, 'the checkpoint did not reach the app');
  assertEquals([due?.system, due?.path], ['You help Ada.', '/notes']);
  assert(due?.conversationId, 'the conversation did not reach the app');
  assertEquals(api.summaries[0]?.system, api.bodies[0]?.system);
  assert(own[0]?.providerState, "the app's own call got no summary from Claude");
  assertEquals(own[0]?.providerWarning, undefined);
});

Deno.test('a compaction runs at the effort the person picked for the reply', async () => {
  const main = PROFILE.models.main;
  if (!main) throw new Error('the profile lost its model');
  const { bodies, summaries, say } = chat({
    profile: {
      ...PROFILE,
      id: 'web-compaction-effort',
      models: {
        main: {
          ...main,
          efforts: { quick: 'low', deep: 'high' },
          defaultEffort: 'quick',
          allowEffortSelect: true,
        },
      },
    },
  });
  await say('One.', false, 'deep');
  await say('Two.', false, 'deep');
  await say('Three.', true, 'deep');
  assertEquals(await say('Four.', false, 'deep'), 'completed');
  assertEquals(summaries.length, 1);
  assertEquals(bodies[0]?.output_config, { effort: 'high' });
  assertEquals(summaries[0]?.output_config, bodies[0]?.output_config);
});

Deno.test('a compaction names the tools as the reply did when calls can go on after it', async () => {
  defaultKernelScope.tools.register({
    type: 'function',
    name: 'web_compaction_dig',
    description: 'Digs.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    background: 'ask',
    input: z.strictObject({ depth: z.number() }),
    output: z.strictObject({ found: z.string() }),
    handler: () => ({ found: 'clay' }),
  });
  const { bodies, summaries, say } = chat({
    profile: { ...PROFILE, id: 'web-compaction-tools', tools: { allow: ['web_compaction_dig'] } },
    background: () => ({ detached: () => {}, event: () => {} }),
  });
  await say('One.');
  await say('Two.');
  await say('Three.', true);
  assertEquals(await say('Four.'), 'completed');
  assertEquals(summaries.length, 1);
  assertEquals(summaries[0]?.tools, bodies[0]?.tools);
  const [kept, replies] = thinkingOf(bodies);
  assertEquals(kept, replies - 1);
});
