import { TheoremError, toErrorEvent } from '../../../guardrails/error.ts';
import { asRecord } from '../../../kernel/engine/record.ts';
import { reportedTokens, usageCount } from '../../../kernel/engine/usage.ts';
import { historyMessageParts, isMediaRefPart } from '../../../kernel/interaction-parts.ts';
import { mediaKindForMime } from '../../../kernel/registry/catalog.ts';
import { toolEvent } from '../../../kernel/tools/events.ts';
import type { LiveToolScheduling } from '../../../kernel/tools/live.ts';
import type {
  InteractionMediaPart,
  InteractionPart,
  LiveContextCompressionSpec,
  LiveVadSpec,
  ModelEvent,
  ModelRequest,
  TurnEventOf,
  TurnHistoryMessage,
  TurnTokens,
  WireFunctionTool,
} from '../../../kernel/types.ts';
import { isRecord } from '../../../kernel/util/record.ts';
import { pcmMediaAsWav } from '../../shared/pcm.ts';
import {
  historyToolArguments,
  historyToolIdentity,
  toolCallEvents,
} from '../../shared/tool-args.ts';
import { liveBuiltinTool } from '../builtins.ts';
import { groundingFromLiveMetadata } from '../grounding.ts';
import { geminiSchema } from '../schema.ts';
import { GEMINI_LIVE_WS_URL } from '../urls.ts';
import { addCounts, byModality, modalityCounts, thoughtShare } from '../usage.ts';

export function buildGeminiLiveWebSocketUrl(apiKey: string): string {
  return `${GEMINI_LIVE_WS_URL}?key=${encodeURIComponent(apiKey)}`;
}

/**
 * Unset is non-blocking: the host runs each call via `LiveSession.executeTool` while the model keeps
 * speaking, and a cancel reaches it as a `tool` event with `phase: 'cancel'`.
 *
 * probed 2026-12-14: Gemini Live reads a response's `scheduling` at its top, beside `id` and
 * `name`; a bad value there closes the socket with 1007, while one inside `response` is read as
 * part of the result and ignored.
 */
/** `parametersJsonSchema` takes JSON Schema, which `geminiSchema` writes as Gemini reads it; `parameters` takes only Google's OpenAPI subset. */
export function wireFunctionDeclaration(decl: WireFunctionTool): Record<string, unknown> {
  return {
    name: decl.name,
    description: decl.description,
    behavior: decl.live?.behavior ?? 'NON_BLOCKING',
    parametersJsonSchema: geminiSchema(decl.parameters ?? { type: 'object', properties: {} }),
  };
}

/**
 * Builtins are their own tool entries (`{ googleSearch: {} }`), functions share
 * one `functionDeclarations` entry. Which builtins a model takes is the API's
 * answer (probe 23/09/2026: a model without one closes the socket with 1007).
 */
/** A live session's setup as Gemini frames it: the request, the handle it resumes from, and the binding's `proactivity`. */
export type LiveSetupRequest = ModelRequest & {
  sessionResumptionHandle?: string;
  proactivity?: { proactiveAudio?: boolean; proactiveVideo?: boolean };
};

function wireLiveTools(req: ModelRequest): Array<Record<string, unknown>> {
  const tools: Array<Record<string, unknown>> = [];
  for (const builtin of req.builtins) {
    tools.push(liveBuiltinTool(builtin));
  }
  const functionDeclarations = (req.wireTools ?? []).map(wireFunctionDeclaration);
  if (functionDeclarations.length > 0) {
    tools.push({ functionDeclarations });
  }
  return tools;
}

function buildLiveGenerationConfig(req: ModelRequest): Record<string, unknown> {
  const generationConfig: Record<string, unknown> = {
    responseModalities: ['AUDIO'],
    temperature: req.temperature,
    maxOutputTokens: req.maxOutputTokens,
  };
  if (req.live?.voice) {
    generationConfig.speechConfig = {
      voiceConfig: {
        prebuiltVoiceConfig: {
          voiceName: req.live.voice,
        },
      },
    };
  }
  const thinkingConfig = {
    ...(req.thinking ? { thinkingLevel: req.thinking } : {}),
    ...(req.summaries ? { includeThoughts: req.summaries === 'auto' } : {}),
  };
  if (Object.keys(thinkingConfig).length > 0) {
    generationConfig.thinkingConfig = thinkingConfig;
  }
  return generationConfig;
}

// why: Unset numbers are left to Gemini's defaults.
function buildContextWindowCompression(
  compression: LiveContextCompressionSpec,
): Record<string, unknown> {
  const { triggerTokens } = compression;
  const { targetTokens } = compression.slidingWindow;
  return {
    ...(triggerTokens !== undefined ? { triggerTokens } : {}),
    slidingWindow: targetTokens !== undefined ? { targetTokens } : {},
  };
}

function buildLiveRealtimeInputConfig(vad: LiveVadSpec): Record<string, unknown> | undefined {
  const automaticActivityDetection: Record<string, unknown> = {};
  if (vad.startSensitivity !== undefined) {
    automaticActivityDetection.startOfSpeechSensitivity = vad.startSensitivity;
  }
  if (vad.endSensitivity !== undefined) {
    automaticActivityDetection.endOfSpeechSensitivity = vad.endSensitivity;
  }
  if (vad.prefixPaddingMs !== undefined) {
    automaticActivityDetection.prefixPaddingMs = vad.prefixPaddingMs;
  }
  if (vad.silenceDurationMs !== undefined) {
    automaticActivityDetection.silenceDurationMs = vad.silenceDurationMs;
  }

  const config: Record<string, unknown> = {};
  if (vad.activityHandling !== undefined) {
    config.activityHandling = vad.activityHandling;
  }
  if (Object.keys(automaticActivityDetection).length > 0) {
    config.automaticActivityDetection = automaticActivityDetection;
  }
  return Object.keys(config).length > 0 ? config : undefined;
}

function buildLiveSessionResumption(req: LiveSetupRequest): Record<string, unknown> | undefined {
  if (req.sessionResumptionHandle) {
    return { handle: req.sessionResumptionHandle };
  }
  if (req.live?.sessionResumption) {
    return {};
  }
  return undefined;
}

function liveModelName(apiId: string): string {
  return apiId.startsWith('models/') ? apiId : `models/${apiId}`;
}

function applyLiveOptionalFeatures(
  live: ModelRequest['live'],
  setup: Record<string, unknown>,
): void {
  if (live?.transcription?.input) {
    setup.inputAudioTranscription = {};
  }
  if (live?.transcription?.output) {
    setup.outputAudioTranscription = {};
  }
}

/**
 * The live models that refuse `setup.historyConfig`: gemini-live-1 closes 1007 "Unsupported
 * BidiGenerateContent field(s) for this model: setup.history_config" (aistudio.google.com/docs/models/gemini-live-1,
 * December 2026). They still read the seed sent as `clientContent` after setup.
 */
const NO_HISTORY_CONFIG_MODELS: ReadonlySet<string> = new Set(['gemini-live-1']);

function takesHistoryConfig(apiId: string): boolean {
  return !NO_HISTORY_CONFIG_MODELS.has(apiId.replace(/^models\//, ''));
}

export function buildGeminiLiveSetupMessage(req: LiveSetupRequest): Record<string, unknown> {
  const live = req.live;
  const realtimeInputConfig = live?.vad ? buildLiveRealtimeInputConfig(live.vad) : undefined;
  const tools = wireLiveTools(req);
  const sessionResumption = buildLiveSessionResumption(req);

  // why: `initialHistoryInClientContent` makes Gemini wait for clientContent before
  // realtime generation, so an empty session (e.g. Th30) would hang forever.
  const seedInitialHistory =
    Boolean(req.history?.length || req.context?.length) && takesHistoryConfig(req.apiId);

  const setup: Record<string, unknown> = {
    model: liveModelName(req.apiId),
    generationConfig: buildLiveGenerationConfig(req),
    systemInstruction: {
      parts: [{ text: req.system }],
    },
    ...(tools.length > 0 ? { tools } : {}),
    ...(sessionResumption ? { sessionResumption } : {}),
    ...(live?.contextCompression
      ? { contextWindowCompression: buildContextWindowCompression(live.contextCompression) }
      : {}),
    ...(seedInitialHistory ? { historyConfig: { initialHistoryInClientContent: true } } : {}),
    ...(realtimeInputConfig ? { realtimeInputConfig } : {}),
    ...(req.proactivity ? { proactivity: req.proactivity } : {}),
  };

  applyLiveOptionalFeatures(live, setup);
  return { setup };
}

/** Live carries inline bytes only — provider file references are rejected until support is verified. */
function inlineMediaPart(part: Exclude<InteractionPart, { type: 'text' }>): InteractionMediaPart {
  if (isMediaRefPart(part)) {
    throw new TheoremError('unsupported', 'media references are not supported on geminiLive');
  }
  return part;
}

function inlineData(part: Exclude<InteractionPart, { type: 'text' }>): Record<string, string> {
  const inline = inlineMediaPart(part);
  return { mimeType: inline.mimeType, data: inline.data };
}

function contentPart(part: InteractionPart): Record<string, unknown> {
  return part.type === 'text' ? { text: part.text } : { inlineData: inlineData(part) };
}

/**
 * The media of a tool's answer as a `user` turn of its own, sent after the function response;
 * `null` when the answer holds none. Text parts are the response's `result`, not media.
 *
 * probed 14/12/2026: gemini-4-live, asked mid-call to box a named thing on a picture a tool
 * returned while the camera kept streaming, with the tool declared blocking, boxed it right 12
 * times of 32 when the picture rode in `functionResponse.parts`, and 14 of 16 when it came alone
 * as a user turn after the response; with the tool declared NON_BLOCKING, 15 of 16 as a user turn.
 * Each result landed while the model waited for it. One landing while the model speaks cuts its
 * reply off, so the live protocol holds this turn until that reply ends. The history replays a tool message the same way so the model reads one shape; that
 * replay was not probed either.
 */
function toolMediaTurn(parts: readonly InteractionPart[]): Record<string, unknown> | null {
  const media = parts.filter((part) => part.type !== 'text');
  return media.length > 0 ? { role: 'user', parts: media.map(contentPart) } : null;
}

/**
 * A `tool` message as one `functionResponse` part in a `user` turn (probed 23/09/2026), its text
 * parts the `result`, then its media as a turn of its own (`toolMediaTurn`).
 */
function functionResponseTurns(msg: TurnHistoryMessage): Record<string, unknown>[] {
  const parts = historyMessageParts(msg);
  const result = parts
    .map((part) => (part.type === 'text' ? part.text : ''))
    .filter(Boolean)
    .join('\n');
  const media = toolMediaTurn(parts);
  return [
    {
      role: 'user',
      parts: [
        {
          functionResponse: {
            ...historyToolIdentity({ id: msg.tool_call_id, name: msg.name }),
            response: { result },
          },
        },
      ],
    },
    ...(media ? [media] : []),
  ];
}

function historyTurnsToGoogleTurns(msg: TurnHistoryMessage): Record<string, unknown>[] {
  if (msg.role === 'tool') {
    return functionResponseTurns(msg);
  }
  const role = msg.role === 'assistant' ? 'model' : 'user';
  const parts = historyMessageParts(msg).map(contentPart);
  for (const call of msg.role === 'assistant' ? (msg.tool_calls ?? []) : []) {
    parts.push({
      functionCall: {
        id: call.id,
        name: call.function.name,
        args: historyToolArguments(call.function.arguments),
      },
    });
  }
  return [{ role, parts }];
}

/**
 * The opening seed: history, then the opening context as one user turn.
 * why: Gemini does not order clientContent against realtimeInput, so context sent as its own
 * frame can land after the first realtime text; in the seed it is read before any input.
 */
export function buildGeminiLiveClientContent(
  history: readonly TurnHistoryMessage[] = [],
  context: readonly string[] = [],
): Record<string, unknown> | null {
  if (history.length === 0 && context.length === 0) {
    return null;
  }
  return {
    clientContent: {
      turns: [
        ...history.flatMap(historyTurnsToGoogleTurns),
        ...(context.length ? [{ role: 'user', parts: context.map((text) => ({ text })) }] : []),
      ],
      turnComplete: true,
    },
  };
}

export function buildGeminiLiveContext(text: string): Record<string, unknown> {
  return {
    clientContent: { turns: [{ role: 'user', parts: [{ text }] }], turnComplete: false },
  };
}

export function buildGeminiLiveRealtimeInput(input: InteractionPart): Record<string, unknown> {
  if (input.type === 'text') {
    return {
      realtimeInput: {
        text: input.text,
      },
    };
  }
  const part = inlineMediaPart(input);

  // why: The part's mime as given: the API reads the rate from it and rejects what it cannot take.
  const media = { mimeType: part.mimeType, data: part.data };
  return { realtimeInput: part.type === 'audio' ? { audio: media } : { video: media } };
}

function liveFunctionResponsePayload(output: unknown): Record<string, unknown> {
  const error = asRecord(output)?.error;
  if (typeof error === 'string') {
    return { error };
  }
  return { result: output };
}

/**
 * The frames that answer one tool call: its function response, then the media it holds as a user
 * turn that completes it (`toolMediaTurn`), so the model reads the media before it goes on.
 */
export function buildGeminiLiveToolResult(
  id: string,
  name: string,
  output: unknown,
  parts: readonly InteractionPart[] = [],
  scheduling?: LiveToolScheduling,
): Record<string, unknown>[] {
  const media = toolMediaTurn(parts);
  return [
    buildGeminiLiveToolResponses([{ id, name, output, ...(scheduling ? { scheduling } : {}) }]),
    ...(media ? [{ clientContent: { turns: [media], turnComplete: true } }] : []),
  ];
}

export function buildGeminiLiveToolResponses(
  responses: Array<{
    id: string;
    name: string;
    output: unknown;
    scheduling?: LiveToolScheduling;
  }>,
): Record<string, unknown> {
  return {
    toolResponse: {
      functionResponses: responses.map(({ id, name, output, scheduling }) => ({
        id,
        name,
        response: liveFunctionResponsePayload(output),
        ...(scheduling ? { scheduling } : {}),
      })),
    },
  };
}

function functionResponseMessage(response: Record<string, unknown>): TurnHistoryMessage {
  return {
    role: 'tool',
    ...(typeof response.id === 'string' ? { tool_call_id: response.id } : {}),
    ...(typeof response.name === 'string' ? { name: response.name } : {}),
    content: JSON.stringify(response.response ?? null),
  };
}

function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item): Record<string, unknown>[] => {
    const record = asRecord(item);
    return record ? [record] : [];
  });
}

function clientTurnMessages(turn: Record<string, unknown>): TurnHistoryMessage[] {
  const parts: InteractionPart[] = [];
  const calls: NonNullable<TurnHistoryMessage['tool_calls']> = [];
  const responses: TurnHistoryMessage[] = [];
  for (const part of records(turn.parts)) {
    const inline = asRecord(part.inlineData);
    const call = asRecord(part.functionCall);
    const response = asRecord(part.functionResponse);
    if (typeof part.text === 'string') {
      parts.push({ type: 'text', text: part.text });
    } else if (inline && typeof inline.mimeType === 'string' && typeof inline.data === 'string') {
      const type = mediaKindForMime(inline.mimeType) ?? 'document';
      parts.push({ type, mimeType: inline.mimeType, data: inline.data });
    } else if (call) {
      calls.push({
        id: typeof call.id === 'string' ? call.id : '',
        type: 'function',
        function: { name: String(call.name ?? ''), arguments: JSON.stringify(call.args ?? {}) },
      });
    } else if (response) {
      responses.push(functionResponseMessage(response));
    }
  }
  const role = turn.role === 'model' ? 'assistant' : 'user';
  const content: TurnHistoryMessage[] =
    parts.length > 0 || calls.length > 0
      ? [{ role, parts, ...(calls.length > 0 ? { tool_calls: calls } : {}) }]
      : [];
  return [...content, ...responses];
}

/** What one outbound frame gives the model to read; setup and control frames give none. */
export function liveFrameInput(frame: Record<string, unknown>): TurnHistoryMessage[] {
  const realtime = asRecord(frame.realtimeInput);
  if (realtime) {
    const audio = asRecord(realtime.audio);
    const video = asRecord(realtime.video);
    const media = audio ?? video;
    if (media && typeof media.mimeType === 'string' && typeof media.data === 'string') {
      const type = audio ? 'audio' : 'video';
      return [{ role: 'user', parts: [{ type, mimeType: media.mimeType, data: media.data }] }];
    }
    return typeof realtime.text === 'string'
      ? [{ role: 'user', parts: [{ type: 'text', text: realtime.text }] }]
      : [];
  }
  const client = asRecord(frame.clientContent);
  if (client) {
    return records(client.turns).flatMap(clientTurnMessages);
  }
  const toolResponse = asRecord(frame.toolResponse);
  return toolResponse ? records(toolResponse.functionResponses).map(functionResponseMessage) : [];
}

export type ParsedLiveMessage =
  | { ok: true; value: Record<string, unknown> }
  | { ok: false; reason: 'empty' | 'malformed' };

export function parseGeminiLiveMessage(raw: unknown): ParsedLiveMessage {
  if (isRecord(raw)) {
    if (raw instanceof ArrayBuffer || raw instanceof Uint8Array) {
      const text = new TextDecoder().decode(raw);
      return parseGeminiLiveMessage(text);
    }
  }
  if (typeof raw !== 'string' || !raw.trim()) {
    return { ok: false, reason: 'empty' };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isRecord(parsed)) {
      return { ok: true, value: parsed };
    }
    return { ok: false, reason: 'malformed' };
  } catch {
    return { ok: false, reason: 'malformed' };
  }
}

/**
 * Live sends one usage row per model response, at its `turnComplete`, covering that
 * response alone; the prompt count grows because each response re-reads the session.
 * Probe (gemini-3.1-flash-live-preview, 22/09/2026): `thoughtsTokenCount` sits outside
 * `responseTokenCount` and `totalTokenCount`, so it is added to output, as text (`thoughtShare`).
 * `toolUsePromptTokenCount` (not seen in that probe) is added to input, as on Interactions, and its
 * `toolUsePromptTokensDetails` to input's shares (aistudio.google.com/api-reference/live).
 */
export function extractLiveUsageTokens(metadata: Record<string, unknown>): TurnTokens | undefined {
  const prompt = usageCount(metadata.promptTokenCount);
  const response = usageCount(metadata.responseTokenCount);
  const thoughts = usageCount(metadata.thoughtsTokenCount) ?? 0;
  const toolUse = usageCount(metadata.toolUsePromptTokenCount) ?? 0;
  return reportedTokens({
    input: prompt ? prompt + toolUse : undefined,
    output: response === undefined ? undefined : response + thoughts,
    thinking: thoughts,
    toolUse,
    cached: usageCount(metadata.cachedContentTokenCount),
    byModality: byModality(
      addCounts(
        modalityCounts(metadata.promptTokensDetails, 'tokenCount'),
        modalityCounts(metadata.toolUsePromptTokensDetails, 'tokenCount'),
      ),
      addCounts(
        modalityCounts(metadata.responseTokensDetails, 'tokenCount'),
        thoughtShare(thoughts),
      ),
      modalityCounts(metadata.cacheTokensDetails, 'tokenCount'),
    ),
  });
}

function foldSessionUpdate(message: Record<string, unknown>, events: ModelEvent[]): void {
  const sessionUpdate = asRecord(message.sessionResumptionUpdate);
  if (!sessionUpdate) return;
  const handle =
    typeof sessionUpdate.newHandle === 'string' && sessionUpdate.newHandle.length > 0
      ? sessionUpdate.newHandle
      : undefined;
  const resumable =
    typeof sessionUpdate.resumable === 'boolean' ? sessionUpdate.resumable : undefined;
  if (handle === undefined && resumable === undefined) return;
  events.push({
    type: 'evidence',
    ...(handle !== undefined ? { sessionResumptionHandle: handle } : {}),
    evidence: {
      provider: 'google',
      kind: 'session_resumption',
      resumable: resumable ?? handle !== undefined,
      raw: sessionUpdate,
    },
  });
}

export interface LiveFold {
  /** Tool call names by id, for the cancel that names only ids. */
  calls: Map<string, string>;
}

export function newLiveFold(): LiveFold {
  return { calls: new Map() };
}

function foldToolCalls(
  message: Record<string, unknown>,
  fold: LiveFold,
  events: ModelEvent[],
): void {
  const calls = asRecord(message.toolCall)?.functionCalls;
  if (!Array.isArray(calls)) return;
  // why: The calls of one `toolCall` message are the model's step: chosen together, before any result.
  const stepId = crypto.randomUUID();
  const stepCallCount = calls.length;
  for (const value of calls) {
    const call = asRecord(value) ?? {};
    const id = typeof call.id === 'string' && call.id ? call.id : undefined;
    const name = typeof call.name === 'string' ? call.name : '';
    if (id && name) fold.calls.set(id, name);
    events.push(...toolCallEvents({ id, name, stepId, stepCallCount }, call.args));
  }
}

/**
 * `toolCallCancellation: { ids }` (probe 23/09/2026: gemini-3.1-flash-live and
 * gemini-2.5-flash-native-audio on barge-in; gemini-3.8-live never sends it).
 * It names only ids, so each cancel takes its name from the call this
 * connection issued.
 */
function foldToolCancellations(
  message: Record<string, unknown>,
  fold: LiveFold,
  events: ModelEvent[],
): void {
  const ids = asRecord(message.toolCallCancellation)?.ids;
  if (!Array.isArray(ids)) return;
  for (const id of ids) {
    const name = typeof id === 'string' ? fold.calls.get(id) : undefined;
    if (typeof id !== 'string' || !name) {
      // why: Every observed cancel names a call this connection issued; anything else is a wire change.
      events.push(
        toErrorEvent(
          new TheoremError(
            'bad_response',
            `Live cancelled a tool call it never issued: ${String(id)}`,
          ),
        ),
      );
      continue;
    }
    fold.calls.delete(id);
    events.push(toolEvent({ name, callId: id }, { phase: 'cancel' }));
  }
}

/**
 * `voiceActivity: { type: 'ACTIVITY_START' | 'ACTIVITY_END', audioOffset: '0.360s' }`
 * (probe 23/09/2026: gemini-3.1-flash-live only), as `evidence` with the
 * message as `raw`.
 */
function foldVoiceActivity(message: Record<string, unknown>, events: ModelEvent[]): void {
  const voiceActivity = asRecord(message.voiceActivity);
  if (!voiceActivity) return;
  events.push({
    type: 'evidence',
    evidence: { provider: 'google', kind: 'voice_activity', raw: voiceActivity },
  });
}

/**
 * `goAway.timeLeft` → milliseconds. It is a protobuf Duration, which JSON
 * encodes as seconds with an `s` suffix (`"10s"`, `"1.5s"`).
 */
export function parseGoAwayTimeLeftMs(timeLeft: unknown): number | undefined {
  if (typeof timeLeft !== 'string') return undefined;
  const match = /^(\d+(?:\.\d+)?)s$/.exec(timeLeft);
  return match?.[1] ? Math.round(Number(match[1]) * 1000) : undefined;
}

function foldGoAway(message: Record<string, unknown>, events: ModelEvent[]): void {
  const goAway = asRecord(message.goAway);
  if (!goAway) return;
  const timeLeftMs = parseGoAwayTimeLeftMs(goAway.timeLeft);
  events.push({
    type: 'session',
    session: {
      kind: 'closing_soon',
      ...(timeLeftMs !== undefined ? { timeLeftMs } : {}),
    },
  });
}

/**
 * Output audio arrives as `inlineData` with `mimeType: 'audio/pcm;rate=24000'`
 * (probes 23/09/2026, every Live model); it becomes WAV at the stated rate.
 * Thinking models mark reasoning text with `thought: true`.
 */
function foldModelPart(part: Record<string, unknown>, events: ModelEvent[]): void {
  if (typeof part.text === 'string' && part.text) {
    events.push({ type: part.thought === true ? 'thought' : 'text', text: part.text });
  }
  const inlineData = asRecord(part.inlineData);
  const mimeType = inlineData?.mimeType;
  const data = inlineData?.data;
  if (typeof mimeType === 'string' && mimeType && typeof data === 'string' && data) {
    events.push({ type: 'media', media: pcmMediaAsWav({ mimeType, data }) });
  }
  const codeExecutionResult = asRecord(part.codeExecutionResult);
  if (codeExecutionResult) {
    events.push(codeExecutionResultEvidence(codeExecutionResult));
  }
}

/**
 * `codeExecutionResult: { outcome, output }` (probe 23/09/2026:
 * gemini-2.5-flash-native-audio reports each search / URL fetch this way, e.g.
 * `OUTCOME_OK` / `Browsing the web.`). No `executableCode` part was seen on any
 * Live model.
 */
function codeExecutionResultEvidence(result: Record<string, unknown>): TurnEventOf<'evidence'> {
  return {
    type: 'evidence',
    evidence: {
      provider: 'google',
      kind: 'code_execution_result',
      ...(typeof result.output === 'string' ? { result: result.output } : {}),
      ...(typeof result.outcome === 'string' ? { isError: result.outcome !== 'OUTCOME_OK' } : {}),
      raw: result,
    },
  };
}

function transcriptionText(value: unknown): string | undefined {
  const text = asRecord(value)?.text;
  return typeof text === 'string' && text ? text : undefined;
}

function foldTranscription(
  value: unknown,
  kind: 'input_transcription' | 'output_transcription',
  events: ModelEvent[],
  interim?: boolean,
): void {
  const text = transcriptionText(value);
  if (!text) return;
  events.push({
    type: 'evidence',
    text,
    evidence: {
      provider: 'google',
      kind,
      ...(interim ? { interim: true } : {}),
    },
  });
}

function foldLiveGrounding(serverContent: Record<string, unknown>, events: ModelEvent[]): void {
  events.push(...groundingFromLiveMetadata(serverContent.groundingMetadata));
  const urlContext = asRecord(serverContent.urlContextMetadata);
  if (urlContext) {
    events.push({
      type: 'evidence',
      evidence: { provider: 'google', kind: 'url_context', raw: urlContext },
    });
  }
}

export type LiveInteractionStatus = 'IN_PROGRESS' | 'IDLE';

/**
 * `serverContent.interactionStatus`, sent beside `turnComplete` by models that
 * keep working after a turn (gemini-3.8-live-extended-thinking, probe
 * 23/09/2026: `IN_PROGRESS` on each intermediate `turnComplete` of a tool
 * flow, `IDLE` on the last).
 */
export function readLiveInteractionStatus(
  message: Record<string, unknown>,
): LiveInteractionStatus | undefined {
  const raw = asRecord(message.serverContent)?.interactionStatus;
  if (raw === 'IN_PROGRESS' || raw === 'IDLE') return raw;
  return undefined;
}

function foldInteractionStatus(message: Record<string, unknown>, events: ModelEvent[]): void {
  const status = readLiveInteractionStatus(message);
  if (!status) return;
  events.push({
    type: 'session',
    session: { kind: status === 'IDLE' ? 'idle' : 'working' },
  });
}

function foldServerContent(message: Record<string, unknown>, events: ModelEvent[]): void {
  const serverContent = asRecord(message.serverContent);
  if (!serverContent) return;

  if (serverContent.interrupted === true) {
    events.push({ type: 'done', interrupted: true, stop: { kind: 'interrupted' } });
  }

  if (serverContent.waitingForInput === true) {
    events.push({ type: 'session', session: { kind: 'waiting_for_input' } });
  }

  if (serverContent.generationComplete === true) {
    events.push({ type: 'done', stop: { kind: 'generation_complete' } });
  }

  foldTranscription(serverContent.inputTranscription, 'input_transcription', events);
  foldTranscription(serverContent.interimInputTranscription, 'input_transcription', events, true);
  foldTranscription(serverContent.outputTranscription, 'output_transcription', events);

  const parts = asRecord(serverContent.modelTurn)?.parts;
  for (const part of Array.isArray(parts) ? parts : []) {
    const record = asRecord(part);
    if (record) foldModelPart(record, events);
  }

  foldLiveGrounding(serverContent, events);

  if (serverContent.turnComplete === true) {
    events.push({ type: 'session', session: { kind: 'turn_complete' } });
  }
}

function foldUsageMetadata(message: Record<string, unknown>, events: ModelEvent[]): void {
  const usageMetadata = asRecord(message.usageMetadata);
  const tokens = usageMetadata ? extractLiveUsageTokens(usageMetadata) : undefined;
  if (tokens) {
    events.push({ type: 'tokens', tokens });
  }
}

export function foldGeminiLiveServerMessage(
  message: Record<string, unknown> | null | undefined,
  fold: LiveFold,
): ModelEvent[] {
  if (!message || typeof message !== 'object') return [];
  const events: ModelEvent[] = [];
  foldGoAway(message, events);
  foldSessionUpdate(message, events);
  foldToolCalls(message, fold, events);
  foldToolCancellations(message, fold, events);
  foldVoiceActivity(message, events);
  foldServerContent(message, events);
  foldInteractionStatus(message, events);
  foldUsageMetadata(message, events);
  return events;
}
