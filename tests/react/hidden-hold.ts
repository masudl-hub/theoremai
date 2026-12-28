/// <reference lib="dom" />
import { defaultKernelScope, type ProfileDefinition } from '../../mod.ts';
import type { ChatHold } from '../../web/src/client/chat.ts';
import { createHttpTransport } from '../../web/src/client/transport.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import { CHAT_MEDIA_LIMITS } from '../fixtures/models.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { installDom, loadReact } from '../fixtures/react-page.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

/**
 * A chat on hold whose composer hides the hold's words. Refuses a file, then tries a send. Prints
 * the composer's status at each step, and whether the model was asked, as JSON.
 */

registerFixtureProviders(defaultKernelScope);

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'hidden-hold',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  inputs: { text: true, attachments: { accept: ['image/png'] }, ...CHAT_MEDIA_LIMITS },
  tools: { allow: [] },
  guardrails: { detect: 'ignore' },
};

let asked = false;
const handler = createTheoremHandler({
  operationRetentionMs: TEST_OPERATION_RETENTION_MS,
  profile: PROFILE,
  provider: () =>
    fixtureHostOptions({
      complete: () =>
        (async function* () {
          asked = true;
          yield { type: 'done' as const, stop: { kind: 'completed' } };
        })(),
    }),
  conversationStore: createMemoryConversationStore(),
});
const transport = createHttpTransport({
  endpoint: 'https://app.test/api/theorem',
  fetch: (url, init) => handler(new Request(url, init)),
});
const iface = await transport.describe();

installDom();
for (const key of [
  'HTMLDivElement',
  'Text',
  'Range',
  'Selection',
  'NodeFilter',
  'DocumentFragment',
  'Event',
  'KeyboardEvent',
  'InputEvent',
]) {
  const value = (globalThis.window as unknown as Record<string, unknown>)[key];
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}

const { React, createRoot, source } = await loadReact();
const { useTheoremChat } = await source('hooks/use-theorem-chat.ts');
const { TheoremChatComposer } = await source('ui/TheoremChat.tsx');
const { act, createElement: h, useState } = React;

const HELD = { message: 'No messages left today.' };
let hide = () => {};

function Page() {
  const chat = useTheoremChat({ transport, iface, held: HELD, initialText: 'One more question' });
  const [hiddenHold, setHiddenHold] = useState(null as ChatHold | null);
  hide = () => setHiddenHold(chat.held);
  return h(TheoremChatComposer, { chat, iface, layout: 'row', hiddenHold });
}

const host = document.body.appendChild(document.createElement('div'));
const root = createRoot(host);
await act(() => root.render(h(Page)));
const status = () => host.querySelector('.theorem-composer-status')?.textContent ?? null;

const held = status();
await act(() => hide());
const hidden = status();

const input = host.querySelector<HTMLInputElement>('input[type="file"]');
if (!input) throw new Error('no file input');
const file = new File(['x'], 'notes.txt', { type: 'text/plain' });
Object.defineProperty(input, 'files', { value: [file], configurable: true });
await act(() => {
  input.dispatchEvent(new Event('change', { bubbles: true }));
});
const refused = status();

await act(() => host.querySelector<HTMLButtonElement>('button[aria-label="Send"]')?.click());
const tried = status();
await act(() => root.unmount());
console.log(JSON.stringify({ held, hidden, refused, tried, asked }));
