import { assert, assertEquals } from '@std/assert';
import type { TraceRecord } from '../../src/observability/trace-record.ts';
import {
  traceFile,
  traceGuardrailReading,
  traceMatches,
  traceReading,
  traceSpanReading,
} from '../../swift/core/trace.ts';

const TRACE = '116311c5d01f463a33bdee5d8b6ff197';
const records: TraceRecord[] = JSON.parse(
  Deno.readTextFileSync(
    new URL('../../studio/cookbooks/fixtures/research.trace.json', import.meta.url),
  ),
);
const later = records.map((record) => ({
  ...record,
  spans: record.spans.map((span) => ({ ...span, traceId: 'f'.repeat(32) })),
}));

Deno.test('a trace of one turn opens it, and of more waits for a pick', async () => {
  const one = await traceReading(records);
  assertEquals(one.open?.id, one.turns[0]?.id);
  assertEquals(one.open?.bars.length, records[0]?.spans.length);

  const two = await traceReading([...records, ...later]);
  assertEquals([two.turns.length, two.open], [2, undefined]);
  const picked = await traceReading([...records, ...later], two.turns[1]?.id);
  assertEquals(picked.open?.id, two.turns[1]?.id);
});

Deno.test('no records read as no turns', async () => {
  const none = await traceReading([]);
  assertEquals([none.turns, none.open, none.tools], [[], undefined, 0]);
});

Deno.test('a reading holds what is drawn and no span whole', async () => {
  const text = JSON.stringify(await traceReading(records));
  assert(text.length < JSON.stringify(records).length);
  assert(!text.includes('startTimeUnixNano'));
});

Deno.test('every bar opens a span, and an id of no span opens nothing', async () => {
  const { open } = await traceReading(records);
  for (const bar of open?.bars ?? []) {
    const span = await traceSpanReading(records, bar.mark.id);
    assertEquals(span?.mark, bar.mark);
    assertEquals(span?.offsetMs, bar.from);
  }
  assertEquals(await traceSpanReading(records, `${TRACE}:none`), undefined);
});

Deno.test('matches are undefined without a filter and none for words that no span holds', async () => {
  const id = (await traceReading(records)).turns[0]?.id ?? '';
  assertEquals(await traceMatches(records, id, []), undefined);
  assertEquals(await traceMatches(records, 'gone', []), undefined);
});

Deno.test('the guardrail reading holds the checks of every turn', async () => {
  const one = await traceGuardrailReading(records);
  const two = await traceGuardrailReading([...records, ...later]);
  assertEquals(two.totals.length, one.totals.length * 2);
  assertEquals(two.checks.acted.length, one.checks.acted.length * 2);
});

Deno.test('the file holds the records as they are', async () => {
  const { name, text } = await traceFile(records);
  assert(name.endsWith('.json'));
  assertEquals(JSON.parse(text), records);
});
