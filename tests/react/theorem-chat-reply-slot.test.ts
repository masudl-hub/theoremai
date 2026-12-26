import { assertEquals } from '@std/assert';
import { runPage } from '../fixtures/react-page.ts';

Deno.test("TheoremChat's reply slot draws the host values a reply was saved with, after a reload, under the host's composer notice", async () => {
  const page = await runPage(new URL('./theorem-chat-reload.ts', import.meta.url));
  assertEquals(page.success, true, page.stderr);
  assertEquals(page.printed, {
    marks: [JSON.stringify([{ card: 'join', room: 'r-2' }])],
    given: [{ card: 'join', room: 'r-2' }],
    noticed: true,
  });
});
