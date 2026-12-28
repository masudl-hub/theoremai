/**
 * Writes `swift/Sources/TheoremWire/WireTypes.swift`: the Swift types of the wire between a chat
 * app and its host, made from the schemas the client and the handler check it with.
 *
 * - `swift-types.ts` says how a schema's shape becomes a Swift type.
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
import { both, type Field, indented, JSON_SHAPE, type Shape, Types, union } from './swift-types.ts';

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

/** Every type of the wire, named. */
export function wireTypes(): Types {
  const types = new Types();
  for (const { name, json } of wireRoots()) {
    const reader = new Reader(name, json);
    types.add(name, reader.read(json), reader.defs);
  }
  types.name();
  return types;
}

/** The whole file, as the schemas stand now. */
export function swiftWire(): string {
  const types = wireTypes();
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
