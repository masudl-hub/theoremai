import { assertMatch, assertStringIncludes } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { createElement } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

// why: The bubble holds one child, which keeps the typed line breaks and runs refs on with the words.
function bubbleHolds(html: string, words: string): void {
  assertStringIncludes(html, `><div style="white-space:pre-wrap">${words}</div></div>`);
  assertMatch(html, /class="astryx-chat-message-bubble [^>]*><div style="white-space:pre-wrap">/);
}

const draw = (block: Record<string, unknown>) =>
  renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [{ id: 'u1', kind: 'user-text', ...block }],
      renderRef: (ref: { id: string }) => createElement('mark', null, ref.id),
    }),
  );

Deno.test("a sent message's words and refs run on in one element, line breaks kept", () => {
  const html = draw({
    text: 'Done\nd1 noted',
    parts: [
      { type: 'text', text: 'Done\n' },
      { type: 'ref', kind: 'document', id: 'd1' },
      { type: 'text', text: ' noted' },
    ],
  });
  bubbleHolds(html, 'Done\n<mark>d1</mark> noted');
});

Deno.test('a sent message with no refs keeps its line breaks', () => {
  bubbleHolds(draw({ text: 'One\n\nTwo' }), 'One\n\nTwo');
});
