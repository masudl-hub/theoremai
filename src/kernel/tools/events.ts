import type { z } from 'zod';
import { throwIfAborted } from '../../guardrails/error.ts';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { assertSafeUrl } from '../../guardrails/network.ts';
import { resolveGuardrailPolicy } from '../../guardrails/policy.ts';
import { NETWORK_RULES } from '../../guardrails/rules.ts';
import type { GuardrailEvent, NetworkGuardrailSpec } from '../../guardrails/types.ts';
import type { SpanHandle } from '../../observability/trace-span.ts';
import { recordToolCheck } from '../engine/tool-trace.ts';
import { type Source, sourceSchema } from '../turn-events.ts';
import type { TurnEvent, TurnEventOf } from '../types.ts';
import { isRecord } from '../util/record.ts';
import type { ToolAccess } from '../vocabulary.ts';
import { accessOfParsed, toolAccessForCall } from './access.ts';
import { fillActivityLabel, type LabelName, toolNameInWords } from './activity-label.ts';
import type { ClientRenderableContent } from './client-renderable.ts';
import { formatToolFailureForModel, formatToolResult } from './model-text.ts';
import { inputForModel } from './model-view.ts';
import type { ToolOperationClaim } from './operation.ts';
import { issuePath, schemaIssueDetails } from './schema-issues.ts';
import type {
  RegisteredTool,
  ToolAccessByInput,
  ToolCallRequest,
  ToolContext,
  ToolFailure,
  ToolLabels,
  ToolPhaseEvent,
} from './types.ts';

export type ToolCallBase = Pick<ToolPhaseEvent, 'name' | 'callId'> & {
  operationId?: string;
  /** The call's failed label, from {@linkcode failedActivity}; absent, a failure names the tool. */
  activityFailed?: string;
  /**
   * What the approval card says the call wants to do, from the tool's `labels.request` filled from
   * the input; absent when the tool has no `request` label or a placeholder has no value.
   */
  request?: string;
  /** What the call made for the person, set once the `reply` guardrails read it. */
  content?: ClientRenderableContent;
  /** What the model is told after the call's result: the number of the item it drew. */
  itemNote?: string;
};

export type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type ToolPhasePatch = DistributiveOmit<ToolPhaseEvent, keyof ToolCallBase | 'at'>;

export function toolEvent(base: ToolCallBase, patch: ToolPhasePatch): TurnEventOf<'tool'> {
  return {
    type: 'tool',
    tool: {
      ...patch,
      name: base.name,
      callId: base.callId,
      ...(base.operationId ? { operationId: base.operationId } : {}),
      at: Date.now(),
    },
  };
}

/**
 * The label a failed call shows: the tool's own, filled from the input the model sent, else the
 * labels' line naming the tool in words.
 */
export function failedActivity(
  name: string,
  profileLabels?: LabelOverrides,
  labels?: ToolLabels,
  input?: unknown,
  labelName?: LabelName,
): string {
  return (
    fillActivityLabel(labels?.activityFailed, { input }, labelName) ??
    labelText('tool.activity_failed', { tool: toolNameInWords(name) }, profileLabels)
  );
}

/** The tool's `request` label filled from the input the model sent; undefined when it has none. */
export function requestOf(
  labels: ToolLabels | undefined,
  input: unknown,
  labelName?: LabelName,
): string | undefined {
  return fillActivityLabel(labels?.request, { input }, labelName);
}

/** `request` as a spreadable field: nothing when the call has none. */
export function requestField(request: string | undefined): { request?: string } {
  return request === undefined ? {} : { request };
}

/** The failed label of the call `base` names. */
export function failedActivityOf(base: ToolCallBase): string {
  return base.activityFailed ?? failedActivity(base.name);
}

/** `readBack` is passed when the call's result guard already wrote the model's text. */
export function failureEvent(
  base: ToolCallBase,
  failure: ToolFailure,
  readBack: string = formatToolResult(formatToolFailureForModel(failure)),
): TurnEventOf<'tool'> {
  return toolEvent(base, {
    phase: 'error',
    failure,
    readBack,
    activityPast: failedActivityOf(base),
  });
}

/** What a call's tool says of it, as its events carry it. */
export type CallFacts = Pick<ToolCallRequest, 'activity' | 'access'>;

function factsOf(
  labels: ToolLabels | undefined,
  access: ToolAccess | undefined,
  input: unknown,
  labelName: LabelName | undefined,
): CallFacts {
  const activity = fillActivityLabel(labels?.activity, { input }, labelName);
  return { ...(activity ? { activity } : {}), ...(access ? { access } : {}) };
}

/**
 * The tool's `activity` label filled from `input` as the model sent it, and the call's access: no
 * access when no tool has the call's name or the tool cannot pick one for this input.
 */
export function callFacts(
  tool: RegisteredTool | undefined,
  input: unknown,
  labelName?: LabelName,
): CallFacts {
  return factsOf(tool?.labels, tool && toolAccessForCall(tool, input), input, labelName);
}

/** The first event of every call. */
export function toolCallRequestEvent(
  base: ToolCallBase,
  args: Record<string, unknown>,
  {
    reasoning,
    stepId,
    stepCallCount,
    renders,
    activity,
    access,
  }: Pick<ToolCallRequest, 'reasoning' | 'stepId' | 'stepCallCount' | 'renders'> & CallFacts = {},
): TurnEventOf<'tool'> {
  return {
    type: 'tool',
    tool: {
      name: base.name,
      callId: base.callId,
      ...(base.operationId ? { operationId: base.operationId } : {}),
      arguments: args,
      ...(activity ? { activity } : {}),
      ...(access ? { access } : {}),
      ...(reasoning?.length ? { reasoning } : {}),
      ...(stepId ? { stepId } : {}),
      ...(stepCallCount ? { stepCallCount } : {}),
      ...(renders ? { renders } : {}),
    },
  };
}

/** What a completed call made for the person; nothing when it made none. */
export function* clientRenderableEvents(
  base: ToolCallBase,
  content: ClientRenderableContent | undefined,
): Generator<TurnEvent> {
  if (!content || Object.keys(content).length === 0) return;
  yield { type: 'client_renderable', callId: base.callId, name: base.name, content };
}

/** Unique: readers join a call's events by it. */
export function newCallId(name: string): string {
  return `call_${name}_${crypto.randomUUID()}`;
}

export function toolCallArguments(safeInput: unknown): Record<string, unknown> {
  if (safeInput === undefined) return {};
  return isRecord(safeInput) ? safeInput : { value: safeInput };
}

export function messageOf(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

function sourcesInvalid(base: ToolCallBase, message: string): TurnEventOf<'tool'> {
  return toolEvent(base, {
    phase: 'warning',
    warning: { code: 'sources_invalid', message, severity: 'warning' },
  });
}

export function* sourceEvents(
  base: ToolCallBase,
  sources: (output: unknown) => Source[],
  output: unknown,
): Generator<TurnEvent> {
  let listed: unknown;
  try {
    listed = sources(output);
  } catch (err) {
    yield sourcesInvalid(base, `sources threw: ${messageOf(err)}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return;
  }
  if (!Array.isArray(listed)) {
    yield sourcesInvalid(base, 'sources must return an array'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    return;
  }
  const cited: Source[] = [];
  const invalid: string[] = [];
  listed.forEach((entry: unknown, index) => {
    const parsed = sourceSchema.safeParse(entry);
    if (parsed.success) cited.push(parsed.data);
    else
      invalid.push(
        `[${String(index)}] ${parsed.error.issues.map((i) => `${issuePath(i.path) || 'source'}: ${i.message}`).join('; ')}`,
      );
  });
  if (invalid.length > 0) {
    yield sourcesInvalid(base, `sources not cited: ${invalid.join(' | ')}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (cited.length > 0) yield { type: 'citation', sources: cited, callId: base.callId };
}

export type DispatchedTool = {
  labels?: ToolLabels;
  access: ToolAccess | ToolAccessByInput<unknown>;
  inputSchema?: Record<string, unknown>;
};

function toolRunningEvent(
  tool: DispatchedTool,
  rawInput: unknown,
  ctx: ToolContext,
  base: ToolCallBase,
): TurnEvent {
  const edited = ctx.resume?.edited;
  return toolEvent(base, {
    phase: 'running',
    ...(edited
      ? {
          edited: {
            from: edited.from,
            to: toolCallArguments(inputForModel(tool.inputSchema ?? {}, rawInput)),
          },
        }
      : {}),
    ...factsOf(tool.labels, accessOfParsed(tool, rawInput), rawInput, ctx.labelName),
  });
}

/** A call's claim, taken once at the hand-off: right before the destination is asked. */
export class HandOff {
  private taken?: Promise<ToolOperationClaim | undefined>;
  private failed?: { error: unknown };

  constructor(private begin?: () => Promise<ToolOperationClaim | undefined>) {}

  claim(): Promise<ToolOperationClaim | undefined> {
    this.taken ??= (this.begin?.() ?? Promise.resolve(undefined)).catch((error: unknown) => {
      this.failed = { error };
      throw error;
    });
    return this.taken;
  }

  /** The claim's own failure is the coordinator's, so no tool catch may turn it into a tool failure. */
  rethrowClaimFailure(): void {
    if (this.failed) throw this.failed.error;
  }
}

export async function* dispatchToolBody(
  tool: DispatchedTool,
  input: unknown,
  ctx: ToolContext,
  base: ToolCallBase,
  beginBody?: (preparedInput: unknown) => Promise<ToolOperationClaim | undefined>,
): AsyncGenerator<TurnEvent, HandOff> {
  throwIfAborted(ctx.signal);
  yield toolRunningEvent(tool, input, ctx, base);
  return new HandOff(beginBody && (() => beginBody(input)));
}

export function startToolExecution<T>(
  tool: { input: z.ZodType<T> },
  rawInput: unknown,
  ctx: ToolContext,
): { ok: true; data: T } | { ok: false; failure: ToolFailure } {
  throwIfAborted(ctx.signal);
  const parsed = tool.input.safeParse(rawInput);
  if (!parsed.success) {
    return {
      ok: false,
      failure: {
        code: 'invalid_input',
        kind: 'bad_response',
        message: labelText('tool.input_invalid', {}, ctx.profile.labels),
        details: schemaIssueDetails(parsed.error.issues),
      },
    };
  }
  return { ok: true, data: parsed.data };
}

export function networkBlockedEvent(): GuardrailEvent {
  return {
    stage: 'network',
    trust: 'untrusted',
    action: 'block',
    hits: [{ rule: NETWORK_RULES.blocked, severity: 'high' }],
  };
}

export function* networkBlocked(
  err: unknown,
  guardrail: GuardrailEvent = networkBlockedEvent(),
): Generator<TurnEvent, ToolFailure> {
  yield { type: 'guardrail', guardrail };
  return { code: 'network_blocked', kind: 'blocked', message: messageOf(err) };
}

/**
 * Shared by HTTP and MCP so they cannot diverge on what SSRF enforcement means.
 * The check's time goes on the tool's span, when the call is traced.
 */
export function* guardToolTarget(
  url: string,
  ctx: ToolContext,
  span?: SpanHandle,
): Generator<TurnEvent, { ok: true; url: URL } | { ok: false; failure: ToolFailure }> {
  const start = performance.now();
  try {
    const safe = assertSafeUrl(url, toolNetworkPolicy(ctx));
    recordToolCheck(span, 'network', performance.now() - start, undefined);
    return { ok: true, url: safe };
  } catch (err) {
    const blocked = networkBlockedEvent();
    recordToolCheck(span, 'network', performance.now() - start, blocked);
    return { ok: false, failure: yield* networkBlocked(err, blocked) };
  }
}

/** The checks a guarded request runs on its way, timed together: each hop's address, and its lookup. */
export interface RequestChecks {
  /** Pass as `fetchGuarded`'s `onCheck`. */
  onCheck: (ms: number) => void;
  /** Records the checks once, when any ran, with the block they raised. */
  record: (blocked?: GuardrailEvent) => void;
}

export function requestChecks(span: SpanHandle | undefined): RequestChecks {
  let ms = 0;
  let ran = false;
  let recorded = false;
  return {
    onCheck: (took) => {
      ms += took;
      ran = true;
    },
    record: (blocked) => {
      if (recorded || !ran) return;
      recorded = true;
      recordToolCheck(span, 'network_request', ms, blocked);
    },
  };
}

export function toolNetworkPolicy(ctx: ToolContext): NetworkGuardrailSpec | undefined {
  return resolveGuardrailPolicy(ctx.profile.guardrails).network;
}
