import { assert, assertEquals, assertStringIncludes } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { ActionCard } = await load('../../react/src/ui/ToolGateCard.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

type Reply = { blocks: { id: string; kind: string }[]; host: unknown[]; streaming: boolean };

const lookup = {
  id: 'a2',
  kind: 'tool',
  tool: {
    name: 'find_room',
    callId: 'call-1',
    arguments: { day: 'mon' },
    state: {
      phase: 'complete',
      callId: 'call-1',
      name: 'find_room',
      at: 1,
      output: { room: 'r-1' },
    },
  },
};
const BLOCKS = [
  { id: 'u1', kind: 'user-text', text: 'Book a room' },
  { id: 'a1', kind: 'text', text: 'Looking.' },
  lookup,
  { id: 'a3', kind: 'text', text: 'Room r-1 is free.', host: { card: 'join', room: 'r-1' } },
  { id: 'd1', kind: 'turn-done', stop: { kind: 'completed' }, host: { saved: 'row-9' } },
  { id: 'u2', kind: 'user-text', text: 'Thanks' },
  { id: 'a4', kind: 'text', text: 'You are welcome.' },
];

const draw = (props: Record<string, unknown>) =>
  renderToStaticMarkup(createElement(ChatTranscript, { blocks: BLOCKS, ...props }));

function drawn(): { html: string; replies: Reply[] } {
  const replies: Reply[] = [];
  const html = draw({
    slots: {
      reply: (reply: Reply) => {
        replies.push(reply);
        return createElement('mark', null, `slot ${replies.length}`);
      },
    },
  });
  return { html, replies };
}

Deno.test('a transcript with no reply slot draws nothing under a reply', () => {
  const bare = draw({});
  assertEquals(draw({ slots: {} }), bare);
  assertEquals(draw({ slots: { reply: null } }), bare);
  assertEquals(draw({ slots: { reply: () => null } }), bare);
});

Deno.test("the reply slot is given each reply's blocks and its blocks' host values, in order", () => {
  const { replies } = drawn();
  assertEquals(replies.length, 2);
  const [first, second] = replies;
  assertEquals(
    first.blocks.map((block) => block.id),
    ['a1', 'a2', 'a3'],
  );
  assertEquals(first.host, [{ card: 'join', room: 'r-1' }, { saved: 'row-9' }]);
  assertEquals(first.streaming, false);
  assertEquals(first.blocks[1], lookup);
  assertEquals(
    second.blocks.map((block) => block.id),
    ['a4'],
  );
  assertEquals(second.host, []);
});

Deno.test('the reply slot draws under its reply, inside its message', () => {
  const { html } = drawn();
  const answer = html.indexOf('Room r-1 is free.');
  const slot = html.indexOf('<mark>slot 1</mark>');
  const next = html.indexOf('Thanks');
  assert(answer >= 0 && slot > answer && next > slot, 'the slot is not under its reply');
  assertStringIncludes(html, '<mark>slot 2</mark>');
  assertEquals(html.split('<mark>').length - 1, 2);
});

Deno.test('a reply that is still on its way is given to the slot as streaming', () => {
  const replies: Reply[] = [];
  renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [
        { id: 'u1', kind: 'user-text', text: 'Hi' },
        { id: 'a1', kind: 'text', text: 'Hel' },
      ],
      streaming: true,
      slots: {
        reply: (reply: Reply) => {
          replies.push(reply);
          return null;
        },
      },
    }),
  );
  assertEquals(
    replies.map((reply) => [reply.streaming, reply.host]),
    [[true, []]],
  );
});

Deno.test("a host's card in the slot is built on ActionCard, the frame the gate cards use", () => {
  const html = draw({
    slots: {
      reply: (reply: { host: { card?: string; room?: string }[] }) => {
        const join = reply.host.find((value) => value.card === 'join');
        return join
          ? createElement(ActionCard, {
              title: `Join ${join.room}`,
              icon: createElement('i', null, 'icon'),
              tag: createElement('b', null, 'Now'),
              actions: createElement('button', null, 'Join'),
              children: createElement('p', null, 'The call is open.'),
            })
          : null;
      },
    },
  });
  const card = html.slice(html.indexOf('astryx-card'));
  for (const part of [
    '<i>icon</i>',
    'Join r-1',
    '<b>Now</b>',
    '<p>The call is open.</p>',
    '<button>Join</button>',
  ]) {
    assertStringIncludes(card, part);
  }
  assertEquals(html.split('astryx-card ').length - 1, 1);
});

type Message = { sender: string; blocks: { id: string }[]; host: unknown[] };

const drawnDetails = (props: Record<string, unknown>) => {
  const messages: Message[] = [];
  const html = draw({
    ...props,
    slots: {
      details: (message: Message) => {
        messages.push(message);
        return createElement('mark', null, `detail ${messages.length}`);
      },
    },
  });
  return { html, messages };
};

const ids = (messages: Message[]) =>
  messages.map((message) => [message.sender, ...message.blocks.map((block) => block.id)]);

Deno.test("the details slot draws once in every message's details, the person's and replies", () => {
  const { html, messages } = drawnDetails({});
  assertEquals(ids(messages), [
    ['user', 'u1'],
    ['assistant', 'a1', 'a2', 'a3'],
    ['user', 'u2'],
    ['assistant', 'a4'],
  ]);
  assertEquals(messages[1].host, [{ card: 'join', room: 'r-1' }, { saved: 'row-9' }]);
  assertEquals(messages[0].host, []);
  assertEquals(html.split('<mark>').length - 1, 4);
});

Deno.test('the details slot sits right after the time', () => {
  const { html } = drawnDetails({});
  const first = html.indexOf('<mark>detail 2</mark>');
  assert(html.lastIndexOf('now', first) > html.indexOf('Room r-1 is free.'), 'no time before it');
});

const said = (place: string) => ({ host: { place } });
const MIXED = [
  { id: 'u1', kind: 'user-text', text: 'One', ...said('a') },
  { id: 'u2', kind: 'user-text', text: 'Two', ...said('b') },
  { id: 'a1', kind: 'text', text: 'Three', ...said('a') },
  { id: 'a2', kind: 'text', text: 'Four', ...said('a') },
  { id: 'a3', kind: 'text', text: 'Five', ...said('b') },
  { id: 'a4', kind: 'text', text: 'Six' },
  { id: 'a5', kind: 'text', text: 'Seven' },
];
const turnKeyOf = (host: { place: string }) => host.place;

Deno.test('turnKeyOf keeps neighbours with different keys apart, on both sides', () => {
  assertEquals(ids(drawnDetails({ blocks: MIXED, turnKeyOf }).messages), [
    ['user', 'u1'],
    ['user', 'u2'],
    ['assistant', 'a1', 'a2'],
    ['assistant', 'a3'],
    // why: Blocks with no `host` have no key: they join each other, and no keyed block.
    ['assistant', 'a4', 'a5'],
  ]);
});

Deno.test('without turnKeyOf, neighbours from one side share a message', () => {
  assertEquals(ids(drawnDetails({ blocks: MIXED }).messages), [
    ['user', 'u1', 'u2'],
    ['assistant', 'a1', 'a2', 'a3', 'a4', 'a5'],
  ]);
});

Deno.test('a message split off by its key keeps the time the turn clock gave its block', () => {
  const html = draw({
    blocks: MIXED,
    turnKeyOf,
    clock: { timeOf: (key: string) => (key ? Date.now() : 0), replyStart: () => undefined },
  });
  assert(!html.includes('1970'), 'a split message found no time');
});

Deno.test("words from another key draw after an earlier reply's slot, not above it", () => {
  const html = draw({
    blocks: [
      { id: 'q', kind: 'user-text', text: 'Call me', host: { place: 'page' } },
      { id: 'w', kind: 'text', text: 'Here is your link.', host: { place: 'page' } },
      { id: 's', kind: 'text', text: 'Hello on the call.', host: { place: 'phone' } },
    ],
    turnKeyOf,
    slots: {
      reply: ({ host }: { host: { place: string }[] }) =>
        host[0]?.place === 'page' ? createElement('mark', null, 'join card') : null,
    },
  });
  const card = html.indexOf('join card');
  assert(html.indexOf('Here is your link.') < card);
  assert(card < html.indexOf('Hello on the call.'));
});

const written = (id: string, kind: string, writtenAt?: number) => ({
  id,
  kind,
  text: id,
  host: writtenAt === undefined ? { place: 'page' } : { place: 'page', writtenAt },
});

Deno.test('turnTimeOf dates a prompt by its first time and a reply by its last', () => {
  const stamps = [Date.UTC(2004, 0, 15), Date.UTC(2005, 0, 15), Date.UTC(2006, 0, 15)];
  const html = draw({
    blocks: [
      written('u1', 'user-text', stamps[0]),
      written('u2', 'user-text', Date.UTC(2011, 0, 15)),
      written('a1', 'text', Date.UTC(2012, 0, 15)),
      written('a2', 'text', stamps[1]),
      // why: A block with no time leaves the message the last time the others gave.
      written('a3', 'text'),
      written('u3', 'user-text', stamps[2]),
    ],
    turnTimeOf: (host: { writtenAt?: number }) => host.writtenAt,
  });
  for (const year of ['2004', '2005', '2006']) assertStringIncludes(html, year);
  assert(!html.includes('2011') && !html.includes('2012'), 'a message took the wrong time');
});
