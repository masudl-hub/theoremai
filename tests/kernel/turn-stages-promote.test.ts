import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { z } from 'zod';
import { invokeTool, registerProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import {
  applyStageResult,
  type StageContext,
  type StageHandler,
  type StageResult,
} from '../../src/kernel/stages.ts';
import { createMemoryToolExecution } from '../../src/kernel/tools/memory-execution.ts';
import type { ToolExecutionCoordinator } from '../../src/kernel/tools/operation.ts';
import type { TurnEvent, TurnModel } from '../../src/kernel/types.ts';
import { geminiModels } from '../fixtures/models.ts';

const steer = { role: 'user', content: 'and the lamp?' } as const;

function tool(
  name: string,
  loadTier: 'T0' | 'T2',
  handler: () => { ok: boolean } = () => ({ ok: true }),
) {
  registerTool({
    type: 'function',
    name,
    description: `${name} probe`,
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier,
    permission: 'auto',
    input: z.object({}),
    output: z.object({ ok: z.boolean() }),
    handler,
  });
}

tool('promote_here', 'T0');
tool('promote_later', 'T2');
tool('promote_other', 'T2');

/**
 * A turn whose first call uses a tool and whose second answers. The handler injects at `stage`
 * once; returns the tools each model call was offered.
 */
async function offered(
  id: string,
  stage: 'post_tool' | 'before_end',
  inject: StageResult,
  execution?: ToolExecutionCoordinator,
) {
  registerProfile(
    defineProfile({
      type: 'text',
      id,
      identity: { handle: 'bot' },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['promote_here', 'promote_later'] },
      inputs: { text: true },
    }),
  );
  const listed: string[][] = [];
  const model: TurnModel = {
    complete: async function* (req) {
      listed.push((req.wireTools ?? []).map((wire) => wire.name));
      if (listed.length === 1 && stage === 'post_tool') {
        yield { type: 'tool', tool: { name: 'promote_here', arguments: {}, callId: 'c1' } };
        return;
      }
      yield { type: 'text', text: `reply ${listed.length}` };
      yield { type: 'done', stop: { kind: 'completed' } };
    },
  };
  let injected = false;
  for await (const _ of runTurn(
    {
      profile: id,
      input: { text: 'hi' },
      ...(execution ? { execution } : {}),
      onStage: (ctx) => {
        if (ctx.stage !== stage || injected) return;
        injected = true;
        return inject;
      },
    },
    model,
  ));
  return listed;
}

Deno.test('promote: a post_tool inject puts the T2 tool it brings on the next call', async () => {
  const listed = await offered('promote.post_tool', 'post_tool', {
    inject: [steer],
    promote: ['promote_later'],
  });
  assertEquals(listed, [['promote_here'], ['promote_here', 'promote_later']]);
});

Deno.test('promote: a post_tool inject a tool coordinator saves keeps the tool it brings', async () => {
  const execution = createMemoryToolExecution();
  const listed = await offered(
    'promote.post_tool.coordinated',
    'post_tool',
    { inject: [steer], promote: ['promote_later'] },
    execution,
  );
  assertEquals(listed, [['promote_here'], ['promote_here', 'promote_later']]);
});

Deno.test('promote: a before_end inject puts the T2 tool it brings on the next call', async () => {
  const listed = await offered('promote.before_end', 'before_end', {
    inject: [steer],
    promote: ['promote_later'],
  });
  assertEquals(listed, [['promote_here'], ['promote_here', 'promote_later']]);
});

Deno.test('promote: a tool the turn could not load stays off the list', async () => {
  const listed = await offered('promote.outside', 'before_end', {
    inject: [steer],
    promote: ['promote_other', 'promote_here', 'no_such_tool'],
  });
  assertEquals(listed, [['promote_here'], ['promote_here']]);
});

Deno.test('promote: an inject without promote leaves the list as it was', async () => {
  const listed = await offered('promote.none', 'before_end', { inject: [steer] });
  assertEquals(listed, [['promote_here'], ['promote_here']]);
});

Deno.test('promote: a promote that is not a list of ids warns and promotes nothing', () => {
  const bad = applyStageResult({
    stage: 'before_end',
    result: { inject: [steer], promote: [''] },
    injectAllowed: true,
  });
  assertEquals(bad.inject, { messages: [steer] });
  assertEquals(bad.promote, undefined);
  assertEquals(
    bad.warnings.map((w) => w.code),
    ['tool_list_invalid'],
  );
  const good = applyStageResult({
    stage: 'before_end',
    result: { inject: [steer], promote: ['promote_later'] },
    injectAllowed: true,
  });
  assertEquals(good.inject, { messages: [steer] });
  assertEquals(good.promote, ['promote_later']);
});

/** The tool each scripted step calls; a step past the script answers in words. */
type Script = readonly (readonly string[])[];

/** Runs a turn over three tools, `promote_other` on the list from the start only when `t1` names it. */
async function run(
  id: string,
  script: Script,
  onStage: StageHandler,
  extra: {
    t1?: string[];
    allowSteering?: boolean;
    execution?: ToolExecutionCoordinator;
  } = {},
) {
  registerProfile(
    defineProfile({
      type: 'text',
      id,
      identity: { handle: 'bot' },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 4,
      tools: {
        allow: ['promote_here', 'promote_later', 'promote_throws'],
        ...(extra.t1 ? { t1Policy: () => extra.t1 ?? [] } : {}),
      },
      ...(extra.allowSteering === undefined
        ? {}
        : { turnBehaviour: { allowSteering: extra.allowSteering } }),
      inputs: { text: true },
    }),
  );
  const listed: string[][] = [];
  const model: TurnModel = {
    complete: async function* (req) {
      const calls = script[listed.length] ?? [];
      listed.push((req.wireTools ?? []).map((wire) => wire.name).sort());
      const step = listed.length;
      for (const [index, name] of calls.entries()) {
        yield { type: 'tool', tool: { name, arguments: {}, callId: `c${step}_${index}` } };
      }
      if (calls.length > 0) return;
      yield { type: 'text', text: `reply ${step}` };
      yield { type: 'done', stop: { kind: 'completed' } };
    },
  };
  const events: TurnEvent[] = [];
  for await (const event of runTurn(
    {
      profile: id,
      input: { text: 'hi' },
      ...(extra.execution ? { execution: extra.execution } : {}),
      onStage,
    },
    model,
  )) {
    events.push(event);
  }
  return { listed, events };
}

/** Answers `result` the first time `when` holds. */
function once(when: (ctx: StageContext) => boolean, result: StageResult): StageHandler {
  let done = false;
  return (ctx) => {
    if (done || !when(ctx)) return;
    done = true;
    return result;
  };
}

const changes = (events: readonly TurnEvent[]) =>
  events.flatMap((event) =>
    event.type === 'stage' && event.tools
      ? [
          {
            stage: event.stage,
            loaded: event.tools.loaded.map((wire) => wire.name),
            unloaded: event.tools.unloaded,
          },
        ]
      : [],
  );
const warned = (events: readonly TurnEvent[]) =>
  events.flatMap((event) =>
    event.type === 'stage' ? (event.stageWarnings ?? []).map((w) => [w.code, w.field]) : [],
  );
const settledAs = (events: readonly TurnEvent[], name: string) =>
  events.flatMap((event) =>
    event.type === 'tool' &&
    event.tool.name === name &&
    event.tool.phase !== undefined &&
    ['complete', 'error', 'gate'].includes(event.tool.phase)
      ? [event.tool.phase]
      : [],
  );

const HERE = ['promote_here', 'promote_throws'].sort();
const BOTH = [...HERE, 'promote_later'].sort();

tool('promote_throws', 'T0', () => {
  throw new Error('no');
});

for (const [stage, lists] of [
  ['pre_turn', [BOTH, BOTH]],
  ['pre_tool', [HERE, BOTH]],
  ['post_tool', [HERE, BOTH]],
  ['post_step', [HERE, BOTH]],
] as const) {
  Deno.test(`promote: ${stage} adds a tool with no message, from the next model step`, async () => {
    const { listed, events } = await run(
      `promote.alone.${stage}`,
      [['promote_here']],
      once((ctx) => ctx.stage === stage, { promote: ['promote_later'] }),
    );
    assertEquals(listed, lists);
    assertEquals(changes(events), [{ stage, loaded: ['promote_later'], unloaded: [] }]);
    assertEquals(warned(events), []);
  });

  Deno.test(`demote: ${stage} takes a loaded tool off for the rest of the turn`, async () => {
    const { listed, events } = await run(
      `demote.alone.${stage}`,
      [['promote_here'], ['promote_here']],
      once((ctx) => ctx.stage === stage, { demote: ['promote_later'] }),
      { t1: ['promote_later'] },
    );
    assertEquals(listed, stage === 'pre_turn' ? [HERE, HERE, HERE] : [BOTH, HERE, HERE]);
    assertEquals(changes(events), [{ stage, loaded: [], unloaded: ['promote_later'] }]);
  });
}

Deno.test('promote: before_end with no message adds the tool and still ends the turn', async () => {
  const { listed, events } = await run(
    'promote.alone.before_end',
    [],
    once((ctx) => ctx.stage === 'before_end', { promote: ['promote_later'] }),
  );
  assertEquals(listed, [HERE]);
  assertEquals(changes(events), [{ stage: 'before_end', loaded: ['promote_later'], unloaded: [] }]);
});

Deno.test('promote and demote are refused at post_turn', () => {
  const applied = applyStageResult({
    stage: 'post_turn',
    result: { promote: ['promote_later'], demote: ['promote_later'] },
    injectAllowed: true,
  });
  assertEquals([applied.promote, applied.demote], [undefined, undefined]);
  assertEquals(
    applied.warnings.map((w) => [w.code, w.field]),
    [
      ['affordance_not_allowed', 'promote'],
      ['affordance_not_allowed', 'demote'],
    ],
  );
});

Deno.test('demote wins over promote of the same tool in one result', async () => {
  const { listed } = await run(
    'demote.wins',
    [['promote_here']],
    once((ctx) => ctx.stage === 'post_tool', {
      promote: ['promote_later'],
      demote: ['promote_later'],
    }),
    { t1: ['promote_later'] },
  );
  assertEquals(listed, [BOTH, HERE]);
});

Deno.test('demote leaves a T0 tool and an unknown tool as they are, and says nothing', async () => {
  const { listed, events } = await run(
    'demote.t0',
    [['promote_here']],
    once((ctx) => ctx.stage === 'post_tool', { demote: ['promote_here', 'no_such_tool'] }),
  );
  assertEquals(listed, [HERE, HERE]);
  assertEquals(changes(events), []);
});

Deno.test('demote is no ban: a later promote brings the tool back', async () => {
  const { listed } = await run(
    'demote.back',
    [['promote_here'], ['promote_here']],
    (ctx) => {
      if (ctx.stage !== 'post_step') return;
      return ctx.step === 1 ? { demote: ['promote_later'] } : { promote: ['promote_later'] };
    },
    { t1: ['promote_later'] },
  );
  assertEquals(listed, [BOTH, HERE, BOTH]);
});

Deno.test('demote: a call already made in the step still runs', async () => {
  const { listed, events } = await run(
    'demote.same_step',
    [['promote_here', 'promote_later']],
    once((ctx) => ctx.stage === 'pre_tool' && ctx.tool === 'promote_here', {
      demote: ['promote_later'],
    }),
    { t1: ['promote_later'] },
  );
  assertEquals(settledAs(events, 'promote_later'), ['complete']);
  assertEquals(listed, [BOTH, HERE]);
});

Deno.test('promote holds when its call is denied, fails, or stops at a gate', async () => {
  const denied = await run(
    'promote.denied',
    [['promote_here']],
    once((ctx) => ctx.stage === 'pre_tool', {
      deny: { message: 'not now' },
      promote: ['promote_later'],
    }),
  );
  assertEquals(settledAs(denied.events, 'promote_here'), ['error']);
  assertEquals(denied.listed, [HERE, BOTH]);

  const failed = await run(
    'promote.failed',
    [['promote_throws']],
    once((ctx) => ctx.stage === 'post_tool', { promote: ['promote_later'] }),
  );
  assertEquals(settledAs(failed.events, 'promote_throws'), ['error']);
  assertEquals(failed.listed, [HERE, BOTH]);

  const gated = await run(
    'promote.gated',
    [['promote_here']],
    once((ctx) => ctx.stage === 'pre_tool', {
      confirm: true,
      promote: ['promote_later'],
    }),
  );
  assertEquals(settledAs(gated.events, 'promote_here'), ['gate']);
  const done = gated.events.find((event) => event.type === 'done');
  assertEquals(done?.type === 'done' && [...(done.tools?.visible ?? [])].sort(), BOTH);
});

Deno.test('an abort beside promote changes no tool', async () => {
  for (const stage of ['pre_turn', 'pre_tool', 'post_tool', 'before_end'] as const) {
    const { events } = await run(
      `promote.abort.${stage}`,
      [['promote_here']],
      once((ctx) => ctx.stage === stage, {
        abort: { reason: 'halt' },
        promote: ['promote_later'],
      }),
    );
    assertEquals(changes(events), []);
  }
});

Deno.test('promote holds where its message may not land', async () => {
  const { listed, events } = await run(
    'promote.no_steering',
    [['promote_here']],
    once((ctx) => ctx.stage === 'post_tool', { inject: [steer], promote: ['promote_later'] }),
    { allowSteering: false },
  );
  assertEquals(listed, [HERE, BOTH]);
  assertEquals(warned(events).length, 1);
});

Deno.test('a saved call changes the list again as its stages did, without running them', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      id: 'promote.replay',
      identity: { handle: 'bot' },
      ...geminiModels('gemini35FlashLite'),
      tools: { allow: ['promote_here', 'promote_later'] },
      inputs: { text: true },
    }),
  );
  let stages = 0;
  const request = {
    profile: 'promote.replay',
    name: 'promote_here',
    input: {},
    callId: 'call_1',
    operationId: 'op_1',
    execution: createMemoryToolExecution(),
    onStage: (ctx: StageContext): StageResult | undefined => {
      stages += 1;
      if (ctx.stage === 'pre_tool') return { promote: ['promote_later'] };
      return ctx.stage === 'post_tool' ? { demote: ['promote_later'] } : undefined;
    },
  };
  const expected = [
    { stage: 'pre_tool', loaded: ['promote_later'], unloaded: [] },
    { stage: 'post_tool', loaded: [], unloaded: ['promote_later'] },
  ];
  assertEquals(changes(await Array.fromAsync(invokeTool(request))), expected);
  const ran = stages;
  assertEquals(changes(await Array.fromAsync(invokeTool(request))), expected);
  assertEquals(stages, ran);
});
