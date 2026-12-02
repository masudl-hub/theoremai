import { assertEquals } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { TheoremLabelsProvider } = await load('../../react/src/ui/labels-provider.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const prompt = { id: 'u1', kind: 'user-text', text: 'Hi' };

function callIn(state: Record<string, unknown> | undefined) {
  return {
    id: 'a1',
    kind: 'tool',
    tool: { name: 'book_room', callId: 'c1', arguments: {}, ...(state ? { state } : {}) },
  };
}

function drawn(
  state: Record<string, unknown> | undefined,
  labels?: Record<string, string>,
): string {
  const transcript = createElement(ChatTranscript, {
    blocks: [prompt, callIn(state)],
    streaming: false,
    handle: 'Concierge',
    stepLayout: 'inline',
  });
  return renderToStaticMarkup(
    labels
      ? createElement(TheoremLabelsProvider, { labels: { en: labels }, children: transcript })
      : transcript,
  );
}

Deno.test('a call still to run is drawn as waiting', () => {
  assertEquals(drawn(undefined).includes('aria-label="Loading"'), true);
});

Deno.test('a cancelled call is drawn settled, in the failed look, with its own words', () => {
  const html = drawn({ phase: 'cancel', at: 1 });
  assertEquals(html.includes('aria-label="Loading"'), false);
  assertEquals(html.includes('>cancelled<'), true);
  assertEquals(html.includes('Error: cancelled'), true);
});

Deno.test("a cancelled call's words are the host's when it sets them", () => {
  const html = drawn(
    { phase: 'cancel', at: 1 },
    { '@theorem.transcript.tool_cancelled': 'stopped' },
  );
  assertEquals(html.includes('>stopped<'), true);
  assertEquals(html.includes('cancelled'), false);
});
