import { assert, assertEquals, assertRejects } from '@std/assert';
import { createMemoryInbox } from '../../src/conversation/memory.ts';
import { runConversation } from '../../src/conversation/run.ts';
import type { InboxItem } from '../../src/conversation/types.ts';

Deno.test('a hold another took once its lease ran out aborts its reply, and that hold tells what it read', async () => {
  const LEASE_MS = 30_000;
  let clock = 1_000;
  const inbox = createMemoryInbox<InboxItem>({
    leaseMs: LEASE_MS,
    now: () => clock,
  });
  inbox.arrive('chat', { id: 'a', kind: 'result', handovers: [] });
  const newId = () => crypto.randomUUID();
  const all = (items: readonly InboxItem[]) => items.map((item) => item.id);
  const tellAll = (items: readonly InboxItem[]) => ({ tell: all(items) });
  const gaveUp = () => {
    throw new Error('nothing should be given up');
  };

  const first = await runConversation({
    conversation: 'chat',
    inbox,
    policy: tellAll,
    gaveUp,
    start: { opening: 'wake' },
    newId,
    renewEveryMs: 1,
    reply: async (reply) => {
      clock += LEASE_MS + 1;
      await inbox.takeOver('chat', 'other');
      await inbox.release('chat', 'other', (await inbox.read('chat')).version);
      await new Promise<void>((resolve) => reply.signal.addEventListener('abort', () => resolve()));
      assert(!inbox.settle('chat', reply.hold, reply.reply, all(reply.opened)));
    },
  });
  assertEquals(first, { outcome: 'lost' });

  const second = await runConversation({
    conversation: 'chat',
    inbox,
    policy: tellAll,
    gaveUp,
    start: { opening: 'wake' },
    newId,
    renewEveryMs: 60_000,
    reply: (reply) => {
      assertEquals(
        reply.opened.map((item) => [item.id, item.handovers.length]),
        [['a', 1]],
      );
      assert(inbox.settle('chat', reply.hold, reply.reply, all(reply.opened)));
      return Promise.resolve();
    },
  });
  assertEquals(second, { outcome: 'released' });
  assertEquals(inbox.states('chat').get('a'), 'told');
});

Deno.test('a hold whose lease ran out goes on renewing and saves while no other hold took it', async () => {
  const LEASE_MS = 30_000;
  let clock = 1_000;
  const inbox = createMemoryInbox<InboxItem>({
    leaseMs: LEASE_MS,
    now: () => clock,
  });
  inbox.arrive('chat', { id: 'a', kind: 'result', handovers: [] });
  const all = (items: readonly InboxItem[]) => items.map((item) => item.id);

  const run = await runConversation({
    conversation: 'chat',
    inbox,
    policy: (items) => ({ tell: all(items) }),
    gaveUp: () => {
      throw new Error('nothing should be given up');
    },
    start: { opening: 'wake' },
    newId: () => crypto.randomUUID(),
    renewEveryMs: 1,
    reply: async (reply) => {
      clock += LEASE_MS + 1;
      await new Promise((resolve) => setTimeout(resolve, 5));
      assert(!reply.signal.aborted);
      assert(inbox.settle('chat', reply.hold, reply.reply, all(reply.opened)));
    },
  });
  assertEquals(run, { outcome: 'released' });
  assertEquals(inbox.states('chat').get('a'), 'told');
});

Deno.test('a message that names a reply runs under that reply, and one that names none gets a new id', async () => {
  const inbox = createMemoryInbox<InboxItem>({
    leaseMs: 30_000,
    now: () => 1_000,
  });
  const ids = ['hold-1', 'new-reply', 'hold-2'];
  const newId = () => ids.shift() ?? crypto.randomUUID();
  const replies: string[] = [];
  const run = (reply: string | undefined) =>
    runConversation({
      conversation: 'chat',
      inbox,
      policy: () => ({ tell: [] }),
      gaveUp: () => undefined,
      start: { opening: 'message', ...(reply === undefined ? {} : { reply }) },
      newId,
      renewEveryMs: 60_000,
      reply: (started) => {
        replies.push(started.reply);
        return Promise.resolve();
      },
    });

  assertEquals(await run(undefined), { outcome: 'released' });
  assertEquals(await run('paused-reply'), { outcome: 'released' });
  assertEquals(replies, ['new-reply', 'paused-reply']);
});

/** A memory inbox whose named calls throw, and a count of each letGo. */
function failingInbox(fails: { giveBack?: Error; letGo?: Error }) {
  const memory = createMemoryInbox<InboxItem>({ leaseMs: 30_000 });
  const lettings: string[] = [];
  const inbox: typeof memory = {
    ...memory,
    giveBack: (c, hold, reply, ids) =>
      fails.giveBack ? Promise.reject(fails.giveBack) : memory.giveBack(c, hold, reply, ids),
    letGo: (c, hold) => {
      lettings.push(hold);
      return fails.letGo ? Promise.reject(fails.letGo) : memory.letGo(c, hold);
    },
  };
  return { memory, inbox, lettings };
}

const runOnce = (inbox: ReturnType<typeof failingInbox>['inbox'], hold: string) =>
  runConversation({
    conversation: 'chat',
    inbox,
    policy: (items) => ({ tell: items.map((item) => item.id) }),
    gaveUp: () => undefined,
    start: { opening: 'message', hold },
    newId: () => crypto.randomUUID(),
    renewEveryMs: 60_000,
    reply: () => Promise.resolve(),
  });

Deno.test('a run that throws lets the conversation go, so the next message opens without waiting for the lease', async () => {
  const thrown = new Error('the store did not answer');
  const { memory, inbox, lettings } = failingInbox({ giveBack: thrown });
  memory.arrive('chat', { id: 'a', kind: 'result', handovers: [] });
  await assertRejects(() => runOnce(inbox, 'failed'), Error, thrown.message);
  assertEquals(lettings, ['failed']);
  assertEquals(await memory.open('chat', 'next'), { outcome: 'opened' });
  assertEquals(
    (await memory.read('chat')).items.map((item) => item.id),
    ['a'],
  );
});

Deno.test('a letGo that fails does not hide what the run threw', async () => {
  const thrown = new Error('the store did not answer');
  const { memory, inbox } = failingInbox({ giveBack: thrown, letGo: new Error('nor again') });
  memory.arrive('chat', { id: 'a', kind: 'result', handovers: [] });
  const error = await assertRejects(() => runOnce(inbox, 'failed'));
  assert(error === thrown);
});

Deno.test('a letGo that throws as it is called, or is missing, does not hide what the run threw', async () => {
  const thrown = new Error('the store did not answer');
  const memory = createMemoryInbox<InboxItem>({ leaseMs: 30_000 });
  memory.arrive('chat', { id: 'a', kind: 'result', handovers: [] });
  const failing: typeof memory = {
    ...memory,
    giveBack: () => Promise.reject(thrown),
    letGo: () => {
      throw new Error('nor again');
    },
  };
  assert((await assertRejects(() => runOnce(failing, 'failed'))) === thrown);

  // why: An inbox written in JavaScript before letGo has none; only a cast builds one here.
  const before = createMemoryInbox<InboxItem>({ leaseMs: 30_000 });
  before.arrive('chat', { id: 'b', kind: 'result', handovers: [] });
  const { letGo: _missing, ...older } = { ...before, giveBack: () => Promise.reject(thrown) };
  const written = older as unknown as typeof before;
  assert((await assertRejects(() => runOnce(written, 'older'))) === thrown);
});

Deno.test('a run that ends without throwing, or finds the conversation held, never lets go', async () => {
  const { memory, inbox, lettings } = failingInbox({});
  assertEquals(await runOnce(inbox, 'first'), { outcome: 'released' });
  await memory.open('chat', 'other');
  assertEquals((await runOnce(inbox, 'second')).outcome, 'held');
  assertEquals(lettings, []);
});

Deno.test('a letGo by a hold that no longer has the conversation takes nothing from the one that does', async () => {
  const memory = createMemoryInbox<InboxItem>({ leaseMs: 30_000 });
  await memory.open('chat', 'old');
  await memory.takeOver('chat', 'now');
  await memory.letGo('chat', 'old');
  assert(await memory.renew('chat', 'now'));
  assertEquals((await memory.open('chat', 'another')).outcome, 'held');
});
