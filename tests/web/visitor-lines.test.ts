import { assert, assertEquals } from '@std/assert';
import {
  anthropicProvider,
  defaultKernelScope,
  type ProfileDefinition,
  registerTool,
  z,
} from '../../mod.ts';
import {
  createMemoryConversationStore,
  createMemorySessionStore,
  createTheoremHandler,
} from '../../web/src/server/mod.ts';
import { strictAnthropic } from '../fixtures/anthropic-api.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const claude = defaultKernelScope.providers.register(anthropicProvider, { keySlot: 'anthropic' });

registerTool({
  type: 'function',
  name: 'visitor_look',
  description: 'Looks something up.',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.strictObject({ q: z.string() }),
  output: z.strictObject({ ok: z.boolean() }),
  handler: () => ({ ok: true }),
});

/** What a visitor of an agent that shows no tool data and no thoughts must not be sent. */
const PRIVATE = ['HOSTSECRET', 'TOOLSECRET', 'signature'];

for (const timing of ['before', 'after'] as const) {
  Deno.test(`a visitor's lines hold no saved state, with compaction ${timing} the turn`, async () => {
    let compacts = false;
    const api = strictAnthropic([
      { calls: [['visitor_look', { q: 'TOOLSECRET' }]] },
      { text: 'Hi.' },
    ]);
    const profile = {
      type: 'text',
      id: `visitor-lines-${timing}`,
      identity: { handle: 'helper', system: 'You help.' },
      models: {
        main: {
          ...claude.model('anthropicMessages', 'claude-haiku-5-5'),
          compaction: {
            timing,
            writer: 'provider',
            previousExchanges: 1,
            maxTokens: 100_000,
            compactAt: 0.5,
            trigger: () => compacts,
          },
        },
      },
      tools: { allow: ['visitor_look'], showData: false },
      inputs: { text: true, context: { from: ['server'], maxChars: 200 } },
      outputs: { streaming: { mode: 'sse', streamThoughts: false } },
    } as ProfileDefinition;
    const handler = createTheoremHandler({
      profile,
      operationRetentionMs: TEST_OPERATION_RETENTION_MS,
      provider: () => ({ fetch: api.send, vault: { anthropic: 'fixture-key' } }),
      conversationStore: createMemoryConversationStore(),
      sessionStore: createMemorySessionStore(),
      session: () => 'visitor-1',
      context: () => ({ note: 'HOSTSECRET' }),
    });
    let conversation: string | undefined;
    const lines: { type: string; ref?: string; compaction?: unknown }[] = [];
    for (const text of ['one', 'two', 'three']) {
      compacts = text === 'three';
      const response = await handler(
        new Request('http://host.test/api/theorem/turn', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ ...(conversation ? { conversation } : {}), input: { text } }),
        }),
      );
      assertEquals(response.status, 200);
      const said = (await response.text()).split('\n').filter(Boolean);
      lines.push(...said.map((line) => JSON.parse(line)));
      conversation = lines.findLast((line) => line.type === 'conversation')?.ref;
    }
    const asked = JSON.stringify(api.bodies);
    assert(
      PRIVATE.every((word) => asked.includes(word)),
      'the model was not sent the private words',
    );
    assert(
      lines.some((line) => line.type === 'compaction' || line.compaction !== undefined),
      'the chat never reached a compaction',
    );
    assertEquals(
      lines.filter((line) => PRIVATE.some((word) => JSON.stringify(line).includes(word))),
      [],
    );
  });
}
