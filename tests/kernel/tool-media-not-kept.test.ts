import '../fixtures/test-host.ts';
import { assert, assertEquals, assertThrows } from '@std/assert';
import { z } from 'zod';
import { createMemoryToolExecution } from '../../mod.ts';
import { TheoremError } from '../../src/guardrails/error.ts';
import { labelText } from '../../src/guardrails/labels.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { KernelScope } from '../../src/kernel/scope.ts';
import type {
  ToolExecutionCoordinator,
  ToolOperationOutcome,
} from '../../src/kernel/tools/operation.ts';
import type { FunctionToolDef } from '../../src/kernel/tools/types.ts';
import type { ToolOutputPart } from '../../src/kernel/turn-events.ts';
import type { ModelRequest, TurnModel, TurnRequest } from '../../src/kernel/types.ts';
import { toolEventsOf } from '../fixtures/events.ts';
import { geminiModels } from '../fixtures/models.ts';
import { createTestKernelScope } from '../fixtures/provider-scope.ts';
import { runScopedTurn } from '../fixtures/registered-runner.ts';

const PROFILE = 'camera_looker';
const TOOL = 'look_closely';
const STILL = 'U1RJTEwtRlJPTS1BLUNBTEw=';
const REF = 'gs://bucket/kept/still.jpg';
const PARTS: ToolOutputPart[] = [
  { type: 'image', mimeType: 'image/jpeg', data: STILL },
  { type: 'image', mimeType: 'image/jpeg', uri: REF },
];
const NOT_KEPT = labelText('tool.media_not_kept', { kind: 'picture', tool: TOOL });

function lookTool(over: Partial<FunctionToolDef> = {}): FunctionToolDef {
  return {
    type: 'function',
    name: TOOL,
    description: 'Looks closely at the camera.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.strictObject({}),
    output: z.object({ finding: z.string(), parts: z.array(z.unknown()) }),
    handler: () => ({ finding: 'looked', parts: PARTS }),
    keepsMedia: false,
    ...over,
  } as FunctionToolDef;
}

function scopeWith(over: Partial<FunctionToolDef> = {}): KernelScope {
  const scope = createTestKernelScope();
  scope.tools.register(lookTool(over));
  scope.profiles.register(
    defineProfile({
      type: 'text',
      id: PROFILE,
      identity: { handle: PROFILE, system: 'You look.' },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: [TOOL] },
      inputs: { text: true },
    }),
  );
  return scope;
}

function caller(seen: ModelRequest[]): TurnModel {
  let step = 0;
  return {
    async *complete(req) {
      await Promise.resolve();
      seen.push(structuredClone(req));
      step += 1;
      if (step === 1) {
        yield { type: 'tool', tool: { name: TOOL, callId: 'call_1', arguments: {} } };
        return;
      }
      yield { type: 'text', text: 'I see it.' };
    },
  };
}

/** The memory coordinator, with every outcome it is asked to save kept as JSON. */
function recording(): { execution: ToolExecutionCoordinator; saved: string[] } {
  const execution = createMemoryToolExecution();
  const saved: string[] = [];
  const settle = execution.settle.bind(execution);
  execution.settle = (claim, outcome: ToolOperationOutcome) => {
    saved.push(JSON.stringify(outcome));
    return settle(claim, outcome);
  };
  return { execution, saved };
}

Deno.test('a tool with keepsMedia false saves its outcome with no media bytes, and the turn still has them', async () => {
  const { execution, saved } = recording();
  const seen: ModelRequest[] = [];
  const events = await Array.fromAsync(
    runScopedTurn(
      scopeWith(),
      { profile: PROFILE, input: { text: 'Look' }, execution } as TurnRequest,
      caller(seen),
    ),
  );
  assertEquals(saved.length, 1);
  assertEquals(saved[0]?.includes(STILL), false);
  assert(saved[0]?.includes(NOT_KEPT), 'the saved outcome says the picture was not kept');
  assert(saved[0]?.includes(REF), 'a reference holds no bytes and is kept');
  assert(JSON.stringify(seen).includes(STILL), 'the model read the still');
  const [complete] = toolEventsOf(events, 'complete');
  assertEquals(complete?.parts, PARTS);
});

Deno.test('a call read again from its saved outcome tells the model to call the tool again', async () => {
  const scope = scopeWith();
  const { execution, saved } = recording();
  const call = {
    profile: PROFILE,
    name: TOOL,
    input: {},
    execution,
    operationId: 'op_look',
    callId: 'call_look',
  };
  await Array.fromAsync(scope.invokeTool(call));
  const again = await Array.fromAsync(scope.invokeTool(call));
  assertEquals(saved.length, 1, 'the second call is read from the saved outcome, not run');
  const [complete] = toolEventsOf(again, 'complete');
  assert(complete, 'the replay completes');
  const replayed = JSON.stringify(complete);
  assertEquals(replayed.includes(STILL), false);
  assert(replayed.includes(NOT_KEPT), 'the replay says the picture was not kept');
});

Deno.test('a tool that keeps media saves its bytes, as before', async () => {
  const { execution, saved } = recording();
  await Array.fromAsync(
    runScopedTurn(
      scopeWith({ keepsMedia: undefined }),
      { profile: PROFILE, input: { text: 'Look' }, execution } as TurnRequest,
      caller([]),
    ),
  );
  assert(saved[0]?.includes(STILL), 'the saved outcome keeps the bytes');
});

Deno.test('a tool with keepsMedia false cannot run in the background', () => {
  assertThrows(() => scopeWith({ background: 'always' }), TheoremError, 'keepsMedia: false cannot');
});
