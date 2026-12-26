import { assertEquals } from '@std/assert';
import { backgroundJobs, groupTranscriptBlocks } from '../../react/src/client/transcript-groups.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import {
  type ToolEndBlocks,
  toolEndBlocks,
  withToolEnd,
} from '../../web/src/server/conversation-store.ts';

const CALL = { name: 'plan', callId: 'c1', operationId: 'op_1', arguments: {} };
const user: TranscriptBlock = { id: 'user-1', kind: 'user-text', text: 'make a plan' };
const start: TranscriptBlock = {
  id: 'tool-1',
  kind: 'tool',
  tool: {
    ...CALL,
    state: { name: 'plan', callId: 'c1', phase: 'background', at: 5, readBack: 'running' },
  },
};
const end: TranscriptBlock = { id: 'end-op_1', kind: 'tool-end', tool: CALL };
const done: TranscriptBlock = { id: 'done-1', kind: 'turn-done', endedAt: 6, workedMs: 2 };
const words: TranscriptBlock = { id: 'text-1', kind: 'text', text: 'Your plan is ready.' };

const turns = (blocks: TranscriptBlock[]) =>
  groupTranscriptBlocks(blocks).map((group) => group.blocks.map((block) => block.id));

Deno.test('an end after a closed reply starts a turn, and the later reply follows it', () => {
  assertEquals(turns([user, start, done, end, words]), [
    ['user-1'],
    ['tool-1'],
    ['end-op_1', 'text-1'],
  ]);
  assertEquals(turns([user, start, done, end]), [['user-1'], ['tool-1'], ['end-op_1']]);
});

Deno.test('what an end cited stays with its row', () => {
  const cited: TranscriptBlock = {
    id: 'end-op_1-sources',
    kind: 'citation',
    callId: 'c1',
    sources: [{ type: 'web', uri: 'https://example.com', title: 'A page' }],
  };
  assertEquals(turns([user, start, done, end, cited]), [
    ['user-1'],
    ['tool-1'],
    ['end-op_1', 'end-op_1-sources'],
  ]);
});

Deno.test('an end told inside a reply stays in that reply', () => {
  assertEquals(turns([user, start, end, words]), [['user-1'], ['tool-1', 'end-op_1', 'text-1']]);
});

Deno.test('a later reply keyed by the app still follows the end before it', () => {
  const replyA: TranscriptBlock = { ...start, host: { row: 'a' } };
  const replyB: TranscriptBlock = { ...words, host: { row: 'b' } };
  const groups = groupTranscriptBlocks([replyA, end, replyB], undefined, (host) =>
    String(host.row),
  );
  assertEquals(
    groups.map((group) => group.blocks.map((block) => block.id)),
    [['tool-1', 'end-op_1', 'text-1']],
  );
  const closed = groupTranscriptBlocks([replyA, done, end, replyB], undefined, (host) =>
    String(host.row),
  );
  assertEquals(
    closed.map((group) => group.blocks.map((block) => block.id)),
    [['tool-1'], ['end-op_1', 'text-1']],
  );
});

Deno.test('a later reply keyed by the app follows the end and what it cited', () => {
  const replyA: TranscriptBlock = { ...start, host: { row: 'a' } };
  const endA: TranscriptBlock = { ...end, host: { row: 'a' } };
  const cited: TranscriptBlock = {
    id: 'end-op_1-sources',
    kind: 'citation',
    callId: 'c1',
    sources: [{ type: 'web', uri: 'https://example.com', title: 'A page' }],
    host: { row: 'a' },
  };
  const replyB: TranscriptBlock = { ...words, host: { row: 'b' } };
  const groups = groupTranscriptBlocks([replyA, done, endA, cited, replyB], undefined, (host) =>
    String(host.row),
  );
  assertEquals(
    groups.map((group) => group.blocks.map((block) => block.id)),
    [['tool-1'], ['end-op_1', 'end-op_1-sources', 'text-1']],
  );
});

Deno.test("a citation of another call is not the end's", () => {
  const other: TranscriptBlock = {
    id: 'cite-2',
    kind: 'citation',
    callId: 'c2',
    sources: [{ type: 'web', uri: 'https://example.com', title: 'A page' }],
    host: { row: 'a' },
  };
  const replyB: TranscriptBlock = { ...words, host: { row: 'b' } };
  const groups = groupTranscriptBlocks(
    [start, done, { ...end, host: { row: 'a' } }, other, replyB],
    undefined,
    (host) => String(host.row ?? ''),
  );
  assertEquals(
    groups.map((group) => group.blocks.map((block) => block.id)),
    [['tool-1'], ['end-op_1', 'cite-2'], ['text-1']],
  );
});

Deno.test('a call with its end is no longer a background job', () => {
  assertEquals(backgroundJobs([user, start]).length, 1);
  assertEquals(backgroundJobs([user, start, end]), []);
});

Deno.test('calls that ended between the same two turns stand in the order they ended', () => {
  const began = (op: string): TranscriptBlock => ({
    id: `tool-${op}`,
    kind: 'tool',
    tool: {
      ...CALL,
      operationId: op,
      state: { name: 'plan', callId: 'c1', phase: 'background', at: 5, readBack: 'running' },
    },
  });
  const ended = (op: string, endedAt: number): ToolEndBlocks => [
    { id: `end-${op}`, kind: 'tool-end', tool: { ...CALL, operationId: op, endedAt } },
  ];
  const later: TranscriptBlock = { id: 'done-2', kind: 'turn-done', endedAt: 20, workedMs: 2 };
  const saved = [user, began('a'), began('b'), done, words, later];
  const first = ended('a', 7);
  const second = ended('b', 8);
  for (const order of [
    [first, second],
    [second, first],
  ]) {
    const transcript = order.reduce(withToolEnd, saved as readonly TranscriptBlock[]);
    assertEquals(
      transcript.map((block) => block.id),
      ['user-1', 'tool-a', 'tool-b', 'done-1', 'end-a', 'end-b', 'text-1', 'done-2'],
    );
  }
});

Deno.test("an end row carries its call's access", () => {
  const call: Parameters<typeof toolEndBlocks>[0] = {
    id: 'tool-1',
    kind: 'tool',
    tool: { ...CALL, access: 'destructive' },
  };
  const [row] = toolEndBlocks(call, {
    operationId: 'op_1',
    tool: { name: 'plan', callId: 'c1', phase: 'complete', at: 6, output: {} },
  });
  assertEquals(row?.kind === 'tool-end' && row.tool.access, 'destructive');
});
