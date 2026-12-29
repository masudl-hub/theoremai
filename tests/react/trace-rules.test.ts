import { assertEquals } from '@std/assert';
import {
  checkLine,
  checkMarkLabel,
  countedTitle,
  hitLine,
  passLine,
  slowStepName,
  traceCostText,
  traceSumText,
  traceTimeText,
  traceTokensText,
  traceTokensTip,
  turnStats,
} from '../../react/src/ui/trace-rules.ts';
import { defaultLabels as t } from './default-labels.ts';

const TOTALS = { spans: 3, errors: 0, durationMs: 1500, calls: 2 };
const keys = (stats: { key: string }[]) => stats.map((stat) => stat.key);

Deno.test('turnStats - leaves out what the trace did not record', () => {
  assertEquals(keys(turnStats(t, 'en', TOTALS, 1)), ['duration', 'steps']);
  assertEquals(keys(turnStats(t, 'en', { ...TOTALS, calls: 0 }, 1)), ['duration']);
});

Deno.test('turnStats - counts a failure in place of the calls and tools', () => {
  const fine = turnStats(t, 'en', TOTALS, 1).at(-1);
  assertEquals([fine?.value, fine?.isFailed], ['3', false]);
  const failed = turnStats(t, 'en', { ...TOTALS, calls: 0, errors: 1 }, 1).at(-1);
  assertEquals([failed?.key, failed?.isFailed], ['steps', true]);
});

Deno.test('turnStats - says "–" for the tokens that no call reported, not zero', () => {
  const input = { value: 1200, complete: true, estimated: false };
  const tokens = turnStats(t, 'en', { ...TOTALS, input }, 0).find((stat) => stat.key === 'tokens');
  assertEquals(tokens?.value, '1,200');
  assertEquals(
    tokens?.lines[0],
    t('@theorem.panel.trace.tokens.detail', { input: '1,200', output: '–' }),
  );
});

Deno.test('turnStats - says how fast the text came and how long a guardrail held it', () => {
  const lines = (latency: Parameters<typeof turnStats>[4]) =>
    turnStats(t, 'en', TOTALS, 0, latency).find((stat) => stat.key === 'firstText')?.lines;
  assertEquals(lines({}), undefined);
  assertEquals(lines({ firstTextMs: 400, heldMs: 0 }), []);
  assertEquals(lines({ firstTextMs: 400, tokensPerSecond: 41.6, heldMs: 20 })?.length, 2);
});

Deno.test('traceSumText - words a sum as estimated, partial, or both', () => {
  const about = t('@theorem.panel.trace.about', { value: '5' });
  assertEquals(traceSumText(t, '5', { complete: true }), '5');
  assertEquals(traceSumText(t, '5', { complete: true, estimated: true }), about);
  assertEquals(
    traceSumText(t, '5', { complete: false, estimated: true }),
    t('@theorem.panel.trace.at_least', { value: about }),
  );
  assertEquals(traceCostText(t, 'en', { value: 0.0012345, complete: true }), '$0.001235');
});

Deno.test('traceTimeText - sums every part, and says a sliver is under one percent', () => {
  const text = traceTimeText(t, 'en', [
    { key: 'model', ms: 995, share: 0.995, isDrawn: true, isSliver: false },
    { key: 'guardrails', ms: 5, share: 0.005, isDrawn: true, isSliver: true },
  ]);
  assertEquals(text.note, t('@theorem.panel.trace.charts.modelShare', { share: '100%' }));
  assertEquals(text.parts[1]?.value.endsWith('<1%'), true);
  assertEquals(traceTimeText(t, 'en', []).note, undefined);
});

Deno.test('traceTokensText and traceTokensTip - total in full, parts short, no cost when unknown', () => {
  const text = traceTokensText(t, 'en', {
    total: 12_345,
    cachedShare: 0.5,
    parts: [{ key: 'cached', value: 1234 }],
  });
  assertEquals([text.value, text.parts[0]?.value], ['12,345', '1.2K']);
  const tokens = { fresh: 1, cached: 2, output: 3 };
  const separator = t('@theorem.panel.trace.separator');
  assertEquals(traceTokensTip(t, 'en', 1500, tokens).detail.includes(separator), false);
  assertEquals(
    traceTokensTip(t, 'en', 1500, { ...tokens, cost: 0.01 }).detail.endsWith(`${separator}$0.01`),
    true,
  );
});

Deno.test('slowStepName - a model call goes by its place, a tool by its name', () => {
  assertEquals(slowStepName(t, 'search'), 'search');
  assertEquals(slowStepName(t, 'gpt', 2), t('@theorem.panel.trace.charts.call', { index: 2 }));
});

Deno.test('guardrail lines - only the parts there are, a count only above one', () => {
  const separator = t('@theorem.panel.trace.separator');
  assertEquals(checkLine(t, { name: 'Input check' }), 'Input check');
  assertEquals(checkLine(t, { name: 'A', durationMs: 5, tool: 'b' }).split(separator).length, 3);
  assertEquals(hitLine(t, { ruleLabel: 'Key', severityLabel: '', count: 1 }), 'Key');
  assertEquals(
    hitLine(t, { ruleLabel: 'Key', severityLabel: 'High', count: 2 }).split(separator).length,
    3,
  );
  assertEquals(checkMarkLabel(t, 'blocked', 'Blocked'), 'Blocked');
  assertEquals(
    checkMarkLabel(t, 'tainted', 'Flagged'),
    t('@theorem.panel.trace.guardrails.tainted'),
  );
});

Deno.test('passLine - one entry per kind, with its count and time, and empty when none passed', () => {
  assertEquals(passLine(t, []), '');
  const line = passLine(
    t,
    [{ name: 'Input check' }, { name: 'Result check', count: 3 }].map((kind) => ({
      count: 1,
      ...kind,
    })),
  );
  assertEquals(
    line,
    t('@theorem.panel.trace.guardrails.passed', { checks: 'Input check, Result check ×3' }),
  );
});

Deno.test('countedTitle - counts as the locale writes numbers', () => {
  assertEquals(countedTitle('en', 'Messages', 1200), 'Messages · 1,200');
  assertEquals(countedTitle('en', 'Messages', 0), 'Messages · 0');
  assertEquals(countedTitle('en', 'Messages'), 'Messages');
});
