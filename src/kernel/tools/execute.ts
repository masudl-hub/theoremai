import { z } from 'zod';
import { type ToolBoundary, type ToolKind, toolBoundary } from '../../guardrails/boundaries.ts';
import { checkDestinationGate } from '../../guardrails/destinations.ts';
import { type DetectScope, scopeOf } from '../../guardrails/detect-at.ts';
import { errorKind, isAbortError, TheoremError, throwIfAborted } from '../../guardrails/error.ts';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { resolveGuardrailPolicy } from '../../guardrails/policy.ts';
import {
  checkTaintGate,
  guardToolFailureText,
  guardToolResult,
  guardToolValue,
  inspectToolArguments,
} from '../../guardrails/tool-result.ts';
import type {
  GuardrailEvent,
  GuardrailHit,
  Provenance,
  ResolvedGuardrailPolicy,
  ToolOrigin,
} from '../../guardrails/types.ts';
import type { SpanHandle, TraceAttributes } from '../../observability/trace-span.ts';
import {
  recordToolCheck,
  startToolTrace,
  type ToolCallEnd,
  type ToolOutcome,
} from '../engine/tool-trace.ts';
import { mapStrings } from '../engine/tree.ts';
import { sumTurnTokens } from '../engine/usage.ts';
import { jsonObjectSchema } from '../json.ts';
import { isTextFile, rewriteTextFile, textFileText } from '../registry/attachments.ts';
import type { InjectUnit } from '../stages.ts';
import {
  type InteractionPart,
  isAwaitingUserInput,
  type RenderedItem,
  type Source,
  type ToolOutputPart,
  type ToolPhaseEvent,
  toolOutputPartRecord,
} from '../turn-events.ts';
import type { Profile, ToolId, TurnEvent, TurnTokens } from '../types.ts';
import { isRecord } from '../util/record.ts';
import type { ToolAccess } from '../vocabulary.ts';
import { fillActivityLabel, type LabelName } from './activity-label.ts';
import { type AgentCaller, agentToolOrigin } from './agent.ts';
import { planDetach, splitBackground, type ToolBackgroundSupport } from './background.ts';
import {
  type ClientRenderableContent,
  contentOf,
  renderedInputFields,
  renderedOutputFields,
  rendersInput,
  replacesFailure,
  splitReplaces,
} from './client-renderable.ts';
import { coordinateTool, keepsMediaOf, type SettleFailedCallFacts } from './coordinate.ts';
import { type ToolCostMeter, toolCostMeter } from './cost.ts';
import {
  clientRenderableEvents,
  dispatchToolBody,
  failedActivity,
  failedActivityOf,
  failureEvent,
  type HandOff,
  messageOf,
  networkBlocked,
  networkBlockedEvent,
  requestChecks,
  requestField,
  requestOf,
  sourceEvents,
  startToolExecution,
  type ToolCallBase,
  toolCallArguments,
  toolEvent,
} from './events.ts';
import { ToolFailed } from './failed.ts';
import { type HandlerEventChecks, HandlerEvents } from './handler-events.ts';
import { fetchToolMedia } from './image-fetch.ts';
import { closedToolFailure, sameCallFailure } from './loop-guard.ts';
import { formatToolFailureForModel, formatToolResult, frameToolFailure } from './model-text.ts';
import { agentOutputSchema, markedFieldsIn, outputForModel } from './model-view.ts';
import type {
  ToolExecutionCoordinator,
  ToolOperationClaim,
  ToolOperationOutcome,
} from './operation.ts';
import { operationBroken, operationWireValue } from './operation.ts';
import {
  checkPermission,
  gateDetails,
  isGateResumeDenied,
  isGateResumeGranted,
  isResumeContinuation,
} from './permission.ts';
import { type ToolRegistry, toolAuthForCall } from './registry.ts';
import {
  executeHttpTool,
  executeMcpTool,
  failureWithoutSecret,
  modelResultFromOutput,
  outcomeFromUnauth,
  parseToolOutput,
  refusedCredentialOutcome,
  resolveToolAuth,
  type SignedInSend,
  withMedia,
} from './remote.ts';
import {
  extractLoadedIds,
  profileToolAllow,
  profileToolsLoopGuard,
  profileToolsSpec,
  promoteLoadedTools,
} from './resolve.ts';
import { plainToolInput } from './schema.ts';
import { CredentialRefusedError, signedInFetch } from './signed-in-fetch.ts';
import {
  emitGateSettlement,
  type PostToolStageOutcome,
  runCallCheck,
  runPostToolStages,
  runPreToolPipeline,
  type ToolStageSupport,
} from './stage-run.ts';
import type {
  AgentToolInput,
  AgentToolOutput,
  FunctionToolDef,
  HttpToolDef,
  McpToolDef,
  ModelToolResult,
  RegisteredAgentTool,
  RegisteredTool,
  ToolBodyOutcome,
  ToolContext,
  ToolFailure,
  ToolGate,
  ToolLabels,
  ToolMediaEntry,
  ToolStreamEvent,
  TurnToolSnapshot,
  WireFunctionTool,
} from './types.ts';

export {
  checkPermission,
  isGateResumeGranted,
  isResumeContinuation,
  permissionGranted,
} from './permission.ts';

import { decidedAccessForCall } from './access.ts';
import {
  checkedToolOutputParts,
  modelReadPlaces,
  readParts,
  toolOutputPartIssues,
} from './output-parts.ts';
import { type SchemaIssue, schemaIssueDetails } from './schema-issues.ts';
import { UncheckedOutput } from './unchecked-output.ts';

export function originOfTool(tool: RegisteredTool, tools: ToolRegistry): ToolOrigin {
  if (tool.type === 'agent') return agentToolOrigin(tools.findProfile(tool.profile));
  if (tool.type === 'http') return 'http';
  if (tool.type === 'mcp') return 'mcp';
  if (tool.type === 'builtin') return 'builtin';
  return 'local';
}

/** The kind whose boundaries a tool's calls cross. A provider builtin crosses none. */
function toolKindOf(tool: RegisteredTool): ToolKind | undefined {
  return tool.type === 'builtin' ? undefined : tool.type;
}

/**
 * The boundary a call of `name` is read at before its tool gets it: none for a provider builtin,
 * whose text the kernel never reads. A call no tool takes is read as a function tool's.
 */
export function toolArgumentsBoundary(tools: ToolRegistry, name: string): ToolBoundary | undefined {
  const tool = tools.get(name);
  const kind = tool ? toolKindOf(tool) : 'function';
  return kind && toolBoundary('tool_arguments', kind);
}

/** A delegated reply is one hop past the called agent's own tools. */
function provenanceFor(tool: RegisteredTool, tools: ToolRegistry): Provenance {
  const origin = originOfTool(tool, tools);
  return { origin, tool: tool.name, depth: origin === 'delegated' ? 2 : 1 };
}

function isStreamHandler(handler: unknown): boolean {
  return (
    typeof handler === 'function' &&
    Object.prototype.toString.call(handler) === '[object AsyncGeneratorFunction]'
  );
}

/** A tool's output without its `parts` key, which carries media the model receives separately; any other value is returned as it is. */
export function leanToolResultData(output: unknown): unknown {
  if (!isRecord(output)) return output;
  const { parts: _parts, ...rest } = output;
  return rest;
}

async function* runHandler<TIn, TOut>(
  handler: FunctionToolDef<TIn, TOut>['handler'],
  input: TIn,
  ctx: ToolContext,
  shown: HandlerEvents,
): AsyncGenerator<TurnEvent, unknown> {
  if (isStreamHandler(handler)) {
    let output: TOut | undefined;
    const gen = (
      handler as (input: TIn, ctx: ToolContext) => AsyncGenerator<ToolStreamEvent<TOut>>
    )(input, ctx);
    try {
      for await (const event of gen) {
        throwIfAborted(ctx.signal);
        if (event.kind === 'complete') {
          output = event.output;
          continue;
        }
        yield* shown.show(event);
      }
      yield* shown.end();
    } finally {
      yield* shown.closeSteps();
    }
    return output;
  }
  const output = await handler(input, ctx);
  return output instanceof UncheckedOutput ? output.value : output;
}

/** What the model is told of a function tool's output: a fixed finding for a hidden tool, a finding plus the output for an awaiting-user result, otherwise the tool's own summary or finding and its data. */
export function projectForModel(
  tool: FunctionToolDef,
  output: unknown,
  labels?: LabelOverrides,
): ModelToolResult {
  const media = checkedToolOutputParts(output);
  if (tool.exposeToModel === false) return hiddenResult(media, labels);
  const seen = outputForModel(tool.outputSchema, output);
  if (isAwaitingUserInput(output)) {
    // invariant: the waiting line is the one finding; a host's own `finding` beside it would say the call is done.
    const lean = leanToolResultData(seen);
    const { finding: _done, ...data } = isRecord(lean) ? lean : {};
    return {
      finding: labelText(
        'tool.awaiting_user',
        { kind: output.kind, prompt: output.prompt },
        labels,
      ),
      data,
    };
  }
  const lean = leanToolResultData(seen);
  const summarized = isRecord(lean) && 'finding' in lean;
  const { finding: summary, ...rest } = summarized ? lean : {};
  const result = summarized
    ? {
        finding: String(summary),
        ...(Object.keys(rest).length > 0 ? { data: rest } : {}),
      }
    : modelResultFromOutput(lean, undefined);
  return withMedia(result, media);
}

/** Whether the person is shown a part of a hidden tool's media: what it sent, and each reference. */
const isShownPart = (part: ToolOutputPart) =>
  part.type !== 'text' && ('uri' in part || part.sent === true);

/**
 * What the model is told of a hidden tool's call (`exposeToModel: false`), whatever its type: only
 * `Completed.`. Of its media, the person is shown what it sent and its references.
 * invariant: every tool type hides through here, so a hidden tool reads the same on every transport.
 */
function hiddenResult(
  media: readonly ToolOutputPart[] | undefined,
  labels?: LabelOverrides,
): ModelToolResult {
  const shown = media?.filter(isShownPart);
  return {
    finding: labelText('tool.completed_hidden', {}, labels),
    hidden: true,
    ...(shown?.length ? { media: shown } : {}),
  };
}

/** A media hook for a hidden tool: only the entries the person is shown, so no picture is fetched for the model. */
function shownEntries<T>(media: (output: T) => ToolMediaEntry[]): (output: T) => ToolMediaEntry[] {
  return (output) => media(output).filter((entry) => !('url' in entry) || entry.sent === true);
}

/** How the call's `post_tool` stage gets the output as the model reads it; nothing when the model reads none. */
function forModelOf(tool: { exposeToModel?: boolean; outputSchema: Record<string, unknown> }): {
  forModel?: (output: unknown) => unknown;
} {
  if (tool.exposeToModel === false) return {};
  return { forModel: (output) => outputForModel(tool.outputSchema, output) };
}

function loadsT2(tool: FunctionToolDef, ctx: ToolContext): boolean {
  return profileToolsSpec(ctx.profile)?.t2Loader === tool.name;
}

function applyT2LoaderPromotion(
  tools: ToolRegistry,
  tool: FunctionToolDef,
  checkedData: unknown,
  ctx: ToolContext,
  snapshot: TurnToolSnapshot | undefined,
):
  | { ok: true; output: unknown; loadedTools?: WireFunctionTool[] }
  | { ok: false; failure: ToolFailure } {
  if (!loadsT2(tool, ctx)) {
    return { ok: true, output: checkedData };
  }
  if (!snapshot) {
    return {
      ok: false,
      failure: {
        code: 'invalid_output',
        kind: 'bad_response',
        message: labelText(
          'tool.t2_loader_needs_snapshot',
          { tool: tool.name },
          ctx.profile.labels,
        ),
      },
    };
  }
  const loaded = extractLoadedIds(checkedData);
  if (!loaded) {
    return {
      ok: false,
      failure: {
        code: 'invalid_output',
        kind: 'bad_response',
        message: labelText('tool.t2_loader_shape', { tool: tool.name }, ctx.profile.labels),
      },
    };
  }
  const {
    promoted,
    declared,
    failure: promoteFailure,
  } = promoteLoadedTools(tools, snapshot, loaded, ctx.profile);
  if (promoteFailure) {
    return { ok: false, failure: promoteFailure };
  }
  const finalOutput = { ...(checkedData as Record<string, unknown>), loaded: promoted };
  const rechecked = tool.output.safeParse(finalOutput);
  if (!rechecked.success) {
    return {
      ok: false,
      failure: {
        code: 'invalid_output',
        kind: 'bad_response',
        message: labelText('tool.t2_loader_output_invalid', {}, ctx.profile.labels),
        details: schemaIssueDetails(rechecked.error.issues),
      },
    };
  }
  return { ok: true, output: rechecked.data, loadedTools: declared };
}

export type ToolExecuteSettlement = {
  modelResult?: ModelToolResult;
  gated?: ToolGate;
  /** A sign-in gate's note to the model; the gate event carries it as `readBack`. */
  gateReadBack?: string;
  aborted?: boolean | { reason?: string };
  callNotStarted?: boolean;
  awaiting?: boolean;
  failure?: ToolFailure;
  /** Set when the body completed, including awaiting. */
  outputRaw?: unknown;
  denied?: true;
  /** Landed after the provider tool result is recorded: the Interactions continuation must exist first. */
  pendingInject?: InjectUnit[];
  /** `post_tool` ended the turn: no model step follows this call's step. */
  ended?: true;
};

/** Unguarded; `settleToolCall` guards the result. */
type Reproject = (
  output: unknown,
) =>
  | { ok: true; outputRaw: unknown; modelResult: ModelToolResult }
  | { ok: false; failure: ToolFailure };

/** Guards what the model reads back from a call: a result, or a failure's message and then its framing. */
interface ResultGuard {
  result: (result: ModelToolResult) => Generator<TurnEvent, GuardedResult>;
  failure: (failure: ToolFailure) => Generator<TurnEvent, GuardedResult>;
  /** What the handler's events are read against before its output; `drafts`: whether the host sees its drafts. */
  handlerEvents: (drafts: boolean) => HandlerEventChecks | undefined;
  /** What the person is shown of a value the call settles with, apart from what the model reads. */
  shown: (value: unknown) => Generator<TurnEvent, unknown>;
  /** The parts the person is shown, each read with a text file's bytes decoded; one a match blocks is left out. */
  shownParts: (parts: readonly ToolOutputPart[]) => Generator<TurnEvent, ToolOutputPart[]>;
  /** false: the tool set `keepsMedia: false`. */
  keepsMedia: boolean;
  /**
   * An output with its fields for the person read as the reply is (`clientRenderable`), or the
   * failure the call settles as when a match blocks them.
   */
  rendered: (
    output: unknown,
  ) => Generator<TurnEvent, { output: unknown } | { withheld: ToolFailure }>;
}

/** What the model reads back from a call. */
interface GuardedResult {
  modelResult: ModelToolResult;
  /** Set when the output was blocked at its boundary: the call settles as this failure. */
  withheld?: ToolFailure;
}

type Provisional =
  | { outputRaw: unknown; modelResult: ModelToolResult }
  | {
      failure: ToolFailure;
      callNotStarted?: boolean;
      denied?: true;
    };

/** What a post-tool stage's deny or `mutate` settles the call with instead; `undefined` when it keeps the result. */
function* reviseAfterStages(
  post: PostToolStageOutcome,
  guard: ResultGuard,
  reproject: Reproject | undefined,
  failure: ToolFailure | undefined,
): Generator<TurnEvent, Revised | undefined> {
  if (post.deny) return yield* failedWith(guard, deniedFailure(post.deny));
  if (post.mutate && 'details' in post.mutate) {
    if (!failure) return undefined;
    return yield* failedWith(guard, { ...failure, details: post.mutate.details });
  }
  if (!post.mutate || !reproject) return undefined;
  const next = reproject(plainToolInput(post.mutate.output));
  if (!next.ok) return yield* failedWith(guard, next.failure);
  const guarded = yield* guard.result(next.modelResult);
  if (guarded.withheld) {
    return {
      failure: guarded.withheld,
      outputRaw: undefined,
      modelResult: guarded.modelResult,
      awaiting: false,
    };
  }
  return {
    outputRaw: next.outputRaw,
    modelResult: guarded.modelResult,
    awaiting: isAwaitingUserInput(next.outputRaw),
  };
}

/** The failure a host's post_tool `deny` settles a call with. */
function deniedFailure(deny: NonNullable<PostToolStageOutcome['deny']>): ToolFailure {
  return {
    code: deny.code,
    kind: 'blocked',
    message: deny.message,
    ...(deny.details ? { details: deny.details } : {}),
  };
}

/** The call settled as `failure`, or as `output_blocked` when the guard blocked its details. */
function* failedWith(guard: ResultGuard, failure: ToolFailure): Generator<TurnEvent, Revised> {
  const guarded = yield* guard.failure(failure);
  return {
    failure: guarded.withheld ?? failure,
    outputRaw: undefined,
    modelResult: guarded.modelResult,
    awaiting: false,
  };
}

function pastActivity(
  labels: ToolLabels | undefined,
  input: unknown,
  output: unknown,
  labelName: LabelName | undefined,
): string | undefined {
  return fillActivityLabel(labels?.activityPast, { input, output }, labelName);
}

function completeEvent(
  base: ToolCallBase,
  settled: {
    input: unknown;
    outputRaw: unknown;
    modelResult: ModelToolResult;
    parts: readonly ToolOutputPart[];
    keepsMedia: boolean;
    labels?: ToolLabels;
    labelName?: LabelName;
    labelFailed?: true;
    loadedTools?: readonly WireFunctionTool[];
  },
): TurnEvent {
  const { input, outputRaw, modelResult, parts, loadedTools } = settled;
  // why: `keepsMedia: false` gives a file to the model on this call only, so no later turn replays it.
  const read = (modelResult.hidden ? undefined : modelResult.parts) ?? [];
  const modelRead = modelReadPlaces(
    settled.keepsMedia ? read : read.filter((part) => part.type === 'text'),
    parts,
  );
  const activityPast = settled.labelFailed
    ? failedActivityOf(base)
    : pastActivity(settled.labels, input, outputRaw, settled.labelName);
  return toolEvent(base, {
    phase: 'complete',
    output: outputRaw,
    readBack: formatToolResult(modelResult),
    ...(parts.length ? { parts: [...parts] } : {}),
    ...(modelRead.length ? { modelRead } : {}),
    ...(modelResult.hidden ? { hidden: true as const } : {}),
    ...(activityPast ? { activityPast } : {}),
    ...(loadedTools ? { loadedTools: [...loadedTools] } : {}),
  });
}

/**
 * The one settlement for every transport. `reproject` is absent when the kernel owns the
 * output (the T2 loader), which makes a host `mutate` a warning instead of a replacement.
 */
async function* settleToolCall(args: {
  base: ToolCallBase;
  toolName: string;
  callId: string;
  input?: unknown;
  stages?: ToolStageSupport;
  provisional: Provisional;
  guard: ResultGuard;
  reproject?: Reproject;
  /** The output as the model reads it, before it becomes text. */
  forModel?: (output: unknown) => unknown;
  /** Run on the output the call settles with, after any `mutate`. */
  sources?: (output: unknown) => Source[];
  /** Fetches the pictures the settled output names; runs only for a result the guard let through. */
  media?: (output: unknown) => ReturnType<typeof fetchToolMedia>;
  labels?: ToolLabels;
  /** The run's names for the values `labels` show. */
  labelName?: LabelName;
  /** A loader's call: the declarations of the tools it loaded, which its complete event carries. */
  loadedTools?: readonly WireFunctionTool[];
  /** The output fields the tool makes for the person. */
  rendersOutput?: readonly string[];
}): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const { base, stages, provisional, guard, sources } = args;
  const guarded = yield* 'failure' in provisional
    ? guard.failure(provisional.failure)
    : guard.result(provisional.modelResult);
  let modelResult = guarded.modelResult;
  let failure = guarded.withheld ?? ('failure' in provisional ? provisional.failure : undefined);
  let outputRaw = 'outputRaw' in provisional && !failure ? provisional.outputRaw : undefined;
  const callNotStarted = 'callNotStarted' in provisional ? provisional.callNotStarted : undefined;
  let denied = 'denied' in provisional ? provisional.denied : undefined;
  let awaiting = !failure && isAwaitingUserInput(outputRaw);
  let post: PostToolStageOutcome | undefined;

  if (stages) {
    let revised: Revised | undefined;
    ({ post, revised } = yield* postToolOf(args, stages, {
      callNotStarted,
      outputRaw,
      modelResult,
      failure,
      awaiting,
    }));
    if (revised) {
      ({ failure, outputRaw, modelResult, awaiting } = revised);
      if (post.deny) denied = true;
    }
  }

  if (!failure && args.rendersOutput?.length) {
    ({ failure, outputRaw, modelResult, awaiting } = yield* renderedOf(guard, {
      outputRaw,
      modelResult,
      awaiting,
    }));
  }
  if (!failure) {
    modelResult = yield* citeAndShow({
      base,
      sources,
      media: args.media,
      outputRaw,
      modelResult,
    });
  }
  modelResult = withItemNote(modelResult, base.itemNote);
  if (failure) {
    yield* settledFailure(base, guard, failure, modelResult);
  } else {
    yield* settledComplete(args, { outputRaw, modelResult, labelFailed: post?.labelFailed });
  }
  return {
    modelResult,
    ...(failure ? { failure } : { outputRaw }),
    ...(denied ? { denied } : {}),
    ...(callNotStarted ? { callNotStarted: true as const } : {}),
    ...(awaiting ? { awaiting: true as const } : {}),
    ...stageSettlement(post),
  };
}

/** `result` with what the model is told of the item it drew; a hidden tool's result says nothing. */
function withItemNote(result: ModelToolResult, note: string | undefined): ModelToolResult {
  if (note === undefined || result.hidden) return result;
  return {
    ...result,
    ...(result.modelText !== undefined
      ? { modelText: `${result.modelText}\n${note}` }
      : { finding: `${result.finding}\n${note}` }),
  };
}

type Revised = {
  failure?: ToolFailure;
  outputRaw: unknown;
  modelResult: ModelToolResult;
  awaiting: boolean;
};

/** The call once what its output makes for the person is read: failed when that is withheld. */
function* renderedOf(guard: ResultGuard, now: Revised): Generator<TurnEvent, Revised> {
  const read = yield* guard.rendered(now.outputRaw);
  if ('output' in read) return { ...now, outputRaw: read.output };
  return {
    failure: read.withheld,
    outputRaw: undefined,
    modelResult: frameToolFailure(read.withheld),
    awaiting: false,
  };
}

/** A completed call's event as the person may read it, then what it made for them. */
function* settledComplete(
  args: Parameters<typeof settleToolCall>[0],
  settled: { outputRaw: unknown; modelResult: ModelToolResult; labelFailed?: boolean },
): Generator<TurnEvent> {
  const { base, guard } = args;
  const { outputRaw, modelResult } = settled;
  const shownOutput = shownFiles(yield* guard.shown(withFileTexts(outputRaw)), outputRaw);
  yield completeEvent(base, {
    input: args.input,
    outputRaw: shownOutput,
    modelResult,
    parts: yield* guard.shownParts(modelResult.media ?? []),
    keepsMedia: guard.keepsMedia,
    labels: args.labels,
    labelName: args.labelName,
    ...(settled.labelFailed ? { labelFailed: true as const } : {}),
    ...(args.loadedTools ? { loadedTools: args.loadedTools } : {}),
  });
  yield* clientRenderableEvents(
    base,
    base.content ?? contentOf(args.rendersOutput ?? [], shownOutput),
  );
}

/** A failed call's event, with its message and details as the person may read them. */
function* settledFailure(
  base: ToolCallBase,
  guard: ResultGuard,
  failure: ToolFailure,
  modelResult: ModelToolResult,
): Generator<TurnEvent> {
  yield failureEvent(
    base,
    {
      ...failure,
      message: String(yield* guard.shown(failure.message)),
      ...(failure.details === undefined ? {} : { details: yield* guard.shown(failure.details) }),
    },
    formatToolResult(modelResult),
  );
}

/** The host's post_tool stages on the call as it stands, and what their deny or `mutate` settles it with instead. */
async function* postToolOf(
  args: Parameters<typeof settleToolCall>[0],
  stages: ToolStageSupport,
  now: {
    callNotStarted: boolean | undefined;
    outputRaw: unknown;
    modelResult: ModelToolResult;
    failure: ToolFailure | undefined;
    awaiting: boolean;
  },
): AsyncGenerator<TurnEvent, { post: PostToolStageOutcome; revised: Revised | undefined }> {
  const { base, toolName, callId, input, guard, reproject, forModel } = args;
  const { outputRaw, failure } = now;
  const activityPast = failure
    ? undefined
    : pastActivity(args.labels, input, outputRaw, args.labelName);
  const post = yield* runPostToolStages({
    stages,
    toolName,
    callId,
    input,
    callNotStarted: now.callNotStarted,
    reached: 'tool',
    outputRaw,
    ...(outputRaw !== undefined && forModel ? { outputForModel: forModel(outputRaw) } : {}),
    outputModel: now.modelResult,
    ...(activityPast ? { activityPast } : {}),
    activityFailed: failedActivityOf(base),
    ...requestField(base.request),
    failure,
    awaiting: now.awaiting || undefined,
    mutates: failure ? 'details' : reproject ? 'output' : undefined,
  });
  return { post, revised: yield* reviseAfterStages(post, guard, reproject, failure) };
}

/** The settled output's cited sources, then the media its tool names; the result carrying them. */
async function* citeAndShow(args: {
  base: ToolCallBase;
  sources: ((output: unknown) => Source[]) | undefined;
  media: ((output: unknown) => ReturnType<typeof fetchToolMedia>) | undefined;
  outputRaw: unknown;
  modelResult: ModelToolResult;
}): AsyncGenerator<TurnEvent, ModelToolResult> {
  const { base, sources, media, outputRaw, modelResult } = args;
  if (sources) yield* sourceEvents(base, sources, outputRaw);
  if (!media || outputRaw === undefined) return modelResult;
  return yield* withNamedMedia(base, modelResult, media, outputRaw);
}

/**
 * The result with the media its tool names, the pictures fetched after the guard and the stages
 * passed it. The addresses fetched are written into the result's text, so the egress rule on
 * pictures the model shows counts them as given by a tool; a reference's address never is.
 */
async function* withNamedMedia(
  base: ToolCallBase,
  result: ModelToolResult,
  named: (output: unknown) => ReturnType<typeof fetchToolMedia>,
  outputRaw: unknown,
): AsyncGenerator<TurnEvent, ModelToolResult> {
  const fetched = await named(outputRaw);
  if (fetched.warning) yield toolEvent(base, { phase: 'warning', warning: fetched.warning });
  if (fetched.media.length === 0) return result;
  if (result.hidden) {
    const shown = [...(result.media ?? []), ...fetched.media.filter(isShownPart)];
    return { ...result, ...(shown.length ? { media: shown } : {}) };
  }
  const withAll = withMedia(result, [...(result.media ?? []), ...fetched.media]);
  if (fetched.urls.length === 0) return withAll;
  const note = `\n[Pictures shown with this result: ${fetched.urls.join(' ')}]`; // labels-exempt: a marker the egress rule reads the addresses from, not prose (P2)
  return {
    ...withAll,
    ...(result.modelText !== undefined
      ? { modelText: result.modelText + note }
      : { finding: result.finding + note }),
  };
}

/** What the after-call stages add to a settlement: a turn to stop or end, input to hand the model. */
function stageSettlement(
  post: PostToolStageOutcome | undefined,
): Pick<ToolExecuteSettlement, 'aborted' | 'pendingInject' | 'ended'> {
  return {
    ...(post?.abort !== undefined ? { aborted: post.abort } : {}),
    ...(post?.inject.length ? { pendingInject: post.inject } : {}),
    ...(post?.end ? { ended: true as const } : {}),
  };
}

/**
 * A call a stage aborted before its body ran: it settles as `cancelled` through `post_tool`, and
 * the model reads that it was stopped. The turn or the live cycle still ends cancelled.
 */
function abortedBeforeBody(toolName: string, labels: LabelOverrides | undefined): ToolFailure {
  return {
    code: 'cancelled',
    kind: 'cancelled',
    message: labelText('session.tool_aborted', { tool: toolName }, labels),
  };
}

function settleToolFailure(
  guard: ResultGuard,
  base: ToolCallBase,
  failure: ToolFailure,
  stages: ToolStageSupport | undefined,
  args: {
    toolName: string;
    callId: string;
    input?: unknown;
    callNotStarted?: boolean;
    denied?: true;
  },
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  return settleToolCall({
    base,
    toolName: args.toolName,
    callId: args.callId,
    input: args.input,
    stages,
    guard,
    provisional: {
      failure,
      ...(args.callNotStarted ? { callNotStarted: true } : {}),
      ...(args.denied ? { denied: true } : {}),
    },
  });
}

function resultGuard(
  tools: ToolRegistry,
  tool: RegisteredTool,
  ctx: ToolContext,
  snapshot: TurnToolSnapshot | undefined,
  stages: Pick<ToolStageSupport, 'span' | 'reply'> | undefined,
): ResultGuard {
  const provenance = provenanceFor(tool, tools);
  const policy = resolveGuardrailPolicy(ctx.profile.guardrails);
  const callableTools = snapshot?.executable ?? [];
  const inputs: GuardInputs = {
    provenance,
    policy,
    kind: toolKindOf(tool),
    callableTools,
    labels: ctx.profile.labels,
    span: stages?.span,
  };
  const { kind } = inputs;
  const handlerEvents = (drafts: boolean): HandlerEventChecks | undefined =>
    kind && {
      profileId: ctx.profile.id,
      provenance,
      policy,
      boundary: toolBoundary('tool_output', kind),
      shown: toolBoundary('tool_shown', kind),
      callableTools,
      drafts,
    };
  const shown = (value: unknown) => showValue(value, inputs);
  const shownParts = (parts: readonly ToolOutputPart[]) => showParts(parts, inputs);
  const keepsMedia = keepsMediaOf(tool) !== false;
  const rendered = (output: unknown) => readRendered(output, tool, inputs, stages?.reply);
  const service = isGateResumeGranted(ctx.resume) ? signInService(tool, ctx.resume) : undefined;
  if (!service) {
    return {
      result: (result) => guardResult(result, inputs),
      failure: (failure) => guardFailure(failure, inputs),
      handlerEvents,
      shown,
      shownParts,
      keepsMedia,
      rendered,
    };
  }
  const note = labelText('sign_in.done', { service }, ctx.profile.labels);
  return {
    result: (result) => afterSignIn(note, guardResult(result, inputs)),
    failure: (failure) => afterSignIn(note, guardFailure(failure, inputs)),
    handlerEvents,
    shown,
    shownParts,
    keepsMedia,
    rendered,
  };
}

/** What a tool returned for the person, read as the reply is; see `ResultGuard.rendered`. */
function* readRendered(
  output: unknown,
  tool: RegisteredTool,
  guard: GuardInputs,
  reply: ToolStageSupport['reply'],
): Generator<TurnEvent, { output: unknown } | { withheld: ToolFailure }> {
  const read = guardToolValue(
    contentOf(renderedOutputFields(tool), output),
    guard.provenance,
    guard.policy,
    reply?.boundary ?? 'reply',
    { ...reply?.scope, tool: tool.name },
  );
  if (read.event) yield { type: 'guardrail', guardrail: read.event };
  if (!isRecord(read.value)) return { withheld: blockedOutput(guard) };
  return { output: isRecord(output) ? { ...output, ...read.value } : output };
}

/** A call the person signed in for tells the model so before what it read back. */
function* afterSignIn(
  note: string,
  guarded: Generator<TurnEvent, GuardedResult>,
): Generator<TurnEvent, GuardedResult> {
  const read = yield* guarded;
  const modelText = `${note}\n\n${formatToolResult(read.modelResult)}`;
  return { ...read, modelResult: { ...read.modelResult, modelText } };
}

async function* runFunctionPreBodyStages(args: {
  tool: FunctionToolDef;
  input: unknown;
  ctx: ToolContext;
  base: ToolCallBase;
  stages?: ToolStageSupport;
  guard: ResultGuard;
}): AsyncGenerator<TurnEvent, { ok: true; input: unknown } | ToolExecuteSettlement> {
  const { tool, base, stages, guard } = args;
  const pre = yield* runPreToolPipeline(args);
  if (pre.ok) return pre;
  if (pre.kind === 'aborted') {
    const stopped = abortedBeforeBody(tool.name, args.ctx.profile.labels);
    const settled = yield* settleToolFailure(guard, base, stopped, stages, {
      toolName: tool.name,
      callId: base.callId,
      input: args.input,
      callNotStarted: true,
    });
    return { ...settled, aborted: pre.aborted };
  }
  if (pre.kind === 'gated') {
    return { gated: pre.gate, callNotStarted: true };
  }
  return yield* settleToolFailure(guard, base, pre.failure, stages, {
    toolName: tool.name,
    callId: base.callId,
    input: args.input,
    callNotStarted: true,
    ...(pre.denied ? { denied: true } : {}),
  });
}

type ParsedOutput =
  | { success: true; data: unknown }
  | { success: false; error: { issues: readonly SchemaIssue[] } };

/** `value` checked by the tool's own output schema, then its `parts` by `toolOutputPartSchema`. */
function checkOutput(tool: FunctionToolDef, value: unknown): ParsedOutput {
  const checked = tool.output.safeParse(value);
  if (!checked.success) return checked;
  const issues = toolOutputPartIssues(checked.data);
  return issues.length > 0 ? { success: false, error: { issues } } : checked;
}

function makeReproject(
  parse: (value: unknown) => ParsedOutput,
  project: (data: unknown) => ModelToolResult,
  labels: LabelOverrides | undefined,
): Reproject {
  return (output) => {
    const checked = parse(output);
    if (!checked.success) {
      return {
        ok: false,
        failure: {
          code: 'invalid_output',
          kind: 'bad_response',
          message: labelText('tool.output_invalid_after_mutate', {}, labels),
          details: schemaIssueDetails(checked.error.issues),
        },
      };
    }
    return { ok: true, outputRaw: checked.data, modelResult: project(checked.data) };
  };
}

type FunctionSignIn = {
  /** Set when the tool signs in and its credential is ready to go. */
  signedIn?: SignedInSend;
  /** Set when the call settles here: a gate, the model told it is not signed in, or a failure. */
  outcome?: ToolBodyOutcome;
};

/** Order as for remote tools: schema → permission → auth → preTool/host stages → body. */
async function* resolveFunctionSignIn(
  tool: FunctionToolDef,
  ctx: ToolContext,
  base: ToolCallBase,
  stages: ToolStageSupport | undefined,
): AsyncGenerator<TurnEvent, FunctionSignIn> {
  const auth = fixedAuth(tool);
  if (!auth) return {};
  const resolved = yield* resolveToolAuth(tool.name, auth, ctx, base, stages?.span);
  if (resolved.auth === 'unauthenticated') return { outcome: outcomeFromUnauth(resolved) };
  if (resolved.auth === 'failed') {
    return { outcome: { kind: 'failed', failure: resolved.failure, callNotStarted: true } };
  }
  return resolved.auth === 'signed_in' ? { signedIn: resolved.signedIn } : {};
}

/** A credential the run holds, cleared from what a handler answers or throws; as it is when there is none. */
function clearedOfCredential(omit: ((text: string) => string) | undefined) {
  return {
    failure: (failure: ToolFailure) => (omit ? failureWithoutSecret(failure, omit) : failure),
    output: (output: unknown) => (omit ? mapStrings(output, omit) : output),
  };
}

function functionHandlerFailure(error: unknown): ToolFailure {
  return {
    code: 'handler_error',
    kind: error instanceof TheoremError ? error.kind : 'failed',
    message: messageOf(error),
  };
}

function waitsForPage(tool: FunctionToolDef, ctx: ToolContext): boolean {
  return tool.answeredBy === 'page' && ctx.page === undefined && !ctx.pageExecution;
}

async function* receivePageAnswer(
  tool: FunctionToolDef,
  ctx: ToolContext,
  handOff: HandOff,
  base: ToolCallBase,
): AsyncGenerator<TurnEvent, ToolContext> {
  const execution = ctx.pageExecution;
  if (tool.answeredBy !== 'page' || !execution) return ctx;
  const claim = await handOff.claim();
  if (!claim?.invocation) {
    throw new TheoremError(
      'config',
      `Page tool '${tool.name}' needs a tool execution coordinator (execution)`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const argumentsForPage = jsonObjectSchema.parse(
    operationWireValue(claim.invocation.preparedInput),
  );
  const dispatch = await execution.dispatch(claim, ctx.signal);
  throwIfAborted(ctx.signal);
  if (!dispatch.grantId) throw operationBroken('The page dispatch returned no grantId'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  yield toolEvent(base, {
    phase: 'dispatch',
    grantId: dispatch.grantId,
    arguments: argumentsForPage,
  });
  ctx = { ...ctx, page: await dispatch.result };
  throwIfAborted(ctx.signal);
  return ctx;
}

export async function* executeFunction(
  tools: ToolRegistry,
  tool: FunctionToolDef,
  rawInput: unknown,
  ctx: ToolContext,
  base: ToolCallBase,
  snapshot?: TurnToolSnapshot,
  stages?: ToolStageSupport,
  /** Set when `tool` runs an agent tool: its trust, and its handler's failures and faults. */
  agent?: RegisteredAgentTool,
  beginBody?: (preparedInput: unknown) => Promise<ToolOperationClaim | undefined>,
  meter?: ToolCostMeter,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const guard = resultGuard(tools, agent ?? tool, ctx, snapshot, stages);
  const callId = base.callId;
  const parsed = startToolExecution(tool, rawInput, ctx);
  if (!parsed.ok) {
    return yield* settleToolFailure(guard, base, parsed.failure, stages, {
      toolName: tool.name,
      callId,
      input: rawInput,
      callNotStarted: true,
    });
  }
  let input: unknown = parsed.data;

  const permissionGate = checkPermission(
    tool.name,
    tool.permission,
    ctx.sessionPermissions,
    ctx.resume,
    gateDetails(tool, input, ctx.labelName),
  );
  if (permissionGate) {
    yield* emitGateSettlement({
      base,
      gate: permissionGate,
      callId,
      toolName: tool.name,
      labels: ctx.profile.labels,
    });
    return { gated: permissionGate, callNotStarted: true };
  }

  throwIfAborted(ctx.signal);

  const settleOutcome = (outcome: ToolBodyOutcome) =>
    settleBodyOutcome({
      outcome,
      ctx,
      tool,
      base,
      callId,
      safeInput: input,
      stages,
      guard,
      labels: ctx.profile.labels,
    });
  const signedIn = yield* resolveFunctionSignIn(tool, ctx, base, stages);
  if (signedIn.outcome) return yield* settleOutcome(signedIn.outcome);

  const preBody = yield* runFunctionPreBodyStages({ tool, input, ctx, base, stages, guard });
  if (!('ok' in preBody)) {
    return preBody;
  }
  input = preBody.input;

  if (waitsForPage(tool, ctx)) {
    // why: Last of the checks, so the page is asked only for a call every guardrail and gate let through.
    const gate: ToolGate = {
      kind: 'page',
      tool: tool.name,
      ...gateDetails(tool, input, ctx.labelName),
    };
    yield* emitGateSettlement({
      base,
      gate,
      callId,
      toolName: tool.name,
      labels: ctx.profile.labels,
    });
    return { gated: gate, callNotStarted: true };
  }

  throwIfAborted(ctx.signal);
  const handOff = yield* dispatchToolBody(tool, input, ctx, base, beginBody);
  ctx = yield* receivePageAnswer(tool, ctx, handOff, base);
  const cleared = clearedOfCredential(signedIn.signedIn?.omit);
  const fail = (failure: ToolFailure) =>
    settleToolFailure(guard, base, cleared.failure(failure), stages, {
      toolName: tool.name,
      callId,
      input,
    });

  const checks = requestChecks(stages?.span);
  const handlerCtx: ToolContext = signedIn.signedIn
    ? { ...ctx, signedInFetch: signedInFetch(signedIn.signedIn, ctx, checks) }
    : ctx;
  let output: unknown;
  await handOff.claim();
  try {
    const shown = new HandlerEvents(base, guard.handlerEvents(stages?.drafts === true), {
      declared: tool.steps,
      profileLabels: ctx.profile.labels,
      labelName: ctx.labelName,
    });
    output = yield* runHandler(tool.handler, input as never, handlerCtx, shown);
    checks.record();
  } catch (err) {
    if (err instanceof ToolFailed) return yield* fail(err.failure);
    // why: Anything but a settled failure is the host's to fix, as a compactor's is.
    if (agent) throw err;
    if (signedIn.signedIn && err instanceof CredentialRefusedError) {
      checks.record();
      const refused = yield* refusedCredentialOutcome(
        { name: tool.name, auth: fixedAuth(tool) },
        err.refusal,
        true,
        ctx,
        base,
      );
      if (refused) return yield* settleOutcome(refused);
    }
    if (signedIn.signedIn && errorKind(err) === 'blocked') {
      const blocked = networkBlockedEvent();
      checks.record(blocked);
      return yield* fail(yield* networkBlocked(err, blocked));
    }
    return yield* fail(functionHandlerFailure(err));
  }
  return yield* settleFunctionOutput({
    tools,
    tool,
    ctx,
    base,
    snapshot,
    stages,
    guard,
    meter,
    input,
    output: cleared.output(output),
    fail,
  });
}

/** Checks what a handler returned, prices it, and settles the call with it. */
async function* settleFunctionOutput(args: {
  tools: ToolRegistry;
  tool: FunctionToolDef;
  ctx: ToolContext;
  base: ToolCallBase;
  snapshot: TurnToolSnapshot | undefined;
  stages: ToolStageSupport | undefined;
  guard: ReturnType<typeof resultGuard>;
  meter: ToolCostMeter | undefined;
  input: unknown;
  output: unknown;
  fail: (failure: ToolFailure) => AsyncGenerator<TurnEvent, ToolExecuteSettlement>;
}): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const { tools, tool, ctx, base, snapshot, output, fail } = args;
  if (output === undefined) {
    return yield* fail({
      code: 'invalid_output',
      kind: 'bad_response',
      message: labelText('tool.handler_no_output', {}, ctx.profile.labels),
    });
  }
  const checked = checkOutput(tool, output);
  if (!checked.success) {
    return yield* fail({
      code: 'invalid_output',
      kind: 'bad_response',
      message: labelText('tool.output_invalid', {}, ctx.profile.labels),
      details: schemaIssueDetails(checked.error.issues),
    });
  }
  if (args.meter) yield* args.meter.price(base, tool.cost, checked.data);
  const promoted = applyT2LoaderPromotion(tools, tool, checked.data, ctx, snapshot);
  if (!promoted.ok) {
    return yield* fail(promoted.failure);
  }

  // why: The T2 loader's output drives the snapshot, so the host may not mutate it.
  const ownsOutput = loadsT2(tool, ctx);
  return yield* settleToolCall({
    base,
    toolName: tool.name,
    callId: base.callId,
    input: args.input,
    stages: args.stages,
    guard: args.guard,
    provisional: {
      outputRaw: promoted.output,
      modelResult: projectForModel(tool, promoted.output, ctx.profile.labels),
    },
    sources: tool.sources,
    rendersOutput: renderedOutputFields(tool),
    labels: tool.labels,
    labelName: ctx.labelName,
    ...(promoted.loadedTools ? { loadedTools: promoted.loadedTools } : {}),
    ...forModelOf(tool),
    ...(ownsOutput
      ? {}
      : {
          reproject: makeReproject(
            (v) => checkOutput(tool, v),
            (data) => projectForModel(tool, data, ctx.profile.labels),
            ctx.profile.labels,
          ),
        }),
  });
}

/** Names the profile's loader when it can load the tool, so the model knows which call comes first. */
export function notLoadedMessage(
  tool: { name: string; loadTier?: string },
  profile: Profile,
): string {
  const loader = profileToolsSpec(profile)?.t2Loader;
  if (tool.loadTier === 'T2' && loader) {
    return labelText('tool.not_loaded_t2', { tool: tool.name, loader }, profile.labels);
  }
  return labelText('tool.not_visible', { tool: tool.name }, profile.labels);
}

/**
 * A call the kernel refused before its tool's own checks had it: post_tool reads it as
 * `reached: 'early_failure'`, then the call shows its failure. A post_tool `deny` or
 * `mutate { details }` settles it as on any failed call. Nothing here came from a tool, so the
 * failure guard reads none of it, and the model reads the failure as the kernel words it.
 */
export async function* settleEarlyFailure(
  base: ToolCallBase,
  failure: ToolFailure,
  stages: ToolStageSupport | undefined,
  call: { input: unknown; denied?: true },
): AsyncGenerator<
  TurnEvent,
  ToolExecuteSettlement & { failure: ToolFailure; modelResult: ModelToolResult }
> {
  let settled = failure;
  let denied = call.denied;
  let post: PostToolStageOutcome | undefined;
  if (stages) {
    post = yield* runPostToolStages({
      stages,
      toolName: base.name,
      callId: base.callId,
      input: call.input,
      callNotStarted: true,
      reached: 'early_failure',
      outputModel: formatToolFailureForModel(failure),
      activityFailed: failedActivityOf(base),
      ...requestField(base.request),
      failure,
      mutates: 'details',
    });
    if (post.deny) {
      settled = deniedFailure(post.deny);
      denied = true;
    } else if (post.mutate && 'details' in post.mutate) {
      settled = { ...failure, details: post.mutate.details };
    }
  }
  const modelResult = withItemNote(formatToolFailureForModel(settled), base.itemNote);
  yield failureEvent(base, settled, formatToolResult(modelResult));
  return {
    failure: settled,
    callNotStarted: true,
    modelResult,
    ...(denied ? { denied } : {}),
    ...stageSettlement(post),
  };
}

export async function* executeBuiltin(
  tool: { name: string; access: ToolAccess },
  ctx: ToolContext,
  base: ToolCallBase,
  snapshot: TurnToolSnapshot,
  call: { input: unknown; stages: ToolStageSupport | undefined },
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  yield toolEvent(base, { phase: 'running', access: tool.access });
  throwIfAborted(ctx.signal);
  const failure: ToolFailure = snapshot.builtins.includes(tool.name)
    ? {
        code: 'provider_native',
        kind: 'request',
        message: labelText('tool.provider_native', { tool: tool.name }, ctx.profile.labels),
      }
    : {
        code: 'not_loaded',
        kind: 'request',
        message: labelText('tool.builtin_not_enabled', { tool: tool.name }, ctx.profile.labels),
      };
  return yield* settleEarlyFailure(base, failure, call.stages, { input: call.input });
}

function registeredEligibilityFailure(args: {
  tool: RegisteredTool;
  profile: Profile;
  name: string;
  resume: ToolContext['resume'];
  snapshot?: TurnToolSnapshot;
  /** The tools visible when the call's step began; a tool loaded later in the step is not among them. */
  visible?: readonly ToolId[];
}): ToolFailure | undefined {
  const { tool, profile, name, resume, snapshot } = args;
  if (!profileToolAllow(profile).includes(name)) {
    return {
      code: 'not_allowed',
      kind: 'blocked',
      message: labelText('tool.not_allowed', { tool: name, profile: profile.id }, profile.labels),
    };
  }
  if (!snapshot) return undefined;
  const continuing = isResumeContinuation(resume);
  if (!continuing && !snapshot.gated.includes(name)) {
    return {
      code: 'not_gated',
      kind: 'request',
      message: labelText('tool.not_eligible', { tool: name }, profile.labels),
    };
  }
  if (!(args.visible ?? snapshot.visible).includes(name)) {
    // why: The model made a resumed call while its tool was on the list, and it may have left since.
    if (!continuing) {
      return {
        code: 'not_loaded',
        kind: 'request',
        message: notLoadedMessage(tool, profile),
      };
    }
  }
  return undefined;
}

/** A model's call that sets a field the input schema keeps from the model: the host fills those. */
function hostFieldsFailure(
  args: RegisteredToolCall,
  tool: { inputSchema: Record<string, unknown> },
  input: unknown,
): ToolFailure | undefined {
  if (!args.fromModel) return undefined;
  const notInputs = markedFieldsIn(tool.inputSchema, input);
  if (notInputs.length === 0) return undefined;
  return {
    code: 'invalid_input',
    kind: 'bad_response',
    message: labelText(
      'tool.input_host_fields',
      { tool: args.name, fields: notInputs.join(', ') },
      args.profile.labels,
    ),
    details: { notInputs },
  };
}

export function authorizeToolReplay(args: {
  tools: ToolRegistry;
  profile: Profile;
  name: string;
  resume: ToolContext['resume'];
  snapshot?: TurnToolSnapshot;
  /** The tools visible when the call began. */
  visible?: readonly ToolId[];
  outcome?: ToolOperationOutcome;
}): void {
  const tool = args.tools.get(args.name);
  if (!tool || tool.type === 'builtin') {
    throw new TheoremError('blocked', labelText('error.blocked'));
  }
  const failure = registeredEligibilityFailure({ ...args, tool });
  if (failure) throw new TheoremError(failure.kind, failure.message);
  if (args.outcome) authorizeSavedDisclosure(args, tool, args.outcome);
}

function authorizeSavedDisclosure(
  args: { tools: ToolRegistry; profile: Profile; snapshot?: TurnToolSnapshot },
  tool: RegisteredTool,
  outcome: ToolOperationOutcome,
): void {
  const blocked = () =>
    new TheoremError('blocked', labelText('detect.output_blocked', {}, args.profile.labels));
  const result = outcome.replay.modelResult;
  if (
    tool.type !== 'builtin' &&
    tool.exposeToModel === false &&
    result?.finding !== labelText('tool.completed_hidden', {}, args.profile.labels)
  )
    throw blocked();
  const guard = guardToolResult(
    outcome.event.tool.readBack ?? '',
    { event: outcome.event, output: outcome.replay.outputRaw },
    provenanceFor(tool, args.tools),
    resolveGuardrailPolicy(args.profile.guardrails),
    tool.type === 'builtin' ? undefined : toolBoundary('tool_output', tool.type),
    args.snapshot?.executable ?? [],
    args.profile.labels,
  );
  if (guard.event?.action === 'block' || guard.event?.action === 'redact') throw blocked();
}

/** Settles an outcome the kernel reached without a handler's own result: a remote body, or a sign-in. */
async function* settleBodyOutcome(args: {
  outcome: ToolBodyOutcome;
  tool: HttpToolDef | McpToolDef | FunctionToolDef;
  base: ToolCallBase;
  callId: string;
  safeInput: unknown;
  stages?: ToolStageSupport;
  guard: ResultGuard;
  labels: LabelOverrides | undefined;
  ctx: ToolContext;
}): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const { outcome, tool, base, callId, safeInput, stages, guard, labels, ctx } = args;
  const name = tool.name;

  if (outcome.kind === 'gated') {
    if (outcome.gate.kind === 'confirmation') {
      return { gated: outcome.gate, callNotStarted: true };
    }
    const gateReadBack = yield* emitGateSettlement({
      base,
      gate: outcome.gate,
      callId,
      toolName: name,
      labels,
    });
    return { gated: outcome.gate, callNotStarted: true, ...(gateReadBack ? { gateReadBack } : {}) };
  }
  if (outcome.kind === 'aborted') {
    const settled = yield* settleToolFailure(guard, base, abortedBeforeBody(name, labels), stages, {
      toolName: name,
      callId,
      input: safeInput,
      callNotStarted: true,
    });
    return { ...settled, aborted: outcome.aborted };
  }
  if (outcome.kind === 'failed') {
    return yield* settleToolFailure(guard, base, outcome.failure, stages, {
      toolName: name,
      callId,
      input: safeInput,
      callNotStarted: outcome.callNotStarted,
      ...(outcome.denied ? { denied: true } : {}),
    });
  }
  // why: a sign-in message is the kernel's, not the tool's result, so a hidden tool still says it.
  const hidden = tool.exposeToModel === false && !outcome.unauthenticated;
  const seen = (result: ModelToolResult) => (hidden ? hiddenResult(result.media, labels) : result);
  const named = tool.type !== 'function' && tool.media;
  return yield* settleToolCall({
    base,
    toolName: name,
    callId,
    input: safeInput,
    stages,
    guard,
    provisional: { outputRaw: outcome.outputRaw, modelResult: seen(outcome.modelResult) },
    sources: tool.sources,
    ...forModelOf(tool),
    ...(named
      ? {
          media: (output: unknown) =>
            fetchToolMedia(hidden ? shownEntries(named) : named, output, ctx, tool.imageLimits),
        }
      : {}),
    labels: tool.labels,
    labelName: ctx.labelName,
    reproject: makeReproject(
      (v) => parseToolOutput(tool.output, v),
      // why: A hook's edit replaces the value; the media the tool returned stays.
      (data) =>
        seen(withMedia(modelResultFromOutput(data, tool.outputSchema), outcome.modelResult.media)),
      labels,
    ),
  });
}

interface RegisteredToolCall {
  execution?: ToolExecutionCoordinator;
  background?: ToolBackgroundSupport;
  invocation?: unknown;
  onDispatch?: () => void;
  beginBody?: (preparedInput: unknown) => Promise<ToolOperationClaim | undefined>;
  tools: ToolRegistry;
  profile: Profile;
  name: string;
  input: unknown;
  callId: string;
  ctx: Omit<ToolContext, 'callId' | 'profile' | 'operationId'> & { operationId?: string };
  snapshot?: TurnToolSnapshot;
  stages?: ToolStageSupport;
  /** Omitted: the call is not traced. The span is handed to the tool as `ctx.traceparent`. */
  openSpan?: (name: string, attributes: TraceAttributes) => SpanHandle;
  /** Defaults to `turnReadBack`; a transport that sends something else (Live's `functionResponse`) passes its own. */
  readBack?: (settlement: ToolExecuteSettlement) => ToolCallEnd['result'];
  /** Runs agent tool calls; without it an agent tool fails as a type the transport can't run. */
  agents?: AgentCaller;
  /** The canary and system instruction of the turn the model called from, read for in the arguments. */
  scope?: DetectScope;
  /** The model made the call: a field its input schema keeps from the model is refused. */
  fromModel?: boolean;
  /** The item of this reply the call draws for the person; see `ToolCallRequest.renders`. */
  renders?: RenderedItem;
  /** Set for a traced call, whose span records what it cost. */
  meter?: ToolCostMeter;
}

function turnReadBack({ modelResult }: ToolExecuteSettlement): ToolCallEnd['result'] {
  return modelResult
    ? { text: formatToolResult(modelResult), parts: modelResult.parts }
    : undefined;
}

/** The service a sign-in gate's answer names, from the tool's own auth config. */
function signInService(tool: RegisteredTool, resume: ToolContext['resume']) {
  if (!resume?.signIn || tool.type === 'builtin' || tool.type === 'agent') return undefined;
  return fixedAuth(tool)?.service;
}

/** A tool's sign-in for this call; `pinCallAuth` has already picked one the input chooses. */
function fixedAuth(tool: Extract<RegisteredTool, { auth?: unknown }>) {
  if (typeof tool.auth !== 'function') return tool.auth;
  throw new TheoremError(
    'config',
    `Tool "${tool.name}" reached its sign-in before the call picked one`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

/**
 * The tool with the sign-in its `auth` function picks from this call's input, so the gate, the
 * resume and the notes all read one fixed sign-in. Input the schema refuses picks none; the call
 * then fails on its input before anything signs in.
 */
function pinCallAuth(
  tool: RegisteredTool,
  input: unknown,
): { tool: RegisteredTool } | { failure: ToolFailure } {
  if (tool.type !== 'function' || typeof tool.auth !== 'function') return { tool };
  try {
    return { tool: { ...tool, auth: toolAuthForCall(tool, input) } };
  } catch (err) {
    return { failure: functionHandlerFailure(err) };
  }
}

/**
 * A gate that was not answered. `abandoned`: the person sent a new message. `expired`: its time
 * limit passed; a sign-in names `service`, whose link expired. Each settles as `cancelled`.
 */
export function lapsedGateFailure(
  toolName: string,
  cause: 'abandoned' | 'expired',
  service: string | undefined,
  labels: LabelOverrides | undefined,
): ToolFailure {
  if (cause === 'abandoned') {
    return {
      code: 'cancelled',
      kind: 'cancelled',
      message: labelText('session.abandon_gated', { tool: toolName }, labels),
    };
  }
  return {
    code: 'expired',
    kind: 'cancelled',
    message: service
      ? labelText('sign_in.expired', { service }, labels)
      : labelText('session.gate_lapsed', { tool: toolName }, labels),
  };
}

/** `abandoned` and `expired` settle as `cancelled`. */
function refusalFailure(
  tool: RegisteredTool,
  resume: ToolContext['resume'],
  labels: LabelOverrides | undefined,
): ToolFailure {
  const service = signInService(tool, resume);
  const cause = resume?.cause ?? 'declined';
  if (cause === 'declined') {
    return {
      code: 'denied',
      kind: 'declined',
      message: service
        ? labelText('sign_in.declined', { service }, labels)
        : labelText('session.tool_denied', { tool: tool.name }, labels),
    };
  }
  return lapsedGateFailure(tool.name, cause, service, labels);
}

function resumeApproval(resume: ToolContext['resume']): boolean | undefined {
  if (isGateResumeGranted(resume)) return true;
  if (isGateResumeDenied(resume)) return false;
  return undefined;
}

function toolCallEnd(
  settlement: ToolExecuteSettlement,
  readBack: NonNullable<RegisteredToolCall['readBack']>,
  cost: ToolCallEnd['cost'],
): ToolCallEnd {
  const { failure } = settlement;
  const result = readBack(settlement);
  const outcome: ToolOutcome = settlement.gated
    ? 'gated'
    : settlement.aborted !== undefined && settlement.callNotStarted
      ? 'cancelled'
      : settlement.denied
        ? 'denied'
        : failure
          ? 'error'
          : settlement.awaiting
            ? 'paused'
            : 'ok';
  return {
    outcome,
    cost,
    ...(result ? { result } : {}),
    ...(!failure && 'outputRaw' in settlement ? { data: { value: settlement.outputRaw } } : {}),
    ...(failure ? { failure } : {}),
  };
}

/** What reading a call's arguments needs of the call. */
export type ArgumentsRead = Pick<RegisteredToolCall, 'tools' | 'profile' | 'name' | 'scope'> & {
  stages?: Pick<ToolStageSupport, 'reply'>;
};

/**
 * `input` as the call's tool gets it: read at `tool_arguments_<kind>`, then each field it makes for
 * the person read as the reply is. `args` is absent when a match stops the call; `content` is set
 * when the tool makes any.
 */
function readArguments(
  call: ArgumentsRead,
  tool: RegisteredTool | undefined,
  input: unknown,
): { args?: unknown; content?: ClientRenderableContent; events: GuardrailEvent[] } {
  const policy = resolveGuardrailPolicy(call.profile.guardrails);
  const provenance: Provenance = tool
    ? provenanceFor(tool, call.tools)
    : { origin: 'local', tool: call.name, depth: 1 };
  const inspected = inspectToolArguments(
    input,
    provenance,
    policy,
    toolArgumentsBoundary(call.tools, call.name),
    scopeOf(policy, call.scope ?? {}),
  );
  const events = inspected.event ? [inspected.event] : [];
  if (!('args' in inspected)) return { events };
  const { args } = inspected;
  const fields = tool ? renderedInputFields(tool) : [];
  if (fields.length === 0 || !isRecord(args)) return { args, events };
  const read = guardToolValue(
    contentOf(fields, args),
    provenance,
    policy,
    call.stages?.reply?.boundary ?? 'reply',
    { ...call.stages?.reply?.scope, tool: call.name },
  );
  if (read.event) events.push(read.event);
  if (!isRecord(read.value)) return { events };
  return { args: { ...args, ...read.value }, content: read.value, events };
}

/**
 * A call's arguments as its tool gets them, which is what the call's first
 * event shows the host: a detector's placeholder where it redacts, and none
 * when the call is stopped. A call no tool takes is read as a function tool's.
 */
export function shownToolArguments(
  call: ArgumentsRead & Pick<RegisteredToolCall, 'input'>,
): Record<string, unknown> {
  const tool = call.tools.get(call.name);
  const { args } = readArguments(call, tool, plainToolInput(call.input));
  return args !== null && typeof args === 'object' && !Array.isArray(args)
    ? (args as Record<string, unknown>)
    : {};
}

/** Runs one registered tool call as a stream of turn events and returns how it settled; when `openSpan` is given the call is recorded as a tool span that ends with the outcome. */
export async function* executeRegisteredTool(
  args: RegisteredToolCall,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  args = {
    ...args,
    ctx: { ...args.ctx, operationId: args.ctx.operationId ?? crypto.randomUUID() },
  };
  const operationId = args.ctx.operationId ?? crypto.randomUUID();
  // why: The call's own `demote` can take its tool off the list before a replay is checked.
  const visible = args.ctx.turn?.visible ?? (args.snapshot && [...args.snapshot.visible]);
  const detach = planDetach({
    tool: args.tools.get(args.name),
    input: args.input,
    support: args.background,
    base: { name: args.name, callId: args.callId, operationId },
    agents: args.agents,
    labels: args.profile.labels,
  });
  const events = coordinateTool(
    args.execution,
    {
      operationId,
      callId: args.callId,
      profileId: args.profile.id,
      toolId: args.name,
    },
    {
      input: args.input,
      resume: args.ctx.resume,
      snapshot: args.snapshot,
      context: args.invocation,
    },
    args.ctx.signal,
    (beginBody, hooks) =>
      executeTracedTool({
        ...args,
        ...(detach ? { openSpan: detach.trace.open } : {}),
        ctx: { ...args.ctx, signal: hooks.signal },
        ...(args.stages ? { stages: { ...args.stages, ...hooks } } : {}),
        beginBody: async (input) => {
          const claim = (await beginBody?.(input)) ?? (await args.beginBody?.(input));
          args.onDispatch?.();
          return claim;
        },
      }),
    (outcome) =>
      authorizeToolReplay({
        outcome,
        tools: args.tools,
        profile: args.profile,
        name: args.name,
        resume: args.ctx.resume,
        snapshot: args.snapshot,
        visible,
      }),
    {
      detach,
      labels: args.profile.labels,
      settle: (failure, how) => settleCoordinatedFailure(args, failure, how),
      changeTools: args.stages?.changeTools,
      keepsMedia: keepsMediaOf(args.tools.get(args.name)),
    },
  );
  return yield* drawnAgain(events, args.renders?.replaces);
}

/** `events`, with what the call made for the person saying which call first drew it. */
async function* drawnAgain(
  events: AsyncGenerator<TurnEvent, ToolExecuteSettlement>,
  replaces: string | undefined,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  if (replaces === undefined) return yield* events;
  try {
    for (;;) {
      const next = await events.next();
      if (next.done) return next.value;
      yield next.value.type === 'client_renderable' ? { ...next.value, replaces } : next.value;
    }
  } finally {
    await events.return({});
  }
}

/** A traced call's cost meter. An agent tool has none: its cost is on the spans of its own turn. */
function costMetering(
  tool: RegisteredTool | undefined,
  beginBody: RegisteredToolCall['beginBody'],
) {
  const meter = tool?.type === 'agent' ? undefined : toolCostMeter();
  return {
    meter,
    cost: (): ToolCallEnd['cost'] => meter?.cost() ?? 'nested',
    // why: Every transport takes the claim right before it sends, so a taken claim is a sent call.
    beginBody: async (input: unknown) => {
      const claim = await beginBody?.(input);
      meter?.markSent();
      return claim;
    },
  };
}

async function* executeTracedTool(
  args: RegisteredToolCall,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const tool = args.tools.get(args.name);
  if (!args.openSpan) {
    return yield* runRegisteredTool(args, tool);
  }
  const trace = startToolTrace(args.openSpan, {
    name: args.name,
    callId: args.callId,
    call: { arguments: toolCallArguments(plainToolInput(args.input)) },
    origin: tool ? originOfTool(tool, args.tools) : undefined,
    permission: tool && 'permission' in tool ? tool.permission : undefined,
    approved: resumeApproval(args.ctx.resume),
    step: args.ctx.turn?.step,
  });
  const { meter, cost, beginBody } = costMetering(tool, args.beginBody);
  const exec = runRegisteredTool(
    {
      ...args,
      meter,
      beginBody,
      ctx: { ...args.ctx, traceparent: trace.span.traceparent() },
      ...(args.stages ? { stages: { ...args.stages, span: trace.span } } : {}),
    },
    tool,
  );
  try {
    for (;;) {
      const next = await exec.next();
      if (next.done) {
        trace.end(toolCallEnd(next.value, args.readBack ?? turnReadBack, cost()));
        return next.value;
      }
      trace.observe(next.value);
      yield next.value;
    }
  } catch (err) {
    trace.end(
      isAbortError(err)
        ? { outcome: 'cancelled', cost: cost() }
        : { outcome: 'error', thrown: err, cost: cost() },
    );
    throw err;
  } finally {
    // why: The host stopped reading mid-call.
    if (!trace.span.ended) {
      trace.end({ outcome: 'cancelled', cost: cost() });
      await exec.return({});
    }
  }
}

/** A call's identity as its events show it, and the input its stages read. */
function callShape(
  args: Pick<RegisteredToolCall, 'profile' | 'name' | 'callId' | 'ctx' | 'input' | 'renders'>,
  tool: RegisteredTool | undefined,
) {
  const { profile, name, callId } = args;
  const { input } = splitBackground(tool?.type === 'builtin' ? undefined : tool, args.input);
  const safeInput = plainToolInput(tool ? splitReplaces(tool, input).input : input);
  const operationId = args.ctx.operationId ?? crypto.randomUUID();
  const base: ToolCallBase & { operationId: string } = {
    name,
    callId,
    operationId,
    ...(args.renders === undefined
      ? {}
      : {
          itemNote: labelText(
            'tool.renderable_number',
            { tool: name, number: String(args.renders.number) },
            profile.labels,
          ),
        }),
    activityFailed: failedActivity(
      name,
      profile.labels,
      tool?.labels,
      safeInput,
      args.ctx.labelName,
    ),
    ...requestField(requestOf(tool?.labels, safeInput, args.ctx.labelName)),
  };
  return { safeInput, operationId, base };
}

/**
 * A call the coordinator failed outside the run (its store crashed, its body threw past the reply,
 * it was stopped), settled through `post_tool` as the run settles one. A call the kernel refused
 * before its tool had it is an early failure; any other reached its tool.
 */
export function settleCoordinatedFailure(
  args: RegisteredToolCall,
  failure: ToolFailure,
  how: SettleFailedCallFacts,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const { profile, name, callId, snapshot } = args;
  const stages = args.stages && {
    ...args.stages,
    signal: how.signal,
    changeTools: how.changeTools,
  };
  const tool = args.tools.get(name);
  const { safeInput, operationId, base } = callShape(args, tool);
  if (how.reached === 'early_failure') {
    return settleEarlyFailure(base, failure, stages, { input: safeInput });
  }
  if (!tool) throw operationBroken(`The call to ${name} reached a tool that is not registered`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  const ctx = { ...args.ctx, signal: how.signal, callId, profile, operationId };
  return settleToolFailure(
    resultGuard(args.tools, tool, ctx, snapshot, undefined),
    base,
    failure,
    stages,
    {
      toolName: name,
      callId,
      input: safeInput,
      callNotStarted: how.callNotStarted,
    },
  );
}

/**
 * The tool the call names, or the failure when none is registered or it was withdrawn from the step:
 * the step only answers, or the loop guard has closed the tool. That reason comes before any fault in
 * the call itself, since a call put right would not run either.
 */
function offeredTool(
  {
    profile,
    name,
    ctx,
    fromModel,
  }: Pick<RegisteredToolCall, 'profile' | 'name' | 'ctx' | 'fromModel'>,
  tool: RegisteredTool | undefined,
): { tool: RegisteredTool } | { failure: ToolFailure } {
  if (!tool) {
    return {
      failure: {
        code: 'unknown_tool',
        kind: 'request',
        message: labelText('tool.not_registered', { tool: name }, profile.labels),
      },
    };
  }
  if (ctx.turn?.mustAnswer) {
    return {
      failure: {
        code: 'not_offered',
        kind: 'request',
        message: labelText('tool.not_offered', { tool: name }, profile.labels),
      },
    };
  }
  const closed = fromModel
    ? closedToolFailure({
        guard: profileToolsLoopGuard(profile),
        calls: ctx.turn?.calls,
        tool: name,
        labels: profile.labels,
      })
    : undefined;
  return closed ? { failure: closed } : { tool };
}

/** Why the call may not run as it was made, or `undefined` when it may. The first reason counts. */
function callEligibilityFailure(
  args: RegisteredToolCall,
  tool: Exclude<RegisteredTool, { type: 'builtin' }>,
  safeInput: ReturnType<typeof callShape>['safeInput'],
): ToolFailure | undefined {
  const { profile, name, ctx, snapshot } = args;
  const refused =
    registeredEligibilityFailure({
      tool,
      profile,
      name,
      resume: ctx.resume,
      snapshot,
      visible: ctx.turn?.visible,
    }) ?? hostFieldsFailure(args, tool, safeInput);
  if (refused || !args.fromModel) return refused;
  const replaces =
    args.renders === undefined && rendersInput(tool)
      ? replacesFailure(tool, args.input, profile.labels)
      : undefined;
  return (
    replaces ??
    sameCallFailure({
      guard: profileToolsLoopGuard(profile),
      calls: ctx.turn?.calls,
      tool: name,
      input: args.input,
      labels: profile.labels,
    })
  );
}

async function* runRegisteredTool(
  args: RegisteredToolCall,
  registered: RegisteredTool | undefined,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const { profile, name, callId, ctx, snapshot, stages } = args;
  const { safeInput, operationId, base: shape } = callShape(args, registered);
  let base = shape;
  const offered = offeredTool(args, registered);
  if ('failure' in offered) {
    return yield* settleEarlyFailure(base, offered.failure, stages, { input: safeInput });
  }
  let { tool } = offered;
  if (tool.type === 'builtin') {
    if (!snapshot) {
      const failure: ToolFailure = {
        code: 'provider_native',
        kind: 'request',
        message: labelText('tool.builtin_needs_snapshot', { tool: name }, profile.labels),
      };
      return yield* settleEarlyFailure(base, failure, stages, { input: safeInput });
    }
    const fullCtx: ToolContext = { ...ctx, callId, profile, operationId };
    return yield* executeBuiltin(tool, fullCtx, base, snapshot, { input: safeInput, stages });
  }

  const eligibility = callEligibilityFailure(args, tool, safeInput);
  if (eligibility) {
    return yield* settleEarlyFailure(base, eligibility, stages, { input: safeInput });
  }
  const pinned = pinCallAuth(tool, safeInput);
  if ('failure' in pinned) {
    return yield* settleEarlyFailure(base, pinned.failure, stages, { input: safeInput });
  }
  tool = pinned.tool;

  if (isGateResumeDenied(ctx.resume)) {
    return yield* settleToolFailure(
      resultGuard(args.tools, tool, { ...ctx, callId, profile, operationId }, snapshot, stages),
      base,
      refusalFailure(tool, ctx.resume, profile.labels),
      stages,
      { toolName: name, callId, input: safeInput, callNotStarted: true, denied: true },
    );
  }

  const fullCtx: ToolContext = {
    ...ctx,
    callId,
    profile,
    operationId,
    ...(args.renders ? { renders: args.renders } : {}),
  };
  const policy = resolveGuardrailPolicy(profile.guardrails);
  const provenance = provenanceFor(tool, args.tools);

  const argsStart = performance.now();
  const inspected = readArguments(args, tool, safeInput);
  recordToolCheck(
    stages?.span,
    'tool_arguments',
    performance.now() - argsStart,
    inspected.events[0],
  );
  for (const guardrail of inspected.events) yield { type: 'guardrail', guardrail };
  if (!('args' in inspected)) {
    const failure: ToolFailure = {
      code: 'arguments_blocked',
      kind: 'blocked',
      message: labelText('detect.call_blocked', {}, profile.labels),
    };
    return yield* settleEarlyFailure(base, failure, stages, { input: safeInput, denied: true });
  }

  if (inspected.content) base = { ...base, content: inspected.content };

  const stopped = yield* settleTaint({
    tool,
    input: inspected.args,
    access: decidedAccessForCall(tool, inspected.args),
    ctx: fullCtx,
    base,
    provenance,
    policy,
    stages,
  });
  if (stopped) return stopped;

  return yield* settleByType(
    args.tools,
    tool,
    inspected.args,
    fullCtx,
    base,
    snapshot,
    stages,
    args.agents,
    args.beginBody,
    args.meter,
  );
}

/**
 * The call's settlement when a taint check stops it: refused, or held for the user's answer.
 * Both checks run first, so a call either rule holds asks the user once.
 */
async function* settleTaint(args: {
  tool: Parameters<typeof gateDetails>[0] & { name: string };
  input: unknown;
  /** The access the call is decided by. */
  access: ToolAccess;
  ctx: ToolContext;
  base: ToolCallBase;
  provenance: Provenance;
  policy: ResolvedGuardrailPolicy;
  stages: ToolStageSupport | undefined;
}): AsyncGenerator<TurnEvent, ToolExecuteSettlement | undefined> {
  const { tool, input, ctx, base, policy, stages } = args;
  const { labels } = ctx.profile;
  const checks = [
    {
      stage: 'taint' as const,
      refused: { kind: 'blocked', code: 'tainted_turn' } as const,
      run: () => checkTaintGate(ctx.turn?.taint, args.access, policy, labels),
    },
    {
      stage: 'destination' as const,
      refused: { kind: 'blocked', code: 'remote_destination' } as const,
      run: () => checkDestinationGate(ctx.turn?.destinations, input, policy, labels),
    },
  ];
  const asks: string[] = [];
  for (const check of checks) {
    const { verdict, confirm } = yield* runCallCheck(
      check.stage,
      check.run,
      args.provenance,
      stages?.span,
    );
    if (verdict.action === 'block') {
      const failure: ToolFailure = { ...check.refused, message: verdict.rejection };
      return yield* settleEarlyFailure(base, failure, stages, { input, denied: true });
    }
    if (confirm) asks.push(confirm);
  }
  if (asks.length === 0 || isGateResumeGranted(ctx.resume)) return undefined;
  const gate: ToolGate = {
    kind: 'confirmation',
    tool: tool.name,
    summary: asks.join(' '),
    ...gateDetails(tool, input, args.ctx.labelName, args.access),
  };
  yield* emitGateSettlement({
    base,
    gate,
    callId: ctx.callId,
    toolName: tool.name,
    labels,
  });
  return { gated: gate, callNotStarted: true };
}

/**
 * An agent tool runs as a function tool whose handler is the called agent's
 * turn, so input checks, gates, stages, and the result guard are the same. The
 * agent's reply streams as the call's drafts and its other events as its
 * `progress`, and its usage rides on the call's last phase.
 */
async function* executeAgentTool(args: {
  tools: ToolRegistry;
  tool: RegisteredAgentTool;
  safeInput: unknown;
  ctx: ToolContext;
  base: ToolCallBase;
  snapshot: TurnToolSnapshot | undefined;
  stages: ToolStageSupport | undefined;
  agents: AgentCaller | undefined;
  beginBody?: (preparedInput: unknown) => Promise<ToolOperationClaim | undefined>;
}): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const { tool, ctx, base, agents } = args;
  if (!agents) {
    const failure: ToolFailure = {
      code: 'unknown_tool',
      kind: 'unsupported',
      message: labelText('tool.unsupported_type', { tool: tool.name }, ctx.profile.labels),
    };
    return yield* settleEarlyFailure(base, failure, args.stages, { input: args.safeInput });
  }
  let tokens: TurnTokens | undefined;
  const span = args.stages?.span;
  // why: A hook's crash goes to the host as its own event, never inside the call's progress.
  const crashes: TurnEvent[] = [];
  const handler = async function* (
    input: unknown,
    handlerCtx: ToolContext,
  ): AsyncGenerator<ToolStreamEvent<AgentToolOutput>> {
    const run = agents.run({
      tool,
      callId: handlerCtx.callId,
      // why: Checked against the tool's input schema before the handler runs.
      input: input as AgentToolInput,
      caller: handlerCtx.profile,
      ...(span ? { span } : {}),
      ...(handlerCtx.signal ? { signal: handlerCtx.signal } : {}),
      ...(args.stages?.steers ? { steers: args.stages.steers } : {}),
    });
    // why: A retry, or a resend that withdraws words, throws away part of the reply drafted so far;
    // the drafts stop there, and the output arrives whole.
    let retried = false;
    const seen: TurnEvent[] = [];
    for (;;) {
      const next = await run.next();
      if (next.done) {
        tokens = next.value.tokens;
        if ('failure' in next.value) throw new ToolFailed(next.value.failure);
        yield { kind: 'complete', output: next.value.output };
        return;
      }
      const event = next.value;
      if (event.type === 'hook_failed') {
        crashes.push(event);
        continue;
      }
      if (event.type === 'tokens' || event.type === 'tool') {
        seen.push(event);
        const spent = sumTurnTokens(seen);
        // why: A stopped agent throws before it returns its usage.
        if (spent) args.stages?.spent?.(spent);
      }
      if (event.type === 'attempt' || (event.type === 'resend' && event.reply === 'retracted')) {
        retried = true;
      }
      if (event.type === 'text' || event.type === 'structured_draft') {
        if (!retried) yield { kind: 'draft', text: event.text };
        continue;
      }
      yield { kind: 'progress', data: { agent: tool.profile, event } };
    }
  };
  // why: Its hooks take `AgentToolInput`, which the input schema has already checked.
  const outputSchema = agentOutputSchema(
    tool.outputSchema,
    args.tools.structuredReplies(tool.profile),
  );
  const asFunction = { ...tool, type: 'function', handler, outputSchema } as FunctionToolDef;
  const exec = executeFunction(
    args.tools,
    asFunction,
    args.safeInput,
    ctx,
    base,
    args.snapshot,
    args.stages,
    tool,
    args.beginBody,
  );
  for (;;) {
    const next = await exec.next();
    yield* crashes.splice(0);
    if (next.done) return next.value;
    yield withAgentTokens(next.value, base.callId, tokens);
  }
}

/** The called agent's usage on the call's `complete` or `error` phase. */
function withAgentTokens(
  event: TurnEvent,
  callId: string,
  tokens: TurnTokens | undefined,
): TurnEvent {
  if (!tokens || event.type !== 'tool' || event.tool.callId !== callId) return event;
  const { tool } = event;
  if (tool.phase !== 'complete' && tool.phase !== 'error') return event;
  return { ...event, tool: { ...tool, tokens } };
}

async function* settleByType(
  tools: ToolRegistry,
  tool: RegisteredTool,
  safeInput: unknown,
  fullCtx: ToolContext,
  base: ToolCallBase,
  snapshot: TurnToolSnapshot | undefined,
  stages: ToolStageSupport | undefined,
  agents: AgentCaller | undefined,
  beginBody?: (preparedInput: unknown) => Promise<ToolOperationClaim | undefined>,
  meter?: ToolCostMeter,
): AsyncGenerator<TurnEvent, ToolExecuteSettlement> {
  const { name } = tool;
  if (tool.type === 'function') {
    return yield* executeFunction(
      tools,
      tool,
      safeInput,
      fullCtx,
      base,
      snapshot,
      stages,
      undefined,
      beginBody,
      meter,
    );
  }
  if (tool.type === 'agent') {
    return yield* executeAgentTool({
      tools,
      tool,
      safeInput,
      ctx: fullCtx,
      base,
      snapshot,
      stages,
      agents,
      beginBody,
    });
  }

  if (tool.type !== 'http' && tool.type !== 'mcp') {
    const failure: ToolFailure = {
      code: 'unknown_tool',
      kind: 'request',
      message: labelText('tool.unsupported_type', { tool: name }, fullCtx.profile.labels),
    };
    return yield* settleEarlyFailure(base, failure, stages, { input: safeInput });
  }
  const guard = resultGuard(tools, tool, fullCtx, snapshot, stages);
  const body: ToolBodyOutcome =
    tool.type === 'http'
      ? yield* executeHttpTool(
          tool,
          safeInput,
          fullCtx,
          base,
          stages,
          beginBody,
          new HandlerEvents(base, guard.handlerEvents(stages?.drafts === true)),
        )
      : yield* executeMcpTool(tool, safeInput, fullCtx, base, stages, tools.mcpSessions, beginBody);
  // why: The kernel's own not-signed-in note is not the tool's output, so it has no price.
  if (meter && body.kind === 'ok' && !body.unauthenticated) {
    yield* meter.price(base, tool.cost, body.outputRaw);
  }
  return yield* settleBodyOutcome({
    outcome: body,
    ctx: fullCtx,
    tool,
    base,
    callId: base.callId,
    safeInput,
    stages,
    guard,
    labels: fullCtx.profile.labels,
  });
}

/** Every tool returns through here, so a new tool type cannot skip the fence, detection, or provenance label. */
interface GuardInputs {
  provenance: Provenance;
  policy: ReturnType<typeof resolveGuardrailPolicy>;
  /** Absent for a provider builtin, whose text crosses no boundary. */
  kind: ToolKind | undefined;
  callableTools: readonly string[];
  labels: LabelOverrides | undefined;
  span: SpanHandle | undefined;
}

/**
 * A remote server writes its own error strings, so a failure's message is read
 * at `tool_failure_<kind>` before the kernel frames it for the model as a system
 * report. A blocked message is replaced by the labels' words. Its details are
 * the tool's too, so they are read at the same boundary as a result's data is;
 * blocked details settle the call as `output_blocked`. The frame is the kernel's
 * own text and is not read again.
 */
function* guardFailure(
  failure: ToolFailure,
  guard: GuardInputs,
): Generator<TurnEvent, GuardedResult> {
  const start = performance.now();
  const boundary = guard.kind && toolBoundary('tool_failure', guard.kind);
  const checked = guardToolFailureText(failure.message, guard.provenance, guard.policy, boundary);
  recordToolCheck(guard.span, 'tool_failure', performance.now() - start, checked.event);
  if (checked.event) {
    yield { type: 'guardrail', guardrail: checked.event };
  }
  const message = checked.text ?? labelText('detect.output_blocked', {}, guard.labels);
  const framed = frameToolFailure({ ...failure, message });
  const read = yield* readBack(framed, guard, boundary, checked.suspicious, 'data');
  if (read) return { modelResult: read };
  const withheld = blockedOutput(guard);
  return { modelResult: yield* reportFailure(withheld, guard, checked.suspicious), withheld };
}

/** The failure a call settles as when the guard blocks what the model would read of it. */
function blockedOutput(guard: GuardInputs): ToolFailure {
  return {
    code: 'output_blocked',
    kind: 'blocked',
    message: labelText('detect.output_blocked', {}, guard.labels),
  };
}

/**
 * A failure framed for the model in the kernel's own words, fenced and labelled like any result.
 * `suspicious` is what `injection` found in a remote failure's message, which raises taint as a
 * result's does.
 */
function* reportFailure(
  failure: ToolFailure,
  guard: GuardInputs,
  suspicious?: GuardrailHit[],
): Generator<TurnEvent, ModelToolResult> {
  const framed = frameToolFailure(failure);
  return (yield* readBack(framed, guard, undefined, suspicious)) ?? framed;
}

/** A result read at `tool_output_<kind>`. A blocked one settles as a failed call the model is told about. */
function* guardResult(
  result: ModelToolResult,
  guard: GuardInputs,
): Generator<TurnEvent, GuardedResult> {
  const boundary = guard.kind && toolBoundary('tool_output', guard.kind);
  const texts = yield* readTextParts(result, guard, boundary);
  const read = texts && (yield* readBack(texts, guard, boundary));
  if (read) return { modelResult: read };
  const withheld = blockedOutput(guard);
  return { modelResult: yield* reportFailure(withheld, guard), withheld };
}

/**
 * `result` with the text parts the model reads beside its read-back read at `boundary`, each
 * match set to `redact` replaced; `undefined` when a match blocks them.
 */
function* readTextParts(
  result: ModelToolResult,
  guard: GuardInputs,
  boundary: ToolBoundary | undefined,
): Generator<TurnEvent, ModelToolResult | undefined> {
  const media = result.media;
  // invariant: a hidden tool's media is for the person only; the model reads none of it.
  if (result.hidden) return result;
  const texts = media?.map(partText) ?? [];
  if (!media || texts.every((text) => text === null)) return result;
  const read = guardToolValue(texts, guard.provenance, guard.policy, boundary, {
    callable: guard.callableTools,
  });
  if (read.event) yield { type: 'guardrail', guardrail: read.event };
  if (!('value' in read)) return undefined;
  const kept = keptTexts.safeParse(read.value);
  if (!kept.success || kept.data.length !== media.length) {
    throw new TheoremError('internal', 'A guard changed the shape of the text parts it read'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  const { media: _media, parts: _parts, ...rest } = result;
  return withMedia(
    rest,
    media.map((part, index) => {
      const text = kept.data[index];
      if (typeof text !== 'string') return part;
      if (part.type === 'text') return { ...part, text };
      return 'data' in part
        ? { ...part, data: rewriteTextFile(part.mimeType, part.data, text) }
        : part;
    }),
  );
}

/**
 * What the model reads of the parts a call's `complete` event carries, for a call another process
 * ran (`answerToolCall`): its pictures, audio and video. `undefined` for a hidden tool or none.
 * why: the event's parts were read for the person (`tool_shown`), so a text part or a text file,
 * which the guards read for the model apart, stays with the person; bytes no guard reads are the
 * same for both.
 */
export function answeredModelParts(
  tool: Extract<ToolPhaseEvent, { phase: 'complete' }>,
): InteractionPart[] | undefined {
  if (tool.hidden || !tool.parts) return undefined;
  const parts = readParts(tool.parts.filter((part) => partText(part) === null));
  return parts.length > 0 ? parts : undefined;
}

/** The text the detectors read in a part: a text part's words, or a text file's decoded bytes. */
function partText(part: ToolOutputPart): string | null {
  if (part.type === 'text') return part.text;
  return 'data' in part && isTextFile(part.mimeType)
    ? textFileText(part.mimeType, part.data)
    : null;
}

const keptTexts = z.array(z.string().nullable());

/** The parts the person is shown, each read at `tool_shown_<kind>` with a text file's bytes decoded; a blocked one is left out. */
function* showParts(
  parts: readonly ToolOutputPart[],
  guard: GuardInputs,
): Generator<TurnEvent, ToolOutputPart[]> {
  const boundary = guard.kind && toolBoundary('tool_shown', guard.kind);
  const shown: ToolOutputPart[] = [];
  for (const part of parts) {
    const file = 'data' in part ? part : undefined;
    // why: a text file's bytes are read decoded; other bytes are not text the detectors read. Every other field of the part is read as it is shown.
    const text = file ? partText(file) : null;
    const checked = guardToolValue(
      file ? readable(file, text) : part,
      guard.provenance,
      guard.policy,
      boundary,
    );
    if (checked.event) yield { type: 'guardrail', guardrail: checked.event };
    if (!('value' in checked)) continue;
    const kept = toolOutputPartRecord.safeParse(
      file && isRecord(checked.value)
        ? { ...checked.value, data: shownData(checked.value.data, text, file) }
        : checked.value,
    );
    if (!kept.success) {
      throw new TheoremError('internal', 'A guard changed the shape of a part it read'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    shown.push(kept.data);
  }
  return shown;
}

/** The output with each text file in its `parts` decoded, so the person's view of it is read as its parts are. */
function withFileTexts(output: unknown): unknown {
  if (!isRecord(output) || !Array.isArray(output.parts)) return output;
  return {
    ...output,
    parts: output.parts.map((part) => {
      const text = isFilePart(part) ? partText(part) : null;
      return text === null ? part : { ...part, data: text };
    }),
  };
}

/** The read output with each text file's text encoded again, at the parts `output` held as files. */
function shownFiles(read: unknown, output: unknown): unknown {
  if (!isRecord(read) || !Array.isArray(read.parts) || !isRecord(output)) return read;
  const given = Array.isArray(output.parts) ? output.parts : [];
  return {
    ...read,
    parts: read.parts.map((part, index) => {
      const file = given[index];
      if (!isFilePart(file) || !isRecord(part) || typeof part.data !== 'string') return part;
      const text = partText(file);
      return text === null
        ? part
        : { ...part, data: rewriteTextFile(file.mimeType, file.data, part.data) };
    }),
  };
}

/** A part with bytes as the detectors read it: a text file's bytes as its text, other bytes left out. */
function readable({ data: _data, ...fields }: { data: string }, text: string | null): unknown {
  return text === null ? fields : { ...fields, data: text };
}

/** Whether `value` is a part that carries bytes. */
function isFilePart(value: unknown): value is ToolOutputPart & { data: string; mimeType: string } {
  return (
    isRecord(value) &&
    value.type !== 'text' &&
    typeof value.data === 'string' &&
    typeof value.mimeType === 'string'
  );
}

/** A shown part's bytes after its read: a text file's read text encoded again, any other part's bytes as they were. */
function shownData(
  read: unknown,
  text: string | null,
  given: { mimeType: string; data: string },
): unknown {
  if (text === null) return given.data;
  return typeof read === 'string' ? rewriteTextFile(given.mimeType, given.data, read) : read;
}

/** What the person is shown of `value`, read at `tool_shown_<kind>`; a blocked one is the labels' words. */
function* showValue(value: unknown, guard: GuardInputs): Generator<TurnEvent, unknown> {
  const boundary = guard.kind && toolBoundary('tool_shown', guard.kind);
  const shown = guardToolValue(value, guard.provenance, guard.policy, boundary);
  if (shown.event) yield { type: 'guardrail', guardrail: shown.event };
  return 'value' in shown ? shown.value : labelText('detect.shown_blocked', {}, guard.labels);
}

/** What the model reads of `result`, or `undefined` when a match at `boundary` blocks it. */
function* readBack(
  result: ModelToolResult,
  guard: GuardInputs,
  boundary: ToolBoundary | undefined,
  carried?: GuardrailHit[],
  read?: 'data',
): Generator<TurnEvent, ModelToolResult | undefined> {
  const { provenance, span } = guard;
  const start = performance.now();
  const guarded = guardToolResult(
    result.finding,
    result.data,
    provenance,
    guard.policy,
    boundary,
    guard.callableTools,
    guard.labels,
    carried,
    read,
  );
  recordToolCheck(span, 'tool_result', performance.now() - start, guarded.event);
  if (guarded.event) {
    yield { type: 'guardrail', guardrail: guarded.event };
  }
  if (guarded.text === undefined) return undefined;
  return {
    ...result,
    modelText: guarded.text,
    provenance,
    ...(guarded.suspicious ? { suspicious: guarded.suspicious } : {}),
  };
}

export type { RegisteredToolCall, ToolStageSupport };
export { startToolExecution };
