import { assert, assertEquals } from '@std/assert';
import {
  type LateResultItem,
  labelText,
  type ToolOperationIdentity,
  type ToolOperationOutcome,
  type TurnEvent,
} from '../../mod.ts';
import type { ConversationInbox } from '../../src/conversation/mod.ts';
import { conversationScenarios } from '../../src/conversation/testing.ts';
import {
  detachedEnding,
  type SessionOwnInbox,
  sessionConversationInbox,
  uncertainEnd,
} from '../../web/src/server/conversation-inbox.ts';
import {
  createMemoryConversationStore,
  emptyConversation,
  type StoredConversation,
} from '../../web/src/server/conversation-store.ts';
import type { OwnItem } from '../../web/src/server/own-inbox.ts';
import { sessionStateStore } from '../../web/src/server/session-authority.ts';
import { createMemorySessionStore } from '../../web/src/server/session-store.ts';
import { sessionToolCoordinator } from '../../web/src/server/tool-operations.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const LEASE_MS = 30_000;

const lateOnly = (items: readonly OwnItem[]): LateResultItem[] =>
  items.filter((item): item is LateResultItem => item.kind === 'late_result');

/** The session inbox as the scenarios and these tests read it: the ended calls only, no messages. */
function lateResults(inbox: SessionOwnInbox): ConversationInbox<LateResultItem> {
  return {
    ...inbox,
    read: async (key) => {
      const read = await inbox.read(key);
      return { ...read, items: lateOnly(read.items) };
    },
    hand: async (key, hold, handover, ids) => lateOnly(await inbox.hand(key, hold, handover, ids)),
    resume: async (key, hold, paused, handover) =>
      lateOnly(await inbox.resume(key, hold, paused, handover)),
    giveUp: async (key, hold, ids) => lateOnly(await inbox.giveUp(key, hold, ids)),
  };
}
const SESSION = 'session';

/** A detached call in the chat's transcript, and its end in the session, as a turn leaves them. */
async function arrived(
  sessions: ReturnType<typeof sessionStateStore>,
  operationId: string,
): Promise<StoredConversation['transcript'][number]> {
  const coordinator = sessionToolCoordinator(sessions, SESSION);
  const identity: ToolOperationIdentity = {
    operationId,
    callId: `call-${operationId}`,
    profileId: 'profile',
    toolId: 'tool',
    invocationHash: 'hash',
  };
  const acquired = await coordinator.begin(identity);
  assert(acquired.kind === 'acquired');
  const claim = { ...identity, claimToken: acquired.claimToken };
  const background = {
    operationId,
    callId: identity.callId,
    name: 'tool',
    at: 0,
    phase: 'background' as const,
    readBack: 'started',
  };
  const modelResult = {
    finding: 'done',
    modelText: 'done',
    provenance: { origin: 'http' as const, tool: 'tool', depth: 1 },
  };
  assert(coordinator.detach);
  await coordinator.detach(claim, {
    event: { type: 'tool', tool: background },
    replay: { modelResult },
  });
  await coordinator.settle(claim, {
    event: {
      type: 'tool',
      tool: {
        operationId,
        callId: identity.callId,
        name: 'tool',
        at: 1,
        phase: 'complete',
        output: {},
      },
    },
    effects: 'completed',
    replay: { modelResult },
  });
  return {
    id: `block-${operationId}`,
    kind: 'tool',
    tool: {
      operationId,
      name: 'tool',
      callId: identity.callId,
      arguments: {},
      state: { name: 'tool', callId: identity.callId, at: 0, phase: 'background', readBack: 'x' },
    },
  };
}

for (const scenario of conversationScenarios<LateResultItem>({
  makeHarness: async () => {
    let clock = Date.now();
    const sessions = sessionStateStore(
      createMemorySessionStore(),
      undefined,
      TEST_OPERATION_RETENTION_MS,
    );
    const conversations = createMemoryConversationStore();
    const first = await conversations.write(SESSION, null, null, emptyConversation());
    assert(first.written);
    const ref = first.ref;
    const load = async () => {
      const snapshot = await conversations.read(SESSION, ref, { kind: 'whole' });
      assert(snapshot);
      return snapshot;
    };
    const conversation = (await load()).conversation.id;
    const write = async (change: (stored: StoredConversation) => StoredConversation) => {
      const snapshot = await load();
      const written = await conversations.write(
        SESSION,
        ref,
        snapshot.revision,
        change(snapshot.conversation),
      );
      assert(written.written);
    };
    const inbox = sessionConversationInbox({
      sessions,
      sessionId: SESSION,
      shelf: new Map(),
      leaseMs: LEASE_MS,
      now: () => clock,
      conversation: async (key) => {
        const { conversation: stored } = await load();
        return stored.id === key ? stored : undefined;
      },
      readable: () => Promise.resolve(true),
      labels: undefined,
    });
    /** A save of `reply` under `hold`: only while the hold has the chat and was handed each id. */
    const fenced = async (hold: string, reply: string, ids: readonly string[]) => {
      if (!(await inbox.renew(conversation, hold))) return false;
      const state = await sessions.read(SESSION);
      const entries = state.inbox?.conversations[conversation]?.entries ?? {};
      return ids.every((id) => {
        const handed = Object.hasOwn(entries, id) ? entries[id].handed : undefined;
        return handed?.hold === hold && handed.reply === reply;
      });
    };
    return {
      inbox: lateResults(inbox),
      conversation,
      async arrive(id) {
        const block = await arrived(sessions, id);
        await write((stored) => ({ ...stored, transcript: [...stored.transcript, block] }));
      },
      async settle(hold, reply, ids) {
        if (!(await fenced(hold, reply, ids))) return false;
        await write(({ paused: _paused, ...stored }) => ({
          ...stored,
          transcript: [
            ...stored.transcript,
            ...(ids.length > 0
              ? [
                  {
                    id: crypto.randomUUID(),
                    kind: 'late-results' as const,
                    text: 'results',
                    operationIds: [...ids],
                    inReply: false,
                  },
                ]
              : []),
          ],
        }));
        return true;
      },
      async pause(hold, reply, ids) {
        if (!(await fenced(hold, reply, ids))) return false;
        await write((stored) => ({
          ...stored,
          paused: {
            events: [
              {
                type: 'late_results',
                text: 'results',
                operationIds: [...ids],
                stage: 'pre_turn',
                step: 0,
                inReply: false,
              },
            ],
            base: [],
            baseEvents: 0,
            workedMs: 0,
            endedAt: clock,
            reply,
            idPrefix: `turn-${reply}`,
          },
        }));
        return true;
      },
      lapse() {
        clock += LEASE_MS + 1;
        return Promise.resolve();
      },
      async told() {
        const { conversation: stored } = await load();
        return stored.transcript.flatMap((block) =>
          block.kind === 'late-results' ? block.operationIds : [],
        );
      },
    };
  },
})) {
  Deno.test(`session inbox: ${scenario.name}`, scenario.run);
}

/** One chat with one detached call that ended, and the session it ended in. */
async function oneEndedCall() {
  const sessions = sessionStateStore(
    createMemorySessionStore(),
    undefined,
    TEST_OPERATION_RETENTION_MS,
  );
  const conversations = createMemoryConversationStore();
  const first = await conversations.write(SESSION, null, null, emptyConversation());
  assert(first.written);
  const block = await arrived(sessions, 'op');
  const snapshot = await conversations.read(SESSION, first.ref, { kind: 'whole' });
  assert(snapshot);
  const stored = { ...snapshot.conversation, transcript: [block] };
  assert((await conversations.write(SESSION, first.ref, snapshot.revision, stored)).written);
  const inbox = sessionConversationInbox({
    sessions,
    sessionId: SESSION,
    shelf: new Map(),
    leaseMs: LEASE_MS,
    conversation: (key) => Promise.resolve(key === stored.id ? stored : undefined),
    readable: () => Promise.resolve(true),
    labels: undefined,
  });
  /** The session drops the call's saved end, as its retention or its capacity does. */
  const drop = () =>
    sessions.mutate(SESSION, (state) => {
      delete state.operations.op;
    });
  return { inbox: lateResults(inbox), key: stored.id, drop };
}

Deno.test('session inbox: an end the session dropped is read as unresolved, with its handovers', async () => {
  const { inbox, key, drop } = await oneEndedCall();
  assert((await inbox.open(key, 'hold')).outcome === 'opened');
  const handed = await inbox.hand(key, 'hold', { reply: 'r1', stage: 'pre_turn', step: 0 }, ['op']);
  assertEquals(handed[0].outcome.effects, 'completed');
  await inbox.giveBack(key, 'hold', 'r1', ['op']);
  await drop();
  const { items } = await inbox.read(key);
  assertEquals(items.length, 1);
  assertEquals(items[0].handovers.length, 1);
  const { tool } = items[0].outcome.event;
  assertEquals(tool.phase, 'error');
  assertEquals(tool.phase === 'error' ? tool.failure.code : undefined, 'outcome_not_retained');
  assertEquals(tool.readBack, labelText('tool.execution_uncertain'));
});

Deno.test('session inbox: an end given up stays given up after the session drops it', async () => {
  const { inbox, key, drop } = await oneEndedCall();
  assert((await inbox.open(key, 'hold')).outcome === 'opened');
  assertEquals((await inbox.giveUp(key, 'hold', ['op'])).length, 1);
  await drop();
  assertEquals((await inbox.read(key)).items, []);
});

/** A detached call's outcome, as a session or a host's own record keeps it. */
function outcomeOf(tool: ToolOperationOutcome['event']['tool']): ToolOperationOutcome {
  return { event: { type: 'tool', tool }, effects: 'completed', replay: {} };
}

Deno.test('detached ending: an end a host kept is the end its reader reads', () => {
  const outcome = outcomeOf({
    operationId: 'op',
    callId: 'call-op',
    name: 'tool',
    at: 1,
    phase: 'complete',
    output: { secret: 'kept', shown: 'yes' },
    readBack: 'done',
  });
  const redact = (event: TurnEvent): TurnEvent =>
    event.type === 'tool' && event.tool.phase === 'complete'
      ? { ...event, tool: { ...event.tool, output: { shown: 'yes' } } }
      : event;
  const ending = detachedEnding('op', outcome, { clientEvents: { redact } });
  assertEquals(ending?.operationId, 'op');
  assertEquals(ending?.tool.phase === 'complete' ? ending.tool.output : undefined, {
    shown: 'yes',
  });
});

Deno.test('detached ending: an end its reader reads as no tool end has none', () => {
  const outcome = outcomeOf({
    operationId: 'op',
    callId: 'call-op',
    name: 'tool',
    at: 1,
    phase: 'error',
    failure: { code: 'boom', kind: 'internal', message: 'failed' },
  });
  const hidden = (): TurnEvent => ({ type: 'text', text: 'hidden' });
  assertEquals(detachedEnding('op', outcome, {})?.tool.phase, 'error');
  assertEquals(detachedEnding('op', outcome, { clientEvents: { redact: hidden } }), undefined);
});

Deno.test("detached ending: a failed end carries the failure in the profile's wording", () => {
  const outcome = outcomeOf({
    operationId: 'op',
    callId: 'call-op',
    name: 'tool',
    at: 1,
    phase: 'error',
    failure: { code: 'slow', kind: 'timeout', message: 'the upstream model took 61s' },
  });
  const labels = { 'error.timeout': 'That took too long.' };
  const { tool } = detachedEnding('op', outcome, { labels }) ?? {};
  assertEquals(tool?.phase === 'error' ? tool.failure.error : undefined, 'That took too long.');
  assertEquals(
    tool?.phase === 'error' ? tool.failure.message : undefined,
    'the upstream model took 61s',
  );
});

Deno.test("a host's uncertain end reads as the session's own: the profile's words, why, and when it was found", () => {
  const labels = { 'tool.execution_uncertain': 'Nobody knows how this ended.' };
  const outcome = uncertainEnd(
    { operationId: 'op', callId: 'c1', name: 'book_room' },
    { code: 'worker_lost', at: 7 },
    labels,
  );
  const failure = {
    code: 'worker_lost',
    kind: 'internal',
    message: 'Nobody knows how this ended.',
  } as const;
  assertEquals(outcome, {
    event: {
      type: 'tool',
      tool: {
        name: 'book_room',
        callId: 'c1',
        operationId: 'op',
        at: 7,
        phase: 'error',
        failure,
        readBack: 'Nobody knows how this ended.',
      },
    },
    effects: 'unknown',
    replay: { failure },
  });
});
