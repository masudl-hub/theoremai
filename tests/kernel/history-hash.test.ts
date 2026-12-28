import { historyHash, withoutUserFence } from '../../src/kernel/checkpoint.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { growth, growthName } from '../fixtures/growth.ts';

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

Deno.test('withoutUserFence takes linear time on text made of many context blocks', async () => {
  const block = '<turn_context from="client">\n\n</turn_context>\n\n';
  const crafted = block.repeat(20_000);
  assertEquals(withoutUserFence(crafted), crafted);
  assertEquals(withoutUserFence(`${crafted}<user_data>\nhi\n</user_data>`), 'hi');
  const ratio = await growth({
    short: 5_000,
    long: 40_000,
    prepare: (blocks) => block.repeat(blocks),
    work: withoutUserFence,
  });
  // A rescan of the whole text at each block is sixty-four times.
  assertEquals(growthName(ratio, 24), 'linear');
});

Deno.test('withoutUserFence reads the blocks, the fence, and what follows it', () => {
  const context = '<turn_context from="server">\n{"seats":12}\n</turn_context>\n\n';
  const cases: [sent: string, read: string][] = [
    ['<user_data>\na\n</user_data>\nb\n</user_data>', 'a\n</user_data>\nb'],
    ['<user_data>\nhi\n</user_data> Answer now.', 'hi Answer now.'],
    [`${context}${context}<user_data id="m1">\nhi\n</user_data>`, 'hi'],
    ['<user_data>\n\n</user_data>', ''],
  ];
  for (const [sent, read] of cases) assertEquals(withoutUserFence(sent), read);
  for (const bare of [
    'hi',
    context,
    '<user_data>\nhi',
    '<user_data>\n</user_data>',
    `Say <user_data>\nhi\n</user_data>`,
    '<turn_context from="server">\nnever closed <user_data>\nhi\n</user_data>',
  ])
    assertEquals(withoutUserFence(bare), bare);
});
