import { assert, assertEquals, assertRejects, assertThrows } from '@std/assert';
import {
  defaultKernelScope,
  type ModelRequest,
  type ProfileDefinition,
  TheoremError,
  type TurnEvent,
  type TurnModel,
} from '../../mod.ts';
import { createMemoryInbox, type InboxItem, type ReplyRun } from '../../src/conversation/mod.ts';
import type { ClientTurnOptions } from '../../src/host/mod.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import {
  type ConversationCore,
  type CoreContext,
  createMemoryConversationStore,
  createMemorySessionStore,
  createTheoremConversationCore,
  followedUp,
  type Reply,
  type ReplyLine,
  type RunEnd,
  type TheoremConversationCoreOptions,
  type TheoremConversationStore,
  tellEveryResult,
  type WriteContext,
} from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'web-core',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

const PERSON = 'person-1';
const LEASE_MS = 60_000;

registerFixtureProviders(defaultKernelScope);

type Note = InboxItem<'note'>;

/** A model that answers in text, once `gate` lets it; `started` resolves as each request arrives. */
function answerer(seen: ModelRequest[], gate: { until: Promise<void>; started: () => void }) {
  const model: TurnModel = {
    complete: (req) =>
      (async function* () {
        seen.push(req);
        gate.started();
        await gate.until;
        yield { type: 'text' as const, text: 'Done.' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
  return model;
}

function harness(options: Partial<TheoremConversationCoreOptions<Note>> = {}) {
  const seen: ModelRequest[] = [];
  let free = () => {};
  let started = () => {};
  const gate = {
    until: Promise.resolve(),
    started: () => started(),
  };
  const core = createTheoremConversationCore<Note>({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(answerer(seen, gate)),
    conversationStore: createMemoryConversationStore(),
    sessionStore: createMemorySessionStore(),
    ...options,
  });
  return {
    core,
    seen,
    /** Makes the model wait, and resolves once it has a request. */
    hold() {
      gate.until = new Promise<void>((resolve) => {
        free = resolve;
      });
      return new Promise<void>((resolve) => {
        started = resolve;
      });
    },
    free: () => free(),
  };
}

function at(sessionId = PERSON): CoreContext {
  return { sessionId, signal: new AbortController().signal };
}

/** A run's lines, then how it ended. */
async function drain(reply: Reply): Promise<{ lines: ReplyLine[]; end: RunEnd }> {
  const lines: ReplyLine[] = [];
  for (;;) {
    const next = await reply.next();
    if (next.done) return { lines, end: next.value };
    lines.push(next.value);
  }
}

function refOf(lines: readonly ReplyLine[]): string {
  let ref = '';
  for (const line of lines) if (line.type === 'conversation') ref = line.ref;
  assert(ref !== '', 'the run named no conversation');
  return ref;
}

async function say(core: ConversationCore, text: string, ref?: string) {
  return drain(await core.message(at(), { ...(ref ? { ref } : {}), input: { text } }));
}

Deno.test('a message runs with no request, and its lines end with how the run ended', async () => {
  const { core, seen } = harness();
  const { lines, end } = await say(core, 'hello');
  assertEquals(end, { outcome: 'released' });
  assertEquals(seen.length, 1);
  const view = await core.read(at(), { ref: refOf(lines) });
  assertEquals(
    view.transcript.map((block) => block.kind),
    ['user-text', 'text', 'turn-done'],
  );
});

Deno.test("a reply holds the conversation in the app's inbox while it runs", async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const { core, hold, free } = harness({
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: () => ({ tell: [] }),
      leaseMs: LEASE_MS,
    }),
  });
  const running = hold();
  const reply = say(core, 'hello');
  await running;
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'held');
  free();
  assertEquals((await reply).end, { outcome: 'released' });
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

Deno.test('a wake that finds the conversation held runs nothing and says until when', async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const { core, seen } = harness({
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: (items) => ({ tell: items.map((item) => item.id) }),
      leaseMs: LEASE_MS,
    }),
  });
  const ref = refOf((await say(core, 'hello')).lines);
  const before = Date.now();
  await inbox.open(PERSON, 'another-hold');
  const { lines, end } = await drain(await core.wake(at(), { ref }));
  assertEquals(lines, []);
  assert(end.outcome === 'held' && end.leasedUntil >= before + LEASE_MS);
  assertEquals(seen.length, 1);
});

Deno.test("a page is told to wake when the app's policy tells a waiting item to a wake", async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const { core } = harness({
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: (items, moment) => ({
        tell: moment.opening === 'wake' ? items.map((item) => item.id) : [],
      }),
      leaseMs: LEASE_MS,
    }),
  });
  const ref = refOf((await say(core, 'hello')).lines);
  assertEquals((await core.read(at(), { ref })).wake, undefined);
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  assertEquals((await core.read(at(), { ref })).wake, true);
});

Deno.test("the app's inbox and a late-results decider are refused together", () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const error = assertThrows(
    () =>
      harness({
        inbox: () => ({
          inbox,
          conversation: PERSON,
          policy: () => ({ tell: [] }),
          leaseMs: LEASE_MS,
        }),
        lateResultsDecider: tellEveryResult,
        wake: () => Promise.resolve(),
      }),
    TheoremError,
  );
  assertEquals(error.kind, 'config');
});

Deno.test('a late-results decider needs the wake it calls', () => {
  const error = assertThrows(() => harness({ lateResultsDecider: tellEveryResult }), TheoremError);
  assertEquals(error.kind, 'config');
});

/** A store that counts its writes. */
function countingStore(): { store: TheoremConversationStore; writes: () => number } {
  const inner = createMemoryConversationStore();
  let writes = 0;
  return {
    store: {
      read: (sessionId, ref) => inner.read(sessionId, ref, { kind: 'whole' }),
      end: (sessionId, ending) => inner.end(sessionId, ending),
      write(sessionId, ref, expectedRevision, next) {
        writes++;
        return inner.write(sessionId, ref, expectedRevision, next);
      },
    },
    writes: () => writes,
  };
}

Deno.test("a message the app saved posts nothing, and its reply runs under the app's hold", async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const { store, writes } = countingStore();
  const { core, hold, free } = harness({
    conversationStore: store,
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: () => ({ tell: [] }),
      leaseMs: LEASE_MS,
    }),
  });
  assertEquals((await inbox.open(PERSON, 'app-hold')).outcome, 'opened');
  const running = hold();
  const reply = drain(
    await core.message(at(), {
      input: { text: 'hello' },
      saved: { hold: 'app-hold', blocks: [{ id: 'row-1', kind: 'user-text', text: 'hello' }] },
    }),
  );
  await running;
  assertEquals(writes(), 0);
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'held');
  free();
  const { lines, end } = await reply;
  assertEquals(end, { outcome: 'released' });
  assertEquals(writes(), 1);
  assertEquals(
    lines.filter((line) => line.type === 'conversation').map((line) => 'posted' in line),
    [false],
  );
  const view = await core.read(at(), { ref: refOf(lines) });
  assertEquals(
    view.transcript.map((block) => [block.id === 'row-1', block.kind]),
    [
      [true, 'user-text'],
      [false, 'text'],
      [false, 'turn-done'],
    ],
  );
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

Deno.test('a message the app saved, under a hold that lost the conversation, runs nothing', async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const { store, writes } = countingStore();
  const { core, seen } = harness({
    conversationStore: store,
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: () => ({ tell: [] }),
      leaseMs: LEASE_MS,
    }),
  });
  await inbox.open(PERSON, 'another-hold');
  const { lines, end } = await drain(
    await core.message(at(), {
      input: { text: 'hello' },
      saved: { hold: 'app-hold', blocks: [{ id: 'row-1', kind: 'user-text', text: 'hello' }] },
    }),
  );
  assertEquals(lines, []);
  assertEquals(end.outcome, 'held');
  assertEquals(seen.length, 0);
  assertEquals(writes(), 0);
});

Deno.test('a message the app saved is refused with no app inbox', async () => {
  const { core } = harness();
  const error = await assertRejects(
    () =>
      core.message(at(), {
        input: { text: 'hello' },
        saved: { hold: 'app-hold', blocks: [{ id: 'row-1', kind: 'user-text', text: 'hello' }] },
      }),
    TheoremError,
  );
  assertEquals(error.kind, 'config');
});

Deno.test("the app's prepare is given the reply's hold, with the items the reply opened with", async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const runs: (ReplyRun<Note> | undefined)[] = [];
  const { core } = harness({
    prepare: (turn, run) => {
      runs.push(run);
      return turn;
    },
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: (items, moment) => ({
        tell: moment.opening === 'message' ? items.map((item) => item.id) : [],
      }),
      leaseMs: LEASE_MS,
    }),
  });
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  assertEquals((await say(core, 'hello')).end, { outcome: 'released' });
  assertEquals(
    runs.map((run) => run?.opened.map((item) => item.id)),
    [['note-1']],
  );
});

Deno.test("the app's prepare is given no hold when the app passes no inbox", async () => {
  const runs: unknown[] = [];
  const { core } = harness({
    prepare: (turn, run) => {
      runs.push(run);
      return turn;
    },
  });
  await say(core, 'hello');
  assertEquals(runs, [undefined]);
});

/** An inbox whose policy tells an item no reply has read, to a reply to no message. */
function followUpInbox() {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const asked: string[] = [];
  return {
    inbox,
    asked,
    option: () => ({
      inbox,
      conversation: PERSON,
      policy: (items: readonly Note[], moment: { opening: string }) => {
        asked.push(moment.opening);
        const fresh = items.filter((item) => item.handovers.length === 0);
        return { tell: moment.opening === 'message' ? [] : fresh.map((item) => item.id) };
      },
      leaseMs: LEASE_MS,
    }),
  };
}

Deno.test('a run that leaves an item waiting ends continue, and still holds the conversation', async () => {
  const { inbox, option } = followUpInbox();
  const { core, seen } = harness({ inbox: option });
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  const { lines, end } = await say(core, 'hello');
  assert(end.outcome === 'continue');
  assertEquals(end.ref, refOf(lines));
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'held');

  const next = await drain(await core.followUp(at(), { ref: end.ref, hold: end.hold }));
  assertEquals(next.end, { outcome: 'released' });
  assertEquals(seen.length, 2);
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

Deno.test('a caller that runs no follow-up lets the conversation go', async () => {
  const { inbox, option } = followUpInbox();
  const { core, seen } = harness({ inbox: option });
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  const { end } = await say(core, 'hello');
  assert(end.outcome === 'continue');
  await core.release(at(), { ref: end.ref, hold: end.hold });
  assertEquals(seen.length, 1);
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

Deno.test('a caller chooses, for each run that ends continue, who runs the next reply', async () => {
  for (const [choice, models, after] of [
    ['here', 2, 'opened'],
    ['let_go', 1, 'opened'],
    ['taken', 1, 'held'],
  ] as const) {
    const { inbox, option } = followUpInbox();
    const { core, seen } = harness({ inbox: option });
    inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
    const reply = await core.message(at(), { input: { text: 'hello' } });
    const { end } = await drain(followedUp(core, at(), reply, () => choice));
    assertEquals(end.outcome, choice === 'taken' ? 'continue' : 'released');
    assertEquals(seen.length, models);
    assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, after);
  }
});

Deno.test('a follow-up under a hold that lost the conversation runs nothing', async () => {
  const { inbox, option } = followUpInbox();
  const { core, seen } = harness({ inbox: option });
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  const { end } = await say(core, 'hello');
  assert(end.outcome === 'continue');
  await inbox.takeOver(PERSON, 'another-hold');
  const next = await drain(await core.followUp(at(), { ref: end.ref, hold: end.hold }));
  assertEquals(next.lines, []);
  assertEquals(next.end, { outcome: 'lost' });
  assertEquals(seen.length, 1);
});

Deno.test('a follow-up under a hold the core never gave runs nothing and ends lost', async () => {
  const { core, seen } = harness();
  const ref = refOf((await say(core, 'hello')).lines);
  const next = await drain(await core.followUp(at(), { ref, hold: 'no-hold' }));
  assertEquals(next.lines, []);
  assertEquals(next.end, { outcome: 'lost' });
  assertEquals(seen.length, 1);
});

Deno.test('a follow-up answers in another session of the same conversation', async () => {
  const { inbox, option } = followUpInbox();
  const { core, seen } = harness({ inbox: option });
  const phone = at('phone-session');
  const first = await drain(await core.message(phone, { input: { text: 'hello' } }));
  const phoneRef = refOf(first.lines);
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  const { lines, end } = await say(core, 'hello');
  assert(end.outcome === 'continue');

  const next = await drain(await core.followUp(phone, { ref: phoneRef, hold: end.hold }));
  assertEquals(next.end, { outcome: 'released' });
  assertEquals(seen.length, 3);
  const kinds = async (where: CoreContext, ref: string) =>
    (await core.read(where, { ref })).transcript.map((block) => block.kind);
  assertEquals(await kinds(at(), refOf(lines)), ['user-text', 'text', 'turn-done']);
  assertEquals(await kinds(phone, refOf(next.lines)), [
    'user-text',
    'text',
    'turn-done',
    'text',
    'turn-done',
  ]);
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

Deno.test("a release under the app's inbox reads no chat", async () => {
  const { inbox, option } = followUpInbox();
  const { core } = harness({ inbox: option });
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  const { end } = await say(core, 'hello');
  assert(end.outcome === 'continue');
  await core.release(at('phone-session'), { ref: 'no-such-chat', hold: end.hold });
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

Deno.test('a follow-up that cannot open its chat throws, and lets the conversation go', async () => {
  const { inbox, option } = followUpInbox();
  const { core, seen } = harness({ inbox: option });
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  const { end } = await say(core, 'hello');
  assert(end.outcome === 'continue');
  await assertRejects(() => core.followUp(at(), { ref: 'no-such-chat', hold: end.hold }));
  assertEquals(seen.length, 1);
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

/** A memory store that keeps the context of each write, and whether it was written. */
function contextStore() {
  const inner = createMemoryConversationStore();
  const writes: { context: WriteContext | undefined; written: boolean }[] = [];
  const store: TheoremConversationStore = {
    read: (sessionId, ref) => inner.read(sessionId, ref, { kind: 'whole' }),
    end: (sessionId, ending) => inner.end(sessionId, ending),
    async write(sessionId, ref, expectedRevision, next, context) {
      const result = await inner.write(sessionId, ref, expectedRevision, next, context);
      writes.push({ context, written: result.written });
      return result;
    },
  };
  return { store, writes };
}

Deno.test("the app's save steps are given the run's context and the reply's hold, and the last runs while the reply holds the conversation", async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const { store, writes } = contextStore();
  const shaped: { session: string; ended: string; opened: string[]; hold: string }[] = [];
  const after: { session: string; ended: string; told: readonly string[]; held: string }[] = [];
  const { core } = harness({
    conversationStore: store,
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: (items, moment) => ({
        tell: moment.opening === 'message' ? items.map((item) => item.id) : [],
      }),
      leaseMs: LEASE_MS,
    }),
    beforeSave: (ctx, reply) => {
      shaped.push({
        session: ctx.sessionId,
        ended: reply.ended,
        opened: reply.held?.opened.map((item) => item.id) ?? [],
        hold: reply.held?.hold ?? '',
      });
      return Promise.resolve({
        blocks: reply.blocks,
        told: ['note-1'],
        host: { row: 'reply-row' },
      });
    },
    afterSave: async (ctx, saved) => {
      after.push({
        session: ctx.sessionId,
        ...saved,
        held: (await inbox.open(PERSON, 'another-hold')).outcome,
      });
    },
  });
  inbox.arrive(PERSON, { id: 'note-1', kind: 'note', handovers: [] });
  assertEquals((await say(core, 'hello')).end, { outcome: 'released' });
  assertEquals(
    shaped.map((reply) => [reply.session, reply.ended, reply.opened]),
    [[PERSON, 'committed', ['note-1']]],
  );
  const saves = writes.filter((write) => write.context);
  assertEquals(saves.length, 1, 'the posted message is a write with no context');
  assertEquals(saves[0].context?.hold, shaped[0].hold);
  assertEquals(saves[0].context?.host, { row: 'reply-row' });
  assertEquals(saves[0].context?.told, ['note-1']);
  assertEquals(after, [{ session: PERSON, ended: 'committed', told: ['note-1'], held: 'held' }]);
  assertEquals((await inbox.open(PERSON, 'another-hold')).outcome, 'opened');
});

Deno.test('a reply whose hold another run took over ends lost, and its save tells nothing', async () => {
  const inbox = createMemoryInbox<Note>({ leaseMs: LEASE_MS });
  const { store, writes } = contextStore();
  const ends: string[] = [];
  const after: string[] = [];
  const { core, hold, free } = harness({
    conversationStore: store,
    inbox: () => ({
      inbox,
      conversation: PERSON,
      policy: () => ({ tell: [] }),
      leaseMs: LEASE_MS,
    }),
    beforeSave: (_ctx, reply) => {
      ends.push(reply.ended);
      return Promise.resolve({ blocks: reply.blocks, told: ['note-1'] });
    },
    afterSave: (_ctx, saved) => {
      after.push(saved.ended);
      return Promise.resolve();
    },
  });
  const running = hold();
  const reply = say(core, 'hello');
  await running;
  await inbox.takeOver(PERSON, 'the-newer-message');
  free();
  assertEquals((await reply).end.outcome, 'lost');
  assertEquals(ends, ['lost']);
  assertEquals(after, []);
  const saves = writes.filter((write) => write.context);
  assertEquals(
    saves.map((write) => [write.context?.ended, write.context?.told, write.written]),
    [['lost', [], false]],
  );
});

Deno.test("an after-save step that throws is reported, and the reply's save stands", async () => {
  const reported: unknown[] = [];
  const { core } = harness({
    beforeSave: (_ctx, reply) => Promise.resolve({ blocks: reply.blocks, told: [] }),
    afterSave: () => Promise.reject(new Error('the channel is down')),
    onError: (err) => reported.push(err),
  });
  const { lines, end } = await say(core, 'hello');
  assertEquals(end, { outcome: 'released' });
  assertEquals(
    reported.map((err) => (err instanceof Error ? err.message : err)),
    ['the channel is down'],
  );
  const view = await core.read(at(), { ref: refOf(lines) });
  assertEquals(
    view.transcript.map((block) => block.kind),
    ['user-text', 'text', 'turn-done'],
  );
});

Deno.test("a block's host values reach the page that reads the conversation", async () => {
  const { core } = harness({
    beforeSave: (_ctx, reply) =>
      Promise.resolve({
        blocks: reply.blocks.map((block, index) => ({ ...block, host: { row: `row-${index}` } })),
        told: [],
      }),
  });
  const { lines } = await say(core, 'hello');
  const view = await core.read(at(), { ref: refOf(lines) });
  assertEquals(
    view.transcript.map((block) => [block.kind, block.host]),
    [
      ['user-text', undefined],
      ['text', { row: 'row-0' }],
      ['turn-done', { row: 'row-1' }],
    ],
  );
});

/** A saved reply that holds, in each kind of block, what only the host may keep. */
const KEPT: TranscriptBlock[] = [
  {
    id: 'b1',
    kind: 'tool',
    host: { row: 'row-1', cost: 'HOSTONLY' },
    tool: {
      name: 'ask_helper',
      callId: 'c1',
      arguments: { q: 'ferns' },
      reasoning: [
        {
          data: { signature: 'HOSTONLY' },
          origin: { apiId: 'HOSTONLY', protocol: 'p', provider: 'q' },
        },
      ],
      state: {
        phase: 'complete',
        name: 'ask_helper',
        callId: 'c1',
        at: 1,
        output: 'Ferns.',
        loadedTools: [
          { type: 'function', name: 'HOSTONLY', description: 'HOSTONLY', parameters: {} },
        ],
      },
      steps: [
        {
          name: 'look',
          callId: 'c2',
          arguments: {},
          reasoning: [
            {
              data: { signature: 'HOSTONLY' },
              origin: { apiId: 'HOSTONLY', protocol: 'p', provider: 'q' },
            },
          ],
          state: {
            phase: 'error',
            name: 'look',
            callId: 'c2',
            at: 1,
            failure: { kind: 'internal', code: 'broke', message: 'It failed.' },
          },
        },
      ],
    },
  },
  {
    id: 'b2',
    kind: 'turn-done',
    stop: { kind: 'completed' },
    tokens: { input: 5, output: 2, total: 7, cost: { usd: 1 } },
    compaction: false,
  },
];

/** What a page reads of a reply saved as `KEPT`, and the store it was read from. */
async function readKept(clientEvents?: ClientTurnOptions) {
  const conversationStore = createMemoryConversationStore();
  const { core } = harness({
    conversationStore,
    ...(clientEvents ? { clientEvents } : {}),
    beforeSave: () => Promise.resolve({ blocks: KEPT, told: [] }),
  });
  const { lines } = await say(core, 'hello');
  const ref = refOf(lines);
  const { transcript } = await core.read(at(), { ref });
  const stored = await conversationStore.read(PERSON, ref, { kind: 'whole' });
  return { transcript, stored: JSON.stringify(stored) };
}

Deno.test('a page reads a saved reply without what its live events would have kept from it', async () => {
  const { transcript, stored } = await readKept({
    redact: (event) => {
      if (event.type !== 'done') return event;
      const { tokens: _tokens, ...done } = event;
      return done as TurnEvent;
    },
    redactHost: ({ row }) => (row === undefined ? undefined : { row }),
  });
  assertEquals(JSON.stringify(transcript).includes('HOSTONLY'), false);
  assertEquals(
    transcript.map((block) => [block.kind, block.host, 'tokens' in block]),
    [
      ['user-text', undefined, false],
      ['tool', { row: 'row-1' }, false],
      ['turn-done', undefined, false],
    ],
  );
  const [, call] = transcript;
  assert(call?.kind === 'tool');
  assertEquals(call.tool.arguments, { q: 'ferns' });
  assertEquals(call.tool.state?.phase, 'complete');
  assertEquals(call.tool.steps?.[0]?.state?.phase, 'error');
  assert(stored.includes('HOSTONLY'), 'the store no longer holds the whole reply');
});

Deno.test('a builder reads a saved reply whole', async () => {
  const { transcript } = await readKept({ reader: 'builder' });
  const [, call, done] = transcript;
  assert(call?.kind === 'tool' && done?.kind === 'turn-done');
  assertEquals(call.tool.reasoning, (KEPT[0] as typeof call).tool.reasoning);
  assertEquals(call.host, KEPT[0]?.host);
  assertEquals(done.tokens?.cost, { usd: 1 });
});

Deno.test('a stage after a line sees that line as delivered, however slowly the page takes it', async () => {
  let delivered = 0;
  const seenAtStage: number[] = [];
  const { core } = harness({
    onStage: ({ stage }) => {
      if (stage === 'before_end') seenAtStage.push(delivered);
      return undefined;
    },
  });
  const reply = await core.message(at(), { input: { text: 'hello' } });
  for (;;) {
    const next = await reply.next();
    if (next.done) break;
    if (next.value.type === 'text') {
      // why: The page's own send of the line takes time, as a phone's does.
      await new Promise((resolve) => setTimeout(resolve, 10));
      delivered += 1;
    }
  }
  assertEquals(delivered, 1);
  assertEquals(seenAtStage, [1]);
});
