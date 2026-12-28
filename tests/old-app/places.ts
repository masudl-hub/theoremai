/**
 * Messages made from a JSON Schema: one for each thing the schema can say, and one for each thing a
 * later schema could add. Each message is as small as it can be apart from its one place.
 *
 * @module
 */

import type { Schema } from '../../scripts/gen-swift-wire.ts';

/** What a later host could add at a place: a field, a word in a set, or a kind of object. */
export type Added = 'field' | 'word' | 'kind';

/** A message, and the place in it that it is for. */
export type Placed = { at: string; value: unknown; added?: Added };

/** The keys that say what kind an object is. */
export const KIND_KEYS = ['type', 'kind', 'status', 'phase', 'role'];

/** A word no version of the wire has. */
const FUTURE = 'from_the_future';

const DEEPEST = 12;

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function resolve(schema: Schema, root: Schema): Schema {
  if (!schema.$ref) return schema;
  const found = root.$defs?.[schema.$ref.replace('#/$defs/', '')];
  if (!found) throw new Error(`${schema.$ref} is not defined`);
  return resolve(found as Schema, root);
}

/** A union's options, with those of a union inside it. A list of types is a union too. */
export function optionsOf(schema: Schema, root: Schema): Schema[] | undefined {
  const options =
    schema.anyOf ??
    schema.oneOf ??
    (Array.isArray(schema.type) ? schema.type.map((type) => ({ ...schema, type })) : undefined);
  return (options as Schema[] | undefined)?.flatMap((option) => {
    const held = resolve(option, root);
    return optionsOf(held, root) ?? [held];
  });
}

/** The key and word that say what kind of object `schema` is, as `type=text`. */
function kindOf(schema: Schema, root: Schema): string | undefined {
  const held = resolve(schema, root);
  for (const part of (held.allOf ?? []) as Schema[]) {
    const kind = kindOf(part, root);
    if (kind) return kind;
  }
  const said = KIND_KEYS.flatMap((key) => {
    const field = held.properties?.[key] as Schema | undefined;
    if (field?.const !== undefined) return [`${key}=${String(field.const)}`];
    return field?.enum ? [`${key}=${field.enum.join('|')}`] : [];
  });
  return said.length > 0 ? said.join(',') : undefined;
}

/** The smallest value `schema` takes, or undefined when it takes none this side of the depth limit. */
function least(schema: Schema, root: Schema, depth = 0): unknown {
  if (depth > DEEPEST || schema.not) return undefined;
  const inner = (next: unknown) => least((next ?? {}) as Schema, root, depth + 1);
  if (schema.$ref) return inner(resolve(schema, root));
  if (schema.const !== undefined) return schema.const;
  if (schema.enum) return schema.enum[0];
  const options = optionsOf(schema, root);
  if (options) return options.map(inner).find((value) => value !== undefined);
  if (schema.allOf) return Object.assign({}, ...schema.allOf.map(inner));
  switch (schema.type) {
    case 'string':
      return 'x'.repeat(Math.max(1, schema.minLength ?? 1));
    case 'boolean':
      return true;
    case 'integer':
      return Math.max(1, schema.minimum ?? 1);
    case 'number':
      return schema.maximum === undefined ? 1.5 : schema.maximum / 2;
    case 'null':
      return null;
    case 'array':
      return schema.minItems ? Array(schema.minItems).fill(inner(schema.items)) : [];
    case 'object': {
      const fields = (schema.required ?? []).flatMap((name) => {
        const field = schema.properties?.[name];
        return field === undefined ? [] : [[name, inner(field)] as const];
      });
      if (fields.some(([, value]) => value === undefined)) return undefined;
      return Object.fromEntries(fields);
    }
    default:
      return { x: 1 };
  }
}

/** Every message for `root`: each option, word and field it has, and one more of each. */
export function placed(root: Schema): Placed[] {
  const found: Placed[] = [];
  const open = new Set<Schema>();
  const visit = (raw: Schema, at: string, wrap: (value: unknown) => unknown): void => {
    const schema = resolve(raw, root);
    if (schema.not || open.has(schema)) return;
    open.add(schema);
    const keep = (value: unknown, where = at, added?: Added) => {
      if (value !== undefined)
        found.push({ at: where, value: wrap(value), ...(added && { added }) });
    };
    const options = optionsOf(schema, root);
    if (options) {
      for (const option of options) {
        const kind = kindOf(option, root);
        visit(option, kind ? `${at}(${kind})` : at, wrap);
      }
      const key = KIND_KEYS.find((name) =>
        options.some((option) => (option.properties?.[name] as Schema | undefined)?.const),
      );
      if (key) keep({ [key]: FUTURE, id: 'x' }, at, 'kind');
    } else if (schema.enum) {
      for (const word of schema.enum) keep(word, `${at}=${String(word)}`);
      keep(FUTURE, at, 'word');
    } else if (schema.allOf) {
      const parts = schema.allOf as Schema[];
      for (const part of parts) {
        const rest = parts.filter((other) => other !== part).map((other) => least(other, root));
        visit(part, at, (value) => wrap(Object.assign({}, ...rest, value)));
      }
    } else if (schema.type === 'array') {
      keep(least(schema, root));
      visit((schema.items ?? {}) as Schema, `${at}[]`, (value) =>
        wrap(Array(Math.max(1, schema.minItems ?? 1)).fill(value)),
      );
    } else if (schema.type === 'object' && schema.properties) {
      const base = least(schema, root);
      keep(base);
      if (isObject(base)) {
        keep({ ...base, fromTheFuture: { a: [1, null] } }, at, 'field');
        for (const [name, field] of Object.entries(schema.properties)) {
          visit(field as Schema, `${at}.${name}`, (value) => wrap({ ...base, [name]: value }));
        }
      }
    } else if (schema.type === 'object' && isObject(schema.additionalProperties)) {
      visit(schema.additionalProperties as Schema, `${at}{}`, (value) => wrap({ x: value }));
    } else {
      keep(least(schema, root));
      if (schema.type === 'boolean') keep(false);
    }
    open.delete(schema);
  };
  visit(root, '', (value) => value);
  return found;
}
