import { z } from 'zod';
import { TheoremError } from '../../guardrails/error.ts';
import { type JsonObject, jsonObjectSchema } from '../../kernel/json.ts';
import {
  defineProtocol,
  type Protocol,
  type ProtocolContext,
  type ProtocolEvent,
  type ProtocolRequest,
  type ProtocolSession,
  type ProtocolSocket,
} from '../../kernel/protocols/mod.ts';
import type { ModelEvent } from '../../kernel/types.ts';
import { readGeminiApiError } from '../google/api-error.ts';
import { googleBuiltins } from '../google/builtins.ts';
import {
  buildGeminiLiveClientContent,
  buildGeminiLiveContext,
  buildGeminiLiveRealtimeInput,
  buildGeminiLiveSetupMessage,
  buildGeminiLiveToolResult,
  foldGeminiLiveServerMessage,
  type LiveSetupRequest,
  liveFrameInput,
  newLiveFold,
} from '../google/live/framing.ts';
import { closeError, goAwayIn, isBareIdle, turnPhaseFromMessage } from '../google/live/stream.ts';
import { asProtocolEvent } from '../shared/protocol-events.ts';
import type { LiveTurnPhase } from '../types.ts';

const state = z.strictObject({ liveHandle: z.string().min(1) });
type State = z.infer<typeof state>;

/** What a `geminiLive` binding sets in `options`. */
export interface GeminiLiveOptions {
  proactivity?: { proactiveAudio?: boolean; proactiveVideo?: boolean };
}

// probed 2026-12-02: setup `proactivity` (aistudio.google.com/api-reference/live#ProactivityConfig) goes as given; gemini-4-live takes `proactiveVideo: true`, and Google closes 1007 on a model or value it refuses.
// labels-exempt: builder field description, read by the studio and docs
const options: z.ZodType<GeminiLiveOptions> = z.strictObject({
  proactivity: z
    .strictObject({
      proactiveAudio: z.boolean().optional().meta({
        description: 'Let the model stay silent when what it hears needs no answer.',
        unset: "The model's default",
      }),
      proactiveVideo: z.boolean().optional().meta({
        description:
          'Let the model speak unprompted when the camera or screen shows something worth saying. Google says it needs Proactive audio on, and can raise the cost a lot.',
        unset: "The model's default",
      }),
    })
    .optional()
    .meta({
      description: 'When the model may speak, or stay silent, without being asked.',
      unset: "The model's defaults",
    }),
});
type Frames = AsyncIterator<JsonObject>;

const NORMAL_CLOSE = 1000;

/** What a frame that is not the model's says: a close, a socket error, or bytes that are not JSON. */
function socketTrouble(frame: JsonObject, during: 'setup' | 'session'): TheoremError | undefined {
  if (frame.eventType === 'ws_error')
    return new TheoremError('network', `Gemini Live WebSocket error during ${during}`); // labels-exempt: developer diagnostic
  if (frame.eventType === 'ws_unparsed')
    return new TheoremError('bad_response', 'malformed Gemini Live message'); // labels-exempt: developer diagnostic
  return readGeminiApiError(frame) ?? undefined;
}

/** Waits for `setupComplete`; a refusal here comes before any event, so the kernel can try the other key. */
async function setupComplete(frames: Frames, context: ProtocolContext): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = context.limits.connectTimeoutMs;
  const late = new Promise<never>((_, reject) => {
    if (limit === undefined) return;
    timer = setTimeout(
      () =>
        reject(
          new TheoremError(
            'timeout',
            `Gemini Live setup timed out after ${limit}ms`, // labels-exempt: developer diagnostic
          ),
        ),
      limit,
    );
  });
  try {
    for (;;) {
      const next = await Promise.race([frames.next(), late]);
      if (next.done) throw closeError(1006, '', 'setup');
      const frame = next.value;
      if (frame.eventType === 'ws_close')
        throw closeError(Number(frame.code), String(frame.reason ?? ''), 'setup');
      const trouble = socketTrouble(frame, 'setup');
      if (trouble) throw trouble;
      if (frame.setupComplete) return;
    }
  } finally {
    clearTimeout(timer);
  }
}

function wireRequest(context: ProtocolContext<GeminiLiveOptions>, request: ProtocolRequest<State>) {
  const handle = request.state?.liveHandle;
  const history = request.history ?? [];
  const builtins = googleBuiltins(request.builtins);
  const wire = {
    ...request,
    apiId: context.apiId,
    builtins,
    state: undefined,
    tapUpstream: undefined,
    sessionResumptionHandle: handle,
    proactivity: context.options.proactivity,
    // why: a resumed session already holds what came before its handle.
    history: handle ? history.slice(request.stateHistoryLength ?? 0) : history,
    live: {
      ...request.live,
      transcription: { ...request.live?.transcription, input: true, output: true },
    },
  } as LiveSetupRequest;
  const setup = jsonObjectSchema.parse(
    JSON.parse(JSON.stringify(buildGeminiLiveSetupMessage(wire))),
  );
  return { wire, setup, wroteTools: builtins.map((builtin) => builtin.id) };
}

/** One server message's events, then the stop its turn phase calls for. */
function* batch(
  events: readonly ModelEvent[],
  phase: LiveTurnPhase,
  handle: string | undefined,
): Generator<ProtocolEvent<State>> {
  // why: usage first, so a turn's tokens are counted before its stop.
  const ordered = [
    ...events.filter((event) => event.type === 'tokens'),
    ...events.filter((event) => event.type !== 'tokens'),
  ];
  for (const event of ordered) {
    const converted = asProtocolEvent<State>(event);
    if (converted) yield converted;
  }
  if (phase === 'abort') return;
  const saved = handle ? { state: { liveHandle: handle } } : {};
  if (events.some((event) => event.type === 'tool' && event.tool.phase === undefined))
    yield { type: 'done', stop: { kind: 'tool' }, ...saved };
  if (phase === 'complete') yield { type: 'done', stop: { kind: 'completed' }, ...saved };
}

function session(
  socket: ProtocolSocket,
  frames: Frames,
  context: ProtocolContext,
  resumedFrom: string | undefined,
): ProtocolSession<State> {
  const send = (frame: Record<string, unknown>) => sendFrame(socket, frame);
  const fold = newLiveFold();
  let handle = resumedFrom;
  /** The last reply's end was read, and no server content has come since. */
  let ended = false;
  let goAway: { timeLeftMs?: number; atMs: number } | undefined;
  let closed: ReturnType<NonNullable<ProtocolSession['closeInfo']>>;
  /** The model is mid-reply: its content has come, and its `turnComplete` or cut has not. */
  let replying = false;
  /** Tool media turns held until the reply ends, so they do not cut it off. */
  let held: Record<string, unknown>[] = [];
  /** Follows the reply through a frame, and sends the media held for it once it ends. */
  const readReply = (frame: JsonObject) => {
    replying = replyGoesOn(frame, replying);
    if (replying) return;
    for (const media of held) send(media);
    held = [];
  };
  return {
    closeInfo: () => closed,
    async *events() {
      for (;;) {
        const next = await frames.next();
        if (next.done) return;
        const frame = next.value;
        if (frame.eventType === 'ws_close') {
          context.signal?.throwIfAborted();
          const code = Number(frame.code);
          const reason = String(frame.reason ?? '');
          closed = {
            code,
            reason,
            ...(code === NORMAL_CLOSE ? {} : { error: closeError(code, reason, 'session') }),
            ...(goAway
              ? {
                  warning: {
                    ...(goAway.timeLeftMs === undefined ? {} : { timeLeftMs: goAway.timeLeftMs }),
                    closedAfterMs: Math.round(performance.now() - goAway.atMs),
                  },
                }
              : {}),
          };
          return;
        }
        const trouble = socketTrouble(frame, 'session');
        if (trouble) throw trouble;
        if (frame.setupComplete) continue;
        const events = foldGeminiLiveServerMessage(frame, fold);
        const warning = goAwayIn(events);
        if (warning) goAway = { ...warning, atMs: performance.now() };
        for (const event of events)
          if (event.type === 'evidence' && event.sessionResumptionHandle)
            handle = event.sessionResumptionHandle;
        const phase = turnPhaseFromMessage(frame, events);
        // why: IDLE may come in a frame of its own after `turnComplete`; that reply already ended.
        readReply(frame);
        yield* batch(events, ended && isBareIdle(frame) ? 'streaming' : phase, handle);
        if (phase === 'complete') ended = true;
        else if (frame.serverContent) ended = false;
      }
    },
    sendText: (text) => settled(() => send(buildGeminiLiveRealtimeInput({ type: 'text', text }))),
    sendAudio: (media) =>
      settled(() => send(buildGeminiLiveRealtimeInput({ type: 'audio', ...media }))),
    sendVideo: (media) =>
      settled(() => send(buildGeminiLiveRealtimeInput({ type: 'video', ...media }))),
    sendContext: (value) =>
      settled(() =>
        send(
          buildGeminiLiveContext(
            typeof value.server === 'string' ? value.server : JSON.stringify(value),
          ),
        ),
      ),
    sendToolResult: (result) =>
      settled(() => {
        const [response, ...media] = buildGeminiLiveToolResult(
          result.callId,
          result.name,
          result.text,
          result.parts,
          result.scheduling,
        );
        if (response) send(response);
        // probed 2026-12-15: a media turn that completes the turn cuts a reply off (6 of 6 sent
        // mid-sentence); held until that reply's `turnComplete`, 0 of 15 were cut and the model
        // read the picture in all 15. Sent unfinished, it never cut, but the model read none.
        if (replying) held.push(...media);
        else for (const frame of media) send(frame);
      }),
    close: (reason) => settled(() => socket.close(NORMAL_CLOSE, reason ?? 'session-closed')),
  };
}

/** Gemini Live: a spoken session over one WebSocket. */
export const geminiLive: Protocol<GeminiLiveOptions> = defineProtocol({
  id: 'geminiLive',
  name: 'Gemini Live',
  description: "Google's Live API for Gemini: a spoken session over one WebSocket.", // labels-exempt: builder field description, read by the studio and docs
  endpoints: { live: '/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent' },
  operationNames: { live: 'generate_content' },
  options,
  continuation: { version: 1, schema: state },
  create(context) {
    return {
      async openSession(request) {
        const { wire, setup, wroteTools } = wireRequest(context, request);
        const socket = await context.connect(setup, { wroteTools });
        const frames = socket.frames()[Symbol.asyncIterator]();
        const abort = () => socket.close(NORMAL_CLOSE, 'aborted');
        context.signal?.addEventListener('abort', abort, { once: true });
        try {
          context.signal?.throwIfAborted();
          await setupComplete(frames, context);
        } catch (error) {
          context.signal?.removeEventListener('abort', abort);
          socket.close(NORMAL_CLOSE, 'setup-failed');
          throw error;
        }
        const seed = buildGeminiLiveClientContent(wire.history, wire.context);
        if (seed) sendFrame(socket, seed);
        for (const part of wire.input) sendFrame(socket, buildGeminiLiveRealtimeInput(part));
        return session(socket, frames, context, wire.sessionResumptionHandle);
      },
    };
  },
});

/** Whether the model is still mid-reply after this frame: its content opens one, its end or cut closes it. */
function replyGoesOn(frame: JsonObject, replying: boolean): boolean {
  const content = frame.serverContent;
  if (!content || typeof content !== 'object' || Array.isArray(content)) return replying;
  if (content.turnComplete === true || content.interrupted === true) return false;
  return replying || content.modelTurn !== undefined;
}

/** A send that throws becomes a rejected promise, as the session's callers expect. */
function settled(act: () => void): Promise<void> {
  try {
    act();
    return Promise.resolve();
  } catch (error) {
    return Promise.reject(error);
  }
}

function sendFrame(socket: ProtocolSocket, frame: Record<string, unknown>): void {
  socket.send(frame as JsonObject, liveFrameInput(frame));
}
