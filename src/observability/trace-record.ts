// why: Include flags drop whole attribute families or events here, in one place, so a missing field
// reads as "not recorded" and the root says which policy applied (`theorem.record.include`).

import {
  type StoredReading,
  type StoredSides,
  storedHostReading,
  storedReading,
} from '../guardrails/detect-at.ts';
import type { Detector } from '../guardrails/detectors.ts';
import { SCRUBBED_GROUPS } from '../guardrails/sensitive-groups.ts';
import { sha256, sha256Base64 } from '../kernel/engine/hash.ts';
import { removeCanaries, scrubUpstream } from '../providers/shared/upstream-tape.ts';
import { rememberCleaned } from './clean-memory.ts';
import { applySpans } from './spans.ts';
import { TRACE_VERSION, type TraceRecord } from './trace-schema.ts';
import {
  isTraceBytes,
  isTraceContent,
  isTraceJson,
  type TraceAttributes,
  type TraceAttributeValue,
  type TraceSpan,
  type TraceSpanEvent,
} from './trace-span.ts';
import type {
  ResolvedObservabilityPolicy,
  ResolvedScrubSwitch,
  ResolvedTraceInclude,
  ResolvedTraceScrub,
} from './types.ts';

/** Pinned OpenTelemetry GenAI semantic conventions the attribute names follow. */
const TRACE_SCHEMA_URL =
  'https://github.com/open-telemetry/semantic-conventions-genai/tree/8ffdf56';

const TEXT_REF = 'content_sha256';
const JSON_REF = 'json_sha256';

const USAGE_PREFIXES = ['gen_ai.usage.', 'theorem.usage.', 'theorem.tool.usage.'];
const EVENT_INCLUDE: Record<string, keyof ResolvedTraceInclude> = {
  'theorem.upstream.row': 'upstreamLog',
  'theorem.wire.request': 'outboundWire',
  'theorem.guardrail': 'guardrailDecisions',
};
/** Grounding events keep normalized sources; the provider's raw payload needs `evidenceRaw`. */
const RAW_ATTRIBUTE = 'raw';
/** Guardrail hits keep the matched text only under `guardrailMatchPreview`. */
const MATCH_ATTRIBUTE = 'match';

/** The detectors `scrub.injection` cleans a record with. */
const INSTRUCTION_DETECTORS: readonly Detector[] = ['injection'];

/** Whether a switch cleans with one side's patterns, when it names its sides. */
function sideOn(on: ResolvedScrubSwitch, side: keyof Exclude<StoredSides, true>): boolean {
  return on === true || (on !== false && on[side]);
}

/** The attributes that hold what a host tells the model on every turn. */
const FIXED_ATTRIBUTES = ['gen_ai.system_instructions', 'gen_ai.tool.definitions'];

/** Every reading `scrub` cleans a stored text with. */
function scrubReadings({ scrub, detect }: ResolvedObservabilityPolicy): StoredReading[] {
  const { sensitive, injection } = scrub;
  return [
    ...(sensitive ? [storedReading(SCRUBBED_GROUPS, sensitive, detect)] : []),
    ...(sideOn(sensitive, 'host') ? [storedHostReading(detect)] : []),
    ...(injection ? [storedReading(INSTRUCTION_DETECTORS, injection, detect)] : []),
  ];
}

/** `clean`, run once for each different text. */
function oncePerText(clean: (text: string) => string): (text: string) => string {
  const cleaned = new Map<string, string>();
  return (text) => {
    const known = cleaned.get(text);
    if (known !== undefined) return known;
    const result = clean(text);
    cleaned.set(text, result);
    return result;
  };
}

/** Every `$content` text under a {@linkcode FIXED_ATTRIBUTES} name. */
function fixedTexts(spans: readonly TraceSpan[]): Set<string> {
  const texts = new Set<string>();
  const collect = (value: TraceAttributeValue | undefined): void => {
    if (Array.isArray(value)) value.forEach(collect);
    else if (isTraceContent(value)) texts.add(value.$content);
  };
  for (const { attributes } of spans) {
    for (const name of FIXED_ATTRIBUTES) collect(attributes[name]);
  }
  return texts;
}

/** How one record's texts are cleaned: each different text once. */
interface Cleaner {
  /** A `$content` text: scrubbed, then without canaries. */
  text(text: string): string;
  /** A string of a `$json` row: without canaries, then scrubbed. */
  rowString(text: string): string;
}

function cleanerFor(
  spans: readonly TraceSpan[],
  policy: ResolvedObservabilityPolicy,
  bound: readonly string[],
): Cleaner {
  const canaries = sideOn(policy.scrub.canary, 'theorem') ? bound : [];
  const readings = scrubReadings(policy);
  const scrub = oncePerText((text) =>
    applySpans(
      text,
      readings.flatMap((reading) => reading.spans(text)),
    ),
  );
  const withoutCanaries = oncePerText((text) => removeCanaries(text, canaries));
  const clean = (text: string) => withoutCanaries(scrub(text));
  const keys = readings.map(({ key }) => key);
  const how = keys.includes(undefined) ? undefined : JSON.stringify([keys, canaries]);
  const fixed = fixedTexts(spans);
  return {
    text: oncePerText((text) =>
      how !== undefined && fixed.has(text) ? rememberCleaned(how, text, clean) : clean(text),
    ),
    rowString: (text) => scrub(withoutCanaries(text)),
  };
}

interface Resolver {
  cleaner: Cleaner;
  content: Record<string, string>;
  /** Stored text → its hash, for interning rows and bodies. */
  known: Map<string, string>;
}

async function storeText(text: string, resolver: Resolver): Promise<string> {
  const hash = await sha256(text);
  resolver.content[hash] = text;
  resolver.known.set(text, hash);
  return hash;
}

function markerRest(value: Record<string, TraceAttributeValue>, key: string): TraceAttributes {
  const { [key]: _marker, ...rest } = value;
  return rest;
}

/** Pass 1: text and bytes. `$json` waits for pass 2, when every text is known. */
async function resolveContent(
  value: TraceAttributeValue,
  resolver: Resolver,
): Promise<TraceAttributeValue> {
  if (isTraceContent(value)) {
    const text = resolver.cleaner.text(value.$content);
    return { ...markerRest(value, '$content'), [TEXT_REF]: await storeText(text, resolver) };
  }
  if (isTraceBytes(value)) {
    const rest = markerRest(value, '$bytes');
    const digest = await sha256Base64(value.$bytes);
    // why: Not base64: hash the text as given and say so, rather than lose the record.
    return digest
      ? { ...rest, content_sha256: digest.hash, bytes: digest.bytes }
      : { ...rest, invalid_base64: true, text_sha256: await sha256(value.$bytes) };
  }
  if (isTraceJson(value)) {
    return value;
  }
  return await mapNested(value, (nested) => resolveContent(nested, resolver));
}

function mapStrings(value: unknown, rewrite: (text: string) => unknown): unknown {
  if (typeof value === 'string') {
    return rewrite(value);
  }
  if (Array.isArray(value)) {
    return value.map((item) => mapStrings(item, rewrite));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value).map(([key, nested]) => [key, mapStrings(nested, rewrite)]),
    );
  }
  return value;
}

/** Clean a row's strings, then reference any string pass 1 already stored. */
function internRow(row: unknown, resolver: Resolver): unknown {
  return mapStrings(row, (text) => {
    const cleaned = resolver.cleaner.rowString(text);
    const hash = resolver.known.get(cleaned);
    return hash ? { [TEXT_REF]: hash } : cleaned;
  });
}

/** Pass 2: rows and bodies, interned against every text pass 1 stored. */
async function resolveJson(
  value: TraceAttributeValue,
  resolver: Resolver,
): Promise<TraceAttributeValue> {
  if (isTraceJson(value)) {
    const taped = await scrubUpstream(value.$json);
    const text = JSON.stringify(internRow(taped, resolver));
    const hash = await sha256(text);
    resolver.content[hash] = text;
    return { ...markerRest(value, '$json'), [JSON_REF]: hash };
  }
  return await mapNested(value, (nested) => resolveJson(nested, resolver));
}

/**
 * `run` over each item, one at a time. A record can hold tens of thousands of upstream rows, and
 * every one started together is held cleaned and copied at once: a 12 MB record took over 600 MB.
 */
async function inOrder<T, R>(items: readonly T[], run: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = [];
  for (const item of items) results.push(await run(item));
  return results;
}

async function mapNested(
  value: TraceAttributeValue,
  map: (nested: TraceAttributeValue) => Promise<TraceAttributeValue>,
): Promise<TraceAttributeValue> {
  if (Array.isArray(value)) {
    return await inOrder(value, map);
  }
  if (value && typeof value === 'object') {
    const pairs = await inOrder(
      Object.entries(value),
      async ([key, nested]) => [key, await map(nested)] as const,
    );
    return Object.fromEntries(pairs);
  }
  return value;
}

async function resolveAttributes(
  attributes: TraceAttributes,
  resolve: (value: TraceAttributeValue) => Promise<TraceAttributeValue>,
): Promise<TraceAttributes> {
  const pairs = await inOrder(
    Object.entries(attributes),
    async ([key, value]) => [key, await resolve(value)] as const,
  );
  return Object.fromEntries(pairs);
}

async function resolveSpan(
  span: TraceSpan,
  resolve: (value: TraceAttributeValue) => Promise<TraceAttributeValue>,
): Promise<TraceSpan> {
  const events = await inOrder(span.events, async (event) => ({
    ...event,
    attributes: await resolveAttributes(event.attributes, resolve),
  }));
  return { ...span, attributes: await resolveAttributes(span.attributes, resolve), events };
}

function includedAttributes(attributes: TraceAttributes, include: ResolvedTraceInclude) {
  if (include.usage) {
    return attributes;
  }
  return Object.fromEntries(
    Object.entries(attributes).filter(
      ([key]) => !USAGE_PREFIXES.some((prefix) => key.startsWith(prefix)),
    ),
  );
}

/** Guardrail hits without the text they matched. */
function withoutMatches(hits: TraceAttributeValue[]): TraceAttributeValue[] {
  return hits.map((hit) => {
    if (!hit || typeof hit !== 'object' || Array.isArray(hit)) {
      return hit;
    }
    const { [MATCH_ATTRIBUTE]: _match, ...rest } = hit;
    return rest;
  });
}

function includedEvent(
  event: TraceSpanEvent,
  include: ResolvedTraceInclude,
): TraceSpanEvent | undefined {
  const flag = EVENT_INCLUDE[event.name];
  if (flag && !include[flag]) {
    return undefined;
  }
  if (event.name === 'theorem.grounding' && !include.evidenceRaw) {
    const { [RAW_ATTRIBUTE]: _raw, ...rest } = event.attributes;
    return { ...event, attributes: rest };
  }
  const { hits } = event.attributes;
  if (event.name === 'theorem.guardrail' && !include.guardrailMatchPreview && Array.isArray(hits)) {
    return { ...event, attributes: { ...event.attributes, hits: withoutMatches(hits) } };
  }
  return event;
}

function applyInclude(span: TraceSpan, include: ResolvedTraceInclude): TraceSpan {
  return {
    ...span,
    attributes: includedAttributes(span.attributes, include),
    events: span.events.flatMap((event) => includedEvent(event, include) ?? []),
  };
}

function enabledKeys(flags: ResolvedTraceInclude | ResolvedTraceScrub): string[] {
  return Object.entries(flags).flatMap(([key, on]) => (on ? [key] : []));
}

/** `spans` is `TraceTree.collect()` output, root first. The root gains the policy it ran under. */
async function buildRecord(args: {
  spans: TraceSpan[];
  policy: ResolvedObservabilityPolicy;
  /** Every canary bound in this record, the turn's and any nested turn's. */
  canaries?: readonly string[];
  metadata?: Record<string, unknown>;
}): Promise<TraceRecord> {
  const { policy } = args;
  const included = args.spans.map((span) => applyInclude(span, policy.include));
  const resolver: Resolver = {
    cleaner: cleanerFor(included, policy, args.canaries ?? []),
    content: {},
    known: new Map(),
  };
  const [root] = included;
  if (root) {
    root.attributes = {
      ...root.attributes,
      'theorem.record.include': enabledKeys(policy.include),
      'theorem.record.scrub': enabledKeys(policy.scrub),
    };
  }
  const texts = await inOrder(included, (span) =>
    resolveSpan(span, (value) => resolveContent(value, resolver)),
  );
  const spans = await inOrder(texts, (span) =>
    resolveSpan(span, (value) => resolveJson(value, resolver)),
  );
  return {
    v: TRACE_VERSION,
    schemaUrl: TRACE_SCHEMA_URL,
    resource: { ...policy.resource },
    ...(args.metadata ? { metadata: args.metadata } : {}),
    spans,
    content: resolver.content,
  };
}

/** `undefined` for a non-reference, and for a blob, whose bytes were never stored. */
function contentOf(
  record: TraceRecord,
  value: TraceAttributeValue | undefined,
): string | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return undefined;
  }
  const hash = value[TEXT_REF] ?? value[JSON_REF];
  return typeof hash === 'string' ? record.content[hash] : undefined;
}

/**
 * Replaces every stored reference by what it names. `{ content_sha256 }` beside other keys (a
 * message part) becomes `content`; `{ json_sha256 }` beside other keys is merged under them. A
 * reference whose hash is not in `content` (a blob's bytes) is kept as is.
 */
function inlineContent(record: TraceRecord, value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map((item) => inlineContent(record, item));
  }
  if (!value || typeof value !== 'object') {
    return value;
  }
  const fields = Object.fromEntries(
    Object.entries(value).map(([key, nested]) => [key, inlineContent(record, nested)]),
  );
  const { [TEXT_REF]: textHash, [JSON_REF]: jsonHash, ...rest } = fields;
  const text = typeof textHash === 'string' ? record.content[textHash] : undefined;
  if (text !== undefined) {
    return Object.keys(rest).length === 0 ? text : { ...rest, content: text };
  }
  const json = typeof jsonHash === 'string' ? record.content[jsonHash] : undefined;
  if (json === undefined) {
    return fields;
  }
  const parsed = inlineContent(record, JSON.parse(json));
  if (Object.keys(rest).length === 0) {
    return parsed;
  }
  return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
    ? { ...parsed, ...rest }
    : fields;
}

export type { TraceRecord };
export { buildRecord, contentOf, inlineContent, TRACE_SCHEMA_URL };
