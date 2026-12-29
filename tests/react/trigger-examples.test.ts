/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assertEquals } from '@std/assert';
import examples from '../../swift/examples/triggers.json' with { type: 'json' };
import { runPage } from '../fixtures/react-page.ts';

Deno.test('the composer reads the @ and / queries that both sides are held to', async () => {
  const page = new URL('./trigger-examples.ts', import.meta.url);
  const { success, stderr, printed } = await runPage(page);
  assertEquals(success, true, stderr);
  assertEquals(
    printed,
    examples.map(({ name, query }) => ({ name, query })),
  );
});
