import {
  inlineContent,
  TRACE_ATTRIBUTE_GROUPS,
  TRACE_FIELDS,
  TRACE_SPAN_TYPES,
  TRACE_STATUS,
  type TraceAttributeGroup,
  type TraceAttributeMeta,
  type TraceOptionMeta,
  type TraceRecord,
  traceAttributeMeta,
  traceEventAttributeMeta,
  traceEventMeta,
} from '@theoremjs/agents';
import { TOOL_RULES } from '@theoremjs/agents/guardrails';
import { isRecord } from '@theoremjs/agents/kernel';
import {
  messageText,
  storedValue,
  type TraceGuardrailCheck,
  type TraceOutcome,
  type TraceStep,
  type TraceTimeSplit,
  type TraceTurn,
  toolArguments,
} from './trace-story.ts';
import {
  nanosToMs,
  type TraceNode,
  type TraceTotals,
  traceSpans,
  traceTotals,
  traceValueShape,
} from './trace-view.ts';

/**
 * What the trace panel shows of a span, a chart, and a guardrail check. React and the Swift
 * package both draw from these, so a trace reads the same in each.
 *
 * @module
 */

/** What names a span: its own subject, else what kind of span it is. */
export function traceName(node: TraceNode): string {
  return node.meta.subject ?? node.meta.label;
}

function numberAt(node: TraceNode, key: string): number | undefined {
  const value = node.span.attributes[key];
  return typeof value === 'number' ? value : undefined;
}

/** What a span cost in US dollars, when it reported it. */
export function traceCost(node: TraceNode): number | undefined {
  return numberAt(node, 'theorem.usage.cost_usd');
}

/** The tool calls under `nodes`, themselves included. */
export function toolCount(nodes: readonly TraceNode[]): number {
  return traceSpans(nodes).filter((node) => node.meta.type === 'tool').length;
}

/** The totals of every turn together. */
export function conversationTotals(turns: readonly TraceTurn[]): TraceTotals {
  return {
    ...traceTotals(turns.map((turn) => turn.node)),
    // why: Time between turns is the person's, not the agent's: the duration sums the turns.
    durationMs: turns.reduce((total, turn) => total + turn.totals.durationMs, 0),
  };
}

/** The agent the records ran, which names their file. */
function tracedAgent(records: readonly TraceRecord[]): string {
  for (const record of records) {
    for (const span of record.spans) {
      const name = span.attributes['gen_ai.agent.name'];
      if (typeof name === 'string' && name) return name;
    }
  }
  return 'trace';
}

/** The file the records save as, the one the studio imports: `<agent>-<time>.trace.json`. */
export function traceDownload(
  records: readonly TraceRecord[],
  at: Date,
): { name: string; text: string } {
  const stamp = at.toISOString().replaceAll(':', '-').slice(0, 19);
  return {
    name: `${tracedAgent(records)}-${stamp}.trace.json`,
    text: JSON.stringify(records, null, 2),
  };
}

/** What a number counts: US dollars, a duration in milliseconds, or neither. */
export type TraceNumberUnit = 'usd' | 'duration' | 'none';

/** What stored text is written in. */
export type TraceStoredLanguage = 'text' | 'json';

/** One attribute value as it reads, with what it refers to rebuilt. */
export type TraceReadValue =
  | { kind: 'option'; label: string; doc: string }
  | { kind: 'text'; text: string }
  | { kind: 'time'; ms: number }
  | { kind: 'flag'; isOn: boolean }
  | { kind: 'number'; value: number; unit: TraceNumberUnit }
  | { kind: 'list'; items: string[] }
  | { kind: 'groups'; groups: TraceEntry[][] }
  /** Long text or structure: shown when the reader asks for it. */
  | { kind: 'stored'; code: string; language: TraceStoredLanguage };

/** One attribute with the name the catalog gives it, or its key. */
export type TraceEntry = { key: string; label: string; value: TraceReadValue };

function readNumber(meta: TraceAttributeMeta | undefined, value: number): TraceReadValue {
  switch (meta?.format) {
    case 'usd':
      return { kind: 'number', value, unit: 'usd' };
    case 'milliseconds':
      return { kind: 'number', value, unit: 'duration' };
    case 'seconds':
      return { kind: 'number', value: value * 1_000, unit: 'duration' };
    default:
      return { kind: 'number', value, unit: 'none' };
  }
}

function readText(meta: TraceAttributeMeta | undefined, text: string): TraceReadValue {
  const option = meta?.options?.[text];
  if (option) return { kind: 'option', label: option.label, doc: option.doc };
  if (meta?.format === 'time') return { kind: 'time', ms: nanosToMs(text) };
  return { kind: 'text', text };
}

function readStored(record: TraceRecord, value: unknown): TraceReadValue {
  const inlined = inlineContent(record, value);
  return typeof inlined === 'string'
    ? { kind: 'stored', code: inlined, language: 'text' }
    : { kind: 'stored', code: JSON.stringify(inlined, null, 2), language: 'json' };
}

/** One attribute value, read by its catalog entry; a key the catalog does not name reads by its shape. */
function readValue(
  record: TraceRecord,
  meta: TraceAttributeMeta | undefined,
  value: unknown,
): TraceReadValue {
  const shape = traceValueShape(meta, value);
  switch (shape.kind) {
    case 'text':
      return readText(meta, shape.value);
    case 'scalar':
      return typeof shape.value === 'boolean'
        ? { kind: 'flag', isOn: shape.value }
        : readNumber(meta, shape.value);
    case 'list':
      return {
        kind: 'list',
        items: shape.value.map((item) => meta?.options?.[item]?.label ?? item),
      };
    case 'fields':
      return {
        kind: 'groups',
        groups: shape.items.map((item) => readEntries(record, item, (key) => shape.fields[key])),
      };
    case 'stored':
      return readStored(record, value);
  }
}

/** Attributes in the order they were recorded, worded by `metaOf`; a key it does not name shows as recorded. */
function readEntries(
  record: TraceRecord,
  attributes: Readonly<Record<string, unknown>>,
  metaOf: (key: string) => TraceAttributeMeta | undefined,
): TraceEntry[] {
  return Object.entries(attributes).map(([key, value]) => {
    const meta = metaOf(key);
    return { key, label: meta?.label ?? key, value: readValue(record, meta, value) };
  });
}

/** A span's own field, read as an attribute of that format. */
function fieldMeta(
  field: TraceOptionMeta,
  format: TraceAttributeMeta['format'],
): TraceAttributeMeta {
  return { ...field, format, group: 'record' };
}

const SPAN_FIELD_META: Readonly<Record<string, TraceAttributeMeta>> = {
  type: { ...fieldMeta(TRACE_FIELDS.type, 'text'), options: TRACE_SPAN_TYPES },
  status: { ...fieldMeta(TRACE_FIELDS.status, 'text'), options: TRACE_STATUS },
  start: fieldMeta(TRACE_FIELDS.start, 'time'),
  traceId: fieldMeta(TRACE_FIELDS.traceId, 'id'),
  spanId: fieldMeta(TRACE_FIELDS.spanId, 'id'),
};

function spanFieldMeta(key: string): TraceAttributeMeta | undefined {
  return Object.hasOwn(SPAN_FIELD_META, key) ? SPAN_FIELD_META[key] : undefined;
}

type AttributeSection = {
  key: TraceAttributeGroup | 'other';
  attributes: Record<string, unknown>;
};

/** A span's attributes by catalog group, in the catalog's order; keys it does not name last. */
function attributeSections(attributes: Readonly<Record<string, unknown>>): AttributeSection[] {
  const byGroup = new Map<TraceAttributeGroup | 'other', Record<string, unknown>>();
  for (const [key, value] of Object.entries(attributes)) {
    const group = traceAttributeMeta(key)?.group ?? 'other';
    byGroup.set(group, { ...byGroup.get(group), [key]: value });
  }
  const order: (TraceAttributeGroup | 'other')[] = [
    ...(Object.keys(TRACE_ATTRIBUTE_GROUPS) as TraceAttributeGroup[]),
    'other',
  ];
  return order.flatMap((key) => {
    const grouped = byGroup.get(key);
    return grouped ? [{ key, attributes: grouped }] : [];
  });
}

/** Entries under a heading. `title` is absent for the attributes that the catalog does not name. */
export type TraceSection = { key: string; title?: string; entries: TraceEntry[] };

/** Something a span recorded while it ran. `offsetMs` is from the span's start. */
export type TraceReadEvent = { label: string; offsetMs: number; entries: TraceEntry[] };

/** All that a span recorded, worded: what it used, then what its details hold. */
export interface TraceSpanRecord {
  usage?: TraceEntry[];
  fields: TraceEntry[];
  sections: TraceSection[];
  events: TraceReadEvent[];
  links: TraceEntry[][];
  /** The record's host resource and request metadata, on the span that roots the record. */
  resource?: TraceEntry[];
  metadata?: TraceEntry[];
}

export function traceSpanRecord(node: TraceNode): TraceSpanRecord {
  const { record, span } = node;
  const sections = attributeSections(span.attributes).map(({ key, attributes }) => ({
    key,
    ...(key !== 'other' && { title: TRACE_ATTRIBUTE_GROUPS[key].label }),
    entries: readEntries(record, attributes, traceAttributeMeta),
  }));
  const usage = sections.find((section) => section.key === 'usage');
  const isRoot = record.spans[0]?.spanId === span.spanId;
  return {
    ...(usage && { usage: usage.entries }),
    fields: readEntries(
      record,
      {
        type: node.meta.type,
        start: span.startTimeUnixNano,
        traceId: span.traceId,
        spanId: span.spanId,
      },
      spanFieldMeta,
    ),
    sections: sections.filter((section) => section !== usage),
    events: span.events.map((event) => ({
      label: traceEventMeta(event.name)?.label ?? event.name,
      offsetMs: nanosToMs(event.timeUnixNano) - node.startMs,
      entries: readEntries(record, event.attributes, (key) =>
        traceEventAttributeMeta(event.name, key),
      ),
    })),
    links: span.links.map((link) =>
      readEntries(
        record,
        { traceId: link.traceId, spanId: link.spanId, ...link.attributes },
        (key) => spanFieldMeta(key) ?? traceAttributeMeta(key),
      ),
    ),
    ...(isRoot &&
      Object.keys(record.resource).length > 0 && {
        resource: readEntries(record, record.resource, traceAttributeMeta),
      }),
    ...(isRoot &&
      record.metadata && {
        metadata: readEntries(record, record.metadata, () => undefined),
      }),
  };
}

/** The span's status message, unless its outcome already says it. */
export function traceStatusMessage(
  node: TraceNode,
  outcome: TraceOutcome | undefined,
): string | undefined {
  const message = node.span.status.message;
  if (!message || message.toLowerCase() === outcome?.label.toLowerCase()) return undefined;
  return message;
}

/** A tool call that a message holds. */
export type TraceToolUse = { kind: 'call'; name: string; input: unknown };
/** A stored value, shown by its shape. */
export type TraceData = { kind: 'data'; value: unknown };

/** One part of a message: its text, a tool call's name and arguments, or what a tool returned. */
export type TraceMessagePart = { kind: 'text'; text: string } | TraceToolUse | TraceData;

/** A message as the model saw it. */
export type TraceMessage = { role: string; parts: TraceMessagePart[] };

/** A tool as the model was offered it. */
export type TraceToolOffer = { name: string; description?: string; parameters?: unknown };

export type TraceMessages = { kind: 'messages'; messages: TraceMessage[] };
export type TraceTexts = { kind: 'texts'; texts: string[] };
export type TraceToolOffers = { kind: 'tools'; tools: TraceToolOffer[] };
export type TracePanelBody =
  | { kind: 'prose'; text: string }
  | TraceData
  | TraceMessages
  | TraceTexts
  | TraceToolOffers;

/** What went in or came out of a span, under its attribute's name. */
export type TracePanel = {
  attribute: string;
  title: string;
  doc?: string;
  /** Starts closed: it is context, not what the reader came for. */
  isFolded: boolean;
  body: TracePanelBody;
};

function parsed(value: unknown): unknown {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
}

function messagePart(part: Record<string, unknown>): TraceMessagePart[] {
  if (part.type === 'text' && typeof part.content === 'string')
    return [{ kind: 'text', text: part.content }];
  if (part.type === 'tool_call')
    return [{ kind: 'call', name: String(part.name ?? ''), input: parsed(part.arguments) }];
  const body = part.response ?? part.result ?? part.content;
  return body === undefined ? [] : [{ kind: 'data', value: parsed(body) }];
}

function panel(attribute: string, body: TracePanelBody, isFolded: boolean = false): TracePanel[] {
  const meta = traceAttributeMeta(attribute);
  return [
    {
      attribute,
      title: meta?.label ?? attribute,
      ...(meta && { doc: meta.doc }),
      isFolded,
      body,
    },
  ];
}

function prosePanel(attribute: string, text: unknown): TracePanel[] {
  return typeof text === 'string' && text ? panel(attribute, { kind: 'prose', text }) : [];
}

function dataPanel(node: TraceNode, attribute: string): TracePanel[] {
  const value = storedValue(node, attribute);
  return value === undefined ? [] : panel(attribute, { kind: 'data', value });
}

function messagesPanel(node: TraceNode, attribute: string, isFolded: boolean): TracePanel[] {
  const value = inlineContent(node.record, node.span.attributes[attribute]);
  const messages = (Array.isArray(value) ? value.filter(isRecord) : []).map((message) => ({
    role: String(message.role ?? ''),
    parts: Array.isArray(message.parts) ? message.parts.filter(isRecord).flatMap(messagePart) : [],
  }));
  return messages.length > 0 ? panel(attribute, { kind: 'messages', messages }, isFolded) : [];
}

/** The system prompt a model call was sent, part by part. */
function systemPanel(node: TraceNode): TracePanel[] {
  const attribute = 'gen_ai.system_instructions';
  const parts = inlineContent(node.record, node.span.attributes[attribute]);
  const texts = (Array.isArray(parts) ? parts.filter(isRecord) : []).flatMap((part) =>
    typeof part.content === 'string' && part.content ? [part.content] : [],
  );
  return texts.length > 0 ? panel(attribute, { kind: 'texts', texts }, true) : [];
}

/** The tools a model call was offered: each one's name, what it does, and what it takes. */
function toolsPanel(node: TraceNode): TracePanel[] {
  const attribute = 'gen_ai.tool.definitions';
  const value = storedValue(node, attribute);
  const tools = (Array.isArray(value) ? value.filter(isRecord) : []).map((tool) => ({
    name: String(tool.name ?? ''),
    ...(typeof tool.description === 'string' && { description: tool.description }),
    ...(tool.parameters !== undefined && { parameters: tool.parameters }),
  }));
  return tools.length > 0 ? panel(attribute, { kind: 'tools', tools }, true) : [];
}

/** A turn's first model call: the one whose system prompt and tools the turn opened with. */
function firstCall(node: TraceNode): TraceNode | undefined {
  for (const child of node.children) {
    if ('gen_ai.system_instructions' in child.span.attributes) return child;
    const found = firstCall(child);
    if (found) return found;
  }
  return undefined;
}

/** What went in and what came out, read the way a person would: text, messages, or a tool's data. */
export function tracePanels(node: TraceNode): TracePanel[] {
  switch (node.meta.type) {
    case 'turn': {
      const call = firstCall(node);
      const input = 'gen_ai.input.messages';
      const output = 'gen_ai.output.messages';
      return [
        ...(call ? [...systemPanel(call), ...toolsPanel(call)] : []),
        ...prosePanel(input, messageText(node, input, 'user')),
        ...prosePanel(output, messageText(node, output, 'assistant')),
      ];
    }
    case 'call':
    case 'response':
      return [
        ...messagesPanel(node, 'gen_ai.output.messages', false),
        ...systemPanel(node),
        ...toolsPanel(node),
        ...messagesPanel(node, 'gen_ai.input.messages', true),
      ];
    case 'tool': {
      const { attributes } = node.span;
      return [
        ...dataPanel(node, 'gen_ai.tool.call.arguments'),
        ...dataPanel(
          node,
          'theorem.tool.data' in attributes ? 'theorem.tool.data' : 'gen_ai.tool.call.result',
        ),
        ...('exception.message' in attributes
          ? prosePanel('exception.message', storedValue(node, 'exception.message'))
          : []),
      ];
    }
    default:
      return [];
  }
}

/** The line under a span's name in the story: words as they are, the tools a call asked for, or that it wrote. */
export type TraceStepLine =
  | { kind: 'words'; words: string[] }
  | { kind: 'requested'; count: number }
  | { kind: 'wrote' };

export function traceStepLine(step: Extract<TraceStep, { kind: 'span' }>): TraceStepLine {
  const { node } = step;
  if (node.meta.type === 'tool')
    return {
      kind: 'words',
      words: toolArguments(node).map(([key, value]) => (key ? `${key}: ${value}` : value)),
    };
  if (!MODEL_CALLS.has(node.meta.type)) return { kind: 'words', words: [node.meta.label] };
  return step.requested > 0 ? { kind: 'requested', count: step.requested } : { kind: 'wrote' };
}

const MODEL_CALLS: ReadonlySet<string> = new Set(['call', 'response']);
/** Most steps the slowest-steps chart ranks. */
const SLOWEST = 5;

/** A turn's model calls, in the order they started. */
export function modelCalls(root: TraceNode): TraceNode[] {
  return traceSpans([root])
    .filter((node) => MODEL_CALLS.has(node.meta.type))
    .sort((a, b) => a.startMs - b.startMs);
}

/** The steps that took longest, longest first. `call` is a model call's place among the turn's, from 1. */
export function slowestSteps(root: TraceNode): { node: TraceNode; call?: number }[] {
  const calls = modelCalls(root);
  return traceSpans(root.children)
    .filter((node) => node.meta.type === 'tool' || MODEL_CALLS.has(node.meta.type))
    .sort((a, b) => b.durationMs - a.durationMs)
    .slice(0, SLOWEST)
    .map((node) => ({
      node,
      ...(node.meta.type !== 'tool' && { call: calls.indexOf(node) + 1 }),
    }));
}

/** Where time goes, in the order a chart stacks it. */
export const TIME_KEYS: readonly (keyof TraceTimeSplit)[] = [
  'model',
  'tools',
  'guardrails',
  'hooks',
  'other',
];

/** One place time went. `share` is of the whole, from 0 to 1. */
export type TraceTimeShare = {
  key: keyof TraceTimeSplit;
  ms: number;
  share: number;
  /** Wide enough to draw: a share under half a percent is not, and the legend still lists it. */
  isDrawn: boolean;
  /** Too thin to round up to one percent. */
  isSliver: boolean;
};

/** Every place time went, however small, over one turn or more: a guardrail's few milliseconds still count. */
export function traceTimeShares(splits: readonly TraceTimeSplit[]): TraceTimeShare[] {
  const sums = TIME_KEYS.map((key) => ({
    key,
    ms: splits.reduce((total, split) => total + split[key], 0),
  }));
  const total = sums.reduce((all, { ms }) => all + ms, 0);
  return sums
    .filter(({ ms }) => ms > 0)
    .map(({ key, ms }) => {
      const share = ms / total;
      return { key, ms, share, isDrawn: share >= 0.005, isSliver: share < 0.01 };
    });
}

/** A chart column's tokens: read fresh, read from cache, written, and their cost when known. */
export type TraceTokens = { fresh: number; cached: number; output: number; cost?: number };

function tokenSplit(usage: {
  input: number | undefined;
  cached: number | undefined;
  output: number | undefined;
  cost: number | undefined;
}): TraceTokens {
  const cached = usage.cached ?? 0;
  return {
    fresh: Math.max(0, (usage.input ?? 0) - cached),
    cached,
    output: usage.output ?? 0,
    ...(usage.cost !== undefined && { cost: usage.cost }),
  };
}

/** The tokens of one model call. */
export function callTokens(node: TraceNode): TraceTokens {
  return tokenSplit({
    input: numberAt(node, 'gen_ai.usage.input_tokens'),
    cached: numberAt(node, 'gen_ai.usage.cache_read.input_tokens'),
    output: numberAt(node, 'gen_ai.usage.output_tokens'),
    cost: traceCost(node),
  });
}

/** The tokens of one turn. */
export function turnTokens({ input, cached, output, cost }: TraceTotals): TraceTokens {
  return tokenSplit({
    input: input?.value,
    cached: cached?.value,
    output: output?.value,
    cost: cost?.value,
  });
}

/** What a token was for: read fresh, read from cache, or written. */
export type TraceTokenKey = 'fresh' | 'cached' | 'output';

/** One kind of token over a whole chart. */
export type TraceTokenPart = { key: TraceTokenKey; value: number };

/** What a tokens chart sums to. `parts` has only the kinds that some column used, in the order they stack. */
export type TraceTokenSums = {
  total: number;
  /** The share of the input read from cache, when any was. */
  cachedShare?: number;
  parts: TraceTokenPart[];
};

export function tokenSums(rows: readonly TraceTokens[]): TraceTokenSums {
  const sum = (key: TraceTokenKey) => rows.reduce((total, row) => total + row[key], 0);
  const parts = (['fresh', 'cached', 'output'] as const).map((key) => ({ key, value: sum(key) }));
  const [fresh, cached] = [sum('fresh'), sum('cached')];
  return {
    total: parts.reduce((total, part) => total + part.value, 0),
    ...(cached > 0 && { cachedShare: cached / (fresh + cached) }),
    parts: parts.filter((part) => part.value > 0),
  };
}

/** What a check is called: the timed check's own name, or else the text it looked at. */
export function checkName(check: TraceGuardrailCheck): string {
  return check.checkLabel ?? check.stageLabel;
}

/** What a check that acted did. A report of a call made after a remote read says so in place of "flagged". */
export type TraceCheckMark = 'blocked' | 'redacted' | 'steered' | 'tainted' | 'noted';

export function checkMark(check: TraceGuardrailCheck): TraceCheckMark {
  if (check.action === 'block') return 'blocked';
  if (check.action === 'redact') return 'redacted';
  const rules = new Set(check.hits.map((hit) => hit.rule));
  if (rules.has(TOOL_RULES.steeredTurn)) return 'steered';
  return rules.has(TOOL_RULES.taintedTurn) ? 'tainted' : 'noted';
}

/** One kind of check that passed: how many ran, and how long they took when timed. */
export type TracePassKind = { name: string; count: number; ms?: number };

/** The checks that acted, and the passes as one entry per kind of check. */
export function sortChecks(checks: readonly TraceGuardrailCheck[]): {
  acted: TraceGuardrailCheck[];
  passed: TracePassKind[];
} {
  const kinds = new Map<string, TracePassKind>();
  for (const check of checks) {
    if (check.action !== 'allow') continue;
    const name = checkName(check);
    const kind = kinds.get(name);
    const ms = check.durationMs === undefined ? kind?.ms : (kind?.ms ?? 0) + check.durationMs;
    kinds.set(name, { name, count: (kind?.count ?? 0) + 1, ...(ms !== undefined && { ms }) });
  }
  return {
    acted: checks.filter((check) => check.action !== 'allow'),
    passed: [...kinds.values()],
  };
}
