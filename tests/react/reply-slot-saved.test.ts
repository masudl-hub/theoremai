import { assert, assertEquals } from '@std/assert';
import { z } from 'zod';
import {
  defaultKernelScope,
  type ProfileDefinition,
  registerTool,
  type TurnModel,
} from '../../mod.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { createChatController } from '../../web/src/client/chat.ts';
import { createHttpTransport, type TheoremTransport } from '../../web/src/client/transport.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

registerFixtureProviders(defaultKernelScope);

registerTool({
  type: 'function',
  name: 'reply_slot_room',
  description: 'Find a free room',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.object({}),
  output: z.object({ room: z.string() }),
  handler: () => Promise.resolve({ room: 'r-1' }),
});

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'reply-slot-saved',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: ['reply_slot_room'] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

function roomModel(): TurnModel {
  return {
    complete: (request) =>
      (async function* () {
        if (request.history?.at(-1)?.role === 'tool') {
          yield { type: 'text' as const, text: 'Room r-1 is free.' };
          yield { type: 'done' as const, stop: { kind: 'completed' } };
          return;
        }
        yield {
          type: 'tool' as const,
          tool: { name: 'reply_slot_room', arguments: {}, callId: 'call-1' },
        };
        yield { type: 'done' as const, stop: { kind: 'tool' } };
      })(),
  };
}

/** The app's own value for a reply, from its server, made from the reply's tool output. */
function joinCard(blocks: readonly TranscriptBlock[]): TranscriptBlock[] {
  const call = blocks.find((block) => block.kind === 'tool');
  const state = call?.kind === 'tool' ? call.tool.state : undefined;
  assert(state?.phase === 'complete', 'the reply saved no settled call');
  const { room } = state.output as { room: string };
  assert(
    blocks.some((block) => block.kind === 'turn-done'),
    'the save has no turn-done block',
  );
  return blocks.map((block) =>
    block.kind === 'turn-done' ? { ...block, host: { card: 'join', room } } : block,
  );
}

function browserFor(
  handler: (request: Request) => Promise<Response>,
  jar: { cookie: string },
): TheoremTransport {
  return createHttpTransport({
    endpoint: 'https://app.test/api/theorem',
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      if (jar.cookie) headers.set('cookie', jar.cookie);
      const response = await handler(new Request(url, { ...init, headers }));
      const issued = response.headers.get('set-cookie');
      if (issued) jar.cookie = issued.split(';')[0];
      return response;
    },
  });
}

type Reply = { blocks: TranscriptBlock[]; host: unknown[] };

/** What the reply slot is given, and what it draws, for `blocks`. */
function slotOf(blocks: readonly TranscriptBlock[]) {
  const given: { host: unknown[]; calls: unknown[] }[] = [];
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks,
      handle: 'helper',
      slots: {
        reply: (reply: Reply) => {
          const calls = reply.blocks.flatMap((block) =>
            block.kind === 'tool' ? [[block.tool.name, block.tool.state]] : [],
          );
          given.push({ host: reply.host, calls });
          return createElement('mark', null, JSON.stringify(reply.host));
        },
      },
    }),
  );
  const marks = [...html.matchAll(/<mark>(.*?)<\/mark>/g)].map((match) => match[1]);
  return { given, marks };
}

Deno.test("a reply's host values from beforeSave reach the slot as the reply ends, and again after a reload", async () => {
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(roomModel()),
    conversationStore: createMemoryConversationStore(),
    beforeSave: (_at, reply) => Promise.resolve({ blocks: joinCard(reply.blocks), told: [] }),
  });
  const jar = { cookie: '' };
  const transport = browserFor(handler, jar);
  const iface = await transport.describe();
  assert(iface.type === 'text');
  let ref: string | undefined;
  const page = createChatController({
    iface,
    transport,
    onConversationChange: (next) => {
      ref = next;
    },
  });
  await page.sendText('Book a room');
  assertEquals(page.getState().failure, null);
  assert(ref, 'the reply named no conversation');

  const live = slotOf(page.getState().blocks);
  assertEquals(
    live.given.map((reply) => reply.host),
    [[{ card: 'join', room: 'r-1' }]],
  );
  assertEquals(live.given[0].calls.length, 1);

  const view = await browserFor(handler, jar).conversation({ conversation: ref });
  const reloaded = slotOf(view.transcript);
  assertEquals(reloaded.given, live.given);
  assertEquals(reloaded.marks, live.marks);
});
