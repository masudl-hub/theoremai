import { assertEquals } from '@std/assert';
import {
  groupTranscriptBlocks,
  withOneCallPerItem,
} from '../../react/src/client/transcript-groups.ts';
import {
  type ClientRenderableBlock,
  type ToolBlock,
  type TranscriptBlock,
  withClientRenderables,
} from '../../src/interface/mod.ts';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const drawing: ClientRenderableBlock = {
  id: 'r1',
  kind: 'client-renderable',
  name: 'draw_note',
  callId: 'c1',
  content: { source: 'the note' },
};
const blocks: TranscriptBlock[] = [
  { id: 'u1', kind: 'user-text', text: 'Draw it' },
  drawing,
  { id: 't1', kind: 'text', text: 'There it is.' },
];

const drawn = (clientRenderable?: (block: ClientRenderableBlock) => unknown): string =>
  renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks,
      streaming: false,
      handle: 'Orchid',
      ...(clientRenderable ? { slots: { clientRenderable } } : {}),
    }),
  );

Deno.test("the app's slot draws what a call made for the person, before the words after it", () => {
  const html = drawn((block) => createElement('figure', null, String(block.content?.source)));
  const at = html.indexOf('<figure>the note</figure>');
  assertEquals(at >= 0 && at < html.indexOf('There it is.'), true);
});

Deno.test('with no slot, what a call made for the person is left out', () => {
  assertEquals(drawn().includes('the note'), false);
});

type ToolState = NonNullable<ToolBlock['tool']['state']>;

const failure = { kind: 'failed', code: 'handler_error', message: 'does not draw' } as const;

/** A call that draws item 1: the first draws it new, a later one draws it again. */
function draws(
  callId: string,
  phase: 'running' | 'complete' | 'error',
  replaces?: string,
): ToolBlock {
  const at = { name: 'draw_note', callId, at: 0 };
  const states: Record<typeof phase, ToolState> = {
    running: { ...at, phase: 'running' },
    complete: { ...at, phase: 'complete', output: {} },
    error: { ...at, phase: 'error', failure },
  };
  return {
    id: `b-${callId}`,
    kind: 'tool',
    host: { reply: 1 },
    tool: {
      name: 'draw_note',
      callId,
      arguments: { source: callId },
      renders: { number: 1, ...(replaces ? { replaces } : {}) },
      state: states[phase],
    },
  };
}

const callsShown = (calls: TranscriptBlock[], streaming: boolean): string[] =>
  withOneCallPerItem(calls, streaming).flatMap((block) =>
    block.kind === 'tool' ? [block.tool.callId] : [],
  );

Deno.test('an item has one row: the call at work, else the last that passed', () => {
  const failed = draws('a', 'error');
  assertEquals(callsShown([failed, draws('b', 'running', 'a')], true), ['b']);
  assertEquals(callsShown([failed, draws('b', 'complete', 'a')], false), ['b']);
  assertEquals(callsShown([draws('a', 'complete'), draws('b', 'error', 'a')], false), ['a']);
  assertEquals(callsShown([failed, draws('b', 'error', 'a')], false), ['b'], 'nothing passed');
});

Deno.test('a failed call keeps its row while the reply goes on, as still at work', () => {
  const rows = (streaming: boolean) =>
    withOneCallPerItem([draws('a', 'error')], streaming).map((block) =>
      block.kind === 'tool' ? [block.tool.callId, block.tool.state?.phase] : [],
    );
  assertEquals(rows(true), [['a', undefined]]);
  assertEquals(rows(false), [['a', 'error']], 'the reply ended with nothing drawn');
});

Deno.test('items drawn side by side keep a row each, and other calls keep theirs', () => {
  const { renders: _none, ...tool } = draws('other', 'error').tool;
  const other: ToolBlock = { id: 'o', kind: 'tool', tool };
  const calls = [
    draws('a', 'complete'),
    other,
    draws('b', 'complete'),
    draws('c', 'complete', 'a'),
  ];
  assertEquals(callsShown(calls, true), ['c', 'other', 'b']);
});

Deno.test('a call still being written joins the item it drafts', () => {
  const { renders: _none, ...tool } = draws('b', 'running').tool;
  const draft: ClientRenderableBlock = { ...drawing, callId: 'b', draft: { source: 'v' } };
  assertEquals(callsShown([draws('a', 'complete'), draft, { id: 'w', kind: 'tool', tool }], true), [
    'b',
  ]);
});

Deno.test('a saved item stays in the reply of the call it stands after', () => {
  const words: TranscriptBlock = { id: 't', kind: 'text', text: 'There.', host: { reply: 1 } };
  const saved = withClientRenderables([draws('a', 'complete'), words], {
    get: () => ({ clientRenderable: { input: ['source'] } }),
  });
  assertEquals(
    saved.map(({ kind }) => kind),
    ['tool', 'client-renderable', 'text'],
  );
  const groups = groupTranscriptBlocks(saved, undefined, (host) => String(host.reply));
  assertEquals(groups.length, 1);
});
