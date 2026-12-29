import { assertEquals } from '@std/assert';
import { shownNode, shownPayload } from '../../react/src/ui/payload-rules.ts';
import { defaultLabels as t } from './default-labels.ts';

const nameOf = (_: string, words: string) => words;
const node = (value: unknown, depth = 0) => shownNode(t, nameOf, 'en', value, depth);
const fields = (value: unknown, depth = 0) => {
  const read = node(value, depth);
  if (read.kind !== 'fields') throw new Error(`drawn as ${read.kind}`);
  return read;
};

Deno.test('a value reads in words: no grouping in a number, a day as that day, nothing as a dash', () => {
  const read = fields({ year: 12026, took: 1.403694, day: '2026-03-14', ok: true, gone: null });
  assertEquals(Object.fromEntries(read.fields.map(({ key, reading }) => [key, reading.text])), {
    year: '12026',
    took: '1.40369',
    day: 'Mar 14, 2026',
    ok: t('@theorem.data.yes'),
    gone: '—',
  });
});

Deno.test('only the first section at the top starts open, and it leads', () => {
  const value = { id: 1, first: { a: { b: 1 } }, second: { a: { b: 2 } } };
  const top = fields(value);
  assertEquals(
    [top.leadsWithFolds, top.folds.map((fold) => fold.startsOpen)],
    [true, [true, false]],
  );
  const inner = fields(value, 1);
  assertEquals([inner.leadsWithFolds, inner.folds.some((fold) => fold.startsOpen)], [false, false]);
});

Deno.test('a long list is cut, and says how many are left', () => {
  const read = node(Array.from({ length: 1000 }, (_, index) => `item ${index}`));
  if (read.kind !== 'tokens') throw new Error(`drawn as ${read.kind}`);
  assertEquals(read.more, t('@theorem.data.more', { count: String(1000 - read.tokens.length) }));
});

Deno.test('what leads a payload is not shown again, and all of it led leaves nothing', () => {
  const payload = (led: string[]) => shownPayload(t, nameOf, 'en', { a: 1, b: 2 }, led);
  const rest = payload(['a']).node;
  assertEquals(rest?.kind === 'fields' && rest.fields.map(({ key }) => key), ['b']);
  assertEquals(payload(['a', 'b']).node, undefined);
  assertEquals(JSON.parse(payload(['a', 'b']).json), { a: 1, b: 2 });
});

Deno.test('a plain value has no JSON to switch to', () => {
  const read = shownPayload(t, nameOf, 'en', 'Water it');
  assertEquals([read.isStructured, read.node?.kind], [false, 'plain']);
});

Deno.test('a payload too large to lay out shows the start of its JSON, and says so', () => {
  const read = shownPayload(t, nameOf, 'en', { text: 'a'.repeat(300_000) });
  assertEquals([read.node, read.json.endsWith('…'), !!read.largeNote], [undefined, true, true]);
});
