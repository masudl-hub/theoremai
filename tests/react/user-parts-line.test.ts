import { assertMatch } from '@std/assert';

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

Deno.test("a sent message's words and refs run on in one element, not a row each", () => {
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [
        {
          id: 'u1',
          kind: 'user-text',
          text: 'Done d1 noted',
          parts: [
            { type: 'text', text: 'Done ' },
            { type: 'ref', kind: 'document', id: 'd1' },
            { type: 'text', text: ' noted' },
          ],
        },
      ],
      renderRef: (ref: { id: string }) => createElement('mark', null, ref.id),
    }),
  );
  // why: The bubble holds one child, and the words and the ref are inside it.
  assertMatch(
    html,
    /class="astryx-chat-message-bubble [^>]*><div>Done <mark>d1<\/mark> noted<\/div><\/div>/,
  );
});
