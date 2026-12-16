import { assertEquals, assertThrows } from '@std/assert';
import {
  resolveComposerMenuActions,
  resolveComposerPrimary,
} from '../../src/interface/composer-actions.ts';
import {
  composerPendingMoves,
  composerPendingPreview,
  consumeNextComposerQueue,
  consumeNextComposerSteer,
  convertSteersToFrontQueued,
  createComposerPendingMessage,
  moveComposerPendingWithinKind,
  orderComposerPendingMessages,
  promoteComposerPendingKind,
  removeComposerPendingMessage,
  removeLandedSteers,
  userDraftHasPayload,
} from '../../src/interface/pending.ts';

Deno.test('userDraftHasPayload', () => {
  assertEquals(userDraftHasPayload({}), false);
  assertEquals(userDraftHasPayload({ text: '  ' }), false);
  assertEquals(userDraftHasPayload({ text: 'hi' }), true);
  assertEquals(
    userDraftHasPayload({
      attachments: [{ name: 'a.png', mimeType: 'image/png', sizeBytes: 1 }],
    }),
    true,
  );
});

Deno.test('pending: order steers before queues before stashes', () => {
  const a = createComposerPendingMessage({ kind: 'stash', draft: { text: 's' }, id: '1', now: 1 });
  const b = createComposerPendingMessage({ kind: 'queue', draft: { text: 'q' }, id: '2', now: 2 });
  const c = createComposerPendingMessage({ kind: 'steer', draft: { text: 't' }, id: '3', now: 3 });
  assertEquals(
    orderComposerPendingMessages([a, b, c]).map((m) => m.kind),
    ['steer', 'queue', 'stash'],
  );
});

Deno.test('pending: convert steers to front of queue on run end', () => {
  const steer = createComposerPendingMessage({
    kind: 'steer',
    draft: { text: 'steer me' },
    id: 's',
    now: 1,
  });
  const queue = createComposerPendingMessage({
    kind: 'queue',
    draft: { text: 'later' },
    id: 'q',
    now: 2,
  });
  const stash = createComposerPendingMessage({
    kind: 'stash',
    draft: { text: 'idea' },
    id: 'x',
    now: 3,
  });
  const next = convertSteersToFrontQueued([queue, steer, stash], 99);
  assertEquals(
    next.map((m) => ({ id: m.id, kind: m.kind })),
    [
      { id: 's', kind: 'queue' },
      { id: 'q', kind: 'queue' },
      { id: 'x', kind: 'stash' },
    ],
  );
  assertEquals(next[0]?.updatedAt, 99);
});

Deno.test('pending: consume one steer / one queue FIFO', () => {
  const s1 = createComposerPendingMessage({ kind: 'steer', draft: { text: '1' }, id: 's1' });
  const s2 = createComposerPendingMessage({ kind: 'steer', draft: { text: '2' }, id: 's2' });
  const q1 = createComposerPendingMessage({ kind: 'queue', draft: { text: 'q' }, id: 'q1' });
  const first = consumeNextComposerSteer([s1, s2, q1]);
  assertEquals(first.message?.id, 's1');
  assertEquals(
    first.remaining.map((m) => m.id),
    ['s2', 'q1'],
  );
  const second = consumeNextComposerQueue(first.remaining);
  assertEquals(second.message?.id, 'q1');
  assertEquals(
    second.remaining.map((m) => m.id),
    ['s2'],
  );
});

Deno.test('pending: move within kind only', () => {
  const a = createComposerPendingMessage({ kind: 'queue', draft: { text: 'a' }, id: 'a' });
  const b = createComposerPendingMessage({ kind: 'queue', draft: { text: 'b' }, id: 'b' });
  const s = createComposerPendingMessage({ kind: 'steer', draft: { text: 's' }, id: 's' });
  const down = moveComposerPendingWithinKind([s, a, b], 'a', 'down');
  assertEquals(
    down.map((m) => m.id),
    ['s', 'b', 'a'],
  );
});

Deno.test('pending: a message moves only past one of its kind', () => {
  const a = createComposerPendingMessage({ kind: 'queue', draft: { text: 'a' }, id: 'a' });
  const b = createComposerPendingMessage({ kind: 'queue', draft: { text: 'b' }, id: 'b' });
  const s = createComposerPendingMessage({ kind: 'stash', draft: { text: 's' }, id: 's' });
  assertEquals(composerPendingMoves([a], 'a'), { up: false, down: false });
  assertEquals(composerPendingMoves([a, s], 'a'), { up: false, down: false });
  assertEquals(composerPendingMoves([a, s], 's'), { up: false, down: false });
  assertEquals(composerPendingMoves([a, b, s], 'a'), { up: false, down: true });
  assertEquals(composerPendingMoves([a, b, s], 'b'), { up: true, down: false });
  assertEquals(composerPendingMoves([a], 'gone'), { up: false, down: false });
});

Deno.test('pending: promote stash to queue', () => {
  const stash = createComposerPendingMessage({ kind: 'stash', draft: { text: 'idea' }, id: 'x' });
  const next = promoteComposerPendingKind([stash], 'x', 'queue');
  assertEquals(next[0]?.kind, 'queue');
});

Deno.test('pending: reject empty draft', () => {
  assertThrows(() => createComposerPendingMessage({ kind: 'queue', draft: {} }));
});

Deno.test('pending: preview and remove', () => {
  const m = createComposerPendingMessage({ kind: 'queue', draft: { text: ' hello ' }, id: '1' });
  assertEquals(composerPendingPreview(m), 'hello');
  assertEquals(removeComposerPendingMessage([m], '1'), []);
});

Deno.test('composer actions: idle matrix', () => {
  assertEquals(
    resolveComposerPrimary({ phase: 'idle', hasPayload: false, allowSteering: true }),
    'none',
  );
  assertEquals(
    resolveComposerPrimary({ phase: 'idle', hasPayload: true, allowSteering: true }),
    'send',
  );
  assertEquals(
    resolveComposerMenuActions({ phase: 'idle', hasPayload: true, allowSteering: true }),
    ['stash'],
  );
});

Deno.test('composer actions: streaming matrix', () => {
  assertEquals(
    resolveComposerPrimary({ phase: 'streaming', hasPayload: false, allowSteering: true }),
    'stop',
  );
  assertEquals(
    resolveComposerPrimary({ phase: 'streaming', hasPayload: true, allowSteering: true }),
    'queue',
  );
  assertEquals(
    resolveComposerMenuActions({ phase: 'streaming', hasPayload: true, allowSteering: true }),
    ['queue', 'steer', 'send_now', 'stash'],
  );
  assertEquals(
    resolveComposerMenuActions({ phase: 'streaming', hasPayload: true, allowSteering: false }),
    ['queue', 'send_now', 'stash'],
  );
});

Deno.test('composer actions: gated — queue, no steer, no stop', () => {
  assertEquals(
    resolveComposerPrimary({ phase: 'gated', hasPayload: false, allowSteering: true }),
    'none',
  );
  assertEquals(
    resolveComposerPrimary({ phase: 'gated', hasPayload: true, allowSteering: true }),
    'queue',
  );
  assertEquals(
    resolveComposerMenuActions({ phase: 'gated', hasPayload: true, allowSteering: true }),
    ['queue', 'send_now', 'stash'],
  );
});

Deno.test('removeLandedSteers drops only the steers the stage event names', () => {
  const landed = createComposerPendingMessage({
    kind: 'steer',
    draft: { text: 'a' },
    id: 'a',
    now: 1,
  });
  const waiting = createComposerPendingMessage({
    kind: 'steer',
    draft: { text: 'b' },
    id: 'b',
    now: 2,
  });
  const queued = createComposerPendingMessage({
    kind: 'queue',
    draft: { text: 'c' },
    id: 'a2',
    now: 3,
  });
  const pending = [landed, waiting, queued];
  const next = removeLandedSteers(pending, {
    type: 'stage',
    stage: 'post_tool',
    injected: [
      { id: 'a', messages: [] },
      { id: 'a2', messages: [] },
    ],
  });
  assertEquals(
    next.map((m) => m.id),
    ['b', 'a2'],
  );
  assertEquals(removeLandedSteers(pending, { type: 'stage', stage: 'post_tool' }), pending);
});

Deno.test('a composer whose message waits on its save offers no action in any phase', () => {
  for (const phase of ['idle', 'streaming', 'gated'] as const) {
    const ctx = { phase, hasPayload: true, allowSteering: true, awaitingSave: true };
    assertEquals(resolveComposerPrimary(ctx), 'none');
    assertEquals(resolveComposerMenuActions(ctx), []);
  }
});

Deno.test('while the host holds sends, a draft is neither sent nor queued, only stashed, and a reply can still be stopped', () => {
  for (const phase of ['idle', 'streaming', 'gated'] as const) {
    const ctx = { phase, hasPayload: true, allowSteering: true, held: true };
    assertEquals(resolveComposerPrimary(ctx), 'none');
    assertEquals(resolveComposerMenuActions(ctx), ['stash']);
  }
  const streaming = {
    phase: 'streaming',
    hasPayload: false,
    allowSteering: true,
    held: true,
  } as const;
  assertEquals(resolveComposerPrimary(streaming), 'stop');
  assertEquals(resolveComposerMenuActions(streaming), []);
});
