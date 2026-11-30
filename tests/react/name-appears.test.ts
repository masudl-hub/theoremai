import { assertEquals } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const prompt = { id: 'u1', kind: 'user-text', text: 'Hi' };
const words = (text: string) => ({ id: 'a1', kind: 'text', text });
const call = { id: 'a2', kind: 'tool', tool: { name: 'find_room', state: { phase: 'running' } } };

/** Whether the reply's name is drawn. */
function named(blocks: unknown[], props: Record<string, unknown> = {}): boolean {
  const html: string = renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [prompt, ...blocks],
      streaming: true,
      handle: 'Concierge',
      showWorkStatus: false,
      stepLayout: 'inline',
      ...props,
    }),
  );
  return html.includes('>Concierge<');
}

Deno.test('by default a reply shows its name as soon as it starts', () => {
  assertEquals(named([]), true);
});

Deno.test('with-content keeps the name back until the reply has something to show', () => {
  const waits = { nameAppears: 'with-content' };
  assertEquals(named([], waits), false);
  assertEquals(named([words(' ')], waits), false);
  assertEquals(named([words('Hello')], waits), true);
  assertEquals(named([call], waits), true);
});

Deno.test('with-content names a reply whose work status shows', () => {
  assertEquals(named([], { nameAppears: 'with-content', showWorkStatus: true }), true);
});

Deno.test('with-content names a reply that has stopped', () => {
  assertEquals(named([words('Hello')], { nameAppears: 'with-content', streaming: false }), true);
});
