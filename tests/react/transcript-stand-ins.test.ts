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

const blocks = [
  { id: 'u1', kind: 'user-text', text: 'Hi' },
  {
    id: 'a1',
    kind: 'tool',
    tool: { name: 'book_room', callId: 'call-1', state: { phase: 'running' } },
  },
  { id: 'a2', kind: 'text', text: 'On it.' },
];

function drawn(slots?: Record<string, unknown>, streaming = false): string {
  return renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks,
      streaming,
      handle: 'Concierge',
      stepLayout: 'inline',
      ...(slots ? { slots } : {}),
    }),
  );
}

Deno.test('without a stand-in the transcript draws its own', () => {
  const html = drawn();
  assertEquals(html.includes('Concierge'), true);
  assertEquals(/book room/i.test(html), true);
  assertEquals(html.includes('On it.'), true);
  assertEquals(drawn({}), html);
});

Deno.test("a host's stand-ins draw the name, the calls and the words", () => {
  const seen: unknown[] = [];
  const html = drawn(
    {
      name: (given: { handle: string; streaming: boolean }) => {
        seen.push(['name', given.handle, given.streaming]);
        return 'the-name';
      },
      toolCalls: (given: { list: { calls: { key: string }[] }; streaming: boolean }) => {
        seen.push(['calls', given.list.calls.map((call) => call.key), given.streaming]);
        return createElement('p', null, 'the-calls');
      },
      markdown: (given: { children: string }) => createElement('p', null, `md:${given.children}`),
    },
    true,
  );
  assertEquals(html.includes('the-name'), true);
  assertEquals(html.includes('the-calls'), true);
  assertEquals(html.includes('md:On it.'), true);
  assertEquals(seen.includes(undefined), false);
  assertEquals(seen[0], ['name', 'Concierge', true]);
  assertEquals(seen[1], ['calls', ['call-1'], true]);
});

Deno.test("a stand-in's call rows carry their whole call", () => {
  const seen: unknown[] = [];
  renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [
        {
          id: 'a1',
          kind: 'tool',
          tool: { name: 'book_room', callId: 'c1', access: 'destructive' },
        },
        { id: 'a2', kind: 'tool', tool: { name: 'old_call', callId: 'c2' } },
      ],
      handle: 'Concierge',
      stepLayout: 'inline',
      slots: {
        toolCalls: (given: { list: { calls: { tool: { name: string; access?: string } }[] } }) => {
          seen.push(...given.list.calls.map(({ tool }) => [tool.name, tool.access]));
          return null;
        },
      },
    }),
  );
  assertEquals(seen, [
    ['book_room', 'destructive'],
    ['old_call', undefined],
  ]);
});

Deno.test("a stand-in's call rows say how a background call stands", () => {
  const detached = (operationId: string) => ({
    id: `tool-${operationId}`,
    kind: 'tool',
    tool: {
      name: 'plan',
      callId: operationId,
      operationId,
      arguments: {},
      state: { name: 'plan', callId: operationId, phase: 'background', at: 5 },
    },
  });
  const seen = new Map<string, string | undefined>();
  renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [
        detached('over'),
        detached('going'),
        {
          id: 'end-over',
          kind: 'tool-end',
          tool: { name: 'plan', callId: 'over', operationId: 'over' },
        },
      ],
      handle: 'Concierge',
      stepLayout: 'inline',
      slots: {
        toolCalls: (given: { list: { calls: { key: string; background?: string }[] } }) => {
          for (const call of given.list.calls) {
            if (call.background) seen.set(call.key, call.background);
          }
          return null;
        },
      },
    }),
  );
  assertEquals(
    [...seen],
    [
      ['over', 'started'],
      ['going', 'running'],
    ],
  );
});

Deno.test("a stand-in's call rows carry each call's phase, and none for a call with no state", () => {
  const seen: (string | undefined)[] = [];
  const at = (phase: string) => ({
    name: 'book_room',
    callId: phase,
    at: 1,
    phase: phase === 'card' ? 'gate' : phase,
    ...(phase === 'gate' || phase === 'card'
      ? { gate: { kind: 'confirmation', tool: 'book_room' } }
      : {}),
  });
  renderToStaticMarkup(
    createElement(ChatTranscript, {
      // The turn's first gate is its card, so the row's gate is a second one.
      blocks: [
        ...['card', 'gate', 'cancel', 'unanswered', 'unknown'].map((phase) => ({
          id: `a-${phase}`,
          kind: 'tool',
          tool: { name: 'book_room', callId: phase, arguments: {}, state: at(phase) },
        })),
        { id: 'a-none', kind: 'tool', tool: { name: 'book_room', callId: 'none', arguments: {} } },
      ],
      handle: 'Concierge',
      stepLayout: 'inline',
      slots: {
        toolCalls: (given: { list: { calls: { phase?: string }[] } }) => {
          seen.push(...given.list.calls.map((call) => call.phase));
          return null;
        },
      },
    }),
  );
  assertEquals(seen, ['gate', 'cancel', 'unanswered', 'unknown', undefined]);
});
