import { assertEquals, assertRejects, assertThrows } from '@std/assert';
import { labelDefault, TheoremError } from '../../mod.ts';
import { historyFromTranscriptBlocks, type TranscriptBlock } from '../../src/interface/mod.ts';
import {
  createMemoryConversationStore,
  createSealedConversationStore,
  emptyConversation,
  type StoredConversation,
  type TheoremConversationStore,
  toolEndBlocks,
  unknownConversation,
  withToolEnd,
} from '../../web/src/server/mod.ts';

const KEY_1 = 'conversation-key-one-0123456789abcdef';
const KEY_2 = 'conversation-key-two-0123456789abcdef';

/** A conversation holding one message. */
function saying(text: string): StoredConversation {
  return {
    ...emptyConversation(),
    id: 'conversation-1',
    transcript: [{ id: 'user-1', kind: 'user-text', text }],
    history: [{ role: 'user', content: text }],
  };
}

/** Writes `conversation` as a new one, and returns the ref and revision the store issued. */
async function created(store: TheoremConversationStore, sessionId: string, text: string) {
  const written = await store.write(sessionId, null, null, saying(text));
  if (!written.written) throw new Error('expected a new conversation to be written');
  return written;
}

const stores: [string, () => TheoremConversationStore][] = [
  ['memory', () => createMemoryConversationStore()],
  ['sealed', () => createSealedConversationStore({ keys: { 1: KEY_1 }, keyVersion: 1 })],
];

for (const [name, make] of stores) {
  Deno.test(`a ${name} store reads back what it wrote, only in the session that wrote it`, async () => {
    const store = make();
    const { ref, revision } = await created(store, 'session-a', 'hello');
    assertEquals(await store.read('session-a', ref, { kind: 'whole' }), {
      revision,
      conversation: saying('hello'),
    });
    assertEquals(await store.read('session-b', ref, { kind: 'whole' }), undefined);
    assertEquals(await store.read('session-a', 'not-a-ref', { kind: 'whole' }), undefined);
  });

  Deno.test(`a ${name} store refuses a write from a revision it no longer holds`, async () => {
    const store = make();
    const first = await created(store, 'session-a', 'hello');
    const next = await store.write('session-a', first.ref, first.revision, saying('again'));
    if (!next.written) throw new Error('expected the write from the current revision to land');
    assertEquals(await store.write('session-a', next.ref, first.revision, saying('stale')), {
      written: false,
    });
    // Another session's write against the ref lands nowhere it can read.
    const crossed = await store.write('session-b', next.ref, next.revision, saying('crossed'));
    if (crossed.written) {
      assertEquals(await store.read('session-a', crossed.ref, { kind: 'whole' }), undefined);
    }
    assertEquals(
      (await store.read('session-a', next.ref, { kind: 'whole' }))?.conversation,
      saying('again'),
    );
  });

  Deno.test(`a ${name} store refuses a write to a ref this session cannot read`, async () => {
    const store = make();
    const { ref } = await created(store, 'session-a', 'hello');
    assertEquals(await store.write('session-b', ref, null, saying('taken')), { written: false });
    assertEquals(await store.write('session-a', 'not-a-ref', null, saying('new')), {
      written: false,
    });
    assertEquals(
      (await store.read('session-a', ref, { kind: 'whole' }))?.conversation,
      saying('hello'),
    );
  });

  Deno.test(`a ${name} store refuses a conversation that is not one`, async () => {
    const store = make();
    const broken = JSON.parse(JSON.stringify({ version: 3, transcript: [], history: [] }));
    await assertRejects(() => store.write('session-a', null, null, broken));
    // why: a conversation stored before each block id was its own is not read; it starts over.
    for (const version of [1, 2]) {
      const older = JSON.parse(JSON.stringify({ ...saying('hello'), version }));
      await assertRejects(() => store.write('session-a', null, null, older));
    }
  });
}

/** A conversation whose one call went on in the background as `op_1`. */
function detaching(): StoredConversation {
  return {
    ...saying('find it'),
    transcript: [
      { id: 'user-1', kind: 'user-text', text: 'find it' },
      {
        id: 'tool-1',
        kind: 'tool',
        tool: {
          name: 'lookup',
          callId: 'c1',
          operationId: 'op_1',
          arguments: {},
          state: {
            name: 'lookup',
            callId: 'c1',
            phase: 'background',
            at: 5,
            readBack: 'still running',
          },
        },
      },
    ],
  };
}

const ENDING = {
  operationId: 'op_1',
  tool: {
    name: 'lookup',
    callId: 'c1',
    operationId: 'op_1',
    phase: 'complete',
    at: 9,
    output: { found: true },
    readBack: 'found',
  },
} as const;

const SOURCES = [{ type: 'web' as const, uri: 'https://example.com/a', title: 'A page' }];

const phaseOf = (conversation: StoredConversation | undefined) =>
  conversation?.transcript.flatMap((block) =>
    block.kind === 'tool' || block.kind === 'tool-end' ? [block.tool.state?.phase] : [],
  );

const kindsOf = (conversation: StoredConversation | undefined) =>
  conversation?.transcript.map((block) => block.kind);

Deno.test("a memory store saves a call's end as its own block, and a stale write keeps it", async () => {
  const store = createMemoryConversationStore();
  const written = await store.write('session-a', null, null, detaching());
  if (!written.written) throw new Error('expected the conversation to be written');
  await store.end('session-b', ENDING);
  assertEquals(
    phaseOf((await store.read('session-a', written.ref, { kind: 'whole' }))?.conversation),
    ['background'],
  );
  await store.end('session-a', ENDING);
  await store.end('session-a', ENDING);
  const ended = await store.read('session-a', written.ref, { kind: 'whole' });
  // why: the end changes no revision, so a reply that read the conversation before it still saves
  assertEquals(ended?.revision, written.revision);
  // why: the call's own block stays as it detached, and a second end of it adds nothing
  assertEquals(phaseOf(ended?.conversation), ['background', 'complete']);
  assertEquals(kindsOf(ended?.conversation), ['user-text', 'tool', 'tool-end']);
  const next = detaching();
  next.transcript.push({ id: 'text-1', kind: 'text', text: 'Still looking.' });
  const later = await store.write('session-a', written.ref, written.revision, next);
  if (!later.written) throw new Error('expected the write from the current revision to land');
  const kept = await store.read('session-a', later.ref, { kind: 'whole' });
  assertEquals(kindsOf(kept?.conversation), ['user-text', 'tool', 'text', 'tool-end']);
});

Deno.test('what a call cited is kept right after its end, once, through a stale write', async () => {
  const store = createMemoryConversationStore();
  const written = await store.write('session-a', null, null, detaching());
  if (!written.written) throw new Error('expected the conversation to be written');
  const ending = { ...ENDING, sources: [...SOURCES, ...SOURCES] };
  await store.end('session-a', ending);
  await store.end('session-a', ending);
  const next = detaching();
  next.transcript.push({ id: 'text-1', kind: 'text', text: 'Still looking.' });
  const later = await store.write('session-a', written.ref, written.revision, next);
  if (!later.written) throw new Error('expected the write from the current revision to land');
  const kept = (await store.read('session-a', later.ref, { kind: 'whole' }))?.conversation;
  assertEquals(kindsOf(kept), ['user-text', 'tool', 'text', 'tool-end', 'citation']);
  assertEquals(kept?.transcript.at(-1), {
    id: 'end-op_1-sources',
    kind: 'citation',
    callId: 'c1',
    sources: SOURCES,
  });
});

Deno.test('an end goes after the reply it ended in, and before a later one', () => {
  const [user, call] = detaching().transcript;
  if (!user || call?.kind !== 'tool') throw new Error('expected a call');
  const end = toolEndBlocks(call, ENDING);
  const done = (id: string, endedAt: number): TranscriptBlock => ({
    id,
    kind: 'turn-done',
    endedAt,
    workedMs: 2,
  });
  const ids = (transcript: readonly TranscriptBlock[]) =>
    withToolEnd(transcript, end).map((block) => block.id);
  const first = [user, call, done('done-1', 6)];
  // why: ENDING happened at 9: the turn that ran from 8 to 10 was already under way
  const during: TranscriptBlock = { id: 'user-2', kind: 'user-text', text: 'and?' };
  assertEquals(ids([...first, during, done('done-2', 10)]), [
    'user-1',
    'tool-1',
    'done-1',
    'user-2',
    'done-2',
    'end-op_1',
  ]);
  const after: TranscriptBlock = { id: 'user-3', kind: 'user-text', text: 'ready?' };
  assertEquals(ids([...first, after, done('done-3', 22)]), [
    'user-1',
    'tool-1',
    'done-1',
    'end-op_1',
    'user-3',
    'done-3',
  ]);
  const told: TranscriptBlock = {
    id: 'late-1',
    kind: 'late-results',
    text: 'found',
    operationIds: ['op_1'],
    inReply: true,
  };
  assertEquals(ids([user, call, told]), ['user-1', 'tool-1', 'end-op_1', 'late-1']);
  assertEquals(withToolEnd([user], end), [user]);
});

Deno.test("a call's end block changes nothing in the history the model reads", () => {
  const [user, call] = detaching().transcript;
  if (!user || call?.kind !== 'tool') throw new Error('expected a call');
  const words: TranscriptBlock = { id: 'text-1', kind: 'text', text: 'Looking.' };
  assertEquals(
    historyFromTranscriptBlocks([
      user,
      call,
      { id: 'done-1', kind: 'turn-done' },
      ...toolEndBlocks(call, { ...ENDING, sources: SOURCES }),
      words,
    ]),
    historyFromTranscriptBlocks([user, call, { id: 'done-1', kind: 'turn-done' }, words]),
  );
});

Deno.test('a sealed store keeps no end: the conversation stays as written', async () => {
  const store = createSealedConversationStore({ keys: { 1: KEY_1 }, keyVersion: 1 });
  const written = await store.write('session-a', null, null, detaching());
  if (!written.written) throw new Error('expected the conversation to be written');
  await store.end('session-a', ENDING);
  assertEquals(
    phaseOf((await store.read('session-a', written.ref, { kind: 'whole' }))?.conversation),
    ['background'],
  );
});

Deno.test('a memory store hands out copies, so a caller cannot change what it holds', async () => {
  const store = createMemoryConversationStore();
  const { ref } = await created(store, 'session-a', 'hello');
  const read = await store.read('session-a', ref, { kind: 'whole' });
  read?.conversation.transcript.push({ id: 'user-2', kind: 'user-text', text: 'forged' });
  assertEquals(
    (await store.read('session-a', ref, { kind: 'whole' }))?.conversation,
    saying('hello'),
  );
});

Deno.test('a memory store forgets a conversation left idle past its time', async () => {
  const store = createMemoryConversationStore({ ttlMs: 1 });
  const { ref } = await created(store, 'session-a', 'hello');
  await new Promise((resolve) => setTimeout(resolve, 10));
  assertEquals(await store.read('session-a', ref, { kind: 'whole' }), undefined);
});

Deno.test('a sealed ref carries nothing readable, and a changed one opens nothing', async () => {
  const store = createSealedConversationStore({ keys: { 1: KEY_1 }, keyVersion: 1 });
  const { ref } = await created(store, 'session-a', 'a private message');
  assertEquals(ref.includes('private'), false);
  const flipped = `${ref.slice(0, -2)}${ref.endsWith('AA') ? 'BB' : 'AA'}`;
  assertEquals(await store.read('session-a', flipped, { kind: 'whole' }), undefined);
});

Deno.test('a sealed store opens refs sealed with an older key it still holds', async () => {
  const old = createSealedConversationStore({ keys: { 1: KEY_1 }, keyVersion: 1 });
  const { ref } = await created(old, 'session-a', 'hello');
  const rotated = createSealedConversationStore({ keys: { 1: KEY_1, 2: KEY_2 }, keyVersion: 2 });
  assertEquals(
    (await rotated.read('session-a', ref, { kind: 'whole' }))?.conversation,
    saying('hello'),
  );
  const retired = createSealedConversationStore({ keys: { 2: KEY_2 }, keyVersion: 2 });
  assertEquals(await retired.read('session-a', ref, { kind: 'whole' }), undefined);
});

Deno.test('a sealed store opens an older ref of the same conversation, as a rewind would', async () => {
  const store = createSealedConversationStore({ keys: { 1: KEY_1 }, keyVersion: 1 });
  const first = await created(store, 'session-a', 'hello');
  const next = await store.write('session-a', first.ref, first.revision, saying('again'));
  if (!next.written) throw new Error('expected the write to land');
  assertEquals(
    (await store.read('session-a', first.ref, { kind: 'whole' }))?.conversation,
    saying('hello'),
  );
});

Deno.test('a sealed store without the key it seals with is refused at creation', () => {
  assertThrows(
    () => createSealedConversationStore({ keys: { 1: KEY_1 }, keyVersion: 2 }),
    TheoremError,
  );
});

Deno.test('an unknown conversation reads as the labels line for it', () => {
  const refused = unknownConversation();
  assertEquals(refused.kind, 'not_found');
  assertEquals(refused.message, labelDefault('session.conversation_unknown'));
});
