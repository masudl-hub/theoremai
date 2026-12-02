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

const done = {
  id: 'a1',
  kind: 'tool',
  tool: {
    name: 'save_note',
    callId: 'c1',
    activity: 'saving the note',
    activityPast: 'saved the note and wrote a list',
    state: { phase: 'complete', name: 'save_note', callId: 'c1', at: 1, output: {} },
  },
};

const blocks = [{ id: 'u1', kind: 'user-text', text: 'Hi' }, done];

function drawn(props: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks,
      streaming: false,
      handle: 'Concierge',
      stepLayout: 'inline',
      ...props,
    }),
  );
}

Deno.test('a call row shows its label as written by default', () => {
  const html = drawn();
  assertEquals(html.includes('saved the note and wrote a list'), true);
  assertEquals(html.includes('Saved the note'), false);
});

Deno.test("'sentence' raises the first character of the label only", () => {
  const html = drawn({ toolLabelCase: 'sentence' });
  assertEquals(html.includes('Saved the note and wrote a list'), true);
  assertEquals(html.includes('saved the note and wrote a list'), false);
});

Deno.test("'lower' lowercases the whole label, filled-in text included", () => {
  const titled = {
    ...done,
    tool: { ...done.tool, activityPast: 'Brought back Revive Plant' },
  };
  const html = drawn({ blocks: [blocks[0], titled], toolLabelCase: 'lower' });
  assertEquals(html.includes('brought back revive plant'), true);
  assertEquals(html.includes('Revive Plant'), false);
});

Deno.test('a provider above the transcript sets the case; the transcript keeps it', () => {
  const html = renderToStaticMarkup(
    createElement(
      TheoremLabelsProvider,
      { toolLabelCase: 'sentence' },
      createElement(ChatTranscript, {
        blocks,
        streaming: false,
        handle: 'Concierge',
        stepLayout: 'inline',
      }),
    ),
  );
  assertEquals(html.includes('Saved the note and wrote a list'), true);
});
