/// <reference lib="dom" />
import { defaultKernelScope, type ProfileDefinition, type TurnModel } from '../../mod.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import { createHttpTransport } from '../../web/src/client/transport.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { installDom, loadReact } from '../fixtures/react-page.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

/**
 * A chat of two replies, then typing, then a third reply token by token. Counts the messages drawn
 * through the reply and details slots, and the draws of the component that holds the chat. Prints
 * the counts as JSON.
 */

registerFixtureProviders(defaultKernelScope);

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'chat-render-count',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  inputs: { text: true },
  tools: { allow: [] },
  guardrails: { detect: 'ignore' },
};

/** Each reply's second token waits until the page asks for it. */
let release: (() => void) | undefined;
let answered = 0;
const WORDS = ['One', 'Two', 'Three'];
const model: TurnModel = {
  complete: () =>
    (async function* () {
      const word = WORDS[answered++] ?? 'More';
      yield { type: 'text' as const, text: word };
      if (word === 'Three') {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
        yield { type: 'text' as const, text: ' more' };
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      yield { type: 'done' as const, stop: { kind: 'completed' } };
    })(),
};

const handler = createTheoremHandler({
  operationRetentionMs: TEST_OPERATION_RETENTION_MS,
  profile: PROFILE,
  provider: () => fixtureHostOptions(model),
  conversationStore: createMemoryConversationStore(),
});
let cookie = '';
const transport = createHttpTransport({
  endpoint: 'https://app.test/api/theorem',
  fetch: async (url, init) => {
    const headers = new Headers(init?.headers);
    if (cookie) headers.set('cookie', cookie);
    const response = await handler(new Request(url, { ...init, headers }));
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return response;
  },
});
const iface = await transport.describe();
if (iface.type !== 'text') throw new Error('the profile is not a text profile');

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
const { TheoremChatComposer, TheoremChatTranscript } = await source('ui/TheoremChat.tsx');
const { act, createElement: h } = React;

const textOf = (blocks: readonly TranscriptBlock[]) =>
  blocks
    .map((block) => (block.kind === 'text' || block.kind === 'user-text' ? block.text : ''))
    .join('');

const rows: string[] = [];
// why: Slots keep their identity, as an app's must for a message to be left undrawn.
const slots = {
  reply: (reply: { blocks: TranscriptBlock[] }) => {
    rows.push(`reply:${textOf(reply.blocks).split(' ')[0]}`);
    return null;
  },
  details: (message: { sender: string; blocks: TranscriptBlock[] }) => {
    rows.push(`details:${message.sender}:${textOf(message.blocks)}`);
    return null;
  },
};

type Chat = {
  sendText(text: string): Promise<unknown>;
  shownBlocks: TranscriptBlock[];
  controller: {
    getState(): { draftText: string; pendingMessages: { id: string }[]; streaming: boolean };
    setDraftText(text: string): void;
    enqueue(kind: 'stash'): Promise<void>;
  };
  handlePendingRestore(id: string): Promise<void>;
};

let chat: Chat | undefined;
let owner = 0;
const input: { current: { insertText(text: string): void } | null } = { current: null };

function Page() {
  owner += 1;
  const held = useTheoremChat({ transport, iface });
  chat = held;
  return h(
    'div',
    null,
    h(TheoremChatTranscript, { chat: held, iface, slots }),
    h(TheoremChatComposer, { chat: held, iface, inputRef: input }),
  );
}

const host = document.body.appendChild(document.createElement('div'));
const root = createRoot(host);
await act(() => root.render(h(Page)));

const rest = () => act(() => new Promise((done) => setTimeout(done, 40)));
async function until(ready: () => boolean) {
  for (let tries = 0; !ready() && tries < 200; tries++) await rest();
  if (!ready()) throw new Error('the page did not get there');
}
const held = () => {
  if (!chat) throw new Error('no chat');
  return chat;
};
const field = () => host.querySelector('[contenteditable]') as HTMLElement;
const draft = () => held().controller.getState().draftText;

for (const prompt of ['first', 'second']) {
  await act(async () => {
    await held().sendText(prompt);
  });
  await rest();
}
// why: A message's copy button and time stay in view for a few seconds, then fade: let that pass.
await act(() => new Promise((done) => setTimeout(done, 4_500)));

const ownerBefore = owner;
rows.length = 0;
for (const part of ['a ', 'longer ', 'line']) {
  await act(() => input.current?.insertText(part));
  await rest();
}
const typing = {
  owner: owner - ownerBefore,
  rows: [...rows],
  field: field().textContent ?? '',
  draft: draft(),
};

// Enter sends the typed line, which starts the third reply.
await act(() => {
  field().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
});
await until(() => release !== undefined && textOf(held().shownBlocks).endsWith('Three'));
await act(() => new Promise((done) => setTimeout(done, 4_500)));
const sent = held()
  .shownBlocks.filter((block) => block.kind === 'user-text')
  .map((block) => (block.kind === 'user-text' ? block.text : ''))
  .at(-1);

rows.length = 0;
const next = release as () => void;
release = undefined;
await act(() => next());
await until(() => textOf(held().shownBlocks).endsWith('Three more'));
await rest();
const streaming = {
  rows: [...new Set(rows)],
  reply: textOf(held().shownBlocks).split('a longer line')[1],
};
await act(() => (release as unknown as () => void)());
await until(() => !held().controller.getState().streaming);

await act(() => held().controller.setDraftText('set aside'));
await act(() => held().controller.enqueue('stash'));
await rest();
const [stashed] = held().controller.getState().pendingMessages;
if (!stashed) throw new Error('nothing was stashed');
await act(() => held().handlePendingRestore(stashed.id));
await rest();
const restored = { field: field().textContent ?? '', draft: draft() };

await act(() => root.unmount());

// A page's own viewer over a list built anew on each draw: what it is given, draw by draw.
const { useMediaViewer } = await source('ui/media-viewer.tsx');
const { ToolMediaProvider } = await source('ui/tool-media.tsx');
const given: unknown[] = [];
let open: () => void = () => undefined;
let again: () => void = () => undefined;
const mediaViewer = ({ media }: { media: unknown }) => {
  given.push(media);
  return null;
};
function Gallery() {
  const [, setDraws] = React.useState(0);
  again = () => setDraws((draws: number) => draws + 1);
  const viewer = useMediaViewer([{ type: 'image', src: 'https://app.test/a.png', alt: 'a' }]);
  open = () => viewer.open();
  return viewer.element;
}
const gallery = createRoot(host);
await act(() => gallery.render(h(ToolMediaProvider, { mediaViewer }, h(Gallery))));
await act(() => again());
const closed = given.length;
await act(() => open());
await act(() => again());
const viewer = { closed, drawn: given.length > 1, lists: new Set(given).size };
await act(() => gallery.unmount());

// The viewer Theorem gives, which mounts already open.
let openAt: (index: number) => void = () => undefined;
const pictures = ['a', 'b'].map((alt) => ({
  type: 'image' as const,
  src: `https://app.test/${alt}.png`,
  alt,
}));
function Pictures() {
  const own = useMediaViewer(pictures);
  openAt = own.open;
  return own.element;
}
const plain = createRoot(host);
await act(() => plain.render(h(ToolMediaProvider, {}, h(Pictures))));
const seen = () =>
  [...document.querySelectorAll('dialog img')]
    .map((img) => img.getAttribute('alt'))
    .filter(Boolean);
const dialogs = () => document.querySelectorAll('dialog').length;
const shown = { before: dialogs(), first: [] as unknown[], closed: -1, second: [] as unknown[] };
await act(() => openAt(0));
shown.first = seen();
await act(() => {
  document.querySelector('dialog')?.dispatchEvent(new Event('cancel', { cancelable: true }));
  document
    .querySelector('dialog')
    ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
});
await rest();
shown.closed = dialogs();
await act(() => openAt(1));
shown.second = seen();
await act(() => plain.unmount());
console.log(JSON.stringify({ typing, streaming, sent, restored, viewer, shown }));
