/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const key of [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLDivElement',
  'Text',
  'MutationObserver',
  'getComputedStyle',
  'matchMedia',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'IntersectionObserver',
  'DocumentFragment',
  'Event',
  'KeyboardEvent',
]) {
  const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
  const bound = /^(get|request|cancel|match)/.test(key)
    ? (value as (...args: unknown[]) => unknown).bind(win)
    : value;
  Object.defineProperty(globalThis, key, { value: bound, configurable: true, writable: true });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { createRoot } = await load(`${react}/react-dom/client.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { ToolMediaProvider } = await load('../../react/src/ui/tool-media.tsx');
const { ToolResult } = await load('../../react/src/ui/ToolResult.tsx');
const { VoiceSlot } = await load('../../react/src/ui/VoicePart.tsx');
const { act, createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

type Voice = { src: string; mimeType: string; from: 'user' | 'assistant' };

const sent = { id: 'u1', kind: 'user-voice', name: 'a.webm', mimeType: 'audio/webm', data: 'AAAA' };
const saved = {
  id: 'u2',
  kind: 'user-voice',
  type: 'audio',
  name: 'b.m4a',
  mimeType: 'audio/m4a',
  uri: 'saved:b',
};
const spoken = { id: 'a1', kind: 'media', mimeType: 'audio/wav', data: 'BBBB' };
const spokenSaved = {
  id: 'a2',
  kind: 'media',
  type: 'audio',
  mimeType: 'audio/mpeg',
  uri: 'saved:c',
};
const clip = [{ type: 'audio', mimeType: 'audio/ogg', data: 'CCCC' }];
const done = { id: 'd1', kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 1, endedAt: 1 };
const blocks = [sent, saved, spoken, spokenSaved, done];

/** Each place a transcript draws a voice note, in order. */
const NOTES: Voice[] = [
  { src: 'data:audio/webm;base64,AAAA', mimeType: 'audio/webm', from: 'user' },
  { src: 'https://files.example/saved:b', mimeType: 'audio/m4a', from: 'user' },
  { src: 'data:audio/wav;base64,BBBB', mimeType: 'audio/wav', from: 'assistant' },
  { src: 'https://files.example/saved:c', mimeType: 'audio/mpeg', from: 'assistant' },
];

const resolveMedia = ({ uri }: { uri: string }) => `https://files.example/${uri}`;

/** What `element` shows once each saved file has its address. */
async function shown(element: unknown): Promise<string> {
  const host = document.createElement('div');
  const root = createRoot(host);
  await act(() => root.render(element));
  const html = host.innerHTML;
  await act(() => root.unmount());
  return html;
}

function draw(slots?: Record<string, unknown>): Promise<string> {
  const transcript = createElement(ChatTranscript, {
    blocks,
    streaming: false,
    handle: 'Orchid',
    ...(slots ? { slots } : {}),
  });
  return shown(createElement(ToolMediaProvider, { resolveMedia }, transcript));
}

const countOf = (html: string, words: string) => html.split(words).length - 1;

Deno.test("without the slot, each voice note is Theorem's", async () => {
  assertEquals(countOf(await draw(), '<audio'), NOTES.length);
});

Deno.test("the slot gets each note's address, type and whose it is, and draws in its place", async () => {
  const seen = new Map<string, Voice>();
  const html = await draw({
    voice: (voice: Voice) => {
      seen.set(voice.src, voice);
      return createElement('i', null, `Player ${voice.mimeType}`);
    },
  });
  assertEquals(
    NOTES.map((note) => seen.get(note.src)),
    NOTES,
  );
  assertEquals(countOf(html, '<i>Player audio/'), NOTES.length);
  assertEquals(countOf(html, '<audio'), 0);
});

Deno.test("the slot can keep Theorem's part and add to it", async () => {
  const html = await draw({
    voice: (_voice: Voice, standard: unknown) =>
      createElement('figure', null, standard, createElement('figcaption', null, 'Said')),
  });
  assertEquals(countOf(html, '<audio'), NOTES.length);
  assertEquals(countOf(html, 'Said'), NOTES.length);
});

Deno.test('a null slot draws no voice note', async () => {
  assertEquals(countOf(await draw({ voice: null }), '<audio'), 0);
});

Deno.test("a clip in a call's result takes the slot too, and is Theorem's outside a transcript", async () => {
  const result = createElement(ToolResult, { output: null, parts: clip });
  const player = ({ mimeType, from }: Voice) =>
    createElement('i', null, `Player ${mimeType} ${from}`);
  const inTranscript = await shown(createElement(VoiceSlot.Provider, { value: player }, result));
  assert(inTranscript.includes('<i>Player audio/ogg assistant</i>'));
  assert(!inTranscript.includes('<audio'));
  assert((await shown(result)).includes('<audio'));
});
