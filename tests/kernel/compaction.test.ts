import { compactHistory, runTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assertRejects, assertThrows } from '@std/assert';
import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { sanitizeTurnRequest } from '../../src/guardrails/sanitize.ts';
import { lateResultsMessage } from '../../src/guardrails/tool-fence.ts';
import { getProfile, registerProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import {
  compactionMeter,
  compactionNeeded,
  compactorHistory,
  resolveCompactionTokens,
  resolveHistoryTokens,
  shouldCompact,
  splitForCompaction,
} from '../../src/kernel/engine/compaction.ts';
import {
  compactionMeter as publicCompactionMeter,
  compactionNeeded as publicCompactionNeeded,
  resolveCompactionTokens as publicResolveCompactionTokens,
  resolveHistoryTokens as publicResolveHistoryTokens,
  splitForCompaction as publicSplitForCompaction,
} from '../../src/kernel/mod.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type {
  CompactionSpec,
  ModelBinding,
  ModelEvent,
  ModelRequest,
  TurnEvent,
  TurnHistoryMessage,
  TurnInput,
  TurnModel,
} from '../../src/kernel/types.ts';
import { bytesToBase64 } from '../../src/kernel/util/base64.ts';
import { contentOf, type TraceRecord } from '../../src/observability/trace-record.ts';
import type { TraceAttributes } from '../../src/observability/trace-span.ts';
import { eventsOf, firstOf } from '../fixtures/events.ts';
import { pngBytes } from '../fixtures/media-bytes.ts';
import { geminiModels, HOST_BINDINGS } from '../fixtures/models.ts';
import { catalogedSink, catalogGate } from '../fixtures/trace-catalog.ts';

function hdImage(): {
  type: 'image';
  mimeType: string;
  data: string;
} {
  return { type: 'image', mimeType: 'image/png', data: bytesToBase64(pngBytes(1920, 1080)) };
}
function msg(role: TurnHistoryMessage['role'], content: string): TurnHistoryMessage {
  return { role, content };
}
function exchange(userText: string, assistantText: string): TurnHistoryMessage[] {
  return [msg('user', userText), msg('assistant', assistantText)];
}
/** Long history text for compaction budget tests. */
function bulky(repeats = 900): string {
  return 'word '.repeat(repeats);
}
const DEFAULT_SPEC: CompactionSpec = {
  maxTokens: 100000,
  compactAt: 0.75,
  previousExchanges: 3,
  profile: 'test.compactor',
  timing: 'before',
};
Deno.test('compactionNeeded returns true when tokens exceed threshold', () => {
  assertEquals(compactionNeeded(80000, DEFAULT_SPEC), true);
});
Deno.test('compactionNeeded returns false when tokens are under threshold', () => {
  assertEquals(compactionNeeded(50000, DEFAULT_SPEC), false);
});
Deno.test('compactionNeeded returns false at exact threshold', () => {
  assertEquals(compactionNeeded(75000, DEFAULT_SPEC), false);
});
Deno.test('resolveHistoryTokens prefers host historyTokens over estimate', async () => {
  assertEquals(
    await resolveHistoryTokens({ historyTokens: 12345, history: [msg('user', 'short')] }),
    { tokens: 12345, unknownMedia: 0 },
  );
});
Deno.test('resolveHistoryTokens uses the text heuristic', async () => {
  const sample = 'x'.repeat(21);
  assertEquals(await resolveHistoryTokens({ history: [msg('user', sample)] }), {
    tokens: 6,
    unknownMedia: 0,
  });
});
Deno.test('resolveHistoryTokens is 0 for empty or missing history', async () => {
  const none = { tokens: 0, unknownMedia: 0 };
  assertEquals(await resolveHistoryTokens(undefined), none);
  assertEquals(await resolveHistoryTokens({}), none);
  assertEquals(await resolveHistoryTokens({ history: [] }), none);
});
Deno.test('resolveHistoryTokens ignores inputTokens under history meter', async () => {
  const input: TurnInput = {
    inputTokens: 50000,
    history: [msg('user', 'abcd')],
  };
  assertEquals(await resolveHistoryTokens(input), {
    tokens: 1,
    unknownMedia: 0,
  });
});
Deno.test('splitForCompaction retains last N exchanges by count', async () => {
  const history = [
    ...exchange('hello', 'hi'),
    ...exchange('how are you', 'fine'),
    ...exchange('topic A', 'answer A'),
    ...exchange('topic B', 'answer B'),
    ...exchange('topic C', 'answer C'),
  ];
  const result = await splitForCompaction(history, { ...DEFAULT_SPEC, previousExchanges: 3 });
  assertEquals(result.toCompact.length, 4);
  assertEquals(result.toRetain.length, 6);
  assertEquals(result.toRetain[0].content, 'topic A');
});
Deno.test('splitForCompaction keeps a late result that landed inside a reply with that reply', async () => {
  const late = lateResultsMessage(
    '<tool_data tool="find_stores" origin="local">\nopen\n</tool_data>',
    ['op'],
    true,
  );
  const history: TurnHistoryMessage[] = [
    ...exchange('hello', 'hi'),
    { role: 'user', content: 'any shops?' },
    {
      role: 'assistant',
      tool_calls: [{ id: 'c', type: 'function', function: { name: 'lookup', arguments: '{}' } }],
    },
    { role: 'tool', tool_call_id: 'c', name: 'lookup', content: 'two' },
    late,
    { role: 'assistant', content: 'Two shops.' },
  ];
  const result = await splitForCompaction(history, { ...DEFAULT_SPEC, previousExchanges: 1 });
  assertEquals(result.toRetain[0]?.content, 'any shops?');
  assertEquals(result.toRetain.includes(late), true);
});
Deno.test('splitForCompaction retains all when fewer exchanges than requested', async () => {
  const history = [...exchange('hello', 'hi'), ...exchange('bye', 'later')];
  const result = await splitForCompaction(history, { ...DEFAULT_SPEC, previousExchanges: 5 });
  assertEquals(result.toCompact.length, 0);
  assertEquals(result.toRetain.length, 4);
});
Deno.test('splitForCompaction compacts everything when previousExchanges is 0', async () => {
  const history = [...exchange('a', 'b'), ...exchange('c', 'd')];
  const result = await splitForCompaction(history, { ...DEFAULT_SPEC, previousExchanges: 0 });
  assertEquals(result.toCompact.length, 4);
  assertEquals(result.toRetain.length, 0);
});
Deno.test('splitForCompaction retains exchanges within token budget fraction', async () => {
  const shortExchange = exchange('hi', 'hello');
  const longExchange = exchange('x'.repeat(2000), 'y'.repeat(2000));
  const history = [...longExchange, ...shortExchange, ...shortExchange];
  const result = await splitForCompaction(history, {
    ...DEFAULT_SPEC,
    previousExchanges: 0.5,
    maxTokens: 100,
  });
  assertEquals(result.toRetain.length, 4);
  assertEquals(result.toCompact.length, 2);
});
Deno.test('splitForCompaction handles empty history', async () => {
  const result = await splitForCompaction([], DEFAULT_SPEC);
  assertEquals(result.toCompact.length, 0);
  assertEquals(result.toRetain.length, 0);
});
Deno.test('splitForCompaction groups tool messages with their exchange', async () => {
  const history: TurnHistoryMessage[] = [
    msg('user', 'search for books'),
    msg('assistant', ''),
    { role: 'tool', tool_call_id: 'call_1', name: 'search', content: 'results...' },
    msg('assistant', 'Here are the results'),
    msg('user', 'thanks'),
    msg('assistant', 'welcome'),
  ];
  const result = await splitForCompaction(history, { ...DEFAULT_SPEC, previousExchanges: 1 });
  assertEquals(result.toCompact.length, 4);
  assertEquals(result.toRetain.length, 2);
  assertEquals(result.toRetain[0].content, 'thanks');
});
Deno.test('registerProfile rejects compactAt outside (0,1)', () => {
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      inputs: { text: true },
      id: 'compaction.validator.compactor',
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
    }),
  );
  assertThrows(
    () =>
      registerProfile(
        defineProfile({
          type: 'text',
          identity: { handle: 'test', system: 'test' },
          tools: { allow: [] },
          inputs: { text: true },
          id: 'compaction.validator.bad_compact_at',
          models: {
            testModel: {
              ...HOST_BINDINGS.gemini35FlashLite,
              compaction: {
                maxTokens: 100000,
                compactAt: 1.5,
                previousExchanges: 5,
                profile: 'compaction.validator.compactor',
                timing: 'before',
              },
            },
          },
        }),
      ),
    Error,
    'compactAt must be in (0, 1)',
  );
});
Deno.test('registerProfile rejects previousExchanges fraction >= compactAt', () => {
  assertThrows(
    () =>
      registerProfile(
        defineProfile({
          type: 'text',
          identity: { handle: 'test', system: 'test' },
          tools: { allow: [] },
          inputs: { text: true },
          id: 'compaction.validator.bad_prev_exchanges',
          models: {
            testModel: {
              ...HOST_BINDINGS.gemini35FlashLite,
              compaction: {
                maxTokens: 100000,
                compactAt: 0.5,
                previousExchanges: 0.5,
                profile: 'compaction.validator.compactor',
                timing: 'before',
              },
            },
          },
        }),
      ),
    Error,
    'previousExchanges as fraction',
  );
});
Deno.test('registerProfile rejects non-integer previousExchanges >= 1', () => {
  assertThrows(
    () =>
      registerProfile(
        defineProfile({
          type: 'text',
          identity: { handle: 'test', system: 'test' },
          tools: { allow: [] },
          inputs: { text: true },
          id: 'compaction.validator.bad_prev_exchanges_int',
          models: {
            testModel: {
              ...HOST_BINDINGS.gemini35FlashLite,
              compaction: {
                maxTokens: 100000,
                compactAt: 0.75,
                previousExchanges: 3.5,
                profile: 'compaction.validator.compactor',
                timing: 'before',
              },
            },
          },
        }),
      ),
    Error,
    'previousExchanges >= 1 must be an integer',
  );
});
Deno.test('registerProfile rejects unregistered compaction profile', () => {
  assertThrows(
    () =>
      registerProfile(
        defineProfile({
          type: 'text',
          identity: { handle: 'test', system: 'test' },
          tools: { allow: [] },
          inputs: { text: true },
          id: 'compaction.validator.missing_profile',
          models: {
            testModel: {
              ...HOST_BINDINGS.gemini35FlashLite,
              compaction: {
                maxTokens: 100000,
                compactAt: 0.75,
                previousExchanges: 5,
                profile: 'nonexistent.compactor',
                timing: 'before',
              },
            },
          },
        }),
      ),
    Error,
    "compaction profile 'nonexistent.compactor' must be registered",
  );
});
function registerCompactionPair(
  prefix: string,
  compaction: Omit<CompactionSpec, 'profile'> & {
    profile?: string;
  },
  compactor: Record<string, unknown> = {},
): string {
  const compactorId = `${prefix}.compactor`;
  const speakerId = `${prefix}.speaker`;
  const modelKey = `${prefix.replaceAll('.', '_')}Model`;
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: compactorId,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
      ...compactor,
    } as Parameters<typeof defineProfile>[0]),
  );
  const binding: ModelBinding = {
    ...HOST_BINDINGS.gemini35FlashLite,
    compaction: {
      ...compaction,
      profile: compaction.profile ?? compactorId,
    },
  };
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: speakerId,
      models: { [modelKey]: binding },
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    }),
  );
  return speakerId;
}
function tokenProvider(inputTokens: number): TurnModel {
  return {
    complete: () =>
      (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield {
          type: 'tokens' as const,
          tokens: { input: inputTokens, output: 50, total: inputTokens + 50 },
        };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
}
async function collectEvents(
  profile: string,
  input: TurnInput,
  provider: TurnModel,
): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const ev of runTurn({ profile, input }, provider)) {
    events.push(ev);
  }
  return events;
}
const SMALL_HISTORY = [...exchange('a', 'b'), ...exchange('c', 'd')];
const AFTER_SPEC = {
  maxTokens: 1000,
  compactAt: 0.5,
  previousExchanges: 2,
  timing: 'after' as const,
};
const BEFORE_SPEC = { ...AFTER_SPEC, timing: 'before' as const };
Deno.test('timing before compacts history before the turn', async () => {
  const speaker = registerCompactionPair('compaction.runner', BEFORE_SPEC);
  let compactionTurnFired = false;
  let callCount = 0;
  const mockProvider: TurnModel = {
    complete: () => {
      callCount++;
      const isCompactionCall = callCount === 1;
      return (async function* () {
        if (isCompactionCall) {
          compactionTurnFired = true;
          yield { type: 'text' as const, text: 'Summary of old conversation' };
          yield { type: 'done' as const, stop: { kind: 'completed' } };
          return;
        }
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'tokens' as const, tokens: { input: 200, output: 50, total: 250 } };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  const events = await collectEvents(
    speaker,
    {
      text: 'new question',
      historyTokens: 600,
      history: [
        ...exchange('old topic 1', 'old answer 1'),
        ...exchange('old topic 2', 'old answer 2'),
        ...exchange('old topic 3', 'old answer 3'),
        ...exchange('recent 1', 'recent answer 1'),
        ...exchange('recent 2', 'recent answer 2'),
      ],
    },
    mockProvider,
  );
  assertEquals(compactionTurnFired, true);
  const textEvents = eventsOf(events, 'text');
  assertEquals(textEvents.length, 1);
  assertEquals(textEvents[0].text, 'response');
});
Deno.test('timing before estimates large history and does not require historyTokens', async () => {
  const speaker = registerCompactionPair('compaction.before.estimate', BEFORE_SPEC);
  let compactionTurnFired = false;
  let callCount = 0;
  const mockProvider: TurnModel = {
    complete: () => {
      callCount++;
      if (callCount === 1) {
        compactionTurnFired = true;
        return (async function* () {
          yield { type: 'text' as const, text: 'Summary' };
          yield { type: 'done' as const, stop: { kind: 'completed' } };
        })();
      }
      return (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  await collectEvents(
    speaker,
    {
      text: 'new question',
      history: [
        ...exchange('x'.repeat(2000), 'y'.repeat(2000)),
        ...exchange('old 2', 'answer 2'),
        ...exchange('recent 1', 'recent answer 1'),
        ...exchange('recent 2', 'recent answer 2'),
      ],
    },
    mockProvider,
  );
  assertEquals(compactionTurnFired, true);
});
Deno.test('timing before ignores inputTokens and large provider tokens', async () => {
  const speaker = registerCompactionPair('compaction.before.ignore_api', BEFORE_SPEC);
  let callCount = 0;
  const mockProvider: TurnModel = {
    complete: () => {
      callCount++;
      return (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'tokens' as const, tokens: { input: 50000, output: 50, total: 50050 } };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  const events = await collectEvents(
    speaker,
    {
      text: 'new question',
      inputTokens: 50000,
      history: SMALL_HISTORY,
    },
    mockProvider,
  );
  assertEquals(callCount, 1);
  assertEquals(eventsOf(events, 'text')[0].text, 'response');
  assertEquals(firstOf(events, 'tokens')?.tokens?.input, 50000);
});
Deno.test('timing after emits compaction signal from host historyTokens', async () => {
  const speaker = registerCompactionPair('compaction.after', AFTER_SPEC);
  const events = await collectEvents(
    speaker,
    {
      text: 'question',
      historyTokens: 800,
      history: SMALL_HISTORY,
    },
    tokenProvider(50000),
  );
  const doneEvent = firstOf(events, 'done');
  const tokensEvent = firstOf(events, 'tokens');
  assertEquals(doneEvent?.compaction?.needed, true);
  assertEquals(doneEvent?.compaction?.meter, 'history');
  assertEquals(doneEvent?.compaction?.tokens, 800);
  assertEquals(doneEvent?.compaction?.promptTokens, 50000);
  assertEquals(tokensEvent?.tokens?.input, 50000);
});
Deno.test('timing after does not fire from large full-prompt token events', async () => {
  const speaker = registerCompactionPair('compaction.after.api_tokens', AFTER_SPEC);
  const events = await collectEvents(
    speaker,
    { text: 'question', history: SMALL_HISTORY },
    tokenProvider(50000),
  );
  const doneEvent = firstOf(events, 'done');
  const tokensEvent = firstOf(events, 'tokens');
  assertEquals(doneEvent?.compaction, undefined);
  assertEquals(tokensEvent?.tokens?.input, 50000);
});
Deno.test('timing after does not fire when host historyTokens is under threshold', async () => {
  const speaker = registerCompactionPair('compaction.after.under', AFTER_SPEC);
  const events = await collectEvents(
    speaker,
    {
      text: 'question',
      historyTokens: 100,
      history: SMALL_HISTORY,
    },
    tokenProvider(50000),
  );
  assertEquals(firstOf(events, 'done')?.compaction, undefined);
});
Deno.test('timing after does not fire for empty history', async () => {
  const speaker = registerCompactionPair('compaction.after.empty', AFTER_SPEC);
  const events = await collectEvents(
    speaker,
    { text: 'question', history: [], historyTokens: 800 },
    tokenProvider(50000),
  );
  assertEquals(firstOf(events, 'done')?.compaction, undefined);
});
Deno.test('timing after does not fire for missing history', async () => {
  const speaker = registerCompactionPair('compaction.after.missing', AFTER_SPEC);
  const events = await collectEvents(speaker, { text: 'question' }, tokenProvider(50000));
  assertEquals(firstOf(events, 'done')?.compaction, undefined);
});
Deno.test('timing after fires from history estimate without historyTokens', async () => {
  const speaker = registerCompactionPair('compaction.after.estimate', AFTER_SPEC);
  const longHistory = [...exchange(bulky(400), bulky(400)), ...exchange('c', 'd')];
  const events = await collectEvents(
    speaker,
    { text: 'question', history: longHistory },
    tokenProvider(50000),
  );
  const doneEvent = firstOf(events, 'done');
  assertEquals(doneEvent?.compaction?.needed, true);
  assertEquals(
    doneEvent?.compaction?.tokens,
    (await resolveHistoryTokens({ history: longHistory })).tokens,
  );
  assertEquals(doneEvent?.compaction?.promptTokens, 50000);
  assertEquals(doneEvent?.compaction?.meter, 'history');
});
async function tracedTurn(
  profile: string,
  input: TurnInput,
  provider: TurnModel,
): Promise<{
  record: TraceRecord;
  decision: TraceAttributes | undefined;
}> {
  const records: TraceRecord[] = [];
  for await (const _ of runTurn({ profile, input }, provider, catalogedSink(records))) {
    // drain
  }
  const [record] = records;
  if (!record) throw new Error('no record');
  const decision = record.spans[0]?.events.find((e) => e.name === 'theorem.compaction');
  return { record, decision: decision?.attributes };
}
Deno.test('a compaction that ran records its decision, what it replaced, and the summary', async () => {
  const speaker = registerCompactionPair('compaction.trace.before', BEFORE_SPEC);
  let calls = 0;
  const provider: TurnModel = {
    complete: () => {
      calls++;
      const text = calls === 1 ? 'Summary of old conversation' : 'response';
      return (async function* () {
        yield { type: 'text' as const, text };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  const history = [
    ...exchange('old 1', 'answer 1'),
    ...exchange('old 2', 'answer 2'),
    ...exchange('recent 1', 'recent answer 1'),
    ...exchange('recent 2', 'recent answer 2'),
  ];
  const { record, decision } = await tracedTurn(
    speaker,
    { text: 'new question', historyTokens: 600, history },
    provider,
  );
  const { summary, ...rest } = decision ?? {};
  assertEquals(rest, {
    timing: 'before',
    meter: 'history',
    writer: 'compactor',
    budget: 1000,
    threshold: 0.5,
    tokens_before: 600,
    unknown_media: 0,
    needed: true,
    outcome: 'compacted',
    messages_before: 8,
    messages_after: 5,
    dropped_media: 0,
  });
  assertEquals(contentOf(record, summary), 'Summary of old conversation');
  assertEquals(record.spans[0]?.attributes['gen_ai.conversation.compacted'], true);
});
Deno.test('a compaction that was not needed still records the count it compared', async () => {
  const speaker = registerCompactionPair('compaction.trace.after', AFTER_SPEC);
  const { decision } = await tracedTurn(
    speaker,
    { text: 'question', historyTokens: 100, history: SMALL_HISTORY },
    tokenProvider(50000),
  );
  assertEquals(decision, {
    timing: 'after',
    meter: 'history',
    writer: 'compactor',
    budget: 1000,
    threshold: 0.5,
    tokens_before: 100,
    unknown_media: 0,
    needed: false,
  });
});
Deno.test('a compaction with no count to meter records the count as absent', async () => {
  const speaker = registerCompactionPair('compaction.trace.unknown', {
    ...BEFORE_SPEC,
    meter: 'input',
  });
  const { decision } = await tracedTurn(
    speaker,
    { text: 'question', history: SMALL_HISTORY },
    tokenProvider(50),
  );
  assertEquals(decision, {
    timing: 'before',
    meter: 'input',
    writer: 'compactor',
    budget: 1000,
    threshold: 0.5,
    needed: false,
  });
});
const STRICT_SPEC = {
  maxTokens: 2000,
  compactAt: 0.6,
  previousExchanges: 6,
  timing: 'after' as const,
};
const STRICT_THRESHOLD = 0.6 * 2000; // 1200
Deno.test('2000@0.6 threshold is strict greater-than 1200', () => {
  const spec: CompactionSpec = { ...STRICT_SPEC, profile: 'x', timing: 'after' };
  for (let t = 0; t <= 3000; t++) {
    assertEquals(compactionNeeded(t, spec), t > STRICT_THRESHOLD);
  }
  assertEquals(STRICT_THRESHOLD, 1200);
  assertEquals(compactionNeeded(1200, spec), false);
  assertEquals(compactionNeeded(1201, spec), true);
});
Deno.test('resolveHistoryTokens counts text parts and tool_call arguments, and reports media as unknown', async () => {
  const count = (history: TurnHistoryMessage[]) => resolveHistoryTokens({ history });
  assertEquals(await count([{ role: 'user', parts: [{ type: 'text', text: 'abcdefgh' }] }]), {
    tokens: 2,
    unknownMedia: 0,
  });
  assertEquals(
    await count([
      {
        role: 'assistant',
        tool_calls: [
          { id: 'c1', type: 'function', function: { name: 'search', arguments: 'abcd' } },
        ],
      },
    ]),
    { tokens: 2 + 1, unknownMedia: 0 },
  );
  assertEquals(
    await count([{ role: 'user', parts: [{ type: 'text', text: 'abcd' }, hdImage()] }]),
    { tokens: 1, unknownMedia: 1 },
  );
});
Deno.test('resolveHistoryTokens reports media it cannot count instead of guessing', async () => {
  const unreadable: TurnHistoryMessage[] = [
    {
      role: 'user',
      parts: [
        { type: 'image', mimeType: 'image/png', data: '' },
        { type: 'video', mimeType: 'video/mp4', data: 'dmlkZW8=' },
        { type: 'text', text: 'abcd' },
      ],
    },
  ];
  assertEquals(await resolveHistoryTokens({ history: unreadable }), {
    tokens: 1,
    unknownMedia: 2,
  });
  assertEquals(await resolveHistoryTokens({ history: [{ role: 'user', parts: [hdImage()] }] }), {
    tokens: 0,
    unknownMedia: 1,
  });
});
Deno.test('resolveHistoryTokens: historyTokens 0 wins over a large estimate', async () => {
  assertEquals(
    await resolveHistoryTokens({ historyTokens: 0, history: [msg('user', 'x'.repeat(8000))] }),
    { tokens: 0, unknownMedia: 0 },
  );
});
Deno.test('resolveHistoryTokens: inputTokens does not suppress a large estimate', async () => {
  const history = [msg('user', 'abcdefgh')];
  assertEquals(await resolveHistoryTokens({ inputTokens: 1, history }), {
    tokens: 2,
    unknownMedia: 0,
  });
});
Deno.test('public barrel re-exports compaction helpers', () => {
  assertEquals(publicCompactionNeeded, compactionNeeded);
  assertEquals(publicResolveHistoryTokens, resolveHistoryTokens);
  assertEquals(publicResolveCompactionTokens, resolveCompactionTokens);
  assertEquals(publicCompactionMeter, compactionMeter);
  assertEquals(publicSplitForCompaction, splitForCompaction);
  assertEquals(compactionMeter(DEFAULT_SPEC), 'history');
});
Deno.test('sanitizeTurnRequest preserves historyTokens and inputTokens', () => {
  const speaker = registerCompactionPair('compaction.sanitize.tokens', STRICT_SPEC);
  const safe = sanitizeTurnRequest(
    {
      profile: speaker,
      input: {
        text: 'hi',
        historyTokens: 1201,
        inputTokens: 99999,
        history: SMALL_HISTORY,
      },
    },
    getProfile(speaker),
  );
  assertEquals(safe.input.historyTokens, 1201);
  assertEquals(safe.input.inputTokens, 99999);
});
Deno.test('after, strict: API prompt tokens over 1200 with short history do not fire', async () => {
  const speaker = registerCompactionPair('compaction.strict.api', STRICT_SPEC);
  const events = await collectEvents(
    speaker,
    { text: 'question', inputTokens: 50000, history: SMALL_HISTORY },
    tokenProvider(50000),
  );
  assertEquals(firstOf(events, 'done')?.compaction, undefined);
  assertEquals(firstOf(events, 'tokens')?.tokens?.input, 50000);
});
Deno.test('after, strict: historyTokens 1201 fires; 1200 does not', async () => {
  const over = registerCompactionPair('compaction.strict.over', STRICT_SPEC);
  const under = registerCompactionPair('compaction.strict.exact', STRICT_SPEC);
  const overEvents = await collectEvents(
    over,
    { text: 'q', historyTokens: 1201, history: SMALL_HISTORY },
    tokenProvider(12),
  );
  const exactEvents = await collectEvents(
    under,
    { text: 'q', historyTokens: 1200, history: SMALL_HISTORY },
    tokenProvider(12),
  );
  assertEquals(firstOf(overEvents, 'done')?.compaction?.needed, true);
  assertEquals(firstOf(overEvents, 'done')?.compaction?.tokens, 1201);
  assertEquals(firstOf(overEvents, 'done')?.compaction?.promptTokens, 12);
  assertEquals(firstOf(exactEvents, 'done')?.compaction, undefined);
});
Deno.test('after, strict: huge current-turn text is not in the history meter', async () => {
  const speaker = registerCompactionPair('compaction.strict.turn_text', STRICT_SPEC);
  const events = await collectEvents(
    speaker,
    {
      text: 'z'.repeat(20000),
      historyTokens: 1199,
      history: SMALL_HISTORY,
    },
    tokenProvider(20000),
  );
  assertEquals(firstOf(events, 'done')?.compaction, undefined);
});
Deno.test('after, strict: historyTokens 0 blocks fire despite huge history', async () => {
  const speaker = registerCompactionPair('compaction.strict.zero', STRICT_SPEC);
  const events = await collectEvents(
    speaker,
    {
      text: 'q',
      historyTokens: 0,
      history: [...exchange('x'.repeat(4000), 'y'.repeat(4000))],
    },
    tokenProvider(50000),
  );
  assertEquals(firstOf(events, 'done')?.compaction, undefined);
});
Deno.test('after, strict: inputTokens under threshold does not hide a large history estimate', async () => {
  const speaker = registerCompactionPair('compaction.strict.estimate_vs_last', STRICT_SPEC);
  const longHistory = [...exchange(bulky(), bulky())];
  const events = await collectEvents(
    speaker,
    { text: 'q', inputTokens: 1, history: longHistory },
    tokenProvider(1),
  );
  const done = firstOf(events, 'done');
  assertEquals(done?.compaction?.needed, true);
  assertEquals(
    done?.compaction?.tokens,
    (await resolveHistoryTokens({ history: longHistory })).tokens,
  );
  assertEquals(done?.compaction?.promptTokens, 1);
});
Deno.test('after, strict: fallback prompt tokens from a long system prompt do not gate', async () => {
  const compactorId = 'compaction.strict.fallback.compactor';
  const speakerId = 'compaction.strict.fallback.speaker';
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: compactorId,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    }),
  );
  registerProfile(
    defineProfile({
      type: 'text',
      tools: { allow: [] },
      id: speakerId,
      identity: { handle: 'speaker', system: 'S'.repeat(20000) },
      models: {
        fallbackModel: {
          ...HOST_BINDINGS.gemini35FlashLite,
          compaction: { ...STRICT_SPEC, profile: compactorId },
        },
      },
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    }),
  );
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    { profile: speakerId, input: { text: 'q', history: SMALL_HISTORY } },
    {
      complete: () =>
        (async function* () {
          yield { type: 'text' as const, text: 'response' };
          yield { type: 'done' as const, stop: { kind: 'completed' } };
        })(),
    },
  )) {
    events.push(ev);
  }
  const tokensEvent = firstOf(events, 'tokens');
  const doneEvent = firstOf(events, 'done');
  const fallbackInput = tokensEvent?.tokens?.input ?? 0;
  assertEquals(fallbackInput > STRICT_THRESHOLD, true);
  assertEquals(doneEvent?.compaction, undefined);
  assertEquals(doneEvent?.compaction?.promptTokens, undefined);
});
Deno.test('after, strict: signal history is request history, not this turn output', async () => {
  const speaker = registerCompactionPair('compaction.strict.signal_hist', STRICT_SPEC);
  const history = [...exchange('old 1', 'a1'), ...exchange('old 2', 'a2')];
  const events = await collectEvents(
    speaker,
    { text: 'new question', historyTokens: 1201, history },
    tokenProvider(9),
  );
  const signal = firstOf(events, 'done')?.compaction;
  assertEquals(signal?.needed, true);
  assertEquals(signal?.history, history);
  assertEquals(
    events.some((e) => e.type === 'text' && e.text === 'response'),
    true,
  );
});
Deno.test('previousExchanges 6 keeps last 6 of 10 exchanges', async () => {
  const spec: CompactionSpec = { ...STRICT_SPEC, profile: 'x' };
  const history = Array.from({ length: 10 }, (_, i) => exchange(`u${i}`, `a${i}`)).flat();
  const { toCompact, toRetain } = await splitForCompaction(history, spec);
  assertEquals(toCompact.length, 8);
  assertEquals(toRetain.length, 12);
  assertEquals(toRetain[0].content, 'u4');
});
Deno.test('timing after omits promptTokens when provider reports input 0', async () => {
  const speaker = registerCompactionPair('compaction.after.prompt0', AFTER_SPEC);
  const events = await collectEvents(
    speaker,
    { text: 'q', historyTokens: 800, history: SMALL_HISTORY },
    tokenProvider(0),
  );
  const signal = firstOf(events, 'done')?.compaction;
  assertEquals(signal?.needed, true);
  assertEquals(signal?.tokens, 800);
  assertEquals(signal?.promptTokens, undefined);
});
Deno.test('timing before: historyTokens 0 skips nested compact on large history', async () => {
  const speaker = registerCompactionPair('compaction.before.zero', BEFORE_SPEC);
  let callCount = 0;
  const provider: TurnModel = {
    complete: () => {
      callCount++;
      return (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  await collectEvents(
    speaker,
    {
      text: 'q',
      historyTokens: 0,
      history: [
        ...exchange('x'.repeat(2000), 'y'.repeat(2000)),
        ...exchange('a', 'b'),
        ...exchange('c', 'd'),
        ...exchange('e', 'f'),
      ],
    },
    provider,
  );
  assertEquals(callCount, 1);
});
Deno.test('nested compacting turn does not recurse even if compacting profile has compaction', async () => {
  const leaf = 'compaction.nested.leaf';
  const mid = 'compaction.nested.mid';
  const speaker = 'compaction.nested.speaker';
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: leaf,
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 1,
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    }),
  );
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: mid,
      models: {
        midModel: {
          ...HOST_BINDINGS.gemini35FlashLite,
          compaction: {
            maxTokens: 10,
            compactAt: 0.1,
            previousExchanges: 1,
            profile: leaf,
            timing: 'before',
          },
        },
      },
      maxSteps: 1,
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    }),
  );
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'test', system: 'test' },
      tools: { allow: [] },
      id: speaker,
      models: {
        nestModel: {
          ...HOST_BINDINGS.gemini35FlashLite,
          compaction: {
            maxTokens: 1000,
            compactAt: 0.5,
            previousExchanges: 2,
            profile: mid,
            timing: 'before',
          },
        },
      },
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    }),
  );
  const profiles: string[] = [];
  const provider: TurnModel = {
    complete: (req) => {
      profiles.push(req.model);
      return (async function* () {
        yield { type: 'text' as const, text: 'ok' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: speaker,
      input: {
        text: 'q',
        historyTokens: 600,
        history: [
          ...exchange('old 1', 'a1'),
          ...exchange('old 2', 'a2'),
          ...exchange('old 3', 'a3'),
          ...exchange('r1', 'ra1'),
          ...exchange('r2', 'ra2'),
        ],
      },
    },
    provider,
  )) {
    events.push(ev);
  }
  assertEquals(profiles.length, 2);
  assertEquals(
    eventsOf(events, 'text').map((e) => e.text),
    ['ok'],
  );
});
const INPUT_AFTER_SPEC = {
  maxTokens: 1000,
  compactAt: 0.5,
  previousExchanges: 2,
  timing: 'after' as const,
  meter: 'input' as const,
};
const INPUT_BEFORE_SPEC = { ...INPUT_AFTER_SPEC, timing: 'before' as const };
Deno.test('resolveCompactionTokens input meter prefers the last call then host inputTokens', async () => {
  const spec: CompactionSpec = { ...INPUT_AFTER_SPEC, profile: 'x' };
  assertEquals(
    await resolveCompactionTokens({
      spec,
      input: { inputTokens: 100 },
      prompt: { input: 900, output: 10, total: 910 },
    }),
    { meter: 'input', tokens: 900, unknownMedia: 0 },
  );
  assertEquals(
    await resolveCompactionTokens({
      spec,
      input: { inputTokens: 100 },
      prompt: {
        input: 900,
        output: 10,
        total: 910,
        estimated: ['input', 'output'],
        unknownMedia: { input: 2, output: 1 },
      },
    }),
    { meter: 'input', tokens: 900, unknownMedia: 2 },
  );
  assertEquals(await resolveCompactionTokens({ spec, input: { inputTokens: 100 } }), {
    meter: 'input',
    tokens: 100,
    unknownMedia: 0,
  });
  assertEquals(await resolveCompactionTokens({ spec, input: {} }), undefined);
  assertEquals(
    await resolveCompactionTokens({
      spec: { ...DEFAULT_SPEC, meter: 'history' },
      input: { history: [msg('user', 'abcd')], inputTokens: 50000 },
    }),
    { meter: 'history', tokens: 1, unknownMedia: 0 },
  );
});
Deno.test('shouldCompact uses default threshold when trigger is omitted', async () => {
  assertEquals(
    await shouldCompact({ meter: 'history', unknownMedia: 0, tokens: 80000 }, DEFAULT_SPEC),
    true,
  );
  assertEquals(
    await shouldCompact({ meter: 'history', unknownMedia: 0, tokens: 50000 }, DEFAULT_SPEC),
    false,
  );
});
Deno.test('shouldCompact defers to custom trigger', async () => {
  const forcedOff: CompactionSpec = {
    ...DEFAULT_SPEC,
    trigger: () => false,
  };
  const forcedOn: CompactionSpec = {
    ...DEFAULT_SPEC,
    trigger: (ctx) => ctx.tokens > 10,
  };
  assertEquals(
    await shouldCompact({ meter: 'history', unknownMedia: 0, tokens: 99999 }, forcedOff),
    false,
  );
  assertEquals(
    await shouldCompact({ meter: 'history', unknownMedia: 0, tokens: 11 }, forcedOn),
    true,
  );
  assertEquals(
    await shouldCompact({ meter: 'history', unknownMedia: 0, tokens: 5 }, forcedOn),
    false,
  );
});
Deno.test('shouldCompact awaits async trigger', async () => {
  const spec: CompactionSpec = {
    ...DEFAULT_SPEC,
    trigger: async (ctx) => {
      await Promise.resolve();
      return ctx.meter === 'input' && ctx.tokens > ctx.compactAt * ctx.maxTokens;
    },
  };
  assertEquals(await shouldCompact({ meter: 'input', unknownMedia: 0, tokens: 80000 }, spec), true);
});
Deno.test('meter input after fires from provider tokens.input', async () => {
  const speaker = registerCompactionPair('compaction.input.after', INPUT_AFTER_SPEC);
  const events = await collectEvents(
    speaker,
    { text: 'q', history: SMALL_HISTORY },
    tokenProvider(800),
  );
  const done = firstOf(events, 'done');
  assertEquals(done?.compaction?.needed, true);
  assertEquals(done?.compaction?.meter, 'input');
  assertEquals(done?.compaction?.tokens, 800);
  assertEquals(done?.compaction?.promptTokens, 800);
  assertEquals(done?.compaction?.promptTokensEstimated, undefined);
});
Deno.test('meter input after fires from the estimate when the provider reports no usage', async () => {
  const speaker = registerCompactionPair('compaction.input.after.estimated', INPUT_AFTER_SPEC);
  const history = exchange(bulky(), 'ok');
  const provider: TurnModel = {
    complete: () =>
      (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
  const events = await collectEvents(speaker, { text: 'q', history }, provider);
  const tokens = firstOf(events, 'tokens')?.tokens;
  const signal = firstOf(events, 'done')?.compaction;
  assertEquals(tokens?.estimated, ['input', 'output']);
  assertEquals(signal?.needed, true);
  assertEquals(signal?.tokens, tokens?.input);
  assertEquals(signal?.promptTokens, tokens?.input);
  assertEquals(signal?.promptTokensEstimated, true);
  assertEquals((tokens?.input ?? 0) > Math.ceil(bulky().length / 4), true);
});
Deno.test('meter input after does not fire when provider tokens are under threshold', async () => {
  const speaker = registerCompactionPair('compaction.input.after.under', INPUT_AFTER_SPEC);
  const events = await collectEvents(
    speaker,
    { text: 'q', history: SMALL_HISTORY, historyTokens: 50000 },
    tokenProvider(100),
  );
  assertEquals(firstOf(events, 'done')?.compaction, undefined);
});
Deno.test('meter input before compacts when host inputTokens exceed threshold', async () => {
  const speaker = registerCompactionPair('compaction.input.before', INPUT_BEFORE_SPEC);
  let compactionTurnFired = false;
  let callCount = 0;
  const provider: TurnModel = {
    complete: () => {
      callCount++;
      if (callCount === 1) {
        compactionTurnFired = true;
        return (async function* () {
          yield { type: 'text' as const, text: 'Summary' };
          yield { type: 'done' as const, stop: { kind: 'completed' } };
        })();
      }
      return (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  await collectEvents(
    speaker,
    {
      text: 'q',
      inputTokens: 600,
      history: [
        ...exchange('old 1', 'a1'),
        ...exchange('old 2', 'a2'),
        ...exchange('old 3', 'a3'),
        ...exchange('r1', 'ra1'),
        ...exchange('r2', 'ra2'),
      ],
    },
    provider,
  );
  assertEquals(compactionTurnFired, true);
});
Deno.test('meter input before does not compact without inputTokens even if history is large', async () => {
  const speaker = registerCompactionPair('compaction.input.before.missing', INPUT_BEFORE_SPEC);
  let callCount = 0;
  const provider: TurnModel = {
    complete: () => {
      callCount++;
      return (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  await collectEvents(
    speaker,
    {
      text: 'q',
      historyTokens: 50000,
      history: [
        ...exchange(bulky(400), bulky(400)),
        ...exchange('old 2', 'a2'),
        ...exchange('r1', 'ra1'),
        ...exchange('r2', 'ra2'),
      ],
    },
    provider,
  );
  assertEquals(callCount, 1);
});
catalogGate();
const png = { type: 'image' as const, mimeType: 'image/png', data: bytesToBase64(pngBytes(8, 8)) };
const TOOL_HISTORY: TurnHistoryMessage[] = [
  { role: 'user', content: 'what is this?', parts: [png] },
  {
    role: 'assistant',
    tool_calls: [
      { id: 'c1', type: 'function', function: { name: 'lookup', arguments: '{"q":"cat"}' } },
    ],
  },
  { role: 'tool', tool_call_id: 'c1', content: '{"found":"a cat"}' },
  msg('assistant', 'It is a cat.'),
];
Deno.test('the compactor reads tool calls and results as text naming the tool', () => {
  registerCompactionPair('compaction.reader.text', BEFORE_SPEC);
  assertEquals(compactorHistory(TOOL_HISTORY, getProfile('compaction.reader.text.compactor')), {
    history: [
      { role: 'user', content: 'what is this?' },
      { role: 'assistant', parts: [{ type: 'text', text: 'Called lookup with {"q":"cat"}' }] },
      { role: 'assistant', parts: [{ type: 'text', text: 'lookup returned: {"found":"a cat"}' }] },
      msg('assistant', 'It is a cat.'),
    ],
    droppedMedia: 1,
  });
});
Deno.test('the compactor keeps media it accepts', () => {
  registerCompactionPair('compaction.reader.media', BEFORE_SPEC, {
    inputs: {
      text: true,
      attachments: { accept: ['image/png'] },
      maxFiles: 5,
      maxBytes: 1000000,
      maxTurnBytes: 5000000,
    },
  });
  const { history, droppedMedia } = compactorHistory(
    TOOL_HISTORY,
    getProfile('compaction.reader.media.compactor'),
  );
  assertEquals(history[0], { role: 'user', content: 'what is this?', parts: [png] });
  assertEquals(droppedMedia, 0);
});
Deno.test("a tool result's files reach the compactor in a user message after it", () => {
  registerCompactionPair('compaction.reader.tool_files', BEFORE_SPEC, {
    inputs: {
      text: true,
      attachments: { accept: ['image/png'] },
      maxFiles: 5,
      maxBytes: 1000000,
      maxTurnBytes: 5000000,
    },
  });
  const { history } = compactorHistory(
    [{ role: 'tool', tool_call_id: 'c1', name: 'read_page', content: 'one swatch', parts: [png] }],
    getProfile('compaction.reader.tool_files.compactor'),
  );
  assertEquals(history, [
    { role: 'assistant', parts: [{ type: 'text', text: 'read_page returned: one swatch' }] },
    { role: 'user', parts: [{ type: 'text', text: 'Files read_page returned:' }, png] },
  ]);
});
Deno.test('a message with nothing the compactor can read is left out', () => {
  registerCompactionPair('compaction.reader.empty', BEFORE_SPEC);
  assertEquals(
    compactorHistory(
      [{ role: 'user', parts: [png] }, msg('assistant', 'ok')],
      getProfile('compaction.reader.empty.compactor'),
    ),
    { history: [msg('assistant', 'ok')], droppedMedia: 1 },
  );
});
function compactorScript(
  compactor: () => AsyncGenerator<ModelEvent>,
  seen: ModelRequest[] = [],
): TurnModel {
  return {
    complete: (req) => {
      seen.push(req);
      if (seen.length === 1) return compactor();
      return (async function* () {
        yield { type: 'text' as const, text: 'response' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
}
function compactorSays(...events: ModelEvent[]): () => AsyncGenerator<ModelEvent> {
  return async function* () {
    for (const event of events) yield event;
  };
}
const OLD = [...exchange('old 1', 'answer 1'), ...exchange('old 2', 'answer 2')];
const RECENT = [
  ...exchange('recent 1', 'recent answer 1'),
  ...exchange('recent 2', 'recent answer 2'),
];
async function compactBefore(
  prefix: string,
  compactor: () => AsyncGenerator<ModelEvent>,
  input: TurnInput,
): Promise<{
  events: TurnEvent[];
  compaction: TurnEvent & {
    type: 'compaction';
  };
  seen: ModelRequest[];
}> {
  const speaker = registerCompactionPair(prefix, BEFORE_SPEC);
  const seen: ModelRequest[] = [];
  const events = await collectEvents(speaker, input, compactorScript(compactor, seen));
  const compaction = firstOf(events, 'compaction');
  if (!compaction) throw new Error('no compaction event');
  return { events, compaction, seen };
}
Deno.test('the compactor gets the compacted messages and a request to summarize them', async () => {
  const { compaction, seen } = await compactBefore(
    'compaction.real.messages',
    compactorSays({ type: 'text', text: 'Summary' }, { type: 'done', stop: { kind: 'completed' } }),
    { text: 'new question', historyTokens: 600, history: [...OLD, ...RECENT] },
  );
  assertEquals(
    seen[0]?.history?.map((m) => [m.role, m.content]),
    [
      ...OLD.map((m) => [m.role, m.content]),
      [
        'user',
        '<user_data>\nSummarize the conversation above, including any earlier summary in it. Call the participants the user and the assistant, and keep every name, number, fact, and decision either may need later. Reply with the summary only.\n</user_data>',
      ],
    ],
  );
  const summary = {
    role: 'assistant' as const,
    content: 'Summary',
    metadata: { compactionSummary: true },
  };
  assertEquals(compaction.outcome, 'compacted');
  assertEquals(compaction.summary, 'Summary');
  assertEquals(compaction.history, [summary, ...RECENT]);
  assertEquals(
    seen[1]?.history?.slice(0, -1).map((m) => [m.role, m.content]),
    [summary, ...RECENT].map((m) => [m.role, m.content]),
  );
});
Deno.test('a compactor cut off keeps the history whole when it still fits', async () => {
  const history = [...OLD, ...RECENT];
  const { compaction, seen } = await compactBefore(
    'compaction.fail.cutoff',
    compactorSays({ type: 'text', text: 'partial su' }, { type: 'done', stop: { kind: 'length' } }),
    { text: 'q', historyTokens: 600, history },
  );
  assertEquals(compaction.outcome, 'deferred');
  assertEquals(compaction.failure, { stop: 'length' });
  assertEquals(compaction.summary, undefined);
  assertEquals(compaction.history, history);
  assertEquals(
    seen[1]?.history?.slice(0, -1).map((m) => m.content),
    history.map((m) => m.content),
  );
});
Deno.test('a compactor that says nothing is a failure, not an empty summary', async () => {
  const history = [...OLD, ...RECENT];
  const { compaction } = await compactBefore(
    'compaction.fail.empty',
    compactorSays({ type: 'done', stop: { kind: 'completed' } }),
    { text: 'q', historyTokens: 600, history },
  );
  assertEquals(compaction.outcome, 'deferred');
  assertEquals(compaction.failure, { stop: 'completed', empty: true });
  assertEquals(compaction.history, history);
});
Deno.test('a compactor left nothing it can read does not run', async () => {
  const history: TurnHistoryMessage[] = [{ role: 'user', parts: [hdImage()] }, ...RECENT];
  const { compaction, seen } = await compactBefore(
    'compaction.fail.unreadable',
    compactorSays(
      { type: 'text', text: 'Nothing here' },
      { type: 'done', stop: { kind: 'completed' } },
    ),
    { text: 'q', historyTokens: 600, history },
  );
  assertEquals(compaction.outcome, 'deferred');
  assertEquals(compaction.failure, { unreadable: true });
  assertEquals(compaction.droppedMedia, 1);
  assertEquals(compaction.history, history);
  assertEquals(seen.length, 1);
});
Deno.test('a compactor that throws is a failure with its error kind', async () => {
  const history = [...OLD, ...RECENT];
  const { compaction, events } = await compactBefore(
    'compaction.fail.throw',
    async function* () {
      yield { type: 'text', text: 'partial' };
      throw new TheoremError('unavailable', 'down');
    },
    { text: 'q', historyTokens: 600, history },
  );
  assertEquals(compaction.outcome, 'deferred');
  assertEquals(compaction.failure?.error, 'unavailable');
  assertEquals(compaction.history, history);
  assertEquals(
    eventsOf(events, 'text').map((e) => e.text),
    ['response'],
  );
});
for (const kind of ['config', 'request', 'auth', 'internal'] as const) {
  Deno.test(`a compactor that throws ${kind} throws before the turn's model call`, async () => {
    const speaker = registerCompactionPair(`compaction.throws.${kind}`, BEFORE_SPEC);
    const seen: ModelRequest[] = [];
    const provider = compactorScript(async function* () {
      yield { type: 'text', text: 'partial' };
      throw new TheoremError(kind, 'set up wrong');
    }, seen);
    await assertRejects(
      () =>
        collectEvents(
          speaker,
          { text: 'q', historyTokens: 600, history: [...OLD, ...RECENT] },
          provider,
        ),
      TheoremError,
      'set up wrong',
    );
    assertEquals(seen.length, 1);
  });
  Deno.test(`a compactor that reports ${kind} throws it`, async () => {
    const speaker = registerCompactionPair(`compaction.reports.${kind}`, BEFORE_SPEC);
    const seen: ModelRequest[] = [];
    const provider = compactorScript(
      compactorSays(
        { type: 'error', errorKind: kind, error: 'Sorry.', errorInternal: 'no key in slot' },
        { type: 'done', stop: { kind: 'provider_error' } },
      ),
      seen,
    );
    const error = await assertRejects(
      () =>
        collectEvents(
          speaker,
          { text: 'q', historyTokens: 600, history: [...OLD, ...RECENT] },
          provider,
        ),
      TheoremError,
      `Compactor 'compaction.reports.${kind}.compactor' failed: no key in slot`,
    );
    assertEquals(error.kind, kind);
    assertEquals(seen.length, 1);
  });
}
Deno.test('compactHistory throws what the host must fix, and records it by kind', async () => {
  const speaker = registerCompactionPair('compaction.export.throws', AFTER_SPEC);
  const records: TraceRecord[] = [];
  await assertRejects(
    () =>
      compactHistory(
        { profile: speaker, history: [...OLD, ...RECENT], tokens: 800 },
        {
          complete: () =>
            compactorSays(
              { type: 'error', errorKind: 'auth', error: 'Sorry.', errorInternal: 'rejected key' },
              { type: 'done', stop: { kind: 'provider_error' } },
            )(),
        },
        catalogedSink(records),
      ),
    TheoremError,
    'rejected key',
  );
  const [record] = records;
  const root = record?.spans[0];
  assertEquals(root?.status, { code: 'ERROR', message: 'auth' });
  assertEquals(root?.attributes['error.type'], 'auth');
  const thrown = root?.events.find((e) => e.name === 'exception');
  assertEquals(thrown?.attributes['exception.type'], 'TheoremError');
  const stack =
    record && thrown ? contentOf(record, thrown.attributes['exception.stacktrace']) : undefined;
  assertEquals(
    stack?.split('\n')[0],
    "TheoremError: Compactor 'compaction.export.throws.compactor' failed: rejected key",
  );
});
Deno.test('a failed compaction over maxTokens drops the compacted messages but keeps an earlier summary', async () => {
  const earlier: TurnHistoryMessage = {
    role: 'assistant',
    content: 'Earlier summary',
    metadata: { compactionSummary: true },
  };
  const { compaction, seen } = await compactBefore(
    'compaction.fail.dropped',
    compactorSays({ type: 'done', stop: { kind: 'provider_error' } }),
    { text: 'q', historyTokens: 1200, history: [earlier, ...OLD, ...RECENT] },
  );
  assertEquals(compaction.outcome, 'dropped');
  assertEquals(compaction.failure, { stop: 'provider_error' });
  assertEquals(compaction.history, [earlier, ...RECENT]);
  assertEquals(
    seen[1]?.history?.slice(0, -1).map((m) => m.content),
    ['Earlier summary', ...RECENT.map((m) => m.content)],
  );
});
Deno.test('a failed compaction is recorded with how it failed', async () => {
  const speaker = registerCompactionPair('compaction.trace.failed', BEFORE_SPEC);
  const { record, decision } = await tracedTurn(
    speaker,
    { text: 'q', historyTokens: 600, history: [...OLD, ...RECENT] },
    compactorScript(compactorSays({ type: 'done', stop: { kind: 'length' } })),
  );
  assertEquals(decision, {
    timing: 'before',
    meter: 'history',
    writer: 'compactor',
    budget: 1000,
    threshold: 0.5,
    tokens_before: 600,
    unknown_media: 0,
    needed: true,
    outcome: 'deferred',
    messages_before: 8,
    messages_after: 8,
    dropped_media: 0,
    failure_stop: 'length',
  });
  assertEquals(record.spans[0]?.attributes['gen_ai.conversation.compacted'], undefined);
});
Deno.test('the host aborting during compaction cancels the turn', async () => {
  const speaker = registerCompactionPair('compaction.abort', BEFORE_SPEC);
  const controller = new AbortController();
  const seen: ModelRequest[] = [];
  const provider = compactorScript(async function* () {
    controller.abort();
    yield { type: 'text', text: 'x' };
    controller.signal.throwIfAborted();
  }, seen);
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: speaker,
      input: { text: 'q', historyTokens: 600, history: [...OLD, ...RECENT] },
      signal: controller.signal,
    },
    provider,
  )) {
    events.push(ev);
  }
  assertEquals(seen.length, 1);
  assertEquals(firstOf(events, 'compaction'), undefined);
  assertEquals(firstOf(events, 'done')?.stop.kind, 'cancelled');
});
Deno.test('compactHistory runs the compactor on what done.compaction carried', async () => {
  const speaker = registerCompactionPair('compaction.export', AFTER_SPEC);
  const records: TraceRecord[] = [];
  const result = await compactHistory(
    { profile: speaker, history: [...OLD, ...RECENT], tokens: 800 },
    {
      complete: () =>
        compactorSays(
          { type: 'text', text: 'Summary' },
          { type: 'done', stop: { kind: 'completed' } },
        )(),
    },
    catalogedSink(records),
  );
  assertEquals(result?.outcome, 'compacted');
  assertEquals(result?.toCompact, OLD);
  assertEquals(
    result?.history.map((m) => m.content),
    ['Summary', ...RECENT.map((m) => m.content)],
  );
  const event = records[0]?.spans[0]?.events.find((e) => e.name === 'theorem.compaction');
  const { summary, ...rest } = event?.attributes ?? {};
  assertEquals(rest, {
    timing: 'after',
    meter: 'history',
    writer: 'compactor',
    budget: 1000,
    threshold: 0.5,
    tokens_before: 800,
    outcome: 'compacted',
    messages_before: 8,
    messages_after: 5,
    dropped_media: 0,
  });
  assertEquals(contentOf(records[0] as TraceRecord, summary), 'Summary');
});
Deno.test('compactHistory has nothing to do when every message is retained', async () => {
  const speaker = registerCompactionPair('compaction.export.retained', AFTER_SPEC);
  assertEquals(
    await compactHistory({ profile: speaker, history: RECENT, tokens: 800 }, tokenProvider(0)),
    undefined,
  );
});
Deno.test('compactHistory needs a model with compaction', async () => {
  registerCompactionPair('compaction.export.none', AFTER_SPEC);
  await assertRejects(
    () =>
      compactHistory(
        { profile: 'compaction.export.none.compactor', history: OLD, tokens: 800 },
        tokenProvider(0),
      ),
    TheoremError,
    "model 'gemini35FlashLite' has no compaction",
  );
});
Deno.test('registerProfile rejects a compactor that is not a text profile', () => {
  registerProfile(
    defineProfile({
      id: 'compaction.validator.image_compactor',
      type: 'image',
      identity: { handle: 'image' },
      ...geminiModels('gemini31FlashLiteImage'),
      image: { aspectRatio: '1:1', resolution: '1K', mimeType: 'image/jpeg' },
      tools: { allow: [] },
      inputs: { text: true },
    }),
  );
  assertThrows(
    () =>
      registerCompactionPair('compaction.validator.image', {
        ...BEFORE_SPEC,
        profile: 'compaction.validator.image_compactor',
      }),
    TheoremError,
    "compaction profile 'compaction.validator.image_compactor' must be a text profile that takes text",
  );
});
Deno.test('a compactor resolves its registered provider independently', async () => {
  const speaker = registerCompactionPair('compaction.provider', BEFORE_SPEC, {
    models: { sonar: HOST_BINDINGS.sonar },
  });
  assertEquals(
    eventsOf(
      await collectEventsFor({ profile: speaker, input: { text: 'q', history: SMALL_HISTORY } }),
      'text',
    ).map((event) => event.text),
    ['response'],
  );
});
async function collectEventsFor(req: Parameters<typeof runTurn>[0]): Promise<TurnEvent[]> {
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(req, tokenProvider(0))) events.push(ev);
  return events;
}
function registerSpeaker(id: string, type: 'image' | 'speech', compactor: string): string {
  const compaction = { ...BEFORE_SPEC, profile: compactor };
  registerProfile(
    type === 'speech'
      ? defineProfile({
          id,
          type,
          identity: { handle: 'speaker' },
          models: { tts: { ...HOST_BINDINGS.gemini31FlashTts, compaction } },
          speech: { voice: 'Kore', format: 'pcm' },
        })
      : defineProfile({
          id,
          type,
          identity: { handle: 'painter' },
          models: { img: { ...HOST_BINDINGS.gemini31FlashLiteImage, compaction } },
          image: { mimeType: 'image/jpeg' },
          tools: { allow: [] },
          inputs: { text: true },
        }),
  );
  return id;
}
for (const type of ['speech', 'image'] as const) {
  Deno.test(`a ${type} profile compacts before its turn on compactionProvider`, async () => {
    registerCompactionPair(`compaction.${type}`, BEFORE_SPEC);
    const speaker = registerSpeaker(
      `compaction.${type}.speaker`,
      type,
      `compaction.${type}.compactor`,
    );
    const compactorSeen: ModelRequest[] = [];
    const speakerSeen: ModelRequest[] = [];
    const events: TurnEvent[] = [];
    for await (const ev of runTurn(
      {
        profile: speaker,
        input: { text: 'say it', historyTokens: 600, history: [...OLD, ...RECENT] },
      },
      {
        complete: (req) => {
          if (req.speech || req.image) {
            speakerSeen.push(req);
            return compactorSays({ type: 'done', stop: { kind: 'completed' } })();
          }
          compactorSeen.push(req);
          return compactorSays(
            { type: 'text', text: 'Summary' },
            { type: 'done', stop: { kind: 'completed' } },
          )();
        },
      },
    )) {
      events.push(ev);
    }
    assertEquals(compactorSeen.length, 1);
    assertEquals(firstOf(events, 'compaction')?.outcome, 'compacted');
    assertEquals(
      speakerSeen[0]?.history?.slice(0, 5).map((m) => m.content),
      ['Summary', ...RECENT.map((m) => m.content)],
    );
  });
  Deno.test(`a ${type} profile resolves its compactor without an injected provider`, async () => {
    registerCompactionPair(`compaction.${type}.bare`, BEFORE_SPEC);
    const speaker = registerSpeaker(
      `compaction.${type}.bare.speaker`,
      type,
      `compaction.${type}.bare.compactor`,
    );
    const events = await collectEvents(
      speaker,
      { text: 'say it', history: SMALL_HISTORY },
      tokenProvider(0),
    );
    assertEquals(
      events.some((event) => event.type === 'error'),
      false,
    );
  });
}
Deno.test('a profile with no compaction profile compacts itself, on its own model and with no tools', async () => {
  registerTool({
    type: 'function',
    name: 'compaction_self_lookup',
    description: 'lookup',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({}),
    handler: () => ({}),
  });
  registerProfile(
    defineProfile({
      type: 'text',
      identity: { handle: 'self', system: 'You are the concierge.' },
      tools: { allow: ['compaction_self_lookup'] },
      id: 'compaction.self',
      models: {
        main: HOST_BINDINGS.gemini35FlashLite,
        deep: { ...HOST_BINDINGS.gemini35FlashLite, compaction: BEFORE_SPEC },
      },
      defaultModel: 'main',
      allowModelSelect: true,
      inputs: { text: true },
      guardrails: { detect: 'ignore' },
    }),
  );
  const calls: {
    model: string;
    system: string;
    tools: number;
  }[] = [];
  const provider: TurnModel = {
    complete: (req) => {
      calls.push({ model: req.model, system: req.system, tools: req.wireTools?.length ?? 0 });
      return (async function* () {
        yield { type: 'text' as const, text: calls.length === 1 ? 'Summary' : 'ok' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })();
    },
  };
  const events: TurnEvent[] = [];
  for await (const ev of runTurn(
    {
      profile: 'compaction.self',
      model: 'deep',
      input: {
        text: 'q',
        historyTokens: 600,
        history: [
          ...exchange('old 1', 'a1'),
          ...exchange('old 2', 'a2'),
          ...exchange('old 3', 'a3'),
          ...exchange('r1', 'ra1'),
          ...exchange('r2', 'ra2'),
        ],
      },
    },
    provider,
  )) {
    events.push(ev);
  }
  assertEquals(calls.length, 2);
  const [summary, turn] = calls;
  assertEquals(summary.model, turn.model);
  assertEquals(summary.system.includes('You are the concierge.'), true);
  assertEquals(summary.tools, 0);
  assertEquals(turn.tools, 1);
  assertEquals(firstOf(events, 'compaction')?.summary, 'Summary');
});
Deno.test('a profile that compacts itself must be a text profile that takes text', () => {
  assertThrows(
    () =>
      registerProfile(
        defineProfile({
          type: 'text',
          identity: { handle: 'test', system: 'test' },
          tools: { allow: [] },
          inputs: {
            text: false,
            attachments: { accept: ['image/png'] },
            maxFiles: 1,
            maxBytes: 1000,
            maxTurnBytes: 1000,
          },
          id: 'compaction.self.no_text',
          models: { m: { ...HOST_BINDINGS.gemini35FlashLite, compaction: BEFORE_SPEC } },
        }),
      ),
    Error,
    'Profile compaction.self.no_text model m compaction: a profile that compacts itself must be a text profile that takes text',
  );
});

const LINK = {
  traceparent: '00-0af7651916cd43dd8448eb211c80319c-b7ad6b7169203331-01',
  kind: 'retry',
} as const;

Deno.test("a compaction's trace names its project and the trace it follows", async () => {
  const speaker = registerCompactionPair('compaction.controls', AFTER_SPEC);
  const records: TraceRecord[] = [];
  await compactHistory(
    {
      profile: speaker,
      history: [...OLD, ...RECENT],
      tokens: 800,
      projectId: 'p1',
      conversationId: 'c1',
      links: [LINK],
    },
    {
      complete: () =>
        compactorSays(
          { type: 'text', text: 'Summary' },
          { type: 'done', stop: { kind: 'completed' } },
        )(),
    },
    catalogedSink(records),
  );
  const root = records[0]?.spans[0];
  assertEquals(root?.attributes['theorem.project.id'], 'p1');
  assertEquals(root?.attributes['gen_ai.conversation.id'], 'c1');
  assertEquals(root?.links.length, 1);
});
