import { assertEquals } from '@std/assert';
import { geminiSchema } from '../../../src/providers/google/schema.ts';

Deno.test('geminiSchema writes every const as a one-value enum, at any depth', () => {
  assertEquals(
    geminiSchema({
      type: 'object',
      properties: {
        set: {
          type: 'array',
          items: {
            anyOf: [
              { type: 'object', properties: { part: { type: 'string', const: 'display_name' } } },
              { type: 'object', properties: { part: { type: 'boolean', const: true } } },
            ],
          },
        },
        mode: { type: 'integer', const: 3, enum: [1, 3] },
      },
      $defs: { none: { const: null } },
    }),
    {
      type: 'object',
      properties: {
        set: {
          type: 'array',
          items: {
            anyOf: [
              { type: 'object', properties: { part: { type: 'string', enum: ['display_name'] } } },
              { type: 'object', properties: { part: { type: 'boolean', enum: [true] } } },
            ],
          },
        },
        mode: { type: 'integer', enum: [3] },
      },
      $defs: { none: { enum: [null] } },
    },
  );
});

Deno.test('geminiSchema leaves property names and data values as they are', () => {
  const schema = {
    type: 'object',
    properties: { const: { type: 'string', default: { const: 'kept' }, examples: [{ const: 1 }] } },
    required: ['const'],
  };
  assertEquals(geminiSchema(schema), schema);
});
