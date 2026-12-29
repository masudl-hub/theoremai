import { assertEquals } from '@std/assert';
import { runPage } from '../fixtures/react-page.ts';

Deno.test("a live call's captions stay at the newest words, until the person scrolls up", async () => {
  const page = await runPage(new URL('./live-captions-follow.ts', import.meta.url));
  assertEquals(page.success, true, page.stderr);
  assertEquals(page.printed, { first: 300, more: 600, reading: 200 });
});
