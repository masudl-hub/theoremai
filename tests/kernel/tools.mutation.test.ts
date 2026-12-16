import { dispatchToolBody, type HandOff } from '../../src/kernel/tools/events.ts';
import '../fixtures/test-host.ts';
import { z } from 'zod';
import { labelText } from '../../src/guardrails/labels.ts';
import { getProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { AWAITING_USER_INPUT_STATUS } from '../../src/kernel/schema.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import {
  checkPermission,
  executeBuiltin,
  executeFunction,
  isGateResumeGranted,
  isResumeContinuation,
  notLoadedMessage,
  permissionGranted,
  projectForModel,
  startToolExecution,
} from '../../src/kernel/tools/execute.ts';
import { yieldHandlerSideEvent } from '../../src/kernel/tools/handler-events.ts';
import { formatToolFailureForModel, formatToolResult } from '../../src/kernel/tools/model-text.ts';
import {
  applyBuiltinMutualExclusions,
  buildWire,
  cloneTurnToolSnapshot,
  expandT1Policy,
  extractLoadedIds,
  initialBuiltins,
  initialVisible,
  pathMatches,
  promoteBuiltin,
  promoteLoadedTools,
  promoteTool,
  promotionTarget,
  resolveAllowedCustomToolIds,
  resolveModelBuiltinIds,
  wireForTool,
} from '../../src/kernel/tools/resolve.ts';
import { plainToolInput } from '../../src/kernel/tools/schema.ts';
import type {
  FunctionToolDef,
  ToolContext,
  TurnToolSnapshot,
} from '../../src/kernel/tools/types.ts';
import type { ModelProfile, Profile, TurnRequest } from '../../src/kernel/types.ts';

/** The refusal a promotion would fail with, or undefined when the tool may be promoted. */
function refusal(...args: Parameters<typeof promotionTarget>) {
  const target = promotionTarget(...args);
  return 'failure' in target ? target.failure : undefined;
}
type ToolPhaseEvent = {
  tool: {
    phase: string;
    data?: unknown;
    step?: {
      name: string;
    };
    warning?: {
      code: string;
    };
    failure?: {
      code: string;
      kind: string;
      message: string;
    };
    gate?: {
      kind: string;
    };
    output?: unknown;
    pause?: {
      kind: string;
    };
  };
};
type NamedWire = {
  name: string;
};
type PromoteResult = {
  promoted: string[];
};
type FailureInfo = {
  message?: string;
  code?: string;
};
function asValue<T>(value: unknown): T {
  return value as T;
}
function asIter<T>(value: unknown): T[] {
  return [...(value as Iterable<T>)];
}
function toolEventAt(events: unknown[], index: number): ToolPhaseEvent {
  return asValue<ToolPhaseEvent>(events[index]);
}
const base = { name: 'probe', callId: 'c1', arguments: {} };
Deno.test('tools mutation helpers classify resume, pauses, and permissions precisely', () => {
  assertEquals(isResumeContinuation(undefined), false);
  assertEquals(isResumeContinuation({}), false);
  assertEquals(isResumeContinuation({ granted: true }), true);
  // granted: false is still a resume continuation (a denial), not "no resume".
  assertEquals(isResumeContinuation({ granted: false }), true);
  assertEquals(isGateResumeGranted(undefined), false);
  assertEquals(isGateResumeGranted({}), false);
  assertEquals(isGateResumeGranted({ granted: true }), true);
  assertEquals(isGateResumeGranted({ granted: false }), false);
  assertEquals(permissionGranted('probe', undefined), false);
  assertEquals(permissionGranted('probe', []), false);
  assertEquals(permissionGranted('probe', ['probe']), true);
  assertEquals(permissionGranted('probe', ['*']), true);
  assertEquals(permissionGranted('probe', ['other']), false);
  assertEquals(checkPermission('probe', 'auto'), null);
  assertEquals(checkPermission('probe', 'always_confirm', ['probe']), {
    kind: 'permission',
    tool: 'probe',
    permission: 'always_confirm',
  });
  assertEquals(checkPermission('probe', 'always_confirm', undefined, { granted: true }), null);
  assertEquals(checkPermission('probe', 'session_consent', ['probe']), null);
  assertEquals(
    asValue<
      | {
          kind?: string;
        }
      | null
      | undefined
    >(checkPermission('probe', 'session_consent', undefined))?.kind,
    'permission',
  );
});
Deno.test('tools mutation helpers preserve side-event payloads', () => {
  const sideEvents = [
    { kind: 'progress' as const, data: { n: 1 } },
    { kind: 'warning' as const, warning: { code: 'w', message: 'slow' } },
  ];
  const events = sideEvents.flatMap((event) =>
    asIter<ToolPhaseEvent>(yieldHandlerSideEvent(base, event)),
  );
  assertEquals(
    events.map((event) => event.tool.phase),
    ['progress', 'warning'],
  );
  assertEquals(events[0]?.tool.data, { n: 1 });
  assertEquals(events[1]?.tool.warning?.code, 'w');
});
Deno.test('tools mutation helpers project and format model results exactly', () => {
  const visible = { exposeToModel: true } as FunctionToolDef;
  const hidden = { exposeToModel: false } as FunctionToolDef;
  assertEquals(projectForModel(hidden, { finding: 'secret' }), {
    finding: 'Completed.',
    hidden: true,
  });
  assertEquals(projectForModel(visible, { finding: 'hello' }), { finding: 'hello' });
  assertEquals(projectForModel(visible, { value: 2 }), { finding: '{"value":2}' });
  // The model reads each result once: no summary means the output is the finding, not repeated.
  assertEquals(formatToolResult(projectForModel(visible, { value: 2 })), '{"value":2}');
  assertEquals(formatToolResult(projectForModel(visible, { finding: 'hello' })), 'hello');
  assertEquals(
    formatToolResult(projectForModel(visible, { finding: 'hello', n: 1 })),
    'hello\n{"n":1}',
  );
  assertEquals(
    projectForModel(visible, {
      finding: 'shortlist',
      items: [{ index: 1 }],
      parts: [
        { type: 'text', text: '1. palm' },
        { type: 'image', mimeType: 'image/jpeg', data: '/9j/abc' },
      ],
    }),
    {
      finding: 'shortlist',
      data: { items: [{ index: 1 }] },
      media: [
        { type: 'text', text: '1. palm' },
        { type: 'image', mimeType: 'image/jpeg', data: '/9j/abc' },
      ],
      parts: [
        { type: 'text', text: '1. palm' },
        { type: 'image', mimeType: 'image/jpeg', data: '/9j/abc' },
      ],
    },
  );
  assertEquals(
    formatToolResult({
      finding: 'shortlist',
      data: { items: [{ index: 1 }] },
      parts: [{ type: 'image', mimeType: 'image/jpeg', data: '/9j/abc' }],
    }),
    'shortlist\n{"items":[{"index":1}]}',
  );
  assertEquals(formatToolResult({ finding: 'ok' }), 'ok');
  assertEquals(formatToolResult({ finding: 'ok', data: { n: 1 } }), 'ok\n{"n":1}');
  assertEquals(formatToolFailureForModel({ code: 'bad', message: 'no' }), {
    finding: 'Tool error (bad): no',
  });
  assertEquals(formatToolFailureForModel({ code: 'bad', message: 'no', details: { field: 'x' } }), {
    finding: 'Tool error (bad): no',
    data: { details: { field: 'x' } },
  });
});
Deno.test('tools mutation helpers validate loaded ids and sanitize nested input', async () => {
  const { labelText } = await import('../../src/guardrails/labels.ts');
  const loading = asValue<Profile>({ type: 'text', tools: { allow: [], t2Loader: 'load_more' } });
  const noLoader = asValue<Profile>({ type: 'text', tools: { allow: [] } });
  assertEquals(
    notLoadedMessage(asValue<FunctionToolDef>({ name: 'probe', loadTier: 'T0' }), loading),
    labelText('tool.not_visible', { tool: 'probe' }),
  );
  assertEquals(
    notLoadedMessage(asValue<FunctionToolDef>({ name: 'two', loadTier: 'T2' }), loading),
    labelText('tool.not_loaded_t2', { tool: 'two', loader: 'load_more' }),
  );
  assertEquals(
    notLoadedMessage(asValue<FunctionToolDef>({ name: 'two', loadTier: 'T2' }), noLoader),
    labelText('tool.not_visible', { tool: 'two' }),
  );
  const onDemand = asValue<Profile>({
    type: 'text',
    tools: { allow: [], t2Loader: 'load_more', onDemand: ['probe'] },
  });
  assertEquals(
    notLoadedMessage(asValue<FunctionToolDef>({ name: 'probe', loadTier: 'T0' }), onDemand),
    labelText('tool.not_loaded_t2', { tool: 'probe', loader: 'load_more' }),
  );
  assertEquals(extractLoadedIds(null), undefined);
  assertEquals(extractLoadedIds([]), undefined);
  assertEquals(extractLoadedIds({ loaded: [] }), []);
  assertEquals(extractLoadedIds({ loaded: ['a', 'b'] }), ['a', 'b']);
  assertEquals(extractLoadedIds({ loaded: ['a', 2] }), undefined);
  const polluted = JSON.parse(
    '{"safe":{"x":1},"__proto__":{"polluted":true},"constructor":{"x":2},"prototype":{"x":3}}',
  );
  assertEquals(plainToolInput(polluted), { safe: { x: 1 } });
  assertEquals(plainToolInput([null, 2, { x: 'y' }]), [null, 2, { x: 'y' }]);
  assertEquals(plainToolInput('x'), 'x');
});
Deno.test('tools mutation helpers filter paths, wire tools, and clone snapshots', () => {
  assertEquals(pathMatches(['*'], undefined), true);
  assertEquals(pathMatches(['web'], undefined), false);
  assertEquals(pathMatches(['web'], 'web'), true);
  assertEquals(pathMatches(['web'], 'cli'), false);
  const chat = getProfile('chat');
  assertEquals(initialVisible(defaultKernelScope.tools, chat, ['stub_tool', 'record_lookup']), [
    'stub_tool',
  ]);
  assertEquals(initialBuiltins(defaultKernelScope.tools, chat, ['googleSearch']), ['googleSearch']);
  const host = asValue<Profile>({ type: 'host' });
  assertEquals(initialVisible(defaultKernelScope.tools, host, ['stub_tool', 'record_lookup']), [
    'stub_tool',
    'record_lookup',
  ]);
  const live = asValue<Profile>({ type: 'live' });
  assertEquals(initialVisible(defaultKernelScope.tools, live, ['stub_tool', 'record_lookup']), [
    'stub_tool',
    'record_lookup',
  ]);
  const snapshot: TurnToolSnapshot = {
    builtins: [],
    gated: ['stub_tool'],
    visible: ['stub_tool'],
    executable: ['stub_tool'],
    path: 'web',
    sessionPermissions: ['x'],
    wire: [],
  };
  const cloned = asValue<TurnToolSnapshot>(cloneTurnToolSnapshot(snapshot));
  cloned.visible.push('changed');
  cloned.sessionPermissions?.push('changed');
  assertEquals(snapshot.visible, ['stub_tool']);
  assertEquals(snapshot.sessionPermissions, ['x']);
});
Deno.test('tools mutation coverage exercises resolver filtering and builtin promotion', () => {
  assertEquals(
    applyBuiltinMutualExclusions(defaultKernelScope.tools, ['googleSearch', 'urlContext']),
    ['googleSearch', 'urlContext'],
  );
  assertEquals(
    resolveAllowedCustomToolIds(
      defaultKernelScope.tools,
      asValue<Profile>({
        type: 'text',
        tools: { allow: ['stub_tool', 'record_lookup', 'googleSearch', 'missing'] },
      }),
      asValue<TurnRequest>({ path: 'web' }),
    ),
    ['stub_tool', 'record_lookup'],
  );
  assertEquals(
    resolveModelBuiltinIds(
      defaultKernelScope.tools,
      asValue<ModelProfile>({
        models: {
          m: {
            protocol: 'geminiInteractions',
            provider: 'gemini',
            apiId: 'm',
            efforts: { normal: 'minimal' },
            builtInTools: ['googleSearch', 'stub_tool', 'missing'],
          },
        },
      }),
      asValue<TurnRequest>({ path: 'web' }),
      'm',
    ),
    ['googleSearch'],
  );
  assertEquals(
    resolveModelBuiltinIds(
      defaultKernelScope.tools,
      asValue<ModelProfile>({ models: {} }),
      asValue<TurnRequest>({ path: 'web' }),
      'missing',
    ),
    [],
  );
  assertEquals(
    asValue<NamedWire>(wireForTool(defaultKernelScope.tools, 'stub_tool')).name,
    'stub_tool',
  );
  assertEquals(wireForTool(defaultKernelScope.tools, 'googleSearch'), undefined);
  assertEquals(wireForTool(defaultKernelScope.tools, 'missing'), undefined);
  assertEquals(
    asValue<NamedWire[]>(
      buildWire(defaultKernelScope.tools, ['stub_tool', 'googleSearch', 'missing']),
    ).map((wire) => wire.name),
    ['stub_tool'],
  );
  const state: TurnToolSnapshot = {
    builtins: ['googleSearch'],
    gated: ['googleSearch', 'urlContext'],
    visible: [],
    executable: [],
    wire: [],
  };
  promoteBuiltin(defaultKernelScope.tools, state, 'googleSearch');
  promoteBuiltin(defaultKernelScope.tools, state, 'urlContext');
  assertEquals(state.builtins, ['googleSearch', 'urlContext']);
  promoteBuiltin(defaultKernelScope.tools, state, 'stub_tool');
  assertEquals(state.builtins, ['googleSearch', 'urlContext']);
  assertEquals(
    asValue<FailureInfo | undefined>(
      refusal(
        defaultKernelScope.tools,
        'stub_tool',
        asValue<Profile>({ type: 'text', tools: { allow: ['stub_tool'] } }),
      ),
    )?.message,
    "tools.t2Loader attempted to promote tool 'stub_tool' with loadTier 'T0' — only T2 tools may be promoted",
  );
  assertEquals(
    asValue<FailureInfo | undefined>(
      refusal(
        defaultKernelScope.tools,
        'missing',
        asValue<Profile>({ type: 'text', tools: { allow: [] } }),
      ),
    )?.code,
    'invalid_output',
  );
  assertEquals(
    refusal(
      defaultKernelScope.tools,
      'record_lookup',
      asValue<Profile>({ type: 'text', tools: { allow: ['record_lookup'] } }),
    ),
    undefined,
  );
});
Deno.test('tools mutation helpers reject invalid promotion and preserve state atomically', () => {
  const profile = { type: 'text', tools: { allow: ['record_lookup'] } } as Profile;
  const state: TurnToolSnapshot = {
    builtins: [],
    gated: ['record_lookup'],
    visible: [],
    executable: [],
    path: 'web',
    wire: [],
  };
  for (const id of ['__proto__', 'constructor', 'prototype', 'missing', 'stub_tool']) {
    const result = asValue<PromoteResult>(
      promoteLoadedTools(defaultKernelScope.tools, state, [id], profile),
    );
    assertEquals(result.promoted, []);
    assertEquals(state.visible, []);
  }
  const result = asValue<PromoteResult>(
    promoteLoadedTools(defaultKernelScope.tools, state, ['record_lookup'], profile),
  );
  assertEquals(result.promoted, ['record_lookup']);
  assertEquals(state.visible, ['record_lookup']);
  assertEquals(state.executable, ['record_lookup']);
});
Deno.test('tools mutation coverage asserts low-level execution event payloads', async () => {
  const input = z.object({ value: z.number() });
  const context = asValue<ToolContext>({ signal: undefined, profile: {} });
  const valid = startToolExecution({ input }, { value: 2 }, context);
  assertEquals(valid, { ok: true, data: { value: 2 } });
  let claimed = 0;
  const dispatch = dispatchToolBody({ access: 'read-only' }, { value: 2 }, context, base, () => {
    claimed++;
    return Promise.resolve(undefined);
  });
  const runningEvent = await dispatch.next();
  assertEquals(claimed, 0);
  const { at, ...running } = asValue<{ tool: { at: unknown } }>(runningEvent.value).tool;
  assertEquals(running, { phase: 'running', access: 'read-only', name: 'probe', callId: 'c1' });
  assertEquals(typeof at, 'number');
  const handOff = await dispatch.next();
  assertEquals([handOff.done, claimed], [true, 0]);
  await asValue<HandOff>(handOff.value).claim();
  await asValue<HandOff>(handOff.value).claim();
  assertEquals(claimed, 1);
  const invalid = startToolExecution({ input }, { value: 'bad' }, context);
  assertEquals(invalid, {
    ok: false,
    failure: {
      code: 'invalid_input',
      kind: 'bad_response',
      message: labelText('tool.input_invalid'),
      details: {
        formErrors: [],
        fieldErrors: { value: ['Invalid input: expected number, received string'] },
      },
    },
  });
  const builtinCtx = asValue<ToolContext>({ profile: {} });
  const builtin = executeBuiltin(
    { name: 'googleSearch', access: 'read-only' },
    builtinCtx,
    base,
    asValue<TurnToolSnapshot>({
      builtins: ['googleSearch'],
    }),
    { input: {}, stages: undefined },
  ) as AsyncGenerator;
  assertEquals((await builtin.next()).value.tool.phase, 'running');
  const builtinFailure = (await builtin.next()).value.tool.failure;
  assertEquals(builtinFailure.code, 'provider_native');
  assertEquals(builtinFailure.kind, 'request');
  const missing = executeBuiltin(
    { name: 'googleSearch', access: 'read-only' },
    builtinCtx,
    base,
    asValue<TurnToolSnapshot>({
      builtins: [],
    }),
    { input: {}, stages: undefined },
  ) as AsyncGenerator;
  await missing.next();
  const missingFailure = (await missing.next()).value.tool.failure;
  assertEquals(missingFailure.code, 'not_loaded');
  assertEquals(missingFailure.kind, 'request');
});
Deno.test('tools mutation coverage exercises resolver duplicate and conflict transitions', () => {
  registerTool({
    type: 'builtin',
    name: 'conflict_one',
    description: 'one',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T2',
    permission: 'auto',
    conflictsWith: ['conflict_two'],
  });
  registerTool({
    type: 'builtin',
    name: 'conflict_two',
    description: 'two',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T2',
    permission: 'auto',
    conflictsWith: ['conflict_one'],
  });
  assertEquals(
    applyBuiltinMutualExclusions(defaultKernelScope.tools, ['conflict_one', 'conflict_two']),
    [],
  );
  const state: TurnToolSnapshot = {
    builtins: ['conflict_one'],
    gated: ['stub_tool'],
    visible: ['stub_tool'],
    executable: ['stub_tool'],
    wire: [{ type: 'function', name: 'stub_tool', description: 'old', parameters: { a: 1 } }],
  };
  promoteTool(defaultKernelScope.tools, state, 'stub_tool');
  assertEquals(state.visible, ['stub_tool']);
  assertEquals(state.wire.length, 1);
  promoteTool(defaultKernelScope.tools, state, 'record_lookup');
  assertEquals(state.visible, ['stub_tool', 'record_lookup']);
  assertEquals(
    state.wire.map((wire) => wire.name),
    ['stub_tool', 'record_lookup'],
  );
  promoteBuiltin(defaultKernelScope.tools, state, 'conflict_two');
  assertEquals(state.builtins, ['conflict_two']);
  promoteBuiltin(defaultKernelScope.tools, state, 'conflict_two');
  assertEquals(state.builtins, ['conflict_two']);
});
Deno.test('tools mutation coverage exercises policy and function execution transitions', async () => {
  const state = {
    builtins: [],
    gated: ['record_lookup'],
    visible: [],
    executable: [],
    path: 'web',
    wire: [],
  } as TurnToolSnapshot;
  await expandT1Policy(
    defaultKernelScope.tools,
    state,
    asValue<Profile>({
      type: 'text',
      id: 'profile',
      tools: { allow: ['record_lookup'], t1Policy: () => ['record_lookup'] },
    }),
    asValue<TurnRequest>({ path: 'web', input: { text: 'x' } }),
  );
  // record_lookup is T2: the policy loads it at turn start.
  assertEquals(state.visible, ['record_lookup']);
  assertEquals(state.executable, ['record_lookup']);
  await expandT1Policy(
    defaultKernelScope.tools,
    state,
    asValue<Profile>({
      type: 'text',
      id: 'profile',
      tools: { allow: ['record_lookup'], t1Policy: () => ['missing', 'record_lookup'] },
    }),
    asValue<TurnRequest>({ path: 'web' }),
  );
  const makeTool = (overrides: Record<string, unknown> = {}): FunctionToolDef =>
    asValue<FunctionToolDef>({
      type: 'function',
      name: `mutation_tool_${Math.random()}`,
      description: 'mutation test tool',
      category: 'test',
      access: 'read-only',
      paths: ['*'],
      loadTier: 'T0',
      permission: 'auto',
      input: z.object({ value: z.number() }),
      output: z.object({ finding: z.string() }),
      inputSchema: {},
      outputSchema: {},
      handler: () => ({ finding: 'ok' }),
      ...overrides,
    });
  const ctx = asValue<ToolContext>({
    profile: { id: 'p', tools: { allow: ['x'] } },
    callId: 'c',
  });
  const run = async (tool: FunctionToolDef, input: unknown, context: ToolContext = ctx) => {
    const gen = executeFunction(
      defaultKernelScope.tools,
      tool,
      input,
      context,
      base,
    ) as AsyncGenerator;
    const events: unknown[] = [];
    for await (const event of gen) events.push(event);
    return events;
  };
  const denied = await run(
    makeTool({
      preTool: () => ({ deny: { code: 'not_authorized', message: 'denied' } }),
    }),
    { value: 1 },
  );
  const deniedFailure = asValue<ToolPhaseEvent>(
    [...denied].reverse().find((e) => asValue<ToolPhaseEvent>(e).tool?.failure),
  ).tool?.failure?.code;
  assertEquals(deniedFailure, 'not_authorized');
  const crashed = await run(
    makeTool({
      preTool: () => {
        throw new Error('nope');
      },
    }),
    { value: 1 },
  );
  const crashFailure = asValue<ToolPhaseEvent>(
    [...crashed].reverse().find((e) => asValue<ToolPhaseEvent>(e).tool?.failure),
  ).tool?.failure;
  assertEquals(
    [crashFailure?.code, crashFailure?.message],
    ['hook_failed', 'This tool call did not run: the app hit an error before it could start.'],
  );
  const crashReport = crashed.find((e) => asValue<{ type: string }>(e).type === 'hook_failed');
  assertEquals(
    [
      asValue<{ hook: string }>(crashReport).hook,
      asValue<{ errorInternal: string }>(crashReport).errorInternal,
    ],
    ['tools.preTool', 'nope'],
  );
  const preToolFailure = await run(
    makeTool({
      preTool: () => ({ deny: { code: 'blocked', message: 'stop' } }),
    }),
    { value: 1 },
  );
  const preToolFailureCode = asValue<ToolPhaseEvent>(
    [...preToolFailure].reverse().find((e) => asValue<ToolPhaseEvent>(e).tool?.failure),
  ).tool?.failure?.code;
  assertEquals(preToolFailureCode, 'blocked');
  const preToolGate = await run(
    makeTool({
      preTool: () => ({ confirm: { summary: 'Proceed?' } }),
    }),
    { value: 1 },
  );
  const preToolGateEvent = asValue<ToolPhaseEvent>(
    [...preToolGate].reverse().find((e) => asValue<ToolPhaseEvent>(e).tool?.phase === 'gate'),
  );
  assertEquals(preToolGateEvent.tool?.phase, 'gate');
  assertEquals(preToolGateEvent.tool?.gate?.kind, 'confirmation');
  const awaiting = await run(
    makeTool({
      output: z.object({
        status: z.literal(AWAITING_USER_INPUT_STATUS),
        kind: z.enum(['confirm', 'choice', 'text']),
        prompt: z.string(),
      }),
      handler: () => ({
        status: AWAITING_USER_INPUT_STATUS,
        kind: 'choice',
        prompt: 'pick',
      }),
    }),
    { value: 1 },
  );
  const awaitingComplete = asValue<ToolPhaseEvent>(
    [...awaiting].reverse().find((e) => asValue<ToolPhaseEvent>(e).tool?.phase === 'complete'),
  );
  assertEquals(awaitingComplete.tool?.phase, 'complete');
  assertEquals(
    (
      awaitingComplete.tool?.output as {
        status?: string;
      }
    )?.status,
    AWAITING_USER_INPUT_STATUS,
  );
  const noOutput = await run(makeTool({ handler: () => undefined }), { value: 1 });
  assertEquals(toolEventAt(noOutput, 1).tool.failure?.code, 'invalid_output');
  assertEquals(toolEventAt(noOutput, 1).tool.failure?.kind, 'bad_response');
  const badOutput = await run(makeTool({ handler: () => ({ finding: 3 }) }), { value: 1 });
  assertEquals(toolEventAt(badOutput, 1).tool.failure?.code, 'invalid_output');
  assertEquals(toolEventAt(badOutput, 1).tool.failure?.kind, 'bad_response');
  const handlerError = await run(
    makeTool({
      handler: () => {
        throw new Error('boom');
      },
    }),
    { value: 1 },
  );
  assertEquals(toolEventAt(handlerError, 1).tool.failure?.code, 'handler_error');
  assertEquals(toolEventAt(handlerError, 1).tool.failure?.kind, 'failed');
  const streamTool = makeTool({
    handler: async function* () {
      yield { kind: 'progress', data: 1 };
      yield { kind: 'complete', output: { finding: 'streamed' } };
    },
  });
  const streamed = await run(streamTool, { value: 1 });
  assertEquals(toolEventAt(streamed, 1).tool.phase, 'progress');
  assertEquals(toolEventAt(streamed, 2).tool.phase, 'complete');
});
