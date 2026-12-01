import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assert } from '@std/assert';
import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import {
  getProfile,
  invokeTool,
  registerProfile,
  registerTool,
} from '../../src/kernel/default-scope.ts';
import { assertEquals, assertRejects } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import { cloneTurnToolSnapshot } from '../../src/kernel/tools/mod.ts';
import {
  prepareTurnToolSnapshot,
  promoteLoadedTools,
  resolveTurnTools,
} from '../../src/kernel/tools/resolve.ts';
import type {
  ModelEvent,
  ProfileToolsSpec,
  TurnEvent,
  TurnHistoryMessage,
  TurnModel,
} from '../../src/kernel/types.ts';
import { asProtocolEvent } from '../../src/providers/shared/protocol-events.ts';
import { malformedToolCall } from '../../src/providers/shared/tool-args.ts';
import {
  failureOf,
  lastOf,
  lastTool,
  outputOf,
  rawCallsOf,
  toolEventsOf,
} from '../fixtures/events.ts';
import { geminiModels, HOST_BINDINGS } from '../fixtures/models.ts';
import { invokeRegisteredTool } from '../fixtures/test-tools.ts';

function flashProfile(id: string, maxSteps: number, tools: ProfileToolsSpec) {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id,
      ...geminiModels('gemini35FlashLite'),
      maxSteps,
      tools,
      inputs: { text: true },
      guardrails: { quota: { perDay: 10000 } },
    }),
  );
}
Deno.test('adversarial/runTurn: provider malformed_arguments skips handler execution', async () => {
  let handlerCalls = 0;
  registerTool({
    type: 'function',
    name: 'malformed_args_probe',
    description: 'Must not run when provider already failed args parse',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ finding: z.string() }),
    handler: () => {
      handlerCalls += 1;
      return { finding: 'ran' };
    },
  });
  flashProfile('malformed_args_profile', 2, { allow: ['malformed_args_probe'] });
  const provider: TurnModel = {
    async *complete() {
      // What a protocol streams for a call whose arguments do not parse.
      for (const event of malformedToolCall(
        { name: 'malformed_args_probe', callId: 'c_bad' },
        'malformed tool arguments JSON',
        '{bad',
      )) {
        const streamed = asProtocolEvent(event);
        if (streamed) yield streamed as ModelEvent;
      }
      yield {
        type: 'tokens',
        tokens: { input: 1, output: 0, total: 1 },
        interactionId: 'ix_malformed',
      };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'malformed_args_profile', input: { text: 'x' } }, provider),
  );
  assertEquals(handlerCalls, 0);
  assertEquals(lastTool(events, 'malformed_args_probe'), undefined);
  assertEquals(
    events.some((event) => event.type === 'error' && event.errorKind === 'bad_response'),
    true,
  );
});
Deno.test('adversarial/runTurn: load_tools + record_lookup in same provider batch', async () => {
  flashProfile('batch_t2_probe', 4, {
    allow: ['load_tools', 'record_lookup'],
    t2Loader: 'load_tools',
  });
  const provider: TurnModel = {
    async *complete() {
      yield {
        type: 'tool',
        tool: { name: 'load_tools', arguments: { names: ['record_lookup'] }, callId: 'c1' },
      };
      yield {
        type: 'tool',
        tool: { name: 'record_lookup', arguments: { q: 'batch' }, callId: 'c2' },
      };
      yield {
        type: 'tokens',
        tokens: { input: 1, output: 0, total: 1 },
        interactionId: 'ix_batch',
      };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'batch_t2_probe', input: { text: 'x' } }, provider),
  );
  assertEquals(lastTool(events, 'load_tools')?.phase, 'complete');
  assertEquals(lastTool(events, 'record_lookup')?.phase, 'complete');
});
Deno.test('adversarial/runTurn: first tool error does not block second tool', async () => {
  flashProfile('batch_error_probe', 4, { allow: ['crashing_tool', 'stub_tool'] });
  const provider: TurnModel = {
    async *complete() {
      yield { type: 'tool', tool: { name: 'crashing_tool', arguments: { id: '1' }, callId: 'c1' } };
      yield { type: 'tool', tool: { name: 'stub_tool', arguments: {}, callId: 'c2' } };
      yield {
        type: 'tokens',
        tokens: { input: 1, output: 0, total: 1 },
        interactionId: 'ix_err',
      };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'batch_error_probe', input: { text: 'x' } }, provider),
  );
  assertEquals(failureOf(lastTool(events, 'crashing_tool'))?.code, 'handler_error');
  assertEquals(failureOf(lastTool(events, 'crashing_tool'))?.kind, 'failed');
  assertEquals(lastTool(events, 'stub_tool')?.phase, 'complete');
});
Deno.test('adversarial/runTurn: a gate holds only its own call; the other calls of the step run, each gate waits', async () => {
  flashProfile('batch_pause_probe', 4, { allow: ['always_confirm_tool', 'stub_tool'] });
  let providerCalls = 0;
  const provider: TurnModel = {
    async *complete() {
      providerCalls++;
      yield { type: 'tool', tool: { name: 'always_confirm_tool', arguments: {}, callId: 'c1' } };
      yield { type: 'tool', tool: { name: 'stub_tool', arguments: {}, callId: 'c2' } };
      yield { type: 'tool', tool: { name: 'always_confirm_tool', arguments: {}, callId: 'c3' } };
      yield {
        type: 'tokens',
        tokens: { input: 1, output: 0, total: 1 },
        interactionId: 'ix_pause',
      };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'batch_pause_probe', input: { text: 'x' } }, provider),
  );
  const ids = rawCallsOf(events).map((call) => call.callId);
  assertEquals(ids.length, 3);
  assertEquals(new Set(ids).size, 3);
  assertEquals(
    toolEventsOf(events, 'gate').map((tool) => tool.callId),
    [ids[0], ids[2]],
  );
  assertEquals(
    toolEventsOf(events, 'complete').map((tool) => tool.callId),
    [ids[1]],
  );
  assertEquals(lastOf(events, 'done')?.stop?.kind, 'gate');
  // The turn waits on the gates: the model is not called again.
  assertEquals(providerCalls, 1);
});
Deno.test('adversarial/runTurn: maxSteps caps provider rounds not tools per round', async () => {
  flashProfile('maxsteps_probe', 1, { allow: ['ping_tool'] });
  let providerCalls = 0;
  const provider: TurnModel = {
    async *complete() {
      providerCalls++;
      yield {
        type: 'tool',
        tool: { name: 'ping_tool', arguments: { step: providerCalls }, callId: 'c1' },
      };
      yield {
        type: 'tokens',
        tokens: { input: 1, output: 0, total: 1 },
        interactionId: 'ix_ms',
      };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'maxsteps_probe', input: { text: 'x' } }, provider),
  );
  assertEquals(providerCalls, 1);
  assertEquals(lastTool(events, 'ping_tool')?.phase, 'complete');
});
Deno.test('adversarial/handler: stream throws after progress', async () => {
  registerTool({
    type: 'function',
    name: 'stream_throw_probe',
    description: 'Throws mid-stream',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ finding: z.string() }),
    handler: async function* () {
      yield { kind: 'progress', data: { pct: 1 } };
      throw new Error('stream exploded');
    },
  });
  flashProfile('stream_throw_bot', 1, { allow: ['stream_throw_probe'] });
  const events = await invokeRegisteredTool({
    profile: 'stream_throw_bot',
    name: 'stream_throw_probe',
    input: {},
  });
  assertEquals(
    events.some((e) => e.type === 'tool' && e.tool.phase === 'progress'),
    true,
  );
  assertEquals(failureOf(lastTool(events, 'stream_throw_probe'))?.code, 'handler_error');
  assertEquals(failureOf(lastTool(events, 'stream_throw_probe'))?.kind, 'failed');
});
Deno.test('adversarial/handler: stream never yields complete', async () => {
  registerTool({
    type: 'function',
    name: 'stream_hang_probe',
    description: 'Stream without complete',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ finding: z.string() }),
    handler: async function* () {
      yield { kind: 'progress', data: { pct: 99 } };
    },
  });
  flashProfile('stream_hang_bot', 1, { allow: ['stream_hang_probe'] });
  const events = await invokeRegisteredTool({
    profile: 'stream_hang_bot',
    name: 'stream_hang_probe',
    input: {},
  });
  assertEquals(failureOf(lastTool(events, 'stream_hang_probe'))?.code, 'invalid_output');
  assertEquals(failureOf(lastTool(events, 'stream_hang_probe'))?.kind, 'bad_response');
});
Deno.test('adversarial/handler: abort signal during execution', async () => {
  registerTool({
    type: 'function',
    name: 'slow_probe',
    description: 'Blocks until aborted',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ finding: z.string() }),
    handler: async () => {
      await new Promise((r) => setTimeout(r, 500));
      return { finding: 'too late' };
    },
  });
  flashProfile('abort_bot', 1, { allow: ['slow_probe'] });
  const ac = new AbortController();
  const run = Array.fromAsync(
    invokeTool({
      profile: 'abort_bot',
      name: 'slow_probe',
      input: {},
      signal: ac.signal,
    }),
  );
  ac.abort();
  let events: TurnEvent[] = [];
  try {
    events = await run;
  } catch {
    /* invoke should not throw on abort */
  }
  assertEquals(
    events.some((e) => e.type === 'error'),
    true,
  );
});
Deno.test('adversarial/preTool: deny object not gate', async () => {
  registerTool({
    type: 'function',
    name: 'preflight_fail_probe',
    description: 'preTool returns hard deny',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ finding: z.string() }),
    preTool: () => ({ deny: { code: 'not_authorized', message: 'blocked by policy' } }),
    handler: () => ({ finding: 'should not run' }),
  });
  flashProfile('preflight_fail_bot', 1, { allow: ['preflight_fail_probe'] });
  const events = await invokeRegisteredTool({
    profile: 'preflight_fail_bot',
    name: 'preflight_fail_probe',
    input: {},
  });
  const t = lastTool(events, 'preflight_fail_probe');
  assertEquals(t?.phase, 'error');
  assertEquals(failureOf(t)?.code, 'not_authorized');
  assertEquals(failureOf(t)?.kind, 'blocked');
});
Deno.test('adversarial/t2Loader: loaded must be string[] not numbers', async () => {
  registerTool({
    type: 'function',
    name: 'bad_loader_shape',
    description: 'Returns numeric loaded ids',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ loaded: z.array(z.number()) }),
    handler: () => ({ loaded: [1, 2, 3] }),
  });
  flashProfile('bad_loader_bot', 1, {
    allow: ['bad_loader_shape', 'record_lookup'],
    t2Loader: 'bad_loader_shape',
  });
  const events = await invokeRegisteredTool({
    profile: 'bad_loader_bot',
    name: 'bad_loader_shape',
    input: {},
  });
  assertEquals(failureOf(lastTool(events, 'bad_loader_shape'))?.code, 'invalid_output');
  assertEquals(failureOf(lastTool(events, 'bad_loader_shape'))?.kind, 'bad_response');
});
Deno.test('adversarial/promote: invalid id fails with zero side effects', () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'promote_partial_probe',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      tools: { allow: ['load_tools', 'record_lookup', 'stub_tool'], t2Loader: 'load_tools' },
      inputs: { text: true },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  const profile = getProfile('promote_partial_probe');
  const snapshot = resolveTurnTools(
    defaultKernelScope.tools,
    profile,
    { profile: 'promote_partial_probe', input: { text: 'x' } },
    'gemini35FlashLite',
  );
  const beforeVisible = [...snapshot.visible];
  const result = promoteLoadedTools(
    defaultKernelScope.tools,
    snapshot,
    ['record_lookup', 'stub_tool'],
    profile,
  );
  assertEquals(result.failure?.code, 'invalid_output');
  assertEquals(result.failure?.kind, 'bad_response');
  assertEquals(result.promoted, []);
  assertEquals(snapshot.visible, beforeVisible);
});
Deno.test('adversarial/promote: invalid id in batch does not unlock later tools', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'partial_batch_probe',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 4,
      tools: { allow: ['load_tools', 'record_lookup', 'stub_tool'], t2Loader: 'load_tools' },
      inputs: { text: true },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  const provider: TurnModel = {
    async *complete() {
      yield {
        type: 'tool',
        tool: {
          name: 'load_tools',
          arguments: { names: ['record_lookup', 'stub_tool'] },
          callId: 'c1',
        },
      };
      yield {
        type: 'tool',
        tool: { name: 'record_lookup', arguments: { q: 'after partial fail' }, callId: 'c2' },
      };
      yield {
        type: 'tokens',
        tokens: { input: 1, output: 0, total: 1 },
        interactionId: 'ix_partial',
      };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'partial_batch_probe', input: { text: 'x' } }, provider),
  );
  assertEquals(failureOf(lastTool(events, 'load_tools'))?.code, 'invalid_output');
  assertEquals(failureOf(lastTool(events, 'load_tools'))?.kind, 'bad_response');
  assertEquals(failureOf(lastTool(events, 'record_lookup'))?.code, 'not_loaded');
  assertEquals(failureOf(lastTool(events, 'record_lookup'))?.kind, 'request');
});
Deno.test('adversarial/runTurn: geminiInteractions T2 promotion expands wire on continuation', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'gemini_t2_wire_probe',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['load_tools', 'record_lookup'], t2Loader: 'load_tools' },
      inputs: { text: true },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  let callCount = 0;
  const seenWire: string[][] = [];
  const provider: TurnModel = {
    async *complete(req) {
      callCount++;
      seenWire.push((req.wireTools ?? []).map((t) => t.name));
      if (callCount === 1) {
        yield {
          type: 'tool',
          tool: { name: 'load_tools', arguments: { names: ['record_lookup'] }, callId: 'c1' },
        };
        yield {
          type: 'tokens',
          tokens: { input: 1, output: 0, total: 1 },
          interactionId: 'ix_t2',
        };
        return;
      }
      yield {
        type: 'tool',
        tool: { name: 'record_lookup', arguments: { q: 'x' }, callId: 'c2' },
      };
      yield { type: 'text', text: 'done' };
    },
  };
  await Array.fromAsync(
    runTurn({ profile: 'gemini_t2_wire_probe', input: { text: 'go' } }, provider),
  );
  assertEquals(seenWire[0], ['load_tools']);
  assertEquals(seenWire[1], ['load_tools', 'record_lookup']);
});
Deno.test('adversarial/t1Policy: throw propagates', async () => {
  flashProfile('t1_throw_probe', 1, {
    allow: ['stub_tool'],
    t1Policy: () => {
      throw new TheoremError('config', 't1 selector exploded');
    },
  });
  await assertRejects(
    () =>
      prepareTurnToolSnapshot(
        defaultKernelScope.tools,
        getProfile('t1_throw_probe'),
        { profile: 't1_throw_probe', input: { text: 'x' } },
        'gemini35FlashLite',
      ),
    TheoremError,
  );
});
Deno.test('adversarial/t1Policy: selecting T0 tool is ignored', async () => {
  flashProfile('t1_t0_ignore_probe', 1, {
    allow: ['stub_tool'],
    t1Policy: () => ['stub_tool'],
  });
  const snapshot = await prepareTurnToolSnapshot(
    defaultKernelScope.tools,
    getProfile('t1_t0_ignore_probe'),
    { profile: 't1_t0_ignore_probe', input: { text: 'x' } },
    'gemini35FlashLite',
  );
  assertEquals(snapshot.visible.filter((id) => id === 'stub_tool').length, 1);
});
Deno.test('adversarial/resume: granted bypasses always_confirm but not session_consent', async () => {
  flashProfile('resume_bypass_probe', 1, { allow: ['delete_resource', 'always_confirm_tool'] });
  const confirm = await invokeRegisteredTool({
    profile: 'resume_bypass_probe',
    name: 'always_confirm_tool',
    input: {},
    resume: { granted: true },
  });
  assertEquals(lastTool(confirm, 'always_confirm_tool')?.phase, 'complete');
  const deleteEv = await invokeRegisteredTool({
    profile: 'resume_bypass_probe',
    name: 'delete_resource',
    input: { id: 'x' },
    resume: { granted: true },
  });
  assertEquals(lastTool(deleteEv, 'delete_resource')?.phase, 'gate');
});
Deno.test('adversarial/invoke: promote failure attributes to host target tool', async () => {
  flashProfile('promote_attr_probe', 1, {
    allow: ['load_tools', 'stub_tool'],
    t2Loader: 'load_tools',
  });
  const events = await invokeRegisteredTool({
    profile: 'promote_attr_probe',
    name: 'stub_tool',
    input: {},
    promoted: ['stub_tool'],
  });
  const t = lastTool(events, 'stub_tool');
  assertEquals(failureOf(t)?.code, 'invalid_output');
  assertEquals(failureOf(t)?.kind, 'bad_response');
});
Deno.test('adversarial/invoke: a failed promotion reaches post_tool as an early failure', async () => {
  flashProfile('promote_stage_probe', 1, {
    allow: ['load_tools', 'stub_tool'],
    t2Loader: 'load_tools',
  });
  const post: unknown[] = [];
  await invokeRegisteredTool({
    profile: 'promote_stage_probe',
    name: 'stub_tool',
    input: { id: '7' },
    promoted: ['stub_tool'],
    onStage: (ctx) => {
      if (ctx.stage === 'post_tool') {
        post.push({
          tool: ctx.tool,
          reached: ctx.reached,
          callNotStarted: ctx.callNotStarted,
          code: ctx.failure?.code,
          input: ctx.input,
          ran: ctx.outputRaw !== undefined,
        });
      }
      return undefined;
    },
  });
  assertEquals(post, [
    {
      tool: 'stub_tool',
      reached: 'early_failure',
      callNotStarted: true,
      code: 'invalid_output',
      input: { id: '7' },
      ran: false,
    },
  ]);
});
Deno.test('adversarial/runTurn: tool error still feeds provider continuation text', async () => {
  flashProfile('error_continuation_probe', 2, { allow: ['crashing_tool'] });
  let secondInput: TurnHistoryMessage[] | undefined;
  let calls = 0;
  const provider: TurnModel = {
    async *complete(req) {
      calls++;
      if (calls === 1) {
        yield {
          type: 'tool',
          tool: { name: 'crashing_tool', arguments: { id: '1' }, callId: 'c1' },
        };
        yield {
          type: 'tokens',
          tokens: { input: 1, output: 0, total: 1 },
          interactionId: 'ix_cont',
        };
        return;
      }
      secondInput = req.history?.filter((message) => message.role === 'tool');
      yield { type: 'text', text: 'ack' };
    },
  };
  await Array.fromAsync(
    runTurn({ profile: 'error_continuation_probe', input: { text: 'x' } }, provider),
  );
  assertEquals(calls, 2);
  const step = secondInput?.[0];
  assertEquals(step?.role, 'tool');
  assertEquals(step?.name, 'crashing_tool');
  const text = step?.content ?? '';
  assertEquals(text.includes('handler_error'), true);
  assertEquals(text.includes('Tool error'), true);
});
Deno.test('adversarial/runTurn: builtin function_call surfaces provider_native error', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'builtin_runner_probe',
      models: {
        gemini35FlashLite: {
          ...HOST_BINDINGS.gemini35FlashLite,
          builtInTools: ['googleSearch'],
        },
      },
      maxSteps: 2,
      tools: { allow: [] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  let secondInput: TurnHistoryMessage[] | undefined;
  let calls = 0;
  const provider: TurnModel = {
    async *complete(req) {
      calls++;
      if (calls === 1) {
        yield { type: 'tool', tool: { name: 'googleSearch', arguments: { q: 'x' }, callId: 'c1' } };
        yield {
          type: 'tokens',
          tokens: { input: 1, output: 0, total: 1 },
          interactionId: 'ix_builtin',
        };
        return;
      }
      secondInput = req.history?.filter((message) => message.role === 'tool');
      yield { type: 'text', text: 'ack' };
    },
  };
  const events = await Array.fromAsync(
    runTurn({ profile: 'builtin_runner_probe', input: { text: 'x' } }, provider),
  );
  const tool = lastTool(events, 'googleSearch');
  assertEquals(tool?.phase, 'error');
  assertEquals(failureOf(tool)?.code, 'provider_native');
  assertEquals(failureOf(tool)?.kind, 'request');
  assertEquals(calls, 2);
  const text = secondInput?.[0]?.content ?? '';
  assertEquals(text.includes('provider_native'), true);
});
Deno.test('adversarial/runTurn: a t1Policy async rejection leaves T0 tools and is reported', async () => {
  flashProfile('t1_async_reject_probe', 1, {
    allow: ['stub_tool'],
    t1Policy: async () => {
      await Promise.resolve();
      throw new Error('async selector misconfigured');
    },
  });
  const events = await Array.fromAsync(
    runTurn(
      { profile: 't1_async_reject_probe', input: { text: 'x' } },
      {
        async *complete() {
          yield { type: 'text', text: 'answered' };
        },
      },
    ),
  );
  const reports = events.filter((event) => event.type === 'hook_failed');
  assertEquals(reports.length, 1);
  const [report] = reports;
  assert(report?.type === 'hook_failed' && report.hook === 'tools.t1Policy');
  assert(
    (report.errorInternal ?? '').includes('tools.t1Policy rejected: async selector misconfigured'),
  );
  assert(events.some((event) => event.type === 'text'));
  assertEquals(
    events.some((event) => event.type === 'error'),
    false,
  );
});
Deno.test('adversarial/invoke: concurrent calls clone shared snapshot', async () => {
  flashProfile('concurrent_snapshot_probe', 1, {
    allow: ['load_tools', 'record_lookup', 'stub_tool'],
    t2Loader: 'load_tools',
  });
  const profile = getProfile('concurrent_snapshot_probe');
  const shared = resolveTurnTools(
    defaultKernelScope.tools,
    profile,
    { profile: 'concurrent_snapshot_probe', input: { text: 'x' } },
    'gemini35FlashLite',
  );
  const beforeVisible = [...shared.visible];
  const [a, b] = await Promise.all([
    Array.fromAsync(
      invokeTool({
        profile: 'concurrent_snapshot_probe',
        name: 'load_tools',
        input: { names: ['record_lookup'] },
        snapshot: shared,
      }),
    ),
    Array.fromAsync(
      invokeTool({
        profile: 'concurrent_snapshot_probe',
        name: 'stub_tool',
        input: {},
        snapshot: shared,
      }),
    ),
  ]);
  assertEquals(shared.visible, beforeVisible);
  assertEquals(lastTool(a, 'load_tools')?.phase, 'complete');
  assertEquals(lastTool(b, 'stub_tool')?.phase, 'complete');
  const cloned = cloneTurnToolSnapshot(shared);
  promoteLoadedTools(defaultKernelScope.tools, cloned, ['record_lookup'], profile);
  assertEquals(shared.visible, beforeVisible);
  assertEquals(cloned.visible.includes('record_lookup'), true);
});
Deno.test('adversarial/fuzz: loaded[] with 1000 unknown ids fails atomically', () => {
  flashProfile('fuzz_loaded_probe', 1, {
    allow: ['load_tools', 'record_lookup'],
    t2Loader: 'load_tools',
  });
  const profile = getProfile('fuzz_loaded_probe');
  const snapshot = resolveTurnTools(
    defaultKernelScope.tools,
    profile,
    { profile: 'fuzz_loaded_probe', input: { text: 'x' } },
    'gemini35FlashLite',
  );
  const beforeVisible = [...snapshot.visible];
  const ids = Array.from({ length: 1000 }, (_, i) => `missing_tool_${i}`);
  const result = promoteLoadedTools(defaultKernelScope.tools, snapshot, ids, profile);
  assertEquals(result.promoted, []);
  assertEquals(result.failure?.code, 'invalid_output');
  assertEquals(result.failure?.kind, 'bad_response');
  assertEquals(snapshot.visible, beforeVisible);
});
Deno.test('adversarial/fuzz: unicode tool name executes', async () => {
  const unicodeName = '工具_🔧_probe';
  registerTool({
    type: 'function',
    name: unicodeName,
    description: 'Unicode tool id probe',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({ q: z.string() }),
    output: z.object({ finding: z.string() }),
    handler: (input) => ({ finding: input.q }),
  });
  flashProfile('unicode_tool_probe', 1, { allow: [unicodeName] });
  const events = await invokeRegisteredTool({
    profile: 'unicode_tool_probe',
    name: unicodeName,
    input: { q: '你好' },
  });
  assertEquals(lastTool(events, unicodeName)?.phase, 'complete');
});
Deno.test('adversarial/fuzz: prototype pollution keys stripped from tool args', async () => {
  registerTool({
    type: 'function',
    name: 'proto_strip_probe',
    description: 'Ensures polluted keys never reach handler',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({ safe: z.string() }),
    output: z.object({ finding: z.string(), keys: z.array(z.string()) }),
    handler: (input) => ({
      finding: input.safe,
      keys: Object.keys(input),
    }),
  });
  flashProfile('proto_strip_bot', 1, { allow: ['proto_strip_probe'] });
  const polluted = JSON.parse('{"safe":"ok","__proto__":{"polluted":true}}') as Record<
    string,
    unknown
  >;
  Object.assign(polluted, { constructor: { polluted: true } });
  const events = await invokeRegisteredTool({
    profile: 'proto_strip_bot',
    name: 'proto_strip_probe',
    input: polluted,
  });
  const tool = lastTool(events, 'proto_strip_probe');
  assertEquals(tool?.phase, 'complete');
  const output = outputOf(tool) as
    | {
        keys?: string[];
      }
    | undefined;
  assertEquals(output?.keys, ['safe']);
  assertEquals(
    (
      Object.prototype as {
        polluted?: boolean;
      }
    ).polluted,
    undefined,
  );
});
Deno.test('adversarial/fuzz: loaded[] rejects __proto__ id', () => {
  flashProfile('fuzz_proto_id_probe', 1, {
    allow: ['load_tools', 'record_lookup'],
    t2Loader: 'load_tools',
  });
  const profile = getProfile('fuzz_proto_id_probe');
  const snapshot = resolveTurnTools(
    defaultKernelScope.tools,
    profile,
    { profile: 'fuzz_proto_id_probe', input: { text: 'x' } },
    'gemini35FlashLite',
  );
  const beforeVisible = [...snapshot.visible];
  const result = promoteLoadedTools(
    defaultKernelScope.tools,
    snapshot,
    ['record_lookup', '__proto__'],
    profile,
  );
  assertEquals(result.promoted, []);
  assertEquals(result.failure?.code, 'invalid_output');
  assertEquals(result.failure?.kind, 'bad_response');
  assertEquals(snapshot.visible, beforeVisible);
});
