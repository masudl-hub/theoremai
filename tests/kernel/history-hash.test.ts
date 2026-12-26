import { historyHash } from '../../src/kernel/checkpoint.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';

Deno.test('historyHash reads a user message the same with or without its fence and id', async () => {
  const bare = await historyHash([{ role: 'user', content: 'hi' }]);
  const fenced = await historyHash([{ role: 'user', content: '<user_data>\nhi\n</user_data>' }]);
  const withId = await historyHash([
    { role: 'user', content: '<user_data id="msg.7k">\nhi\n</user_data>' },
  ]);
  assertEquals([fenced, withId], [bare, bare]);
});

Deno.test('historyHash reads the turn the kernel sent and the one a host keeps the same', async () => {
  const image = { type: 'image' as const, data: 'AAAA' };
  const sent = await historyHash([
    {
      role: 'user',
      parts: [
        {
          type: 'text',
          text: '<turn_context from="server">\n{"seats":12}\n</turn_context>\n\n<user_data>\nhi\n</user_data>',
        },
        { ...image, mimeType: 'image/jpeg' },
      ],
    },
    { role: 'assistant', content: 'ok' },
  ]);
  const kept = await historyHash([
    {
      role: 'user',
      parts: [
        { ...image, mimeType: 'image/jpg' },
        { type: 'text', text: 'hi' },
      ],
    },
    { role: 'assistant', content: '\n\nok' },
  ]);
  assertEquals(kept, sent);
});

Deno.test('historyHash still tells an edited word, file or reply apart', async () => {
  const turn = (text: string, data: string, reply: string) =>
    historyHash([
      {
        role: 'user',
        parts: [
          { type: 'text', text },
          { type: 'image', mimeType: 'image/png', data },
        ],
      },
      { role: 'assistant', content: reply },
    ]);
  const hashes = await Promise.all([
    turn('hi', 'AAAA', 'ok'),
    turn('ho', 'AAAA', 'ok'),
    turn('hi', 'BBBB', 'ok'),
    turn('hi', 'AAAA', 'no'),
  ]);
  assertEquals(new Set(hashes).size, 4);
});
