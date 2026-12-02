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
const reason = 'The booking system turned this down.';
const failed = {
  id: 'a1',
  kind: 'tool',
  tool: {
    name: 'book_room',
    activityPast: 'could not book the room',
    state: {
      phase: 'error',
      failure: { code: 'full', kind: 'failed', message: 'room full', error: reason },
    },
  },
};

function drawn(props: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [prompt, failed],
      streaming: false,
      handle: 'Concierge',
      stepLayout: 'inline',
      ...props,
    }),
  );
}

Deno.test('by default a failed call says what failed and why', () => {
  const html = drawn();
  assertEquals(html.includes('Could not book the room'), true);
  assertEquals(html.includes(reason), true);
});

Deno.test('a failure kind the host leaves out says only what failed', () => {
  for (const kinds of [[], ['cancelled', 'declined']]) {
    const html = drawn({ toolFailureReasonKinds: kinds });
    assertEquals(html.includes('Could not book the room'), true);
    assertEquals(html.includes(reason), false);
  }
});

Deno.test('a failure kind the host names still says why', () => {
  assertEquals(drawn({ toolFailureReasonKinds: ['failed'] }).includes(reason), true);
});
