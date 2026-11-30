import { assertEquals } from '@std/assert';
import { runPage } from '../fixtures/react-page.ts';

const page = await runPage(new URL('./chat-render-count.ts', import.meta.url));
const printed = page.printed as {
  typing: { owner: number; rows: string[]; field: string; draft: string };
  streaming: { rows: string[]; reply: string };
  sent: string;
  restored: { field: string; draft: string };
  viewer: { closed: number; drawn: boolean; lists: number };
  shown: { before: number; first: string[]; closed: number; second: string[] };
};

Deno.test('typing draws no message, and not the component that holds the chat', () => {
  assertEquals(page.success, true, page.stderr);
  assertEquals(printed.typing, {
    owner: 0,
    rows: [],
    field: 'a longer line',
    draft: 'a longer line',
  });
});

Deno.test('a streamed token draws the streaming reply and no other message', () => {
  assertEquals(printed.streaming, { rows: ['reply:Three'], reply: 'Three more' });
});

Deno.test('the composer still sends what was typed, and takes a stashed message back', () => {
  assertEquals(printed.sent, 'a longer line');
  assertEquals(printed.restored, { field: 'set aside', draft: 'set aside' });
});

Deno.test('a media viewer mounts only while open, over a list that stays the same', () => {
  assertEquals(printed.viewer, { closed: 0, drawn: true, lists: 1 });
});

Deno.test("Theorem's viewer opens on the picture asked for, closes, and opens again", () => {
  assertEquals(printed.shown, { before: 0, first: ['a'], closed: 0, second: ['b'] });
});
