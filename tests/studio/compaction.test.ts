import { assertEquals } from '@std/assert';
import { anthropicProvider, defineProfile } from '../../mod.ts';
import { newConversationKey } from '../../studio/conversation-key.ts';
import { streamStudioTurn } from '../../studio/runtime.ts';
import { createSealedConversationStore } from '../../web/src/server/conversation-store.ts';
import { createOwnInbox } from '../../web/src/server/own-inbox.ts';
import { strictAnthropic, thinkingOf } from '../fixtures/anthropic-api.ts';

Deno.test("a Studio chat compacts with Claude's own summary, and keeps the thinking after it", async () => {
  const now = { compact: false };
  const { bodies, summaries, send } = strictAnthropic([]);
  const profile = defineProfile({
    type: 'text',
    id: 'studio.compaction',
    identity: { handle: 'helper', system: 'You help.' },
    models: {
      main: {
        protocol: 'anthropicMessages',
        provider: anthropicProvider.id,
        apiId: 'claude-haiku-5-5',
        keySlot: 'anthropic',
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
  });
  const store = createSealedConversationStore({ keys: { 1: newConversationKey() }, keyVersion: 1 });
  let ref: string | undefined;
  const stops: (string | undefined)[] = [];
  for (const text of ['One.', 'Two.', 'Three.', 'Four.', 'Five.']) {
    now.compact = text === 'Three.';
    for await (const line of streamStudioTurn({
      profile,
      customTools: [],
      request: { input: { text }, ...(ref ? { conversation: ref } : {}) },
      conversations: { sessionId: 'visitor', store },
      signal: new AbortController().signal,
      own: createOwnInbox(),
      runtime: { mode: 'byok', providers: { fetch: send, vault: { anthropic: 'fixture-key' } } },
    })) {
      if (line.type === 'conversation') ref = line.ref;
      if (line.type === 'done') stops.push(line.stop.kind);
    }
  }
  assertEquals(stops, Array(5).fill('completed'));
  assertEquals(summaries.length, 1);
  assertEquals(bodies.at(-1)?.messages[0]?.content[0]?.type, 'compaction');
  const [kept, replies] = thinkingOf(bodies);
  assertEquals(kept, replies - 1, 'a reply after the summary lost its thinking');
});
