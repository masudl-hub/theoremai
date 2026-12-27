import type { JsonObject, JsonValue } from '../../kernel/json.ts';
import { isRecord } from '../../kernel/util/record.ts';

/** Constraints the Messages API refuses in an output schema. Theorem still checks the reply against them. */
const REFUSED: ReadonlySet<string> = new Set([
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
  'propertyNames',
]);

const FORMATS: ReadonlySet<unknown> = new Set([
  'date-time',
  'time',
  'date',
  'duration',
  'email',
  'hostname',
  'uri',
  'ipv4',
  'ipv6',
  'uuid',
]);

/** Keywords whose value maps names to schemas, so a name in it is never read as a keyword. */
const NAMED: ReadonlySet<string> = new Set(['properties', '$defs', 'definitions']);

/** Keywords whose value is data, not a schema. */
const DATA: ReadonlySet<string> = new Set(['enum', 'const', 'default', 'examples', 'required']);

function refused(key: string, value: unknown): boolean {
  if (key === 'minItems') return typeof value === 'number' && value > 1;
  if (key === 'format') return !FORMATS.has(value);
  return REFUSED.has(key);
}

function converted(key: string, value: unknown): unknown {
  if (DATA.has(key)) return value;
  if (NAMED.has(key) && isRecord(value))
    return Object.fromEntries(Object.entries(value).map(([name, child]) => [name, schema(child)]));
  return schema(value);
}

/**
 * Whether to close an object: one that names its fields and says nothing of others. One that asks
 * for others is left for the API to refuse by name, since closed it would lose what it asks for.
 */
function closes({ properties, additionalProperties: others }: Record<string, unknown>): boolean {
  return isRecord(properties) && others === undefined;
}

function schema(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(schema);
  if (!isRecord(value)) return value;
  const out: Record<string, unknown> = {};
  const told: string[] = [];
  // probed 2026-12-27: the API refuses a `oneOf` by name. Beside an `anyOf` it keeps its name, so neither is lost unsaid.
  const one = 'anyOf' in value ? 'oneOf' : 'anyOf';
  for (const [key, child] of Object.entries(value)) {
    if (key === '$schema') continue;
    if (refused(key, child)) told.push(`${key}: ${JSON.stringify(child)}`);
    else out[key === 'oneOf' ? one : key] = converted(key, child);
  }
  // probed 2026-12-26: an object without `additionalProperties: false` is refused.
  // probed 2026-12-27: the API joins the closed branches of an `allOf` into one object with the fields of all.
  if (closes(value)) out.additionalProperties = false;
  // why: the model can still aim for a limit the API does not hold it to.
  if (told.length > 0)
    out.description = [value.description, `(${told.join(', ')})`].filter(Boolean).join(' ');
  return out;
}

/**
 * A profile's output schema as the Messages API takes it: an object that says nothing of other
 * fields closed, and each constraint the API refuses moved into the description, where the model
 * still reads it.
 */
export function outputSchema(source: Record<string, unknown>): JsonObject {
  return schema(source) as Record<string, JsonValue>;
}
