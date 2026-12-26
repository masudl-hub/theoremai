import { assertEquals, assertRejects, assertThrows } from '@std/assert';
import { TheoremError } from '../../mod.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import {
  createMemoryConversationStore,
  createSealedConversationStore,
  emptyConversation,
  type StoredConversation,
  type TheoremConversationStore,
  toolEndBlocks,
  transcriptWindow,
} from '../../web/src/server/mod.ts';

const KEY = 'conversation-key-one-0123456789abcdef';

/** One reply: the person's message, the answer, and its end. Every third reply makes a call that runs on. */
function reply(n: number): TranscriptBlock[] {
  const call: TranscriptBlock[] =
    n % 3 === 0
      ? [
          {
            id: `call-${n}`,
            kind: 'tool',
            tool: {
              callId: `c-${n}`,
              name: 'lookup',
              operationId: `op-${n}`,
              arguments: {},
              state: {
                phase: 'background',
                callId: `c-${n}`,
                name: 'lookup',
                at: n,
                readBack: 'still running',
              },
            },
          },
        ]
      : [];
  return [
    { id: `user-${n}`, kind: 'user-text', text: `message ${n}` },
    ...call,
    { id: `text-${n}`, kind: 'text', text: `answer ${n}` },
    { id: `done-${n}`, kind: 'turn-done', workedMs: 1, endedAt: 1_000 * (n + 1) },
  ];
}

/** A conversation of `replies` replies. */
function conversationOf(replies: number): StoredConversation {
  return {
    ...emptyConversation(),
    id: 'conversation-1',
    transcript: Array.from({ length: replies }, (_, n) => reply(n)).flat(),
    history: [],
  };
}

/** Every page of `whole`, newest first, as a page reads them back to the start. */
function pagesOf(whole: StoredConversation, pageBlocks: number): StoredConversation[] {
  const pages = [transcriptWindow(whole, { kind: 'newest' }, pageBlocks)];
  for (let cursor = pages[0]?.earlier; cursor !== undefined; cursor = pages.at(-1)?.earlier) {
    pages.push(transcriptWindow(whole, { kind: 'before', cursor }, pageBlocks));
  }
  return pages;
}

Deno.test('pages read back to the start hold the whole transcript, in order, at every size', () => {
  const whole = conversationOf(7);
  for (let size = 1; size <= whole.transcript.length + 1; size += 1) {
    const pages = pagesOf(whole, size);
    const joined = pages.toReversed().flatMap((page) => page.transcript);
    assertEquals(joined, whole.transcript, `pages of ${size} blocks`);
    assertEquals(pages.at(-1)?.earlier, undefined);
  }
});

Deno.test('a page never splits a reply: it starts the conversation or follows a reply that ended', () => {
  const whole = conversationOf(7);
  for (let size = 1; size <= whole.transcript.length; size += 1) {
    for (const page of pagesOf(whole, size)) {
      const first = whole.transcript.findIndex((block) => block.id === page.transcript[0]?.id);
      assertEquals(
        first === 0 || whole.transcript[first - 1]?.kind === 'turn-done',
        true,
        `a page of ${size} blocks starts inside a reply`,
      );
      assertEquals(page.transcript.length >= Math.min(size, page.transcript.length), true);
    }
  }
});

Deno.test('a page holds at least its size, grown back to the start of the reply it would split', () => {
  const whole = conversationOf(4);
  // why: replies 0 and 3 hold four blocks, 1 and 2 hold three.
  const newest = transcriptWindow(whole, { kind: 'newest' }, 5);
  assertEquals(
    newest.transcript.map((block) => block.id),
    ['user-2', 'text-2', 'done-2', 'user-3', 'call-3', 'text-3', 'done-3'],
  );
  assertEquals(newest.earlier, 'done-1');
});

Deno.test('with no page size, the newest page is the whole transcript', () => {
  const whole = conversationOf(5);
  assertEquals(transcriptWindow(whole, { kind: 'newest' }, undefined), whole);
});

Deno.test('a read of no blocks keeps the history and the paused reply, and names every block as earlier', () => {
  const whole = { ...conversationOf(3), history: [{ role: 'user' as const, content: 'hi' }] };
  const none = transcriptWindow(whole, { kind: 'none' }, 2);
  assertEquals(none, { ...whole, transcript: [], earlier: 'done-2' });
  assertEquals(transcriptWindow(emptyConversation(), { kind: 'none' }, 2).earlier, undefined);
});

Deno.test('a cursor the transcript does not hold is refused', () => {
  assertThrows(() =>
    transcriptWindow(conversationOf(3), { kind: 'before', cursor: 'rewound-away' }, 2),
  );
});

Deno.test('a page size that is not a whole number above zero is refused at creation', () => {
  for (const pageBlocks of [0, -1, 1.5, Number.NaN]) {
    assertThrows(() => createMemoryConversationStore({ pageBlocks }));
    assertThrows(() =>
      createSealedConversationStore({ keys: { 1: KEY }, keyVersion: 1, pageBlocks }),
    );
  }
});

const stores: [string, () => TheoremConversationStore][] = [
  ['memory', () => createMemoryConversationStore({ pageBlocks: 4 })],
  [
    'sealed',
    () => createSealedConversationStore({ keys: { 1: KEY }, keyVersion: 1, pageBlocks: 4 }),
  ],
];

for (const [name, make] of stores) {
  Deno.test(`a ${name} store pages what it holds, and its pages join into the whole`, async () => {
    const store = make();
    const whole = conversationOf(6);
    const written = await store.write('session-a', null, null, whole);
    if (!written.written) throw new Error('expected the conversation to be written');
    const newest = await store.read('session-a', written.ref, { kind: 'newest' });
    const pages = [newest?.conversation];
    for (let cursor = newest?.conversation.earlier; cursor !== undefined; ) {
      const page = await store.read('session-a', written.ref, { kind: 'before', cursor });
      pages.push(page?.conversation);
      cursor = page?.conversation.earlier;
    }
    assertEquals(
      pages.toReversed().flatMap((page) => page?.transcript ?? []),
      whole.transcript,
    );
    assertEquals(pages.length > 1, true);
  });

  Deno.test(`a ${name} store keeps the blocks a write from a page left out`, async () => {
    const store = make();
    const written = await store.write('session-a', null, null, conversationOf(5));
    if (!written.written) throw new Error('expected the conversation to be written');
    const read = await store.read('session-a', written.ref, { kind: 'none' });
    if (!read) throw new Error('expected the conversation to read');
    const next = {
      ...read.conversation,
      transcript: [...read.conversation.transcript, ...reply(5)],
    };
    const saved = await store.write('session-a', written.ref, read.revision, next, {
      ended: 'committed',
      told: [],
      appended: reply(5),
    });
    if (!saved.written) throw new Error('expected the reply to be written');
    const after = await store.read('session-a', saved.ref, { kind: 'whole' });
    assertEquals(after?.conversation.transcript, conversationOf(6).transcript);
    assertEquals(after?.conversation.earlier, undefined);
  });

  Deno.test(`a ${name} store refuses a page whose cursor is gone`, async () => {
    const store = make();
    const written = await store.write('session-a', null, null, conversationOf(3));
    if (!written.written) throw new Error('expected the conversation to be written');
    await assertRejects(() =>
      store.read('session-a', written.ref, { kind: 'before', cursor: 'rewound-away' }),
    );
  });
}

Deno.test('a memory store keeps an end that landed before the page while a reply ran', async () => {
  const store = createMemoryConversationStore({ pageBlocks: 4 });
  const written = await store.write('session-a', null, null, conversationOf(6));
  if (!written.written) throw new Error('expected the conversation to be written');
  const read = await store.read('session-a', written.ref, { kind: 'none' });
  if (!read) throw new Error('expected the conversation to read');
  const start = conversationOf(6).transcript.find((block) => block.id === 'call-0');
  if (start?.kind !== 'tool') throw new Error('expected the first reply to make a call');
  const ending = {
    operationId: 'op-0',
    tool: {
      name: 'lookup',
      callId: 'c-0',
      operationId: 'op-0',
      phase: 'complete',
      at: 500,
      output: { found: true },
      readBack: 'found',
    },
  } as const;
  await store.end('session-a', ending);
  const saved = await store.write(
    'session-a',
    written.ref,
    read.revision,
    { ...read.conversation, transcript: reply(6) },
    { ended: 'committed', told: [], appended: reply(6) },
  );
  if (!saved.written) throw new Error('expected the reply to be written');
  const after = await store.read('session-a', saved.ref, { kind: 'whole' });
  const [end] = toolEndBlocks(start, ending);
  assertEquals(
    after?.conversation.transcript.filter((block) => block.id === end.id).length,
    1,
    'the end was lost, or kept twice',
  );
  assertEquals(after?.conversation.transcript.slice(-reply(6).length), reply(6));
});

for (const [name, make] of stores) {
  Deno.test(`a ${name} store refuses a write that repeats a block id the conversation holds`, async () => {
    const store = make();
    const written = await store.write('session-a', null, null, conversationOf(3));
    if (!written.written) throw new Error('expected the conversation to be written');
    const read = await store.read('session-a', written.ref, { kind: 'none' });
    if (!read) throw new Error('expected the conversation to read');
    // why: A fold numbers its blocks from one; a reply saved without its own prefix repeats an older reply's ids.
    const refused = async (write: () => ReturnType<typeof store.write>) => {
      const err = await assertRejects(() => Promise.resolve(write()), TheoremError);
      assertEquals(
        [err.kind, (err.cause as { code?: string }).code],
        ['internal', 'transcript_id_repeats'],
      );
    };
    await refused(() =>
      store.write('session-a', written.ref, read.revision, {
        ...read.conversation,
        transcript: reply(1),
      }),
    );
    await refused(() =>
      store.write('session-a', null, null, {
        ...conversationOf(1),
        transcript: [...reply(0), ...reply(0)],
      }),
    );
  });
}
