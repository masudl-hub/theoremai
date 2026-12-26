/// <reference lib="dom" />
import { z } from 'zod';
import {
  defaultKernelScope,
  type ProfileDefinition,
  registerTool,
  type TurnModel,
} from '../../mod.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { createChatController } from '../../web/src/client/chat.ts';
import { createHttpTransport } from '../../web/src/client/transport.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { installDom, loadReact } from '../fixtures/react-page.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

/**
 * A page that sends a turn, then a reload that mounts `TheoremChat` on the saved conversation
 * with a reply slot and a composer notice. Prints what the slot drew, and whether the notice
 * showed, as JSON. Run with `--unstable-sloppy-imports`:
 * the built theme imports its icons as `.js`.
 */

registerFixtureProviders(defaultKernelScope);

registerTool({
  type: 'function',
  name: 'theorem_chat_room',
  description: 'Find a free room',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.object({}),
  output: z.object({ room: z.string() }),
  handler: () => Promise.resolve({ room: 'r-2' }),
});

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'theorem-chat-reload',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: ['theorem_chat_room'] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

function roomModel(): TurnModel {
  return {
    complete: (request) =>
      (async function* () {
        if (request.history?.at(-1)?.role === 'tool') {
          yield { type: 'text' as const, text: 'Room r-2 is free.' };
          yield { type: 'done' as const, stop: { kind: 'completed' } };
          return;
        }
        yield {
          type: 'tool' as const,
          tool: { name: 'theorem_chat_room', arguments: {}, callId: 'call-1' },
        };
        yield { type: 'done' as const, stop: { kind: 'tool' } };
      })(),
  };
}

/** The server's value for the reply, made from the reply's tool output. */
function joinCard(blocks: readonly TranscriptBlock[]): TranscriptBlock[] {
  const call = blocks.find((block) => block.kind === 'tool');
  const state = call?.kind === 'tool' ? call.tool.state : undefined;
  if (state?.phase !== 'complete') throw new Error('the reply saved no settled call');
  const { room } = state.output as { room: string };
  return blocks.map((block) =>
    block.kind === 'turn-done' ? { ...block, host: { card: 'join', room } } : block,
  );
}

const handler = createTheoremHandler({
  operationRetentionMs: TEST_OPERATION_RETENTION_MS,
  profile: PROFILE,
  provider: () => fixtureHostOptions(roomModel()),
  conversationStore: createMemoryConversationStore(),
  beforeSave: (_at, reply) => Promise.resolve({ blocks: joinCard(reply.blocks), told: [] }),
});
const jar = { cookie: '' };
const browser = () =>
  createHttpTransport({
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

const transport = browser();
const iface = await transport.describe();
if (iface.type !== 'text') throw new Error('the profile is not a text profile');
let ref: string | undefined;
const page = createChatController({
  iface,
  transport,
  onConversationChange: (next) => {
    ref = next;
  },
});
await page.sendText('Book a room');
if (page.getState().failure || !ref) throw new Error('the turn did not save');

installDom();
const { React, createRoot, source } = await loadReact();
const { TheoremChat } = await source('ui/TheoremChat.tsx');
const { act, createElement } = React;

const given: unknown[] = [];
const host = document.body.appendChild(document.createElement('div'));
const root = createRoot(host);
await act(() =>
  root.render(
    createElement(TheoremChat, {
      transport: browser(),
      conversation: ref,
      composerNotice: { type: 'warning', message: 'Two messages left today.' },
      transcript: {
        slots: {
          reply: (reply: { host: unknown[] }) => {
            given.push(reply.host);
            return createElement('mark', null, JSON.stringify(reply.host));
          },
        },
      },
    }),
  ),
);
const marks = () => [...host.querySelectorAll('mark')].map((mark) => mark.textContent);
for (let tries = 0; marks().length === 0 && tries < 100; tries++) {
  await act(() => new Promise((done) => setTimeout(done, 10)));
}
const drawn = marks();
const noticed = host.textContent?.includes('Two messages left today.');
await act(() => root.unmount());
console.log(JSON.stringify({ marks: drawn, given: given.at(-1), noticed }));
