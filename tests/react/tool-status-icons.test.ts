import { assert, assertEquals, assertStringIncludes } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { Icon, registerIcons } = await load(`${react}/@astryxdesign/core/dist/Icon/index.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { tablerIcons } = await load('../../react/src/ui/icons.ts');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });
registerIcons(tablerIcons);

const call = (id: string, phase: 'complete' | 'error') => ({
  id,
  kind: 'tool',
  tool: {
    name: 'find_room',
    callId: id,
    arguments: {},
    state: {
      phase,
      callId: id,
      name: 'find_room',
      at: 1,
      ...(phase === 'complete'
        ? { output: {} }
        : { failure: { code: 'full', kind: 'failed', message: 'Full', error: 'Full' } }),
    },
  },
});
const ICONS = {
  finished: createElement('mark', null, 'own finished'),
  failed: createElement('mark', null, 'own failed'),
};
const draw = (blocks: unknown[], toolStatusIcons?: unknown) =>
  renderToStaticMarkup(createElement(ChatTranscript, { blocks, toolStatusIcons }));

Deno.test('a tool call draws the status icons the app gives', () => {
  for (const [phase, own] of [
    ['complete', 'own finished'],
    ['error', 'own failed'],
  ] as const) {
    assertStringIncludes(draw([call('c1', phase)], ICONS), own);
    assert(!draw([call('c1', phase)]).includes(own));
  }
});

Deno.test('an app that gives one status keeps the theme icon for the other', () => {
  const finished = { finished: ICONS.finished };
  assertEquals(draw([call('c1', 'error')], finished), draw([call('c1', 'error')]));
});

Deno.test("an icon outside a tool call is the theme's own", () => {
  const outside = renderToStaticMarkup(createElement(Icon, { icon: 'success' }));
  assertStringIncludes(outside, 'tabler-icon-circle-check');
});
