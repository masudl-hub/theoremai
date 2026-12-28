import { assertEquals } from '@std/assert';
import { sameShape } from '../../src/kernel/mod.ts';

Deno.test('two values read the same by content, whatever order their keys are in', () => {
  assertEquals(sameShape({ a: 1, b: [{ c: null }] }, { b: [{ c: null }], a: 1 }), true);
  assertEquals(sameShape({ a: 1 }, { a: 1, b: undefined }), false);
  assertEquals(sameShape({ a: undefined }, { b: undefined }), false);
  assertEquals(sameShape([1, 2], [2, 1]), false);
  assertEquals(sameShape([], {}), false);
  assertEquals(sameShape(null, {}), false);
});

Deno.test('numbers a JSON trip changes or cannot compare read the same', () => {
  assertEquals(sameShape({ n: -0 }, { n: 0 }), true);
  assertEquals(sameShape(Number.NaN, Number.NaN), true);
});

Deno.test('class instances, functions and anything past the depth are the same only as one object', () => {
  assertEquals(sameShape(new Date(0), new Date(0)), false);
  assertEquals(
    sameShape(
      () => 1,
      () => 1,
    ),
    false,
  );
  assertEquals(sameShape({ a: { b: 1 } }, { a: { b: 1 } }, 1), false);
  assertEquals(sameShape({ a: { b: 1 } }, { a: { b: 1 } }, 2), true);
});
