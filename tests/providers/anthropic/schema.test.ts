import { assertEquals } from '@std/assert';
import { outputSchema } from '../../../src/providers/anthropic/schema.ts';

Deno.test('outputSchema closes an object that says nothing of other fields, and leaves one that allows them', () => {
  assertEquals(
    outputSchema({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      type: 'object',
      properties: {
        items: { type: 'array', items: { type: 'object', properties: {} } },
        loose: { type: 'object', properties: { a: { type: 'string' } }, additionalProperties: {} },
        open: { type: 'object', properties: {}, additionalProperties: true },
        record: { type: 'object', additionalProperties: { type: 'string' } },
      },
    }),
    {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          items: { type: 'object', properties: {}, additionalProperties: false },
        },
        loose: {
          type: 'object',
          properties: { a: { type: 'string' } },
          additionalProperties: {},
        },
        open: { type: 'object', properties: {}, additionalProperties: true },
        record: { type: 'object', additionalProperties: { type: 'string' } },
      },
      additionalProperties: false,
    },
  );
});

Deno.test('outputSchema moves refused constraints into the description', () => {
  assertEquals(
    outputSchema({ type: 'array', description: 'Tags.', minItems: 2, maxItems: 5, items: {} }),
    { type: 'array', description: 'Tags. (minItems: 2, maxItems: 5)', items: {} },
  );
  assertEquals(outputSchema({ type: 'array', minItems: 1, items: {} }), {
    type: 'array',
    minItems: 1,
    items: {},
  });
  assertEquals(outputSchema({ type: 'string', format: 'cuid' }), {
    type: 'string',
    description: '(format: "cuid")',
  });
});

Deno.test('outputSchema sends oneOf as anyOf, and reads no property name or value as a keyword', () => {
  assertEquals(outputSchema({ oneOf: [{ type: 'string' }, { type: 'null' }] }), {
    anyOf: [{ type: 'string' }, { type: 'null' }],
  });
  assertEquals(
    outputSchema({
      type: 'object',
      properties: { maximum: { type: 'string', enum: ['oneOf'] }, oneOf: { type: 'string' } },
      required: ['maximum', 'oneOf'],
    }),
    {
      type: 'object',
      properties: { maximum: { type: 'string', enum: ['oneOf'] }, oneOf: { type: 'string' } },
      required: ['maximum', 'oneOf'],
      additionalProperties: false,
    },
  );
});

Deno.test('outputSchema closes each branch of an allOf, which the API joins', () => {
  const branch = (name: string) => ({
    type: 'object',
    properties: { [name]: { type: 'string' } },
    required: [name],
  });
  assertEquals(outputSchema({ allOf: [branch('a'), branch('b')] }), {
    allOf: [
      { ...branch('a'), additionalProperties: false },
      { ...branch('b'), additionalProperties: false },
    ],
  });
});

Deno.test('outputSchema loses neither side of a schema with both anyOf and oneOf', () => {
  const either = { anyOf: [{ type: 'string' }], oneOf: [{ type: 'null' }] };
  assertEquals(outputSchema(either), either);
});
