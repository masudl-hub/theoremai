/**
 * What a tool call makes for the person (`clientRenderable`): drafted while the model writes it,
 * shown once the call completes, drawn again within one reply, and the same on a page opened later.
 */

import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assertEquals, assertThrows } from '@std/assert';
import { z } from 'zod';
import { createMemoryToolExecution } from '../../mod.ts';
import { TEST_OPENAI_KEY } from '../../src/guardrails/corpus/secrets.ts';
import type { DetectSpec } from '../../src/guardrails/detectors.ts';
import { compileDetect } from '../../src/guardrails/egress-compiler.ts';
import {
  foldTurnEvents,
  type TranscriptBlock,
  withClientRenderables,
  withoutClientRenderables,
} from '../../src/interface/mod.ts';
import { registerProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import type { ModelEvent, ModelRequest, TurnEvent, TurnModel } from '../../src/kernel/types.ts';
import { eventsOf } from '../fixtures/events.ts';
import { geminiModels } from '../fixtures/models.ts';

registerTool({
  type: 'function',
  name: 'draw_note',
  description: 'Draws a note.',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  clientRenderable: { input: ['label', 'source'] },
  input: z.object({ label: z.string(), source: z.string() }),
  output: z.object({ ok: z.boolean() }),
  handler: ({ source }: { source: string }) => {
    if (source.includes('broken')) throw new Error('the source does not draw');
    return { ok: true };
  },
});

/** One call the model writes, in the pieces it streams it in; whole when it streams none. */
type Written = { id: string; pieces: string[]; streamed?: boolean };

const draws = (id: string, replaces: number, source: string): Written => ({
  id,
  pieces: [
    `{"replaces":${replaces}`,
    `,"label":"${id}","source":"`,
    ...(source.match(/.{1,4}/gs) ?? []),
    '"}',
  ],
});

/** A model that makes one step's calls after another, then answers. It keeps what it was asked. */
function drawing(steps: Written[][]): { model: TurnModel; asked: ModelRequest[] } {
  const asked: ModelRequest[] = [];
  return {
    asked,
    model: {
      async *complete(req: ModelRequest): AsyncGenerator<ModelEvent> {
        await Promise.resolve();
        const calls = steps[asked.length];
        asked.push(structuredClone({ ...req, signal: undefined }) as ModelRequest);
        if (!calls) {
          yield { type: 'text', text: 'Done.' };
          yield { type: 'done', stop: { kind: 'completed' } };
          return;
        }
        for (const { id, pieces, streamed } of calls) {
          if (streamed === false) continue;
          for (const text of pieces)
            yield { type: 'tool_draft', callId: id, name: 'draw_note', text };
        }
        for (const { id, pieces } of calls) {
          const args = JSON.parse(pieces.join(''));
          yield { type: 'tool', tool: { name: 'draw_note', callId: id, arguments: args } };
        }
        yield { type: 'done', stop: { kind: 'tool' } };
      },
    },
  };
}

/** `events` with each call's own id read as its label, which the tests name it by. */
function named(events: readonly TurnEvent[]): TurnEvent[] {
  let text = JSON.stringify(events);
  for (const event of events) {
    if (event.type !== 'tool' || event.tool.phase !== undefined) continue;
    text = text.replaceAll(event.tool.callId, String(event.tool.arguments.label));
  }
  return JSON.parse(text);
}

let profiles = 0;
async function reply(steps: Written[][], detect?: DetectSpec) {
  const id = `client-renderable-${profiles++}`;
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: steps.length + 1,
      tools: { allow: ['draw_note'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 }, ...(detect ? { detect } : {}) },
    }),
  );
  const { model, asked } = drawing(steps);
  const events = await Array.fromAsync(runTurn({ profile: id, input: { text: 'Draw' } }, model));
  return { events: named(events), asked };
}

/** The items on a page: each one's content and draft, after which call it stands. */
function items(blocks: readonly TranscriptBlock[]) {
  return blocks.flatMap((block, at) => {
    if (block.kind !== 'client-renderable') return [];
    const before = blocks[at - 1];
    return [
      {
        after: before?.kind === 'tool' ? before.tool.callId : undefined,
        callId: block.callId,
        source: block.content?.source,
        draft: block.draft?.source,
      },
    ];
  });
}

/** What the page shows once the reply is over, after checking a page opened later shows the same. */
function shown(events: readonly TurnEvent[]) {
  const live = foldTurnEvents(events, { idPrefix: 'r' });
  const later = withClientRenderables(withoutClientRenderables(live), defaultKernelScope.tools);
  assertEquals(items(later), items(live), 'a page opened later shows what this one showed');
  return items(live);
}

/** What the page shows right after the last event that `matches`. */
function shownAt(events: readonly TurnEvent[], matches: (event: TurnEvent) => boolean) {
  return items(foldTurnEvents(events.slice(0, events.findLastIndex(matches) + 1)));
}

const drafted = (events: readonly TurnEvent[], callId: string, field = 'source') =>
  eventsOf(events, 'client_renderable_draft')
    .filter((event) => event.callId === callId && event.field === field)
    .map((event) => event.text)
    .join('');

Deno.test('a drawing streams its own fields, then is shown whole, without the number', async () => {
  const { events } = await reply([[draws('a', 0, 'one two three four')]]);
  assertEquals('one two three four'.startsWith(drafted(events, 'a')), true);
  assertEquals(drafted(events, 'a').startsWith('one two'), true);
  assertEquals(
    eventsOf(events, 'client_renderable').map(({ content, replaces }) => ({ content, replaces })),
    [{ content: { label: 'a', source: 'one two three four' }, replaces: undefined }],
  );
  assertEquals(shown(events), [
    { after: 'a', callId: 'a', source: 'one two three four', draft: undefined },
  ]);
});

Deno.test('a drawing the model did not stream is shown once, whole', async () => {
  const { events } = await reply([[{ ...draws('a', 0, 'one two'), streamed: false }]]);
  assertEquals(eventsOf(events, 'client_renderable_draft'), []);
  assertEquals(shown(events).length, 1);
});

Deno.test('one reply holds several drawings, and one drawn again takes its own place', async () => {
  const { events } = await reply([
    [draws('a', 0, 'first'), draws('b', 0, 'second')],
    [draws('c', 1, 'first again')],
  ]);
  assertEquals(shown(events), [
    { after: 'a', callId: 'c', source: 'first again', draft: undefined },
    { after: 'b', callId: 'b', source: 'second', draft: undefined },
  ]);
});

Deno.test('a drawing drawn again and again stays one drawing', async () => {
  const { events } = await reply([
    [draws('a', 0, 'v1')],
    [draws('b', 1, 'v2')],
    [draws('c', 1, 'v3')],
  ]);
  assertEquals(shown(events), [{ after: 'a', callId: 'c', source: 'v3', draft: undefined }]);
});

Deno.test('while a drawing is drawn again, its draft stands over the last one that passed', async () => {
  const { events } = await reply([[draws('a', 0, 'v1')], [draws('b', 1, 'version two')]]);
  const [item, ...others] = shownAt(events, (event) => event.type === 'client_renderable_draft');
  assertEquals(others, []);
  assertEquals([item?.source, item?.callId], ['v1', 'b']);
  assertEquals('version two'.startsWith(item?.draft ?? 'none'), true);
});

Deno.test('a drawing that fails to be drawn again goes back to the last one that passed', async () => {
  const { events } = await reply([[draws('a', 0, 'v1')], [draws('b', 1, 'v2 is broken')]]);
  assertEquals(eventsOf(events, 'client_renderable').length, 1);
  const failed = (event: TurnEvent) => event.type === 'tool' && event.tool.phase === 'error';
  const back = { after: 'a', callId: 'a', source: 'v1', draft: undefined };
  assertEquals(shownAt(events, failed), [back]);
  assertEquals(shown(events), [back]);
});

Deno.test('a failed first drawing keeps its number, so the next attempt takes its place', async () => {
  const { events } = await reply([[draws('a', 0, 'v1 is broken')], [draws('b', 1, 'v2')]]);
  const failed = (event: TurnEvent) => event.type === 'tool' && event.tool.phase === 'error';
  const [waiting] = shownAt(events, failed);
  assertEquals(waiting?.source, undefined, 'the failure is not shown as a drawing');
  assertEquals(waiting?.draft?.startsWith('v1'), true, 'what was written stays until the next');
  assertEquals(shown(events), [{ after: 'a', callId: 'b', source: 'v2', draft: undefined }]);
});

Deno.test('a drawing that never passed leaves nothing on the page', async () => {
  const { events } = await reply([
    [draws('a', 0, 'v1 is broken')],
    [draws('b', 1, 'v2 is broken')],
  ]);
  assertEquals(shown(events), []);
});

Deno.test('the model reads the number of what it drew, and why a number names nothing', async () => {
  const { events, asked } = await reply([[draws('a', 0, 'v1')], [draws('b', 7, 'v2')]]);
  assertEquals(JSON.stringify(asked[1]).includes('This is number 1 in this reply.'), true);
  assertEquals(JSON.stringify(asked[2]).includes("There is no number 7 from 'draw_note'"), true);
  assertEquals(drafted(events, 'b'), '', 'a draft that replaces nothing known is not shown');
  assertEquals(shown(events).length, 1);
});

Deno.test('no draft shows until the number it draws again is whole', async () => {
  const twelve = Array.from({ length: 12 }, (_, n) => [draws(`d${n + 1}`, 0, `drawing ${n + 1}`)]);
  const again: Written = {
    id: 'again',
    pieces: ['{"replaces":1', '2,"label":"again","source":"', 'the twelfth, ', 'again"}'],
  };
  const { events } = await reply([...twelve, [again]]);
  const drafts = eventsOf(events, 'client_renderable_draft').filter((e) => e.callId === 'again');
  assertEquals(drafts.length > 0, true);
  assertEquals(new Set(drafts.map(({ replaces }) => replaces)), new Set(['d12']));
  assertEquals(shown(events)[0]?.source, 'drawing 1');
  assertEquals(shown(events)[11]?.source, 'the twelfth, again');
});

Deno.test('a draft shows the text the model means, not how JSON writes it', async () => {
  const pieces = [
    '{"replaces":0,"label":"a","source":"say \\',
    '"hi\\',
    'n',
    'there\\u00',
    'e9 now, all of it"}',
  ];
  const { events } = await reply([[{ id: 'a', pieces }]]);
  const text = drafted(events, 'a');
  assertEquals('say "hi\nthereé now, all of it'.startsWith(text), true, text);
  assertEquals(text.startsWith('say "hi'), true, text);
});

for (const action of ['block', 'redact'] as const) {
  Deno.test(`a secret the reply would ${action} is not shown, now or later`, async () => {
    const half = Math.floor(TEST_OPENAI_KEY.length / 2);
    const pieces = [
      '{"replaces":0,"label":"a","source":"key ',
      TEST_OPENAI_KEY.slice(0, half),
      TEST_OPENAI_KEY.slice(half),
      ' then more"}',
    ];
    const { events } = await reply([[{ id: 'a', pieces }]], {
      credentials: { at: { reply: action, tool_arguments_function: 'ignore' } },
    });
    const page = JSON.stringify([
      eventsOf(events, 'client_renderable_draft'),
      eventsOf(events, 'client_renderable'),
      shown(events),
    ]);
    assertEquals(page.includes(TEST_OPENAI_KEY.slice(0, half)), false);
    assertEquals(shown(events).length, action === 'block' ? 0 : 1);
  });
}

/** A reply that asks with one card, under detectors that stop a tool call written out as JSON. */
async function asks(label: string) {
  const id = `client-renderable-${profiles++}`;
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: ['ask_card'] },
      inputs: { text: true },
      guardrails: {
        quota: { perDay: 100 },
        detect: {
          tool_leak: { at: { reply: 'block' } },
          credentials: { at: { reply: 'block', tool_shown_function: 'ignore' } },
        },
      },
    }),
  );
  let asked = false;
  const model: TurnModel = {
    async *complete(): AsyncGenerator<ModelEvent> {
      await Promise.resolve();
      if (!asked) {
        asked = true;
        yield {
          type: 'tool',
          tool: { name: 'ask_card', callId: 'c', arguments: { questions: [{ label }] } },
        };
      }
      yield { type: 'done', stop: { kind: 'completed' } };
    },
  };
  return shown(await Array.fromAsync(runTurn({ profile: id, input: { text: 'Ask' } }, model)));
}

registerTool({
  type: 'function',
  name: 'ask_card',
  description: 'Asks.',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  clientRenderable: { output: ['questions'] },
  input: z.object({ questions: z.array(z.object({ label: z.string() })) }),
  output: z.object({ questions: z.array(z.object({ label: z.string() })) }),
  handler: (card: { questions: { label: string }[] }) => card,
});

Deno.test('a card whose fields are named as its tool names them is shown, and is read for what it says', async () => {
  assertEquals((await asks('Which plant?')).length, 1);
  assertEquals((await asks(`Is it ${TEST_OPENAI_KEY}?`)).length, 0);
  assertEquals((await asks('Shall I run ask_card?')).length, 0);
  assertEquals((await asks('Send {"questions": []}?')).length, 0);
});

Deno.test('the model is asked for the number first, before the fields it writes for the person', async () => {
  const { asked } = await reply([]);
  const tool = asked[0]?.wireTools?.find(({ name }) => name === 'draw_note');
  assertEquals(Object.keys((tool?.parameters.properties as Record<string, unknown>) ?? {}), [
    'replaces',
    'label',
    'source',
  ]);
});

/**
 * Blocks `id=`, as a host blocks its tools' own field names. In `draw_note`, `id='` in a tag is the
 * drawing's syntax, so a second detector reads that tool's content.
 */
const NAMES = compileDetect({
  'acme.names': {
    label: 'Names',
    at: { reply: 'block' },
    patterns: [{ name: 'field', pattern: '\\bid=' }],
    contentOf: { except: ['draw_note'] },
  },
  'acme.names_in_notes': {
    label: 'Names',
    at: { reply: 'block' },
    patterns: [{ name: 'field', pattern: "\\bid=(?!')" }],
    contentOf: { only: ['draw_note'] },
  },
});

Deno.test("a host's detector says whose content it reads, so markup is not taken for a leak", async () => {
  const markup = `<leaf id='a'/>`.repeat(40);
  const { events } = await reply([[draws('one', 0, markup)]], NAMES);
  const source = eventsOf(events, 'client_renderable_draft')
    .filter(({ field }) => field === 'source')
    .map(({ text }) => text)
    .join('');
  assertEquals(source.length > 0 && markup.startsWith(source), true);
  assertEquals(
    eventsOf(events, 'client_renderable').map(({ content }) => content.source),
    [markup],
  );
});

Deno.test("what a host's detector finds in the words of a drawing still stops it, drafts included", async () => {
  const markup = `<leaf id='a'/>`.repeat(40);
  const { events } = await reply([[draws('one', 0, `${markup} id=7 ${markup}`)]], NAMES);
  const source = eventsOf(events, 'client_renderable_draft')
    .filter(({ field }) => field === 'source')
    .map(({ text }) => text)
    .join('');
  assertEquals(source.includes('id=7'), false);
  assertEquals(eventsOf(events, 'client_renderable'), []);
});

Deno.test('a call read again from its saved outcome still shows what it made, without running', async () => {
  let runs = 0;
  registerTool({
    type: 'function',
    name: 'draw_once',
    description: 'Draws once.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    clientRenderable: { input: ['source'] },
    input: z.object({ source: z.string() }),
    output: z.object({ ok: z.boolean() }),
    handler: () => {
      runs += 1;
      return { ok: true };
    },
  });
  registerProfile(
    defineProfile({
      type: 'text',
      id: 'draws_once',
      identity: { handle: 'draws_once', system: 'You draw.' },
      ...geminiModels('gemini35FlashLite'),
      tools: { allow: ['draw_once'] },
      inputs: { text: true },
    }),
  );
  const call = {
    profile: 'draws_once',
    name: 'draw_once',
    input: { source: 'a leaf' },
    execution: createMemoryToolExecution(),
    operationId: 'op_draw',
    callId: 'call_draw',
  };
  const first = await Array.fromAsync(defaultKernelScope.invokeTool(call));
  const again = await Array.fromAsync(defaultKernelScope.invokeTool(call));
  assertEquals(runs, 1);
  assertEquals(
    eventsOf(first, 'client_renderable').map(({ content }) => content),
    [{ source: 'a leaf' }],
  );
  assertEquals(eventsOf(again, 'client_renderable'), eventsOf(first, 'client_renderable'));
});

Deno.test('a tool that cannot keep what it declares for the person is refused when it registers', () => {
  const declare = (over: Record<string, unknown>) =>
    registerTool({
      type: 'function',
      name: 'draw_wrong',
      description: 'Draws.',
      category: 'test',
      access: 'read-only',
      paths: ['*'],
      loadTier: 'T0',
      permission: 'auto',
      clientRenderable: { input: ['source'] },
      input: z.object({ source: z.string() }),
      output: z.object({ ok: z.boolean() }),
      handler: () => ({ ok: true }),
      ...over,
    });
  assertThrows(() => declare({ clientRenderable: { input: ['sorce'] } }), Error, 'sorce');
  assertThrows(() => declare({ clientRenderable: { output: ['card'] } }), Error, 'card');
  assertThrows(() => declare({ background: 'always' }), Error, 'background');
  assertThrows(
    () => declare({ input: z.object({ source: z.string(), replaces: z.string() }) }),
    Error,
    'replaces',
  );
  assertThrows(
    () =>
      declare({
        type: 'http',
        handler: undefined,
        endpoint: 'https://api.example.test/draw',
        method: 'POST',
      }),
    Error,
    'only a function tool',
  );
});
