import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assertEquals, assertThrows } from '@std/assert';
import { z } from 'zod';
import {
  registerProfile,
  registerStructured,
  registerTool,
  type StageContext,
  type TurnEvent,
} from '../../mod.ts';
import { TheoremError } from '../../src/guardrails/error.ts';
import { ToolFailed } from '../../src/kernel/tools/failed.ts';
import type { ModelRequest, TurnModel } from '../../src/kernel/types.ts';
import { toolEventsOf } from '../fixtures/events.ts';
import { geminiModels } from '../fixtures/models.ts';

const ran: string[] = [];
/** Whether `loop_other` fails. */
let otherFails = false;

registerTool({
  type: 'function',
  name: 'loop_lookup',
  description: 'Look up an item',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.object({ item: z.string(), note: z.string().optional() }),
  output: z.object({ found: z.boolean() }),
  handler: (input) => {
    ran.push(input.item);
    if (input.item.startsWith('bad')) {
      throw new ToolFailed({ code: 'no_item', kind: 'failed', message: 'No such item.' });
    }
    if (input.item === 'slow') {
      throw new ToolFailed({ code: 'slow', kind: 'timeout', message: 'Took too long.' });
    }
    return { found: true };
  },
});
registerTool({
  type: 'function',
  name: 'loop_other',
  description: 'Do something else',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.object({}),
  output: z.object({ done: z.boolean() }),
  handler: () => {
    ran.push('other');
    if (otherFails) {
      throw new ToolFailed({ code: 'no_other', kind: 'failed', message: 'Not now.' });
    }
    return { done: true };
  },
});

const base = {
  type: 'text',
  ...geminiModels('gemini35FlashLite'),
  maxSteps: 12,
  inputs: { text: true },
} as const;
registerProfile({
  ...base,
  id: 'loop_guarded',
  identity: { handle: 'loop_guarded', system: 'You help.' },
  tools: {
    allow: ['loop_lookup', 'loop_other'],
    loopGuard: { sameCall: true, toolFailures: 3 },
  },
});
registerProfile({
  ...base,
  id: 'loop_last_step',
  identity: { handle: 'loop_last_step', system: 'You help.' },
  maxSteps: 5,
  turnBehaviour: { atStepLimit: 'answer' },
  tools: { allow: ['loop_lookup', 'loop_other'], loopGuard: { toolFailures: 3 } },
});
registerProfile({
  ...base,
  id: 'loop_open',
  identity: { handle: 'loop_open', system: 'You help.' },
  tools: { allow: ['loop_lookup', 'loop_other'] },
});

type Call = { name: string; arguments: Record<string, unknown> };

/** A model that makes each step's calls in order, then answers. */
function scripted(steps: readonly (readonly Call[])[], requests: ModelRequest[] = []): TurnModel {
  let step = 0;
  return {
    async *complete(request) {
      await Promise.resolve();
      requests.push(request);
      const calls = steps[step];
      step += 1;
      if (!calls) {
        yield { type: 'text', text: 'Done.' };
        return;
      }
      for (const [index, call] of calls.entries()) {
        yield { type: 'tool', tool: { ...call, callId: `c${step}-${index}` } };
      }
    },
  };
}

const lookup = (item: string, note?: string): Call => ({
  name: 'loop_lookup',
  arguments: note === undefined ? { item } : { item, note },
});
const other: Call = { name: 'loop_other', arguments: {} };

async function codes(profile: string, steps: readonly (readonly Call[])[]): Promise<string[]> {
  ran.length = 0;
  const events: TurnEvent[] = [];
  for await (const event of runTurn({ profile, input: { text: 'Find it.' } }, scripted(steps)))
    events.push(event);
  return toolEventsOf(events, 'error').map((error) => error.failure.code);
}

Deno.test('the same failed call sent again is refused, and the tool closes at its third failed step', async () => {
  const refused = await codes(
    'loop_guarded',
    Array.from({ length: 6 }, () => [lookup('bad')]),
  );
  assertEquals(ran, ['bad']);
  assertEquals(refused, [
    'no_item',
    'same_call',
    'same_call',
    'tool_failing',
    'tool_failing',
    'tool_failing',
  ]);
});

Deno.test('another tool that works lets a failed call be sent again', async () => {
  const refused = await codes('loop_guarded', [[lookup('bad')], [other], [lookup('bad')]]);
  assertEquals(ran, ['bad', 'other', 'bad']);
  assertEquals(refused, ['no_item', 'no_item']);
});

Deno.test('a failed call stays refused when what came between failed too', async () => {
  otherFails = true;
  try {
    const refused = await codes('loop_guarded', [[lookup('bad')], [other], [lookup('bad')]]);
    assertEquals(ran, ['bad', 'other']);
    assertEquals(refused, ['no_item', 'no_other', 'same_call']);
  } finally {
    otherFails = false;
  }
});

Deno.test('a failed call stays refused when only its own tool worked, on other input', async () => {
  const refused = await codes('loop_guarded', [[lookup('bad')], [lookup('good')], [lookup('bad')]]);
  assertEquals(ran, ['bad', 'good']);
  assertEquals(refused, ['no_item', 'same_call']);
});

/** The tools each model step was offered, and what `before_end` was told is closed. */
const namesOf = (tools: ModelRequest['wireTools']) => tools?.map(({ name }) => name);

async function offeredTools(steps: readonly (readonly Call[])[]) {
  ran.length = 0;
  const requests: ModelRequest[] = [];
  const closed: StageContext['closedTools'][] = [];
  const request = {
    profile: 'loop_guarded',
    input: { text: 'Find it.' },
    onStage: (ctx: StageContext) => {
      if (ctx.stage === 'before_end') closed.push(ctx.closedTools);
      return undefined;
    },
  };
  const events: TurnEvent[] = [];
  for await (const event of runTurn(request, scripted(steps, requests))) events.push(event);
  const refused = toolEventsOf(events, 'error').map((error) => error.failure.code);
  const offered = requests.map(({ wireTools }) => namesOf(wireTools) ?? []);
  return { offered, closed, refused };
}

Deno.test("a closed tool leaves the model's list, a call to it is refused, and before_end is told", async () => {
  const { offered, closed, refused } = await offeredTools([
    [lookup('bad', '1')],
    [lookup('bad', '2')],
    [lookup('bad', '3')],
    [lookup('good')],
    [other],
  ]);
  const both = ['loop_lookup', 'loop_other'];
  assertEquals(offered, [both, both, both, ['loop_other'], ['loop_other'], ['loop_other']]);
  assertEquals(ran, ['bad', 'bad', 'bad', 'other']);
  assertEquals(refused, ['no_item', 'no_item', 'no_item', 'tool_failing']);
  assertEquals(closed, [['loop_lookup']]);
});

Deno.test('a closed tool and the last step each give their own reason, and keep the whole list declared', async () => {
  ran.length = 0;
  const requests: ModelRequest[] = [];
  const steps = [
    [lookup('bad', '1')],
    [lookup('bad', '2')],
    [lookup('bad', '3')],
    [lookup('good')],
    [lookup('good'), other],
  ];
  const events = await Array.fromAsync(
    runTurn({ profile: 'loop_last_step', input: { text: 'Find it.' } }, scripted(steps, requests)),
  );
  const both = ['loop_lookup', 'loop_other'];
  assertEquals(
    requests.map((request) => [
      namesOf(request.wireTools) ?? [],
      namesOf(request.declaredTools),
      request.lastStepNote !== undefined,
    ]),
    [
      [both, undefined, false],
      [both, undefined, false],
      [both, undefined, false],
      [['loop_other'], both, false],
      [[], both, true],
    ],
  );
  assertEquals(ran, ['bad', 'bad', 'bad']);
  assertEquals(
    toolEventsOf(events, 'error').map((error) => error.failure.code),
    ['no_item', 'no_item', 'no_item', 'tool_failing', 'not_offered', 'not_offered'],
  );
});

Deno.test('a tool closed in a step is back when a later call of that step works', async () => {
  const { offered, closed } = await offeredTools([
    [lookup('bad', '1')],
    [lookup('bad', '2')],
    [lookup('bad', '3'), lookup('good')],
  ]);
  assertEquals(
    offered.map((names) => names.length),
    [2, 2, 2, 2],
  );
  assertEquals(closed, [undefined]);
});

Deno.test('input that differs only in key order is the same call', async () => {
  const refused = await codes('loop_guarded', [
    [{ name: 'loop_lookup', arguments: { item: 'bad', note: 'a' } }],
    [{ name: 'loop_lookup', arguments: { note: 'a', item: 'bad' } }],
  ]);
  assertEquals(ran, ['bad']);
  assertEquals(refused, ['no_item', 'same_call']);
});

Deno.test("a tool's failed steps count across the turn; another tool's success does not reset them", async () => {
  const refused = await codes('loop_guarded', [
    [lookup('bad', '1')],
    [other],
    [lookup('bad', '2')],
    [other],
    [lookup('bad', '3')],
    [lookup('bad', '4')],
  ]);
  assertEquals(ran, ['bad', 'other', 'bad', 'other', 'bad']);
  assertEquals(refused, ['no_item', 'no_item', 'no_item', 'tool_failing']);
});

Deno.test('a success of the tool itself sets its count back to 0', async () => {
  const refused = await codes('loop_guarded', [
    [lookup('bad', '1')],
    [lookup('bad', '2')],
    [lookup('good')],
    [lookup('bad', '3')],
    [lookup('bad', '4')],
  ]);
  assertEquals(ran, ['bad', 'bad', 'good', 'bad', 'bad']);
  assertEquals(refused, ['no_item', 'no_item', 'no_item', 'no_item']);
});

Deno.test('a time limit counts as any failure does', async () => {
  const same = await codes('loop_guarded', [[lookup('slow')], [lookup('slow')]]);
  assertEquals(ran, ['slow']);
  assertEquals(same, ['slow', 'same_call']);
  const changed = await codes(
    'loop_guarded',
    ['1', '2', '3', '4'].map((note) => [lookup('slow', note)]),
  );
  assertEquals(ran, ['slow', 'slow', 'slow']);
  assertEquals(changed, ['slow', 'slow', 'slow', 'tool_failing']);
});

Deno.test('three calls that fail side by side are one failed step, so the tool stays open', async () => {
  const { offered, closed, refused } = await offeredTools([
    [lookup('bad', '1'), lookup('bad', '2'), lookup('bad', '3')],
    [lookup('good')],
  ]);
  assertEquals(ran, ['bad', 'bad', 'bad', 'good']);
  assertEquals(refused, ['no_item', 'no_item', 'no_item']);
  assertEquals(
    offered.map((names) => names.length),
    [2, 2, 2],
  );
  assertEquals(closed, [undefined]);
});

Deno.test('a step where one call works sets the count back to 0, whatever failed beside it', async () => {
  for (const mixed of [
    [lookup('bad', '3'), lookup('good')],
    [lookup('good'), lookup('bad', '3')],
  ]) {
    const refused = await codes('loop_guarded', [
      [lookup('bad', '1')],
      [lookup('bad', '2')],
      mixed,
      [lookup('bad', '4')],
      [lookup('bad', '5')],
      [lookup('bad', '6')],
      [lookup('good')],
    ]);
    assertEquals(refused, [...Array.from({ length: 6 }, () => 'no_item'), 'tool_failing']);
  }
});

Deno.test("a step's calls are read against the calls before the step", async () => {
  const refused = await codes('loop_guarded', [[lookup('bad'), lookup('bad')], [lookup('bad')]]);
  assertEquals(ran, ['bad', 'bad']);
  assertEquals(refused, ['no_item', 'no_item', 'same_call']);
});

Deno.test('a profile without tools.loopGuard runs every call', async () => {
  const refused = await codes(
    'loop_open',
    Array.from({ length: 4 }, () => [lookup('bad')]),
  );
  assertEquals(ran, ['bad', 'bad', 'bad', 'bad']);
  assertEquals(refused, ['no_item', 'no_item', 'no_item', 'no_item']);
});

Deno.test('tools.loopGuard.toolFailures must be a whole number, 1 or more', () => {
  for (const toolFailures of [0, 1.5]) {
    assertThrows(
      () =>
        registerProfile({
          ...base,
          id: `loop_bad_${toolFailures}`,
          identity: { handle: 'loop_bad', system: 'You help.' },
          tools: { allow: ['loop_lookup'], loopGuard: { toolFailures } },
        }),
      TheoremError,
      'tools.loopGuard.toolFailures',
    );
  }
});

Deno.test('a failed step counts beside those of the reply it rewrites', async () => {
  ran.length = 0;
  registerStructured('loop_found', {
    jsonSchema: { type: 'object', properties: { found: { type: 'boolean' } }, required: ['found'] },
  });
  registerProfile({
    ...base,
    id: 'loop_rewrite',
    identity: { handle: 'loop_rewrite', system: 'You help.' },
    tools: { allow: ['loop_lookup'], loopGuard: { toolFailures: 2 } },
    outputs: {
      structured: 'loop_found',
      validation: {
        fields: {
          found: (found: unknown) =>
            found === true ? { isValid: true } : { isValid: false, error: 'Look first.' },
        },
        maxRetries: 1,
      },
    },
  });
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      await Promise.resolve();
      step += 1;
      if (step === 2 || step === 5) {
        yield { type: 'structured', structured: { found: step === 5 } };
        return;
      }
      yield { type: 'tool', tool: { ...lookup('bad', String(step)), callId: `w${step}` } };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'loop_rewrite', input: { text: 'Find it.' } }, model),
  );
  assertEquals(
    toolEventsOf(events, 'error').map((error) => error.failure.code),
    ['no_item', 'no_item', 'tool_failing'],
  );
});

Deno.test('a call refused only because it came on the last step does not count against its tool', async () => {
  ran.length = 0;
  registerStructured('loop_reply', {
    jsonSchema: {
      type: 'object',
      properties: { found: { type: 'boolean' } },
      required: ['found'],
    },
  });
  registerProfile({
    ...base,
    id: 'loop_retry',
    identity: { handle: 'loop_retry', system: 'You help.' },
    maxSteps: 2,
    turnBehaviour: { atStepLimit: 'answer' },
    tools: {
      allow: ['loop_lookup', 'loop_other'],
      loopGuard: { sameCall: true, toolFailures: 1 },
    },
    outputs: {
      structured: 'loop_reply',
      validation: {
        fields: {
          found: (found: unknown) =>
            found === true ? { isValid: true } : { isValid: false, error: 'Look first.' },
        },
        maxRetries: 1,
      },
    },
  });
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      await Promise.resolve();
      step += 1;
      if (step % 2 === 0) yield { type: 'structured', structured: { found: step === 4 } };
      if (step < 4) {
        const call = step === 1 ? other : lookup('good');
        yield { type: 'tool', tool: { ...call, callId: `r${step}` } };
      }
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'loop_retry', input: { text: 'Find it.' } }, model),
  );
  assertEquals(
    toolEventsOf(events, 'error').map((error) => error.failure.code),
    ['not_offered'],
  );
  assertEquals(ran, ['other', 'good']);
});
