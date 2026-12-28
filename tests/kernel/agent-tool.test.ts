import { createTestKernelScope as createKernelScope } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions, runScopedTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assert, assertRejects, assertThrows } from '@std/assert';
import { z } from 'zod';
import { TEST_OPENAI_KEY } from '../../src/guardrails/corpus/secrets.ts';
import type { DetectSpec } from '../../src/guardrails/detectors.ts';
import { TheoremError } from '../../src/guardrails/error.ts';
import { labelText } from '../../src/guardrails/labels.ts';
import type { ErrorKind } from '../../src/guardrails/theorem-error.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { KernelScope } from '../../src/kernel/scope.ts';
import type { ProfileTurnResumptionSpec } from '../../src/kernel/stop.ts';
import { agentToolOrigin } from '../../src/kernel/tools/agent.ts';
import type { ToolBackgroundHandle } from '../../src/kernel/tools/background.ts';
import { createMemoryToolExecution } from '../../src/kernel/tools/memory-execution.ts';
import type { AgentCall, AgentCallHook, AgentToolDef } from '../../src/kernel/tools/types.ts';
import type {
  ModelRequest,
  TurnEvent,
  TurnEventOf,
  TurnModel,
  TurnTokens,
} from '../../src/kernel/types.ts';
import { memorySink } from '../../src/observability/trace.ts';
import type { TraceRecord } from '../../src/observability/trace-schema.ts';
import { geminiModels, HOST_BINDINGS } from '../fixtures/models.ts';

const CALLER = 'agent_tool_caller';
const RESEARCHER = 'agent_tool_researcher';
const RESEARCHER_SYSTEM = 'You research.';

const CALLER_TOKENS: TurnTokens = { input: 100, output: 10, total: 110 };
const RESEARCHER_TOKENS: TurnTokens = { input: 40, output: 5, total: 45 };

function agentTool(over: Partial<AgentToolDef> = {}): AgentToolDef {
  return {
    type: 'agent',
    name: 'ask_researcher',
    description: 'Ask the researcher.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    profile: RESEARCHER,
    ...over,
  };
}

function textProfile(
  id: string,
  system: string,
  allow: string[],
  models = geminiModels('gemini35FlashLite'),
  resumption?: ProfileTurnResumptionSpec,
) {
  return defineProfile({
    type: 'text',
    identity: { handle: id, system },
    id,
    ...models,
    maxSteps: 4,
    tools: { allow },
    ...(resumption ? { turnBehaviour: { resumption } } : {}),
    inputs: { text: true },
  });
}

/** A scope where the caller can ask the researcher, which has `researcherTools`. */
function scopeWith(
  tool: Partial<AgentToolDef> = {},
  researcherTools: string[] = [],
  researcherResumption?: ProfileTurnResumptionSpec,
  onLookup?: (host: unknown) => void,
): KernelScope {
  const scope = createKernelScope();
  scope.tools.register({
    type: 'function',
    name: 'lookup',
    description: 'Look something up.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ found: z.string() }),
    handler: (_input, ctx) => {
      onLookup?.(ctx.host);
      return { found: 'fact' };
    },
  });
  scope.profiles.register(
    textProfile(RESEARCHER, RESEARCHER_SYSTEM, researcherTools, undefined, researcherResumption),
  );
  scope.tools.register(agentTool(tool));
  scope.profiles.register(textProfile(CALLER, 'You help.', [tool.name ?? 'ask_researcher']));
  return scope;
}

function isResearcher(req: ModelRequest): boolean {
  return req.system.includes(RESEARCHER_SYSTEM);
}

/** The text the called agent was sent, inside the user-data frame every turn input gets. */
function inputText(req: ModelRequest): string {
  const last = req.history?.at(-1);
  const content = typeof last?.content === 'string' ? last.content : '';
  return content.replace(/^<user_data>\n|\n<\/user_data>$/g, '');
}

/**
 * The caller asks the researcher `calls` times in its first step, then answers
 * with what came back. The researcher answers with the text it was sent.
 */
function routedProvider(calls = 1, seen: string[] = []): TurnModel {
  let callerStep = 0;
  return {
    async *complete(req) {
      await Promise.resolve();
      if (isResearcher(req)) {
        seen.push(inputText(req));
        yield { type: 'text', text: `found: ${inputText(req)}` };
        yield { type: 'tokens', tokens: RESEARCHER_TOKENS };
        return;
      }
      callerStep += 1;
      yield { type: 'tokens', tokens: CALLER_TOKENS };
      if (callerStep === 1) {
        for (let i = 0; i < calls; i++) {
          yield {
            type: 'tool',
            tool: {
              name: 'ask_researcher',
              arguments: { text: `question ${i}` },
              callId: `call_${i}`,
            },
          };
        }
        return;
      }
      yield { type: 'text', text: 'Done.' };
    },
  };
}

async function collect(
  scope: KernelScope,
  provider: TurnModel,
  onAgentCall?: AgentCallHook,
  records?: TraceRecord[],
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  const req = { profile: CALLER, input: { text: 'Help' }, ...(onAgentCall ? { onAgentCall } : {}) };
  for await (const event of runScopedTurn(
    scope,
    req,
    provider,
    records ? memorySink(records) : undefined,
  )) {
    events.push(event);
  }
  return events;
}

function toolPhases(events: TurnEvent[], phase: string) {
  return events.flatMap((e) =>
    e.type === 'tool' && 'phase' in e.tool && e.tool.phase === phase ? [e.tool] : [],
  );
}

function doneOf(events: TurnEvent[]): TurnEventOf<'done'> {
  return events.find((e): e is TurnEventOf<'done'> => e.type === 'done') as TurnEventOf<'done'>;
}

Deno.test('an agent tool returns the called agent reply to the caller', async () => {
  const seen: string[] = [];
  const events = await collect(scopeWith(), routedProvider(1, seen));
  assertEquals(seen, ['question 0']);
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, { text: 'found: question 0' });
  assertEquals(doneOf(events).stop.kind, 'completed');
});

Deno.test('a structured reply comes back once, as the object and not also as its text', async () => {
  const scope = createKernelScope();
  scope.schemas.register('agent_tool_reply', {
    jsonSchema: { type: 'object', properties: { summary: { type: 'string' } } },
  });
  scope.profiles.register(
    defineProfile({
      ...textProfile(RESEARCHER, RESEARCHER_SYSTEM, []),
      outputs: { structured: 'agent_tool_reply' },
    }),
  );
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  const read: string[] = [];
  const caller = routedProvider();
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (isResearcher(req)) {
        yield { type: 'text', text: '{"summary":"dim it"}' };
        yield { type: 'structured', structured: { summary: 'dim it' } };
        return;
      }
      const last = req.history?.at(-1);
      if (last?.role === 'tool' && typeof last.content === 'string') read.push(last.content);
      yield* caller.complete(req);
    },
  };
  const events = await collect(scope, provider);
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, {
    structured: { summary: 'dim it' },
  });
  assertEquals(read, ['{"structured":{"summary":"dim it"}}']);
});

Deno.test('a reply field marked exposeToModel: false reaches the host, never the calling model or the provider', async () => {
  const scope = createKernelScope();
  scope.schemas.register('agent_tool_marked_reply', {
    jsonSchema: {
      type: 'object',
      properties: {
        summary: { type: 'string' },
        photoUrl: { type: 'string', exposeToModel: false },
      },
    },
  });
  scope.profiles.register(
    defineProfile({
      ...textProfile(RESEARCHER, RESEARCHER_SYSTEM, []),
      outputs: { structured: 'agent_tool_marked_reply' },
    }),
  );
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  const read: string[] = [];
  const sentToResearcher: string[] = [];
  const caller = routedProvider();
  const reply = { summary: 'dim it', photoUrl: 'https://img.example/lamp.png' };
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (isResearcher(req)) {
        sentToResearcher.push(JSON.stringify(req));
        yield { type: 'text', text: JSON.stringify(reply) };
        yield { type: 'structured', structured: reply };
        return;
      }
      const last = req.history?.at(-1);
      if (last?.role === 'tool' && typeof last.content === 'string') read.push(last.content);
      yield* caller.complete(req);
    },
  };
  const forModel: unknown[] = [];
  const events: TurnEvent[] = [];
  for await (const event of runScopedTurn(
    scope,
    {
      profile: CALLER,
      input: { text: 'Help' },
      onStage: (ctx) => {
        if (ctx.stage === 'post_tool') forModel.push(ctx.outputForModel);
      },
    },
    provider,
  ))
    events.push(event);
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, { structured: reply });
  assertEquals(read, ['{"structured":{"summary":"dim it"}}']);
  assertEquals(forModel, [{ structured: { summary: 'dim it' } }]);
  assert(sentToResearcher.length > 0);
  assertEquals(
    sentToResearcher.some((req) => req.includes('exposeToModel')),
    false,
  );
});

Deno.test("the caller's done.tokens includes the agent call, which carries its own", async () => {
  const events = await collect(scopeWith(), routedProvider());
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { tokens?: TurnTokens }).tokens?.total, RESEARCHER_TOKENS.total);
  assertEquals(doneOf(events).tokens?.total, CALLER_TOKENS.total * 2 + RESEARCHER_TOKENS.total);
});

Deno.test("the called agent's reply streams as the call's drafts, its other events as its progress", async () => {
  const events = await collect(scopeWith(), routedProvider());
  const nested = toolPhases(events, 'progress').map(
    (tool) => (tool as { data: { agent: string; event: TurnEvent } }).data,
  );
  assertEquals(
    nested.every((data) => data.agent === RESEARCHER),
    true,
  );
  assertEquals(
    nested.some((data) => data.event.type === 'text'),
    false,
  );
  assertEquals(
    toolPhases(events, 'draft')
      .map((tool) => (tool as { text: string }).text)
      .join(''),
    'found: question 0',
  );
  assertEquals(
    nested.some((data) => data.event.type === 'done'),
    true,
  );
});

const HELPER = 'agent_tool_helper';
const HELPER_SYSTEM = 'You check.';

/** The caller asks the researcher, which asks a helper of its own; `keeps` names whose thoughts stay private. */
function thinkingScope(keeps: string[], tool: Partial<AgentToolDef> = {}): KernelScope {
  const scope = createKernelScope();
  const add = (id: string, system: string, allow: string[]) => {
    const profile = textProfile(id, system, allow);
    scope.profiles.register(
      keeps.includes(id)
        ? { ...profile, outputs: { streaming: { streamThoughts: false } } }
        : profile,
    );
  };
  add(HELPER, HELPER_SYSTEM, []);
  scope.tools.register(agentTool({ name: 'ask_helper', profile: HELPER }));
  add(RESEARCHER, RESEARCHER_SYSTEM, ['ask_helper']);
  scope.tools.register(agentTool(tool));
  add(CALLER, 'You help.', ['ask_researcher']);
  return scope;
}

/** Every agent thinks, asks the next one down, then answers. */
function thinkingProvider(): TurnModel {
  const asked = new Set<string>();
  return {
    async *complete(req) {
      await Promise.resolve();
      const [who, next] = req.system.includes(HELPER_SYSTEM)
        ? ['helper', undefined]
        : isResearcher(req)
          ? ['researcher', 'ask_helper']
          : ['caller', 'ask_researcher'];
      yield { type: 'thought', text: `${who} secret ` };
      yield { type: 'thought', text: 'musing' };
      if (next && !asked.has(next)) {
        asked.add(next);
        yield { type: 'tool', tool: { name: next, arguments: { text: 'q' }, callId: next } };
        return;
      }
      yield { type: 'text', text: `${who} answer` };
    },
  };
}

/** Whose thinking the host read word for word, at any depth. */
function readThoughts(events: TurnEvent[]): string[] {
  const sent = JSON.stringify(events);
  return ['caller', 'researcher', 'helper'].filter((who) => sent.includes(`${who} secret`));
}

/** What a relayed agent's own events were, at any depth, by agent. */
function relayedTypes(events: TurnEvent[], agent: string): string[] {
  return toolPhases(events, 'progress').flatMap((tool) => {
    const data = (tool as { data: { agent: string; event: TurnEvent } }).data;
    return [
      ...(data.agent === agent ? [data.event.type] : []),
      ...relayedTypes([data.event], agent),
    ];
  });
}

Deno.test('a caller that keeps its thoughts keeps those of every agent under it', async () => {
  const records: TraceRecord[] = [];
  const events = await collect(thinkingScope([CALLER]), thinkingProvider(), undefined, records);
  assertEquals(readThoughts(events), []);
  for (const agent of [RESEARCHER, HELPER]) {
    const types = relayedTypes(events, agent);
    assertEquals(types.includes('thinking'), true);
    assertEquals(types.includes('thought'), false);
  }
  const stored = JSON.stringify(records);
  for (const who of ['caller', 'researcher', 'helper']) {
    assertEquals(stored.includes(`${who} secret`), true);
  }
});

Deno.test('an agent that keeps its thoughts keeps those of its own helper, not of its caller', async () => {
  const events = await collect(thinkingScope([RESEARCHER]), thinkingProvider());
  assertEquals(readThoughts(events), ['caller']);
});

Deno.test('with no agent keeping its thoughts, each one still reaches the host', async () => {
  const events = await collect(thinkingScope([]), thinkingProvider());
  assertEquals(readThoughts(events), ['caller', 'researcher', 'helper']);
});

Deno.test("a host's own call to an agent tool follows the profile it calls for", async () => {
  const events: TurnEvent[] = [];
  for await (const event of thinkingScope([CALLER]).invokeTool({
    profile: CALLER,
    name: 'ask_researcher',
    input: { text: 'direct' },
    provider: fixtureHostOptions(thinkingProvider()),
  })) {
    events.push(event);
  }
  assertEquals(readThoughts(events), []);
  assertEquals(relayedTypes(events, HELPER).includes('thinking'), true);
});

Deno.test("a detached agent's late events keep the thoughts its caller keeps", async () => {
  const handles: ToolBackgroundHandle[] = [];
  const events: TurnEvent[] = [];
  const late: TurnEvent[] = [];
  for await (const event of runScopedTurn(
    thinkingScope([CALLER], { background: 'always' }),
    {
      profile: CALLER,
      input: { text: 'Go' },
      execution: createMemoryToolExecution(),
      background: {
        detached: (handle) => handles.push(handle),
        event: (event) => {
          late.push(event);
        },
      },
    },
    thinkingProvider(),
  )) {
    events.push(event);
  }
  await handles[0]?.done;
  assertEquals(readThoughts([...events, ...late]), []);
  assertEquals(relayedTypes(late, HELPER).includes('thinking'), true);
});

Deno.test('a call past maxCallsPerTurn is declined without running the agent', async () => {
  const seen: string[] = [];
  const events = await collect(scopeWith({ maxCallsPerTurn: 1 }), routedProvider(2, seen));
  assertEquals(seen, ['question 0']);
  const [error] = toolPhases(events, 'error');
  const failure = (error as { failure: { code: string; kind: string } }).failure;
  assertEquals([failure.code, failure.kind], ['call_limit', 'declined']);
});

Deno.test('the host can refuse a call', async () => {
  const seen: string[] = [];
  const events = await collect(scopeWith(), routedProvider(1, seen), () => ({
    refuse: 'Not now.',
  }));
  assertEquals(seen, []);
  const [error] = toolPhases(events, 'error');
  const failure = (error as { failure: { code: string; kind: string; message: string } }).failure;
  assertEquals(
    [failure.code, failure.kind, failure.message],
    ['refused_by_host', 'declined', 'Not now.'],
  );
});

Deno.test('the host can shape the call and sees who made it', async () => {
  const seen: string[] = [];
  const calls: Parameters<AgentCallHook>[0][] = [];
  await collect(scopeWith(), routedProvider(1, seen), (call) => {
    calls.push(call);
    return { input: { text: `${call.input.text}, briefly` } };
  });
  assertEquals(seen, ['question 0, briefly']);
  assertEquals(
    calls.map(({ tool, profile, caller, depth }) => ({ tool, profile, caller, depth })),
    [{ tool: 'ask_researcher', profile: RESEARCHER, caller: CALLER, depth: 1 }],
  );
});

Deno.test('a called agent resolves its own registered provider', async () => {
  const scope = createKernelScope();
  scope.profiles.register(
    textProfile(RESEARCHER, RESEARCHER_SYSTEM, [], {
      models: { second: { ...HOST_BINDINGS.gemini35FlashLite, provider: 'scripted_b' } },
    }),
  );
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  const events = await collect(scope, routedProvider());
  assertEquals(
    events.some((event) => event.type === 'error'),
    false,
  );
  const seen: string[] = [];
  const ok = await collect(scope, routedProvider(1, seen), () => ({
    provider: fixtureHostOptions(routedProvider(0, seen)),
  }));
  assertEquals(seen, ['question 0']);
  assertEquals(doneOf(ok).stop.kind, 'completed');
});

Deno.test('the agent call runs nested under its tool span, in the same record', async () => {
  const records: TraceRecord[] = [];
  await collect(scopeWith(), routedProvider(), undefined, records);
  assertEquals(records.length, 1);
  const spans = records[0]?.spans ?? [];
  const tool = spans.find((s) => s.name === 'execute_tool ask_researcher');
  const nested = spans.find((s) => s.name === `invoke_agent ${RESEARCHER}`);
  assertEquals(nested?.parentSpanId, tool?.spanId);
});

Deno.test('a host can invoke an agent tool with its own provider', async () => {
  const scope = scopeWith();
  const seen: string[] = [];
  const events: TurnEvent[] = [];
  for await (const event of scope.invokeTool({
    profile: CALLER,
    name: 'ask_researcher',
    input: { text: 'direct' },
    provider: fixtureHostOptions(routedProvider(0, seen)),
  })) {
    events.push(event);
  }
  assertEquals(seen, ['direct']);
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, { text: 'found: direct' });
});

Deno.test('an agent tool is checked when it is registered', () => {
  const scope = createKernelScope();
  assertThrows(
    () => scope.tools.register(agentTool()),
    TheoremError,
    'must be registered before the tool',
  );
  scope.tools.register({
    type: 'function',
    name: 'confirm_me',
    description: 'Needs a yes.',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'always_confirm',
    input: z.object({}),
    output: z.object({}),
    handler: () => ({}),
  });
  scope.profiles.register(textProfile(RESEARCHER, RESEARCHER_SYSTEM, ['confirm_me']));
  assertThrows(
    () => scope.tools.register(agentTool()),
    TheoremError,
    "its tool 'confirm_me' can stop on a gate",
  );
  scope.profiles.register(textProfile('plain_researcher', RESEARCHER_SYSTEM, []));
  assertThrows(
    () => scope.tools.register(agentTool({ profile: 'plain_researcher', maxCallsPerTurn: 0 })),
    TheoremError,
    'maxCallsPerTurn must be a whole number above 0',
  );
});

Deno.test('an agent whose tool picks its sign-in per call can stop on a gate', () => {
  const scope = createKernelScope();
  scope.tools.register({
    type: 'function',
    name: 'read_account',
    description: 'Reads one of several accounts.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({ account: z.string() }),
    output: z.object({}),
    auth: ({ account }) => ({ slot: account, type: 'bearer', service: account }),
    handler: () => ({}),
  });
  scope.profiles.register(textProfile(RESEARCHER, RESEARCHER_SYSTEM, ['read_account']));
  assertThrows(
    () => scope.tools.register(agentTool()),
    TheoremError,
    "its tool 'read_account' can stop on a gate",
  );
});

Deno.test('an agent with no tools of its own is trusted; one with tools taints', () => {
  assertEquals(agentToolOrigin(textProfile('bare', 'x', [])), 'local');
  assertEquals(agentToolOrigin(textProfile('tooled', 'x', ['lookup'])), 'delegated');
});

Deno.test("an image agent's picture comes back as parts", async () => {
  const scope = createKernelScope();
  scope.profiles.register(
    defineProfile({
      id: RESEARCHER,
      type: 'image',
      identity: { handle: 'painter' },
      ...geminiModels('gemini31FlashLiteImage'),
      image: { aspectRatio: '1:1', resolution: '1K', mimeType: 'image/png', includeText: false },
      tools: { allow: [] },
      inputs: { text: true },
      outputs: { structured: null },
    }),
  );
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (req.image) {
        yield { type: 'media', media: { mimeType: 'image/png', data: 'cGl4' } };
        return;
      }
      yield* routedProvider().complete(req);
    },
  };
  const events = await collect(scope, provider);
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, {
    text: '',
    parts: [{ type: 'image', mimeType: 'image/png', data: 'cGl4', sent: true }],
  });
});

Deno.test("a speech agent's audio comes back as parts", async () => {
  const scope = createKernelScope();
  scope.profiles.register(
    defineProfile({
      id: RESEARCHER,
      type: 'speech',
      identity: { handle: 'narrator' },
      ...geminiModels('gemini31FlashTts'),
      speech: { voice: 'Kore', format: 'pcm' },
    }),
  );
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  const caller = routedProvider();
  let spoken = 0;
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (req.speech) {
        spoken += 1;
        yield { type: 'media', media: { mimeType: 'audio/pcm', data: 'c291bmQ=' } };
        return;
      }
      yield* caller.complete(req);
    },
  };
  const events = await collect(scope, provider);
  assertEquals(spoken, 1);
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, {
    text: '',
    parts: [{ type: 'audio', mimeType: 'audio/pcm', data: 'c291bmQ=', sent: true }],
  });
});

/** The caller sends the tool `args` in its first step; the called agent's requests land in `seen`. */
function sendingProvider(args: Record<string, unknown>, seen: ModelRequest[]) {
  let callerStep = 0;
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (!req.system.includes('You help.')) {
        seen.push(req);
        if (req.speech) {
          yield { type: 'media', media: { mimeType: 'audio/pcm', data: 'c291bmQ=' } };
          return;
        }
        yield { type: 'text', text: 'seen' };
        return;
      }
      callerStep += 1;
      if (callerStep === 1) {
        yield { type: 'tool', tool: { name: 'ask_researcher', arguments: args, callId: 'call_0' } };
        return;
      }
      seen.push(req);
      yield { type: 'text', text: 'Done.' };
    },
  };
  return provider;
}

/** A scope whose called agent takes pictures and one slot beside its text. */
function pictureScope(): KernelScope {
  const scope = createKernelScope();
  scope.profiles.register(
    defineProfile({
      type: 'text',
      identity: { handle: 'annotator', system: 'You annotate.' },
      id: RESEARCHER,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: [] },
      inputs: {
        text: true,
        attachments: { accept: ['image/png'] },
        maxFiles: 2,
        maxBytes: 1_000_000,
        maxTurnBytes: 2_000_000,
        options: { depth: { choices: [{ value: 'quick' }, { value: 'careful' }] } },
      },
    }),
  );
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  return scope;
}

function speechScope(tool: Partial<AgentToolDef> = {}): KernelScope {
  const scope = createKernelScope();
  scope.profiles.register(
    defineProfile({
      id: RESEARCHER,
      type: 'speech',
      identity: { handle: 'narrator' },
      ...geminiModels('gemini31FlashTts'),
      speech: { voice: 'Kore', format: 'pcm' },
    }),
  );
  scope.tools.register(agentTool(tool));
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  return scope;
}

const PICTURE = { mimeType: 'image/png', data: 'iVBORw0KGgo=' };

Deno.test("an agent tool's input is what the called profile takes", () => {
  const properties = (scope: KernelScope) => {
    const tool = scope.tools.get('ask_researcher');
    const schema = tool && 'inputSchema' in tool ? tool.inputSchema : {};
    return Object.keys(schema.properties as object);
  };
  assertEquals(properties(scopeWith()), ['text']);
  assertEquals(properties(pictureScope()), ['text', 'attachments', 'options']);
  assertEquals(properties(speechScope()), ['text', 'speech']);
});

Deno.test('the calling model sends a picture and an option, and the agent gets both', async () => {
  const seen: ModelRequest[] = [];
  const calls: Parameters<AgentCallHook>[0][] = [];
  const sent = { text: 'What is this?', attachments: [PICTURE], options: { depth: 'careful' } };
  const events = await collect(pictureScope(), sendingProvider(sent, seen), (call) => {
    calls.push(call);
    return undefined;
  });
  assertEquals(toolPhases(events, 'error'), []);
  assertEquals(calls[0]?.input, sent);
  assertEquals(
    seen[0]?.history?.at(-1)?.parts?.some((part) => part.type === 'image'),
    true,
  );
});

Deno.test('a call that sends what the profile does not take is refused, not dropped', async () => {
  const seen: ModelRequest[] = [];
  const sent = { text: 'What is this?', attachments: [PICTURE] };
  const events = await collect(scopeWith(), sendingProvider(sent, seen));
  const [error] = toolPhases(events, 'error');
  const failure = (error as { failure: { code: string; kind: string } }).failure;
  assertEquals([failure.code, failure.kind], ['invalid_input', 'bad_response']);
  assertEquals(seen.length, 1);
});

Deno.test('bytes that are not base64, or a text of only spaces, fail the call and not the turn', async () => {
  for (const [scope, sent] of [
    [
      pictureScope(),
      { text: 'What?', attachments: [{ mimeType: 'image/png', data: 'not base64!' }] },
    ],
    [speechScope(), { text: '   ' }],
  ] as const) {
    const seen: ModelRequest[] = [];
    const events = await collect(scope, sendingProvider(sent, seen));
    const [error] = toolPhases(events, 'error');
    assertEquals((error as { failure: { code: string } }).failure.code, 'invalid_input');
    assertEquals(doneOf(events).stop.kind, 'completed');
  }
});

Deno.test("a picture the profile does not accept fails the call with the agent's reason", async () => {
  const seen: ModelRequest[] = [];
  const sent = {
    text: 'What is this?',
    attachments: [{ mimeType: 'image/gif', data: 'R0lG', name: 'leaf.gif' }],
  };
  const events = await collect(pictureScope(), sendingProvider(sent, seen));
  const [error] = toolPhases(events, 'error');
  assertEquals((error as { failure: unknown }).failure, {
    code: 'agent_failed',
    kind: 'input',
    message:
      "Tool 'ask_researcher' didn't get a reply from its agent\nSorry, leaf.gif is a file type that can't be used here.",
    details: {
      agent: RESEARCHER,
      reasons: [
        {
          key: 'attachments.mime_not_allowed',
          params: { mimeType: 'image/gif', channel: 'attachment', fileName: 'leaf.gif' },
        },
      ],
    },
    error: "Sorry, that file can't be used here.",
  });
  assertEquals(doneOf(events).stop.kind, 'completed');
});

Deno.test('the calling model sets how a speech agent speaks; the host can overrule it', async () => {
  const bySpeaker = async (onAgentCall?: AgentCallHook) => {
    const seen: ModelRequest[] = [];
    const sent = { text: 'Hello there', speech: { voice: 'Puck', style: 'warmly' } };
    await collect(speechScope(), sendingProvider(sent, seen), onAgentCall);
    return seen[0]?.speech;
  };
  assertEquals(await bySpeaker(), { voice: 'Puck', format: 'pcm', style: 'warmly' });
  assertEquals(await bySpeaker(() => ({ speech: { voice: 'Aoede' } })), {
    voice: 'Aoede',
    format: 'pcm',
  });
});

Deno.test('a speech channel kept for the host is out of the model input, and the hook sets it', async () => {
  const scope = speechScope({ hostOnly: ['speech'] });
  const tool = scope.tools.get('ask_researcher');
  assertEquals(tool?.type === 'agent' ? Object.keys(tool.inputSchema.properties ?? {}) : [], [
    'text',
  ]);
  const seen: ModelRequest[] = [];
  await collect(scope, sendingProvider({ text: 'Hello there' }, seen), () => ({
    speech: { voice: 'Aoede', style: 'warmly' },
  }));
  assertEquals(seen[0]?.speech, { voice: 'Aoede', format: 'pcm', style: 'warmly' });
});

Deno.test("a stage after the call can replace the agent's reply before the caller reads it", async () => {
  const seen: ModelRequest[] = [];
  const events: TurnEvent[] = [];
  for await (const event of runScopedTurn(
    speechScope(),
    {
      profile: CALLER,
      input: { text: 'Help' },
      onStage: (ctx) =>
        ctx.stage === 'post_tool' ? { mutate: { output: { text: 'kept as note 7' } } } : undefined,
    },
    sendingProvider({ text: 'Hello there' }, seen),
  )) {
    events.push(event);
  }
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, { text: 'kept as note 7' });
  assertEquals(seen.at(-1)?.history?.at(-1)?.content, '{"text":"kept as note 7"}');
});

Deno.test("what the called agent cited comes back, and the caller's turn cites it", async () => {
  const source = { title: 'Guide', uri: 'https://guide.example/sofa', type: 'web' as const };
  const caller = routedProvider();
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (isResearcher(req)) {
        yield { type: 'text', text: 'found' };
        yield { type: 'citation', sources: [source] };
        return;
      }
      yield* caller.complete(req);
    },
  };
  const events = await collect(scopeWith(), provider);
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, { text: 'found', sources: [source] });
  assertEquals(typeof complete?.callId, 'string');
  assertEquals(
    events.flatMap((e) => (e.type === 'citation' ? [e] : [])),
    [{ type: 'citation', sources: [source], callId: complete?.callId }],
  );
});

Deno.test("the called agent's canary is kept out of the caller's record", async () => {
  const canaries: string[] = [];
  const routed = routedProvider();
  const provider: TurnModel = {
    async *complete(req) {
      const canary = /Your canary token is (\S+)\./.exec(req.system ?? '')?.[1];
      if (canary && isResearcher(req)) canaries.push(canary);
      yield* routed.complete(req);
    },
  };
  const records: TraceRecord[] = [];
  await collect(scopeWith(), provider, undefined, records);
  assertEquals(canaries.length, 1);
  const stored = JSON.stringify(records);
  assertEquals(stored.includes(RESEARCHER_SYSTEM), true);
  assertEquals(stored.includes(canaries[0] as string), false);
});

Deno.test('an agent that does not finish fails the call, with its usage', async () => {
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (isResearcher(req)) {
        yield { type: 'tokens', tokens: RESEARCHER_TOKENS };
        yield { type: 'done', stop: { kind: 'length' } };
        return;
      }
      yield* routedProvider().complete(req);
    },
  };
  const events = await collect(scopeWith(), provider);
  const [error] = toolPhases(events, 'error');
  const { failure, tokens } = error as { failure: { code: string }; tokens?: TurnTokens };
  assertEquals(failure.code, 'agent_failed');
  assertEquals(tokens?.total, RESEARCHER_TOKENS.total);
});

/** The researcher looks something up, then its model is busy `busy` times, then it answers. */
function busyResearcher(busy: number, errorKind: ErrorKind = 'unavailable'): TurnModel {
  let researcherStep = 0;
  return {
    async *complete(req) {
      await Promise.resolve();
      if (!isResearcher(req)) {
        yield* routedProvider().complete(req);
        return;
      }
      researcherStep += 1;
      if (researcherStep === 1) {
        yield { type: 'tool', tool: { name: 'lookup', arguments: {}, callId: 'lookup_1' } };
        return;
      }
      if (researcherStep <= 1 + busy) {
        yield { type: 'error', errorKind, errorInternal: 'HTTP 503: busy' };
        return;
      }
      const looked = (req.history ?? []).filter((message) => message.role === 'tool').length;
      yield { type: 'text', text: `answered after ${looked} lookup` };
    },
  };
}

const KEEPS_GOING: ProfileTurnResumptionSpec = {
  autoContinue: ['provider_error'],
  maxContinues: 1,
  partialReply: 'retract',
};

Deno.test('a called agent whose model fails mid-work picks up where it stopped', async () => {
  const records: TraceRecord[] = [];
  const events = await collect(
    scopeWith({}, ['lookup'], KEEPS_GOING),
    busyResearcher(1),
    undefined,
    records,
  );
  const [done] = toolPhases(events, 'complete');
  assertEquals((done as { output?: unknown }).output, { text: 'answered after 1 lookup' });
  assertEquals(toolPhases(events, 'error'), []);
  const resumed = (records[0]?.spans ?? []).flatMap((span) =>
    (span.events ?? []).filter((event) => event.name === 'theorem.step.resume'),
  );
  assertEquals(
    resumed.map((event) => event.attributes),
    [{ step: 2, resume: 1, stop: 'provider_error', error: 'HTTP 503: busy' }],
  );
});

/** The researcher writes `half`, then its model fails, then its next call writes `rest`. */
function halfThenBusy(half: string, rest: string): TurnModel {
  const caller = routedProvider();
  let researcherStep = 0;
  return {
    async *complete(req) {
      await Promise.resolve();
      if (!isResearcher(req)) {
        yield* caller.complete(req);
        return;
      }
      researcherStep += 1;
      if (researcherStep === 1) {
        yield { type: 'text', text: half };
        yield { type: 'error', errorKind: 'unavailable', errorInternal: 'HTTP 503: busy' };
        return;
      }
      yield { type: 'text', text: rest };
    },
  };
}

function draftText(events: TurnEvent[]): string {
  return toolPhases(events, 'draft')
    .map((tool) => (tool as { text: string }).text)
    .join('');
}

Deno.test("a called agent's words withdrawn by a re-send end its drafts, and its answer is the re-sent call's", async () => {
  const events = await collect(
    scopeWith({}, [], KEEPS_GOING),
    halfThenBusy('Room', 'Room reads 22%.'),
  );
  assertEquals(draftText(events), 'Room');
  const [done] = toolPhases(events, 'complete');
  assertEquals((done as { output?: unknown }).output, { text: 'Room reads 22%.' });
});

Deno.test("a called agent that goes on from its failed call's words keeps drafting them as one reply", async () => {
  const events = await collect(
    scopeWith({}, [], { ...KEEPS_GOING, partialReply: 'continue' }),
    halfThenBusy('Room reads', ' 22%.'),
  );
  assertEquals(draftText(events), 'Room reads 22%.');
  const [done] = toolPhases(events, 'complete');
  assertEquals((done as { output?: unknown }).output, { text: 'Room reads 22%.' });
});

Deno.test('a called agent still failing after its re-sends fails the call with the reason', async () => {
  const events = await collect(scopeWith({}, ['lookup'], KEEPS_GOING), busyResearcher(2));
  const [error] = toolPhases(events, 'error');
  const { failure } = error as { failure: { code: string; kind: string; message: string } };
  assertEquals(failure.code, 'agent_failed');
  assertEquals(failure.kind, 'unavailable');
  assertEquals(
    failure.message,
    "Tool 'ask_researcher' didn't get a reply from its agent\nSorry, the model isn't available at the moment. Please try again shortly.",
  );
});

Deno.test('a called agent whose model refuses the request is not sent it again', async () => {
  const records: TraceRecord[] = [];
  const events = await collect(
    scopeWith({}, ['lookup'], KEEPS_GOING),
    busyResearcher(1, 'unsupported'),
    undefined,
    records,
  );
  const [error] = toolPhases(events, 'error');
  assertEquals((error as { failure: { kind: string } }).failure.kind, 'unsupported');
  const resumed = (records[0]?.spans ?? []).flatMap((span) =>
    (span.events ?? []).filter((event) => event.name === 'theorem.step.resume'),
  );
  assertEquals(resumed, []);
});

Deno.test('a turn sent again still remembers the outside content it read before the failure', async () => {
  const scope = createKernelScope();
  scope.tools.register({
    type: 'function',
    name: 'lookup',
    description: 'Look something up.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ found: z.string() }),
    handler: () => ({ found: 'fact' }),
  });
  scope.tools.register({
    type: 'function',
    name: 'save_note',
    description: 'Save a note.',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ saved: z.boolean() }),
    handler: () => ({ saved: true }),
  });
  scope.profiles.register(textProfile(RESEARCHER, RESEARCHER_SYSTEM, ['lookup']));
  scope.tools.register(agentTool());
  scope.profiles.register(
    textProfile(CALLER, 'You help.', ['ask_researcher', 'save_note'], undefined, KEEPS_GOING),
  );
  const rulesAfter = async (busy: number): Promise<(string | undefined)[]> => {
    let callerStep = 0;
    const provider: TurnModel = {
      async *complete(req) {
        await Promise.resolve();
        if (isResearcher(req)) {
          yield { type: 'text', text: 'found it' };
          return;
        }
        callerStep += 1;
        if (callerStep === 1) {
          yield {
            type: 'tool',
            tool: { name: 'ask_researcher', arguments: { text: 'q' }, callId: 'ask_1' },
          };
        } else if (callerStep <= 1 + busy) {
          yield { type: 'error', errorKind: 'unavailable', errorInternal: 'HTTP 503: busy' };
        } else if (callerStep === 2 + busy) {
          yield { type: 'tool', tool: { name: 'save_note', arguments: {}, callId: 'save_1' } };
        } else {
          yield { type: 'text', text: 'Done.' };
        }
      },
    };
    const events = await collect(scope, provider);
    assertEquals(doneOf(events).stop.kind, 'completed');
    return events.flatMap((e) =>
      e.type === 'guardrail' && e.guardrail.stage === 'tool_call'
        ? e.guardrail.hits.map((hit) => hit.rule)
        : [],
    );
  };
  assertEquals(await rulesAfter(0), ['tool_call.tainted-turn']);
  assertEquals(await rulesAfter(1), ['tool_call.tainted-turn']);
});

Deno.test('fieldText puts the host line on an input field, and refuses a field the profile does not take', () => {
  const scope = scopeWith({ fieldText: { text: 'The question, whole.' } });
  const tool = scope.tools.get('ask_researcher');
  assertEquals(tool?.type === 'agent' ? tool.inputSchema.properties : undefined, {
    text: { type: 'string', description: 'The question, whole.' },
  });
  assertThrows(
    () => scopeWith({ fieldText: { voice: 'Speech.' } }),
    TheoremError,
    "describes 'voice', which its profile does not take",
  );
});

Deno.test('a host field reaches the hook and never the called agent', async () => {
  const scope = scopeWith({ hostFields: { media: z.string().describe('A stored file.') } });
  const tool = scope.tools.get('ask_researcher');
  assertEquals(tool?.type === 'agent' ? tool.inputSchema.properties : undefined, {
    text: { type: 'string' },
    media: { type: 'string', description: 'A stored file.' },
  });
  const calls: AgentCall[] = [];
  const seen: string[] = [];
  const caller = routedProvider(1, seen);
  const provider: TurnModel = {
    async *complete(req) {
      for await (const event of caller.complete(req)) {
        yield event.type === 'tool'
          ? { ...event, tool: { ...event.tool, arguments: { text: 'question 0', media: 'm1' } } }
          : event;
      }
    },
  };
  const events = await collect(scope, provider, (call) => {
    calls.push(call);
    return { input: { text: `${call.input.text} with ${String(call.hostInput?.media)}` } };
  });
  assertEquals(calls[0]?.input, { text: 'question 0' });
  assertEquals(calls[0]?.hostInput, { media: 'm1' });
  assertEquals(seen, ['question 0 with m1']);
  assertEquals(doneOf(events).stop.kind, 'completed');
});

Deno.test('a tool with host fields needs the hook, and a host field takes no input field name', async () => {
  const scope = scopeWith({ hostFields: { media: z.string().optional() } });
  await assertRejects(
    () => collect(scope, routedProvider()),
    TheoremError,
    "declares host fields, which need the request's onAgentCall",
  );
  assertThrows(
    () => scopeWith({ hostFields: { attachments: z.string() } }),
    TheoremError,
    "declares the host field 'attachments'",
  );
});

Deno.test('a host-only channel is out of the model input, and the hook still sends it', async () => {
  const scope = createKernelScope();
  scope.profiles.register(
    defineProfile({
      ...textProfile(RESEARCHER, RESEARCHER_SYSTEM, []),
      inputs: {
        text: true,
        attachments: { accept: ['image/png'] },
        maxFiles: 1,
        maxBytes: 1024,
        maxTurnBytes: 1024,
      },
    }),
  );
  scope.tools.register(agentTool({ hostOnly: ['attachments'] }));
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  const tool = scope.tools.get('ask_researcher');
  assertEquals(tool?.type === 'agent' ? Object.keys(tool.inputSchema.properties ?? {}) : [], [
    'text',
  ]);
  const files: number[] = [];
  const caller = routedProvider();
  const provider: TurnModel = {
    async *complete(req) {
      if (isResearcher(req)) {
        const parts = req.history?.at(-1)?.parts ?? [];
        files.push(parts.filter((part) => part.type === 'image').length);
      }
      yield* caller.complete(req);
    },
  };
  await collect(scope, provider, (call) => ({
    input: { text: call.input.text, attachments: [{ mimeType: 'image/png', data: 'aGk=' }] },
  }));
  assertEquals(files, [1]);
  assertThrows(
    () => scopeWith({ hostOnly: ['voice'] }),
    TheoremError,
    "keeps 'voice' for the host, which its profile does not take",
  );
});

Deno.test('a hook that throws fails the call as not started, and the caller goes on', async () => {
  const events = await collect(scopeWith(), routedProvider(), () => {
    throw new Error('storage read failed');
  });
  const [failed] = toolPhases(events, 'error');
  assert(failed?.phase === 'error');
  assertEquals(
    [failed.failure.code, failed.failure.message],
    ['hook_failed', 'This tool call did not run: the app hit an error before it could start.'],
  );
  assertEquals(
    events.flatMap((event) =>
      event.type === 'hook_failed' ? [[event.hook, event.callId, event.errorInternal]] : [],
    ),
    [['onAgentCall', failed.callId, 'storage read failed']],
  );
  assertEquals(
    events.some((event) => event.type === 'error'),
    false,
  );
  const done = events.find((event) => event.type === 'done');
  assertEquals(done?.type === 'done' && done.stop?.kind, 'completed');
});

/** What the researcher's `lookup` read as `ctx.host`, on a turn whose own host is set. */
async function hostSeenByAgentTools(onAgentCall?: AgentCallHook): Promise<unknown[]> {
  const seen: unknown[] = [];
  const scope = scopeWith({}, ['lookup'], undefined, (host) => seen.push(host));
  const req = {
    profile: CALLER,
    input: { text: 'Help' },
    host: 'the caller host',
    ...(onAgentCall ? { onAgentCall } : {}),
  };
  for await (const _ of runScopedTurn(scope, req, busyResearcher(0))) {
    // why: The turn runs to its end; only what the tool read is checked.
  }
  return seen;
}

Deno.test("a called agent's tools read the host the hook gives", async () => {
  assertEquals(await hostSeenByAgentTools(() => ({ host: 'the agent host' })), ['the agent host']);
});

Deno.test("a called agent's tools read no host when the hook gives none", async () => {
  assertEquals(await hostSeenByAgentTools(), [undefined]);
  assertEquals(await hostSeenByAgentTools(() => ({})), [undefined]);
});

/** The tools the researcher was offered, when its `lookup` is only on the web path. */
async function researcherToolsOnWeb(onAgentCall?: AgentCallHook): Promise<string[]> {
  const scope = createKernelScope();
  scope.tools.register({
    type: 'function',
    name: 'lookup',
    description: 'Look something up.',
    category: 'test',
    access: 'read-only',
    paths: ['web'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ found: z.string() }),
    handler: () => ({ found: 'fact' }),
  });
  scope.profiles.register(textProfile(RESEARCHER, RESEARCHER_SYSTEM, ['lookup']));
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  const offered: string[] = [];
  const routed = routedProvider();
  const provider: TurnModel = {
    complete(req) {
      if (isResearcher(req)) offered.push(...(req.wireTools ?? []).map((tool) => tool.name));
      return routed.complete(req);
    },
  };
  const req = {
    profile: CALLER,
    input: { text: 'Help' },
    path: 'web',
    ...(onAgentCall ? { onAgentCall } : {}),
  };
  for await (const _ of runScopedTurn(scope, req, provider)) {
    // why: The turn runs to its end; only what the researcher was offered is checked.
  }
  return offered;
}

Deno.test("a called agent's turn runs on the path the hook gives", async () => {
  assertEquals(await researcherToolsOnWeb(() => ({ path: 'web' })), ['lookup']);
});

Deno.test("a called agent's turn has no path when the hook gives none", async () => {
  assertEquals(await researcherToolsOnWeb(), []);
  assertEquals(await researcherToolsOnWeb(() => ({})), []);
});

/** The lines the researcher's turn was sent when its profile has one line for each topic. */
async function researcherLines(onAgentCall?: AgentCallHook): Promise<string> {
  const scope = createKernelScope();
  scope.profiles.register(
    defineProfile({
      ...textProfile(RESEARCHER, RESEARCHER_SYSTEM, []),
      identity: {
        handle: RESEARCHER,
        options: { topic: { choices: [{ value: 'room' }, { value: 'light' }] } },
        system: [
          RESEARCHER_SYSTEM,
          'when topic is room: Read room.',
          'when topic is light: Read light.',
        ],
      },
    }),
  );
  scope.tools.register(agentTool());
  scope.profiles.register(textProfile(CALLER, 'You help.', ['ask_researcher']));
  let system = '';
  const routed = routedProvider();
  const provider: TurnModel = {
    complete(req) {
      if (isResearcher(req)) system = req.system;
      return routed.complete(req);
    },
  };
  const req = { profile: CALLER, input: { text: 'Help' }, ...(onAgentCall ? { onAgentCall } : {}) };
  for await (const _ of runScopedTurn(scope, req, provider)) {
    // why: The turn runs to its end; only the researcher's lines are checked.
  }
  return system;
}

Deno.test("a called agent's when lines read the options the hook gives", async () => {
  const system = await researcherLines(() => ({ options: { topic: 'room' } }));
  assertEquals(system.includes('Read room.'), true);
  assertEquals(system.includes('Read light.'), false);
});

Deno.test("a called agent's when lines fit none when the hook gives no options", async () => {
  const system = await researcherLines();
  assertEquals(system.includes('Read room.') || system.includes('Read light.'), false);
});

Deno.test("a stop on the caller stops its called agent, and the caller's turn ends after the agent's", async () => {
  const stop = new AbortController();
  let agentSawStop = false;
  let agentSettled = false;
  const provider: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (isResearcher(req)) {
        try {
          stop.abort();
          await new Promise<void>((resolve) => {
            if (req.signal?.aborted) resolve();
            req.signal?.addEventListener('abort', () => resolve(), { once: true });
          });
          agentSawStop = req.signal?.aborted === true;
          throw req.signal?.reason ?? new DOMException('stopped', 'AbortError');
        } finally {
          agentSettled = true;
        }
      }
      yield {
        type: 'tool',
        tool: { name: 'ask_researcher', arguments: { text: 'question' }, callId: 'call_0' },
      };
    },
  };
  const req = { profile: CALLER, input: { text: 'Help' }, signal: stop.signal };
  try {
    for await (const _ of runScopedTurn(scopeWith(), req, provider)) {
      // why: The turn runs until the stop ends it.
    }
  } catch {
    // why: A stopped turn may end by throwing; only the order is checked.
  }
  assertEquals({ agentSawStop, agentSettled }, { agentSawStop: true, agentSettled: true });
});

Deno.test("a detached agent tool settles with the called agent's tokens, and its children run inline", async () => {
  const scope = scopeWith({ background: 'always' }, ['lookup']);
  const execution = createMemoryToolExecution();
  const handles: ToolBackgroundHandle[] = [];
  const late: TurnEvent[] = [];
  const events: TurnEvent[] = [];
  const release = Promise.withResolvers<void>();
  let researcherStep = 0;
  const model: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (!isResearcher(req)) {
        const first = !JSON.stringify(req.history).includes('still running');
        yield { type: 'tokens', tokens: CALLER_TOKENS };
        if (first) {
          yield {
            type: 'tool',
            tool: { name: 'ask_researcher', arguments: { text: 'q' }, callId: 'call_0' },
          };
          return;
        }
        yield { type: 'text', text: 'Looking into it.' };
        return;
      }
      await release.promise;
      researcherStep += 1;
      yield { type: 'tokens', tokens: RESEARCHER_TOKENS };
      if (researcherStep === 1) {
        yield { type: 'tool', tool: { name: 'lookup', arguments: {}, callId: 'child' } };
        return;
      }
      yield { type: 'text', text: 'found' };
    },
  };
  for await (const event of runScopedTurn(
    scope,
    {
      profile: CALLER,
      input: { text: 'Go' },
      execution,
      background: {
        detached: (handle) => handles.push(handle),
        event: (event) => {
          late.push(event);
        },
      },
    },
    model,
  )) {
    events.push(event);
  }
  assertEquals(toolPhases(events, 'background').length, 1);
  assertEquals(toolPhases(events, 'complete').length, 0);
  release.resolve();
  await handles[0]?.done;
  assertEquals(handles.length, 1);
  const [complete] = toolPhases(late, 'complete').filter((t) => t.name === 'ask_researcher');
  assertEquals(complete?.phase === 'complete' ? complete.tokens?.total : undefined, 90);
});

Deno.test('a stopped agent tool settles with the tokens its agent had spent', async () => {
  const scope = scopeWith({ background: 'always' }, ['lookup']);
  const handles: ToolBackgroundHandle[] = [];
  const late: TurnEvent[] = [];
  const spent = Promise.withResolvers<void>();
  let researcherStep = 0;
  const model: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (!isResearcher(req)) {
        if (JSON.stringify(req.history).includes('still running')) {
          yield { type: 'text', text: 'Looking into it.' };
          return;
        }
        yield {
          type: 'tool',
          tool: { name: 'ask_researcher', arguments: { text: 'q' }, callId: 'call_0' },
        };
        return;
      }
      researcherStep += 1;
      if (researcherStep === 1) {
        yield { type: 'tokens', tokens: RESEARCHER_TOKENS };
        yield { type: 'tool', tool: { name: 'lookup', arguments: {}, callId: 'child' } };
        return;
      }
      spent.resolve();
      await new Promise<void>((resolve) => {
        req.signal?.addEventListener('abort', () => resolve(), { once: true });
      });
      throw req.signal?.reason ?? new DOMException('stopped', 'AbortError');
    },
  };
  for await (const _ of runScopedTurn(
    scope,
    {
      profile: CALLER,
      input: { text: 'Go' },
      execution: createMemoryToolExecution(),
      background: {
        detached: (handle) => handles.push(handle),
        event: (event) => {
          late.push(event);
        },
      },
    },
    model,
  )) {
    // why: The turn ends at the reply; the agent keeps running.
  }
  await spent.promise;
  handles[0]?.stop('stopped');
  await handles[0]?.done;
  const [failed] = toolPhases(late, 'error').filter((t) => t.name === 'ask_researcher');
  assertEquals(failed?.phase === 'error' ? failed.failure.code : undefined, 'stopped');
  assertEquals(
    failed?.phase === 'error' ? failed.tokens?.total : undefined,
    RESEARCHER_TOKENS.total,
  );
});

Deno.test('an agent tool whose result is too large keeps the tokens its agent spent', async () => {
  const scope = scopeWith({ background: 'always' });
  const handles: ToolBackgroundHandle[] = [];
  const late: TurnEvent[] = [];
  const model: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (isResearcher(req)) {
        yield { type: 'tokens', tokens: RESEARCHER_TOKENS };
        yield { type: 'text', text: 'x'.repeat(2000) };
        return;
      }
      if (JSON.stringify(req.history).includes('still running')) {
        yield { type: 'text', text: 'Looking into it.' };
        return;
      }
      yield {
        type: 'tool',
        tool: { name: 'ask_researcher', arguments: { text: 'q' }, callId: 'call_0' },
      };
    },
  };
  for await (const _ of runScopedTurn(
    scope,
    {
      profile: CALLER,
      input: { text: 'Go' },
      execution: { ...createMemoryToolExecution(), maxOutcomeBytes: 1200 },
      background: {
        detached: (handle) => handles.push(handle),
        event: (event) => {
          late.push(event);
        },
      },
    },
    model,
  )) {
    // why: The turn ends at the reply; the agent keeps running.
  }
  await handles[0]?.done;
  const [failed] = toolPhases(late, 'error').filter((t) => t.name === 'ask_researcher');
  assertEquals(failed?.phase === 'error' ? failed.failure.code : undefined, 'result_too_large');
  assertEquals(
    failed?.phase === 'error' ? failed.tokens?.total : undefined,
    RESEARCHER_TOKENS.total,
  );
});

/** A scope where the caller reads its agent tool under `detect`, and the researcher reads nothing. */
function guardedScope(detect: DetectSpec): KernelScope {
  const scope = createKernelScope();
  scope.profiles.register({
    ...textProfile(RESEARCHER, RESEARCHER_SYSTEM, []),
    guardrails: { detect: 'ignore' },
  });
  scope.tools.register(agentTool());
  scope.profiles.register({
    ...textProfile(CALLER, 'You help.', ['ask_researcher']),
    guardrails: { detect },
  });
  return scope;
}

/** The researcher's model sends `reply`, or fails with it as its error text. */
function researcherSays(reply: string, seen: string[] = [], fails = false): TurnModel {
  return {
    async *complete(req) {
      await Promise.resolve();
      seen.push(inputText(req));
      if (fails) {
        yield { type: 'error', errorKind: 'failed', error: reply };
        return;
      }
      yield { type: 'text', text: reply };
    },
  };
}

async function invokeGuarded(scope: KernelScope, text: string, provider: TurnModel) {
  const events: TurnEvent[] = [];
  for await (const event of scope.invokeTool({
    profile: CALLER,
    name: 'ask_researcher',
    input: { text },
    provider: fixtureHostOptions(provider),
  })) {
    events.push(event);
  }
  return events;
}

function guardrailAt(events: TurnEvent[], boundary: string) {
  return events.flatMap((e) =>
    e.type === 'guardrail' && e.guardrail.boundary === boundary ? [e.guardrail] : [],
  );
}

Deno.test('a call to an agent tool is read at tool_arguments_agent; a blocked one never reaches the agent', async () => {
  const seen: string[] = [];
  const events = await invokeGuarded(
    guardedScope({ credentials: { at: { tool_arguments_agent: 'block' } } }),
    `key ${TEST_OPENAI_KEY}`,
    researcherSays('fine', seen),
  );
  assertEquals(seen, []);
  const [error] = toolPhases(events, 'error');
  assertEquals((error as { failure: { code: string } }).failure.code, 'arguments_blocked');
  const [event] = guardrailAt(events, 'tool_arguments_agent');
  assertEquals([event?.action, event?.hits[0]?.rule], ['block', 'detect.credentials']);
});

Deno.test("the called agent's reply is read at tool_output_agent before the caller reads it", async () => {
  const events = await invokeGuarded(
    guardedScope({ credentials: { at: { tool_output_agent: 'block' } } }),
    'question',
    researcherSays(`found ${TEST_OPENAI_KEY}`),
  );
  const [error] = toolPhases(events, 'error');
  assertEquals((error as { failure: { code: string } }).failure.code, 'output_blocked');
  const [event] = guardrailAt(events, 'tool_output_agent');
  assertEquals([event?.action, event?.hits[0]?.rule], ['block', 'detect.credentials']);
});

Deno.test("an agent tool's failure message is read at tool_failure_agent", async () => {
  const events = await invokeGuarded(
    guardedScope({ credentials: { at: { tool_failure_agent: 'block' } } }),
    'question',
    researcherSays(`upstream said ${TEST_OPENAI_KEY}`, [], true),
  );
  const [event] = guardrailAt(events, 'tool_failure_agent');
  assertEquals([event?.action, event?.hits[0]?.rule], ['block', 'detect.credentials']);
});

Deno.test("what an agent tool's call shows the person is read at tool_shown_agent", async () => {
  const events = await invokeGuarded(
    guardedScope({ credentials: { at: { tool_shown_agent: 'block' } } }),
    'question',
    researcherSays(`found ${TEST_OPENAI_KEY}`),
  );
  const [complete] = toolPhases(events, 'complete');
  assertEquals((complete as { output: unknown }).output, labelText('detect.shown_blocked', {}));
  const [event] = guardrailAt(events, 'tool_shown_agent');
  assertEquals([event?.action, event?.hits[0]?.rule], ['block', 'detect.credentials']);
});

Deno.test("a crash inside a detached agent's turn reaches the host's background service", async () => {
  const scope = scopeWith({ background: 'always' }, ['lookup']);
  const memory = createMemoryToolExecution();
  let begins = 0;
  const execution = {
    ...memory,
    begin: (...args: Parameters<typeof memory.begin>) => {
      begins += 1;
      if (begins > 1) throw new Error('child store down');
      return memory.begin(...args);
    },
  };
  const handles: ToolBackgroundHandle[] = [];
  const late: TurnEvent[] = [];
  let researcherStep = 0;
  const model: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (!isResearcher(req)) {
        yield { type: 'tokens', tokens: CALLER_TOKENS };
        if (!JSON.stringify(req.history).includes('still running')) {
          yield {
            type: 'tool',
            tool: { name: 'ask_researcher', arguments: { text: 'q' }, callId: 'call_0' },
          };
          return;
        }
        yield { type: 'text', text: 'Looking into it.' };
        return;
      }
      researcherStep += 1;
      yield { type: 'tokens', tokens: RESEARCHER_TOKENS };
      if (researcherStep === 1) {
        yield { type: 'tool', tool: { name: 'lookup', arguments: {}, callId: 'child' } };
        return;
      }
      yield { type: 'text', text: 'found' };
    },
  };
  const background = {
    detached: (handle: ToolBackgroundHandle) => handles.push(handle),
    event: (event: TurnEvent) => {
      late.push(event);
    },
  };
  await Array.fromAsync(
    runScopedTurn(scope, { profile: CALLER, input: { text: 'Go' }, execution, background }, model),
  );
  await handles[0]?.done;
  const crashes = late.flatMap((e) =>
    e.type === 'hook_failed' ? [[e.hook, e.errorInternal]] : [],
  );
  assertEquals(crashes, [['execution', 'child store down']]);
});
