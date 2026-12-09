import { assert, assertEquals } from '@std/assert';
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
