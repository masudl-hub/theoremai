import { z } from 'zod';
import { type ErrorKind, TheoremError } from '../../guardrails/error.ts';
import { errorKindSchema, guardrailHit, provenance } from '../../guardrails/event-schemas.ts';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { type JsonObject, type JsonValue, jsonObjectSchema, jsonValueSchema } from '../json.ts';
import type { InjectUnit, ToolCallListRequest } from '../stages.ts';
import type { GateReference, Source, TurnEventOf } from '../turn-events.ts';
import {
  interactionPartSchema,
  sourceSchema,
  TURN_EVENT_SCHEMAS,
  toolOutputPartRecord,
  turnHistoryMessageSchema,
} from '../turn-events.ts';
import { userPartSchema } from '../user-parts.ts';
import { MEDIA_INPUT_KIND_VALUES, type MediaInputKind } from '../vocabulary.ts';
import type { ClientRenderableContent } from './client-renderable.ts';
import type { ModelToolResult, PageAnswer, ToolFailure } from './types.ts';

export type TerminalToolEvent = TurnEventOf<'tool'> & {
  tool: Extract<TurnEventOf<'tool'>['tool'], { phase: 'complete' | 'error' }>;
};

export interface SavedToolInvocation {
  /** What the call was accepted with: its `input`, before preparation. */
  accepted: JsonObject;
  preparedInput: JsonValue;
}

export const savedToolInvocationSchema: z.ZodType<SavedToolInvocation> = z.strictObject({
  accepted: jsonObjectSchema,
  preparedInput: jsonValueSchema,
});

export interface ToolOperationIdentity extends GateReference {
  profileId: string;
  toolId: string;
  invocationHash: string;
  invocation?: SavedToolInvocation;
}

export interface ToolOperationClaim extends ToolOperationIdentity {
  claimToken: string;
}

export interface PageToolDispatch {
  grantId: string;
  result: Promise<PageAnswer>;
}

export interface PageToolExecution {
  dispatch(claim: ToolOperationClaim, signal?: AbortSignal): Promise<PageToolDispatch>;
}

export type BackgroundToolEvent = TurnEventOf<'tool'> & {
  tool: Extract<TurnEventOf<'tool'>['tool'], { phase: 'background' }>;
};

/** What the model reads when a call goes on after its turn. */
export interface ToolOperationReply {
  event: BackgroundToolEvent;
  replay: {
    modelResult: ModelToolResult;
    /** The tool lists the call's `pre_tool` asked for before the turn went on. */
    toolLists?: ToolCallListRequest[];
  };
}

export interface ToolOperationOutcome {
  event: TerminalToolEvent;
  effects: 'not_started' | 'completed' | 'unknown';
  /** What the call's own `citation` events cited, so an end read later cites it too. */
  sources?: Source[];
  /** What the completed call made for the person (`clientRenderable`), so a replay shows it too. */
  content?: ClientRenderableContent;
  replay: {
    modelResult?: ModelToolResult;
    outputRaw?: unknown;
    failure?: ToolFailure;
    awaiting?: boolean;
    denied?: true;
    callNotStarted?: boolean;
    aborted?: boolean | { reason?: string };
    pendingInject?: InjectUnit[];
    ended?: true;
    /** The tool lists the call's stages asked for while its turn read them, in order. */
    toolLists?: ToolCallListRequest[];
  };
}

export type ToolOperationUncertainty =
  | 'execution_interrupted'
  | 'settlement_write_failed'
  | 'worker_lost';

export type BeginToolOperationResult =
  | { kind: 'acquired'; claimToken: string }
  | { kind: 'settled'; outcome: ToolOperationOutcome }
  | { kind: 'background'; reply: ToolOperationReply }
  | { kind: 'running' }
  | { kind: 'uncertain' };

export interface ToolExecutionCoordinator {
  /**
   * The most bytes, as UTF-8 JSON, it keeps for one outcome. Unset, it keeps any size. The kernel
   * settles a larger result as the call's `result_too_large` failure, so a call that ran is never
   * left unresolved by its size.
   */
  readonly maxOutcomeBytes?: number;
  lookup(
    operation: ToolOperationIdentity,
  ): Promise<Exclude<BeginToolOperationResult, { kind: 'acquired' }> | undefined>;
  begin(operation: ToolOperationIdentity): Promise<BeginToolOperationResult>;
  /**
   * Keeps the reply the model reads for a call that goes on after its turn. The claim stays held
   * for `settle` or `markUncertain`. A coordinator without it cannot take a background service.
   */
  detach?(claim: ToolOperationClaim, reply: ToolOperationReply): Promise<void>;
  settle(claim: ToolOperationClaim, outcome: ToolOperationOutcome): Promise<void>;
  settleNotStarted(operation: ToolOperationIdentity, outcome: ToolOperationOutcome): Promise<void>;
  markUncertain(claim: ToolOperationClaim, reason: ToolOperationUncertainty): Promise<void>;
}

/** A coordinator, a page dispatch or the kernel broke the tool-operation contract. */
export function operationBroken(reason: string): TheoremError {
  return new TheoremError('internal', reason);
}

/** The user reads that the action is unresolved; the builder reads why, under the kind of what happened. */
export function unresolvedOperation(
  kind: ErrorKind,
  reason: string,
  cause?: unknown,
): TheoremError {
  return new TheoremError(kind, reason, { copy: { key: 'tool.execution_uncertain' }, cause });
}

/** The host asked to run an operation that is still running or uncertain, so the host settles it first. */
export function heldOperation(state: 'running' | 'uncertain'): TheoremError {
  return unresolvedOperation(
    'conflict',
    `The tool operation is ${state}, so it does not run again until the host settles it`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

export async function toolInvocationHash(value: unknown): Promise<string> {
  const ordered = (item: unknown): unknown => {
    if (Array.isArray(item)) return item.map(ordered);
    if (item && typeof item === 'object') {
      return Object.fromEntries(
        Object.entries(item)
          .filter(([, entry]) => entry !== undefined)
          .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
          .map(([key, entry]) => [key, ordered(entry)]),
      );
    }
    return item;
  };
  const data = jsonValueSchema.parse(ordered(operationWireValue(value)));
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(JSON.stringify(data)),
  );
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

const terminalSchema = TURN_EVENT_SCHEMAS.tool.transform((event, ctx) => {
  if (event.tool.phase === 'complete' || event.tool.phase === 'error') {
    return { ...event, tool: event.tool };
  }
  ctx.addIssue({ code: 'custom' });
  return z.NEVER;
});

const modelResultSchema = z.strictObject({
  finding: z.string(),
  data: jsonValueSchema.optional(),
  parts: z.array(interactionPartSchema).optional(),
  media: z.array(toolOutputPartRecord).optional(),
  hidden: z.literal(true).optional(),
  modelText: z.string().optional(),
  provenance: provenance.optional(),
  suspicious: z.array(guardrailHit).optional(),
});

const backgroundSchema = TURN_EVENT_SCHEMAS.tool.transform((event, ctx) => {
  if (event.tool.phase === 'background') return { ...event, tool: event.tool };
  ctx.addIssue({ code: 'custom' });
  return z.NEVER;
});

const toolListsSchema = z
  .array(
    z.strictObject({
      stage: z.enum(['pre_tool', 'post_tool']),
      promote: z.array(z.string()).optional(),
      demote: z.array(z.string()).optional(),
    }),
  )
  .optional();

export const toolOperationReplySchema: z.ZodType<ToolOperationReply> = z.strictObject({
  event: backgroundSchema,
  replay: z.strictObject({ modelResult: modelResultSchema, toolLists: toolListsSchema }),
});

export const toolOperationOutcomeSchema: z.ZodType<ToolOperationOutcome> = z.strictObject({
  event: terminalSchema,
  effects: z.enum(['not_started', 'completed', 'unknown']),
  sources: z.array(sourceSchema).optional(),
  content: jsonObjectSchema.optional(),
  replay: z.strictObject({
    modelResult: modelResultSchema.optional(),
    outputRaw: jsonValueSchema.optional(),
    failure: z
      .strictObject({
        code: z.string(),
        kind: errorKindSchema,
        message: z.string(),
        error: z.string().optional(),
        details: jsonValueSchema.optional(),
      })
      .optional(),
    awaiting: z.boolean().optional(),
    denied: z.literal(true).optional(),
    callNotStarted: z.boolean().optional(),
    aborted: z.union([z.boolean(), z.strictObject({ reason: z.string().optional() })]).optional(),
    pendingInject: z
      .array(
        z.strictObject({
          id: z.string().optional(),
          messages: z.array(turnHistoryMessageSchema),
          host: jsonObjectSchema.optional(),
          userParts: z.array(userPartSchema).optional(),
          released: z.number().int().nonnegative().optional(),
        }),
      )
      .optional(),
    ended: z.literal(true).optional(),
    toolLists: toolListsSchema,
  }),
});

const KEPT_KIND_WORDS: Record<MediaInputKind, string> = {
  image: 'picture',
  audio: 'sound',
  video: 'video',
  document: 'file',
};

/**
 * The outcome as a tool with `keepsMedia: false` saves it: every media part that carries bytes,
 * wherever it sits (the event, the model's result, the raw output), becomes a text part saying it
 * was not kept and to call the tool again. A reference (`uri`) is kept: it holds no bytes.
 */
export function withoutMediaBytes(
  outcome: ToolOperationOutcome,
  labels?: LabelOverrides,
): ToolOperationOutcome {
  const tool = outcome.event.tool.name;
  const strip = (value: JsonValue): JsonValue => {
    if (Array.isArray(value)) return value.map(strip);
    if (value === null || typeof value !== 'object') return value;
    const kind = mediaBytesKind(value);
    if (kind) {
      return {
        type: 'text',
        text: labelText('tool.media_not_kept', { kind: KEPT_KIND_WORDS[kind], tool }, labels),
      };
    }
    return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, strip(item)]));
  };
  return toolOperationOutcomeSchema.parse(strip(operationWireValue(outcome)));
}

function mediaBytesKind(value: { [key: string]: JsonValue }): MediaInputKind | undefined {
  const { type, mimeType, data } = value;
  if (typeof mimeType !== 'string' || typeof data !== 'string') return undefined;
  return MEDIA_INPUT_KIND_VALUES.find((kind) => kind === type);
}

export function operationWireValue(value: unknown): JsonValue {
  const ancestors = new Set<object>();
  const normalize = (item: unknown): unknown => {
    if (!item || typeof item !== 'object') return item;
    if (ancestors.has(item)) throw operationBroken('Tool operation value has a cycle'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    const prototype = Object.getPrototypeOf(item);
    if (!Array.isArray(item) && prototype !== Object.prototype && prototype !== null) {
      throw operationBroken('Tool operation value holds an object that is not plain data'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    if (Object.hasOwn(item, '__proto__')) {
      throw operationBroken('Tool operation value has an own __proto__ key'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    ancestors.add(item);
    try {
      if (Array.isArray(item)) return item.map(normalize);
      const entries = Object.entries(Object.getOwnPropertyDescriptors(item));
      const accessor = entries.find(([, descriptor]) => descriptor.get || descriptor.set);
      if (accessor) {
        throw operationBroken(`Tool operation value has a getter or setter at '${accessor[0]}'`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      }
      return Object.fromEntries(
        entries
          .filter(([, descriptor]) => descriptor.enumerable && descriptor.value !== undefined)
          .map(([key, descriptor]) => [key, normalize(descriptor.value)]),
      );
    } finally {
      ancestors.delete(item);
    }
  };
  return jsonValueSchema.parse(normalize(value));
}
