import '../fixtures/test-host.ts';
import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { toolCallsOf } from '../../src/interface/tool-calls.ts';
import { registerProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { assertEquals, assertThrows } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { activityLabelProblem, fillActivityLabel } from '../../src/kernel/tools/activity-label.ts';
import { toolEventsOf } from '../fixtures/events.ts';
import { invokeRegisteredTool } from '../fixtures/test-tools.ts';

Deno.test('a label takes {{x}}, a fallback, a chosen side, a list length, and its last item', () => {
  const output = {
    amount: 18.4,
    results: [{ name: 'Lyon' }, { name: 'Paris' }],
  };
  const values = { input: { amount: 20, ok: true }, output };
  assertEquals(fillActivityLabel('Found {{ results.0.name }}', values), 'Found Lyon');
  assertEquals(fillActivityLabel('{amount} became {output.amount}', values), '20 became 18.4');
  assertEquals(
    fillActivityLabel('{results.length}, last {results.-1.name}', values),
    '2, last Paris',
  );
  assertEquals(fillActivityLabel('Found {results.5.name|nothing}', values), 'Found nothing');
  assertEquals(fillActivityLabel('Saved {ok|}', values), 'Saved');
  assertEquals(fillActivityLabel('{output.amount|soon}', { input: {} }), 'soon');
});

Deno.test('a date reads as a date, at the time the tool wrote', () => {
  const day = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeZone: 'UTC',
  });
  const dayTime = new Intl.DateTimeFormat(undefined, {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'UTC',
  });
  const fill = (d: string) => fillActivityLabel('{d}', { input: { d } });
  assertEquals(fill('2026-09-30'), day.format(Date.UTC(2026, 8, 30)));
  assertEquals(fill('2026-09-30T14:05+02:00'), dayTime.format(Date.UTC(2026, 8, 30, 14, 5)));
  assertEquals(fill('2026-02-31'), '2026-02-31');
});

Deno.test("a host's labelName names text values; a when, a count and a fallback read the call as sent", () => {
  const names: Record<string, string> = {
    'p.awj': 'Monty',
    'p.x': '  Big\u202e  Monty ',
  };
  const labelName = (value: string) => names[value];
  const values = {
    input: { plant: 'p.awj', action: 'p.awj', count: 2 },
    output: { ok: 'p.x' },
  };
  assertEquals(
    fillActivityLabel('when action is p.awj: watering {plant}', values, labelName),
    'watering Monty',
  );
  assertEquals(fillActivityLabel('{output.ok}', values, labelName), 'Big Monty');
  assertEquals(fillActivityLabel('{count plant|plants}', values, labelName), '2 plants');
  assertEquals(fillActivityLabel('{missing|p.awj}', values, labelName), 'p.awj');
  assertEquals(fillActivityLabel('{plant}', { input: { plant: 'p.new' } }, labelName), 'p.new');
  const dated = fillActivityLabel('{d}', { input: { d: 'd.1' } }, () => '2026-09-30');
  assertEquals(dated, '2026-09-30');
  const thrown = fillActivityLabel('{plant}', values, () => {
    throw new Error('lookup down');
  });
  assertEquals(thrown, 'p.awj');
});

Deno.test("invokeTool's labelName names the running, done, and failed labels", async () => {
  const base = {
    type: 'function' as const,
    description: 'Water a plant',
    category: 'test',
    access: 'read-write' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
    labels: {
      activity: 'watering {plant}',
      activityPast: 'watered {plant}',
      activityFailed: "couldn't water {plant}",
    },
    input: z.object({ plant: z.string() }),
    output: z.object({ ok: z.boolean() }),
  };
  registerTool({
    ...base,
    name: 'water_named',
    handler: () => Promise.resolve({ ok: true }),
  });
  registerTool({
    ...base,
    name: 'water_named_broken',
    handler: () => Promise.reject(new Error('can empty')),
  });
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'label_name_host',
      tools: { allow: ['water_named', 'water_named_broken'] },
      observability: { writeTo: false },
    }),
  );
  const labelName = (value: string) => (value === 'p.awj' ? 'Monty' : undefined);
  const call = (name: string) =>
    invokeRegisteredTool({
      profile: 'label_name_host',
      name,
      input: { plant: 'p.awj' },
      labelName,
    });
  const done = await call('water_named');
  assertEquals(toolEventsOf(done, 'running')[0]?.activity, 'watering Monty');
  assertEquals(toolEventsOf(done, 'complete')[0]?.activityPast, 'watered Monty');
  const failed = await call('water_named_broken');
  assertEquals(toolEventsOf(failed, 'error')[0]?.activityPast, "couldn't water Monty");
});

Deno.test('a tool whose label reads a field it does not have is refused at registration', () => {
  const tool = (activityPast: string) => ({
    type: 'function' as const,
    name: 'label_checked',
    description: 'Checks its labels',
    category: 'test',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
    labels: { activity: 'Saving {title}', activityPast },
    input: z.object({ title: z.string() }),
    output: z.object({ position: z.number(), saved: z.boolean() }),
    handler: () => Promise.resolve({ position: 1, saved: true }),
  });
  registerTool(tool('Saved {title} as #{position}'));
  assertThrows(
    () => registerTool(tool('Saved {postion}')),
    TheoremError,
    "activityPast label: {postion} is not a field of this tool's input or output. Try {title} or {position}.",
  );
  assertThrows(() => registerTool(tool('Saved: {saved}')), TheoremError, 'is true or false');
});

Deno.test('an activity label fills from the input, then the output', () => {
  const values = {
    input: { value: 20, from: 'c', to: 'f' },
    output: { result: 68.0000001, from: 'ignored' },
  };
  assertEquals(fillActivityLabel('{value} {from} is {result} {to}', values), '20 c is 68 f');
  assertEquals(
    fillActivityLabel('Found {results.0.name}', {
      input: {},
      output: { results: [{ name: 'Paris' }] },
    }),
    'Found Paris',
  );
  assertEquals(fillActivityLabel('Checking the docs', { input: {} }), 'Checking the docs');
});

Deno.test('a filled value is one printable line', () => {
  const fill = (s: string) => fillActivityLabel('{s}', { input: { s } });
  assertEquals(fill('Paris\u202Eecnarf\u0007'), 'Paris ecnarf');
  assertEquals(fill('Paris\n\n  France'), 'Paris France');
  assertEquals(fillActivityLabel('{n}', { input: { n: Number.NaN } }), undefined);
});

Deno.test('an activity label with a value it cannot show is not filled', () => {
  const label = 'Saving {title} to your collection';
  assertEquals(fillActivityLabel(label, { input: {} }), undefined);
  assertEquals(fillActivityLabel(label, { input: { title: '  ' } }), undefined);
  assertEquals(fillActivityLabel(label, { input: { title: ['Monty'] } }), undefined);
  assertEquals(fillActivityLabel(label, { input: { title: { name: 'Monty' } } }), undefined);
  assertEquals(fillActivityLabel('Found {results.3.name}', { input: { results: [] } }), undefined);
  assertEquals(fillActivityLabel(undefined, { input: {} }), undefined);
  assertEquals(fillActivityLabel('  ', { input: {} }), undefined);
});

Deno.test('a long value is shown whole, and whitespace in it collapses', () => {
  assertEquals(
    fillActivityLabel('Reading {title}', {
      input: { title: `${'x'.repeat(60)}😀` },
    }),
    `Reading ${'x'.repeat(60)}😀`,
  );
  assertEquals(
    fillActivityLabel('Reading {title}', {
      input: { title: 'Paris\n  France' },
    }),
    'Reading Paris France',
  );
});

Deno.test('a call carries its filled activity labels to the transcript', async () => {
  registerTool({
    type: 'function',
    name: 'save_to_collection',
    description: 'Save an item to the collection',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    labels: {
      activity: 'Saving {title} to your collection',
      activityPast: 'Saved {title} as #{position}',
    },
    input: z.object({ title: z.string() }),
    output: z.object({ position: z.number() }),
    handler: () => Promise.resolve({ position: 12 }),
  });
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'activity_label_host',
      tools: { allow: ['save_to_collection'] },
      observability: { writeTo: false },
    }),
  );
  const events = await invokeRegisteredTool({
    profile: 'activity_label_host',
    name: 'save_to_collection',
    input: { title: 'Monty' },
  });
  assertEquals(toolEventsOf(events, 'running')[0]?.activity, 'Saving Monty to your collection');
  assertEquals(toolEventsOf(events, 'complete')[0]?.activityPast, 'Saved Monty as #12');
  const [call] = toolCallsOf(events);
  assertEquals(call?.activity, 'Saving Monty to your collection');
  assertEquals(call?.activityPast, 'Saved Monty as #12');
});

Deno.test('post_tool receives the filled past label, and none when the call failed', async () => {
  const base = {
    type: 'function' as const,
    description: 'Save an item to the shelf',
    category: 'test',
    access: 'read-write' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
    labels: { activityPast: 'Shelved {title} as #{position}' },
    input: z.object({ title: z.string() }),
    output: z.object({ position: z.number() }),
  };
  registerTool({
    ...base,
    name: 'shelve_item',
    handler: () => Promise.resolve({ position: 3 }),
  });
  registerTool({
    ...base,
    name: 'shelve_item_broken',
    handler: () => Promise.reject(new Error('shelf fell')),
  });
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'stage_label_host',
      tools: { allow: ['shelve_item', 'shelve_item_broken'] },
      observability: { writeTo: false },
    }),
  );
  const seen: (string | undefined)[] = [];
  const labelAfter = async (name: string) => {
    await invokeRegisteredTool({
      profile: 'stage_label_host',
      name,
      input: { title: 'Lamp' },
      onStage: (ctx) => {
        if (ctx.stage === 'post_tool') seen.push(ctx.activityPast);
        return undefined;
      },
    });
  };
  await labelAfter('shelve_item');
  await labelAfter('shelve_item_broken');
  assertEquals(seen, ['Shelved Lamp as #3', undefined]);
});

Deno.test('a failed call shows its failed label, and a hook can ask for it on a call that ran', async () => {
  const base = {
    type: 'function' as const,
    description: 'Files a note in the drawer',
    category: 'test',
    access: 'read-write' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
    input: z.object({ title: z.string() }),
    output: z.object({ filed: z.boolean() }),
  };
  const labels = {
    activityPast: 'Filed {title}',
    activityFailed: "Couldn't file {title}",
  };
  const refuse = () => Promise.resolve({ filed: false });
  registerTool({ ...base, name: 'file_note', labels, handler: refuse });
  registerTool({ ...base, name: 'file_note_plain', handler: refuse });
  registerTool({
    ...base,
    name: 'file_note_broken',
    labels,
    handler: () => Promise.reject(new Error('drawer stuck')),
  });
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'failed_label_host',
      tools: { allow: ['file_note', 'file_note_plain', 'file_note_broken'] },
      observability: { writeTo: false },
    }),
  );
  const given: (string | undefined)[] = [];
  const settle = async (name: string, labelFailed: boolean) => {
    const events = await invokeRegisteredTool({
      profile: 'failed_label_host',
      name,
      input: { title: 'Lamp' },
      onStage: (ctx) => {
        if (ctx.stage !== 'post_tool') return undefined;
        given.push(ctx.activityFailed);
        return labelFailed ? { labelFailed: true } : undefined;
      },
    });
    const [call] = toolCallsOf(events);
    return { phase: call?.state?.phase, label: call?.activityPast };
  };
  assertEquals(await settle('file_note', false), {
    phase: 'complete',
    label: 'Filed Lamp',
  });
  assertEquals(await settle('file_note', true), {
    phase: 'complete',
    label: "Couldn't file Lamp",
  });
  assertEquals(await settle('file_note_plain', true), {
    phase: 'complete',
    label: "Couldn't complete file note plain",
  });
  assertEquals(await settle('file_note_broken', false), {
    phase: 'error',
    label: "Couldn't file Lamp",
  });
  assertEquals(given, [
    "Couldn't file Lamp",
    "Couldn't file Lamp",
    "Couldn't complete file note plain",
    "Couldn't file Lamp",
  ]);
});

Deno.test('a failed label reads the input only, and a call to no tool names it in words', async () => {
  assertThrows(
    () =>
      registerTool({
        type: 'function',
        name: 'file_note_output',
        description: 'Files a note',
        category: 'test',
        access: 'read-write',
        paths: ['*'],
        loadTier: 'T0',
        permission: 'auto',
        labels: { activityFailed: "Couldn't file {output.filed}" },
        input: z.object({ title: z.string() }),
        output: z.object({ filed: z.string() }),
        handler: () => Promise.resolve({ filed: 'no' }),
      }),
    TheoremError,
    'activityFailed label: {output.filed} is only there once the call is done',
  );
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'no_tool_label_host',
      tools: { allow: [] },
      observability: { writeTo: false },
    }),
  );
  const events = await invokeRegisteredTool({
    profile: 'no_tool_label_host',
    name: 'no_such_tool',
    input: {},
  });
  assertEquals(toolEventsOf(events, 'error')[0]?.activityPast, "Couldn't complete no such tool");
});

Deno.test('a gate carries the tool access and its request filled from the call input', async () => {
  const base = {
    description: 'Books a table',
    category: 'test',
    access: 'read-write' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    labels: { request: 'book a table at {venue}' },
    input: z.object({ venue: z.string() }),
    output: z.object({ ok: z.boolean() }),
  };
  registerTool({
    ...base,
    type: 'function',
    name: 'request_every_call',
    permission: 'always_confirm',
    handler: () => Promise.resolve({ ok: true }),
  });
  registerTool({
    ...base,
    type: 'function',
    name: 'request_once',
    permission: 'session_consent',
    handler: () => Promise.resolve({ ok: true }),
  });
  registerTool({
    ...base,
    type: 'function',
    name: 'request_confirm',
    permission: 'auto',
    preTool: () => ({ confirm: { summary: 'Book it?' } }),
    handler: () => Promise.resolve({ ok: true }),
  });
  registerTool({
    ...base,
    type: 'http',
    name: 'request_http',
    permission: 'always_confirm',
    endpoint: 'https://api.example.com/book',
    method: 'POST',
  });
  registerTool({
    ...base,
    labels: { request: 'book a table at {venue|somewhere}' },
    type: 'function',
    name: 'request_fallback',
    permission: 'always_confirm',
    handler: () => Promise.resolve({ ok: true }),
  });
  registerTool({
    ...base,
    labels: {},
    type: 'function',
    name: 'request_unset',
    permission: 'always_confirm',
    handler: () => Promise.resolve({ ok: true }),
  });
  const names = [
    'request_every_call',
    'request_once',
    'request_confirm',
    'request_http',
    'request_fallback',
    'request_unset',
  ];
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'request_label_host',
      tools: { allow: names },
      observability: { writeTo: false },
    }),
  );
  const gateOf = async (name: string, input: unknown) =>
    toolEventsOf(
      await invokeRegisteredTool({
        profile: 'request_label_host',
        name,
        input,
      }),
      'gate',
    )[0]?.gate;

  for (const name of ['request_every_call', 'request_once', 'request_confirm', 'request_http']) {
    const gate = await gateOf(name, { venue: 'Noma' });
    assertEquals([name, gate?.request, gate?.access], [name, 'book a table at Noma', 'read-write']);
  }
  assertEquals((await gateOf('request_confirm', { venue: 'Noma' }))?.summary, 'Book it?');
  assertEquals(
    (await gateOf('request_fallback', { venue: ' ' }))?.request,
    'book a table at somewhere',
  );
  const unset = await gateOf('request_unset', { venue: 'Noma' });
  assertEquals(unset?.kind, 'permission');
  assertEquals(unset !== undefined && 'request' in unset, false);
});

Deno.test('a tool whose request label reads its output is refused at registration', () => {
  assertThrows(
    () =>
      registerTool({
        type: 'function',
        name: 'request_reads_output',
        description: 'Reads its output too early',
        category: 'test',
        access: 'read-only',
        paths: ['*'],
        loadTier: 'T0',
        permission: 'always_confirm',
        labels: { request: 'save {position}' },
        input: z.object({ title: z.string() }),
        output: z.object({ position: z.number() }),
        handler: () => Promise.resolve({ position: 1 }),
      }),
    TheoremError,
    "request label: {position} is not a field of this tool's input. Try {title}.",
  );
});

Deno.test('operation identity keeps distinct actions when a provider reuses its call ID', () => {
  const calls = toolCallsOf(
    ['first', 'second'].flatMap((operationId) => [
      {
        type: 'tool' as const,
        tool: {
          name: 'lookup',
          callId: 'reused',
          operationId,
          arguments: { operationId },
        },
      },
      {
        type: 'tool' as const,
        tool: {
          name: 'lookup',
          callId: 'reused',
          operationId,
          at: 0,
          phase: 'complete' as const,
          output: {},
        },
      },
    ]),
  );
  assertEquals(
    calls.map((call) => [call.operationId, call.arguments, call.state?.phase]),
    [
      ['first', { operationId: 'first' }, 'complete'],
      ['second', { operationId: 'second' }, 'complete'],
    ],
  );
});

Deno.test('operation identity refuses a phase with different call correlation', () => {
  assertThrows(
    () =>
      toolCallsOf([
        {
          type: 'tool',
          tool: {
            name: 'lookup',
            callId: 'first',
            operationId: 'operation',
            arguments: {},
          },
        },
        {
          type: 'tool',
          tool: {
            name: 'lookup',
            callId: 'second',
            operationId: 'operation',
            at: 0,
            phase: 'complete',
            output: {},
          },
        },
      ]),
    TheoremError,
  );
});

const ITEM_LABEL = [
  'when status is inactive: archiving {item_identifier}',
  'adding {nickname}',
  '+ renaming {item_identifier} to {nickname}',
  '+ moving {item_identifier} to {location}',
  '+ when switched_on is true: marking {item_identifier} switched on',
  'saving an item',
];

const ITEM_INPUT = {
  type: 'object',
  properties: {
    item_identifier: { type: 'string' },
    nickname: { type: 'string' },
    location: { anyOf: [{ type: 'string' }, { type: 'null' }] },
    status: { type: 'string', enum: ['active', 'inactive'] },
    switched_on: { type: 'boolean' },
    count: { type: 'number' },
    tags: { type: 'array', items: { type: 'string' } },
  },
};

Deno.test('a list label shows its first line that fits', () => {
  const fill = (input: unknown) => fillActivityLabel(ITEM_LABEL, { input });
  assertEquals(
    fill({ item_identifier: 'Lamp', status: 'inactive', nickname: 'Lampy' }),
    'archiving Lamp',
  );
  assertEquals(fill({ nickname: 'Lampy' }), 'adding Lampy');
  assertEquals(fill({ item_identifier: 'Lamp', status: 'active' }), 'saving an item');
  assertEquals(fill({}), 'saving an item');
});

Deno.test('neighbouring + lines that fit are joined in words', () => {
  const lines = ITEM_LABEL.slice(2);
  const fill = (input: unknown) => fillActivityLabel(lines, { input });
  assertEquals(fill({ item_identifier: 'Lamp', location: 'the hall' }), 'moving Lamp to the hall');
  assertEquals(
    fill({ item_identifier: 'Lamp', nickname: 'Lampy', location: 'the hall' }),
    'renaming Lamp to Lampy and moving Lamp to the hall',
  );
  assertEquals(
    fill({
      item_identifier: 'Lamp',
      nickname: 'Lampy',
      location: 'the hall',
      switched_on: true,
    }),
    'renaming Lamp to Lampy, moving Lamp to the hall, and marking Lamp switched on',
  );
  assertEquals(fill({ item_identifier: 'Lamp', switched_on: false }), 'saving an item');
});

Deno.test('a + run split by a plain line is two runs', () => {
  const lines = ['+ naming it {a}', 'moving it to {b}', '+ lighting it {c}', 'saving'];
  assertEquals(fillActivityLabel(lines, { input: { a: 'x', c: 'z' } }), 'naming it x');
  assertEquals(fillActivityLabel(lines, { input: { b: 'y', c: 'z' } }), 'moving it to y');
  assertEquals(fillActivityLabel(lines, { input: { c: 'z' } }), 'lighting it z');
});

Deno.test('a when compares what the model sent: `is`, `is not`, `is null`, and `and`', () => {
  const fits = (when: string, input: unknown) =>
    fillActivityLabel([`when ${when}: yes`, 'no'], { input });
  assertEquals(fits('status is inactive', { status: 'inactive' }), 'yes');
  assertEquals(fits('status is inactive', { status: 'active' }), 'no');
  assertEquals(fits('status is inactive', {}), 'no');
  assertEquals(fits('status is not inactive', { status: 'active' }), 'yes');
  assertEquals(fits('status is not inactive', {}), 'yes');
  assertEquals(fits('status is not inactive', { status: 'inactive' }), 'no');
  assertEquals(fits('location is null', { location: null }), 'yes');
  assertEquals(fits('location is null', {}), 'no');
  assertEquals(fits('location is null', { location: 'hall' }), 'no');
  assertEquals(fits('location is not null', { location: 'hall' }), 'yes');
  assertEquals(fits('location is not null', { location: null }), 'no');
  assertEquals(fits('switched_on is true', { switched_on: true }), 'yes');
  assertEquals(fits('count is 1200', { count: 1200 }), 'yes');
  assertEquals(fits('place.room is the hall', { place: { room: 'the hall' } }), 'yes');
  assertEquals(fits('status is inactive and switched_on is false', { status: 'inactive' }), 'no');
  assertEquals(
    fits('status is inactive and switched_on is false', {
      status: 'inactive',
      switched_on: false,
    }),
    'yes',
  );
});

Deno.test('a one-line label takes a when, and names the tool when it does not hold', () => {
  const label = 'when status is inactive: archiving {item_identifier}';
  assertEquals(
    fillActivityLabel(label, {
      input: { status: 'inactive', item_identifier: 'Lamp' },
    }),
    'archiving Lamp',
  );
  assertEquals(fillActivityLabel(label, { input: { item_identifier: 'Lamp' } }), undefined);
  assertEquals(activityLabelProblem(label, { input: ITEM_INPUT }), undefined);
  assertEquals(activityLabelProblem('Saving {nickname}', { input: ITEM_INPUT }), undefined);
});

Deno.test('a list label that cannot work is refused, with its line', () => {
  const problem = (lines: string[]) => activityLabelProblem(lines, { input: ITEM_INPUT });
  assertEquals(problem(ITEM_LABEL), undefined);
  assertEquals(problem(['when location is null: clearing its place', 'saving']), undefined);
  assertEquals(problem(['when count is 3: saving three', 'saving {nickname|an item}']), undefined);
  assertEquals(
    problem(['adding {nickname}']),
    'The last line must always fit, so every call gets a label: no "when", and a fallback on every {value}, like "saving the item".',
  );
  assertEquals(problem([]), problem(['adding {nickname}']));
  assertEquals(problem(['+ adding {nickname}', '+ moving to {location}']), problem([]));
  assertEquals(
    problem(['adding {nickname}', 'saving an item', 'moving to {location}', 'saving']),
    'Line 2 always fits, so the lines below it are never read. Move it to the end.',
  );
  assertEquals(
    problem(['when staus is inactive: archiving', 'saving']),
    'Line 1: "staus" in the "when" is not a field of this tool\'s input. Try "item_identifier", "nickname", "location", or "status".',
  );
  assertEquals(
    problem(['adding {nickname}', 'when status is inactiv: archiving', 'saving']),
    'Line 2: "status" is never "inactiv". It is "active" or "inactive".',
  );
  assertEquals(
    problem(['when switched_on is yes: blooming', 'saving']),
    'Line 1: "switched_on" is never "yes". It is "true" or "false".',
  );
  assertEquals(
    problem(['when nickname is null: clearing', 'saving']),
    'Line 1: "nickname" is never null.',
  );
  assertEquals(
    problem(['when tags is red: tagging', 'saving']),
    'Line 1: "tags" in the "when" is a list or group; a "when" compares text, a number, or true or false, or says which field a group has, like "when tags has <field>".',
  );
  assertEquals(
    problem(['when output.saved is true: saved', 'saving']),
    'Line 1: A "when" reads what the model sent; "output.saved" is only there once the call is done.',
  );
  const unreadable =
    'Line 1: A line that opens with "when" needs a condition and a colon, like "when status is archived: archiving {name}". A condition uses "is", "is not", "is null", "has", and "and".';
  assertEquals(problem(['when it rains', 'saving']), unreadable);
  assertEquals(problem(['when status equals inactive: archiving', 'saving']), unreadable);
  assertEquals(
    problem(['when status is inactive:', 'saving']),
    'Line 1: It has no wording to show.',
  );
  assertEquals(problem(['', 'saving']), 'Line 1: It has no wording to show.');
  assertEquals(
    problem(['adding {nicknam}', 'saving']),
    "Line 1: {nicknam} is not a field of this tool's input. Try {item_identifier}, {nickname}, {location}, or {status}.",
  );
});

Deno.test('a tool whose list label cannot work is refused at registration', () => {
  const tool = (activity: string[]) => ({
    type: 'function' as const,
    name: 'list_label_checked',
    description: 'Checks its list labels',
    category: 'test',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
    labels: { activity },
    input: z.object({
      title: z.string().optional(),
      status: z.enum(['kept', 'archived']),
    }),
    output: z.object({ saved: z.boolean() }),
    handler: () => Promise.resolve({ saved: true }),
  });
  registerTool(tool(['when status is archived: archiving {title}', 'saving {title|an item}']));
  assertThrows(
    () => registerTool(tool(['when status is gone: archiving {title}', 'saving'])),
    TheoremError,
    'Tool "list_label_checked" activity label: Line 1: "status" is never "gone". It is "kept" or "archived".',
  );
  assertThrows(
    () => registerTool(tool(['saving {title}'])),
    TheoremError,
    'The last line must always fit',
  );
});

Deno.test('a mistyped list offers the list that is there, its length first when the label ended in one', () => {
  const output = {
    type: 'object',
    properties: {
      result: {
        type: 'array',
        items: {
          type: 'object',
          properties: { region_id: { type: 'string' } },
        },
      },
    },
  };
  assertEquals(
    activityLabelProblem('Listed {regions.length} regions', {
      input: { type: 'object', properties: {} },
      output,
    }),
    "{regions.length} is not a field of this tool's input or output. Try {result.length} or {result.0.region_id}.",
  );
});

Deno.test('a count takes the word for one or for any other number', () => {
  const found = (hits: unknown[]) =>
    fillActivityLabel('Found {length hit|hits} for {q}', {
      input: { q: 'memory' },
      output: hits,
    });
  assertEquals(found([{}]), 'Found 1 hit for memory');
  assertEquals(found([]), 'Found 0 hits for memory');
  assertEquals(found([{}, {}]), 'Found 2 hits for memory');
  const values = {
    input: { total: 1234.5, name: 'x', words: 'a|b' },
    output: {},
  };
  assertEquals(fillActivityLabel('{total item|items}', values), '1,234.5 items');
  assertEquals(fillActivityLabel('{ total item|items }', values), '1,234.5 items');
  assertEquals(fillActivityLabel('{name item|items}', values), undefined);
  assertEquals(fillActivityLabel('{name item|items|some items}', values), 'some items');
  assertEquals(fillActivityLabel('{missing item|items|no|items}', values), 'no|items');
  assertEquals(fillActivityLabel('{missing | none}', values), 'none');
});

Deno.test('a count with one form, or of a value that is not a number, is refused', () => {
  const schemas = {
    input: z.toJSONSchema(z.object({ q: z.string() })),
    output: z.toJSONSchema(z.object({ hits: z.array(z.string()), total: z.number() })),
  };
  const problem = (label: string | string[]) => activityLabelProblem(label, schemas);
  assertEquals(problem('{hits.length hit|hits} for {q}'), undefined);
  assertEquals(problem('{total hit|hits}'), undefined);
  assertEquals(
    problem('{total hits}'),
    '{total hits} needs a word for one and a word for any other number, like {total item|items}.',
  );
  assertEquals(
    problem('{q hit|hits}'),
    '{q} is not a number, so it has no plural. Count a list with {q.length hit|hits}.',
  );
  assertEquals(problem(['when q is x: {q}', '{hits.length hit|hits|some hits}']), undefined);
});

const KEYED_INPUT = {
  type: 'object',
  properties: {
    action: {
      anyOf: [
        {
          type: 'object',
          properties: {
            save: { type: 'object', properties: { title: { type: 'string' } } },
          },
        },
        {
          type: 'object',
          properties: {
            erase: { type: 'object', properties: { id: { type: 'string' } } },
          },
        },
      ],
    },
    note: { type: 'string' },
  },
};

Deno.test('a when asks which field a group has: `has`', () => {
  const label = ['when action has erase: erasing an item', 'saving {action.save.title|an item}'];
  assertEquals(activityLabelProblem(label, { input: KEYED_INPUT }), undefined);
  const fill = (input: unknown) => fillActivityLabel(label, { input });
  assertEquals(fill({ action: { erase: { id: 'a.1' } } }), 'erasing an item');
  assertEquals(fill({ action: { save: { title: 'Lamp' } } }), 'saving Lamp');
  assertEquals(fill({ action: { erase: null } }), 'erasing an item');
  assertEquals(fill({ action: 'erase' }), 'saving an item');
  assertEquals(fill({}), 'saving an item');
  assertEquals(
    fillActivityLabel(['when action has erase and note is soon: soon', 'no'], {
      input: { action: { erase: {} }, note: 'soon' },
    }),
    'soon',
  );
});

const FLAT_INPUT = {
  type: 'object',
  properties: {
    location: { type: ['string', 'null'] },
    name: { type: 'string' },
  },
};

Deno.test('`input has` asks whether a flat call sent a top-level field', () => {
  const label = [
    '+ when location is null: clearing your location',
    '+ when input has location and location is not null: setting your location',
    '+ changing your name to {name}',
    'updating your settings',
  ];
  assertEquals(activityLabelProblem(label, { input: FLAT_INPUT }), undefined);
  const fill = (input: unknown) => fillActivityLabel(label, { input });
  assertEquals(fill({ location: 'place.1' }), 'setting your location');
  assertEquals(fill({ location: null }), 'clearing your location');
  assertEquals(fill({ name: 'Ana' }), 'changing your name to Ana');
  assertEquals(
    activityLabelProblem(['when input has place: placing', 'saving'], {
      input: FLAT_INPUT,
    }),
    'Line 1: "input" never has "place". It has "location" or "name".',
  );
});

Deno.test('a `has` that cannot work is refused, with its line', () => {
  const problem = (lines: string[]) => activityLabelProblem(lines, { input: KEYED_INPUT });
  assertEquals(
    problem(['when action has remove: removing', 'saving']),
    'Line 1: "action" never has "remove". It has "save" or "erase".',
  );
  assertEquals(
    problem(['when note has erase: erasing', 'saving']),
    'Line 1: "note" in the "when" is not a group, so it has no "erase". "has" asks which field a group holds.',
  );
  assertEquals(
    problem(['when actions has erase: erasing', 'saving']),
    'Line 1: "actions" in the "when" is not a field of this tool\'s input. Try "action" or "note".',
  );
  assertEquals(
    problem(['when action.save.title has erase: erasing', 'saving']),
    'Line 1: "action.save.title" in the "when" is not a group, so it has no "erase". "has" asks which field a group holds.',
  );
  assertEquals(problem(['when action.save has title: titling', 'saving']), undefined);
});

Deno.test('post_tool receives the filled request label for a call that ran, was declined, or was denied', async () => {
  const base = {
    type: 'function' as const,
    description: 'Opens a window on the hall',
    category: 'test',
    access: 'read-write' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    input: z.object({ room: z.string() }),
    output: z.object({ opened: z.boolean() }),
    handler: () => Promise.resolve({ opened: true }),
  };
  registerTool({
    ...base,
    name: 'open_window',
    permission: 'always_confirm',
    labels: { request: 'open the window in {room}' },
  });
  registerTool({ ...base, name: 'open_window_plain', permission: 'auto' });
  registerTool({
    ...base,
    name: 'open_window_breaks',
    permission: 'auto',
    labels: { request: 'open the window in {room}' },
    handler: () => Promise.reject(new Error('The latch is stuck.')),
  });
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'request_label_host',
      tools: {
        allow: ['open_window', 'open_window_plain', 'open_window_breaks'],
      },
      observability: { writeTo: false },
    }),
  );
  const requestAfter = async (
    name: string,
    extra: {
      resume?: { granted: boolean; cause?: 'declined' };
      deny?: boolean;
    },
  ) => {
    const seen: { request: string | undefined; kind: string | undefined }[] = [];
    await invokeRegisteredTool({
      profile: 'request_label_host',
      name,
      input: { room: 'the hall' },
      ...(extra.resume ? { resume: extra.resume } : {}),
      onStage: (ctx) => {
        if (ctx.stage === 'post_tool') {
          seen.push({ request: ctx.request, kind: ctx.failure?.kind });
        }
        if (ctx.stage === 'pre_tool' && extra.deny) {
          return { deny: { code: 'held_back' } };
        }
        return undefined;
      },
    });
    return seen;
  };
  assertEquals(await requestAfter('open_window', { resume: { granted: true } }), [
    { request: 'open the window in the hall', kind: undefined },
  ]);
  assertEquals(
    await requestAfter('open_window', {
      resume: { granted: false, cause: 'declined' },
    }),
    [{ request: 'open the window in the hall', kind: 'declined' }],
  );
  assertEquals(
    await requestAfter('open_window', {
      resume: { granted: true },
      deny: true,
    }),
    [{ request: 'open the window in the hall', kind: 'blocked' }],
  );
  assertEquals(await requestAfter('open_window_plain', {}), [
    { request: undefined, kind: undefined },
  ]);
  assertEquals(await requestAfter('open_window_breaks', {}), [
    { request: 'open the window in the hall', kind: 'failed' },
  ]);
});

Deno.test('a labelName answer of null holds a value back: its line is skipped for the next, and a fallback fills', () => {
  const labelName = (value: string) =>
    value === 'p.awj' ? 'Monty' : /^[a-z]+\./.test(value) ? null : undefined;
  const template = ['watering {plant}', 'watering a plant'];
  assertEquals(
    fillActivityLabel(template, { input: { plant: 'p.awj' } }, labelName),
    'watering Monty',
  );
  assertEquals(
    fillActivityLabel(template, { input: { plant: 'p.zzz' } }, labelName),
    'watering a plant',
  );
  assertEquals(
    fillActivityLabel('{plant|your plant}', { input: { plant: 'p.zzz' } }, labelName),
    'your plant',
  );
  assertEquals(fillActivityLabel('{plant}', { input: { plant: 'p.zzz' } }, labelName), undefined);
  assertEquals(
    fillActivityLabel(template, { input: { plant: 'fern' } }, labelName),
    'watering fern',
  );
});
