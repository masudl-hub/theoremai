/** Keywords whose value is one subschema. */
const ONE_SCHEMA = new Set([
  'items',
  'additionalItems',
  'additionalProperties',
  'unevaluatedItems',
  'unevaluatedProperties',
  'contains',
  'propertyNames',
  'not',
  'if',
  'then',
  'else',
]);

/** Keywords whose value is a list of subschemas. */
const SCHEMA_LIST = new Set(['anyOf', 'oneOf', 'allOf', 'prefixItems']);

/** Keywords whose value maps names to subschemas: the names are the builder's own. */
const SCHEMA_MAP = new Set([
  'properties',
  'patternProperties',
  '$defs',
  'definitions',
  'dependentSchemas',
]);

function geminiSubschema(value: unknown): unknown {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? geminiSchema(value as Record<string, unknown>)
    : value;
}

/**
 * A JSON Schema as Gemini is sent it: every `const` becomes a one-value `enum`, at any depth.
 * probed 2026-12-16: Gemini ignores `const` and guesses the value. On the live call's
 * `parametersJsonSchema`, a settings part fixed by `const` to `display_name` came back as `name`
 * 4 times in 4, and 4 in 4 right as a one-value `enum`; Interactions' `parameters` did the same.
 * Booleans, numbers and null are taken in an `enum` too. Values such as `default`, `examples`
 * and `enum` are data and are left as they are.
 */
export function geminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  // invariant: with `const` beside it, `enum` allows no value `const` does not, so `const` alone decides.
  const fixed = 'const' in schema;
  for (const [key, value] of Object.entries(schema)) {
    if (key === 'const') {
      out.enum = [value];
    } else if (key === 'enum' && fixed) {
      out.enum = [schema.const];
    } else if (ONE_SCHEMA.has(key)) {
      out[key] = Array.isArray(value) ? value.map(geminiSubschema) : geminiSubschema(value);
    } else if (SCHEMA_LIST.has(key) && Array.isArray(value)) {
      out[key] = value.map(geminiSubschema);
    } else if (SCHEMA_MAP.has(key) && value && typeof value === 'object') {
      out[key] = Object.fromEntries(
        Object.entries(value).map(([name, sub]) => [name, geminiSubschema(sub)]),
      );
    } else {
      out[key] = value;
    }
  }
  return out;
}
