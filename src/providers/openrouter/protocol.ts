import { z } from 'zod';
import { kindOfHttpStatus, TheoremError } from '../../guardrails/error.ts';
import { asRecord, nonEmptyString } from '../../kernel/engine/record.ts';
import { type JsonObject, jsonObjectSchema } from '../../kernel/json.ts';
import { extendProtocol, type Protocol, type ProtocolEvent } from '../../kernel/protocols/mod.ts';
import type { Source, TurnHistoryMessage } from '../../kernel/types.ts';
import { openAi } from '../open-ai/protocol.ts';
import { type CacheSpec, cacheControl, cacheOption } from '../shared/prompt-cache.ts';
import { httpError, statedError } from './openai/compat.ts';
import { collectReasoning } from './openai/reasoning-state.ts';

// labels-exempt: builder field description, read by the studio and docs
/** The two routing fields that say who may keep your data, for each protocol that takes them. */
export const dataPolicy = {
  data_collection: z
    .enum(['allow', 'deny'])
    .optional()
    .meta({
      description: 'Whether an upstream that may store your data and train on it can answer.',
      optionDescriptions: {
        allow: 'It can answer.',
        deny: 'Only upstreams that do not collect your data can answer.',
      },
      unset: 'Allow',
    }),
  zdr: z.boolean().optional().meta({
    description:
      "Route only to endpoints that keep none of your data. Off, your OpenRouter account's own setting still applies.",
    unset: "Your OpenRouter account's setting",
  }),
};

// labels-exempt: builder field description, read by the studio and docs
const cache = cacheOption({
  mode: 'How much of each request the upstream keeps, so the next request reads it back at a lower price. Claude models cache only when this is set.',
  modes: {
    automatic: 'The whole request, so the cached part grows with the conversation.',
    system: 'The start of the request, up to the end of the system instruction.',
  },
  unset: 'Only what the upstream caches by itself',
  ttl: 'How long the cached part is kept, on upstreams that let you choose.',
  ttlUnset: "The upstream's default, five minutes on Claude",
});

// labels-exempt: builder field description, read by the studio and docs
const routing: z.ZodType<OpenRouterRouting> = z
  .strictObject({
    only: z.array(z.string()).optional().meta({
      description:
        'The upstreams that may answer, by slug, such as `gmicloud/fp8`. The call fails when none of them can.',
      unset: 'Any upstream',
    }),
    order: z.array(z.string()).optional().meta({
      description: 'The upstreams to try first, by slug, in this order.',
      unset: 'OpenRouter picks the order',
    }),
    ignore: z.array(z.string()).optional().meta({
      description: 'The upstreams that must not answer, by slug.',
      unset: 'None is skipped',
    }),
    allow_fallbacks: z.boolean().optional().meta({
      description:
        'Let another upstream answer when the first choice cannot. Off, the call fails instead.',
      unset: 'On',
    }),
    require_parameters: z.boolean().optional().meta({
      description:
        'Route only to upstreams that support every parameter the request sends. Off, an upstream may ignore one it does not know.',
      unset: 'On',
    }),
    ...dataPolicy,
    enforce_distillable_text: z.boolean().optional().meta({
      description: 'Route only to models whose authors allow their text to train other models.',
      unset: 'Any model',
    }),
    quantizations: z.array(z.string()).optional().meta({
      description:
        'The quantization levels an upstream may run the model at, such as `fp8`. A lower level can answer some prompts worse.',
      unset: 'Any level',
    }),
    sort: z
      .union([z.string(), z.strictObject({ by: z.string(), partition: z.string().optional() })])
      .optional()
      .meta({
        description: 'What to order upstreams by: `price`, `throughput`, or `latency`.',
        unset: "OpenRouter's own balance",
      }),
    preferred_min_throughput: z.union([z.number(), jsonObjectSchema]).optional().meta({
      description: 'Tokens per second below which an upstream is tried later.',
      unset: 'No preference',
    }),
    preferred_max_latency: z.union([z.number(), jsonObjectSchema]).optional().meta({
      description: 'Seconds above which an upstream is tried later.',
      unset: 'No preference',
    }),
    max_price: z
      .strictObject({
        prompt: price('per million input tokens'),
        completion: price('per million output tokens'),
        request: price('per request'),
        image: price('per image'),
      })
      .optional()
      .meta({
        description: 'The prices above which an upstream is refused.',
        unset: 'No price limit',
      }),
  })
  .meta({
    description: 'Which upstreams OpenRouter may route to.',
    unset: "OpenRouter's own choice",
  });

/** A price limit, whose `per` is what it is charged for. */
function price(per: string) {
  return z
    .number()
    .optional()
    .meta({
      description: `The most to pay ${per}. The call fails when every upstream costs more.`, // labels-exempt: builder field description, read by the studio and docs
      unset: 'No limit',
    });
}

/** What OpenRouter's reasoning comes back as, to be sent back word for word. */
const reasoning = z.strictObject({
  details: z.array(jsonObjectSchema),
  content: z.string().optional(),
});

/**
 * probed 14/11/2026: with `require_parameters`, a model that cannot read a kind of file answers
 * 404 "No endpoints found that support image input", its `metadata.failed_routing_step` naming
 * the kind: "Filter by Image Support", "Filter by Input Audio Support", "Filter by Input Video
 * Support". Every file of that kind is refused, whatever its type.
 */
const REFUSED_STEP = /^Filter by (?:Input )?(Image|Audio|Video) Support$/;

/** probed 14/11/2026: an upstream that cannot decode a clip says so in a 200 stream's error row: "Upstream error from Nvidia: Unsupported audio format: send WAV, MP3, FLAC or Ogg (Vorbis/Opus) audio." */
const REFUSED_FORMAT = /\bUnsupported (audio|image|video) format\b/i;

function refusedKind(body: unknown): { refusedMedia: string[] } | undefined {
  const error = asRecord(asRecord(body)?.error);
  const step = asRecord(error?.metadata)?.failed_routing_step;
  const kind =
    (typeof step === 'string' ? REFUSED_STEP.exec(step)?.[1] : undefined) ??
    (typeof error?.message === 'string' ? REFUSED_FORMAT.exec(error.message)?.[1] : undefined);
  return kind ? { refusedMedia: [`${kind.toLowerCase()}/*`] } : undefined;
}

/** invariant: an error row is typed as the base types it; this only names the kind of file it refused. */
function refusedRow(row: JsonObject): TheoremError | undefined {
  const error = asRecord(row.error);
  if (!error) return undefined;
  const kind = kindOfHttpStatus(typeof error.code === 'number' ? error.code : 502);
  const refused = kind === 'unsupported' ? refusedKind(row) : undefined;
  return refused
    ? new TheoremError(kind, statedError(row) ?? JSON.stringify(error), refused)
    : undefined;
}

function callIds(message: unknown): string[] {
  const calls = asRecord(message)?.tool_calls;
  return Array.isArray(calls) ? calls.map((call) => String(asRecord(call)?.id)) : [];
}

/** Puts the reasoning OpenRouter wrote back on the assistant message it came with, matched by its calls. */
function replay(messages: JsonObject[], history: readonly TurnHistoryMessage[]): void {
  for (const message of messages) {
    const ids = callIds(message);
    if (message.role !== 'assistant' || !ids.length) continue;
    const source = history.find(
      (item) =>
        item.role === 'assistant' &&
        JSON.stringify((item.tool_calls ?? []).map((call) => call.id)) === JSON.stringify(ids),
    );
    const data = (source?.reasoning ?? [])
      .map((item) => reasoning.safeParse(item.data))
      .find((parsed) => parsed.success);
    if (!data?.success) continue;
    message.reasoning_details = data.data.details;
    if (data.data.content) message.reasoning = data.data.content;
  }
}

function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item) => typeof item === 'string') : [];
}

/** Where OpenRouter puts plain citation lists: the row, its metadata, and each choice. */
function citedUris(row: JsonObject): string[] {
  const meta = (record: Record<string, unknown> | undefined) => [
    record?.citations,
    asRecord(record?.providerMetadata)?.citations,
    asRecord(record?.provider_metadata)?.citations,
  ];
  const openrouter = asRecord(row.openrouter);
  const choices = Array.isArray(row.choices) ? row.choices.map(asRecord) : [];
  return [
    ...meta(row),
    ...meta(openrouter),
    ...meta(asRecord(openrouter?.providerMetadata)),
    ...meta(asRecord(openrouter?.provider_metadata)),
    ...choices.flatMap((choice) => [
      ...meta(asRecord(choice?.message)),
      ...meta(asRecord(choice?.delta)),
    ]),
  ].flatMap(strings);
}

/** Annotations other than URL citations (which the base reads), from the row and its choices. */
function otherAnnotations(row: JsonObject): unknown[] {
  const choices = Array.isArray(row.choices) ? row.choices.map(asRecord) : [];
  const lists = [
    row.annotations,
    asRecord(row.openrouter)?.annotations,
    ...choices.flatMap((choice) => [
      asRecord(choice?.message)?.annotations,
      asRecord(choice?.delta)?.annotations,
    ]),
  ];
  return lists
    .flatMap((list) => (Array.isArray(list) ? list : []))
    .filter((item) => asRecord(item)?.type !== 'url_citation');
}

function thinking(row: JsonObject): string {
  const choices = Array.isArray(row.choices) ? row.choices : [];
  return choices
    .map((choice) => asRecord(asRecord(choice)?.delta)?.thinking)
    .filter((text) => typeof text === 'string')
    .join('');
}

/** What an `openRouterOpenAi` binding sets in `options`. */
export interface OpenRouterOptions {
  cache?: CacheSpec;
  provider?: OpenRouterRouting;
}

/** OpenRouter's own `provider` request field, under its own names. */
export interface OpenRouterRouting {
  only?: string[];
  order?: string[];
  ignore?: string[];
  allow_fallbacks?: boolean;
  require_parameters?: boolean;
  data_collection?: 'allow' | 'deny';
  zdr?: boolean;
  enforce_distillable_text?: boolean;
  quantizations?: string[];
  sort?: string | { by: string; partition?: string };
  preferred_min_throughput?: number | JsonObject;
  preferred_max_latency?: number | JsonObject;
  max_price?: { prompt?: number; completion?: number; request?: number; image?: number };
}

/** Chat Completions with OpenRouter's caching, routing, web search, citations, and reasoning. */
export const openRouterOpenAi: Protocol<OpenRouterOptions> = extendProtocol(openAi, {
  id: 'openRouterOpenAi',
  name: 'OpenRouter Chat Completions',
  description:
    "Chat Completions with OpenRouter's caching, routing, web search, citations and reasoning.", // labels-exempt: builder field description, read by the studio and docs
  options: z.strictObject({ cache, provider: routing.optional() }),
  reasoning,
  error: (failure) => httpError(failure, 'Chat Completions', refusedKind(failure.body)),
  body(body, at) {
    // why: its fields are Chat Completions ones; a speech request goes as openAi sends it.
    if (at.profileType !== 'text') return { body };
    const out = {
      ...body,
      provider: { require_parameters: true, ...at.options.provider },
    } as JsonObject;
    if (out.reasoning_effort !== undefined) {
      out.reasoning = { effort: out.reasoning_effort };
      delete out.reasoning_effort;
    }
    const messages = Array.isArray(out.messages) ? (out.messages as JsonObject[]) : [];
    const spec = at.options.cache;
    if (spec?.mode === 'automatic') out.cache_control = cacheControl(spec);
    if (spec?.mode === 'system' && messages[0]?.role === 'system')
      messages[0] = {
        ...messages[0],
        content: [
          { type: 'text', text: messages[0].content ?? '', cache_control: cacheControl(spec) },
        ],
      };
    replay(messages, at.request?.history ?? []);
    // why: OpenRouter routes and caches the calls of one session_id together.
    if (at.request?.sessionId) out.session_id = at.request.sessionId;
    const web = at.builtInTools.includes('webSearch');
    if (web) out.web_search_options = {};
    return { body: { ...out, messages }, wroteTools: web ? ['webSearch'] : [] };
  },
  read(at) {
    const details = new Map<string, JsonObject>();
    const cited = new Set<string>();
    const reported = new Set<string>();
    let content = '';
    let upstream: string | undefined;
    let begun = false;
    return {
      row(row) {
        const refused = begun ? undefined : refusedRow(row);
        if (refused) throw refused;
        begun = true;
        content += collectReasoning(row, details);
        const events: ProtocolEvent[] = [];
        // probed 2026-10-01: recorded chat chunks name the upstream host that served it in `provider`, such as "Nvidia".
        const served = nonEmptyString(row.provider);
        if (served && served !== upstream) {
          upstream = served;
          events.push({ type: 'response', response: { upstreamProvider: served } });
        }
        const thought = thinking(row);
        if (thought && at.request?.summaries !== 'none')
          events.push({ type: 'thought', text: thought });
        const sources: Source[] = citedUris(row)
          .filter((uri) => !cited.has(uri) && cited.add(uri))
          .map((uri) => ({ title: uri, uri, type: 'web' }));
        if (sources.length) events.push({ type: 'citation', sources });
        const annotations = otherAnnotations(row).filter((item) => {
          const key = JSON.stringify(item);
          return !reported.has(key) && reported.add(key);
        });
        if (annotations.length)
          events.push({
            type: 'evidence',
            evidence: {
              provider: 'openrouter',
              kind: 'provider_step',
              step: 'annotations',
              raw: { annotations },
            },
          } as ProtocolEvent);
        return { events };
      },
      finish() {
        if (!details.size && !content) return {};
        const data = { details: [...details.values()], ...(content ? { content } : {}) };
        return { events: [{ type: 'reasoning', data }] };
      },
    };
  },
});
