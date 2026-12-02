import { assertEquals } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { TheoremLabelsProvider } = await load('../../react/src/ui/labels-provider.tsx');
const { TheoremIconsProvider } = await load('../../react/src/ui/icons.ts');
const { createElement } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const prompt = { id: 'u1', kind: 'user-text', text: 'Hi' };

function callIn(state: Record<string, unknown> | undefined, callId = 'c1') {
  return {
    id: `a-${callId}`,
    kind: 'tool',
    tool: { name: 'book_room', callId, arguments: {}, ...(state ? { state } : {}) },
  };
}

function drawn(
  state: Record<string, unknown> | undefined,
  labels?: Record<string, string>,
  before: readonly Record<string, unknown>[] = [],
): string {
  const transcript = createElement(ChatTranscript, {
    blocks: [prompt, ...before, callIn(state)],
    streaming: false,
    handle: 'Concierge',
    stepLayout: 'inline',
  });
  return renderToStaticMarkup(
    labels
      ? createElement(TheoremLabelsProvider, { labels: { en: labels }, children: transcript })
      : transcript,
  );
}

Deno.test('a call still to run is drawn as waiting', () => {
  assertEquals(drawn(undefined).includes('aria-label="Loading"'), true);
});

Deno.test('a cancelled call is drawn settled, in the failed look, with its own words', () => {
  const html = drawn({ phase: 'cancel', at: 1 });
  assertEquals(html.includes('aria-label="Loading"'), false);
  assertEquals(html.includes('>cancelled<'), true);
  assertEquals(html.includes('Error: cancelled'), true);
});

Deno.test("a cancelled call's words are the host's when it sets them", () => {
  const html = drawn(
    { phase: 'cancel', at: 1 },
    { '@theorem.transcript.tool_cancelled': 'stopped' },
  );
  assertEquals(html.includes('>stopped<'), true);
  assertEquals(html.includes('cancelled'), false);
});

const gate = { phase: 'gate', at: 1, gate: { kind: 'confirmation', tool: 'book_room' } };

// why: The turn's first gate is its card; a later gate is a row.
Deno.test('a gate still waiting is drawn waiting, with its own words', () => {
  const html = drawn(gate, undefined, [callIn(gate, 'c0')]);
  assertEquals(html.includes('>waiting<'), true);
  assertEquals(html.includes('Error:'), false);
});

Deno.test('a gate nobody answered is drawn settled, in the failed look, with its own words', () => {
  const html = drawn({ name: 'book_room', callId: 'c1', phase: 'unanswered', at: 1 });
  assertEquals(html.includes('aria-label="Loading"'), false);
  assertEquals(html.includes('>not answered<'), true);
  assertEquals(html.includes('Error: not answered'), true);
});

const unknown = { name: 'book_room', callId: 'c1', phase: 'unknown', at: 1 };

Deno.test('a call whose outcome no record holds is drawn still, with its own words', () => {
  const html = drawn(unknown);
  assertEquals(html.includes('>outcome unknown<'), true);
  assertEquals(html.includes('Error:'), false);
  assertEquals(html.includes('aria-label="Loading"'), false);
  assertEquals(html.includes('tabler-icon-circle-dashed'), true);
});

Deno.test("a call whose outcome no record holds takes the host's toolUnknown glyph", () => {
  const glyph = () => createElement('svg', { 'data-glyph': 'host-unknown' });
  const html = renderToStaticMarkup(
    createElement(TheoremIconsProvider, {
      icons: { toolUnknown: glyph },
      children: createElement(ChatTranscript, {
        blocks: [prompt, callIn(unknown)],
        streaming: false,
        handle: 'Concierge',
        stepLayout: 'inline',
      }),
    }),
  );
  assertEquals(html.includes('data-glyph="host-unknown"'), true);
  assertEquals(html.includes('tabler-icon-circle-dashed'), false);
});

Deno.test('calls around one whose outcome no record holds keep their own rows, in order', () => {
  const html = drawn(unknown, undefined, [callIn({ phase: 'running', at: 1 }, 'c0')]);
  assertEquals(html.indexOf('aria-label="Loading"') < html.indexOf('outcome unknown'), true);
});

Deno.test("the gate's, the unanswered and the unknown words are the host's when it sets them", () => {
  const labels = {
    '@theorem.transcript.tool_gated': 'on hold',
    '@theorem.transcript.tool_unanswered': 'no answer came',
    '@theorem.transcript.tool_unknown': 'result lost',
  };
  assertEquals(drawn(gate, labels, [callIn(gate, 'c0')]).includes('>on hold<'), true);
  const left = (phase: string) => drawn({ name: 'book_room', callId: 'c1', phase, at: 1 }, labels);
  assertEquals(left('unanswered').includes('>no answer came<'), true);
  assertEquals(left('unknown').includes('>result lost<'), true);
});

Deno.test("a host's start of a call that went on as a job is drawn started once its end is in", () => {
  const start = { name: 'book_room', callId: 'c1', phase: 'background', setBy: 'host', at: 1 };
  const call = { ...callIn(start), tool: { ...callIn(start).tool, operationId: 'job-1' } };
  const end = {
    id: 'end-job-1',
    kind: 'tool-end',
    tool: {
      ...call.tool,
      endedAt: 2,
      state: { name: 'book_room', callId: 'c1', phase: 'complete', at: 2, output: 'Booked.' },
    },
  };
  const html = renderToStaticMarkup(
    createElement(ChatTranscript, {
      blocks: [prompt, call, end],
      streaming: false,
      handle: 'Concierge',
      stepLayout: 'inline',
    }),
  );
  assertEquals(html.includes('>started Book room<'), true);
  assertEquals(html.includes('running in the background'), false);
});

Deno.test("a host's end of a call its run left running is drawn as the call's own end", () => {
  const done = {
    name: 'book_room',
    callId: 'c1',
    phase: 'complete',
    setBy: 'host',
    at: 2,
    output: 'Booked.',
  };
  assertEquals(drawn(done).includes('running'), false);
  const failed = {
    name: 'book_room',
    callId: 'c1',
    phase: 'error',
    setBy: 'host',
    at: 2,
    failure: { code: 'full', kind: 'failed', message: 'No room is free.' },
  };
  const { setBy: _failedBy, ...kernelFailed } = failed;
  const { setBy: _doneBy, ...kernelDone } = done;
  assertEquals(drawn(failed), drawn(kernelFailed));
  assertEquals(drawn(done), drawn(kernelDone));
});
