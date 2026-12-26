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

const prompt = { id: 'u1', kind: 'user-text', text: 'Hi' };

function callIn(
  state: Record<string, unknown> | undefined,
  callId = 'c1',
  words: Record<string, unknown> = {},
) {
  return {
    id: `a-${callId}`,
    kind: 'tool',
    tool: { name: 'book_room', callId, arguments: {}, ...words, ...(state ? { state } : {}) },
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

Deno.test('a stopped call keeps the words it ran with, never its code name', () => {
  const transcript = createElement(ChatTranscript, {
    blocks: [prompt, callIn({ phase: 'cancel', at: 1 }, 'c1', { activity: 'booking the room' })],
    streaming: false,
    handle: 'Concierge',
    stepLayout: 'inline',
  });
  const html = renderToStaticMarkup(transcript);
  assertEquals(html.includes('booking the room'), true);
  assertEquals(html.includes('Book room'), false);
  assertEquals(html.includes('>cancelled<'), true);
});

const gate = { phase: 'gate', at: 1, gate: { kind: 'confirmation', tool: 'book_room' } };

// why: The turn's first gate is its card; a later gate is a row.
Deno.test('a gate still waiting is drawn waiting, with its own words', () => {
  const html = drawn(gate, undefined, [callIn(gate, 'c0')]);
  assertEquals(html.includes('>waiting<'), true);
  assertEquals(html.includes('Error:'), false);
});

// why: A call the host lost, or a gate nobody answered, is a failed call: a keeper reads no
// state that names the host's records (Masud, BONS-117).
Deno.test('a call a host found with no end is drawn failed, with its failed label', () => {
  const failure = { code: 'call_left', kind: 'failed', message: '', error: 'It stopped.' };
  const html = drawn({
    name: 'book_room',
    callId: 'c1',
    phase: 'error',
    setBy: 'host',
    at: 1,
    failure,
    activityPast: "couldn't book the room",
  });
  assertEquals(html.includes('couldn&#x27;t book the room'), true);
  assertEquals(html.includes('aria-label="Loading"'), false);
});

Deno.test("the gate's words are the host's when it sets them", () => {
  const labels = { '@theorem.transcript.tool_gated': 'on hold' };
  assertEquals(drawn(gate, labels, [callIn(gate, 'c0')]).includes('>on hold<'), true);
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
