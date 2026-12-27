import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { REMEMBERED_CHARS, rememberCleaned } from '../../src/observability/clean-memory.ts';

/** Cleans through the memory and counts how often it had to clean. */
function counted() {
  let cleans = 0;
  const clean = (text: string) => {
    cleans += 1;
    return text.toUpperCase();
  };
  return {
    read: (how: string, text: string) => rememberCleaned(how, text, clean),
    cleans: () => cleans,
  };
}

Deno.test('a text is cleaned once for each way of cleaning it', () => {
  const { read, cleans } = counted();
  assertEquals(read('a', 'words'), 'WORDS');
  assertEquals(read('a', 'words'), 'WORDS');
  assertEquals(cleans(), 1);
  read('b', 'words');
  assertEquals(cleans(), 2);
});

Deno.test('how a text is cleaned never runs into the text itself', () => {
  const { read, cleans } = counted();
  assertEquals(read('one', 'two words'), 'TWO WORDS');
  assertEquals(read('onetwo', ' words'), ' WORDS');
  assertEquals(read('one"', 'words'), 'WORDS');
  assertEquals(read('one', '"words'), '"WORDS');
  assertEquals(cleans(), 4);
});

Deno.test('past the limit the text used longest ago is cleaned again, and is still right', () => {
  const { read, cleans } = counted();
  // why: A text and its cleaned form both count, so two of these fit and three do not.
  const long = (letter: string) => letter.repeat(Math.floor(REMEMBERED_CHARS / 5));
  const [a, b, c] = [long('a'), long('b'), long('c')];
  read('limit', a);
  read('limit', b);
  read('limit', a);
  assertEquals(cleans(), 2);
  read('limit', c);
  assertEquals(read('limit', a), a.toUpperCase());
  assertEquals(cleans(), 3);
  assertEquals(read('limit', b), b.toUpperCase());
  assertEquals(cleans(), 4);
});

Deno.test('a text longer than the limit is cleaned every time', () => {
  const { read, cleans } = counted();
  const text = 'x'.repeat(REMEMBERED_CHARS);
  assertEquals(read('huge', text).length, text.length);
  read('huge', text);
  assertEquals(cleans(), 2);
});
