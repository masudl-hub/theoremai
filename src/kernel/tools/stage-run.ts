import type { z } from 'zod';
import type { DetectScope } from '../../guardrails/detect-at.ts';
import { throwIfAborted } from '../../guardrails/error.ts';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { resolveGuardrailPolicy } from '../../guardrails/policy.ts';
import type { ReplyBoundary } from '../../guardrails/progressive-yield.ts';
import { checkTaintGate, toolCallEvent } from '../../guardrails/tool-result.ts';
import type { Provenance, TaintVerdict, TurnTaint } from '../../guardrails/types.ts';
import type { SpanHandle } from '../../observability/trace-span.ts';
import { recordToolCheck } from '../engine/tool-trace.ts';
import { hookCrashFailure, hookFailed } from '../hook-failure.ts';
import { jsonObjectSchema } from '../json.ts';
import { profileTakesHostContext } from '../registry/ingress.ts';
import {
  type InjectUnit,
  type PostToolReached,
  runStage,
  type StageCallBag,
  type StageFailureRewrite,
  type StageHandler,
  type StageResult,
  type StepCall,
  stageEventFields,
  type ToolCallStage,
  type ToolListOutcome,
  type ToolListRequest,
  toolListEvents,
} from '../stages.ts';
import type { Profile, TurnEvent, TurnHistoryMessage, TurnTokens } from '../types.ts';
import type { ToolAccess } from '../vocabulary.ts';
import { decidedAccess, isStrongerAccess } from './access.ts';
import { splitCallOrder, stepCallIds } from './call-order.ts';
import { type ToolCallBase, toolEvent } from './events.ts';
import { inputForModel } from './model-view.ts';
import { operationWireValue } from './operation.ts';
import { type GateDetails, gateDetails, isGateResumeGranted } from './permission.ts';
import { plainToolInput } from './schema.ts';
import { schemaIssueDetails } from './schema-issues.ts';
import type { SteerQueue } from './steer.ts';
import type { ToolAccessByInput, ToolContext, ToolFailure, ToolGate, ToolLabels } from './types.ts';

/** How a call's wait for other calls in its step ended: they settled, or the wait cannot end. */
export type StepWaitOutcome =
  | { ok: true }
  | { ok: false; reason: 'unknown' | 'cycle'; callIds: string[] };

/** Holds `callId` until the calls it names have settled. */
export type StepWait = (callId: string, waitFor: readonly string[]) => Promise<StepWaitOutcome>;

export interface ToolStageSupport {
  /** In order: request `onStage`, then turn/session ambient. */
  handlers: StageHandler[];
  /** Its guardrails sanitize injects and its inject gate applies. */
  profile: Profile;
  step: number;
  history: () => readonly TurnHistoryMessage[];
  injectAllowed: boolean;
  injectWouldExceedMaxSteps?: boolean;
  /** True on a text turn's tool step: `post_tool` may `end` the turn. */
  endAllowed?: boolean;
  host?: unknown;
  signal?: AbortSignal;
  span?: SpanHandle;
  /** The step's calls, shown to `pre_tool`. Unset outside a turn's step. */
  stepCalls?: readonly StepCall[];
  /** Holds a call for the calls its `pre_tool` `waitFor` names. Unset outside a turn's step. */
  wait?: StepWait;
  /** The host sees a handler's drafts: `outputs.streaming.mode` `sse`. Unset outside a turn's step. */
  drafts?: boolean;
  /** How what a call makes for the person is read: as the turn's reply is. Unset outside a turn. */
  reply?: { boundary: ReplyBoundary; scope: DetectScope };
  /** Told when the body has ended, before `post_tool` reads it. */
  bodyEnded?: () => void;
  /** Told what an agent tool's turn has spent so far. */
  spent?: (tokens: TurnTokens) => void;
  /** A detached agent call's steers, which its agent's own turn reads. */
  steers?: SteerQueue;
  /**
   * Changes the model's tool list as a handler asked, from its next step. Unset where no turn reads
   * the list again: a call past its reply.
   */
  changeTools?: (stage: ToolCallStage, request: ToolListRequest) => ToolListOutcome;
}

/** Changes the tool list as the call's handlers asked, and reports it before the call goes on. */
export function* applyToolLists(
  stages: Pick<ToolStageSupport, 'changeTools'>,
  stage: ToolCallStage,
  request: ToolListRequest,
  call: { callId: string; toolName: string },
): Generator<TurnEvent> {
  if (!stages.changeTools || !(request.promote || request.demote)) return;
  yield* toolListEvents(stage, stages.changeTools(stage, request), call);
}

function defaultToolStageSupport(ctx: ToolContext): ToolStageSupport {
  return {
    handlers: [],
    profile: ctx.profile,
    step: ctx.turn?.step ?? 1,
    history: () => [],
    injectAllowed: false,
    host: ctx.host,
    signal: ctx.signal,
  };
}

export type PreBodyOutcome =
  | { ok: true; input: unknown }
  | { ok: false; kind: 'aborted'; aborted: true | { reason?: string } }
  | { ok: false; kind: 'gated'; gate: ToolGate; input?: unknown }
  | {
      ok: false;
      kind: 'failed';
      failure: ToolFailure;
      /** The host refused the call (`deny`), rather than it failing. */
      denied?: true;
    };

export type PostToolStageOutcome = {
  abort?: boolean | { reason?: string };
  /** The caller lands these after recording the tool result. */
  inject: InjectUnit[];
  deny?: { code: string; message: string; details?: Record<string, unknown> };
  /** `output`: the caller validates and projects it again. `message` and `details`: the caller fails the call with them. */
  mutate?: { output: unknown } | StageFailureRewrite;
  labelFailed?: true;
  /** The turn ends once the step's calls settle. */
  end?: true;
};

/** What a resume already granted, so `pre_tool` asks it no second time. */
function resumeApproval(resume: ToolContext['resume']) {
  const granted = isGateResumeGranted(resume);
  // why: Permission and sign-in gates come before `pre_tool`, so granting one answers nothing it asked.
  const confirmed = granted && resume?.gateKind !== 'permission' && resume?.gateKind !== 'auth';
  return {
    confirmed,
    // why: An approval skips the tool's own check it already passed — unless the user edited the arguments.
    approvedAsIs: confirmed && resume?.edited === undefined,
    approved: granted && resume?.gateKind !== 'auth',
  };
}

function invalidAfterMutate(error: z.ZodError, ctx: ToolContext): PreBodyOutcome {
  return {
    ok: false,
    kind: 'failed',
    failure: {
      code: 'invalid_input',
      kind: 'bad_response',
      message: labelText('tool.input_invalid_after_mutate', {}, ctx.profile.labels),
      details: schemaIssueDetails(error.issues),
    },
  };
}

/** The tool a call's checks before its body read. */
export type PreToolPipelineTool = {
  name: string;
  input: { safeParse: (value: unknown) => z.ZodSafeParseResult<unknown> };
  type: 'function' | 'http' | 'mcp';
  inputSchema?: Record<string, unknown>;
  access: ToolAccess | ToolAccessByInput<unknown>;
  labels?: ToolLabels;
  after?: boolean;
  preTool?: (
    input: never,
    ctx: ToolContext,
  ) => StageResult | undefined | Promise<StageResult | undefined>;
};

/** Tool `preTool` → host `pre_tool` → mutate re-parse → taint again → wait for the step's calls. */
export async function* runPreToolPipeline(args: {
  tool: PreToolPipelineTool;
  input: unknown;
  ctx: ToolContext;
  base: ToolCallBase;
  stages?: ToolStageSupport;
}): AsyncGenerator<TurnEvent, PreBodyOutcome> {
  const { tool, ctx, base, stages } = args;
  const { input, names } = splitCallOrder(tool, args.input);
  // why: A resumed call's step has ended, so every call it waited for has settled.
  const after = ctx.resume ? [] : stepCallIds(names, base.callId, stages?.stepCalls);
  const { confirmed, approved, approvedAsIs } = resumeApproval(ctx.resume);
  const own = approvedAsIs
    ? { ok: true as const, result: undefined }
    : yield* runToolPreTool(tool, input, ctx, base, stages);
  if (!own.ok) return own.outcome;
  const toolPreTool = own.result;
  if (!stages && toolPreTool === undefined && after.length === 0) {
    return { ok: true, input };
  }
  const pre = yield* runPreToolStages({
    stages: stages ?? defaultToolStageSupport(ctx),
    toolName: tool.name,
    callId: base.callId,
    input,
    toolPreTool,
    details: gateDetails(tool, input, ctx.labelName),
    confirmed,
    approved,
    taint: ctx.turn?.taint,
  });
  if (!pre.ok) return pre.kind === 'gated' ? yield* stopAtGate(tool, pre, ctx, base) : pre;
  const reparsed = pre.mutated ? tool.input.safeParse(plainToolInput(pre.input)) : undefined;
  if (reparsed && !reparsed.success) return invalidAfterMutate(reparsed.error, ctx);
  if (reparsed) {
    const held = yield* taintAfterEdit({
      tool,
      before: input,
      after: reparsed.data,
      ctx,
      base,
      stages,
    });
    if (held) return held;
  }
  const waitFailure = await waitForStepCalls(
    stages,
    base.callId,
    tool.name,
    [...(pre.waitFor ?? []), ...after],
    ctx.profile.labels,
    names,
  );
  if (waitFailure) return { ok: false, kind: 'failed', failure: waitFailure };
  return { ok: true, input: reparsed ? reparsed.data : pre.input };
}

/** The tool's own `preTool`: what it returned, or the failure its crash makes of the call. */
async function* runToolPreTool(
  tool: PreToolPipelineTool,
  input: unknown,
  ctx: ToolContext,
  base: ToolCallBase,
  stages: ToolStageSupport | undefined,
): AsyncGenerator<
  TurnEvent,
  { ok: true; result: StageResult | undefined } | { ok: false; outcome: PreBodyOutcome }
> {
  if (!tool.preTool) return { ok: true, result: undefined };
  try {
    return { ok: true, result: (await tool.preTool(input as never, ctx)) ?? undefined };
  } catch (err) {
    throwIfAborted(ctx.signal);
    yield hookFailed('tools.preTool', err, { callId: base.callId, span: stages?.span });
    return {
      ok: false,
      outcome: { ok: false, kind: 'failed', failure: hookCrashFailure(err, ctx.profile.labels) },
    };
  }
}

/**
 * A call `pre_tool` gated stops at its gate. When `pre_tool` edited the input, the gate shows the
 * edited call, and the call fails if the edit no longer fits the tool's input.
 */
async function* stopAtGate(
  tool: PreToolPipelineTool,
  pre: Extract<PreBodyOutcome, { kind: 'gated' }>,
  ctx: ToolContext,
  base: ToolCallBase,
): AsyncGenerator<TurnEvent, PreBodyOutcome> {
  if ('input' in pre) {
    const candidate = pre.input;
    const parsed = tool.input.safeParse(plainToolInput(candidate));
    if (!parsed.success) return invalidAfterMutate(parsed.error, ctx);
    pre.gate = {
      ...pre.gate,
      ...gateDetails(tool, parsed.data, ctx.labelName),
      // why: The model reads these back as its call; the host's pre_tool fills a marked field again when the call resumes.
      preparedArguments: jsonObjectSchema.parse(
        operationWireValue(inputForModel(tool.inputSchema ?? {}, plainToolInput(candidate))),
      ),
    };
  }
  yield stageEventFields('pre_tool', {
    callId: base.callId,
    toolName: tool.name,
    callNotStarted: true,
    gate: pre.gate,
  });
  yield toolEvent(base, { phase: 'gate', gate: pre.gate });
  return pre;
}

/**
 * Runs one check made before a call starts: it times the check, records it on the call's span,
 * and yields its guardrail event.
 */
export function* runCallCheck(
  stage: 'taint' | 'destination',
  run: () => TaintVerdict,
  provenance: Provenance,
  span: SpanHandle | undefined,
): Generator<TurnEvent, TaintVerdict> {
  const start = performance.now();
  const checked = run();
  const event = toolCallEvent(checked.verdict, provenance);
  recordToolCheck(span, stage, performance.now() - start, event);
  if (event) yield { type: 'guardrail', guardrail: event };
  return checked;
}

const CALL_ORIGIN = { function: 'local', http: 'http', mcp: 'mcp' } as const;

/**
 * Holds a call that a pre_tool edit made stronger to the taint check again, at the access it has
 * now.
 */
async function* taintAfterEdit(args: {
  tool: { name: string; type: 'function' | 'http' | 'mcp' } & Parameters<typeof gateDetails>[0];
  before: unknown;
  after: unknown;
  ctx: ToolContext;
  base: ToolCallBase;
  stages: ToolStageSupport | undefined;
}): AsyncGenerator<TurnEvent, Exclude<PreBodyOutcome, { ok: true }> | undefined> {
  const { tool, ctx, base } = args;
  const access = decidedAccess(tool, args.after);
  // why: The check before the edit judged the call at its access then; only a stronger one can be held where it was not.
  if (!isStrongerAccess(access, decidedAccess(tool, args.before))) return undefined;
  const { labels } = ctx.profile;
  const policy = resolveGuardrailPolicy(ctx.profile.guardrails);
  const { verdict, confirm } = yield* runCallCheck(
    'taint',
    () => checkTaintGate(ctx.turn?.taint, access, policy, labels),
    { origin: CALL_ORIGIN[tool.type], tool: tool.name, depth: 1 },
    args.stages?.span,
  );
  if (verdict.action === 'block') {
    const failure: ToolFailure = {
      kind: 'blocked',
      code: 'tainted_turn',
      message: verdict.rejection,
    };
    return { ok: false, kind: 'failed', failure, denied: true };
  }
  if (!confirm || isGateResumeGranted(ctx.resume)) return undefined;
  const gate: ToolGate = {
    kind: 'confirmation',
    tool: tool.name,
    summary: confirm,
    ...gateDetails(tool, args.after, ctx.labelName, access),
  };
  yield* emitGateSettlement({ base, gate, callId: base.callId, toolName: tool.name, labels });
  return { ok: false, kind: 'gated', gate };
}

async function* runPreToolStages(args: {
  stages: ToolStageSupport;
  toolName: string;
  callId: string;
  input: unknown;
  toolPreTool?: StageResult | undefined;
  details: GateDetails;
  /** The user granted this call's confirmation: a `confirm` asks nothing more. */
  confirmed: boolean;
  /** The user approved this call where it stopped: the handlers read it as `approved`. */
  approved: boolean;
  taint: TurnTaint | undefined;
}): AsyncGenerator<
  TurnEvent,
  | Exclude<PreBodyOutcome, { ok: true }>
  | { ok: true; input: unknown; mutated: boolean; waitFor?: string[] }
> {
  const { stages, toolName, callId, input, toolPreTool, details, confirmed, approved, taint } =
    args;
  const applied = yield* runStage({
    stage: 'pre_tool',
    step: stages.step,
    history: stages.history(),
    handlers: [...(toolPreTool !== undefined ? [() => toolPreTool] : []), ...stages.handlers],
    guardrails: stages.profile.guardrails,
    injectAllowed: false,
    hostContextAllowed: false,
    mutates: 'input',
    host: stages.host,
    signal: stages.signal,
    span: stages.span,
    callId,
    tool: toolName,
    input,
    ...(approved ? { approved: true as const } : {}),
    ...(taint && taint.sources.length > 0 ? { taint: structuredClone(taint) } : {}),
    ...(stages.stepCalls ? { stepCalls: stages.stepCalls } : {}),
  });

  if (applied.crashed) {
    const { error } = applied.crashed;
    yield hookFailed('onStage', error, { stage: 'pre_tool', callId, span: stages.span });
    return { ok: false, kind: 'failed', failure: hookCrashFailure(error, stages.profile.labels) };
  }
  if (applied.abort) {
    return { ok: false, kind: 'aborted', aborted: applied.abort };
  }
  yield* applyToolLists(stages, 'pre_tool', applied, { callId, toolName });
  if (applied.deny) {
    return {
      ok: false,
      kind: 'failed',
      failure: {
        code: applied.deny.code,
        kind: 'blocked',
        message: applied.deny.message,
        ...(applied.deny.details ? { details: applied.deny.details } : {}),
      },
      denied: true,
    };
  }
  if (applied.confirm && !confirmed) {
    const gate: ToolGate = {
      kind: 'confirmation',
      tool: toolName,
      ...(applied.confirm.summary ? { summary: applied.confirm.summary } : {}),
      ...details,
    };
    return {
      ok: false,
      kind: 'gated',
      gate,
      ...(applied.mutate && 'input' in applied.mutate ? { input: applied.mutate.input } : {}),
    };
  }
  const waitFor = applied.waitFor ? { waitFor: applied.waitFor } : {};
  if (applied.mutate && 'input' in applied.mutate) {
    return { ok: true, input: applied.mutate.input, mutated: true, ...waitFor };
  }
  return { ok: true, input, mutated: false, ...waitFor };
}

/** Holds the call for the calls its `pre_tool` named; a wait that cannot end fails the call. */
async function waitForStepCalls(
  stages: ToolStageSupport | undefined,
  callId: string,
  toolName: string,
  waitFor: readonly string[],
  labels: LabelOverrides | undefined,
  afterNames: readonly string[],
): Promise<ToolFailure | undefined> {
  if (waitFor.length === 0) return undefined;
  const outcome = stages?.wait
    ? await stages.wait(callId, waitFor)
    : { ok: false as const, reason: 'unknown' as const, callIds: [...waitFor] };
  if (outcome.ok) return undefined;
  // why: An after name with no call in the step stays a name, so the model reads that after takes tool names.
  const afterOnly =
    outcome.reason === 'unknown' && outcome.callIds.every((id) => afterNames.includes(id));
  return {
    code: outcome.reason === 'unknown' ? 'wait_unknown' : 'wait_cycle',
    kind: 'request',
    message: labelText(
      afterOnly
        ? 'tool.after_unknown'
        : outcome.reason === 'unknown'
          ? 'tool.wait_unknown'
          : 'tool.wait_cycle',
      { tool: toolName, calls: outcome.callIds.join(', ') },
      labels,
    ),
  };
}

export async function* runPostToolStages(
  args: Pick<
    StageCallBag,
    | 'input'
    | 'callNotStarted'
    | 'outputRaw'
    | 'outputForModel'
    | 'outputModel'
    | 'activityPast'
    | 'activityFailed'
    | 'request'
    | 'failure'
    | 'awaiting'
  > & {
    stages: ToolStageSupport;
    toolName: string;
    callId: string;
    reached: PostToolReached;
    /** What `mutate` rewrites at this fire; absent when there is nothing it may rewrite. */
    mutates: 'output' | 'details' | undefined;
  },
): AsyncGenerator<TurnEvent, PostToolStageOutcome> {
  const { stages, toolName, callId, mutates, ...call } = args;
  stages.bodyEnded?.();
  const applied = yield* runStage({
    ...call,
    stage: 'post_tool',
    step: stages.step,
    history: stages.history(),
    handlers: stages.handlers,
    guardrails: stages.profile.guardrails,
    injectAllowed: stages.injectAllowed,
    hostContextAllowed: profileTakesHostContext(stages.profile),
    injectWouldExceedMaxSteps: stages.injectWouldExceedMaxSteps,
    ...(mutates ? { mutates } : {}),
    ...(stages.endAllowed ? { endAllowed: true } : {}),
    host: stages.host,
    signal: stages.signal,
    span: stages.span,
    callId,
    tool: toolName,
  });
  if (!applied.abort) yield* applyToolLists(stages, 'post_tool', applied, { callId, toolName });

  return {
    ...(applied.abort !== undefined ? { abort: applied.abort } : {}),
    ...(applied.deny ? { deny: applied.deny } : {}),
    ...(applied.mutate && !('input' in applied.mutate) ? { mutate: applied.mutate } : {}),
    ...(applied.labelFailed ? { labelFailed: true as const } : {}),
    ...(applied.end ? { end: true as const } : {}),
    inject: applied.inject,
  };
}

/**
 * Returns the sign-in gate's `readBack`: what a transport that answers the call now (Live) tells
 * the model while the person signs in. Other gates hold the call, and the model reads nothing yet.
 */
export async function* emitGateSettlement(args: {
  base: ToolCallBase;
  gate: ToolGate;
  callId: string;
  toolName: string;
  labels: LabelOverrides | undefined;
}): AsyncGenerator<TurnEvent, string | undefined> {
  yield stageEventFields('pre_tool', {
    callId: args.callId,
    toolName: args.toolName,
    callNotStarted: true,
    gate: args.gate,
  });
  const readBack =
    args.gate.kind === 'auth'
      ? labelText('sign_in.pending', { service: args.gate.authChallenge.service }, args.labels)
      : undefined;
  yield toolEvent(args.base, { phase: 'gate', gate: args.gate, ...(readBack ? { readBack } : {}) });
  return readBack;
}
