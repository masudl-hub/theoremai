import { runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { TheoremError } from '../../src/guardrails/error.ts';
import { labelText } from '../../src/guardrails/labels.ts';
import {
  getProfile,
  projectProfile,
  registerProfile,
  resolveTurn,
} from '../../src/kernel/default-scope.ts';
import {
  assertEquals,
  assertRejects,
  assertStringIncludes,
  assertThrows,
} from '../../src/kernel/engine/assert.ts';
import { synthesizeRepairPrompt } from '../../src/kernel/engine/repair.ts';
import {
  clampThinkingLevel,
  clampThinkingLevelForApiId,
  modelEntryByApiId,
} from '../../src/kernel/registry/catalog.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { requireModelProfile } from '../../src/kernel/registry/resolve.ts';
import type {
  ModelRequest,
  ProfileId,
  ToolId,
  TurnEvent,
  TurnModel,
  TurnRequest,
} from '../../src/kernel/types.ts';
import { contentOf } from '../../src/observability/trace-record.ts';
import type { TraceAttributes } from '../../src/observability/trace-span.ts';
import { blockNaming, TERM_HINT } from '../fixtures/detect.ts';
import {
  eventsOf,
  failureOf,
  finalStop,
  firstOf,
  gateOf,
  lastOf,
  lastTool,
  outputOf,
  rawCallsOf,
} from '../fixtures/events.ts';
import { geminiModels, HOST_BINDINGS } from '../fixtures/models.ts';
import { eventTypesByReply, replyText, structuredDraftText } from '../fixtures/reply.ts';
import { invokeRegisteredTool, withProfileTools } from '../fixtures/test-tools.ts';
import { catalogedSink, catalogGate } from '../fixtures/trace-catalog.ts';

Deno.test('runner internal helper branches: loaders, tool findings, step ceilings, and fallback handlers', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'dynamic_runner_bot',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['stub_tool'] },
      inputs: { text: true },
      outputs: { structured: null },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'loader_runner_bot',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: ['record_lookup'] },
      inputs: { text: true },
      outputs: { structured: null },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  const mockDeferredProvider: TurnModel = {
    complete: () => {
      return (async function* () {
        yield {
          type: 'tool',
          tool: { name: 'record_lookup', arguments: { q: 'test' }, callId: 'call_record_lookup' },
        };
        yield { type: 'text', text: 'done' };
        yield { type: 'done', stop: { kind: 'tool' } };
      })();
    },
  };
  const deferredEvents: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'loader_runner_bot',
      input: { text: 'lookup without loader' },
    },
    mockDeferredProvider,
  )) {
    deferredEvents.push(ev);
  }
  const deferredTool = lastTool(deferredEvents, 'record_lookup');
  assertEquals(deferredTool?.phase, 'error');
  assertStringIncludes(failureOf(deferredTool)?.message ?? '', 'not visible');
  const noHandlerReq: TurnRequest = {
    profile: 'dynamic_runner_bot',
    input: { text: 'run stub' },
  };
  let callCount = 0;
  const noHandlerProvider: TurnModel = {
    complete: () => {
      return (async function* () {
        callCount++;
        if (callCount === 1) {
          yield {
            type: 'tool',
            tool: { name: 'stub_tool', arguments: { value: 123 }, callId: 'call_stub_tool' },
          };
        } else {
          yield { type: 'text', text: 'finished' };
        }
      })();
    },
  };
  const stubEvents: TurnEvent[] = [];
  for await (const ev of runTurn(noHandlerReq, noHandlerProvider)) {
    stubEvents.push(ev);
  }
  assertEquals(replyText(stubEvents), 'finished');
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'existing_tool_bot',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      tools: { allow: ['existing_tool'] },
      inputs: { text: true },
      outputs: { structured: null },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  const updateReq: TurnRequest = {
    profile: 'existing_tool_bot',
    input: { text: 'run existing' },
  };
  const updateProvider: TurnModel = {
    complete: () => {
      return (async function* () {
        yield {
          type: 'tool',
          tool: { name: 'existing_tool', arguments: {}, callId: 'call_existing_tool' },
        };
        yield { type: 'text', text: 'updated' };
        yield { type: 'done', stop: { kind: 'tool' } };
      })();
    },
  };
  for await (const _ev of runTurn(updateReq, updateProvider)) {
    // drain
  }
});
Deno.test('runTurn emits one final done when provider also emits done', async () => {
  const provider: TurnModel = {
    complete: () => {
      return (async function* () {
        yield { type: 'text', text: 'single terminal event' };
        yield { type: 'tokens', tokens: { input: 1, output: 1, total: 2 } };
        yield { type: 'done', stop: { kind: 'completed' } };
      })();
    },
  };
  const events: TurnEvent[] = [];
  for await (const ev of runTurn({ profile: 'chat', input: { text: 'ping' } }, provider)) {
    events.push(ev);
  }
  assertEquals(eventsOf(events, 'done').length, 1);
  assertDoneThenPostTurn(events);
});
/** Text turns end with terminal `done` then observe-only `post_turn`. */
function assertDoneThenPostTurn(events: TurnEvent[]): void {
  assertEquals(eventsOf(events, 'done').length, 1);
  const doneIdx = events.findLastIndex((e) => e.type === 'done');
  assertEquals(doneIdx >= 0, true);
  const after = events.slice(doneIdx + 1);
  assertEquals(after.length > 0, true);
  assertEquals(
    after.every((e) => e.type === 'stage' && e.stage === 'post_turn'),
    true,
  );
}
async function* fakeComplete(req: ModelRequest): AsyncGenerator<TurnEvent> {
  await Promise.resolve();
  yield { type: 'text', text: `${req.model}:${req.thinking}` };
  if (req.structured) {
    yield { type: 'structured', structured: { schema: req.structured } };
  }
  if (req.image) {
    yield {
      type: 'media',
      media: { mimeType: req.image.mimeType ?? 'image/png', data: 'vinyl-bytes' },
    };
  }
}
const fake: TurnModel = { complete: fakeComplete };
const LONG_FLASH = 40000;
function withTools(id: ProfileId, extra: ToolId[]) {
  const profile = getProfile(id);
  if (
    profile.type === 'speech' ||
    profile.type === 'transcription' ||
    profile.type === 'decision' ||
    profile.type === 'embedding'
  ) {
    throw new Error(`withTools: profile '${id}' does not support tools`);
  }
  return withProfileTools(profile, extra);
}
Deno.test('every profile is oneshot', () => {
  const ids: ProfileId[] = ['chat', 'pinned', 'formatter', 'selector', 'image'];
  for (const id of ids) {
    assertEquals(requireModelProfile(getProfile(id), 'test').maxSteps, 1);
  }
});
Deno.test('runTurn accepts an omitted input object', async () => {
  registerProfile({
    type: 'text',
    identity: { handle: 'test', system: 'test' },
    tools: { allow: [] },
    inputs: { text: true },
    id: 'no_input_bot',
    ...geminiModels('gemini35FlashLite'),
  });
  const provider: TurnModel = {
    async *complete() {
      await Promise.resolve();
      yield { type: 'text', text: 'empty input ok' };
    },
  };
  const events = await Array.fromAsync(runTurn({ profile: 'no_input_bot' }, provider));
  assertEquals(replyText(events), 'empty input ok');
  assertDoneThenPostTurn(events);
});
Deno.test('flash lite thinking off is minimal', () => {
  const { generation } = resolveTurn({
    profile: 'chat',
    effort: 'normal',
    input: { text: 'hi' },
  });
  assertEquals(generation.model, 'gemini35FlashLite');
  assertEquals(generation.thinking, 'minimal');
  assertEquals(generation.summaries, 'auto');
  assertEquals(HOST_BINDINGS.gemini35FlashLite.efforts?.normal, 'minimal');
});
Deno.test('thinking level shapes differ by model family', () => {
  assertEquals(Object.values(HOST_BINDINGS.gemini31FlashLite.efforts ?? {}), [
    'minimal',
    'low',
    'medium',
    'high',
  ]);
  assertEquals(Object.values(HOST_BINDINGS.gemini35FlashLite.efforts ?? {}), [
    'minimal',
    'low',
    'medium',
    'high',
  ]);
  assertEquals(Object.values(HOST_BINDINGS.gemini31ProPreview.efforts ?? {}), [
    'low',
    'medium',
    'high',
  ]);
  assertEquals(Object.values(HOST_BINDINGS.gemini31FlashLiteImage.efforts ?? {}), [
    'minimal',
    'high',
  ]);
  assertEquals(HOST_BINDINGS.gemini31ProPreview.efforts?.normal, 'low');
  assertEquals(clampThinkingLevel(HOST_BINDINGS.gemini31ProPreview, 'minimal'), 'low');
  assertEquals(clampThinkingLevel(HOST_BINDINGS.gemini31FlashLite, 'minimal'), 'minimal');
  assertEquals(
    modelEntryByApiId(HOST_BINDINGS, 'gemini-3.5-flash-lite')?.apiId,
    'gemini-3.5-flash-lite',
  );
  assertEquals(
    clampThinkingLevelForApiId(HOST_BINDINGS, 'gemini-3.1-pro-preview', 'minimal'),
    'low',
  );
  assertEquals(modelEntryByApiId(HOST_BINDINGS, 'unknown-model-api-id'), undefined);
});
Deno.test('flash lite thinking on is high', () => {
  const { generation } = resolveTurn({
    profile: 'chat',
    effort: 'high',
    input: { text: 'hi' },
  });
  assertEquals(generation.thinking, 'high');
  assertEquals(generation.summaries, 'auto');
});
Deno.test('pinned profile uses fixed thinking without a control', () => {
  const { generation } = resolveTurn({ profile: 'pinned', input: {} });
  assertEquals(generation.thinking, 'low');
  assertEquals(projectProfile('pinned').models.gemini35FlashLite.allowEffortSelect, false);
});
Deno.test('selectable profile picks model and pinned thinking', () => {
  const fast = resolveTurn({
    profile: 'selector',
    model: 'gemini35FlashLite',
    input: { text: 'x' },
  });
  assertEquals(fast.generation.model, 'gemini35FlashLite');
  assertEquals(fast.generation.thinking, 'low');
  assertEquals(fast.generation.maxOutputTokens, LONG_FLASH);
  const smart = resolveTurn({
    profile: 'selector',
    model: 'gemini31ProPreview',
    input: { text: 'x' },
  });
  assertEquals(smart.generation.model, 'gemini31ProPreview');
  assertEquals(smart.generation.thinking, 'high');
});
Deno.test('model builtInTools drops maps when search is listed beside it', () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'mutex_grounding',
      models: {
        gemini35FlashLite: {
          ...requireModelProfile(getProfile('chat'), 'test').models.gemini35FlashLite,
          builtInTools: ['googleSearch', 'googleMaps'],
        },
      },
      maxSteps: 1,
      tools: { allow: [] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  const { generation } = resolveTurn({
    profile: 'mutex_grounding',
    input: { text: 'x' },
  });
  assertEquals(generation.builtins, ['googleSearch']);
});
Deno.test('model builtInTools ceiling blocks unlisted builtins', () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'ceiling_grounding',
      models: {
        gemini35FlashLite: {
          ...requireModelProfile(getProfile('chat'), 'test').models.gemini35FlashLite,
          builtInTools: ['googleSearch', 'urlContext'],
        },
      },
      maxSteps: 1,
      tools: { allow: [] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  const { generation } = resolveTurn({
    profile: 'ceiling_grounding',
    input: { text: 'x' },
  });
  assertEquals(generation.builtins, ['googleSearch', 'urlContext']);
});
Deno.test('allow puts T0 custom tools on the wire; builtins follow the model', () => {
  const idle = resolveTurn({ profile: 'chat', input: { text: 'x' } });
  assertEquals(idle.generation.builtins, []);
  assertEquals(idle.generation.tools.visible, []);
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'search_on_model',
      models: {
        gemini35FlashLite: {
          ...requireModelProfile(getProfile('chat'), 'test').models.gemini35FlashLite,
          builtInTools: ['googleSearch'],
        },
      },
      maxSteps: 1,
      tools: { allow: ['ask_user_question'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 10 } },
    }),
  );
  const search = resolveTurn({
    profile: 'search_on_model',
    input: { text: 'x' },
  });
  assertEquals(search.generation.builtins, ['googleSearch']);
  assertEquals(search.generation.tools.visible.includes('ask_user_question'), true);
});
Deno.test('language option picks structured schema', () => {
  const html = resolveTurn({
    profile: 'formatter',
    input: { text: 'x', options: { language: 'html' } },
  });
  assertEquals(html.generation.structured?.id, 'htmlTurn');
  const tsx = resolveTurn({
    profile: 'formatter',
    input: { text: 'x', options: { language: 'tsx' } },
  });
  assertEquals(tsx.generation.structured?.id, 'tsxTurn');
});
Deno.test('a turn passes only declared options, set to a declared choice', () => {
  assertThrows(
    () => resolveTurn({ profile: 'formatter', input: { text: 'x', options: { language: 'py' } } }),
    TheoremError,
    "Profile formatter: option 'language' takes html, tsx, not 'py'",
  );
  assertThrows(
    () => resolveTurn({ profile: 'formatter', input: { text: 'x', options: { tone: 'dry' } } }),
    TheoremError,
    "Profile formatter has no option 'tone' on inputs.options",
  );
  assertThrows(
    () => resolveTurn({ profile: 'formatter', input: { text: 'x', options: { toString: 'x' } } }),
    TheoremError,
    "Profile formatter has no option 'toString' on inputs.options",
  );
  // A profile that declares no slots takes none.
  assertThrows(
    () => resolveTurn({ profile: 'chat', input: { text: 'x', options: { language: 'html' } } }),
    TheoremError,
    "Profile chat has no option 'language' on inputs.options",
  );
});
Deno.test('disallowed tool cannot run', async () => {
  const events = await invokeRegisteredTool({
    profile: 'pinned',
    name: 'ask_user_question',
    input: { title: 'q', questions: [{ id: 'q', kind: 'textarea', label: 'q' }] },
  });
  assertEquals(lastTool(events, 'ask_user_question')?.phase, 'error');
});
Deno.test('ask_user_question completes with awaiting when allowed', async () => {
  registerProfile({
    ...withTools('chat', ['ask_user_question']),
    id: 'ask_user_bot',
  });
  const events = await invokeRegisteredTool({
    profile: 'ask_user_bot',
    name: 'ask_user_question',
    input: { title: 'q', questions: [{ id: 'q', kind: 'textarea', label: 'q' }] },
  });
  const toolEv = lastTool(events, 'ask_user_question');
  assertEquals(toolEv?.phase, 'complete');
  assertEquals(
    (
      outputOf(toolEv) as {
        status?: string;
      }
    )?.status,
    'awaiting_user_input',
  );
  assertEquals(finalStop(events)?.kind, 'completed');
});
Deno.test('invokeTool ask_user_question is denied until allowed', async () => {
  const events = await invokeRegisteredTool({
    profile: 'pinned',
    name: 'ask_user_question',
    input: { title: 'q', questions: [{ id: 'q', kind: 'textarea', label: 'q' }] },
  });
  const toolEv = lastTool(events, 'ask_user_question');
  assertEquals(toolEv?.phase, 'error');
  assertEquals(failureOf(toolEv)?.code, 'not_allowed');
  assertEquals(failureOf(toolEv)?.kind, 'blocked');
});
Deno.test('runTurn oneshot yields structured_draft structured done', async () => {
  const events = await Array.fromAsync(runTurn({ profile: 'chat', input: { text: 'flow' } }, fake));
  const types = events.map((e) => e.type);
  assertEquals(types.includes('stage'), true);
  assertEquals(
    eventTypesByReply(events).filter((t) => t !== 'stage'),
    // The structured output waits for the reply's verdict: `reply_structured` is read for leaks.
    ['structured_draft', 'tokens', 'structured', 'done'],
  );
  assertEquals(
    eventsOf(events, 'stage').map((e) => e.stage),
    ['pre_turn', 'before_end', 'post_turn'],
  );
});
Deno.test('projection lists only allowed tools', () => {
  const ui = projectProfile('formatter');
  assertEquals(
    ui.tools.map((t) => t.name),
    [],
  );
  assertEquals(projectProfile('formatter').models.gemini35FlashLite.allowEffortSelect, true);
  assertEquals(ui.inputs?.voice, undefined);
});
Deno.test('unknown profile model is rejected', () => {
  assertThrows(
    () =>
      resolveTurn({
        profile: 'selector',
        model: 'nonexistent',
        input: { text: 'x' },
      }),
    TheoremError,
  );
});
Deno.test('ask_user_question validates its card', async () => {
  registerProfile({ ...withTools('chat', ['ask_user_question']), id: 'ask_user_validate_bot' });
  const badKind = await invokeRegisteredTool({
    profile: 'ask_user_validate_bot',
    name: 'ask_user_question',
    input: { title: 'q', questions: [{ id: 'q', kind: 'nope', label: 'q' }] },
  });
  assertEquals(lastOf(badKind, 'tool')?.tool?.phase, 'error');
  const badPrompt = await invokeRegisteredTool({
    profile: 'ask_user_validate_bot',
    name: 'ask_user_question',
    input: { title: '  ', questions: [{ id: 'q', kind: 'textarea', label: 'q' }] },
  });
  assertEquals(lastOf(badPrompt, 'tool')?.tool?.phase, 'error');
});
Deno.test('unregistered custom tools fail at execution', async () => {
  registerProfile({ ...withTools('chat', ['host_tool']), id: 'host_tool_bot' });
  const events = await invokeRegisteredTool({
    profile: 'host_tool_bot',
    name: 'host_tool',
    input: { n: 1 },
  });
  const toolEv = lastTool(events, 'host_tool');
  assertEquals(toolEv?.phase, 'error');
  assertStringIncludes(failureOf(toolEv)?.message ?? '', 'not registered');
});
Deno.test('provider tool call is dispatched', async () => {
  async function* complete(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    yield {
      type: 'tool',
      tool: {
        name: 'ask_user_question',
        arguments: { title: 'q', questions: [{ id: 'q', kind: 'textarea', label: 'q' }] },
        callId: 'call_ask_user',
      },
    };
  }
  const provider: TurnModel = { complete };
  const events = await Array.fromAsync(
    runTurn({ profile: 'chat', input: { text: 'flow' } }, provider),
  );
  assertEquals(
    events.some(
      (e) => e.type === 'tool' && e.tool.name === 'ask_user_question' && e.tool?.phase === 'error',
    ),
    true,
  );
  assertDoneThenPostTurn(events);
});
Deno.test('empty text input still runs', async () => {
  const events = await Array.fromAsync(runTurn({ profile: 'chat', input: {} }, fake));
  assertEquals(
    events.some((e) => e.type === 'done'),
    true,
  );
});
Deno.test('chat voice audio becomes an audio interaction part', () => {
  const { generation } = resolveTurn({
    profile: 'chat',
    input: {
      text: 'hi',
      voice: [{ mimeType: 'audio/webm;codecs=opus', data: 'dGVzdA==' }],
    },
  });
  const audio = generation.input.find((part) => part.type === 'audio');
  assertEquals(audio?.type, 'audio');
  if (audio?.type === 'audio') {
    assertEquals(audio.mimeType, 'audio/webm');
  }
});
Deno.test('chat pdf attachment becomes a document part', () => {
  const { generation } = resolveTurn({
    profile: 'chat',
    input: {
      text: 'hi',
      attachments: [{ mimeType: 'application/pdf', data: 'dGVzdA==' }],
    },
  });
  const doc = generation.input.find((part) => part.type === 'document');
  assertEquals(doc?.type, 'document');
});
Deno.test('chat rejects video because the profile does not allow it', () => {
  assertThrows(
    () =>
      resolveTurn({
        profile: 'chat',
        input: {
          text: 'hi',
          attachments: [{ mimeType: 'video/mp4', data: 'dGVzdA==' }],
        },
      }),
    TheoremError,
  );
});
Deno.test('chat rejects audio on the attachments channel', () => {
  assertThrows(
    () =>
      resolveTurn({
        profile: 'chat',
        input: {
          text: 'hi',
          attachments: [{ mimeType: 'audio/webm', data: 'dGVzdA==' }],
        },
      }),
    TheoremError,
  );
});
Deno.test('pinned does not accept voice', () => {
  assertThrows(
    () =>
      resolveTurn({
        profile: 'pinned',
        input: { voice: [{ mimeType: 'audio/webm', data: 'dGVzdA==' }] },
      }),
    TheoremError,
  );
});
Deno.test('synthesizeRepairPrompt scopes history to last 2 exchanges and includes rejection/output', () => {
  const prompt = synthesizeRepairPrompt({
    profile: getProfile('chat'),
    repair: {
      previousOutput: 'The answer leaked internal_marker.',
      rejection: 'Remove internal_marker from user-visible prose.',
      guidance: 'Rewrite as safe user-facing text.',
    },
    history: [
      { role: 'user', content: 'msg 1' },
      { role: 'assistant', content: 'reply 1' },
      { role: 'user', content: 'msg 2' },
      { role: 'assistant', content: 'reply 2' },
      { role: 'user', content: 'msg 3' },
      { role: 'assistant', content: 'reply 3' },
    ],
  });
  assertEquals(prompt.includes('msg 1'), false);
  assertEquals(prompt.includes('msg 2'), true);
  assertEquals(prompt.includes('reply 3'), true);
  assertEquals(prompt.includes('The answer leaked internal_marker.'), true);
  assertEquals(prompt.includes('Remove internal_marker from user-visible prose.'), true);
  assertEquals(prompt.includes('Rewrite as safe user-facing text.'), true);
});
Deno.test('runTurn executes profile validation and auto-corrects', async () => {
  registerProfile({
    type: 'text',
    id: 'validatedProfile',
    identity: { handle: 'validated' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: 'validTurn',
      validation: {
        fields: {
          code: (code: unknown) => {
            if (code === 'good') return { isValid: true };
            return { isValid: false, error: 'code must be good' };
          },
        },
        maxRetries: 1,
      },
    },
    guardrails: { quota: { perDay: 10 } },
    labels: { 'repair.default_guidance': 'emit good code' },
  });
  let callCount = 0;
  async function* mockRepairComplete(req: ModelRequest): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    callCount++;
    if (callCount === 1) {
      yield { type: 'structured', structured: { code: 'bad' } };
    } else {
      // The repair is the next user message after the question; nothing is re-sent as input.
      assertEquals(req.input, []);
      assertEquals(
        req.history?.map((m) => m.role),
        ['user', 'user'],
      );
      assertStringIncludes(String(req.history?.[0]?.content), 'make code');
      assertStringIncludes(String(req.history?.[1]?.content), 'code must be good');
      assertStringIncludes(String(req.history?.[1]?.content), 'emit good code');
      yield { type: 'structured', structured: { code: 'good' } };
    }
  }
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'validatedProfile', input: { text: 'make code' } },
      { complete: mockRepairComplete },
    ),
  );
  assertEquals(callCount, 2);
  assertEquals(eventsOf(events, 'structured').length, 1);
  assertEquals(firstOf(events, 'structured')?.structured, {
    code: 'good',
  });
  assertDoneThenPostTurn(events);
});
Deno.test('runTurn skips optional field validators when optional path is omitted', async () => {
  let codeValidatorCalls = 0;
  registerProfile({
    type: 'text',
    id: 'optionalArtifactProfile',
    identity: { handle: 'optionalArtifact' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: 'optionalCodeTurn',
      validation: {
        fields: {
          code: () => {
            codeValidatorCalls += 1;
            return { isValid: false, error: 'should not validate' };
          },
        },
        maxRetries: 3,
      },
    },
    guardrails: { quota: { perDay: 10 } },
  });
  let callCount = 0;
  async function* mockMessageOnly(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    callCount++;
    yield { type: 'structured', structured: { message: '2 + 2 is 4.' } };
  }
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'optionalArtifactProfile', input: { text: 'what is 2+2?' } },
      { complete: mockMessageOnly },
    ),
  );
  assertEquals(callCount, 1);
  assertEquals(codeValidatorCalls, 0);
  assertEquals(firstOf(events, 'structured')?.structured, {
    message: '2 + 2 is 4.',
  });
  assertDoneThenPostTurn(events);
});
Deno.test('runTurn streams thought and the JSON live while validation buffers structured', async () => {
  registerProfile({
    type: 'text',
    id: 'streamWhileValidate',
    identity: { handle: 'streamValidate' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: 'validTurn',
      validation: {
        fields: {
          code: () => ({ isValid: true }),
        },
        maxRetries: 0,
      },
    },
    guardrails: { quota: { perDay: 10 } },
  });
  async function* mockComplete(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    yield { type: 'thought', text: 'planning' };
    yield { type: 'text', text: '{"code":' };
    yield { type: 'structured', structured: { code: 'good' } };
    yield { type: 'tokens', tokens: { input: 1, output: 1, thinking: 0, total: 2 } };
  }
  const events = await Array.fromAsync(
    runTurn({ profile: 'streamWhileValidate', input: { text: 'go' } }, { complete: mockComplete }),
  );
  const types = events.map((e) => e.type);
  assertEquals(types.includes('thought'), true);
  assertEquals(types.includes('text'), false);
  assertEquals(types.includes('structured'), true);
  assertEquals(types.filter((t) => t === 'thought').length, 1);
  assertEquals(structuredDraftText(events), '{"code":');
  assertEquals(types.indexOf('thought') < types.indexOf('structured'), true);
  assertEquals(types.indexOf('structured_draft') < types.indexOf('structured'), true);
  assertDoneThenPostTurn(events);
});
Deno.test('buffered delivery keeps a rewritten attempt off the host, and out of retries sends the last as it is', async () => {
  const holdProfile = (id: string, maxRetries: number) =>
    registerProfile({
      type: 'text',
      id,
      identity: { handle: id },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      tools: { allow: [] },
      inputs: { text: true },
      outputs: {
        structured: 'validTurn',
        validation: {
          fields: {
            code: (code: unknown) =>
              code === 'good' ? { isValid: true } : { isValid: false, error: 'code must be good' },
          },
          maxRetries,
        },
        streaming: { mode: 'buffered' },
      },
      guardrails: { quota: { perDay: 10 } },
    });
  holdProfile('bufferedRetry', 1);
  holdProfile('bufferedSpent', 0);
  let callCount = 0;
  async function* mockComplete(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    callCount++;
    const code = callCount === 1 ? 'bad' : 'good';
    yield { type: 'thought', text: `try ${callCount}` };
    yield { type: 'text', text: `{"code":"${code}"}` };
    yield { type: 'structured', structured: { code } };
  }
  const retried = await Array.fromAsync(
    runTurn({ profile: 'bufferedRetry', input: { text: 'go' } }, { complete: mockComplete }),
  );
  assertEquals(callCount, 2);
  // why: Buffered, the `structured` event is the reply whole; its JSON is not sent again as text.
  assertEquals(replyText(retried), '');
  assertEquals(structuredDraftText(retried), '');
  assertEquals(
    eventsOf(retried, 'thought')
      .map((e) => e.text)
      .join(''),
    'try 1try 2',
  );
  assertEquals(
    eventsOf(retried, 'structured').map((e) => e.structured),
    [{ code: 'good' }],
  );
  const types = retried.map((e) => e.type);
  assertEquals(types.lastIndexOf('thought') < types.indexOf('structured'), true);
  assertDoneThenPostTurn(retried);
  callCount = 0;
  const spent = await Array.fromAsync(
    runTurn({ profile: 'bufferedSpent', input: { text: 'go' } }, { complete: mockComplete }),
  );
  assertEquals(callCount, 1);
  assertEquals(replyText(spent), '');
  assertEquals(
    eventsOf(spent, 'structured').map((e) => e.structured),
    [{ code: 'bad' }],
  );
  assertDoneThenPostTurn(spent);
});
Deno.test('streamed delivery shows a failed attempt, and out of retries the last goes out once', async () => {
  registerProfile({
    type: 'text',
    id: 'streamThenRetry',
    identity: { handle: 'streamThenRetry' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: 'validTurn',
      validation: {
        fields: { code: () => ({ isValid: false, error: 'never good' }) },
        maxRetries: 1,
      },
    },
    guardrails: { quota: { perDay: 10 } },
  });
  let callCount = 0;
  async function* mockComplete(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    callCount++;
    yield { type: 'text', text: `attempt ${callCount}. ` };
    yield { type: 'structured', structured: { code: `v${callCount}` } };
  }
  const events = await Array.fromAsync(
    runTurn({ profile: 'streamThenRetry', input: { text: 'go' } }, { complete: mockComplete }),
  );
  assertEquals(callCount, 2);
  assertEquals(structuredDraftText(events), 'attempt 1. attempt 2. ');
  assertEquals(
    eventsOf(events, 'structured').map((e) => e.structured),
    [{ code: 'v2' }],
  );
  assertDoneThenPostTurn(events);
});
Deno.test('runTurn retries when required field is missing', async () => {
  registerProfile({
    type: 'text',
    id: 'requiredMissingProfile',
    identity: { handle: 'requiredMissing' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: 'validTurn',
      validation: { maxRetries: 1 },
    },
    guardrails: { quota: { perDay: 10 } },
  });
  let callCount = 0;
  async function* mockComplete(req: ModelRequest): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    callCount++;
    if (callCount === 1) {
      yield { type: 'structured', structured: { message: 'no code yet' } };
      return;
    }
    assertEquals(req.input, []);
    assertStringIncludes(String(req.history?.at(-1)?.content), "required field 'code' is missing");
    yield { type: 'structured', structured: { code: 'good' } };
  }
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'requiredMissingProfile', input: { text: 'make code' } },
      { complete: mockComplete },
    ),
  );
  assertEquals(callCount, 2);
  assertEquals(firstOf(events, 'structured')?.structured, { code: 'good' });
});
function unparsedReplyProfile(id: string, maxRetries?: number): void {
  registerProfile({
    type: 'text',
    id,
    identity: { handle: id },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: 'validTurn',
      validation: maxRetries === undefined ? {} : { maxRetries },
    },
    turnBehaviour: { resumption: { autoContinue: ['length'] } },
    guardrails: { quota: { perDay: 10 } },
  });
}
Deno.test('a structured reply cut at length is sent back with why, and the retry answers', async () => {
  unparsedReplyProfile('cutOffProfile', 1);
  const repairs: string[] = [];
  async function* mockComplete(req: ModelRequest): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    if (repairs.length === 0) {
      repairs.push('');
      yield { type: 'text', text: '{"code": "go"  \n\n\n' };
      yield { type: 'done', stop: { kind: 'length' } };
      return;
    }
    repairs.push(String(req.history?.at(-1)?.content));
    yield { type: 'structured', structured: { code: 'good' } };
  }
  const events = await Array.fromAsync(
    runTurn({ profile: 'cutOffProfile', input: { text: 'make code' } }, { complete: mockComplete }),
  );
  assertEquals(repairs.length, 2);
  assertStringIncludes(repairs[1] ?? '', '{"code": "go"');
  assertStringIncludes(repairs[1] ?? '', 'cut off at the output limit before its JSON ended');
  assertStringIncludes(repairs[1] ?? '', labelText('repair.cut_off_guidance'));
  assertEquals(
    eventsOf(events, 'attempt').map((e) => e.reason),
    ['validation'],
  );
  assertEquals(firstOf(events, 'structured')?.structured, { code: 'good' });
  assertEquals(lastOf(events, 'done')?.stop?.kind, 'completed');
});
Deno.test('a structured reply that is not JSON is sent back with why, and the retry answers', async () => {
  unparsedReplyProfile('notJsonProfile', 1);
  const repairs: string[] = [];
  async function* mockComplete(req: ModelRequest): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    if (repairs.length === 0) {
      repairs.push('');
      yield { type: 'text', text: 'code: go' };
      yield {
        type: 'error',
        errorKind: 'bad_response',
        error: 'structured output was not valid JSON',
      };
      return;
    }
    repairs.push(String(req.history?.at(-1)?.content));
    yield { type: 'structured', structured: { code: 'good' } };
  }
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'notJsonProfile', input: { text: 'make code' } },
      { complete: mockComplete },
    ),
  );
  assertEquals(repairs.length, 2);
  assertStringIncludes(repairs[1] ?? '', 'code: go');
  assertStringIncludes(repairs[1] ?? '', 'The reply was not valid JSON.');
  assertEquals(eventsOf(events, 'error'), []);
  assertEquals(firstOf(events, 'structured')?.structured, { code: 'good' });
  assertEquals(lastOf(events, 'done')?.stop?.kind, 'completed');
});
Deno.test('a structured reply cut at length is repaired once when the profile resumes length, and cut again it fails', async () => {
  unparsedReplyProfile('cutOffNoRetryProfile');
  let calls = 0;
  async function* mockComplete(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    calls++;
    yield { type: 'text', text: '{"code": "go"  \n\n\n' };
    yield { type: 'done', stop: { kind: 'length' } };
  }
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'cutOffNoRetryProfile', input: { text: 'make code' } },
      { complete: mockComplete },
    ),
  );
  assertEquals(calls, 2);
  assertEquals(
    eventsOf(events, 'attempt').map((e) => e.reason),
    ['validation'],
  );
  assertEquals(eventsOf(events, 'structured'), []);
  assertEquals(
    eventsOf(events, 'error').map((e) => e.errorKind),
    ['bad_response'],
  );
  assertEquals(lastOf(events, 'done')?.stop?.kind, 'provider_error');
});
Deno.test('runTurn validates nested required under present optional object', async () => {
  let mermaidCalls = 0;
  registerProfile({
    type: 'text',
    id: 'nestedOptionalProfile',
    identity: { handle: 'nestedOptional' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: 'optionalCodeTurn',
      validation: {
        fields: {
          'diagram.mermaid': (source: unknown) => {
            mermaidCalls += 1;
            if (source === 'flowchart TD\nA --> B') return { isValid: true };
            return { isValid: false, error: 'bad mermaid' };
          },
        },
        maxRetries: 1,
      },
    },
    guardrails: { quota: { perDay: 10 } },
  });
  let callCount = 0;
  async function* mockComplete(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    callCount++;
    if (callCount === 1) {
      yield {
        type: 'structured',
        structured: { message: 'here', diagram: { mermaid: 'nope' } },
      };
      return;
    }
    yield {
      type: 'structured',
      structured: { message: 'here', diagram: { mermaid: 'flowchart TD\nA --> B' } },
    };
  }
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'nestedOptionalProfile', input: { text: 'draw' } },
      { complete: mockComplete },
    ),
  );
  assertEquals(callCount, 2);
  assertEquals(mermaidCalls >= 1, true);
  assertEquals(firstOf(events, 'structured')?.structured, {
    message: 'here',
    diagram: { mermaid: 'flowchart TD\nA --> B' },
  });
});
Deno.test('runTurn validation without structured schema throws', async () => {
  registerProfile({
    type: 'text',
    id: 'validationNoSchemaProfile',
    identity: { handle: 'validationNoSchema' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {
      structured: null,
      validation: { fields: {}, maxRetries: 0 },
    },
    guardrails: { quota: { perDay: 10 } },
  });
  async function* mockComplete(): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    yield { type: 'structured', structured: { message: 'x' } };
  }
  await assertRejects(
    async () => {
      await Array.fromAsync(
        runTurn(
          { profile: 'validationNoSchemaProfile', input: { text: 'x' } },
          { complete: mockComplete },
        ),
      );
    },
    TheoremError,
    'outputs.validation requires outputs.structured',
  );
});
Deno.test('runTurn passes host dynamic system prompt combined with canary', async () => {
  let receivedSystem = '';
  async function* captureSystem(req: ModelRequest): AsyncGenerator<TurnEvent> {
    await Promise.resolve();
    receivedSystem = req.system;
    yield { type: 'text', text: 'ok' };
  }
  await Array.fromAsync(
    runTurn(
      {
        profile: 'chat',
        system: '## HOST DYNAMIC CONTEXT\nUser has 4 records in Workspace.',
        input: { text: 'Hello' },
      },
      { complete: captureSystem },
    ),
  );
  assertEquals(receivedSystem.includes('## HOST DYNAMIC CONTEXT'), true);
  assertEquals(receivedSystem.includes('User has 4 records in Workspace.'), true);
  assertEquals(receivedSystem.includes('Your canary token is'), true);
});
Deno.test('runTurn executes autonomous multi-step tool loop when maxSteps > 1', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'multistep_bot',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      tools: { allow: ['get_record_status'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  let callCount = 0;
  const mockProvider: TurnModel = {
    async *complete() {
      callCount++;
      if (callCount === 1) {
        yield {
          type: 'tool',
          tool: {
            name: 'get_record_status',
            arguments: { recordId: 'record-1' },
            callId: 'call_123',
          },
        };
      } else {
        yield {
          type: 'text',
          text: 'The sofa is clean and needs a wipe in 2 days.',
        };
      }
    },
  };
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'multistep_bot',
      input: { text: 'How is my record?' },
    },
    mockProvider,
  )) {
    events.push(ev);
  }
  assertEquals(callCount, 1);
  const toolEv = lastTool(events, 'get_record_status');
  assertEquals(toolEv?.phase, 'complete');
  assertEquals(
    (
      outputOf(toolEv) as {
        finding?: string;
      }
    )?.finding,
    'Humidity is 45%, last aired 4 days ago.',
  );
});
Deno.test('runTurn autonomous loop re-calls provider until text emitted or step ceiling reached', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'host_assistant',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['fetch_sensor'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  let callCount = 0;
  const requestLog: ModelRequest[] = [];
  const mockProvider: TurnModel = {
    async *complete(req) {
      callCount++;
      requestLog.push(req);
      if (callCount === 1) {
        yield {
          type: 'tool',
          tool: {
            name: 'fetch_sensor',
            arguments: { sensor: 'room' },
            callId: 'call_sensor_1',
          },
        };
        yield {
          type: 'tokens',
          tokens: { input: 1, output: 0, total: 1 },
          interactionId: 'v1_sensor',
        };
      } else {
        yield {
          type: 'text',
          text: 'Room sensor reads 22% humidity.',
        };
      }
    },
  };
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'host_assistant',
      input: { text: 'Check room' },
    },
    mockProvider,
  )) {
    events.push(ev);
  }
  assertEquals(callCount, 2);
  assertEquals(
    events.some((e) => e.type === 'tool'),
    true,
  );
  assertEquals(replyText(events), 'Room sensor reads 22% humidity.');
  assertEquals(
    events.some((e) => e.type === 'done'),
    true,
  );
  const step2 = requestLog[1];
  const continuationText = String(
    step2?.history?.find((message) => message.role === 'tool')?.content,
  );
  assertStringIncludes(continuationText, 'Sensor raw value: 22%');
  assertEquals(
    step2?.history?.some((message) => message.tool_calls?.length),
    true,
  );
  assertEquals(step2?.input, []);
});
Deno.test('runTurn sends every Interactions function_result in one continuation', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'host_assistant_multi_fn',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['fetch_sensor', 'lookup_order'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  let callCount = 0;
  const requestLog: ModelRequest[] = [];
  const mockProvider: TurnModel = {
    async *complete(req) {
      callCount++;
      requestLog.push(req);
      if (callCount === 1) {
        yield {
          type: 'tool',
          tool: { name: 'fetch_sensor', arguments: { sensor: 'room' }, callId: 'call_a' },
        };
        yield {
          type: 'tool',
          tool: { name: 'lookup_order', arguments: { orderId: '9' }, callId: 'call_b' },
        };
        yield {
          type: 'tokens',
          tokens: { input: 1, output: 0, total: 1 },
          interactionId: 'v1_multi',
        };
      } else {
        yield { type: 'text', text: 'both tools returned' };
      }
    },
  };
  for await (const _ev of runTurn(
    {
      profile: 'host_assistant_multi_fn',
      input: { text: 'Check both' },
    },
    mockProvider,
  )) {
    // drain
  }
  assertEquals(callCount, 2);
  const continuation = requestLog[1]?.history?.filter((message) => message.role === 'tool') ?? [];
  assertEquals(continuation.length, 2);
  assertEquals(continuation[0]?.role, 'tool');
  assertStringIncludes(String(continuation[0]?.content), '22%');
  assertStringIncludes(String(continuation[1]?.content), 'shipped');
});
Deno.test('runTurn records the call and its result in history when the Interactions id is missing', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'host_assistant_history_fallback',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: ['fetch_sensor'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  let callCount = 0;
  const historyLog: import('../../src/kernel/types.ts').TurnHistoryMessage[][] = [];
  const mockProvider: TurnModel = {
    async *complete(req) {
      callCount++;
      historyLog.push([...(req.history ?? [])]);
      if (callCount === 1) {
        yield {
          type: 'tool',
          tool: { name: 'fetch_sensor', arguments: { sensor: 'room' }, callId: 'call_sensor_1' },
        };
      } else {
        yield { type: 'text', text: 'fallback ok' };
      }
    },
  };
  const events = await Array.fromAsync(
    runTurn(
      {
        profile: 'host_assistant_history_fallback',
        input: { text: 'Check room' },
      },
      mockProvider,
    ),
  );
  assertEquals(callCount, 2);
  const callId = rawCallsOf(events)[0]?.callId;
  assertEquals(typeof callId, 'string');
  // The question, then the call, then its result: never a result without its call.
  const step2History = historyLog[1] ?? [];
  assertEquals(
    step2History.map((m) => m.role),
    ['user', 'assistant', 'tool'],
  );
  assertStringIncludes(String(step2History[0]?.content), 'Check room');
  assertEquals(step2History[1]?.tool_calls?.[0]?.id, callId);
  assertEquals(step2History[2]?.tool_call_id, callId);
});
Deno.test('an Interactions binding that does not persist sends full history every step', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'host_assistant_unchained',
      models: {
        gemini35FlashLite: HOST_BINDINGS.gemini35FlashLite,
      },
      maxSteps: 3,
      tools: { allow: ['fetch_sensor'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  const requestLog: ModelRequest[] = [];
  const mockProvider: TurnModel = {
    async *complete(req) {
      requestLog.push(req);
      if (requestLog.length === 1) {
        yield {
          type: 'tool',
          tool: { name: 'fetch_sensor', arguments: { sensor: 'room' }, callId: 'call_unchained' },
        };
        // Google names the interaction even when it did not store it.
        yield {
          type: 'tokens',
          tokens: { input: 1, output: 0, total: 1 },
          interactionId: 'v1_unstored',
        };
      } else {
        yield { type: 'text', text: 'unchained ok' };
      }
    },
  };
  const events = await Array.fromAsync(
    runTurn(
      {
        profile: 'host_assistant_unchained',
        input: { text: 'Check room' },
        onStage: ({ stage }) =>
          stage === 'post_tool'
            ? { inject: [{ role: 'user', content: 'also check light' }] }
            : undefined,
      },
      mockProvider,
    ),
  );
  assertEquals(requestLog.length, 2);
  const callId = rawCallsOf(events)[0]?.callId;
  assertEquals(typeof callId, 'string');
  const step2History = requestLog[1]?.history ?? [];
  assertEquals(
    step2History.map((m) => m.role),
    ['user', 'assistant', 'tool', 'user'],
  );
  assertEquals(step2History[1]?.tool_calls?.[0]?.id, callId);
  assertEquals(step2History[2]?.tool_call_id, callId);
  assertEquals(step2History[3]?.content, 'also check light');
});
Deno.test('a step that makes parallel calls records them in one assistant message, then their results', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'host_assistant_parallel_unchained',
      models: {
        gemini35FlashLite: HOST_BINDINGS.gemini35FlashLite,
      },
      maxSteps: 3,
      tools: { allow: ['fetch_sensor'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  const requestLog: ModelRequest[] = [];
  const mockProvider: TurnModel = {
    async *complete(req) {
      requestLog.push(req);
      if (requestLog.length === 1) {
        // The step's signed reasoning rides on its first call only.
        yield { type: 'reasoning', data: { signature: 'sig' }, origin: { protocol: 'scripted' } };
        yield {
          type: 'tool',
          tool: { name: 'fetch_sensor', arguments: { sensor: 'room' }, callId: 'call_room' },
        };
        yield {
          type: 'tool',
          tool: { name: 'fetch_sensor', arguments: { sensor: 'light' }, callId: 'call_light' },
        };
      } else {
        yield { type: 'text', text: 'both read' };
      }
    },
  };
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'host_assistant_parallel_unchained', input: { text: 'Check both' } },
      mockProvider,
    ),
  );
  const calls = rawCallsOf(events);
  assertEquals(
    calls.map((call) => call.reasoning),
    [
      [
        {
          data: { signature: 'sig' },
          origin: { protocol: 'scripted', provider: 'scripted', apiId: 'gemini-3.5-flash-lite' },
        },
      ],
      undefined,
    ],
  );
  // Both calls came from one model response: they share its step id.
  assertEquals(typeof calls[0]?.stepId, 'string');
  assertEquals(calls[1]?.stepId, calls[0]?.stepId);
  assertEquals(
    calls.map((call) => call.stepCallCount),
    [2, 2],
  );
  const step2History = requestLog[1]?.history ?? [];
  assertEquals(
    step2History.map((m) => m.role),
    ['user', 'assistant', 'tool', 'tool'],
  );
  const [roomId, lightId] = calls.map((call) => call.callId);
  assertEquals(new Set([roomId, lightId]).size, 2);
  assertEquals(step2History[1]?.tool_calls, [
    {
      id: roomId,
      type: 'function',
      function: { name: 'fetch_sensor', arguments: '{"sensor":"room"}' },
    },
    {
      id: lightId,
      type: 'function',
      function: { name: 'fetch_sensor', arguments: '{"sensor":"light"}' },
    },
  ]);
  // The step's reasoning rides on the assistant message that made the calls, as the call carried it.
  assertEquals(step2History[1]?.reasoning, calls[0]?.reasoning);
  assertEquals(
    step2History.slice(2).map((m) => m.tool_call_id),
    [roomId, lightId],
  );
});
Deno.test('calls from different model responses carry different step ids', async () => {
  let step = 0;
  const mockProvider: TurnModel = {
    async *complete() {
      step += 1;
      if (step <= 2) {
        yield {
          type: 'tool',
          tool: { name: 'fetch_sensor', arguments: { sensor: 'room' }, callId: `call_${step}` },
        };
      } else {
        yield { type: 'text', text: 'done' };
      }
    },
  };
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'host_assistant_parallel_unchained', input: { text: 'Check twice' } },
      mockProvider,
    ),
  );
  const [first, second] = rawCallsOf(events);
  assertEquals(typeof first?.stepId, 'string');
  assertEquals(first?.stepId === second?.stepId, false);
  assertEquals([first?.stepCallCount, second?.stepCallCount], [1, 1]);
});
Deno.test('a profile that reads for no canary leak plants no canary and binds none', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: 'internal_eval_bot',
      ...geminiModels('gemini35FlashLite'),
      inputs: { text: true },
      guardrails: {
        quota: { perDay: 100 },
        detect: { canary_leak: 'ignore', prompt_leak: 'ignore' },
      },
    }),
  );
  let capturedSystem = '';
  const mockProvider: import('../../src/kernel/types.ts').TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      capturedSystem = req.system;
      yield { type: 'text', text: 'eval response' };
    },
  };
  const { generation } = resolveTurn({
    profile: 'internal_eval_bot',
    input: { text: 'hello' },
  });
  assertEquals(generation.canary, '');
  await Array.fromAsync(
    runTurn({ profile: 'internal_eval_bot', input: { text: 'hello' } }, mockProvider),
  );
  assertEquals(capturedSystem.includes('Your canary token is'), false);
});
Deno.test('inputs.text=false rejects text turns with TheoremError', () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: 'voice_only_bot',
      ...geminiModels('gemini35FlashLite'),
      inputs: {
        text: false,
        voice: { accept: ['audio/wav'] },
        maxFiles: 1,
        maxBytes: 10000,
        maxTurnBytes: 10000,
      },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  assertThrows(
    () =>
      resolveTurn({
        profile: 'voice_only_bot',
        input: { text: 'Should fail because text is disabled' },
      }),
    TheoremError,
  );
});
Deno.test('outputs.streaming.streamThoughts=false filters out thought events from SSE stream', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: 'quiet_bot',
      ...geminiModels('gemini35FlashLite'),
      inputs: { text: true },
      outputs: {
        streaming: { streamThoughts: false },
      },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  const mockProvider: import('../../src/kernel/types.ts').TurnModel = {
    async *complete() {
      await Promise.resolve();
      yield { type: 'thought', text: 'internal deep ' };
      yield { type: 'thought', text: 'thoughts...' };
      yield { type: 'text', text: 'final clean output' };
    },
  };
  const events: import('../../src/kernel/types.ts').TurnEvent[] = [];
  const records: import('../../src/observability/trace-record.ts').TraceRecord[] = [];
  const mockSink = catalogedSink(records);
  for await (const ev of runTurn(
    { profile: 'quiet_bot', input: { text: 'solve problem' } },
    mockProvider,
    mockSink,
  )) {
    events.push(ev);
  }
  // Filtered from outer SSE stream
  assertEquals(
    events.some((e) => e.type === 'thought'),
    false,
  );
  // The host learns that the model thinks, once and before the reply, and none of the words.
  const shown = events.map((e) => e.type).filter((type) => type === 'thinking' || type === 'text');
  assertEquals(shown[0], 'thinking');
  assertEquals(shown.lastIndexOf('thinking'), 0);
  assertEquals(
    events.filter((e) => e.type === 'thinking'),
    [{ type: 'thinking' }],
  );
  assertEquals(JSON.stringify(events).includes('internal deep'), false);
  assertEquals(replyText(events), 'final clean output');
  assertEquals(
    events.some((e) => e.type === 'done'),
    true,
  );
  // But preserved in the trace: the model call's output holds the reasoning.
  const [record] = records;
  const call = record?.spans.find(
    (span) => span.name.startsWith('generate_content') || span.name.startsWith('chat '),
  );
  const [message] = (call?.attributes['gen_ai.output.messages'] ?? []) as {
    parts: TraceAttributes[];
  }[];
  const reasoning = message?.parts.find((part) => part.type === 'reasoning');
  assertEquals(record && contentOf(record, reasoning), 'internal deep thoughts...');
});
Deno.test('registered tool exception is safely caught and converted to error finding', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'fault_tolerant_bot',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: ['crashing_tool'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  let callCount = 0;
  let receivedToolError = '';
  const mockProvider: TurnModel = {
    async *complete(req) {
      callCount++;
      if (callCount === 1) {
        yield {
          type: 'tool',
          tool: {
            name: 'crashing_tool',
            arguments: { id: 'bad_id' },
            callId: 'call_crash_1',
          },
        };
        yield {
          type: 'tokens',
          tokens: { input: 1, output: 0, total: 1 },
          interactionId: 'v1_crash',
        };
      } else {
        receivedToolError = String(
          req.history?.find((message) => message.role === 'tool')?.content ?? '',
        );
        yield { type: 'text', text: 'Handled error gracefully.' };
      }
    },
  };
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'fault_tolerant_bot',
      input: { text: 'Run crashing tool' },
    },
    mockProvider,
  )) {
    events.push(ev);
  }
  assertEquals(callCount, 2);
  assertEquals(
    events.some((e) => e.type === 'tool' && e.tool.phase === 'error'),
    true,
  );
  assertEquals(receivedToolError.includes('Database connection timed out'), true);
  assertEquals(replyText(events), 'Handled error gracefully.');
});
Deno.test('autonomous loop strictly enforces maxSteps ceiling when tool requests repeat endlessly', async () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      id: 'loop_capped_bot',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: ['ping_tool'] },
      inputs: { text: true },
      guardrails: { quota: { perDay: 100 } },
    }),
  );
  let callCount = 0;
  const mockProvider: TurnModel = {
    async *complete() {
      callCount++;
      yield {
        type: 'tool',
        tool: {
          name: 'ping_tool',
          arguments: { step: callCount },
          callId: `call_ping_${callCount}`,
        },
      };
    },
  };
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'loop_capped_bot',
      input: { text: 'Loop test' },
    },
    mockProvider,
  )) {
    events.push(ev);
  }
  assertEquals(callCount, 2);
  assertDoneThenPostTurn(events);
});
Deno.test('registered tool enforces session_consent pause unless granted', async () => {
  registerProfile({
    type: 'text',
    id: 'consent_tool_bot',
    identity: { handle: 'consent_bot' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 2,
    tools: { allow: ['delete_resource'] },
    inputs: { text: true },
    outputs: {},
    guardrails: { quota: { perDay: 50 } },
  });
  const mockProvider: TurnModel = {
    async *complete() {
      yield {
        type: 'tool',
        tool: {
          name: 'delete_resource',
          arguments: { id: 'res_123' },
          callId: 'call_del_1',
        },
      };
    },
  };
  const events1: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'consent_tool_bot',
      input: { text: 'Delete resource 123' },
    },
    mockProvider,
  )) {
    events1.push(ev);
  }
  const toolEv1 = lastTool(events1, 'delete_resource');
  assertEquals(toolEv1?.phase, 'gate');
  assertEquals(gateOf(toolEv1)?.kind, 'permission');
  const events2: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'consent_tool_bot',
      sessionPermissions: ['delete_resource'],
      input: { text: 'Delete resource 123' },
    },
    mockProvider,
  )) {
    events2.push(ev);
  }
  const toolEv2 = lastTool(events2, 'delete_resource');
  assertEquals(toolEv2?.phase, 'complete');
  assertEquals(
    (
      outputOf(toolEv2) as {
        finding?: string;
      }
    )?.finding,
    'deleted res_123',
  );
});
Deno.test('loader promotes deferred tools and continues the same turn loop', async () => {
  registerProfile({
    type: 'text',
    id: 'loader_bot',
    identity: { handle: 'loader_bot' },
    models: {
      gemini35FlashLite: {
        protocol: 'scripted',
        provider: 'scripted',
        apiId: HOST_BINDINGS.gemini35FlashLite.apiId,
        efforts: { normal: 'minimal' },
        summaries: true,
        maxOutputTokens: 8192,
        temperature: 1,
        builtInTools: [],
      },
    },
    maxSteps: 3,
    tools: { allow: ['load_tools', 'record_lookup'], t2Loader: 'load_tools' },
    inputs: { text: true },
    outputs: {},
    guardrails: { quota: { perDay: 50 } },
  });
  let callCount = 0;
  const seenToolLists: string[][] = [];
  const provider: TurnModel = {
    async *complete(req) {
      callCount++;
      seenToolLists.push((req.wireTools ?? []).map((tool) => tool.name));
      if (callCount === 1) {
        yield {
          type: 'tool',
          tool: {
            name: 'load_tools',
            arguments: { names: ['record_lookup'] },
            callId: 'call_load',
          },
        };
        return;
      }
      yield {
        type: 'tool',
        tool: {
          name: 'record_lookup',
          arguments: { q: 'record' },
          callId: 'call_lookup',
        },
      };
      yield { type: 'text', text: 'lookup complete' };
    },
  };
  const events = await Array.fromAsync(
    runTurn(
      {
        profile: 'loader_bot',
        input: { text: 'load then lookup' },
      },
      provider,
    ),
  );
  assertEquals(callCount, 3);
  assertEquals(seenToolLists[0], ['load_tools']);
  assertEquals(seenToolLists[1], ['load_tools', 'record_lookup']);
  assertEquals(
    Array.isArray(
      (
        outputOf(lastTool(events, 'load_tools')) as {
          loaded?: string[];
        }
      )?.loaded,
    ),
    true,
  );
  assertEquals(lastTool(events, 'record_lookup')?.phase, 'complete');
});
Deno.test('loader does not promote deferred tools before required permission is granted', async () => {
  registerProfile({
    type: 'text',
    id: 'loader_permission_bot',
    identity: { handle: 'loader_permission_bot' },
    models: {
      gemini35FlashLite: {
        protocol: 'scripted',
        provider: 'scripted',
        apiId: HOST_BINDINGS.gemini35FlashLite.apiId,
        efforts: { normal: 'minimal' },
        summaries: true,
        maxOutputTokens: 8192,
        temperature: 1,
        builtInTools: [],
      },
    },
    maxSteps: 2,
    tools: { allow: ['load_tools_consent', 'record_lookup'], t2Loader: 'load_tools_consent' },
    inputs: { text: true },
    outputs: {},
    guardrails: { quota: { perDay: 50 } },
  });
  const seenToolLists: string[][] = [];
  const provider: TurnModel = {
    async *complete(req) {
      seenToolLists.push((req.wireTools ?? []).map((tool) => tool.name));
      if (seenToolLists.length === 1) {
        yield {
          type: 'tool',
          tool: {
            name: 'load_tools_consent',
            arguments: { names: ['record_lookup'] },
            callId: 'call_load',
          },
        };
        return;
      }
      yield { type: 'text', text: 'permission not granted' };
    },
  };
  const events = await Array.fromAsync(
    runTurn(
      {
        profile: 'loader_permission_bot',
        input: { text: 'try loading without consent' },
      },
      provider,
    ),
  );
  assertEquals(seenToolLists, [['load_tools_consent']]);
  assertEquals(lastTool(events, 'load_tools_consent')?.phase, 'gate');
  assertEquals(lastTool(events, 'record_lookup'), undefined);
});
Deno.test('guardrails.blockedReply refuse delivers in-character refusal without retry', async () => {
  registerProfile({
    type: 'text',
    id: 'voice_egress_bot',
    identity: { handle: 'voice_bot' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {},
    guardrails: {
      quota: { perDay: 50 },
      blockedReply: { onBlock: 'refuse' },
      detect: blockNaming('internal_tool_abc'),
    },
    labels: { 'egress.refusal': "i can't discuss internal wiring." },
  });
  const mockProvider: import('../../src/kernel/types.ts').TurnModel = {
    async *complete() {
      yield { type: 'text', text: 'I used internal_tool_abc to look that up.' };
    },
  };
  const events: import('../../src/kernel/types.ts').TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'voice_egress_bot',
      input: { text: 'How did you do that?' },
    },
    mockProvider,
  )) {
    events.push(ev);
  }
  assertEquals(replyText(events), "i can't discuss internal wiring.");
});
Deno.test('guardrails.blockedReply retry triggers auto-repair retry loop', async () => {
  registerProfile({
    type: 'text',
    id: 'chat_egress_bot',
    identity: { handle: 'chat_bot' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {},
    guardrails: {
      quota: { perDay: 50 },
      blockedReply: { onBlock: 'retry', maxRetries: 2 },
      detect: blockNaming('internal_tool_abc'),
    },
  });
  let callCount = 0;
  const mockProvider: import('../../src/kernel/types.ts').TurnModel = {
    async *complete(req) {
      callCount++;
      if (callCount === 1) {
        yield {
          type: 'text',
          text: 'Here is what internal_tool_abc returned.',
        };
      } else {
        // The repair request is the next user message in history: it names the rule the reply broke.
        assertStringIncludes(String(req.history?.at(-1)?.content), TERM_HINT);
        yield { type: 'text', text: 'Here is the clean public answer.' };
      }
    },
  };
  const events: import('../../src/kernel/types.ts').TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'chat_egress_bot',
      input: { text: 'Show me status' },
    },
    mockProvider,
  )) {
    events.push(ev);
  }
  assertEquals(callCount, 2);
  const textEvents = eventsOf(events, 'text');
  assertEquals(textEvents.length, 1);
  assertEquals(textEvents[0]?.text, 'Here is the clean public answer.');
});
Deno.test('guardrails.blockedReply retry withholds turn when retries exhausted', async () => {
  registerProfile({
    type: 'text',
    id: 'exhausted_egress_bot',
    identity: { handle: 'exhausted_bot' },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 1,
    tools: { allow: [] },
    inputs: { text: true },
    outputs: {},
    guardrails: {
      quota: { perDay: 50 },
      blockedReply: { onBlock: 'retry', maxRetries: 1 },
      detect: blockNaming('Persistent leak'),
    },
  });
  let callCount = 0;
  const mockProvider: import('../../src/kernel/types.ts').TurnModel = {
    async *complete() {
      callCount++;
      yield { type: 'text', text: 'Persistent leak content' };
    },
  };
  const events: import('../../src/kernel/types.ts').TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'exhausted_egress_bot',
      input: { text: 'Run test' },
    },
    mockProvider,
  )) {
    events.push(ev);
  }
  assertEquals(callCount, 2); // Initial attempt (0) + 1 retry = 2 attempts
  const errorEv = firstOf(events, 'error');
  assertEquals(errorEv?.errorKind, 'safety');
  const textEv = firstOf(events, 'text');
  assertEquals(textEv, undefined);
});
Deno.test('a blocked reply withholds its media until the prose clears', async () => {
  registerProfile(
    defineProfile({
      type: 'image',
      id: 'media_egress_bot',
      identity: { handle: 'media_bot' },
      ...geminiModels('gemini31FlashLiteImage'),
      maxSteps: 1,
      image: {
        aspectRatio: '1:1',
        resolution: '1K',
        mimeType: 'image/jpeg',
      },
      tools: { allow: [] },
      inputs: { text: true },
      outputs: {
        structured: null,
      },
      guardrails: {
        quota: { perDay: 50 },
        blockedReply: { onBlock: 'retry', maxRetries: 1 },
        detect: blockNaming('internal_tool_abc'),
      },
    }),
  );
  let callCount = 0;
  const provider: import('../../src/kernel/types.ts').TurnModel = {
    async *complete() {
      callCount++;
      if (callCount === 1) {
        yield { type: 'text', text: 'draft from internal_tool_abc' };
        yield {
          type: 'media',
          media: { mimeType: 'image/jpeg', data: 'leaky-image' },
        };
        return;
      }
      yield { type: 'text', text: 'clean public caption' };
      yield {
        type: 'media',
        media: { mimeType: 'image/jpeg', data: 'clean-image' },
      };
    },
  };
  const events = await Array.fromAsync(
    runTurn(
      {
        profile: 'media_egress_bot',
        input: {
          text: 'make image',
        },
      },
      provider,
    ),
  );
  assertEquals(callCount, 2);
  assertEquals(
    events.some((event) => event.type === 'media' && event.media.data === 'leaky-image'),
    false,
  );
  assertEquals(
    events.some((event) => event.type === 'media' && event.media.data === 'clean-image'),
    true,
  );
});
Deno.test("a reply streams what a find of the host's has cleared under sse", async () => {
  const { HOST_FIND_HOLD } = await import('../../src/guardrails/detectors.ts');
  registerProfile(
    defineProfile({
      type: 'text',
      id: 'progressive_egress_bot',
      identity: { handle: 'progressive_bot' },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      tools: { allow: [] },
      inputs: { text: true },
      outputs: {
        streaming: { mode: 'sse' },
      },
      guardrails: {
        quota: { perDay: 50 },
        blockedReply: { onBlock: 'refuse' },
        detect: blockNaming('internal_tool_abc'),
      },
    }),
  );
  // why: Prose, not one unbroken run: a run that long reads as a key still being written, and the
  // default credentials redact holds it whole.
  const body = `${'no news. '.repeat(Math.ceil((HOST_FIND_HOLD + 32) / 9))}END`;
  const provider: import('../../src/kernel/types.ts').TurnModel = {
    async *complete() {
      yield { type: 'text', text: body };
    },
  };
  const events: import('../../src/kernel/types.ts').TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'progressive_egress_bot',
      input: { text: 'stream please' },
    },
    provider,
  )) {
    events.push(ev);
  }
  const textEvents = eventsOf(events, 'text');
  assertEquals(textEvents.length >= 1, true);
  const joined = replyText(textEvents);
  assertEquals(joined, body);
  // The cleared opening arrives as its own event before the held tail.
  assertEquals((textEvents[0]?.text?.length ?? 0) > 0, true);
  assertEquals((textEvents[0]?.text ?? '').endsWith('END'), false);
});
function createCanExecBotProfile(id: string, toolName: string): void {
  registerProfile({
    type: 'text',
    id,
    identity: { handle: id },
    ...geminiModels('gemini35FlashLite'),
    maxSteps: 2,
    tools: { allow: [toolName] },
    inputs: { text: true },
    outputs: {},
    guardrails: { quota: { perDay: 50 } },
  });
}
function createToolProvider(toolName: string): import('../../src/kernel/types.ts').TurnModel {
  return {
    async *complete() {
      yield {
        type: 'tool',
        tool: { name: toolName, arguments: { val: 42 }, callId: 'call_1' },
      };
    },
  };
}
Deno.test('registered tool preTool deny yields unauthorized error', async () => {
  createCanExecBotProfile('can_exec_bot_1', 'denied_tool');
  const events = await Array.fromAsync(
    runTurn(
      {
        profile: 'can_exec_bot_1',
        input: { text: 'test' },
      },
      createToolProvider('denied_tool'),
    ),
  );
  const toolEv = lastTool(events, 'denied_tool');
  assertEquals(toolEv?.phase, 'error');
  assertStringIncludes(failureOf(toolEv)?.message ?? '', 'not authorized');
});
Deno.test('a registered tool whose preTool throws fails the call, and the turn goes on', async () => {
  createCanExecBotProfile('can_exec_bot_3', 'throwing_auth_tool');
  const events = await Array.fromAsync(
    runTurn(
      { profile: 'can_exec_bot_3', input: { text: 'test' } },
      createToolProvider('throwing_auth_tool'),
    ),
  );
  const toolEv = lastTool(events, 'throwing_auth_tool');
  assertEquals(toolEv?.phase, 'error');
  assertEquals(failureOf(toolEv)?.code, 'hook_failed');
  assertStringIncludes(failureOf(toolEv)?.message ?? '', 'did not run');
  const failedCalls = events.flatMap((event) =>
    event.type === 'tool' && event.tool.phase === 'error' ? [event.tool.callId] : [],
  );
  assertEquals(
    events.flatMap((event) =>
      event.type === 'hook_failed' ? [[event.hook, event.callId, event.errorInternal]] : [],
    ),
    failedCalls.map((callId) => ['tools.preTool', callId, 'auth network failure']),
  );
  assertEquals(
    events.some((event) => event.type === 'error'),
    false,
  );
  assertEquals(
    events.some((event) => event.type === 'done'),
    true,
  );
});
catalogGate();
