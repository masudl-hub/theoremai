import { z } from 'zod';
import { type ErrorKind, kindOfHttpStatus, TheoremError } from '../../guardrails/error.ts';
import { asRecord, nonEmptyString } from '../../kernel/engine/record.ts';
import { reportedTokens, usageCount } from '../../kernel/engine/usage.ts';
import { type JsonObject, jsonObjectSchema } from '../../kernel/json.ts';
import {
  defineProtocol,
  type Protocol,
  type ProtocolContext,
  type ProtocolEvent,
  type ProtocolRequest,
} from '../../kernel/protocols/mod.ts';
import type { ModelEvent, TurnResponse, TurnStop, TurnTokens } from '../../kernel/types.ts';
import type { ThinkingLevel, TurnStopKind } from '../../kernel/vocabulary.ts';
import { type CacheSpec, cacheControl, cacheOption } from '../shared/prompt-cache.ts';
import { asProtocolEvent } from '../shared/protocol-events.ts';
import { foldResponse } from '../shared/response-identity.ts';
import { structuredEvent } from '../shared/structured-output.ts';
import { toolCallEvents } from '../shared/tool-args.ts';
import { type StreamingToolCall, toolDraftEvents } from '../shared/tool-draft.ts';
import {
  holdsSummary,
  type Prompt,
  promptChanged,
  promptOf,
  type SavedReplies,
  savedReplies,
  savedSummary,
  savedUpTo,
  summaryRequest,
  unreadableTypes,
} from './messages.ts';
import { claudeModel } from './models.ts';
import { outputSchema } from './schema.ts';

const state: z.ZodType<SavedReplies> = z.strictObject({
  head: z.string().min(1),
  replies: z.array(
    z.strictObject({
      at: z.number().int().min(0),
      content: z.array(jsonObjectSchema),
      since: z.string().min(1),
      note: z.string().optional(),
    }),
  ),
  asked: z.array(
    z.strictObject({
      at: z.number().int().min(0),
      text: z.string(),
      block: z.number().int().min(0),
    }),
  ),
});

/** What an `anthropicMessages` binding sets in `options`. */
export interface AnthropicMessagesOptions {
  cache?: CacheSpec;
}

/** The API's error types that say more than a status; a stream's error row has only the type. */
const ERROR_KINDS: Readonly<Record<string, ErrorKind>> = {
  authentication_error: 'auth',
  billing_error: 'auth',
  permission_error: 'auth',
  rate_limit_error: 'rate_limit',
  timeout_error: 'timeout',
  overloaded_error: 'busy',
  api_error: 'unavailable',
};

const STOPS: Readonly<Record<string, TurnStopKind>> = {
  end_turn: 'completed',
  stop_sequence: 'completed',
  tool_use: 'tool',
  max_tokens: 'length',
  model_context_window_exceeded: 'length',
  refusal: 'filtered',
  compaction: 'completed',
};

/** What a request that asks for the API's summary, or sends one back, has to name. */
const SUMMARY_BETA = { 'anthropic-beta': 'compact-2026-09-04' };

/** A streamed block, and its tool input as text while that arrives. */
interface OpenBlock {
  block: JsonObject;
  call?: StreamingToolCall;
}

/** What one reply has given so far, across its rows. */
interface Reply {
  blocks: Map<number, OpenBlock>;
  response?: TurnResponse;
  /** `message_start`'s usage; the last row's has final counts but not the cache-write split. */
  usage: Record<string, unknown>;
  stop?: string;
}

function thinkingOf(apiId: string, request: ProtocolRequest): JsonObject {
  const level = request.thinking;
  if (level === 'none') return { thinking: { type: 'disabled' } };
  if (level === undefined && request.summaries !== 'auto') return {};
  if (claudeModel(apiId)?.adaptiveThinking === false)
    // labels-exempt: builder config error
    throw new TheoremError(
      'config',
      `${apiId} takes no thinking level or summaries: leave them unset`,
    );
  return {
    thinking: {
      type: 'adaptive',
      display: request.summaries === 'auto' ? 'summarized' : 'omitted',
    },
  };
}

/** The profile's limit, or the model's own: the API needs one, and that is the same as none. */
function outputLimit(apiId: string, request: ProtocolRequest): number {
  const limit = request.maxOutputTokens ?? claudeModel(apiId)?.maxOutputTokens;
  if (limit === undefined)
    // labels-exempt: builder config error
    throw new TheoremError(
      'config',
      `the Messages API needs an output limit, and Theorem does not know the one of ${apiId}: set maxOutputTokens`,
    );
  return limit;
}

/** `minimal` is refused: the API's lowest effort is `low`. */
function effortOf(level: ThinkingLevel | undefined): JsonObject {
  if (level === 'minimal')
    // labels-exempt: builder config error
    throw new TheoremError('config', "the Messages API has no 'minimal' thinking: use 'low'");
  return level === undefined || level === 'none' ? {} : { effort: level };
}

function requestBody(
  context: ProtocolContext<AnthropicMessagesOptions>,
  request: ProtocolRequest<SavedReplies>,
  prompt: Prompt,
): JsonObject {
  if (request.temperature !== undefined)
    // probed 2026-12-26: any `temperature` answers 400, "Extra inputs are not permitted".
    // labels-exempt: builder config error
    throw new TheoremError('config', 'the Messages API takes no temperature: leave it unset');
  const spec = context.options.cache;
  const output = {
    ...effortOf(request.thinking),
    ...(request.structured
      ? { format: { type: 'json_schema', schema: outputSchema(request.structured.jsonSchema) } }
      : {}),
  };
  const system: JsonObject = { type: 'text', text: prompt.system };
  // why: the request's own breakpoint moves with the chat, so only this one is read by another chat, or after a compaction.
  if (spec) system.cache_control = cacheControl(spec);
  const body: JsonObject = {
    model: context.apiId,
    max_tokens: outputLimit(context.apiId, request),
    stream: request.stream !== false,
    ...(prompt.system.trim() ? { system: [system] } : {}),
    messages: prompt.messages,
    ...(prompt.tools.length > 0 ? { tools: prompt.tools } : {}),
    // why: the tools stay, since a thinking signature is bound to them, but this step must answer.
    // One that answers by tool cannot name it: probed 2026-12-27, Opus and Sonnet 5.6 refuse to be forced.
    ...(prompt.tools.length > 0 && !request.wireTools?.length
      ? { tool_choice: { type: 'none' } }
      : {}),
    ...thinkingOf(context.apiId, request),
    ...(Object.keys(output).length > 0 ? { output_config: output } : {}),
    ...(spec?.mode === 'automatic' ? { cache_control: cacheControl(spec) } : {}),
  };
  return JSON.parse(JSON.stringify(body)) as JsonObject;
}

/** The request for the API's own summary: the same prompt, without what only a reply takes. */
function summaryBody(
  context: ProtocolContext<AnthropicMessagesOptions>,
  request: ProtocolRequest<SavedReplies>,
  prompt: Prompt,
  instructions: string,
): JsonObject {
  const { tool_choice: _choice, ...body } = requestBody(
    context,
    { ...request, structured: null },
    prompt,
  );
  return { ...body, compaction: { type: 'summarize', instructions } };
}

function statedError(body: unknown): { type?: string; message: string } | undefined {
  const error = asRecord(asRecord(body)?.error);
  if (!error) return undefined;
  const type = nonEmptyString(error.type);
  return { ...(type ? { type } : {}), message: nonEmptyString(error.message) ?? type ?? '' };
}

/**
 * An error row inside a 200 reply: thrown, so one before any output can still go to the other key.
 * why: a reply the API already began was accepted, so a refusal in it is the stream breaking.
 */
function errorRow(row: JsonObject, reply: Reply): void {
  if (row.type !== 'error') return;
  const stated = statedError(row);
  const kind = ERROR_KINDS[stated?.type ?? ''] ?? (reply.response ? 'unavailable' : 'unsupported');
  throw new TheoremError(kind, stated?.message || JSON.stringify(row));
}

/** A summary's own usage: the API reports it under `iterations`, and zero everywhere else. */
function summaryUsage(usage: Record<string, unknown>): Record<string, unknown> {
  const calls = Array.isArray(usage.iterations) ? usage.iterations.map(asRecord) : [];
  return calls.find((call) => call?.type === 'compaction') ?? usage;
}

/** The API counts cached and written tokens apart from `input_tokens`; Theorem's `input` has all. */
function tokensOf(reported: Record<string, unknown>): TurnTokens | undefined {
  const usage = summaryUsage(reported);
  const fresh = usageCount(usage.input_tokens);
  const cached = usageCount(usage.cache_read_input_tokens);
  const cacheWrite = usageCount(usage.cache_creation_input_tokens);
  return reportedTokens({
    input: fresh === undefined ? undefined : fresh + (cached ?? 0) + (cacheWrite ?? 0),
    output: usageCount(usage.output_tokens),
    thinking: usageCount(asRecord(usage.output_tokens_details)?.thinking_tokens),
    cached,
    cacheWrite,
    cacheWrite1h: usageCount(asRecord(usage.cache_creation)?.ephemeral_1h_input_tokens),
  });
}

/** Old-shape events from the shared helpers, as protocol events. */
function asProtocolEvents(events: readonly ModelEvent[]): ProtocolEvent<SavedReplies>[] {
  return events.flatMap((event) => asProtocolEvent<SavedReplies>(event) ?? []);
}

function opened(message: Record<string, unknown>, reply: Reply): ProtocolEvent<SavedReplies>[] {
  const id = nonEmptyString(message.id);
  const model = nonEmptyString(message.model);
  const identity = foldResponse(reply.response, {
    ...(id ? { id } : {}),
    ...(model ? { model } : {}),
  });
  reply.response = identity.known;
  reply.usage = asRecord(message.usage) ?? {};
  return identity.event ? [identity.event] : [];
}

/**
 * What the prompt cost, as the stream opens: a reply cut short never says more. Its output is left
 * out, since the count there is only of the first token.
 */
function promptTokens(reply: Reply): ProtocolEvent<SavedReplies>[] {
  const { output_tokens: _output, ...usage } = reply.usage;
  const tokens = tokensOf(usage);
  return tokens ? [{ type: 'tokens', tokens }] : [];
}

/** Text or thinking as it goes out, whole or by delta. */
function said(
  part: Record<string, unknown>,
  request: ProtocolRequest,
): ProtocolEvent<SavedReplies>[] {
  if (part.type === 'compaction' && typeof part.content === 'string' && part.content)
    return [{ type: 'text', text: part.content }];
  if (typeof part.text === 'string' && part.text) return [{ type: 'text', text: part.text }];
  if (typeof part.thinking === 'string' && part.thinking && request.summaries !== 'none')
    return [{ type: 'thought', text: part.thinking }];
  return [];
}

function openBlock(index: number, block: JsonObject, reply: Reply): void {
  const call =
    block.type === 'tool_use'
      ? { id: String(block.id ?? ''), name: String(block.name ?? ''), args: '' }
      : undefined;
  reply.blocks.set(index, { block: { ...block }, ...(call ? { call } : {}) });
}

function deltaEvents(
  row: JsonObject,
  reply: Reply,
  request: ProtocolRequest,
): ProtocolEvent<SavedReplies>[] {
  const open = reply.blocks.get(Number(row.index));
  const delta = asRecord(row.delta);
  if (!open || !delta) return [];
  if (open.call && typeof delta.partial_json === 'string') {
    open.call.args += delta.partial_json;
    return asProtocolEvents(toolDraftEvents(open.call));
  }
  for (const key of ['text', 'thinking', 'signature'])
    if (typeof delta[key] === 'string') open.block[key] = `${open.block[key] ?? ''}${delta[key]}`;
  return said(delta, request);
}

/** One streamed row. */
function rowEvents(
  row: JsonObject,
  reply: Reply,
  request: ProtocolRequest,
): ProtocolEvent<SavedReplies>[] {
  errorRow(row, reply);
  switch (row.type) {
    case 'message_start':
      return [...opened(asRecord(row.message) ?? {}, reply), ...promptTokens(reply)];
    case 'content_block_start': {
      const block = (asRecord(row.content_block) ?? {}) as JsonObject;
      openBlock(Number(row.index), block, reply);
      return said(block, request);
    }
    case 'content_block_delta':
      return deltaEvents(row, reply, request);
    case 'message_delta': {
      reply.stop = nonEmptyString(asRecord(row.delta)?.stop_reason) ?? reply.stop;
      const tokens = tokensOf({ ...reply.usage, ...asRecord(row.usage) });
      return tokens ? [{ type: 'tokens', tokens }] : [];
    }
    default:
      return [];
  }
}

/** A reply that came whole, in one row. */
function wholeEvents(
  row: JsonObject,
  reply: Reply,
  request: ProtocolRequest,
): ProtocolEvent<SavedReplies>[] {
  errorRow(row, reply);
  const events = opened(row, reply);
  const content = (Array.isArray(row.content) ? row.content : []) as JsonObject[];
  for (const [index, block] of content.entries()) {
    openBlock(index, block, reply);
    const call = reply.blocks.get(index)?.call;
    if (call) call.args = JSON.stringify(block.input ?? {});
    events.push(...said(block, request));
  }
  reply.stop = nonEmptyString(row.stop_reason);
  const tokens = tokensOf(reply.usage);
  if (tokens) events.push({ type: 'tokens', tokens });
  return events;
}

function stopOf(native: string | undefined): TurnStop {
  if (!native) return { kind: 'stream_incomplete' };
  return { kind: STOPS[native] ?? 'provider_error', native };
}

/** The reply's blocks as they go back, each call with its input parsed. */
function contentOf(reply: Reply, calls: readonly ProtocolEvent<SavedReplies>[]): JsonObject[] {
  const inputs = new Map(
    calls.flatMap((event) =>
      event.type === 'tool_call' ? [[event.call.callId, event.call.arguments] as const] : [],
    ),
  );
  // probed 2026-12-27: a block of only space goes back as it is, and the thinking around it stays good.
  return [...reply.blocks.values()]
    .filter(({ block }) => block.type !== 'text' || block.text !== '')
    .map(({ block, call }) =>
      call?.id ? { ...block, input: (inputs.get(call.id) ?? {}) as JsonObject } : block,
    );
}

/** The calls, the structured reply, and the stop with the state to keep, once the rows are done. */
async function endEvents(
  reply: Reply,
  request: ProtocolRequest<SavedReplies>,
  prompt: Prompt,
): Promise<ProtocolEvent<SavedReplies>[]> {
  const open = [...reply.blocks.values()];
  const stop = stopOf(reply.stop);
  // invariant: a call runs only when the API says the reply ended to make it; one cut short may parse and still be wrong.
  const calls =
    stop.kind === 'tool'
      ? open.flatMap(({ call }) =>
          call ? asProtocolEvents(toolCallEvents({ id: call.id, name: call.name }, call.args)) : [],
        )
      : [];
  const events = [...calls];
  const text = open.map(({ block }) => (block.type === 'text' ? block.text : '')).join('');
  if (request.structured && text && stop.kind === 'completed') {
    const structured = asProtocolEvents([structuredEvent(text) as ModelEvent]);
    events.push(...structured);
    if (structured[0]?.type === 'error') return events;
  }
  // why: a reply with no words and no calls leaves no message in the history to put its blocks back in.
  const kept = (stop.kind === 'tool' || stop.kind === 'completed') && (text || calls.length > 0);
  events.push({
    type: 'done',
    stop,
    ...(kept ? { state: await savedReplies(request, prompt, contentOf(reply, calls)) } : {}),
  });
  return events;
}

/** The stop once a summary's rows are done, with the state for the history it leaves. */
async function summaryEnd(
  reply: Reply,
  request: ProtocolRequest<SavedReplies>,
  messages: number,
): Promise<ProtocolEvent<SavedReplies>> {
  const block = [...reply.blocks.values()].find((open) => open.block.type === 'compaction')?.block;
  const written = reply.stop === 'compaction' && block?.content ? block : undefined;
  // why: any other end, even `end_turn`, comes with no summary. Its own kind would have the kernel
  // repair a reply or run a tool, so the kind says only that it failed, and `native` says how.
  if (!written)
    return { type: 'done', stop: { kind: 'provider_error', native: reply.stop ?? 'none' } };
  return {
    type: 'done',
    stop: stopOf(reply.stop),
    state: await savedSummary(request, messages, written),
  };
}

// labels-exempt: builder field description, read by the studio and docs
const cache = cacheOption({
  mode: 'How much of each request Claude keeps, so the next request reads it back at a lower price. Writing the cache costs more than plain input.',
  modes: {
    automatic: 'The tools, the system instruction, and the conversation so far.',
    system: 'The tools and the system instruction only.',
  },
  unset: 'Nothing is cached',
  ttl: 'How long the cached part is kept after its last use. One hour costs more to write than five minutes.',
  ttlUnset: 'Five minutes',
});

/** Anthropic's Messages API, for Claude. */
export const anthropicMessages: Protocol<AnthropicMessagesOptions, SavedReplies> = defineProtocol({
  id: 'anthropicMessages',
  name: 'Anthropic Messages',
  description: "Anthropic's Messages API for Claude: text, tools and structured output.", // labels-exempt: builder field description, read by the studio and docs
  endpoints: { text: '/messages' },
  operationNames: { text: 'chat' },
  options: z.strictObject({ cache }),
  continuation: { version: 1, schema: state, afterAnswer: true, upTo: savedUpTo },
  summarizes: (apiId) => claudeModel(apiId)?.summary !== false,
  error({ status, body }) {
    const stated = statedError(body);
    const head = `Messages HTTP ${status}`;
    return new TheoremError(
      ERROR_KINDS[stated?.type ?? ''] ?? kindOfHttpStatus(status),
      stated ? `${head}: ${stated.message}` : head,
    );
  },
  create(context) {
    return {
      async *complete(request) {
        const { summarize } = request;
        const asked = summarize ? summaryRequest(request, summarize.messages) : request;
        const refusedMedia = unreadableTypes(asked);
        if (refusedMedia.length > 0) {
          // why: said as a refused call is, so the turn can go on without these files.
          const errorInternal = `the Messages API cannot read ${refusedMedia.join(', ')}`;
          yield { type: 'error', errorKind: 'unsupported', errorInternal, refusedMedia };
          return;
        }
        const stream = request.stream !== false;
        const prompt = await promptOf(asked);
        const reply: Reply = { blocks: new Map(), usage: {} };
        const read = stream ? rowEvents : wholeEvents;
        const body = summarize
          ? summaryBody(context, asked, prompt, summarize.instructions)
          : requestBody(context, request, prompt);
        const headers = summarize || holdsSummary(prompt) ? { headers: SUMMARY_BETA } : {};
        for await (const row of context.send(body, { stream, ...headers }))
          yield* read(row, reply, request);
        const ended = summarize
          ? [await summaryEnd(reply, request, summarize.messages)]
          : await endEvents(reply, request, prompt);
        const lost = promptChanged(request.state, prompt, summarize?.messages ?? 0);
        for (const event of ended)
          yield event.type === 'done' && event.state && lost
            ? { ...event, promptChanged: true }
            : event;
      },
    };
  },
});
