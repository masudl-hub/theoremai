import { assert, assertEquals } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const prompt = { id: 'u1', kind: 'user-text', text: 'How do I root the cuttings?' };
const call = {
  id: 'tool-op-1',
  kind: 'tool',
  tool: { name: 'research_topics', callId: 'call-1', state: { phase: 'complete', output: {} } },
};
const words = { id: 'a2', kind: 'text', text: 'Callus the cut ends first.' };
const cited = {
  id: 'a3',
  kind: 'citation',
  sources: [
    { type: 'web', title: 'Rooting cuttings', uri: 'https://garden.example/rooting' },
    { type: 'web', title: 'Winter light', uri: 'https://light.example/winter' },
  ],
};
const reply = [call, words, cited];

type Row = {
  citations: readonly { title: string; href?: string; site?: string }[];
  blocks: readonly { id: string }[];
  message: readonly { id: string }[];
  streaming: boolean;
};

function draw(slots?: Record<string, unknown>): string {
  return renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [prompt, ...reply],
      streaming: false,
      handle: 'Orchid',
      ...(slots ? { slots } : {}),
    }),
  );
}

Deno.test("without the slot, a reply's sources show as Theorem's chips", () => {
  const html = draw();
  assert(html.includes('Rooting cuttings'));
  assert(html.includes('aria-label="Sources"'));
});

Deno.test("the slot gets the row's sources and the reply, and draws in the chips' place", () => {
  const seen: Row[] = [];
  const html = draw({
    sources: (row: Row) => {
      seen.push(row);
      return createElement('a', { href: '#report' }, `${row.citations.length} sources · Read`);
    },
  });
  assertEquals(seen.length, 1);
  const [row] = seen;
  assertEquals(
    row?.citations.map((c) => [c.title, c.site]),
    [
      ['Rooting cuttings', 'garden.example'],
      ['Winter light', 'light.example'],
    ],
  );
  assertEquals(
    row?.blocks.map((b) => b.id),
    ['a3'],
  );
  assertEquals(
    row?.message.map((b) => b.id),
    ['tool-op-1', 'a2', 'a3'],
  );
  assertEquals(row?.streaming, false);
  assert(html.includes('2 sources · Read'));
  assert(!html.includes('aria-label="Sources"'));
});

Deno.test("the slot can keep Theorem's chips and add to them", () => {
  const html = draw({
    sources: (_row: Row, standard: unknown) =>
      createElement('span', null, standard, createElement('a', { href: '#report' }, 'Read')),
  });
  assert(html.includes('aria-label="Sources"'));
  assert(html.includes('href="#report"'));
});

Deno.test('a null slot draws no sources', () => {
  const html = draw({ sources: null });
  assert(!html.includes('Rooting cuttings'));
  assert(html.includes('Callus the cut ends first.'));
});
