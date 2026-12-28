import { assertEquals, assertThrows } from '@std/assert';
import { z } from '../../mod.ts';
import { checkWire, readWireValue } from '../../web/src/client/wire-line.ts';

const block = z.discriminatedUnion('kind', [
  z.strictObject({ kind: z.literal('text'), text: z.string(), tone: z.enum(['dry']).optional() }),
  z.strictObject({ kind: z.literal('gate'), gate: z.object({ by: z.enum(['person']) }) }),
]);
const page = z.object({ blocks: z.array(block) });
const text = { kind: 'text' as const, text: 'Hi' };
const read = (...blocks: unknown[]) => checkWire(page, { blocks }, 'the page').blocks;

Deno.test('a reply is read past what a later host added', () => {
  assertEquals(read({ ...text, mood: 'calm' }), [text], 'a new field');
  assertEquals(read({ ...text, tone: 'wry' }), [text], 'a new word in a field that may be absent');
  assertEquals(read({ kind: 'map' }, text, { kind: 'map' }), [text], 'a new kind of block');
  assertEquals(read({ kind: 'gate', gate: { by: 'robot' } }, text), [text], 'a word a block needs');
});

Deno.test('a part of a kind that no branch of a plain union names is left out', () => {
  const part = z.union([
    z.strictObject({ type: z.literal('text'), text: z.string() }),
    z.strictObject({ type: z.enum(['image', 'video']), uri: z.string() }),
  ]);
  const parts = (...raw: unknown[]) => checkWire(z.array(part), raw, 'the parts');
  const image = { type: 'image' as const, uri: 'a.png' };
  assertEquals(parts({ type: 'model3d', mesh: 'x' }, image), [image]);
  assertThrows(() => parts({ type: 'text' }, image), Error, '0.text invalid_type');
  assertThrows(() => parts({ type: 'image', uri: 1 }), Error, '0.uri invalid_type');
});

Deno.test('a reply that is wrong still fails', () => {
  assertThrows(() => read({ kind: 'text' }), Error, 'blocks.0.text invalid_type');
  assertThrows(() => read({ kind: 'text', text: 1, mood: 'calm' }), Error, 'blocks.0.text');
  assertThrows(() => read({ text: 'Hi' }), Error, 'blocks.0.kind');
});

Deno.test('a line that needs a word the client does not know is still reported', () => {
  const lines = { stop: z.object({ type: z.literal('stop'), why: z.enum(['end']) }) };
  const line = readWireValue(lines, { type: 'stop', why: 'nap' });
  assertEquals(line.type, 'malformed');
});
