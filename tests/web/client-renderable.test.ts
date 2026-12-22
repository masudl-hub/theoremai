/** What a tool makes for the person, through the web server: sent, read again, and rewound to. */

import { assert, assertEquals } from '@std/assert';
import { z } from 'zod';
import type { TurnModel } from '../../mod.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { registerTool } from '../../src/kernel/default-scope.ts';
import { type ChatLineSink, createHttpTransport } from '../../web/src/client/transport.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import '../fixtures/test-host.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

registerTool({
  type: 'function',
  name: 'draw_web_note',
  description: 'Draws a note.',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  clientRenderable: { input: ['source'] },
  input: z.object({ source: z.string(), hidden: z.string() }),
  output: z.object({ ok: z.boolean() }),
  handler: ({ source }: { source: string }) => {
    if (source === 'broken') throw new Error('the source does not draw');
    return { ok: true };
  },
});

/** A chat whose first reply makes `calls` one after another, over a store that keeps it. */
function drawingApp(calls: { replaces: number; source: string }[], showData: boolean) {
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      await Promise.resolve();
      const call = calls[step];
      step += 1;
      if (call) {
        yield {
          type: 'tool',
          tool: {
            name: 'draw_web_note',
            callId: `call-${step}`,
            arguments: { ...call, hidden: 'not for the person' },
          },
        };
        yield { type: 'done', stop: { kind: 'tool' } };
        return;
      }
      yield { type: 'text', text: 'There it is.' };
      yield { type: 'done', stop: { kind: 'completed' } };
    },
  };
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    conversationStore: createMemoryConversationStore(),
    profile: {
      type: 'text',
      id: `web-renderable-${showData}`,
      identity: { handle: 'helper', system: 'You reply.' },
      models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
      tools: { allow: ['draw_web_note'], showData },
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    },
    provider: () => fixtureHostOptions(model),
  });
  let cookie = '';
  return createHttpTransport({
    endpoint: 'http://host.test/api/theorem',
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      if (cookie) headers.set('cookie', cookie);
      const response = await handler(new Request(url, { ...init, headers }));
      cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return response;
    },
  });
}

const made = (blocks: readonly TranscriptBlock[]) =>
  blocks.flatMap((block) => (block.kind === 'client-renderable' ? [block] : []));

for (const showData of [true, false]) {
  Deno.test(`the page gets what a tool made, live and opened later, with showData ${showData}`, async () => {
    const transport = drawingApp(
      [
        { replaces: 0, source: 'v1' },
        { replaces: 1, source: 'v2' },
        { replaces: 1, source: 'broken' },
      ],
      showData,
    );
    let ref = '';
    const lines: Parameters<ChatLineSink>[0][] = [];
    await transport.turn({ input: { text: 'Draw' } }, (line) => {
      lines.push(line);
      if (line.type === 'conversation') ref = line.ref;
    });
    assertEquals(
      lines.flatMap((line) => (line.type === 'client_renderable' ? [line.content] : [])),
      [{ source: 'v1' }, { source: 'v2' }],
    );
    const { transcript } = await transport.conversation({ conversation: ref });
    assertEquals(
      made(transcript).map(({ content }) => content),
      [{ source: 'v2' }],
    );
    const said = JSON.stringify([lines, transcript]);
    assertEquals(said.includes('not for the person'), showData);
  });
}

Deno.test('a chat cut at what a tool made keeps it, and the call that made it', async () => {
  const transport = drawingApp([{ replaces: 0, source: 'v1' }], false);
  let ref = '';
  await transport.turn({ input: { text: 'Draw' } }, (line) => {
    if (line.type === 'conversation') ref = line.ref;
  });
  const [drawn] = made((await transport.conversation({ conversation: ref })).transcript);
  assert(drawn);
  const cut = await transport.rewind({ conversation: ref, after: drawn.id });
  assertEquals(
    cut.view.transcript.map(({ kind }) => kind),
    ['user-text', 'tool', 'client-renderable'],
  );
  const { transcript } = await transport.conversation({ conversation: cut.conversation });
  assertEquals(made(transcript), [drawn]);
});
