import { assertEquals } from '@std/assert';
import {
  blockWithoutToolData,
  historyFromTranscriptBlocks,
  type TranscriptBlock,
} from '../../src/interface/mod.ts';
import { transcriptBlockSchema } from '../../web/src/client/transcript-schema.ts';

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

Deno.test('without tool data, a host-started call keeps where it stands, not what the model read', () => {
  const shown = blockWithoutToolData(started('Waiting for sign-in.'));
  assertEquals(shown?.kind === 'tool' ? shown.tool.state : undefined, {
    ...CALL,
    phase: 'background',
    setBy: 'host',
  });
});
