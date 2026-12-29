import { assertEquals, assertRejects } from '@std/assert';
import {
  defineProfile,
  type ProfileGuardrailsSpec,
  TheoremError,
  type TurnEvent,
} from '../../mod.ts';
import type { ClientTurnOptions } from '../../src/host/mod.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { createSealedConversationStore, startConversation } from '../../web/src/server/mod.ts';
import { geminiModels } from '../fixtures/models.ts';

const GITHUB_TOKEN = ['ghp_', 'q7RkT2mZx9LpW4vYc1NbH8sDf3GjK6aEu0Xo'].join('');

function profile(guardrails?: ProfileGuardrailsSpec, tools?: { showData: false }) {
  return defineProfile({
    id: 'start-conversation',
    type: 'text',
    identity: { handle: 'concierge' },
    ...geminiModels('gemini35FlashLite'),
    tools: { allow: [], ...tools },
    inputs: { text: true },
    outputs: {},
    ...(guardrails ? { guardrails } : {}),
  });
}

function exchange(reply: string): TranscriptBlock[] {
  return [
    { id: 'ask', kind: 'user-text', text: 'Two days in Lisbon. Where should I stay?' },
    { id: 'reply', kind: 'text', text: reply },
    { id: 'done', kind: 'turn-done' },
  ];
}

const store = () =>
  createSealedConversationStore({
    keys: { 1: 'start-key-0123456789abcdef0123456789' },
    keyVersion: 1,
  });

Deno.test('a conversation started from blocks opens on them, with the history the model reads', async () => {
  const conversations = { sessionId: 'session-a', store: store(), clientEvents: undefined };
  const blocks = exchange('Stay in Chiado.');
  const { ref, view, events } = await startConversation(conversations, profile(), blocks);
  assertEquals(events, []);
  assertEquals(view, { transcript: blocks });
  const snapshot = await conversations.store.read('session-a', ref, { kind: 'whole' });
  assertEquals(snapshot?.conversation.transcript, blocks);
  assertEquals(snapshot?.conversation.history, [
    { role: 'user', content: 'Two days in Lisbon. Where should I stay?' },
    { role: 'assistant', content: 'Stay in Chiado.' },
  ]);
  assertEquals(await conversations.store.read('session-b', ref, { kind: 'whole' }), undefined);
});

Deno.test("the profile's guardrails read the history a conversation starts from", async () => {
  const conversations = { sessionId: 'session-a', store: store(), clientEvents: undefined };
  const { ref, events } = await startConversation(
    conversations,
    profile({ detect: { credentials: 'redact' } }),
    exchange(`Use ${GITHUB_TOKEN} to sign in.`),
  );
  assertEquals(events.length, 1);
  const history = (await conversations.store.read('session-a', ref, { kind: 'whole' }))
    ?.conversation.history;
  assertEquals(history?.[1]?.content?.includes(GITHUB_TOKEN), false);
});

Deno.test('a guardrail set to block refuses the blocks, and nothing is stored', async () => {
  const written: unknown[] = [];
  const base = store();
  const conversations = {
    sessionId: 'session-a',
    clientEvents: undefined,
    store: {
      read: base.read,
      end: base.end,
      write: (...args: Parameters<typeof base.write>) => {
        written.push(args);
        return base.write(...args);
      },
    },
  };
  const error = await assertRejects(
    () =>
      startConversation(
        conversations,
        profile({ detect: { credentials: 'block' } }),
        exchange(GITHUB_TOKEN),
      ),
    TheoremError,
  );
  assertEquals(error.copy, { key: 'detect.blocked' });
  assertEquals(written, []);
});

/** An exchange with a call and the app's own values, and what only the host may keep in each. */
const KEPT: TranscriptBlock[] = [
  { id: 'ask', kind: 'user-text', text: 'Where should I stay?' },
  {
    id: 'call',
    kind: 'tool',
    host: { row: 'row-1', cost: 'HOSTONLY' },
    tool: {
      name: 'look',
      callId: 'c1',
      arguments: { q: 'Lisbon' },
      state: {
        phase: 'complete',
        name: 'look',
        callId: 'c1',
        at: 1,
        output: 'Chiado.',
        readBack: 'Chiado.',
      },
    },
  },
  { id: 'reply', kind: 'text', text: 'Stay in Chiado. HOSTONLY' },
  { id: 'done', kind: 'turn-done' },
];

Deno.test("a page opens on a started conversation by the app's rules for live events", async () => {
  const conversations = {
    sessionId: 'session-a',
    store: store(),
    clientEvents: {
      redact: (event: TurnEvent): TurnEvent =>
        event.type === 'text' ? { type: 'text', text: event.text.replace(' HOSTONLY', '') } : event,
      redactHost: ({ row }: Record<string, unknown>) => ({ row }),
    } as ClientTurnOptions,
  };
  const { ref, view } = await startConversation(conversations, profile(), KEPT);
  assertEquals(JSON.stringify(view).includes('HOSTONLY'), false);
  assertEquals(
    view.transcript.map((block) => block.kind),
    ['user-text', 'tool', 'text', 'turn-done'],
  );
  const stored = await conversations.store.read('session-a', ref, { kind: 'whole' });
  assertEquals(stored?.conversation.transcript, KEPT);
});

Deno.test('a page opens on a started conversation without the tool data its profile holds back', async () => {
  const conversations = { sessionId: 'session-a', store: store(), clientEvents: undefined };
  const { view } = await startConversation(
    conversations,
    profile(undefined, { showData: false }),
    KEPT,
  );
  const shown = JSON.stringify(view.transcript.filter((block) => block.kind === 'tool'));
  assertEquals([shown.includes('Lisbon'), shown.includes('Chiado')], [false, false]);
});
