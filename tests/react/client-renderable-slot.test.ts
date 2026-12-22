import { assertEquals } from '@std/assert';
import type { ClientRenderableBlock, TranscriptBlock } from '../../src/interface/mod.ts';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const drawing: ClientRenderableBlock = {
  id: 'r1',
  kind: 'client-renderable',
  name: 'draw_note',
  callId: 'c1',
  content: { source: 'the note' },
};
const blocks: TranscriptBlock[] = [
  { id: 'u1', kind: 'user-text', text: 'Draw it' },
  drawing,
  { id: 't1', kind: 'text', text: 'There it is.' },
];

const drawn = (clientRenderable?: (block: ClientRenderableBlock) => unknown): string =>
  renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks,
      streaming: false,
      handle: 'Orchid',
      ...(clientRenderable ? { slots: { clientRenderable } } : {}),
    }),
  );

Deno.test("the app's slot draws what a call made for the person, before the words after it", () => {
  const html = drawn((block) => createElement('figure', null, String(block.content?.source)));
  const at = html.indexOf('<figure>the note</figure>');
  assertEquals(at >= 0 && at < html.indexOf('There it is.'), true);
});

Deno.test('with no slot, what a call made for the person is left out', () => {
  assertEquals(drawn().includes('the note'), false);
});
