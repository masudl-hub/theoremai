import {
  type AskResponse,
  askResponseSchema,
  type GateReference,
  gateReferenceSchema,
  TOOL_GATE_KINDS,
  type ToolGate,
} from '@theoremjs/agents';
import type { PageDispatchResult } from './page-dispatch.ts';
/**
 * Transport contract between a Theorem chat UI and the host that runs turns.
 *
 * The browser never holds the profile: it asks the transport to `describe` the
 * profile's client-safe interface, then streams turns / tool invokes through it.
 * `createHttpTransport` speaks to `createTheoremHandler` (`@theoremjs/web/server`);
 * hosts with their own wire format implement {@link TheoremTransport} directly.
 *
 * @module
 */

import {
  describeError,
  type ErrorKind,
  errorKindSchema,
  type GateDecision,
  isAbortError,
  pageFailureSchema,
  TheoremError,
  TIMER_MAX_MS,
  TURN_EVENT_SCHEMAS,
  type TurnEvent,
  type TurnToolSnapshot,
  throwIfAborted,
  turnEventSchema,
  turnToolSnapshotSchema,
  type UserPart,
  userPartSchema,
  z,
} from '@theoremjs/agents';
import {
  type ErrorCopies,
  errorCopiesSchema,
  kindOfHttpStatus,
} from '@theoremjs/agents/guardrails';
import {
  type ProfileInterface,
  profileInterfaceSchema,
  type TranscriptBlock,
} from '@theoremjs/agents/interface';
import type { Equals } from '@theoremjs/agents/kernel';
import type { PagePart } from './tool-resume.ts';
import type { TraceFeed } from './trace-feed.ts';
import { pageBlockSchema, transcriptBlockSchema } from './transcript-schema.ts';
import {
  checkWire,
  type MalformedEvent,
  parseWireJson,
  readWireLine,
  type UnsupportedEvent,
  type WireLines,
} from './wire-line.ts';
import { WIRE_VERSION, WIRE_VERSION_HEADER } from './wire-version.ts';

export type { MalformedEvent, UnsupportedEvent, WireLines } from './wire-line.ts';

export type EncodedBlob = { name: string; mimeType: string; data: string };
const encodedBlob = z.object({ name: z.string(), mimeType: z.string(), data: z.string() });
true satisfies Equals<z.infer<typeof encodedBlob>, EncodedBlob>;

/** Turn input as sent over the wire (media is base64-encoded). */
export type TheoremTurnInput = {
  text?: string;
  /**
   * The message's words and refs in order, when it names the host's objects. The server writes
   * `text` from them, so a `text` sent beside them is not read.
   */
  parts?: UserPart[];
  /**
   * The person's answers to the card the conversation waits on. The server checks them against
   * that card and writes `text` from them, so a `text` or `parts` sent beside them is refused.
   */
  answers?: AskResponse;
  attachments?: EncodedBlob[];
  voice?: EncodedBlob[];
  /** The value chosen for each of the profile's `inputs.options`. */
  options?: Record<string, string>;
  /** What the page wants the agent to know: any JSON. The host reads it as untrusted. */
  context?: unknown;
};
const theoremTurnInput = z.object({
  options: z.record(z.string(), z.string()).optional(),
  context: z.unknown().optional(),
  text: z.string().optional(),
  parts: z.array(userPartSchema).optional(),
  answers: askResponseSchema.optional(),
  attachments: z.array(encodedBlob).optional(),
  voice: z.array(encodedBlob).optional(),
});
true satisfies Equals<z.infer<typeof theoremTurnInput>, TheoremTurnInput>;

/**
 * State only the client holds, for hosts whose profile also lives in the browser
 * (the studio). `createHttpTransport` never sends it: `createTheoremHandler`
 * keeps permissions, paused calls, and tool snapshots in its own session.
 */
export type TheoremReplay = {
  gateKind?: ToolGate['kind'];
  sessionPermissions?: string[];
  name?: string;
  input?: unknown;
  snapshot?: TurnToolSnapshot;
  promoted?: string[];
  model?: string;
  effort?: string;
};
const theoremReplay = z.object({
  gateKind: z.enum(TOOL_GATE_KINDS).optional(),
  sessionPermissions: z.array(z.string()).optional(),
  name: z.string().optional(),
  input: z.unknown().optional(),
  snapshot: turnToolSnapshotSchema.optional(),
  promoted: z.array(z.string()).optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
});
true satisfies Equals<z.infer<typeof theoremReplay>, TheoremReplay>;
/** For a host that reads the studio's client-held state. */
export const theoremReplaySchema: z.ZodType<TheoremReplay> = theoremReplay;

/** An id the client made: trimmed, never blank. */
const clientId = z.string().trim().min(1);

/** Which prompt lines a turn gets: the path it says it came by, and its `identity.options`. */
export type StatedTurn = {
  path?: string;
  options?: Record<string, string>;
};
const statedTurn = z.object({
  path: z.string().optional(),
  options: z.record(z.string(), z.string()).optional(),
});
true satisfies Equals<z.infer<typeof statedTurn>, StatedTurn>;
/** A stated turn off the wire. */
export const statedTurnSchema: z.ZodType<StatedTurn> = statedTurn;

/**
 * One message. The host resolves the profile and owns the conversation: the
 * client sends only the message and the ref of the conversation it continues.
 *
 * A message sent while the reply waits on gates walks away from them: `abandon`
 * names the waiting calls. The host settles each one cancelled, streams those
 * events first, and gives the model each call's answer before the message.
 */
export type TheoremTurnRequest = {
  input: TheoremTurnInput;
  /** The ref of the conversation this message continues; none starts one. */
  conversation?: string;
  model?: string;
  effort?: string;
  /** For a host that lets its page choose (`pageStatesTurn`); any other host refuses it. */
  stated?: StatedTurn;
  /** Client-generated id so a steer or stop sent while the reply goes on can find this reply. */
  turnId?: string;
  /**
   * The client's id for this message. A message keeps its id when the page sends it again, so a
   * host that saves messages itself (`intake`) saves it one time.
   */
  id?: string;
  /** invariant: Both issued IDs identify each paused action that this message abandons. */
  abandon?: GateReference[];
  /** The tools the person allowed for the page, for a host without a session (the studio). */
  replay?: Pick<TheoremReplay, 'sessionPermissions'>;
  /**
   * The page's transcript before this message, sent only after the host answered that it can no
   * longer open `conversation` (`session.conversation_unknown`). A host that restores from it (the
   * studio) goes on from it under a new ref; `createTheoremHandler` keeps the conversation its own
   * and does not.
   */
  transcript?: TranscriptBlock[];
};
const theoremTurnRequest = z.object({
  input: theoremTurnInput,
  conversation: z.string().min(1).optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
  stated: statedTurn.optional(),
  turnId: clientId.optional(),
  id: clientId.optional(),
  abandon: z.array(gateReferenceSchema).min(1).optional(),
  replay: theoremReplay.pick({ sessionPermissions: true }).optional(),
  transcript: z.array(transcriptBlockSchema).optional(),
});
true satisfies Equals<z.infer<typeof theoremTurnRequest>, TheoremTurnRequest>;
/** A `/turn` body as `createTheoremHandler` reads it. */
export const theoremTurnRequestSchema: z.ZodType<TheoremTurnRequest> = theoremTurnRequest;

/** What the user answers a gate with; walking away rides on the next message (`TheoremTurnRequest.abandon`). */
const INVOKE_DECISIONS = ['approve', 'deny'] as const satisfies readonly GateDecision[];

/**
 * The user's answer to a tool call the host paused on a gate. `approve` runs it
 * (with `input` when the user edited it); `deny` refuses it. The host settles
 * each one, so the model and the trace read what the user chose. The tool's
 * registered permission decides how long an approval lasts, not the client.
 */
export type TheoremInvokeRequest = {
  /** Call id of the paused tool call (`tool.callId` on its gate event). */
  gateId: string;
  operationId: string;
  decision: (typeof INVOKE_DECISIONS)[number];
  /** The user's edit of the model's input; only with `approve`. */
  input?: unknown;
  /**
   * The key or token the user typed at a bearer or API-key sign-in gate, only
   * with `approve`. The server saves it for the session and never sends it
   * back; an OAuth gate resumes with the gate id alone, once the host's
   * callback saved the token.
   */
  secret?: string;
  /** The page's answer to a `page` gate, only with `approve`: the tool's output schema checks it. */
  page?: PagePart;
  /** The ref of the conversation whose reply waits on the gate. */
  conversation?: string;
  /** Client-generated id so a steer or stop sent while the reply goes on can find this reply. */
  turnId?: string;
  replay?: TheoremReplay;
};
const pagePart = z.union([
  z.strictObject({ unanswered: z.literal(true) }),
  z.strictObject({ failed: pageFailureSchema }),
  z
    .strictObject({ output: z.unknown() })
    .refine((part) => 'output' in part)
    .transform((part) => ({ output: part.output })),
]);
const theoremInvokeRequest = z.object({
  gateId: z.string().min(1),
  operationId: z.string().min(1).max(256),
  decision: z.enum(INVOKE_DECISIONS),
  input: z.unknown().optional(),
  secret: z.string().optional(),
  page: pagePart.optional(),
  conversation: z.string().min(1).optional(),
  turnId: clientId.optional(),
  replay: theoremReplay.optional(),
});
true satisfies Equals<z.infer<typeof theoremInvokeRequest>, TheoremInvokeRequest>;
/** An `/invoke` body as `createTheoremHandler` reads it. */
export const theoremInvokeRequestSchema: z.ZodType<TheoremInvokeRequest> = theoremInvokeRequest;

/**
 * The person's message for an in-flight reply. With `turnId`, it goes to the turn this page
 * started. Without it, it goes to the reply that holds `conversation` now, one the view says runs
 * elsewhere (`ConversationView.running`).
 */
export type TheoremSteerRequest =
  | {
      turnId: string;
      /** The client's id for this steer; the turn's `stage` event names it in `injected` once it lands. */
      id: string;
      /**
       * The message, as a `/turn` posts one. The host makes the user message the model reads; the
       * words of `answers` it writes from the card the reply holds.
       */
      input: Pick<TheoremTurnInput, 'text' | 'parts' | 'attachments' | 'voice' | 'answers'>;
      /** The ref of the conversation the turn replies in, when the page has one. */
      conversation?: string;
    }
  | {
      id: string;
      input: Pick<TheoremTurnInput, 'text' | 'parts' | 'attachments' | 'voice' | 'answers'>;
      conversation: string;
    };
const steerInput = theoremTurnInput.pick({
  text: true,
  parts: true,
  attachments: true,
  voice: true,
  answers: true,
});
const theoremSteerRequest = z.union([
  z.object({
    turnId: clientId,
    id: clientId,
    input: steerInput,
    conversation: z.string().min(1).optional(),
  }),
  z.object({ id: clientId, input: steerInput, conversation: z.string().min(1) }),
]);
true satisfies Equals<z.infer<typeof theoremSteerRequest>, TheoremSteerRequest>;
/** A `/steer` body as `createTheoremHandler` reads it. */
export const theoremSteerRequestSchema: z.ZodType<TheoremSteerRequest> = theoremSteerRequest;

/**
 * A message the host saved itself (`intake`), with no reply to it on this request. `landsAs` is
 * each id a reply names the message by when it reads it: an inject's id on a `stage` line, an id
 * in a `conversation` line's `opened`, or a block's id in the conversation.
 */
export type TheoremSavedMessage = { conversation: string; landsAs: string[] };
const theoremSavedMessage = z.object({
  conversation: z.string().min(1),
  landsAs: z.array(z.string().min(1)).min(1),
});
true satisfies Equals<z.infer<typeof theoremSavedMessage>, TheoremSavedMessage>;

/**
 * What the host did with a steer. With `saved`, the host keeps the message, and the page does not
 * send it again. Without it, the steer is in the memory of a run that keeps no conversation, and the
 * page sends it again when the run ends without it.
 */
export type TheoremSteerReply = { saved?: TheoremSavedMessage };
const theoremSteerReply = z.object({ saved: theoremSavedMessage.optional() });
true satisfies Equals<z.infer<typeof theoremSteerReply>, TheoremSteerReply>;
/** A `/steer` reply as the browser reads it. */
export const theoremSteerReplySchema: z.ZodType<TheoremSteerReply> = theoremSteerReply;

/**
 * Stop an in-flight reply where it stands; its stream ends with what the reply left. With
 * `turnId`, the turn this page started; with `conversation`, the reply that holds it now, one the
 * view says runs elsewhere (`ConversationView.running`).
 */
export type TheoremStopRequest = { turnId: string } | { conversation: string };
const theoremStopRequest = z.union([
  z.object({ turnId: clientId }),
  z.object({ conversation: z.string().min(1) }),
]);
true satisfies Equals<z.infer<typeof theoremStopRequest>, TheoremStopRequest>;
/** A `/stop` body as `createTheoremHandler` reads it. */
export const theoremStopRequestSchema: z.ZodType<TheoremStopRequest> = theoremStopRequest;

/**
 * The ref the store issued for the conversation a run wrote: the client sends
 * it with its next request. It comes before the run's error, which ends the stream.
 * `posted` marks the write that holds the person's new message: a run that
 * fails before it leaves the message unsent. `landsAs` says the host saved the message itself
 * (`intake`), and is each id a reply names it by (see `TheoremSavedMessage`). `opened` is the id
 * of each item that waited for the model and that the reply starting here reads first.
 */
export type ConversationLine = {
  type: 'conversation';
  ref: string;
  posted?: true;
  landsAs?: string[];
  opened?: string[];
};
const conversationLine = z.object({
  type: z.literal('conversation'),
  ref: z.string().min(1),
  posted: z.literal(true).optional(),
  landsAs: z.array(z.string().min(1)).min(1).optional(),
  opened: z.array(z.string().min(1)).min(1).optional(),
});
true satisfies Equals<z.infer<typeof conversationLine>, ConversationLine>;
/** The line that names a reply's conversation, as the browser reads it. */
export const conversationLineSchema: z.ZodType<ConversationLine> = conversationLine;

/** The lines a chat's reply streams: turn events, and the conversation's ref. */
export const CHAT_LINES: WireLines<TurnEvent | ConversationLine> = {
  ...TURN_EVENT_SCHEMAS,
  conversation: conversationLine,
};

/**
 * A reply that runs now, away from the page that reads it: another tab, another channel, a page
 * reloaded while it ran. The app's store says so (`ConversationSnapshot.running`).
 */
export type RunningReply = {
  /** When the reply started, in epoch milliseconds. */
  since: number;
  /** What the person said that the transcript does not hold yet, the messages the reply answers first. */
  prompt: TranscriptBlock[];
  /**
   * When the hold the reply runs under lapses unless it is renewed, in epoch milliseconds. A page
   * that has heard nothing by then reads the conversation again.
   */
  heldUntil: number;
};
const runningReply = z.object({
  since: z.number(),
  prompt: z.array(transcriptBlockSchema),
  heldUntil: z.number(),
});
true satisfies Equals<z.infer<typeof runningReply>, RunningReply>;

/**
 * A message of the person's that the host saved and that no saved reply has read. `blocks` is what
 * the transcript shows once a reply reads it: its words, then a block for each file.
 */
export type WaitingMessage = { id: string; blocks: TranscriptBlock[] };
const waitingMessage = z.object({ id: z.string(), blocks: z.array(transcriptBlockSchema) });
true satisfies Equals<z.infer<typeof waitingMessage>, WaitingMessage>;

/** What the browser draws: the transcript, the reply that waits on gates, and one that runs elsewhere. */
export type ConversationView = {
  /** The newest page of the transcript, as the host's store pages it. */
  transcript: TranscriptBlock[];
  /**
   * The cursor of the blocks before `transcript`, for `transport.earlier`. Absent when `transcript`
   * starts the conversation.
   */
  earlier?: string;
  /** The reply that waits on gates: its events, and its blocks as the transcript will keep them. */
  paused?: { events: TurnEvent[]; blocks: TranscriptBlock[] };
  /** A reply that runs now, away from this page. The page shows it working, and can stop and steer it. */
  running?: RunningReply;
  /**
   * The host pushes the end of a call that still runs. `retryMs` is its wait to reopen the push.
   * With none, or 0, the page leaves at least a second from one opening to the next.
   * `since` is the session's notifier mark this read was taken under, for the page's `/notify`.
   * Unset (a host before 0.3.5), the push says `changed` as it opens.
   */
  notify?: { retryMs?: number; since?: string };
  /** The host streams the lines of a reply that runs elsewhere (`transport.follow`). */
  follow?: true;
  /**
   * Results wait that no reply has read: the page wakes the conversation (`transport.wake`). While
   * they still wait after a wake, the page waits longer before each next one, up to 10 minutes.
   */
  wake?: true;
  /**
   * The person's messages that the host saved and that no saved reply has read, in the order they
   * were sent. A message can wait with no `wake`: the next message's reply reads it. Empty when none
   * waits. Unset on a host that keeps its own `inbox`.
   */
  waiting?: WaitingMessage[];
};
const conversationView = z.object({
  transcript: z.array(transcriptBlockSchema),
  earlier: z.string().min(1).optional(),
  paused: z
    .object({ events: z.array(turnEventSchema), blocks: z.array(transcriptBlockSchema) })
    .optional(),
  running: runningReply.optional(),
  notify: z
    .object({ retryMs: z.number().optional(), since: z.string().min(1).optional() })
    .optional(),
  follow: z.literal(true).optional(),
  wake: z.literal(true).optional(),
  waiting: z.array(waitingMessage).optional(),
});
true satisfies Equals<z.infer<typeof conversationView>, ConversationView>;
/** A conversation as the browser reads it back. */
export const conversationViewSchema: z.ZodType<ConversationView> = conversationView;

/**
 * Read a conversation: a `/conversation` body. With no `before`, the host answers its view, with
 * the newest page of its transcript. With `before`, a cursor a view or an earlier page gave, it
 * answers the page before it (`TheoremEarlierPage`).
 */
export type TheoremConversationRequest = { conversation: string; before?: string };
const theoremConversationRequest = z.object({
  conversation: z.string().min(1),
  before: z.string().min(1).optional(),
});
true satisfies Equals<z.infer<typeof theoremConversationRequest>, TheoremConversationRequest>;
/** A `/conversation` body as `createTheoremHandler` reads it. */
export const theoremConversationRequestSchema: z.ZodType<TheoremConversationRequest> =
  theoremConversationRequest;

/** A page of the transcript before a cursor: what `/conversation` answers a body with `before`. */
export type TheoremEarlierPage = {
  transcript: TranscriptBlock[];
  /** The cursor of the blocks before this page. Absent when this page starts the conversation. */
  earlier?: string;
};
const theoremEarlierPage = z.object({
  transcript: z.array(transcriptBlockSchema),
  earlier: z.string().min(1).optional(),
});
true satisfies Equals<z.infer<typeof theoremEarlierPage>, TheoremEarlierPage>;
/** An `/earlier` reply as the browser reads it. */
export const theoremEarlierPageSchema: z.ZodType<TheoremEarlierPage> = theoremEarlierPage;

/** Follow the reply that runs on a conversation now: a `/follow` body. */
export type TheoremFollowRequest = { conversation: string };
const theoremFollowRequest = z.object({ conversation: z.string().min(1) });
true satisfies Equals<z.infer<typeof theoremFollowRequest>, TheoremFollowRequest>;
/** A `/follow` body as `createTheoremHandler` reads it. */
export const theoremFollowRequestSchema: z.ZodType<TheoremFollowRequest> = theoremFollowRequest;

/**
 * Wake the conversation: the model takes up the results of its background calls that ended and it
 * has not read, in a reply to no message. A `/wake` body. The host does nothing when no result
 * waits, a reply waits on gates or answers a message, or another wake took them already.
 */
export type TheoremWakeRequest = {
  conversation: string;
  /** What the page sends with every message: its option picks and context. */
  input?: Pick<TheoremTurnInput, 'options' | 'context'>;
  model?: string;
  effort?: string;
  /** Client-generated id so the page can stop this reply, as it stops a message's. */
  turnId?: string;
};
const theoremWakeRequest = z.object({
  conversation: z.string().min(1),
  input: theoremTurnInput.pick({ options: true, context: true }).optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
  turnId: clientId.optional(),
});
true satisfies Equals<z.infer<typeof theoremWakeRequest>, TheoremWakeRequest>;
/** A `/wake` body as `createTheoremHandler` reads it. */
export const theoremWakeRequestSchema: z.ZodType<TheoremWakeRequest> = theoremWakeRequest;

/**
 * Listen for changes to this session: a background call ended, or the app saved a reply. A
 * `/notify` body. `since`, the mark of the page's last read (`ConversationView.notify.since`): the
 * push says `changed` as it opens only when something was published after it. Unset, it always does.
 */
export type TheoremNotifyRequest = { since?: string };
const theoremNotifyRequest = z.strictObject({ since: z.string().min(1).optional() });
/** A `/notify` body as `createTheoremHandler` reads it. */
export const theoremNotifyRequestSchema: z.ZodType<TheoremNotifyRequest> = theoremNotifyRequest;

/** A line of `/notify`: something in the session changed, so read the conversation again. */
export type NotifyLine = { type: 'changed' };
/** Each line of a `/notify` stream and its schema. */
export const NOTIFY_LINES: WireLines<NotifyLine> = {
  changed: z.object({ type: z.literal('changed') }),
};

/**
 * Cut the conversation after the transcript block with id `after` (null empties it): a
 * `/rewind` body. A reply waiting on gates is walked away from first.
 */
export type TheoremRewindRequest = { conversation: string; after: string | null };
const theoremRewindRequest = z.object({
  conversation: z.string().min(1),
  after: z.string().min(1).nullable(),
});
true satisfies Equals<z.infer<typeof theoremRewindRequest>, TheoremRewindRequest>;
/** A `/rewind` body as `createTheoremHandler` reads it. */
export const theoremRewindRequestSchema: z.ZodType<TheoremRewindRequest> = theoremRewindRequest;

/** Start a conversation on blocks the host wrote, not ran: a `/conversation/start` body. */
export type TheoremStartRequest = { blocks: TranscriptBlock[] };
// invariant: These blocks are a page's; only the app's own save sets a block's `host`.
const theoremStartRequest = z.object({ blocks: z.array(pageBlockSchema) });
true satisfies Equals<z.infer<typeof theoremStartRequest>, TheoremStartRequest>;
/** A `/conversation/start` body as a host reads it. */
export const theoremStartRequestSchema: z.ZodType<TheoremStartRequest> = theoremStartRequest;

/** A rewound or started conversation: its new ref, and what the browser draws. */
export type TheoremRewound = { conversation: string; view: ConversationView };
const theoremRewound = z.object({ conversation: z.string().min(1), view: conversationView });
true satisfies Equals<z.infer<typeof theoremRewound>, TheoremRewound>;
/** A `/rewind` or `/start` reply as the browser reads it. */
export const theoremRewoundSchema: z.ZodType<TheoremRewound> = theoremRewound;

/** A turn event, one of a kind this client does not know (`unsupported`), or one that failed its check (`malformed`). */
export type ClientTurnEvent = TurnEvent | UnsupportedEvent | MalformedEvent;

export type TurnEventSink = (event: ClientTurnEvent) => void;

/** A line of a chat's reply: a turn event, or the ref of the conversation it wrote. */
export type ChatLine = ClientTurnEvent | ConversationLine;

export type ChatLineSink = (line: ChatLine) => void;

export interface TheoremTransport {
  /** Client-safe interface for the host's profile (inputs, models, guardrail view). */
  describe(signal?: AbortSignal): Promise<ProfileInterface>;
  turn(request: TheoremTurnRequest, onLine: ChatLineSink, signal?: AbortSignal): Promise<void>;
  invoke(request: TheoremInvokeRequest, onLine: ChatLineSink, signal?: AbortSignal): Promise<void>;
  steer(request: TheoremSteerRequest): Promise<TheoremSteerReply>;
  /** Stops the reply; refused (`session.turn_ended`) when this host is not running it. */
  stop(request: TheoremStopRequest): Promise<void>;
  /** The conversation under `ref`, as the host shows it: the newest page of its transcript. */
  conversation(
    request: Omit<TheoremConversationRequest, 'before'>,
    signal?: AbortSignal,
  ): Promise<ConversationView>;
  /** The page of the transcript before `before`, a cursor the view or an earlier page gave. */
  earlier?(
    request: Required<TheoremConversationRequest>,
    signal?: AbortSignal,
  ): Promise<TheoremEarlierPage>;
  /**
   * Calls `changed` for each line of the host's push, and settles when the push ends. The push
   * says `changed` as it opens only when the session changed after `request.since`.
   */
  notify?(request: TheoremNotifyRequest, changed: () => void, signal: AbortSignal): Promise<void>;
  /**
   * Streams the lines of the reply that runs on the conversation now, whoever started it, from its
   * first line until it ends. No line at all when none runs.
   */
  follow?(request: TheoremFollowRequest, onLine: ChatLineSink, signal?: AbortSignal): Promise<void>;
  /** Streams the reply a wake runs; no line at all when the host had nothing to wake for. */
  wake?(request: TheoremWakeRequest, onLine: ChatLineSink, signal?: AbortSignal): Promise<void>;
  /** The conversation cut after a transcript block, under the ref the host issued for it. */
  rewind(request: TheoremRewindRequest, signal?: AbortSignal): Promise<TheoremRewound>;
  pageResult?(result: PageDispatchResult, signal?: AbortSignal): Promise<void>;
  /** Trace records the host sends back, when it delivers them (the studio does). */
  traces?: TraceFeed;
}

/**
 * A failure the host reported: its kind, the host's wording when it sent one
 * (the profile's labels, applied on the host), and raw detail when the host
 * exposes it. `clientFailure` words it for the user.
 */
export class TheoremStreamError extends Error {
  readonly kind: ErrorKind;
  readonly publicMessage?: string;
  readonly internalMessage?: string;
  /** The labels key behind `publicMessage`, when the host gave one: what failed, more exactly than `kind`. */
  readonly copy?: ErrorCopies;

  constructor(
    kind: ErrorKind,
    publicMessage?: string,
    internalMessage?: string,
    copy?: ErrorCopies,
  ) {
    super(internalMessage ?? publicMessage ?? kind);
    this.name = 'TheoremStreamError';
    this.kind = kind;
    if (publicMessage) this.publicMessage = publicMessage;
    if (internalMessage) this.internalMessage = internalMessage;
    if (copy) this.copy = copy;
  }
}

export function isTheoremStreamError(err: unknown): err is TheoremStreamError {
  return err instanceof TheoremStreamError;
}

/** The trimmed string, or undefined when absent or blank. */
function textOf(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

/** A host error reply's body (JSON reply or `{ type: 'error' }` stream line). */
export type HostErrorBody = {
  error?: string;
  errorKind?: ErrorKind;
  /** The labels key behind `error`, when more specific than the kind's. */
  errorCopy?: ErrorCopies;
  errorInternal?: string;
};
const hostErrorBody = z.object({
  error: z.string().optional(),
  errorKind: errorKindSchema.optional(),
  errorCopy: errorCopiesSchema.optional(),
  errorInternal: z.string().optional(),
});
true satisfies Equals<z.infer<typeof hostErrorBody>, HostErrorBody>;
/** A host's error body, as the transport and the live client read it. */
export const hostErrorBodySchema: z.ZodType<HostErrorBody> = hostErrorBody;

/** A host's error body as a failure: its kind (else `fallbackKind`), wording, and detail. */
export function hostError(body: HostErrorBody, fallbackKind: ErrorKind): TheoremStreamError {
  const publicMessage = textOf(body.error);
  const internal = textOf(body.errorInternal);
  return new TheoremStreamError(
    body.errorKind ?? fallbackKind,
    publicMessage,
    internal && internal !== publicMessage ? internal : undefined,
    body.errorCopy,
  );
}

/** The host could not open the message's conversation (`session.conversation_unknown`). */
export function isUnknownConversation(err: unknown): boolean {
  return hostSaid(err, 'session.conversation_unknown');
}

/** Whether the host refused a steer or stop because the reply it names is not running (`session.turn_ended`). */
export function isTurnEnded(err: unknown): boolean {
  return hostSaid(err, 'session.turn_ended');
}

function hostSaid(err: unknown, key: string): boolean {
  if (!isTheoremStreamError(err) || err.copy === undefined) return false;
  const copies: readonly { key: string }[] = Array.isArray(err.copy) ? err.copy : [err.copy];
  return copies.some((copy) => copy.key === key);
}

/** One NDJSON line checked against `lines`; an `error` line ends the stream as a {@link TheoremStreamError}. */
function parseStreamLine<Line extends { type: string }>(
  lines: WireLines<Line>,
  text: string,
): Line | UnsupportedEvent | MalformedEvent {
  const line = readWireLine(lines, text);
  // why: An `error` line passed the error event's schema, whose fields include the body's.
  if (line.type === 'error') throw hostError(hostErrorBody.parse(line), 'internal');
  return line;
}

function flushNdjsonChunk<Line extends { type: string }>(
  buffer: string,
  lines: WireLines<Line>,
  onLine: (line: Line | UnsupportedEvent | MalformedEvent) => void,
): string {
  const chunks = buffer.split('\n');
  const rest = chunks.pop() ?? '';
  for (const chunk of chunks) {
    if (!chunk.trim()) continue;
    onLine(parseStreamLine(lines, chunk));
  }
  return rest;
}

/** The response header that says how often, in milliseconds, the host breaks a stream's quiet. */
export const KEEP_ALIVE_HEADER = 'x-theorem-keep-alive';

const MISSED_KEEP_ALIVES = 3;

/**
 * How long `response` may be quiet before its connection counts as lost. Undefined when the host
 * promises no keep-alive (one before this header, or one on an origin that does not expose it), so
 * its quiet says nothing.
 */
function quietLimitMs(response: Response): number | undefined {
  const every = Number(response.headers.get(KEEP_ALIVE_HEADER));
  const limit = every * MISSED_KEEP_ALIVES;
  return Number.isSafeInteger(limit) && limit > 0 && limit <= TIMER_MAX_MS ? limit : undefined;
}

/** `read` of a reply's body, or a `network` failure when the connection breaks on the way. */
async function readBody<T>(read: Promise<T>): Promise<T> {
  try {
    return await read;
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new TheoremError('network', describeError(err), { cause: err });
  }
}

/** `read`, or a `network` failure once nothing has come for `limitMs`. */
async function readWithin<T>(read: Promise<T>, limitMs: number | undefined): Promise<T> {
  if (limitMs === undefined) return read;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lost = new Promise<never>((_resolve, reject) => {
    const wait = () => {
      const due = Date.now() + limitMs;
      timer = setTimeout(() => {
        // why: A page the system froze wakes with this timer long overdue; what came meanwhile is still to be read.
        if (Date.now() - due > limitMs) wait();
        // labels-exempt: internal diagnostic; the user reads error.network
        else reject(new TheoremError('network', `the stream was quiet for ${limitMs} ms`));
      }, limitMs);
    };
    wait();
  });
  try {
    return await Promise.race([read, lost]);
  } finally {
    clearTimeout(timer);
  }
}

function isWholeJson(text: string): boolean {
  try {
    JSON.parse(text);
    return true;
  } catch {
    return false;
  }
}

/**
 * Read an NDJSON reply, checking each line against `lines`: a kind it doesn't
 * list reaches `onLine` as `unsupported`, and a line that fails its check as
 * `malformed`; the stream goes on. An `error` line ends it. A stream whose connection breaks,
 * that misses the keep-alives its host promised, or closes inside a line, fails as `network`.
 */
export async function readNdjsonStream<Line extends { type: string }>(
  response: Response,
  lines: WireLines<Line>,
  onLine: (line: Line | UnsupportedEvent | MalformedEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  if (!response.body) throw new TheoremError('bad_response', 'stream reply has no body'); // labels-exempt: internal diagnostic

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  const limitMs = quietLimitMs(response);
  let buffer = '';
  const onAbort = () => {
    void reader.cancel();
  };
  signal?.addEventListener('abort', onAbort, { once: true });

  try {
    for (;;) {
      throwIfAborted(signal);
      const { done, value } = await readWithin(readBody(reader.read()), limitMs);
      if (done) break;
      buffer = flushNdjsonChunk(buffer + decoder.decode(value, { stream: true }), lines, onLine);
    }
    // why: A cancelled body ends as a whole one does.
    throwIfAborted(signal);
    const tail = buffer.trim();
    if (tail && !isWholeJson(tail)) {
      // labels-exempt: internal diagnostic; the user reads error.network
      throw new TheoremError('network', 'the stream closed inside a line');
    }
    if (tail) onLine(parseStreamLine(lines, tail));
  } catch (err) {
    void reader.cancel().catch(() => undefined);
    throw err;
  } finally {
    signal?.removeEventListener('abort', onAbort);
  }
}

export type HttpOptions = {
  fetch?: typeof fetch;
  /** Extra request headers (auth tokens, CSRF). A function is re-read per request. */
  headers?: HeadersInit | (() => HeadersInit | Promise<HeadersInit>);
  /**
   * Sends `WIRE_VERSION` with each request, so a host that no longer speaks it can ask for an
   * update. For an app that ships apart from its host. Default `false`: a host on another origin
   * must allow the `x-theorem-wire` header before a browser may send it.
   */
  sendWireVersion?: boolean;
  /** Cookie policy. Default `same-origin`; use `include` when the handler is on another origin. */
  credentials?: RequestCredentials;
};

async function resolveHeaders(options: HttpOptions): Promise<Headers> {
  const extra = typeof options.headers === 'function' ? await options.headers() : options.headers;
  const headers = new Headers(extra);
  headers.set('content-type', 'application/json');
  if (options.sendWireVersion) headers.set(WIRE_VERSION_HEADER, String(WIRE_VERSION));
  return headers;
}

/**
 * A non-OK reply as a failure: the host's kind and wording, else the status's
 * kind. A body that is not JSON (a proxy's page) leaves the status to speak; a
 * JSON body that fails the error body's schema is `bad_response`.
 */
async function failureFromResponse(
  response: Response,
  failed?: (body: unknown) => void,
): Promise<TheoremError | TheoremStreamError> {
  const text = await readBody(response.text());
  let raw: unknown;
  try {
    raw = JSON.parse(text);
    failed?.(raw);
  } catch {
    return hostError(
      { errorInternal: `HTTP ${String(response.status)}` },
      kindOfHttpStatus(response.status),
    );
  }
  const body = hostErrorBody.safeParse(raw);
  if (!body.success) {
    // labels-exempt: internal diagnostic; the user reads error.bad_response
    return new TheoremError(
      'bad_response',
      `HTTP ${String(response.status)} error body failed its wire check`,
    );
  }
  return hostError(
    { ...body.data, errorInternal: body.data.errorInternal ?? `HTTP ${String(response.status)}` },
    kindOfHttpStatus(response.status),
  );
}

async function request(url: string, init: RequestInit, options: HttpOptions): Promise<Response> {
  const doFetch = options.fetch ?? globalThis.fetch.bind(globalThis);
  try {
    return await doFetch(url, {
      ...init,
      headers: await resolveHeaders(options),
      credentials: options.credentials ?? 'same-origin',
    });
  } catch (err) {
    if (isAbortError(err)) throw err;
    throw new TheoremError('network', describeError(err), { cause: err });
  }
}

/**
 * POST JSON and stream NDJSON lines back, each checked against `lines`: turn
 * events ({@link TURN_EVENT_SCHEMAS}), or a host's own schema beside them.
 */
export async function postNdjson<Line extends { type: string }>(
  url: string,
  body: unknown,
  lines: WireLines<Line>,
  onLine: (line: Line | UnsupportedEvent | MalformedEvent) => void,
  options: HttpOptions & { signal?: AbortSignal } = {},
): Promise<void> {
  const response = await jsonPostResponse(url, body, options);
  await readNdjsonStream(response, lines, onLine, options.signal);
}

async function jsonPostResponse(
  url: string,
  body: unknown,
  options: HttpOptions & { signal?: AbortSignal },
): Promise<Response> {
  const response = await request(
    url,
    { method: 'POST', body: JSON.stringify(body), signal: options.signal },
    options,
  );
  if (!response.ok) throw await failureFromResponse(response);
  return response;
}

/** POST JSON; a non-OK reply throws its failure. The OK reply's body is not read. */
export async function postJson(
  url: string,
  body: unknown,
  options: HttpOptions & { signal?: AbortSignal } = {},
): Promise<void> {
  await jsonPostResponse(url, body, options);
}

/**
 * GET, or POST `body` as JSON, and read the JSON reply; a non-OK reply throws its failure, after
 * `failed` has read whatever else its JSON body carries.
 */
export async function fetchJson(
  url: string,
  init: { body?: unknown; signal?: AbortSignal; failed?: (body: unknown) => void },
  options: HttpOptions = {},
): Promise<unknown> {
  const method =
    init.body === undefined
      ? { method: 'GET' }
      : { method: 'POST', body: JSON.stringify(init.body) };
  const response = await request(url, { ...method, signal: init.signal }, options);
  if (!response.ok) throw await failureFromResponse(response, init.failed);
  return parseWireJson(await readBody(response.text()));
}

/** POST a conversation's read to `url`, and check the view the host answers. */
export async function fetchConversation(
  url: string,
  body: unknown,
  options: HttpOptions & { signal?: AbortSignal } = {},
): Promise<ConversationView> {
  const { signal, ...http } = options;
  // labels-exempt: internal diagnostic; the user reads error.bad_response
  return checkWire(
    conversationView,
    await fetchJson(url, { body, signal }, http),
    'the conversation',
  );
}

/** POST a read of the page before a cursor to `url`, and check the page the host answers. */
export async function fetchEarlierPage(
  url: string,
  body: unknown,
  options: HttpOptions & { signal?: AbortSignal } = {},
): Promise<TheoremEarlierPage> {
  const { signal, ...http } = options;
  // labels-exempt: internal diagnostic; the user reads error.bad_response
  return checkWire(
    theoremEarlierPage,
    await fetchJson(url, { body, signal }, http),
    'the earlier page',
  );
}

async function fetchConversationRef(
  url: string,
  body: unknown,
  options: HttpOptions & { signal?: AbortSignal },
  what: string,
): Promise<TheoremRewound> {
  const { signal, ...http } = options;
  return checkWire(theoremRewound, await fetchJson(url, { body, signal }, http), what);
}

/** POST a rewind to `url`, and check the rewound conversation the host answers. */
export function fetchRewound(
  url: string,
  body: unknown,
  options: HttpOptions & { signal?: AbortSignal } = {},
): Promise<TheoremRewound> {
  // labels-exempt: internal diagnostic; the user reads error.bad_response
  return fetchConversationRef(url, body, options, 'the rewound conversation');
}

/** POST blocks to start a conversation on to `url`, and check the conversation the host answers. */
export function fetchStarted(
  url: string,
  body: unknown,
  options: HttpOptions & { signal?: AbortSignal } = {},
): Promise<TheoremRewound> {
  // labels-exempt: internal diagnostic; the user reads error.bad_response
  return fetchConversationRef(url, body, options, 'the started conversation');
}

export type HttpTransportOptions = HttpOptions & {
  /** Base URL where `createTheoremHandler` is mounted. Default `/api/theorem`. */
  endpoint?: string;
};

/** Drops trailing '/'s by scanning back, not with a regex (a `/\/+$/` scan is quadratic on long runs of '/'). */
function withoutTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end -= 1;
  return url.slice(0, end);
}

/** The host's `describe` reply. */
const describedSchema = z.object({ interface: profileInterfaceSchema });

/** Transport for a host mounted with `createTheoremHandler`. */
export function createHttpTransport(options: HttpTransportOptions = {}): TheoremTransport {
  const base = withoutTrailingSlashes(options.endpoint ?? '/api/theorem');
  return {
    async describe(signal) {
      const response = await request(base, { method: 'GET', signal }, options);
      if (!response.ok) throw await failureFromResponse(response);
      // labels-exempt: internal diagnostic; the user reads error.bad_response
      return checkWire(
        describedSchema,
        parseWireJson(await readBody(response.text())),
        'the profile description',
      ).interface;
    },
    turn: ({ replay: _replay, ...body }, onEvent, signal) =>
      postNdjson(`${base}/turn`, body, CHAT_LINES, onEvent, { ...options, signal }),
    invoke: ({ replay: _replay, ...body }, onEvent, signal) =>
      postNdjson(`${base}/invoke`, body, CHAT_LINES, onEvent, { ...options, signal }),
    conversation: (body, signal) =>
      fetchConversation(`${base}/conversation`, body, { ...options, signal }),
    earlier: (body, signal) =>
      fetchEarlierPage(`${base}/conversation`, body, { ...options, signal }),
    wake: (body, onLine, signal) =>
      postNdjson(`${base}/wake`, body, CHAT_LINES, onLine, { ...options, signal }),
    follow: (body, onLine, signal) =>
      postNdjson(`${base}/follow`, body, CHAT_LINES, onLine, { ...options, signal }),
    notify: (body, changed, signal) =>
      postNdjson(
        `${base}/notify`,
        body,
        NOTIFY_LINES,
        (line) => {
          if (line.type === 'changed') changed();
        },
        { ...options, signal },
      ),
    rewind: (body, signal) => fetchRewound(`${base}/rewind`, body, { ...options, signal }),
    pageResult: (body, signal) => postJson(`${base}/page-result`, body, { ...options, signal }),
    steer: async (body) =>
      theoremSteerReply.parse(await fetchJson(`${base}/steer`, { body }, options)),
    stop: (body) => postJson(`${base}/stop`, body, options),
  };
}
