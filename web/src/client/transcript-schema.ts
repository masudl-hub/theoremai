/**
 * The transcript's blocks as the wire carries them: the host stores them, and
 * the browser reads the host's conversation back through this schema.
 *
 * @module
 */

import {
  askResponseSchema,
  MEDIA_INPUT_KIND_VALUES,
  reasoningPartSchema,
  TOOL_ACCESS,
  type ToolFailure,
  TURN_STOP_KINDS,
  type TurnEvent,
  type TurnStop,
  turnEventSchema,
  userPartSchema,
  z,
} from '@theoremjs/agents';
import { guardrailEventSchema } from '@theoremjs/agents/guardrails';
import type { TranscriptBlock } from '@theoremjs/agents/interface';
import { type Equals, jsonObjectSchema } from '@theoremjs/agents/kernel';

// why: The block shapes' event parts have one schema, the turn event's; a probe event reuses it.
function eventPart<T>(probe: (value: unknown) => unknown) {
  return z.custom<T>((value) => turnEventSchema.safeParse(probe(value)).success);
}

type ToolCall = Extract<TranscriptBlock, { kind: 'tool' }>['tool'];
type ToolCallState = NonNullable<ToolCall['state']>;
const TOOL_CALL_STATE_PHASES = [
  'running',
  'gate',
  'background',
  'complete',
  'error',
  'cancel',
] as const satisfies readonly ToolCallState['phase'][];
type ToolCallHostState = Extract<ToolCallState, { setBy: 'host' }>;
const hostSet = {
  name: z.string(),
  callId: z.string(),
  at: z.number(),
  setBy: z.literal('host'),
  readBack: z.string().optional(),
};
/** What a host found of a saved call from its own records: no kernel event either. */
const toolCallHostState = z.discriminatedUnion('phase', [
  z.object({ ...hostSet, phase: z.literal('background') }),
  z.object({
    ...hostSet,
    phase: z.literal('complete'),
    output: z.unknown(),
    activityPast: z.string().optional(),
  }),
  z.object({
    ...hostSet,
    phase: z.literal('error'),
    failure: eventPart<ToolFailure>((failure) => ({
      type: 'tool',
      tool: { name: '', callId: '', at: 0, phase: 'error', failure },
    })),
    activityPast: z.string().optional(),
  }),
]);
true satisfies Equals<z.infer<typeof toolCallHostState>, ToolCallHostState>;
const toolCallState = z.custom<ToolCallState>((value) => {
  if (toolCallHostState.safeParse(value).success) return true;
  const parsed = turnEventSchema.safeParse({ type: 'tool', tool: value });
  if (!parsed.success || parsed.data.type !== 'tool' || !('phase' in parsed.data.tool)) {
    return false;
  }
  const { phase } = parsed.data.tool;
  return TOOL_CALL_STATE_PHASES.some((statePhase) => statePhase === phase);
});

const argumentsRecord = z.record(z.string(), z.unknown());
const toolCall = z.object({
  operationId: z.string().optional(),
  name: z.string(),
  callId: z.string(),
  arguments: argumentsRecord,
  draft: z.string().optional(),
  reasoning: z.array(reasoningPartSchema).optional(),
  stepId: z.string().optional(),
  renders: z
    .object({ number: z.number().int().min(1), replaces: z.string().min(1).optional() })
    .optional(),
  edited: z.object({ from: argumentsRecord, to: argumentsRecord }).optional(),
  activity: z.string().optional(),
  activityPast: z.string().optional(),
  access: z.enum(TOOL_ACCESS).optional(),
  outputDraft: z.string().optional(),
  state: toolCallState.optional(),
  startedAt: z.number().optional(),
  endedAt: z.number().optional(),
  detached: z.object({ at: z.number(), readBack: z.string().optional() }).optional(),
  get steps() {
    return z.array(toolCall).optional();
  },
  signedIn: z.object({ service: z.string(), slot: z.string(), at: z.number() }).optional(),
});
true satisfies Equals<z.infer<typeof toolCall>, ToolCall>;

const turnStop = z.object({ kind: z.enum(TURN_STOP_KINDS), native: z.string().optional() });
true satisfies Equals<z.infer<typeof turnStop>, TurnStop>;

const blockId = { id: z.string(), host: jsonObjectSchema.optional() };
const userBlock = { ...blockId, messageId: z.string().optional() };
const transcriptBlock = z.discriminatedUnion('kind', [
  z.object({
    ...userBlock,
    kind: z.literal('user-text'),
    text: z.string(),
    parts: z.array(userPartSchema).optional(),
    answers: askResponseSchema.optional(),
  }),
  z.object({
    ...userBlock,
    kind: z.enum(['user-attachment', 'user-voice']),
    name: z.string(),
    mimeType: z.string(),
    sizeBytes: z.number(),
    data: z.string().optional(),
    uri: z.string().optional(),
    type: z.enum(MEDIA_INPUT_KIND_VALUES).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({ ...blockId, kind: z.literal('thought'), text: z.string() }),
  z.object({ ...blockId, kind: z.literal('text'), text: z.string() }),
  z.object({ ...blockId, kind: z.literal('tool'), tool: toolCall }),
  z.object({ ...blockId, kind: z.literal('tool-end'), tool: toolCall }),
  z.object({
    ...blockId,
    kind: z.literal('client-renderable'),
    name: z.string(),
    callId: z.string(),
    content: z.record(z.string(), z.unknown()).optional(),
    draft: z.record(z.string(), z.string()).optional(),
  }),
  z.object({
    ...blockId,
    kind: z.literal('structured'),
    value: z.unknown(),
    draft: z.string().optional(),
  }),
  z.object({
    ...blockId,
    kind: z.literal('media'),
    mimeType: z.string(),
    data: z.string().optional(),
    uri: z.string().optional(),
    type: z.enum(MEDIA_INPUT_KIND_VALUES).optional(),
    fromTool: z.literal(true).optional(),
    sent: z.literal(true).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  }),
  z.object({
    ...blockId,
    kind: z.literal('grounding'),
    grounding: eventPart<Extract<TurnEvent, { type: 'grounding' }>['grounding']>((grounding) => ({
      type: 'grounding',
      grounding,
    })),
  }),
  z.object({
    ...blockId,
    kind: z.literal('citation'),
    sources: eventPart<Extract<TurnEvent, { type: 'citation' }>['sources']>((sources) => ({
      type: 'citation',
      sources,
    })),
    callId: z.string().optional(),
  }),
  z.object({
    ...blockId,
    kind: z.literal('evidence'),
    evidence: eventPart<Extract<TurnEvent, { type: 'evidence' }>['evidence']>((evidence) => ({
      type: 'evidence',
      evidence,
    })),
  }),
  z.object({ ...blockId, kind: z.literal('guardrail'), guardrail: guardrailEventSchema }),
  z.object({
    ...blockId,
    kind: z.literal('late-results'),
    text: z.string(),
    operationIds: z.array(z.string()),
    inReply: z.boolean(),
  }),
  z.object({ ...blockId, kind: z.literal('resumed'), message: z.string() }),
  z.object({ ...blockId, kind: z.literal('error'), message: z.string() }),
  z.object({
    ...blockId,
    kind: z.literal('turn-done'),
    stop: turnStop.optional(),
    tokens: eventPart<Extract<TurnEvent, { type: 'tokens' }>['tokens']>((tokens) => ({
      type: 'tokens',
      tokens,
    })).optional(),
    interactionId: z.string().optional(),
    compaction: z.boolean().optional(),
    workedMs: z.number().optional(),
    endedAt: z.number().optional(),
  }),
]);
true satisfies Equals<z.infer<typeof transcriptBlock>, TranscriptBlock>;
/** One transcript block, as a host stores it and the browser reads it back. */
export const transcriptBlockSchema: z.ZodType<TranscriptBlock> = transcriptBlock;

/** The block without the app's own values: a page cannot state them. */
export function withoutHost(block: TranscriptBlock): TranscriptBlock {
  const { host: _host, ...rest } = block;
  return rest;
}

/** A block as a page's request states it: `host` is the app's to set, so it is dropped. */
export const pageBlockSchema = transcriptBlockSchema.transform(withoutHost);
