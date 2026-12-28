/**
 * The scenario files under `swift/scenarios`: what a person and a host do, and what the client
 * must show and send. TypeScript plays them here, and the Swift package plays the same files.
 *
 * @module
 */

import { z } from 'zod';

const json = z.json();
const fields = z.record(z.string(), json);

/** What the host sends on one request. Several steps may each send a part. */
const answer = z.strictObject({
  /** The head, sent with the first part. Default 200 with no headers. */
  status: z.number().int().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  /** Each value as one NDJSON line, in its own chunk. */
  lines: z.array(json).optional(),
  /** One chunk of text exactly as written: half a line, a blank one, or what is not JSON. */
  text: z.string().optional(),
  /** One chunk of bytes, in base64: a character cut in two. */
  bytes: z.string().optional(),
  /** A whole JSON body; the reply ends with it. */
  json: json.optional(),
  end: z.literal(true).optional(),
  /** The connection breaks, before the head or after the parts above. */
  fail: z.string().optional(),
});
export type Answer = z.infer<typeof answer>;

const pageTool = z.union([
  z.strictObject({
    output: json,
    /** The app has a step to do once the host has the answer, or once the reply ends. */
    afterDelivered: z.literal('told').optional(),
    afterHeard: z.literal('told').optional(),
  }),
  z.strictObject({ failed: json }),
  z.strictObject({ throws: z.string() }),
  /** The page never answers. */
  z.strictObject({ holds: z.literal(true) }),
]);

/** `ChatOptions` as data. Files are named from the scenario's `files`. */
const chatSetup = z.strictObject({
  /** A name in `interfaces.json`; `null` while it loads. */
  iface: z.string().nullable(),
  conversation: z.string().optional(),
  conversationView: json.optional(),
  /** What `refText` writes for each ref id; an id it does not name is written as it is. */
  refText: z.record(z.string(), z.string()).optional(),
  initialText: z.string().optional(),
  initialFiles: z.array(z.string()).optional(),
  initialVoice: z.array(z.string()).optional(),
  initialPending: json.optional(),
  initialNotSent: json.optional(),
  /** The field of a block's `host` that `sentIdOf` reads. */
  sentIdOf: z.string().optional(),
  options: z.record(z.string(), z.string()).optional(),
  stated: json.optional(),
  context: json.optional(),
  pageTools: z.record(z.string(), pageTool).optional(),
  /** `null` in an `update` lifts the hold. */
  held: z.strictObject({ message: z.string() }).nullable().optional(),
});
export type ChatSetup = z.infer<typeof chatSetup>;

const httpSetup = z.strictObject({
  endpoint: z.string().optional(),
  headers: z.record(z.string(), z.string()).optional(),
  sendWireVersion: z.boolean().optional(),
  credentials: z.enum(['include', 'omit', 'same-origin']).optional(),
});

/** What must hold now. Each part names only what matters; `match.ts` says how it is compared. */
const expected = z.strictObject({
  state: fields.optional(),
  /** The messages and replies of `state.blocks`, each as `[kind, text]`. */
  said: z.array(z.tuple([z.enum(['user-text', 'text']), json])).optional(),
  /** The requests of each route since the start, in order. */
  sent: fields.optional(),
  /** What the app's callbacks were told since the start, in order, by callback. */
  told: fields.optional(),
  /** The settled results of the steps with an `as`; `{ $absent: true }` while one is pending. */
  results: fields.optional(),
  /** How many times the listeners were called since the start. */
  heard: json.optional(),
  /** Which of `held` and `failure` the last step gave again: a new object that says the same. */
  again: json.optional(),
});
export type Expected = z.infer<typeof expected>;

const act = z.strictObject({
  /** A method of the chat, or `describe`: read the profile from the host and give it to the chat. */
  do: z.string(),
  /** Values, with `{ $file: name }`, `{ $iface: name }`, `{ $from: path }` and `{ $append: value }` read as such. */
  args: z.array(json).optional(),
  /** Keeps the call's result under this name. A call without one must not fail. */
  as: z.string().optional(),
});
export type Act = z.infer<typeof act>;

const step = z.union([
  act,
  /** Calls made one after another, with nothing let run between them. */
  z.strictObject({ together: z.array(act) }),
  /** The host sends on the last open request of a route, or on the `nth` of all of them. */
  answer.extend({ host: z.string(), nth: z.number().int().optional() }),
  /** Changes how the host answers each later request of a route; `null` leaves them open. */
  z.strictObject({ answers: z.record(z.string(), answer.nullable()) }),
  z.strictObject({ clock: z.number().int().positive() }),
  /** The app is killed and opened again with what it kept, and these options changed. */
  z.strictObject({ reload: chatSetup.partial() }),
  z.strictObject({ expect: expected }),
]);
export type Step = z.infer<typeof step>;

const chatScenario = z.strictObject({
  name: z.string().min(1),
  /** What breaks for a person when this fails, where the name does not say it. */
  why: z.string().optional(),
  chat: chatSetup,
  http: httpSetup.optional(),
  files: z
    .record(z.string(), z.strictObject({ name: z.string(), type: z.string(), text: z.string() }))
    .optional(),
  answers: z.record(z.string(), answer).optional(),
  steps: z.array(step).min(1),
});
export type ChatScenario = z.infer<typeof chatScenario>;

export const chatScenarios = z.array(chatScenario);

/** `LiveClientOptions` as data; the callbacks are always there, and what they get is `told`. */
const liveSetup = z.strictObject({
  profile: z.string().optional(),
  openMessage: fields.optional(),
  options: z.record(z.string(), z.string()).optional(),
  stated: json.optional(),
  model: z.string().optional(),
  effort: z.string().optional(),
  context: json.optional(),
  relayUrl: z.string().optional(),
  sendWireVersion: z.boolean().optional(),
  voiceIngress: z.boolean().optional(),
  reconnectDelaysMs: z.array(z.number()).optional(),
  connectTimeoutMs: z.number().optional(),
  resumeOnEnded: z.boolean().optional(),
  audio: fields.optional(),
  hangUpReason: z.string().optional(),
  pageTools: z
    .record(
      z.string(),
      z.strictObject({
        /** The answer; without it a `settle` step gives it. */
        output: json.optional(),
        failed: json.optional(),
        throws: z.string().optional(),
        /** What the step after the answer does, once told: nothing more, hang up, or throw. */
        afterDelivered: z.enum(['told', 'disconnect', 'throws']).optional(),
        afterHeard: z.enum(['told', 'disconnect', 'throws']).optional(),
      }),
    )
    .optional(),
  /** `false`: the app gives no `onGate`. Else each gate waits for a `settle` step. */
  onGate: z.literal(false).optional(),
  /** `false`: the app gives no `onHostMessage`. `disconnect`: it hangs up on `{ kind: 'hang_up' }`. */
  onHostMessage: z.union([z.literal(false), z.literal('disconnect')]).optional(),
});
export type LiveSetup = z.infer<typeof liveSetup>;

/** What the app's `connection` gives: at once, once a `settle` step says so, or a failure of this name. */
const connection = z.strictObject({
  ...liveSetup.pick({ profile: true, openMessage: true, relayUrl: true, sendWireVersion: true })
    .shape,
  waits: z.literal(true).optional(),
  fails: z.string().optional(),
});

/** `LiveCallInput` as data; the callbacks are always there, and what they get is `told`. */
const callSetup = z.strictObject({
  ...liveSetup.omit({
    profile: true,
    openMessage: true,
    relayUrl: true,
    sendWireVersion: true,
    voiceIngress: true,
    onGate: true,
  }).shape,
  /** A name in `interfaces.json`. */
  iface: z.string(),
  connection: connection.optional(),
  /** `LiveVideoOptions`, with `onFrame` always there. */
  video: z
    .strictObject({
      frameIntervalMs: z.number(),
      mimeType: z.string().optional(),
      quality: z.number().optional(),
      camera: fields.optional(),
      initialFacingMode: z.enum(['user', 'environment']).optional(),
    })
    .optional(),
  /** The app has a snapshot control. */
  onSnapshot: z.literal(true).optional(),
  finishedStepHoldMs: z.number().optional(),
});
export type CallSetup = z.infer<typeof callSetup>;

/** The device a call runs on. */
const device = z.strictObject({
  /** How the app gives a socket: the default one, its own at once (the default), or after a wait. */
  socket: z.enum(['default', 'given', 'waits']).optional(),
  /** Where the page is, for the default relay URL. */
  location: z.strictObject({ protocol: z.string(), host: z.string() }).optional(),
  /** The state a new audio output starts in, its rate, and whether the system lets it play. */
  audio: z
    .strictObject({
      state: z.enum(['running', 'suspended']).optional(),
      sampleRate: z.number().optional(),
      resume: z.enum(['now', 'waits', 'refused']).optional(),
    })
    .optional(),
  /** Whether the microphone is given: at once (the default), after a wait, or not, by the error's name. */
  microphone: z
    .union([z.enum(['now', 'waits']), z.strictObject({ refused: z.string() })])
    .optional(),
  /** Whether the camera is given, as the microphone is. */
  camera: z.union([z.enum(['now', 'waits']), z.strictObject({ refused: z.string() })]).optional(),
  /** Whether the other camera is given on a flip. */
  flip: z.union([z.enum(['now', 'waits']), z.strictObject({ refused: z.string() })]).optional(),
});
export type Device = z.infer<typeof device>;

const waitKind = z.enum([
  'gate',
  'page',
  'socket',
  'microphone',
  'resume',
  'connection',
  'camera',
  'flip',
]);
export type WaitKind = z.infer<typeof waitKind>;

const liveExpected = z.strictObject({
  /** The last of each callback that tells a state. */
  status: json.optional(),
  phase: json.optional(),
  /** Each socket opened since the start: its `url`, `reconnect`, `sent`, and `closed`. */
  sockets: json.optional(),
  /** What the last socket was sent, in order. */
  sent: json.optional(),
  told: fields.optional(),
  results: fields.optional(),
  /** What the device was asked to do with sound, in order. */
  device: json.optional(),
  /** How many sounds play or wait to play now. */
  playing: json.optional(),
  /** The state of a `call`, how loud each side is, and how often its listeners were called. */
  state: fields.optional(),
  levels: fields.optional(),
  heard: json.optional(),
});
export type LiveExpected = z.infer<typeof liveExpected>;

const relayStep = z.strictObject({
  /** The nth socket since the start, else the last. */
  nth: z.number().int().optional(),
  relay: z.union([
    z.enum(['opens', 'breaks']),
    z.strictObject({ says: z.array(json) }),
    /** One message exactly as written, or bytes in base64. */
    z.strictObject({ text: z.string() }),
    z.strictObject({ bytes: z.string() }),
    z.strictObject({ closes: z.strictObject({ code: z.number(), clean: z.boolean() }) }),
  ]),
});

const liveStep = z.union([
  /** A method of the call, or `prepareLiveAudio`, whose output the next `connect` takes. */
  act,
  z.strictObject({ together: z.array(z.union([act, relayStep])) }),
  relayStep,
  /** Ends the oldest wait of a kind, with `value` or a failure of this name. */
  z.strictObject({ settle: waitKind, value: json.optional(), fail: z.string().optional() }),
  /** One microphone frame: `samples` samples that swing between `level` and `-level`. */
  z.strictObject({ microphone: z.strictObject({ level: z.number(), samples: z.number().int() }) }),
  /** The camera has a picture, in base64, and it is time to send one. */
  z.strictObject({ camera: z.strictObject({ data: z.string(), mimeType: z.string() }) }),
  z.strictObject({ clock: z.number().int().positive() }),
  z.strictObject({ expect: liveExpected }),
]);
export type LiveStep = z.infer<typeof liveStep>;
export type RelayStep = z.infer<typeof relayStep>;

const liveScenario = z
  .strictObject({
    name: z.string().min(1),
    why: z.string().optional(),
    /** The session client alone. */
    live: liveSetup.optional(),
    /** The whole call, as a call screen has it. */
    call: callSetup.optional(),
    device: device.optional(),
    steps: z.array(liveStep).min(1),
  })
  .refine(({ live, call }) => (live === undefined) !== (call === undefined), {
    message: 'a live scenario has `live` or `call`',
  });
export type LiveScenario = z.infer<typeof liveScenario>;

export const liveScenarios = z.array(liveScenario);

/** What one step of a live call did, in order. */
export type LiveStepTrace = {
  log?: unknown[];
  /** The top-level fields of a call's state that changed, whole. */
  state?: Record<string, unknown>;
  heard?: number;
  results?: Record<string, unknown>;
};

/** What one step changed, as `swift/scenarios/built` keeps it. Empty parts are left out. */
export type StepTrace = {
  /** The top-level fields of the state that changed, whole. */
  state?: Record<string, unknown>;
  /** The fields the state no longer has. */
  gone?: string[];
  sent?: unknown[];
  /** The requests the client gave up, as `route.nth`. */
  aborted?: string[];
  told?: unknown[];
  results?: Record<string, unknown>;
  /** `held` or `failure`, given again as a new object that says the same: the view shows it anew. */
  again?: string[];
  heard?: number;
};

const functionCall = z.strictObject({
  /** What the client exports by this name (a constant is read), or a method of the value kept as `on`. */
  call: z.string(),
  on: z.string().optional(),
  /**
   * Values, with these read as such: `$file`, `$float32`, `$bytes` (base64), `$number` (`NaN`),
   * `$undefined`, `$iface`, `$kept` (the result of a call with an `as`), `$error`, `$aborted` (a
   * signal), `$fetch` (the scenario's host), `$response`, `$lines` (`turn` or `chat`: the lines a
   * stream may hold), `$told` (a callback), `$set` (a set of the names given), `$field` (a
   * callback that returns what stands at that path in what it gets), `$names`, `$tools`, `$pageTools` (as a chat scenario has them) and `$call` (`{ fn, args, at? }`: a value the
   * client works out from others).
   */
  args: z.array(json).optional(),
  as: z.string().optional(),
});
export type FunctionCall = z.infer<typeof functionCall>;

const functionScenario = z.strictObject({
  name: z.string().min(1),
  why: z.string().optional(),
  /** Where the host is, for `answers`. Default `/api/theorem`. */
  endpoint: z.string().optional(),
  answers: z.record(z.string(), answer).optional(),
  calls: z.array(functionCall).min(1),
});
export type FunctionScenario = z.infer<typeof functionScenario>;

/** What one call did. `{}` is a call that returned nothing. */
export type FunctionTrace = {
  returns?: unknown;
  throws?: unknown;
  told?: Record<string, unknown>[];
  sent?: Record<string, unknown>[];
};

export const functionScenarios = z.array(functionScenario);

const controllerAct = act.extend({
  /** The value it is called on, by its `as` in `make`. Default: the last one made. */
  on: z.string().optional(),
});

const controllerStep = z.union([
  /**
   * `subscribe` counts what it hears; `unsubscribe` ends the oldest one. Any other name is a
   * method of the controller, or a path to a function its state holds. `args` take the marks of
   * a function scenario, whose `$kept` finds what was made and `state`.
   */
  controllerAct,
  z.strictObject({ together: z.array(controllerAct) }),
  answer.extend({ host: z.string(), nth: z.number().int().optional() }),
  z.strictObject({ answers: z.record(z.string(), answer.nullable()) }),
  z.strictObject({ clock: z.number().int().positive() }),
  z.strictObject({
    expect: expected.pick({ state: true, sent: true, told: true, results: true, heard: true }),
  }),
]);
export type ControllerStep = z.infer<typeof controllerStep>;

/** A controller of one part of the client: what it shows as a person and a host act on it. */
const controllerScenario = z.strictObject({
  name: z.string().min(1),
  why: z.string().optional(),
  endpoint: z.string().optional(),
  answers: z.record(z.string(), answer).optional(),
  /** What the scenario is about, made in order. The last one's `getState` is the state. */
  make: z.array(functionCall.required({ as: true })).min(1),
  steps: z.array(controllerStep).min(1),
});
export type ControllerScenario = z.infer<typeof controllerScenario>;

export const controllerScenarios = z.array(controllerScenario);
