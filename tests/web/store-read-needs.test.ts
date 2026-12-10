import { assert, assertEquals } from '@std/assert';
import { defaultKernelScope, type ProfileDefinition, type TurnModel } from '../../mod.ts';
import {
  type ConversationCore,
  type CoreContext,
  createMemoryConversationStore,
  createMemorySessionStore,
  createTheoremConversationCore,
  type Reply,
  type ReplyLine,
  type ReplyRead,
  type RunEnd,
  type TheoremConversationStore,
} from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'web-read-needs',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

registerFixtureProviders(defaultKernelScope);

const model: TurnModel = {
  complete: () =>
    (async function* () {
      yield { type: 'text' as const, text: 'Done.' };
      yield { type: 'done' as const, stop: { kind: 'completed' } };
    })(),
};

/**
 * A memory store that builds the history on `read` alone, as a store that keeps it elsewhere does:
 * each read says which it was, and `read` hands the app the number of the read as its value.
 */
function namedReads() {
  const inner = createMemoryConversationStore();
  const reads: string[] = [];
  let count = 0;
  let conflictOnce = false;
  const store: TheoremConversationStore = {
    read: async (sessionId, ref, window) => {
      reads.push(`history:${window.kind}`);
      const snapshot = await inner.read(sessionId, ref, window);
      count += 1;
      return snapshot && { ...snapshot, host: count };
    },
    readState: async (sessionId, ref, window) => {
      reads.push(`state:${window.kind}`);
      const snapshot = await inner.read(sessionId, ref, window);
      if (!snapshot) return undefined;
      const { history: _history, ...conversation } = snapshot.conversation;
      return { ...snapshot, conversation };
    },
    write: async (sessionId, ref, expectedRevision, next, context) => {
      if (conflictOnce && ref !== null) {
        conflictOnce = false;
        // why: Another reply saves first, so this write meets a newer copy.
        const now = await inner.read(sessionId, ref, { kind: 'whole' });
        if (now) await inner.write(sessionId, ref, now.revision, now.conversation);
      }
      return inner.write(sessionId, ref, expectedRevision, next, context);
    },
    end: (sessionId, ending) => inner.end(sessionId, ending),
  };
  return {
    store,
    reads,
    readsSince: (mark: number) => reads.slice(mark),
    /** The next write to a kept conversation meets a copy another reply saved first. */
    conflictNextWrite: () => {
      conflictOnce = true;
    },
    lastHistoryRead: () => count,
  };
}

function harness() {
  const named = namedReads();
  const given: (ReplyRead | undefined)[] = [];
  const core = createTheoremConversationCore({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(model),
    conversationStore: named.store,
    sessionStore: createMemorySessionStore(),
    prepare: (turn, _run, read) => {
      given.push(read);
      return turn;
    },
  });
  return { core, named, given };
}

function at(): CoreContext {
  return { sessionId: 'person-1', signal: new AbortController().signal };
}

async function drain(reply: Reply): Promise<{ lines: ReplyLine[]; end: RunEnd }> {
  const lines: ReplyLine[] = [];
  for (;;) {
    const next = await reply.next();
    if (next.done) return { lines, end: next.value };
    lines.push(next.value);
  }
}

async function say(core: ConversationCore, text: string, ref?: string): Promise<string> {
  const { lines } = await drain(
    await core.message(at(), { ...(ref ? { ref } : {}), input: { text } }),
  );
  let found = ref ?? '';
  for (const line of lines) if (line.type === 'conversation') found = line.ref;
  assert(found !== '', 'the run named no conversation');
  return found;
}

Deno.test('the page, a message check and a stop read the conversation without its history', async () => {
  const { core, named } = harness();
  const ref = await say(core, 'hello');
  const mark = named.reads.length;
  await core.read(at(), { ref });
  await core.checkMessage(at(), { ref, input: { text: 'again' } });
  await core.stop(at(), { conversation: ref });
  const since = named.readsSince(mark);
  assert(since.length >= 3, `too few reads: ${since.join(', ')}`);
  assertEquals(
    since.filter((read) => !read.startsWith('state:')),
    [],
  );
});

Deno.test("a reply's turn is given the value of the read that gave its history", async () => {
  const { core, named, given } = harness();
  const ref = await say(core, 'hello');
  // why: A new conversation's reply runs on no read, so its turn is given none.
  assertEquals(given, [undefined]);
  await say(core, 'again', ref);
  assertEquals(given.at(-1), { host: named.lastHistoryRead() });
});

Deno.test("a reply whose save met a newer copy is given the newer read's value", async () => {
  const { core, named, given } = harness();
  const ref = await say(core, 'hello');
  const mark = named.reads.length;
  named.conflictNextWrite();
  await say(core, 'again', ref);
  const histories = named.readsSince(mark).filter((read) => read.startsWith('history:'));
  assertEquals(histories.length, 2);
  assertEquals(given.at(-1), { host: named.lastHistoryRead() });
});
