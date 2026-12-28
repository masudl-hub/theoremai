import { assert, assertEquals, assertNotEquals } from '@std/assert';
import { z } from 'zod';
import { fieldMeta } from '../../mod.ts';
import * as providers from '../../src/providers/mod.ts';
import {
  connectionFields,
  kernelDefinitions,
  type ProtocolOptionField,
  protocolOptionFields,
} from '../../studio/providers.ts';

type OptionsProtocol = Parameters<typeof protocolOptionFields>[0] & { id: string };

function isProtocol(value: unknown): value is OptionsProtocol {
  return (
    typeof value === 'object' &&
    value !== null &&
    'id' in value &&
    'options' in value &&
    value.options instanceof z.ZodType
  );
}

const protocols = (Object.values(providers) as unknown[]).filter(isProtocol);
const rows = protocols.flatMap((protocol) =>
  protocolOptionFields(protocol).map((option) => ({ at: `${protocol.id}.${option.path}`, option })),
);

const TYPES: Record<ProtocolOptionField['kind'], readonly string[]> = {
  boolean: ['boolean'],
  number: ['number'],
  text: ['string'],
  names: ['string[]'],
  choice: ['string', 'number'],
};

Deno.test('the protocols checked here hold every kind of option', () => {
  assert(protocols.length > 5);
  assert(new Set(rows.map(({ option }) => option.kind)).size > 3);
});

Deno.test('every protocol option says what it does, its own type, and what leaving it out does', () => {
  for (const { at, option } of rows) {
    const { doc, type, unset } = option.meta;
    assert(doc, `${at} has no description`);
    assert(TYPES[option.kind].includes(type), `${at} says its type is ${type}`);
    assert(option.required || unset, `${at} does not say what leaving it out does`);
    assert(!/\b(Absent|Unset):/.test(doc), `${at} says what leaving it out does twice`);
  }
});

Deno.test('no protocol option shows the text of the field that holds it', () => {
  const parent = fieldMeta('models.*.options');
  for (const { at, option } of rows) {
    assertNotEquals(option.meta.doc, parent?.doc, at);
    assertNotEquals(option.meta.unset, parent?.unset, at);
    assertEquals(option.meta.profileTypes, undefined, at);
  }
});

Deno.test('two options of one protocol never share a description', () => {
  for (const protocol of protocols) {
    const docs = protocolOptionFields(protocol).map((option) => option.meta.doc);
    assertEquals(docs.length, new Set(docs).size, protocol.id);
  }
});

Deno.test('a cache mode says what each value caches, and when it must be set', () => {
  const mode = protocolOptionFields(providers.anthropicMessages).find(
    ({ path }) => path === 'cache.mode',
  );
  assertEquals(mode?.meta.options, ['automatic', 'system']);
  assertEquals(Object.keys(mode?.meta.optionDescriptions ?? {}), ['automatic', 'system']);
  assertEquals(mode?.meta.required, 'when Ttl is set');
  assertEquals(mode?.meta.unset, 'Nothing is cached');
});

Deno.test('every connection setting says what it is, and what leaving it out does', () => {
  for (const definition of kernelDefinitions()) {
    for (const { name, required, meta } of connectionFields(definition) ?? []) {
      assert(meta.doc, `${definition}.${name} has no description`);
      assert(required || meta.unset, `${definition}.${name} does not say what leaving it out does`);
    }
  }
});
