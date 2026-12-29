/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assertEquals } from '@std/assert';
import { runPage } from '../fixtures/react-page.ts';

Deno.test('⌘Enter in a number field runs the request with the number just typed', async () => {
  const { success, stderr, printed } = await runPage(
    new URL('./console-shortcut.ts', import.meta.url),
  );
  assertEquals(success, true, stderr);
  assertEquals(printed, { typed: [120], whileRunning: [120], stopped: 1 });
});
