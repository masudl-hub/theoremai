import { type ProviderCheckpoint, providerCheckpointSchema } from '@theoremjs/agents';
/**
 * The live wire between the browser and a host's relay: the messages the live
 * client sends (a relay reads them with `parseLiveClientMessage`) and the envelopes it reads
 * back, each checked against its schema.
 *
 * @module
 */

import {
  GATE_DECISIONS,
  type GateDecision,
  type JsonValue,
  jsonValueSchema,
  type PageFailure,
  pageFailureSchema,
  type ToolGate,
  type TraceRecord,
  TURN_EVENT_SCHEMAS,
  type TurnEvent,
  type TurnHistoryMessage,
  toolGateSchema,
  traceRecordSchema,
  turnHistoryMessageSchema,
  z,
} from '@theoremjs/agents';
import type { Equals } from '@theoremjs/agents/kernel';
import {
  type HostErrorBody,
  hostErrorBodySchema,
  type StatedTurn,
  statedTurnSchema,
} from './transport.ts';
import {
  type MalformedEvent,
  readWireLine,
  readWireValue,
  type UnsupportedEvent,
  type WireLines,
} from './wire-line.ts';

/**
 * The live client's first message, before the relay opens the session: the
 * values the call starts with. A relay reads it with `parseLiveOpenMessage`.
 */
export type LiveOpenMessage = {
  type: 'open';
  /** The `WIRE_VERSION` of an app that ships apart from its host. */
  wire?: number;
  history?: TurnHistoryMessage[];
  /** The value chosen for each of the profile's `inputs.options`. */
  options?: Record<string, string>;
  /** What the page tells the agent as the call opens: the client's context package. */
  context?: unknown;
  /** Which prompt lines the call gets, for a host that lets its page choose (`pageStatesTurn`). */
  stated?: StatedTurn;
  /** The model picked for the call, when the profile allows it. */
  model?: string;
  /** That model's effort, when the binding allows it. */
  effort?: string;
  /** A call that dropped, taken up again: the provider's handle, and how long the caller was away. */
  resume?: { providerState: ProviderCheckpoint; awayMs: number };
  /** The host's own `openMessage`, for its relay to read. */
  host?: Record<string, unknown>;
};
const liveOpenMessage = z.object({
  type: z.literal('open'),
  wire: z.number().optional(),
  history: z.array(turnHistoryMessageSchema).optional(),
  options: z.record(z.string(), z.string()).optional(),
  context: z.unknown().optional(),
  stated: statedTurnSchema.optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
  resume: z
    .object({ providerState: providerCheckpointSchema, awayMs: z.number().nonnegative() })
    .optional(),
  host: z.record(z.string(), z.unknown()).optional(),
});
true satisfies Equals<z.infer<typeof liveOpenMessage>, LiveOpenMessage>;
/** The live client's first message, as `parseLiveOpenMessage` checks it for a relay. */
export const liveOpenMessageSchema: z.ZodType<LiveOpenMessage> = liveOpenMessage;

/** What the live client sends its relay once the call is open. */
export type LiveClientMessage =
  | { type: 'audio'; data: string }
  | { type: 'video'; data: string; mimeType: string }
  | { type: 'text'; text: string }
  /** The page's context package, replacing the last: background the model reads without replying. */
  | { type: 'context'; context: unknown }
  /** Run a call the model made, by its id; the live session holds its name, input, and gate. */
  | {
      type: 'executeTool';
      callId: string;
      operationId: string;
      decision?: GateDecision;
      input?: unknown;
      secret?: string;
      /** What the browser did for a tool that runs there; a relay hands it to the session as `page.output`. */
      output?: unknown;
      grantId?: string;
      /** The browser could not do the call; a relay hands it to the session as `page.failed`. */
      failed?: PageFailure;
      unanswered?: true;
    };
const liveClientMessage = z.discriminatedUnion('type', [
  z.object({ type: z.literal('audio'), data: z.string() }),
  z.object({ type: z.literal('video'), data: z.string(), mimeType: z.string() }),
  z.object({ type: z.literal('text'), text: z.string() }),
  z.object({ type: z.literal('context'), context: z.unknown() }),
  z.object({
    type: z.literal('executeTool'),
    callId: z.string().min(1),
    operationId: z.string().min(1).max(256),
    decision: z.enum(GATE_DECISIONS).optional(),
    input: z.unknown().optional(),
    secret: z.string().optional(),
    output: z.unknown().optional(),
    grantId: z.string().min(1).optional(),
    failed: pageFailureSchema.optional(),
    unanswered: z.literal(true).optional(),
  }),
]);
true satisfies Equals<z.infer<typeof liveClientMessage>, LiveClientMessage>;
/** The live client's messages, as `parseLiveClientMessage` checks them for a relay. */
export const liveClientMessageSchema: z.ZodType<LiveClientMessage> = liveClientMessage;

/** The envelopes a relay sends the live client. */
export type LiveServerEnvelope =
  /**
   * The call is open. `startsToolCalls: 'relay'` says the relay runs each call the model makes
   * itself, and sends the page only a step that is the page's: a `dispatched` call to a page
   * tool, or a `gated` call to answer. Left out, the page starts each call (`executeTool`).
   */
  | { type: 'ready'; profile?: string; sessionId?: string; startsToolCalls?: 'page' | 'relay' }
  /** The host's own message, from its relay to its page (`liveHostEnvelope`); Theorem never reads it. */
  | { type: 'host'; message: JsonValue }
  /** The session's events; one of a kind this client does not know arrives as `unsupported`, one that fails its check as `malformed`. */
  | { type: 'events'; events: (TurnEvent | UnsupportedEvent | MalformedEvent)[] }
  /** A trace record the session wrote, from a relay that delivers its traces (the studio). */
  | { type: 'trace'; record: TraceRecord }
  /** The relay's error body, read as a host error. */
  | ({ type: 'error' } & HostErrorBody)
  /**
   * The relay's answer to the browser's `executeTool`: the session settled the
   * call (its tool events carry what happened), holds it on a gate, or refused
   * the message (the relay's error body, read as a host error).
   */
  | { type: 'executeToolResult'; callId: string; operationId: string; status: 'settled' }
  | {
      type: 'executeToolResult';
      callId: string;
      operationId: string;
      status: 'dispatched';
      grantId: string;
      arguments: Record<string, unknown>;
    }
  | {
      type: 'executeToolResult';
      callId: string;
      operationId: string;
      status: 'gated';
      gate: ToolGate;
    }
  | {
      type: 'executeToolResult';
      callId: string;
      operationId: string;
      status: 'refused';
      body: HostErrorBody;
    };

/** Each envelope kind as it arrives: `events` holds values each checked as a turn event on its own. */
export type LiveServerWireEnvelope =
  | Exclude<LiveServerEnvelope, { type: 'events' }>
  | { type: 'events'; events: unknown[] };

const liveServerEnvelopeKinds = {
  ready: z.object({
    type: z.literal('ready'),
    profile: z.string().optional(),
    sessionId: z.string().optional(),
    startsToolCalls: z.enum(['page', 'relay']).optional(),
  }),
  host: z.object({ type: z.literal('host'), message: jsonValueSchema }),
  events: z.object({ type: z.literal('events'), events: z.array(z.unknown()) }),
  trace: z.object({ type: z.literal('trace'), record: traceRecordSchema }),
  error: z.object({ type: z.literal('error') }).and(hostErrorBodySchema),
  executeToolResult: z.discriminatedUnion('status', [
    z.object({
      type: z.literal('executeToolResult'),
      callId: z.string().min(1),
      operationId: z.string().min(1).max(256),
      status: z.literal('dispatched'),
      grantId: z.string().min(1),
      arguments: z.record(z.string(), z.unknown()),
    }),
    z.object({
      type: z.literal('executeToolResult'),
      callId: z.string(),
      status: z.literal('settled'),
      operationId: z.string().min(1).max(256),
    }),
    z.object({
      type: z.literal('executeToolResult'),
      callId: z.string(),
      status: z.literal('gated'),
      operationId: z.string().min(1).max(256),
      gate: toolGateSchema,
    }),
    z.object({
      type: z.literal('executeToolResult'),
      callId: z.string(),
      status: z.literal('refused'),
      operationId: z.string().min(1).max(256),
      body: hostErrorBodySchema,
    }),
  ]),
};
true satisfies Equals<
  z.infer<(typeof liveServerEnvelopeKinds)[keyof typeof liveServerEnvelopeKinds]>,
  LiveServerWireEnvelope
>;
/** Each envelope a relay sends and its schema; `events` holds values to check one by one. */
export const LIVE_SERVER_ENVELOPES: WireLines<LiveServerWireEnvelope> = liveServerEnvelopeKinds;

/**
 * One envelope's text from the relay, checked: an envelope or event of a kind
 * this client does not know is `unsupported`, and one that fails its check is
 * `malformed`. A malformed event leaves the envelope's other events standing.
 */
export function parseLiveServerEnvelope(
  text: string,
): LiveServerEnvelope | UnsupportedEvent | MalformedEvent {
  const envelope = readWireLine(LIVE_SERVER_ENVELOPES, text);
  if (envelope.type !== 'events') return envelope;
  return {
    type: 'events',
    events: envelope.events.map((event) => readWireValue(TURN_EVENT_SCHEMAS, event)),
  };
}

/** What the session did with an `executeTool`: settled the call, or holds it on a gate. */
export type LiveToolStep =
  | { status: 'settled' }
  | { status: 'gated'; gate: ToolGate }
  | { status: 'dispatched'; grantId: string; arguments: Record<string, unknown> };

/**
 * Ask the relay to run `LiveSession.executeTool` for a call the model made.
 * `decision` answers its gate; `input` is the user's edit to an approval;
 * `secret` is the key the user typed at a sign-in gate, sent once: the
 * session makes it the credential for the gate's slot. `output` is the
 * browser's result for a tool the page answers (`answeredBy: 'page'`).
 */
export type ExecuteToolOnRelay = (
  args: Omit<Extract<LiveClientMessage, { type: 'executeTool' }>, 'type'>,
) => Promise<LiveToolStep>;

export type LiveSocket = Pick<
  WebSocket,
  'readyState' | 'binaryType' | 'send' | 'close' | 'onopen' | 'onmessage' | 'onclose' | 'onerror'
>;
/** Which open a socket is for: `reconnect` is a try at taking a dropped call up again. */
export type LiveSocketOpen = { reconnect: boolean };
/** What a call connects to: a profile the relay knows by id, or the host's own message for its relay. */
export type LiveConnection = {
  profile?: string;
  openMessage?: Record<string, unknown>;
  /** As `LiveClientOptions.relayUrl`. */
  relayUrl?: string;
  /** As `LiveClientOptions.createSocket`: makes the socket for each open, first and every retry. */
  createSocket?: (url: string, open: LiveSocketOpen) => LiveSocket | Promise<LiveSocket>;
};
