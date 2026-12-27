/** What a tool makes for the person, through the web server: sent, read again, and rewound to. */

import { assert, assertEquals } from '@std/assert';
import { z } from 'zod';
import type { RenderedItem, TurnModel } from '../../mod.ts';
import { TEST_OPENAI_KEY } from '../../src/guardrails/corpus/secrets.ts';
import type { DetectSpec } from '../../src/guardrails/detectors.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { registerTool } from '../../src/kernel/default-scope.ts';
import { type ChatLineSink, createHttpTransport } from '../../web/src/client/transport.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import '../fixtures/test-host.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

/** Each call of `draw_web_note`, by its source: its id, and the item it was told it draws. */
const told = new Map<string, { callId?: string; renders?: RenderedItem }>();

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
  handler: ({ source }: { source: string }, ctx) => {
    told.set(source, { callId: ctx.callId, renders: ctx.renders });
    if (source === 'broken') throw new Error('the source does not draw');
    return { ok: true };
  },
});

const CARD_INPUT = {
  title: 'Your trip',
  questions: [{ id: 'who', kind: 'textarea', label: 'Who comes?' }],
};

let apps = 0;

/** One call of `draw_web_note`, or the card of questions. */
type Call = { replaces: number; source: string } | 'ask';

/** A chat whose first reply makes `calls` one after another, over a store that keeps it. */
function drawingApp(calls: Call[], showData: boolean, detect: DetectSpec | 'ignore' = 'ignore') {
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
            callId: `call-${step}`,
            ...(call === 'ask'
              ? { name: 'ask_user_question', arguments: CARD_INPUT }
              : {
                  name: 'draw_web_note',
                  arguments: { ...call, hidden: 'not for the person' },
                }),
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
      id: `web-renderable-${apps++}`,
      identity: { handle: 'helper', system: 'You reply.' },
      models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
      tools: { allow: ['draw_web_note', 'ask_user_question'], showData },
      inputs: { text: true },
      guardrails: { detect },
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

Deno.test('a tool is told which item it draws, and the call that first drew it, failed or not', async () => {
  const transport = drawingApp(
    [
      { replaces: 0, source: 'one' },
      { replaces: 0, source: 'broken' },
      { replaces: 2, source: 'two' },
      { replaces: 1, source: 'one again' },
      { replaces: 2, source: 'two again' },
    ],
    false,
  );
  told.clear();
  await transport.turn({ input: { text: 'Draw' } }, () => {});
  const first = told.get('one')?.callId;
  const failed = told.get('broken')?.callId;
  assert(first && failed && first !== failed);
  assertEquals(
    [...told].map(([source, { renders }]) => [source, renders]),
    [
      ['one', { number: 1 }],
      ['broken', { number: 2 }],
      ['two', { number: 2, replaces: failed }],
      ['one again', { number: 1, replaces: first }],
      ['two again', { number: 2, replaces: failed }],
    ],
  );
});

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

Deno.test('the card of questions shows with showData false, live and opened later, without its input', async () => {
  const transport = drawingApp(['ask'], false);
  let ref = '';
  const lines: Parameters<ChatLineSink>[0][] = [];
  await transport.turn({ input: { text: 'Plan a trip' } }, (line) => {
    lines.push(line);
    if (line.type === 'conversation') ref = line.ref;
  });
  const live = lines.flatMap((line) => (line.type === 'client_renderable' ? [line.content] : []));
  assertEquals(live.length, 1);
  assertEquals(live[0]?.kind, 'questions');
  const { transcript } = await transport.conversation({ conversation: ref });
  assertEquals(
    made(transcript).map(({ content }) => content),
    live,
  );
  const calls = transcript.flatMap((block) => (block.kind === 'tool' ? [block.tool] : []));
  assertEquals(JSON.stringify(calls).includes('Who comes?'), false);
});

for (const action of ['block', 'redact'] as const) {
  Deno.test(`words the reply would ${action} never reach the page, live or opened later`, async () => {
    const transport = drawingApp([{ replaces: 0, source: `key ${TEST_OPENAI_KEY}` }], false, {
      credentials: { at: { reply: action, tool_arguments_function: 'ignore' } },
    });
    let ref = '';
    const lines: Parameters<ChatLineSink>[0][] = [];
    await transport.turn({ input: { text: 'Draw' } }, (line) => {
      lines.push(line);
      if (line.type === 'conversation') ref = line.ref;
    });
    const { transcript } = await transport.conversation({ conversation: ref });
    assertEquals(JSON.stringify([lines, transcript]).includes(TEST_OPENAI_KEY), false);
    assertEquals(made(transcript).length, action === 'block' ? 0 : 1);
  });
}
