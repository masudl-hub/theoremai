import { assert, assertEquals } from '@std/assert';
import { runPage } from '../fixtures/react-page.ts';

Deno.test("TheoremChatComposer shows a refused file over a hold the person hid, and the hold's words again when it keeps back a send", async () => {
  const page = await runPage(new URL('./hidden-hold.ts', import.meta.url));
  assertEquals(page.success, true, page.stderr);
  const { refused, ...shown } = page.printed as { refused: string | null };
  assertEquals(shown, {
    held: 'No messages left today.',
    hidden: null,
    tried: 'No messages left today.',
    asked: false,
  });
  assert(refused && refused !== 'No messages left today.', String(refused));
});
