import { assert, assertEquals, assertStrictEquals } from '@std/assert';
import type {
  AssistantRow,
  ReplyAskPart,
  ReplyToolsPart,
  TraceCallsRow,
} from '../../react/src/ui/reply-rows.ts';
import {
  createTranscriptRows,
  type TranscriptRow,
  type TranscriptRowsArgs,
  transcriptRows,
  type UserRow,
} from '../../react/src/ui/transcript-rows.ts';
import type { ToolBlock, ToolCall, TranscriptBlock } from '../../src/interface/mod.ts';
import type { ToolGate } from '../../src/kernel/mod.ts';
import { groupTranscriptBlocks, type OutgoingMessage } from '../../web/src/client/index.ts';
import { AWAITING_QUESTIONS, withCards } from '../fixtures/awaiting.ts';
import { defaultLabels } from './default-labels.ts';

const CLOCK = { timeOf: () => 1_000, replyStart: () => undefined };

/** What the transcript gives for `blocks`, with the options a case sets. */
function argsOf(
  blocks: readonly TranscriptBlock[],
  options: Partial<TranscriptRowsArgs> = {},
): TranscriptRowsArgs {
  const { dividers } = options;
  return {
    t: defaultLabels,
    blocks,
    groups: groupTranscriptBlocks(blocks, dividers && new Set(Object.keys(dividers))),
    clock: CLOCK,
    handle: 'nova',
    ...options,
  };
}

const rowsOf = (blocks: readonly TranscriptBlock[], options?: Partial<TranscriptRowsArgs>) =>
  transcriptRows(argsOf(blocks, options));

const said = (id: string, text: string): TranscriptBlock => ({ id, kind: 'user-text', text });
const reply = (id: string, text: string): TranscriptBlock => ({ id, kind: 'text', text });
const failed = (id: string, message: string): TranscriptBlock => ({
  id,
  kind: 'error',
  message,
});

function call(id: string, state?: ToolCall['state'], more: Partial<ToolCall> = {}): ToolBlock {
  const tool: ToolCall = { name: 'book_room', callId: id, arguments: {}, ...more };
  return { id: `block-${id}`, kind: 'tool', tool: state ? { ...tool, state } : tool };
}

const done = (callId: string, output: unknown = {}, name = 'book_room'): ToolCall['state'] =>
  ({ name, callId, at: 2, phase: 'complete', output }) as ToolCall['state'];

const gated = (callId: string, gate: ToolGate): ToolCall['state'] =>
  ({ name: 'book_room', callId, at: 2, phase: 'gate', gate }) as ToolCall['state'];

const picture = (id: string): TranscriptBlock => ({
  id,
  kind: 'user-attachment',
  name: `${id}.png`,
  mimeType: 'image/png',
  sizeBytes: 1,
  data: 'AA==',
});

const ANSWERS = {
  callId: 'ask',
  status: 'answered' as const,
  answers: [
    { questionId: 'name', kind: 'textarea' as const, mode: 'answered' as const, value: 'Ada' },
  ],
};

/** A prompt, and the reply whose call asks the person's name. */
const ASKED = withCards([
  said('u1', 'Book it'),
  call('ask', done('ask', AWAITING_QUESTIONS, 'ask_user_question'), { name: 'ask_user_question' }),
]);

function outgoing(id: string, at: number, more: object = { status: 'sending' }): OutgoingMessage {
  const draft = { text: id };
  return { id, at, draft, blocks: [said(`${id}-block`, id)], ...more } as OutgoingMessage;
}

function user(row: TranscriptRow | undefined): UserRow {
  assert(row?.kind === 'user', `a user row, not ${row?.kind}`);
  return row;
}

function assistant(row: TranscriptRow | undefined): AssistantRow {
  assert(row?.kind === 'assistant', `an assistant row, not ${row?.kind}`);
  return row;
}

function ask(row: TranscriptRow | undefined): ReplyAskPart {
  const part = assistant(row).body.find((one) => one.kind === 'ask');
  assert(part?.kind === 'ask');
  return part;
}

const kinds = (rows: readonly TranscriptRow[]) => rows.map(({ kind }) => kind);

Deno.test('a divider is a row above the turn its block starts', () => {
  const rows = rowsOf([said('u1', 'Hi'), reply('a1', 'Hello'), said('u2', 'Again')], {
    dividers: { u2: 'Today' },
  });
  assertEquals(kinds(rows), ['user', 'assistant', 'divider', 'user']);
  assertEquals(rows[2], { kind: 'divider', key: 'divider:u2', label: 'Today' });
});

Deno.test('a failure before any reply is said on the message, and has no row of its own', () => {
  const rows = rowsOf([said('u1', 'Hi'), failed('e1', 'The model is busy.')], {
    delivery: 'sent',
  });
  assertEquals(kinds(rows), ['user']);
  assertEquals(user(rows[0]).notice, { kind: 'failed', text: 'The model is busy.' });
});

Deno.test('a failure after words is said on the reply', () => {
  const [, row] = rowsOf([said('u1', 'Hi'), reply('a1', 'Hel'), failed('e1', 'The line dropped.')]);
  assertEquals(assistant(row).notice, { kind: 'failed', text: 'The line dropped.' });
  assertEquals(assistant(row).copyText, 'Hel');
});

Deno.test('a card waits on its call until the answers come, which show there and not as a message', () => {
  const [, waiting] = rowsOf(ASKED);
  assertEquals(ask(waiting).answers, undefined);
  assertEquals(ask(waiting).call.status, 'pending');
  assertEquals(ask(waiting).call.name, 'Asking about Your name?');

  const answer: TranscriptBlock = {
    id: 'u2',
    kind: 'user-text',
    text: 'Your name? Ada',
    answers: ANSWERS,
  };
  // why: The reply that asked may take the answers as it runs, or end and leave them to the next.
  for (const [ended, turns] of [
    [[], ['user', 'assistant']],
    [[{ id: 'd1', kind: 'turn-done' }], ['user', 'assistant', 'assistant']],
  ] as [TranscriptBlock[], string[]][]) {
    const rows = rowsOf([...ASKED, ...ended, answer, reply('a2', 'Booked.')]);
    assertEquals(kinds(rows), turns);
    assertEquals(ask(rows[1]).answers, { response: ANSWERS, files: [], delivery: 'sent' });
    assertEquals(ask(rows[1]).call.status, 'complete');
  }
});

Deno.test('answers on their way show under the call: sending, then not sent with why', () => {
  const draft = { text: '', answers: ANSWERS };
  const answersIn = (more: object) => {
    const rows = rowsOf(ASKED, { outgoing: [outgoing('o1', 5_000, { draft, ...more })] });
    assertEquals(kinds(rows), ['user', 'assistant']);
    return ask(rows[1]).answers;
  };
  assertEquals(answersIn({ status: 'sending' }), {
    response: ANSWERS,
    files: [],
    delivery: 'sending',
    messageId: 'o1',
  });
  assertEquals(
    answersIn({ status: 'not_sent', failure: { error: 'Offline.' } })?.reason,
    'Offline.',
  );
});

Deno.test('messages the host does not have stand by their time, sending or not sent', () => {
  const rows = rowsOf([said('u1', 'Hi'), said('u2', 'There')], {
    dividers: { u2: 'Today' },
    clock: { ...CLOCK, timeOf: (key) => (key === 'u1' ? 1_000 : 3_000) },
    outgoing: [
      outgoing('late', 4_000),
      outgoing('early', 2_000, { status: 'not_sent', failure: { error: 'Offline.' } }),
      { ...outgoing('undrawn', 4_000), blocks: [] },
    ],
  });
  assertEquals(
    rows.map(({ key }) => key),
    ['u1', 'outgoing:early', 'divider:u2', 'u2', 'outgoing:late'],
  );
  assertEquals(user(rows[1]).notSent, { id: 'early', reason: 'Offline.', isEditable: true });
  assertEquals(user(rows[1]).status, undefined);
  assertEquals(user(rows[4]).status, 'sending');
});

Deno.test('a prompt with no reply yet has the row its reply will fill', () => {
  const prompt = said('u1', 'Hi');
  const waiting = rowsOf([prompt], { streaming: true, imageOutput: true });
  const row = assistant(waiting[1]);
  assertEquals(row.streaming, true);
  assertEquals(row.startedAt, 1_000);
  assertEquals(row.work, { phase: 'working', since: 1_000 });
  assertEquals(row.awaitsImage, true);
  const [, streamed] = rowsOf([prompt, reply('a1', 'He')], { streaming: true });
  assertEquals(streamed?.key, row.key);
  assertEquals(kinds(rowsOf([prompt])), ['user']);
});

Deno.test('an approval stands above the body and a sign-in under it, each with its answer on the way', () => {
  const confirm: ToolGate = { kind: 'confirmation', tool: 'book_room' };
  const auth: ToolGate = {
    kind: 'auth',
    tool: 'book_room',
    authChallenge: { slot: 'calendar', authType: 'oauth2', message: 'Needs Calendar.' },
  } as ToolGate;
  const rowFor = (gate: ToolGate, action: 'allow' | 'deny' | 'auth') =>
    assistant(
      rowsOf(
        [
          said('u1', 'Book it'),
          reply('a1', 'One moment.'),
          call('c1', gated('c1', gate), { operationId: 'op-1' }),
        ],
        {
          answering: { callId: 'c1', operationId: 'op-1', action },
        },
      )[1],
    );
  const approval = rowFor(confirm, 'allow');
  assertEquals(
    approval.approvals.map(({ key, decided }) => ({ key, decided })),
    [{ key: 'block-c1', decided: 'allow' }],
  );
  assertEquals(approval.signIns, []);
  const signIn = rowFor(auth, 'auth');
  assertEquals(signIn.approvals, []);
  assertEquals(
    signIn.signIns.map(({ key, answering }) => ({ key, answering })),
    [{ key: 'block-c1', answering: 'auth' }],
  );
});

Deno.test('pictures sent together are one part, and any other block breaks the run', () => {
  const [row] = rowsOf([picture('p1'), picture('p2'), said('u1', 'These two'), picture('p3')]);
  assertEquals(
    user(row).parts.map((part) =>
      part.kind === 'pictures' ? part.blocks.map(({ id }) => id) : part.block.id,
    ),
    [['p1', 'p2'], 'u1', ['p3']],
  );
  assertEquals(user(row).hasDetailsInBubble, false);
  assertEquals(user(rowsOf([picture('p1'), said('u1', 'This')])[0]).hasDetailsInBubble, true);
});

Deno.test('calls side by side are one row of the steps, named by their operations', () => {
  const steps = [
    call('c1', done('c1'), { operationId: 'op-1', startedAt: 0, endedAt: 2_000 }),
    call('c2', done('c2')),
  ];
  const blocks = [said('u1', 'Hi'), ...steps, reply('a1', 'Done.')];
  const folded = assistant(rowsOf(blocks)[1]);
  const [calls] = folded.trace as [TraceCallsRow];
  assertEquals(folded.trace.length, 1);
  assertEquals(calls.key, 'op-1');
  assertEquals(
    calls.calls.map(({ key, duration }) => [key, duration]),
    [
      ['op-1', '2s'],
      ['c2', undefined],
    ],
  );
  const inline = assistant(rowsOf(blocks, { stepLayout: 'inline', showToolDurations: false })[1]);
  const [tools] = inline.body as [ReplyToolsPart];
  assertEquals(
    inline.body.map(({ key }) => key),
    ['tools#0', 'text#0'],
  );
  assertEquals(
    tools.calls.map(({ duration }) => duration),
    [undefined, undefined],
  );
});

Deno.test('a reply that shows its name with its content has none until there is some', () => {
  const nameFor = (text: string) =>
    assistant(
      rowsOf([said('u1', 'Hi'), reply('a1', text)], {
        streaming: true,
        nameAppears: 'with-content',
        showWorkStatus: false,
      })[1],
    ).name;
  assertEquals(nameFor(' '), undefined);
  assertEquals(nameFor('Hello'), 'nova');
});

Deno.test('while one reply streams, every other row stays the same object', () => {
  const keep = createTranscriptRows();
  const draw = (text: string) =>
    // why: A client makes its blocks anew, so the rows must be told apart by what they say.
    keep(
      argsOf(
        structuredClone([
          said('u1', 'Hi'),
          call('c1', done('c1')),
          reply('a1', 'Hello'),
          said('u2', 'More'),
          reply('a2', text),
        ]),
        { streaming: true },
      ),
    );
  const before = draw('On');
  const after = draw('On it');
  assertEquals(kinds(after), ['user', 'assistant', 'user', 'assistant']);
  for (const place of [0, 1, 2]) assertStrictEquals(after[place], before[place]);
  assert(after[3] !== before[3]);
  assertStrictEquals(draw('On it'), after);
});

Deno.test('a change deep in what a call gave makes a new row, which has it', () => {
  const keep = createTranscriptRows();
  const draw = (value: number) => {
    const output = { a: { b: { c: { d: [{ e: { value } }] } } } };
    return keep(argsOf([said('u1', 'Hi'), call('c1', done('c1', output)), reply('a1', 'Done.')]));
  };
  const [, before] = draw(1);
  assertStrictEquals(draw(1)[1], before);
  const [, after] = draw(2);
  assert(after !== before);
  assert(JSON.stringify(assistant(after).trace).includes('"value":2'));
});

Deno.test('a row that reads another turn changes with it', () => {
  const keep = createTranscriptRows();
  const [, before] = keep(argsOf(ASKED));
  const [, after] = keep(
    argsOf(ASKED, {
      outgoing: [
        outgoing('o1', 5_000, { status: 'sending', draft: { text: '', answers: ANSWERS } }),
      ],
    }),
  );
  assertEquals(ask(before).call.status, 'pending');
  assertEquals(ask(after).answers?.delivery, 'sending');
});

Deno.test('the rows are plain data: they read the same once written as JSON', () => {
  const rows = rowsOf(
    [
      picture('p1'),
      ...ASKED,
      call('c1', gated('c1', { kind: 'confirmation', tool: 'book_room' } as ToolGate)),
    ],
    {
      streaming: true,
      usage: true,
    },
  );
  assertEquals(JSON.parse(JSON.stringify(rows)), rows);
});
