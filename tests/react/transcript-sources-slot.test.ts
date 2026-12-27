import { assert, assertEquals } from '@std/assert';

// why: A slot's argument and what it draws show in the static markup, as transcript-ask-answers
// tests its slot; nothing here needs a DOM.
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
const done = { id: 'd1', kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 1, endedAt: 1 };
const reply = [call, words, cited, done];

type Row = {
  citations: readonly { title: string; href?: string; site?: string }[];
  blocks: readonly { id: string }[];
  message: readonly { id: string }[];
  streaming: boolean;
};

function draw(
  slots?: Record<string, unknown>,
  blocks = reply,
  streaming = false,
  inline = false,
): string {
  return renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [prompt, ...blocks],
      streaming,
      ...(inline ? { bodyKindPlacement: {} } : {}),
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

Deno.test('the slot is told the reply is still on its way', () => {
  const seen: Row[] = [];
  draw(
    {
      sources: (row: Row) => {
        seen.push(row);
        return null;
      },
    },
    [call, words, cited],
    true,
  );
  assertEquals(
    seen.map((row) => row.streaming),
    [true],
  );
});

/** A reply that cites, says more, and cites again. */
const more = { id: 'a4', kind: 'text', text: 'Then pot them up.' };
const later = {
  id: 'a5',
  kind: 'citation',
  sources: [{ type: 'web', title: 'Potting mix', uri: 'https://soil.example/mix' }],
};
const twice = [words, cited, more, later, done];

/** The runs of sources the slot is called with, each by its blocks' ids. */
function runsOf(inline: boolean): string[][] {
  const seen: Row[] = [];
  const keep = (row: Row) => {
    seen.push(row);
    return null;
  };
  draw({ sources: keep }, twice, false, inline);
  return seen.map((row) => row.blocks.map((b) => b.id));
}

Deno.test("a reply's sources are one row under its words, so the slot is called once", () => {
  assertEquals(runsOf(false), [['a3', 'a5']]);
});

Deno.test('with citations kept in place, the slot is called once for each run of them', () => {
  assertEquals(runsOf(true), [['a3'], ['a5']]);
});
