import { assertEquals, assertThrows } from '@std/assert';
import {
  anthropicProvider,
  type CompactionSpec,
  createKernelScope,
  defineProfile,
  openRouterProvider,
  TheoremError,
} from '../../mod.ts';
import { providerSplit } from '../../src/kernel/engine/compaction.ts';
import { summaryMessage } from '../../src/kernel/interaction-parts.ts';
import type { TurnHistoryMessage } from '../../src/kernel/types.ts';

const user = (content: string): TurnHistoryMessage => ({ role: 'user', content });
const reply = (content: string): TurnHistoryMessage => ({ role: 'assistant', content });

Deno.test("a provider's summary ends before the model's last reply, which is kept", () => {
  const split = providerSplit({
    toCompact: [user('One.'), reply('1'), user('Two.'), reply('2')],
    toRetain: [user('Three.')],
  });
  assertEquals(split, {
    toCompact: [user('One.'), reply('1'), user('Two.')],
    toRetain: [reply('2'), user('Three.')],
  });
});

Deno.test('a provider is not asked where its summary has no reply to stand before', () => {
  const kept = [user('Three.')];
  const calls = { ...reply(''), tool_calls: [{ id: 'c1' }] } as TurnHistoryMessage;
  const cases: [string, TurnHistoryMessage[], TurnHistoryMessage[]][] = [
    ['nothing is kept', [user('One.'), reply('1')], []],
    ['a system message leads', [{ role: 'system', content: 'S' }, user('One.'), reply('1')], kept],
    ['the last message is a question', [user('One.')], kept],
    ['the last reply waits for a tool', [user('One.'), calls], kept],
    ['the reply answers nothing', [reply('1')], kept],
    ['only a summary comes before it', [summaryMessage('Earlier.'), reply('1')], kept],
  ];
  for (const [why, toCompact, toRetain] of cases)
    assertEquals([why, providerSplit({ toCompact, toRetain })], [why, undefined]);
});

Deno.test("writer 'provider' registers only on a model whose provider writes summaries", () => {
  const scope = createKernelScope();
  const claude = scope.providers.register(anthropicProvider, { keySlot: 'anthropic' });
  const router = scope.providers.register(openRouterProvider, { keySlot: 'openrouter' });
  const compaction: CompactionSpec = {
    timing: 'after',
    writer: 'provider',
    maxTokens: 1_000,
    compactAt: 0.5,
    previousExchanges: 1,
  };
  const register = (id: string, model: ReturnType<typeof claude.model>) =>
    scope.profiles.register(
      defineProfile({
        id,
        type: 'text',
        identity: { handle: 'Worker', system: 'Be brief.' },
        models: { main: { ...model, compaction } },
        inputs: { text: true },
        tools: { allow: [] },
      }),
    );
  register('claude', claude.model('anthropicMessages', 'claude-haiku-5-5'));
  for (const model of [
    claude.model('anthropicMessages', 'claude-haiku-4-5'),
    router.model('openRouterOpenAi', 'openai/gpt-5'),
  ])
    assertThrows(
      () => register('refused', model as ReturnType<typeof claude.model>),
      TheoremError,
      'writes no summaries',
    );
});
