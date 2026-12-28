/**
 * Writes `swift/Sources/TheoremWire/WireTypes.swift`: the Swift types of the wire between a chat
 * app and its host, made from the schemas the client and the handler check it with.
 *
 * - An object is a struct, and a union of objects an enum with a case for each value of the
 *   property that tells them apart. Objects that share a value become one struct, whose fields
 *   are optional where one of them lacks the field.
 * - A set of strings is an enum. It and each union hold a case for what they do not know, so an
 *   app reads past what a newer host sends.
 * - Two places with the same shape share one type. A type takes its field's name, with its
 *   parent's in front where two shapes would share the name.
 * - Limits (a text's length, a number's range) stay with the host, which checks them.
 *
 *   deno task swift-wire
 *
 * @module
 */

import {
  askResponseSchema,
  awaitingUserInputSchema,
  toolGateSchema,
  traceRecordSchema,
  turnHistoryMessageSchema,
  turnToolSnapshotSchema,
  userPartSchema,
  z,
} from '@theoremjs/agents';
import { guardrailEventSchema } from '@theoremjs/agents/guardrails';
import { profileInterfaceSchema } from '@theoremjs/agents/interface';
import { TURN_EVENT_PART_SCHEMAS } from '@theoremjs/agents/kernel';
import {
  LIVE_SERVER_ENVELOPES,
  liveClientMessageSchema,
  liveOpenMessageSchema,
} from '../web/src/client/live-messages.ts';
import { transcriptBlockSchema } from '../web/src/client/transcript-schema.ts';
import {
  CHAT_LINES,
  conversationViewSchema,
  hostErrorBodySchema,
  NOTIFY_LINES,
  theoremConversationRequestSchema,
  theoremEarlierPageSchema,
  theoremFollowRequestSchema,
  theoremInvokeRequestSchema,
  theoremNotifyRequestSchema,
  theoremRewindRequestSchema,
  theoremRewoundSchema,
  theoremStartRequestSchema,
  theoremSteerReplySchema,
  theoremSteerRequestSchema,
  theoremStopRequestSchema,
  theoremTurnRequestSchema,
  theoremWakeRequestSchema,
} from '../web/src/client/transport.ts';
import {
  OLDEST_WIRE_VERSION,
  WIRE_VERSION,
  WIRE_VERSION_HEADER,
} from '../web/src/client/wire-version.ts';
import { pageToolResultSchema } from '../web/src/server/page-dispatch.ts';

export const OUT = new URL('../swift/Sources/TheoremWire/WireTypes.swift', import.meta.url);

/** Parts that the messages below share, listed for their names. */
const PARTS: Record<string, z.ZodType> = {
  TranscriptBlock: transcriptBlockSchema,
  HostErrorBody: hostErrorBodySchema,
  UserPart: userPartSchema,
  AskResponse: askResponseSchema,
  AwaitingUserInput: awaitingUserInputSchema,
  ToolGate: toolGateSchema,
  ToolFailure: TURN_EVENT_PART_SCHEMAS.toolFailure,
  ToolSnapshot: turnToolSnapshotSchema,
  Grounding: TURN_EVENT_PART_SCHEMAS.grounding,
  Evidence: TURN_EVENT_PART_SCHEMAS.evidence,
  TokenUsage: TURN_EVENT_PART_SCHEMAS.tokens,
  HistoryMessage: turnHistoryMessageSchema,
  GuardrailEvent: guardrailEventSchema,
  TraceRecord: traceRecordSchema,
};

/** What an app sends: a schema's input side. */
const SENT: Record<string, z.ZodType> = {
  TurnRequest: theoremTurnRequestSchema,
  InvokeRequest: theoremInvokeRequestSchema,
  PageResult: pageToolResultSchema,
  SteerRequest: theoremSteerRequestSchema,
  StopRequest: theoremStopRequestSchema,
  ConversationRequest: theoremConversationRequestSchema,
  FollowRequest: theoremFollowRequestSchema,
  WakeRequest: theoremWakeRequestSchema,
  NotifyRequest: theoremNotifyRequestSchema,
  RewindRequest: theoremRewindRequestSchema,
  StartRequest: theoremStartRequestSchema,
  LiveOpenMessage: liveOpenMessageSchema,
  LiveClientMessage: liveClientMessageSchema,
};

/** What an app reads. */
const READ: Record<string, z.ZodType> = {
  ChatLine: z.union(Object.values(CHAT_LINES)),
  NotifyLine: NOTIFY_LINES.changed,
  ConversationView: conversationViewSchema,
  EarlierPage: theoremEarlierPageSchema,
  RewoundConversation: theoremRewoundSchema,
  SteerReply: theoremSteerReplySchema,
  LiveServerEnvelope: z.union(Object.values(LIVE_SERVER_ENVELOPES)),
  ProfileInterface: profileInterfaceSchema,
};

export type Schema = z.core.JSONSchema.JSONSchema;

/** A shape, before it has a Swift name. */
type Shape =
  | { is: 'json' | 'string' | 'bool' | 'int' | 'double' }
  | { is: 'literal'; value: string | boolean | number }
  | { is: 'strings'; values: string[] }
  | { is: 'array' | 'map' | 'nullable'; of: Shape }
  | { is: 'object'; fields: Record<string, Field> }
  | { is: 'union'; key: string; cases: Case[] }
  | { is: 'kinds'; kinds: Shape[] }
  | { is: 'ref'; to: string };
type ObjectShape = Extract<Shape, { is: 'object' }>;
type Field = { shape: Shape; required: boolean };
/** One case of a union: the values of its key it takes, or none for the objects without the key. */
type Case = { values: string[]; object: ObjectShape };

const JSON_SHAPE: Shape = { is: 'json' };

/** Reads one root's JSON Schema into shapes. A recursive definition is kept by name in `defs`. */
class Reader {
  readonly defs = new Map<string, Shape>();
  readonly #open = new Set<string>();
  readonly #definitions: Record<string, Schema>;
  readonly #root: string;

  constructor(root: string, schema: Schema) {
    this.#root = root;
    this.#definitions = (schema.$defs ?? {}) as Record<string, Schema>;
  }

  read(schema: Schema): Shape {
    if (schema.$ref) return this.#ref(schema.$ref);
    if (schema.const !== undefined) return { is: 'literal', value: schema.const as string };
    if (schema.enum) return { is: 'strings', values: schema.enum as string[] };
    const options = (schema.anyOf ?? schema.oneOf) as Schema[] | undefined;
    if (options) return union(options.map((option) => this.read(option)));
    if (schema.allOf) return (schema.allOf as Schema[]).map((part) => this.read(part)).reduce(both);
    if (Array.isArray(schema.type)) {
      return union(schema.type.map((type) => this.read({ ...schema, type } as Schema)));
    }
    switch (schema.type) {
      case 'string':
        return { is: 'string' };
      case 'boolean':
        return { is: 'bool' };
      case 'integer':
        return { is: 'int' };
      case 'number':
        return { is: 'double' };
      case 'null':
        return { is: 'nullable', of: JSON_SHAPE };
      case 'array':
        return { is: 'array', of: this.read((schema.items ?? {}) as Schema) };
      case 'object':
        return this.#object(schema);
      case undefined:
        return JSON_SHAPE;
      default:
        throw new Error(`${this.#root}: no Swift for ${JSON.stringify(schema).slice(0, 200)}`);
    }
  }

  #object(schema: Schema): Shape {
    if (!schema.properties) {
      const values = schema.additionalProperties;
      return {
        is: 'map',
        of: typeof values === 'object' ? this.read(values as Schema) : JSON_SHAPE,
      };
    }
    const required = new Set(schema.required ?? []);
    const fields: Record<string, Field> = {};
    for (const [name, property] of Object.entries(schema.properties as Record<string, Schema>)) {
      if (property.not) continue;
      const shape = this.read(property);
      fields[name] = { shape, required: required.has(name) && shape.is !== 'json' };
    }
    return { is: 'object', fields };
  }

  #ref(ref: string): Shape {
    const name = ref.replace('#/$defs/', '');
    const definition = this.#definitions[name];
    if (!definition) throw new Error(`${this.#root}: ${ref} is not defined`);
    if (isJsonValue(definition)) return JSON_SHAPE;
    const to = `${this.#root}/${name}`;
    if (!this.defs.has(to) && !this.#open.has(to)) {
      this.#open.add(to);
      this.defs.set(to, this.read(definition));
    }
    return { is: 'ref', to };
  }
}

/** `z.json()`: any JSON value at all. */
function isJsonValue(schema: Schema): boolean {
  const types = (schema.anyOf as Schema[] | undefined)?.map((option) => option.type);
  return types?.length === 6 && types.includes('null') && types.includes('object');
}

/** A shape both of whose sides hold. Of a union, each case takes the other side's fields. */
function both(a: Shape, b: Shape): Shape {
  if (a.is === 'object' && b.is === 'object') {
    return { is: 'object', fields: { ...a.fields, ...b.fields } };
  }
  if (a.is === 'union' && b.is === 'object') {
    const cases = a.cases.map((one) => ({
      ...one,
      object: { ...one.object, fields: { ...one.object.fields, ...b.fields } },
    }));
    return { ...a, cases };
  }
  if (a.is === 'object' && b.is === 'union') return both(b, a);
  throw new Error(`no Swift for ${a.is} and ${b.is} at once`);
}

function union(options: Shape[]): Shape {
  const flat = options.flatMap((option) =>
    option.is === 'union' ? option.cases.map((one) => one.object) : [option],
  );
  const some = flat.filter((option) => !(option.is === 'nullable' && option.of.is === 'json'));
  const one = joined(some);
  return some.length < flat.length ? { is: 'nullable', of: one } : one;
}

/** The union of `options`, none of them null: one shape for each kind of JSON value among them. */
function joined(options: Shape[]): Shape {
  const objects = options.filter((option) => option.is === 'object');
  const texts = options.filter(
    (option) => option.is === 'strings' || (option.is === 'literal' && isText(option.value)),
  );
  const kinds = distinct(
    options.filter((o) => !objects.includes(o as ObjectShape) && !texts.includes(o)),
  );
  if (texts.length > 0 && !kinds.some((kind) => kind.is === 'string')) {
    kinds.push({ is: 'strings', values: [...new Set(texts.flatMap(textsOf))] });
  }
  if (objects.length > 0) kinds.push(objectUnion(objects));
  return kinds.length === 1 ? kinds[0] : { is: 'kinds', kinds };
}

const isText = (value: unknown): value is string => typeof value === 'string';

function distinct(shapes: Shape[]): Shape[] {
  return [...new Map(shapes.map((shape) => [JSON.stringify(shape), shape])).values()];
}

/** The strings a shape is limited to; none when it is not. */
function textsOf(shape: Shape): string[] {
  if (shape.is === 'strings') return shape.values;
  return shape.is === 'literal' && isText(shape.value) ? [shape.value] : [];
}

/** Objects told apart by the key that splits them best, or as one when none does. */
function objectUnion(objects: ObjectShape[]): Shape {
  const keys = new Set(objects.flatMap((object) => Object.keys(object.fields)));
  let best: { key: string; cases: Case[] } | undefined;
  for (const key of keys) {
    const cases = casesBy(objects, key);
    if (cases && cases.length > (best?.cases.length ?? 1)) best = { key, cases };
  }
  return best && !alike(objects, best.key) ? { is: 'union', ...best } : merged(objects);
}

/** Whether `objects` differ in the values of `key` and in nothing else. */
function alike(objects: ObjectShape[], key: string): boolean {
  const rest = objects.map(({ fields: { [key]: _key, ...fields } }) => ({ fields }));
  return distinctKeys(rest) === 1;
}

const distinctKeys = (values: unknown[]) => new Set(values.map((v) => JSON.stringify(v))).size;

/** `objects` grouped by the values of `key`; nothing when one leaves the key open. */
function casesBy(objects: ObjectShape[], key: string): Case[] | undefined {
  let groups: { values: string[]; objects: ObjectShape[] }[] = [];
  for (const object of objects) {
    const field = object.fields[key];
    const values = field ? textsOf(field.shape) : [];
    if (field && (values.length === 0 || !field.required)) return;
    const shares = (group: { values: string[] }) =>
      values.length === 0
        ? group.values.length === 0
        : group.values.some((value) => values.includes(value));
    const met = groups.filter(shares);
    groups = groups.filter((group) => !met.includes(group));
    groups.push({
      values: [...new Set([...met.flatMap((group) => group.values), ...values])],
      objects: [...met.flatMap((group) => group.objects), object],
    });
  }
  return groups.map((group) => ({ values: group.values, object: merged(group.objects) }));
}

/** One object that holds what any of `objects` does. */
function merged(objects: ObjectShape[]): ObjectShape {
  if (objects.length === 1) return objects[0];
  const fields: Record<string, Field> = {};
  for (const name of new Set(objects.flatMap((object) => Object.keys(object.fields)))) {
    const found = objects.flatMap((object) => object.fields[name] ?? []);
    fields[name] = {
      shape: union(distinct(found.map((field) => field.shape))),
      required: found.length === objects.length && found.every((field) => field.required),
    };
  }
  return { is: 'object', fields };
}

// ── Names ────────────────────────────────────────────────────────────

const SWIFT_WORDS = new Set(
  'as break case catch class continue default defer do else enum extension fallthrough false for func guard if import in init inout internal is let nil operator private protocol public repeat rethrows return self static struct subscript super switch throw throws true try typealias var where while'.split(
    ' ',
  ),
);

function words(text: string): string[] {
  return text
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean);
}

const capital = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);
const pascal = (text: string) => words(text).map(capital).join('');

function camel(text: string): string {
  const name = pascal(text);
  const lead = /^[A-Z]+(?![a-z])/.exec(name)?.[0] ?? name.charAt(0);
  const lower = lead.toLowerCase() + name.slice(lead.length);
  return /^[0-9]/.test(lower) ? `_${words(text).join('_')}` : lower;
}

const quoted = (name: string) => (SWIFT_WORDS.has(name) ? `\`${name}\`` : name);

/** A name for one element of a list: `parts` holds each `Part`. */
function single(name: string): string {
  if (/ies$/.test(name)) return name.replace(/ies$/, 'y');
  if (/(ss|us|is)$/.test(name)) return name;
  return name.replace(/s$/, '');
}

/** Names each union's case. One that takes several values is named for what they have in common. */
function caseName(one: Case): string {
  if (one.values.length === 1) return camel(one.values[0]);
  if (one.values.length === 0) return 'request';
  const name = SHARED_CASES.find(([values]) => values.every((value) => one.values.includes(value)));
  if (!name) throw new Error(`name the case of ${one.values.join(', ')} in SHARED_CASES`);
  return name[1];
}

/** The case that takes several values of its key, by values it takes. */
const SHARED_CASES: [string[], string][] = [
  [['user-attachment', 'user-voice'], 'userFile'],
  [['image', 'audio', 'video', 'document'], 'file'],
  [['confirmation', 'permission', 'page'], 'approval'],
  [['input_transcription', 'output_transcription'], 'transcription'],
  [['voice_activity', 'url_context'], 'signal'],
  [['waiting_for_input', 'turn_complete', 'working', 'idle'], 'status'],
];

// ── Swift ────────────────────────────────────────────────────────────

type Named = Extract<Shape, { is: 'object' | 'union' | 'strings' | 'kinds' }>;
type Declared = { shape: Named; paths: string[][]; name: string; isCase: boolean };

/** Every type to declare, found once for each distinct shape. */
class Types {
  readonly #declared = new Map<string, Declared>();
  readonly #defs = new Map<string, Shape>();

  add(root: string, shape: Shape, defs: Map<string, Shape>) {
    for (const [name, definition] of defs) this.#defs.set(name, definition);
    if (!isNamed(shape)) throw new Error(`${root} is no object or union`);
    this.#visit(shape, [root]);
  }

  /** The shape's key: a reference counts as what it names, so one shape read twice is one type. */
  #key(shape: Shape): string {
    const open: string[] = [];
    const plain = (value: Shape): unknown => {
      if (value.is !== 'ref') return walk(value);
      const depth = open.indexOf(value.to);
      if (depth !== -1) return `up ${open.length - depth}`;
      open.push(value.to);
      const read = walk(this.#at(value));
      open.pop();
      return read;
    };
    const walk = (value: unknown): unknown => {
      if (Array.isArray(value)) return value.every(isText) ? [...value].sort() : value.map(walk);
      if (typeof value !== 'object' || value === null) return value;
      if ('is' in value && value.is === 'ref') return plain(value as Shape);
      return Object.fromEntries(
        Object.entries(value)
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([name, inner]) => [name, walk(inner)]),
      );
    };
    return JSON.stringify(plain(shape));
  }

  #at(shape: Shape): Shape {
    if (shape.is !== 'ref') return shape;
    const found = this.#defs.get(shape.to);
    if (!found) throw new Error(`${shape.to} is not defined`);
    return found;
  }

  #visit(given: Shape, path: string[], isCase = false) {
    const shape = this.#at(given);
    if (shape.is === 'array' || shape.is === 'map' || shape.is === 'nullable') {
      const last = path[path.length - 1];
      const inner = shape.is === 'nullable' ? last : single(last);
      this.#visit(shape.of, [...path.slice(0, -1), inner]);
      return;
    }
    if (!isNamed(shape)) return;
    const key = this.#key(shape);
    const known = this.#declared.get(key);
    if (known) {
      known.paths.push(path);
      return;
    }
    this.#declared.set(key, { shape, paths: [path], name: '', isCase });
    if (shape.is === 'object') this.#visitFields(shape, path);
    if (shape.is === 'union') {
      for (const one of shape.cases)
        this.#visit(payload(shape, one), [...path, caseName(one)], true);
    }
    if (shape.is === 'kinds') {
      for (const kind of shape.kinds) this.#visit(kind, [...path, kindName(kind)]);
    }
  }

  #visitFields(shape: ObjectShape, path: string[]) {
    for (const [name, field] of Object.entries(shape.fields))
      this.#visit(field.shape, [...path, name]);
  }

  /** Names each type by its own field, then by as many of its parents as it takes to be the only one. */
  name() {
    const all = [...this.#declared.values()];
    const taken = new Set<string>();
    for (const one of all) {
      const root = one.paths.find((path) => path.length === 1);
      if (!root) continue;
      one.name = root[0];
      taken.add(one.name);
    }
    let left = all.filter((one) => !one.name);
    for (let depth = 1; left.length > 0; depth++) {
      const wanted = new Map<string, Declared[]>();
      for (const one of left) {
        const path = one.paths[0];
        // why: A case's own struct says whose case it is, which leaves the short name to its field.
        const name = path
          .slice(-depth - Number(one.isCase))
          .map(pascal)
          .join('');
        if (depth > path.length) throw new Error(`no name of its own for ${path.join('.')}`);
        wanted.set(name, [...(wanted.get(name) ?? []), one]);
      }
      for (const [name, ones] of wanted) {
        if (ones.length > 1 || taken.has(name) || SWIFT_TYPES.has(name)) continue;
        ones[0].name = name;
      }
      for (const [name, ones] of wanted) if (ones[0].name === name) taken.add(name);
      left = left.filter((one) => !one.name);
    }
  }

  type(given: Shape): string {
    const shape = this.#at(given);
    switch (shape.is) {
      case 'json':
        return 'JSONValue';
      case 'string':
        return 'String';
      case 'bool':
        return 'Bool';
      case 'int':
        return 'Int';
      case 'double':
        return 'Double';
      case 'literal':
        return { string: 'String', boolean: 'Bool', number: 'Int' }[typeof shape.value as 'string'];
      case 'array':
        return `[${this.type(shape.of)}]`;
      case 'map':
        return `[String: ${this.type(shape.of)}]`;
      case 'nullable':
        return `${this.type(shape.of)}?`;
      default: {
        const found = this.#declared.get(this.#key(shape));
        if (!found?.name) throw new Error('a shape was not declared');
        return found.name;
      }
    }
  }

  swift(): string[] {
    return [...this.#declared.values()]
      .sort((a, b) => (a.name < b.name ? -1 : 1))
      .map(({ shape, name }) => {
        if (shape.is === 'object') return this.#struct(name, shape);
        if (shape.is === 'strings') return stringEnum(name, shape.values);
        if (shape.is === 'union') return this.#unionEnum(name, shape);
        return this.#kindsEnum(name, shape.kinds);
      });
  }

  #struct(name: string, shape: ObjectShape): string {
    const fields = Object.entries(shape.fields).map(([key, field]) => {
      const inner = this.#at(field.shape);
      const type = this.type(field.shape);
      const optional = !field.required;
      const literal = inner.is === 'literal' && field.required ? inner.value : undefined;
      return {
        key,
        name: quoted(key),
        type: optional && !type.endsWith('?') ? `${type}?` : type,
        fallback: literal === undefined ? (optional ? 'nil' : undefined) : JSON.stringify(literal),
        read:
          inner.is === 'json' ? 'json' : inner.is === 'nullable' && field.required ? 'null' : '',
      };
    });
    const lines = [`public struct ${name}: Codable, Hashable, Sendable {`];
    for (const field of fields) lines.push(`  public var ${field.name}: ${field.type}`);
    const args = fields.map(
      (field) => `${field.name}: ${field.type}${field.fallback ? ` = ${field.fallback}` : ''}`,
    );
    lines.push(
      '',
      `  public init(${args.length > 0 ? `\n    ${args.join(',\n    ')}\n  ` : ''}) {`,
    );
    for (const field of fields) lines.push(`    self.${field.key} = ${field.name}`);
    lines.push('  }');
    // why: Swift's own coding reads a null as a missing value, and writes neither.
    if (fields.some((field) => field.read)) lines.push('', ...coding(fields));
    return [...lines, '}'].join('\n');
  }

  #unionEnum(name: string, shape: Extract<Shape, { is: 'union' }>): string {
    const cases = shape.cases.map((one) => ({
      ...one,
      name: camel(caseName(one)),
      type: this.type(payload(shape, one)),
    }));
    const bare = cases.find((one) => one.values.length === 0);
    const lines = [
      `/// Told apart by \`${shape.key}\`.`,
      `public enum ${name}: Codable, Hashable, Sendable {`,
      ...cases.map((one) => `  case ${quoted(one.name)}(${one.type})`),
      '  /// One this app does not know, from a newer host.',
      '  case unknown(JSONValue)',
      '',
      `  private enum Key: String, CodingKey { case key = ${JSON.stringify(shape.key)} }`,
      '',
      '  public init(from decoder: any Decoder) throws {',
      '    let key = try decoder.container(keyedBy: Key.self)',
      `    switch try key.decode${bare ? 'IfPresent' : ''}(String.self, forKey: .key) {`,
    ];
    for (const one of cases) {
      const match =
        one.values.length === 0 ? 'nil' : one.values.map((v) => JSON.stringify(v)).join(', ');
      lines.push(`    case ${match}: self = .${one.name}(try ${one.type}(from: decoder))`);
    }
    lines.push(
      '    default: self = .unknown(try JSONValue(from: decoder))',
      '    }',
      '  }',
      '',
      '  public func encode(to encoder: any Encoder) throws {',
      '    switch self {',
    );
    for (const one of cases) {
      lines.push(`    case .${one.name}(let value):`);
      if (one.values.length === 1) {
        lines.push(
          '      var key = encoder.container(keyedBy: Key.self)',
          `      try key.encode(${JSON.stringify(one.values[0])}, forKey: .key)`,
        );
      }
      lines.push('      try value.encode(to: encoder)');
    }
    lines.push('    case .unknown(let value): try value.encode(to: encoder)', '    }', '  }', '}');
    return lines.join('\n');
  }

  #kindsEnum(name: string, kinds: Shape[]): string {
    const cases = kinds.map((kind) => ({ name: kindName(kind), type: this.type(kind) }));
    if (new Set(cases.map((one) => one.name)).size < cases.length) {
      throw new Error(`${name}: two cases of one kind of JSON value`);
    }
    return [
      `public enum ${name}: Codable, Hashable, Sendable {`,
      ...cases.map((one) => `  case ${quoted(one.name)}(${one.type})`),
      '  /// One this app does not know, from a newer host.',
      '  case unknown(JSONValue)',
      '',
      '  public init(from decoder: any Decoder) throws {',
      '    let value = try decoder.singleValueContainer()',
      ...cases.map(
        (one) =>
          `    if let read = try? value.decode(${one.type}.self) { self = .${one.name}(read); return }`,
      ),
      '    self = .unknown(try value.decode(JSONValue.self))',
      '  }',
      '',
      '  public func encode(to encoder: any Encoder) throws {',
      '    var value = encoder.singleValueContainer()',
      '    switch self {',
      ...[...cases, { name: 'unknown' }].map(
        (one) => `    case .${one.name}(let read): try value.encode(read)`,
      ),
      '    }',
      '  }',
      '}',
    ].join('\n');
  }
}

function isNamed(shape: Shape): shape is Named {
  return ['object', 'union', 'strings', 'kinds'].includes(shape.is);
}

/** What a union's case holds: its object, less the key when the case itself says its value. */
function payload(shape: Extract<Shape, { is: 'union' }>, one: Case): ObjectShape {
  if (one.values.length > 1) return one.object;
  const { [shape.key]: _key, ...fields } = one.object.fields;
  return { is: 'object', fields };
}

function kindName(kind: Shape): string {
  if (kind.is === 'strings' || kind.is === 'string') return 'text';
  if (kind.is === 'array') return 'list';
  if (kind.is === 'bool' || kind.is === 'literal') return 'bool';
  if (kind.is === 'int' || kind.is === 'double') return 'number';
  return 'object';
}

/** The names Swift and this module already use. */
const SWIFT_TYPES = new Set(
  'Any Array Bool Character Codable Data Date Decoder Dictionary Double Encoder Error Float Hashable Int JSONValue Key Never Optional Result Self Sendable Set String Task Type URL Void'.split(
    ' ',
  ),
);

type CodedField = { key: string; name: string; type: string; read: string };

function coding(fields: CodedField[]): string[] {
  const bare = (field: CodedField) => field.type.replace(/\?$/, '');
  return [
    '  private enum CodingKeys: String, CodingKey {',
    `    case ${fields.map((field) => field.name).join(', ')}`,
    '  }',
    '',
    '  public init(from decoder: any Decoder) throws {',
    '    let values = try decoder.container(keyedBy: CodingKeys.self)',
    ...fields.map((field) => {
      const at = `forKey: .${field.key}`;
      if (field.read === 'json') {
        return `    self.${field.key} = values.contains(.${field.key}) ? try values.decode(JSONValue.self, ${at}) : nil`;
      }
      const optional = field.type.endsWith('?') && !field.read;
      const type = field.read ? field.type : bare(field);
      return `    self.${field.key} = try values.decode${optional ? 'IfPresent' : ''}(${type}.self, ${at})`;
    }),
    '  }',
    '',
    '  public func encode(to encoder: any Encoder) throws {',
    '    var values = encoder.container(keyedBy: CodingKeys.self)',
    ...fields.map((field) => {
      const optional = field.type.endsWith('?') && field.read !== 'null';
      return `    try values.encode${optional ? 'IfPresent' : ''}(${field.name}, forKey: .${field.key})`;
    }),
    '  }',
  ];
}

function stringEnum(name: string, values: string[]): string {
  // why: `.none` on an optional is Swift's own `nil`.
  const cases = values.map((value) => ({
    value: JSON.stringify(value),
    name: value === 'none' ? 'none_' : camel(value),
  }));
  if (new Set(cases.map((one) => one.name)).size < cases.length) {
    throw new Error(`${name}: two values share a Swift name`);
  }
  return [
    `public enum ${name}: RawRepresentable, Codable, Hashable, Sendable {`,
    ...cases.map((one) => `  case ${quoted(one.name)}`),
    '  /// One this app does not know, from a newer host.',
    '  case unknown(String)',
    '',
    '  public init(rawValue: String) {',
    '    switch rawValue {',
    ...cases.map((one) => `    case ${one.value}: self = .${one.name}`),
    '    default: self = .unknown(rawValue)',
    '    }',
    '  }',
    '',
    '  public var rawValue: String {',
    '    switch self {',
    ...cases.map((one) => `    case .${one.name}: ${one.value}`),
    '    case .unknown(let value): value',
    '    }',
    '  }',
    '}',
  ].join('\n');
}

/** Each message and shared part of the wire: its Swift name, its schema, and that as JSON Schema. */
export function wireRoots(): { name: string; schema: z.ZodType; json: Schema }[] {
  return (
    [
      [PARTS, 'output'],
      [SENT, 'input'],
      [READ, 'output'],
    ] as const
  ).flatMap(([roots, io]) =>
    Object.entries(roots).map(([name, schema]) => ({
      name,
      schema,
      json: z.toJSONSchema(schema, { io }),
    })),
  );
}

const indented = (text: string) => text.replace(/^(?=.)/gm, '  ');

/** The whole file, as the schemas stand now. */
export function swiftWire(): string {
  const types = new Types();
  for (const { name, json } of wireRoots()) {
    const reader = new Reader(name, json);
    types.add(name, reader.read(json), reader.defs);
  }
  types.name();
  return `${[
    '// Written by `deno task swift-wire` from the schemas of the wire. Do not edit it.',
    '/// The types of the wire.\npublic enum Wire {}',
    [
      '/// The wire an app built with these types speaks, and the header that carries it.',
      'public enum WireVersion {',
      `  public static let current = ${WIRE_VERSION}`,
      `  public static let oldestServed = ${OLDEST_WIRE_VERSION}`,
      `  public static let header = ${JSON.stringify(WIRE_VERSION_HEADER)}`,
      '}',
    ].join('\n'),
    `extension Wire {\n${indented(types.swift().join('\n\n'))}\n}`,
  ].join('\n\n')}\n`;
}

if (import.meta.main) {
  await Deno.mkdir(new URL('./', OUT), { recursive: true });
  await Deno.writeTextFile(OUT, swiftWire());
}
