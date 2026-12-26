import { assertEquals } from '@std/assert';
import {
  blockWithoutToolData,
  historyFromTranscriptBlocks,
  type TranscriptBlock,
} from '../../src/interface/mod.ts';
import { transcriptBlockSchema } from '../../web/src/client/transcript-schema.ts';
import { toolEndBlocks } from '../../web/src/server/conversation-store.ts';

const CALL = { name: 'book_room', callId: 'c1', at: 1 } as const;

function started(readBack?: string): Extract<TranscriptBlock, { kind: 'tool' }> {
  return {
    id: 'b1',
    kind: 'tool',
    tool: {
      name: 'book_room',
      callId: 'c1',
      operationId: 'job-1',
      arguments: {},
      state: {
        ...CALL,
        phase: 'background',
        setBy: 'host',
        ...(readBack === undefined ? {} : { readBack }),
      },
    },
  };
}

const toolContents = (blocks: TranscriptBlock[]) =>
  historyFromTranscriptBlocks(blocks).flatMap((m) => (m.role === 'tool' ? [m.content] : []));

Deno.test("a host's start of a call that went on as a job reads back with or without what the model read", () => {
  for (const block of [started(), started('Waiting for sign-in.')]) {
    assertEquals(transcriptBlockSchema.parse(block), block);
  }
  const otherSetter = { ...CALL, phase: 'background', setBy: 'kernel' };
  assertEquals(
    transcriptBlockSchema.safeParse({
      ...started(),
      tool: { ...started().tool, state: otherSetter },
    }).success,
    false,
  );
});

Deno.test('history replays what the model read of a host-started call, and leaves out one it read nothing of', () => {
  assertEquals(toolContents([started('Waiting for sign-in.')]), ['Waiting for sign-in.']);
  assertEquals(toolContents([started()]), []);
});

Deno.test('history leaves out a host-started call the model read nothing of, and its end, with no result left alone', () => {
  const end = toolEndBlocks(started(), {
    operationId: 'job-1',
    tool: { ...CALL, operationId: 'job-1', phase: 'complete', at: 9, output: 'Booked.' },
  });
  assertEquals(historyFromTranscriptBlocks([started(), ...end]), []);
});

Deno.test('without tool data, a host-started call keeps where it stands, not what the model read', () => {
  const shown = blockWithoutToolData(started('Waiting for sign-in.'));
  assertEquals(shown?.kind === 'tool' ? shown.tool.state : undefined, {
    ...CALL,
    phase: 'background',
    setBy: 'host',
  });
});

function ended(
  state:
    | { phase: 'complete'; output: unknown; activityPast?: string }
    | { phase: 'error'; failure: { code: string; kind: 'failed'; message: string } },
  readBack?: string,
): Extract<TranscriptBlock, { kind: 'tool' }> {
  return {
    id: 'b2',
    kind: 'tool',
    tool: {
      name: 'book_room',
      callId: 'c2',
      arguments: {},
      state: {
        ...CALL,
        callId: 'c2',
        setBy: 'host',
        ...state,
        ...(readBack === undefined ? {} : { readBack }),
      },
    },
  };
}

const DONE = { phase: 'complete', output: { room: 4 }, activityPast: 'Booked room 4' } as const;
const FAILED = {
  phase: 'error',
  failure: { code: 'full', kind: 'failed', message: 'No room is free.' },
} as const;

Deno.test("a host's end of a call its run left running reads back, with or without what the model read", () => {
  for (const block of [ended(DONE), ended(FAILED), ended(DONE, 'Room 4.')]) {
    assertEquals(transcriptBlockSchema.parse(block), block);
  }
  const noFailure = { ...CALL, phase: 'error', setBy: 'host' };
  assertEquals(
    transcriptBlockSchema.safeParse({
      ...ended(FAILED),
      tool: { ...ended(FAILED).tool, state: noFailure },
    }).success,
    false,
  );
});

Deno.test("history leaves out a host's end the model read nothing of, and replays one it read", () => {
  assertEquals(toolContents([ended(DONE), ended(FAILED)]), []);
  assertEquals(toolContents([ended(DONE, 'Room 4.')]), ['Room 4.']);
});

Deno.test("without tool data, a host's end keeps its label and where it stands, not what it returned", () => {
  const shown = blockWithoutToolData(ended(DONE, 'Room 4.'));
  assertEquals(shown?.kind === 'tool' ? shown.tool.state : undefined, {
    ...CALL,
    callId: 'c2',
    setBy: 'host',
    phase: 'complete',
    output: null,
    activityPast: 'Booked room 4',
  });
});
