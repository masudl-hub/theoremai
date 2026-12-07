import { assert, assertEquals } from '@std/assert';
import type { ToolOperationIdentity, ToolOperationOutcome } from '../../mod.ts';
import { sessionStateStore } from '../../web/src/server/session-authority.ts';
import {
  createMemorySessionStore,
  type TheoremSessionStore,
} from '../../web/src/server/session-store.ts';
import { sessionToolCoordinator } from '../../web/src/server/tool-operations.ts';

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 1));

/** A host store with a round trip on each call, that counts its swaps. */
function slowStore(memory = createMemorySessionStore()) {
  const swaps = { written: 0, lost: 0 };
  const store: TheoremSessionStore = {
    async load(id) {
      await tick();
      return memory.load(id);
    },
    async compareAndSwap(id, revision, next) {
      await tick();
      const result = await memory.compareAndSwap(id, revision, next);
      if (result.written) swaps.written++;
      else swaps.lost++;
      return result;
    },
  };
  return { memory, store, swaps };
}

function identity(index: number): ToolOperationIdentity {
  return {
    operationId: `operation-${index}`,
    callId: `call-${index}`,
    profileId: 'thinker',
    toolId: 'read_research_paper',
    invocationHash: `hash-${index}`,
  };
}

function outcome(index: number): ToolOperationOutcome {
  return {
    event: {
      type: 'tool',
      tool: {
        operationId: `operation-${index}`,
        callId: `call-${index}`,
        name: 'read_research_paper',
        at: 0,
        phase: 'complete',
        output: { pages: index },
      },
    },
    effects: 'completed',
    replay: { outputRaw: { pages: index } },
  };
}

Deno.test('parallel tool calls on one session all settle, with no lost swap', async () => {
  const { memory, store, swaps } = slowStore();
  const coordinator = sessionToolCoordinator(
    sessionStateStore(store, 30 * 60_000, 86_400_000),
    'thinker',
  );
  const calls = Array.from({ length: 12 }, (_, index) => index);
  await Promise.all(
    calls.map(async (index) => {
      assertEquals(await coordinator.lookup(identity(index)), undefined);
      const begun = await coordinator.begin(identity(index));
      assert(begun.kind === 'acquired');
      await coordinator.settle(
        { ...identity(index), claimToken: begun.claimToken },
        outcome(index),
      );
    }),
  );
  assertEquals(swaps, { written: 24, lost: 0 });
  const operations = (await memory.load('thinker'))?.state.operations ?? {};
  assertEquals(
    calls.map((index) => operations[`operation-${index}`]?.status),
    calls.map(() => 'settled'),
  );
});

Deno.test('two handlers over one host store share its queue for a session', async () => {
  const { store, swaps } = slowStore();
  const coordinators = [0, 1].map(() =>
    sessionToolCoordinator(sessionStateStore(store, 30 * 60_000, 86_400_000), 'shared'),
  );
  await Promise.all(
    Array.from({ length: 10 }, async (_, index) => {
      const begun = await coordinators[index % 2].begin(identity(index));
      assert(begun.kind === 'acquired');
    }),
  );
  assertEquals(swaps, { written: 10, lost: 0 });
});

Deno.test('a lookup reads the session and takes no revision', async () => {
  const { memory, store, swaps } = slowStore();
  const coordinator = sessionToolCoordinator(
    sessionStateStore(store, 30 * 60_000, 86_400_000),
    'lookup',
  );
  const begun = await coordinator.begin(identity(1));
  assert(begun.kind === 'acquired');
  const revision = (await memory.load('lookup'))?.revision;
  assertEquals(await coordinator.lookup(identity(1)), { kind: 'running' });
  assertEquals(await coordinator.lookup(identity(2)), undefined);
  assertEquals((await memory.load('lookup'))?.revision, revision);
  assertEquals(swaps, { written: 1, lost: 0 });
});

Deno.test('a change that leaves the state as stored saves nothing', async () => {
  const { memory, store, swaps } = slowStore();
  const sessions = sessionStateStore(store, 30 * 60_000, 86_400_000);
  assertEquals(await sessions.mutate('absent', () => 'read only'), 'read only');
  assertEquals(await memory.load('absent'), undefined);
  await sessions.mutate('present', (state) => {
    state.permissions.push('read_research_paper');
  });
  const revision = (await memory.load('present'))?.revision;
  await sessions.mutate('present', (state) => state.permissions.length);
  assertEquals((await memory.load('present'))?.revision, revision);
  assertEquals(swaps, { written: 1, lost: 0 });
});

Deno.test('a lost swap waits before the next try', async () => {
  const memory = createMemorySessionStore();
  let losses = 3;
  const store: TheoremSessionStore = {
    load: (id) => memory.load(id),
    compareAndSwap(id, revision, next) {
      if (losses-- > 0) return Promise.resolve({ written: false });
      return memory.compareAndSwap(id, revision, next);
    },
  };
  const coordinator = sessionToolCoordinator(
    sessionStateStore(store, 30 * 60_000, 86_400_000),
    'other-worker',
  );
  const started = performance.now();
  const begun = await coordinator.begin(identity(1));
  assert(begun.kind === 'acquired');
  // why: Three lost swaps wait at least half of 10, 20 and 40 milliseconds.
  assert(performance.now() - started >= 35, `waited ${performance.now() - started} ms`);
});

Deno.test('a change that only drops an expired result still saves the drop', async () => {
  const { memory, store, swaps } = slowStore();
  const sessions = sessionStateStore(store, 30 * 60_000, 1);
  const coordinator = sessionToolCoordinator(sessions, 'expiring');
  const begun = await coordinator.begin(identity(1));
  assert(begun.kind === 'acquired');
  await coordinator.settle({ ...identity(1), claimToken: begun.claimToken }, outcome(1));
  await new Promise((resolve) => setTimeout(resolve, 5));
  await sessions.mutate('expiring', () => {});
  assertEquals(swaps, { written: 3, lost: 0 });
  assertEquals((await memory.load('expiring'))?.state.operations, {});
});
