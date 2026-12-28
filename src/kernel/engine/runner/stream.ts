import type { Boundary } from '../../../guardrails/boundaries.ts';
import { isStreamedCanaryEvent, type StreamedReplyEvent } from '../../../guardrails/canary.ts';
import {
  type Detection,
  detectEvent,
  leakScopeOf,
  scopeOf,
} from '../../../guardrails/detect-at.ts';
import {
  eventLeak,
  isPromptLeakHit,
  promptLeakReason,
  WITHHELD_REASON,
} from '../../../guardrails/egress.ts';
import type { GivenUrls } from '../../../guardrails/egress-urls.ts';
import { TheoremError, throwIfAborted, toErrorEvent } from '../../../guardrails/error.ts';
import { guardrailFromHits, guardrailTurnEvent } from '../../../guardrails/events.ts';
import { resolveGuardrailPolicy } from '../../../guardrails/policy.ts';
import {
  createDraftGate,
  createOutboundProgressiveGate,
  DraftReader,
  type ProgressiveYieldGate,
  type ProgressiveYieldResult,
} from '../../../guardrails/progressive-yield.ts';
import { EGRESS_RULES } from '../../../guardrails/rules.ts';
import {
  type ThoughtGuard,
  type ThoughtRelease,
  thoughtGuardFor,
} from '../../../guardrails/thought-guard.ts';
import type { OwnTools } from '../../../guardrails/tool-leak.ts';
import type {
  GuardrailContext,
  GuardrailHit,
  ResolvedGuardrailPolicy,
} from '../../../guardrails/types.ts';
import { ANSWER_TOOL, answersByTool } from '../../answer-tool.ts';
import { profileTurnOutputs } from '../../registry/profile-outputs.ts';
import {
  contentOf,
  type RenderedItems,
  renderedInputFields,
  splitReplaces,
} from '../../tools/client-renderable.ts';
import { toolArgumentsBoundary } from '../../tools/execute.ts';
import type { ToolRegistry } from '../../tools/registry.ts';
import type { TurnEventOf } from '../../turn-events.ts';
import type {
  ModelEvent,
  ModelRequest,
  Profile,
  ResolvedGeneration,
  TurnEvent,
  TurnModel,
} from '../../types.ts';
import { partialJsonObject } from '../../util/partial-json.ts';
import type { CallTrace, StreamCheck } from '../turn-trace.ts';

/** What the stream yields to the step runner: every provider event but `response`, which only the trace reads. */
export type StreamEvent = Exclude<ModelEvent, { type: 'response' }>;

interface OutboundStreamControl {
  /** Stop releasing text/media to the host; keep recording for egress. */
  withholdVisible: boolean;
  /**
   * The canary opening the turn's earlier steps ended on (`canaryCarry`): read
   * in front of this call's reply, and replaced by where this call ends.
   */
  canaryCarry?: string;
  /** System-prompt leak hits this call withheld under a host policy; they pin its verdict. */
  promptLeaks?: GuardrailHit[];
  /** What the turn's thoughts so far ended on (`ThoughtGuard.carryOut`): read in front of this call's, and replaced. */
  thoughtCarry?: string;
  /** Each tool call's arguments as this call's drafts wrote them, before any gate, by call id. */
  toolDrafts?: ReadonlyMap<string, { name: string; text: string }>;
}

/** Whether an event is a thought the profile keeps from the host. */
function keepsThought(event: ModelEvent, profile: Profile): boolean {
  return (
    event.type === 'thought' && profileTurnOutputs(profile)?.streaming?.streamThoughts === false
  );
}

/**
 * A leak in an event that is not the reply's text ends the turn there: the
 * event never reaches the host, and it has no text to replace.
 */
function* yieldLeakStop(hits: GuardrailHit[]): Generator<StreamEvent> {
  if (hits.some((hit) => hit.rule === EGRESS_RULES.providerToolLeak)) {
    yield* yieldDeltaBlock(hits);
  } else {
    yield* yieldDetected('reply', { action: 'block', hits });
  }
  const reason = promptLeakReason(hits);
  yield toErrorEvent(new TheoremError('safety', reason));
  // why: The turn ends because our guardrail blocked the output, not because the model finished.
  const native =
    reason === WITHHELD_REASON.canary
      ? 'canary'
      : reason === WITHHELD_REASON.promptEcho
        ? 'prompt_echo'
        : 'provider_tool_leak';
  yield { type: 'done', stop: { kind: 'filtered', native } };
}

function* yieldDeltaBlock(hits: GuardrailHit[]): Generator<StreamEvent> {
  const guardrail = guardrailFromHits('output_delta', 'untrusted', hits, 'block');
  if (guardrail) {
    yield guardrail;
  }
}

/** What `guardrails.detect` found at `boundary` in text released as it streamed. */
function* yieldDetected(
  boundary: Boundary,
  found: Pick<Detection, 'action' | 'hits'> | undefined,
): Generator<StreamEvent> {
  const event = found && detectEvent(boundary, found, undefined, STREAMED_STAGE[boundary]);
  if (event) yield guardrailTurnEvent(event);
}

/** The stage a boundary reports under while its text streams, where that is not its own. */
const STREAMED_STAGE: Partial<Record<Boundary, 'output_delta'>> = { reply: 'output_delta' };

/** What the guard released, after the events saying what was found in it and omitted from it. */
function* yieldThought(
  { text, hits, found }: ThoughtRelease,
  event: StreamEvent & { type: 'thought' },
): Generator<StreamEvent> {
  yield* yieldDetected('thought', found);
  const guardrail = guardrailFromHits('thought', 'untrusted', hits, 'redact');
  if (guardrail) yield guardrail;
  if (text) yield { ...event, text };
}

/** The thought held at the end of a call, and what the next call's thoughts read on from. */
function* flushThoughts(
  thoughts: ThoughtGuard | undefined,
  control: OutboundStreamControl | undefined,
): Generator<StreamEvent> {
  if (!thoughts) return;
  yield* yieldThought(thoughts.flush(), { type: 'thought', text: '' });
  if (control) control.thoughtCarry = thoughts.carryOut();
}

/** Host-visible output a mid-stream block withholds. A thought is never withheld, only omitted from. */
function isWithheldOnBlock(event: ModelEvent): boolean {
  return event.type === 'text' || event.type === 'media';
}

export type ShownGeneration = Pick<ResolvedGeneration, 'structured' | 'stream' | 'tools'>;

/**
 * An event as the host gets it, or nothing. On a turn that answers through a response format, the
 * text is that output's JSON: under `sse` it goes out as `structured_draft`, and under `buffered`
 * not at all, since the `structured` event is the reply whole. The turn keeps it as text, which its
 * checks, repairs and history read. On a turn that answers by tool, the text is progress.
 */
function shownToHost(event: TurnEvent, generation: ShownGeneration): TurnEvent | undefined {
  if (!generation.structured || answersByTool(generation) || event.type !== 'text') return event;
  return generation.stream === false ? undefined : { type: 'structured_draft', text: event.text };
}

/**
 * A step's events as the host gets them (`shownToHost`), with a structured reply's drafts read
 * first at `reply_structured`, where the whole is read. The drafts are the reply's text, or the
 * answer tool's arguments as the model writes them. Text has already passed the `reply` gate; a
 * match at `reply_structured` stops the drafts, and the `structured` event still arrives as that
 * check leaves it. The held tail is read and released when the step's stream ends.
 */
class StructuredDrafts {
  private readonly drafts: DraftReader;
  private readonly generation: ShownGeneration;

  /** Reads the stream's own checks off what the step knows of the turn. */
  constructor(seen: SeenByChecks) {
    const policy = resolveGuardrailPolicy(seen.profile.guardrails);
    const context = streamContext(seen, policy);
    this.drafts = new DraftReader(() => createDraftGate(policy, context, 'reply_structured'));
    this.generation = seen.generation;
  }

  async *show(event: TurnEvent): AsyncGenerator<TurnEvent> {
    const shown = shownToHost(event, this.generation);
    if (shown?.type !== 'structured_draft') {
      if (shown) yield shown;
      return;
    }
    yield* this.draft(shown.text);
  }

  /** Part of the structured output's JSON, as the model writes it. */
  async *draft(json: string): AsyncGenerator<TurnEvent> {
    if (this.generation.stream === false) return;
    const text = await this.drafts.read(json);
    if (text) yield { type: 'structured_draft', text };
  }

  /** The drafts' tail the gate still holds, once the step's stream has ended. */
  *end(): Generator<TurnEvent> {
    const text = this.drafts.end();
    if (text) yield { type: 'structured_draft', text };
  }
}

/** A call's arguments as the model has written them, and how much of each field the host has. */
interface RenderableDraft {
  written: string;
  fields: Map<string, { read: number; drafts: DraftReader }>;
}

/**
 * What the model's calls make for the person, field by field, as the model writes them
 * (`clientRenderable`). Each text field is decoded and goes through a `reply` gate of its own.
 * Nothing shows until `replaces` is whole, so a page knows what a draft draws again before its
 * first piece; arguments written in another order show once the call completes. The text a gate
 * still holds is not released, because the `client_renderable` event has all of it.
 */
class RenderableDrafts {
  private readonly calls = new Map<string, RenderableDraft>();
  private readonly policy: ResolvedGuardrailPolicy;
  private readonly context: GuardrailContext;

  constructor(
    private readonly seen: SeenByChecks,
    private readonly tools: ToolRegistry,
    private readonly items: RenderedItems,
  ) {
    this.policy = resolveGuardrailPolicy(seen.profile.guardrails);
    this.context = streamContext(seen, this.policy);
  }

  /** What `event`, already read as a tool's arguments, adds to its call's fields. */
  async *draft({ callId, name, text }: TurnEventOf<'tool_draft'>): AsyncGenerator<TurnEvent> {
    const tool = this.tools.get(name);
    const declared = tool ? renderedInputFields(tool) : [];
    if (!tool || declared.length === 0 || this.seen.generation.stream === false) return;
    const call = this.calls.get(callId) ?? { written: '', fields: new Map() };
    this.calls.set(callId, call);
    call.written += text;
    const { input, replaces } = splitReplaces(tool, partialJsonObject(call.written));
    const first = this.items.firstCall(name, replaces);
    if (replaces !== 0 && first === undefined) return;
    const content = contentOf(declared, input);
    for (const field of declared) {
      const value = content[field];
      if (typeof value !== 'string') continue;
      const shown = call.fields.get(field) ?? {
        read: 0,
        drafts: new DraftReader(() =>
          createDraftGate(this.policy, this.context, 'reply', {
            ...scopeOf(this.policy, this.context),
            tool: name,
          }),
        ),
      };
      call.fields.set(field, shown);
      const piece = value.slice(shown.read);
      shown.read = value.length;
      const safe = piece && (await shown.drafts.read(piece));
      if (!safe) continue;
      yield {
        type: 'client_renderable_draft',
        callId,
        name,
        ...(first === undefined ? {} : { replaces: first }),
        field,
        text: safe,
      };
    }
  }
}

/**
 * Events read at a boundary of their own, not with the reply's text: the
 * model's tool call at its `tool_arguments` boundary, and the structured
 * output at `reply_structured`.
 */
function isReadElsewhere(event: StreamEvent): boolean {
  return event.type === 'structured' || event.type === 'tool';
}

/** A draft being shown: the tool it names, and its gate, none when nothing reads its boundary. */
interface ShownDraft {
  name: string;
  gate: ProgressiveYieldGate | null;
}

/**
 * The tool calls the model is drafting, each through a gate of its own at the boundary its call is
 * read at (`createDraftGate`). A draft is a preview: one its gate stops, or whose tool's name
 * changes, shows nothing more, and the call itself is still read whole. A draft's gate closes when
 * its call arrives; its held tail is not released, because the call shows all of it.
 */
class ToolDrafts {
  private readonly drafts = new Map<string, ShownDraft | 'stopped'>();
  /** Each call's arguments as the model wrote them, shown or not. */
  readonly written = new Map<string, { name: string; text: string }>();

  constructor(
    private readonly policy: ResolvedGuardrailPolicy,
    private readonly context: GuardrailContext,
    private readonly tools: ToolRegistry,
    private readonly answerTool: boolean,
  ) {}

  /**
   * Shows `event` when it is a draft and says whether it was; any other event closes its call's
   * draft. Nothing shows while the reply is `withheld`.
   */
  async *take(
    event: StreamEvent,
    withheld: boolean,
    timed: <T>(check: StreamCheck, run: () => T | Promise<T>) => Promise<T>,
  ): AsyncGenerator<StreamEvent, boolean> {
    if (event.type !== 'tool_draft') {
      this.close(event);
      return false;
    }
    const written = this.written.get(event.callId) ?? { name: event.name, text: '' };
    written.text += event.text;
    this.written.set(event.callId, written);
    // why: A withheld reply is judged whole when its attempt ends; nothing more of it previews before then.
    if (!withheld) yield* this.release(event, timed);
    return true;
  }

  private async *release(
    event: StreamEvent & { type: 'tool_draft' },
    timed: <T>(check: StreamCheck, run: () => T | Promise<T>) => Promise<T>,
  ): AsyncGenerator<StreamEvent> {
    const draft = this.drafts.get(event.callId) ?? (await this.open(event));
    if (draft === 'stopped') return;
    if (draft.name !== event.name) {
      this.drafts.set(event.callId, 'stopped');
      return;
    }
    if (!draft.gate) {
      yield event;
      return;
    }
    const { gate } = draft;
    // why: What the gate finds is reported once, by the check on the whole call.
    const result = await timed('tool_draft', () => gate.process(event.text));
    if (result.blocked) {
      this.drafts.set(event.callId, 'stopped');
      return;
    }
    if (result.emit) yield { ...event, text: result.emit };
  }

  private close(event: StreamEvent): void {
    if (event.type === 'tool') this.drafts.delete(event.tool.callId);
  }

  private async open(event: StreamEvent & { type: 'tool_draft' }): Promise<ShownDraft> {
    // why: The answer's drafts are the structured output's, read at `reply_structured` by `StructuredDrafts`.
    const answer = this.answerTool && event.name === ANSWER_TOOL;
    const boundary = answer ? undefined : toolArgumentsBoundary(this.tools, event.name);
    const gate = boundary ? await createDraftGate(this.policy, this.context, boundary) : null;
    const draft = { name: event.name, gate };
    this.drafts.set(event.callId, draft);
    return draft;
  }
}

interface StreamArgs {
  profile: Profile;
  generation: ResolvedGeneration;
  request: ModelRequest;
  /** The private stretches of `request.system` (`BoundSystem.private`). */
  privateSystem: readonly string[];
  provider: TurnModel;
  /** This call's recorder: sees every tap row and every provider event before any gate. */
  call: Pick<CallTrace, 'tap' | 'observe'> & Partial<Pick<CallTrace, 'guardTime' | 'guardrail'>>;
  signal?: AbortSignal;
  control?: OutboundStreamControl;
  /** Every URL the model has been given this turn. */
  givenUrls: GivenUrls;
  /** Whether the model has been given the canary this turn. */
  canaryGiven?: boolean;
  /** The names of the profile's tools and of their parameters. */
  ownTools?: OwnTools;
  /** The turn's tools: a draft is read at the boundary its tool's calls are. */
  tools: ToolRegistry;
  /** True when the turn answers through the answer tool (`answersByTool`). */
  answerTool?: boolean;
}

export type SeenByChecks = Pick<
  StreamArgs,
  'profile' | 'generation' | 'privateSystem' | 'givenUrls' | 'canaryGiven' | 'ownTools'
>;

/** What the stream's checks know of the turn. */
function streamContext(args: SeenByChecks, policy: ResolvedGuardrailPolicy): GuardrailContext {
  const { profile, privateSystem, canaryGiven } = args;
  const { canary } = args.generation;
  return {
    stage: 'output_final',
    trust: 'untrusted',
    profileId: profile.id,
    ...(profile.labels ? { labels: profile.labels } : {}),
    ...leakScopeOf(policy.detect, { canary, canaryGiven, privateSystem }),
    givenUrls: args.givenUrls,
    ...(args.ownTools ? { ownTools: args.ownTools } : {}),
  };
}

function toolDraftsFor(
  args: StreamArgs,
  policy: ResolvedGuardrailPolicy,
  context: GuardrailContext,
): ToolDrafts {
  const drafts = new ToolDrafts(policy, context, args.tools, args.answerTool === true);
  if (args.control) args.control.toolDrafts = drafts.written;
  return drafts;
}

async function* yieldProviderEvents(args: StreamArgs): AsyncGenerator<StreamEvent> {
  const { profile, request, provider, call, signal, control } = args;
  /** Runs one stream check and adds the run to the call's record of that check. */
  async function timed<T>(check: StreamCheck, run: () => T | Promise<T>): Promise<T> {
    const start = performance.now();
    try {
      return await run();
    } finally {
      call.guardTime?.(check, performance.now() - start);
    }
  }
  const policy = resolveGuardrailPolicy(profile.guardrails);
  const context = streamContext(args, policy);
  const { canaryCarry, thoughtCarry } = control ?? {};
  const gate: ProgressiveYieldGate | null = await createOutboundProgressiveGate(
    policy,
    context,
    'reply',
    canaryCarry,
  );
  const thoughts = await thoughtGuardFor(policy, context, thoughtCarry);
  const drafts = toolDraftsFor(args, policy, context);
  /** The streamed event whose reply sits in the gate's lookback; released tails keep its shape. */
  let pendingStream: StreamedReplyEvent | null = null;
  let withholdVisible = false;

  /**
   * A leak the gate stopped on goes to the end-of-attempt verdict, which reads
   * the whole reply for it: one that reading misses still blocks.
   */
  function recordPromptLeak(hits: GuardrailHit[]): void {
    const leaks = hits.filter(isPromptLeakHit);
    if (control && leaks.length > 0) control.promptLeaks = leaks;
  }

  function armWithhold(): void {
    withholdVisible = true;
    if (control) control.withholdVisible = true;
  }

  function withholding(): boolean {
    return withholdVisible;
  }

  async function* drainBlockedDelta(
    hits: GuardrailHit[],
    template: StreamedReplyEvent,
  ): AsyncGenerator<StreamEvent, void> {
    yield* yieldDeltaBlock(hits);
    // why: Arm withhold before recording the unreleased tail so the step runner
    // does not forward that text to the host.
    armWithhold();
    const tail = gate?.drainUnreleased();
    if (tail) yield { ...template, text: tail };
  }

  async function* flushGate(): AsyncGenerator<StreamEvent, 'stop' | 'pass'> {
    if (!(gate && pendingStream)) {
      return 'pass';
    }
    const template = pendingStream;
    const result = await timed('output_stream', () => gate.flush());
    pendingStream = null;
    return (yield* releaseOrBlock(result, template)) === 'stop' ? 'stop' : 'pass';
  }

  /**
   * Act on one gate step: release what it cleared, or withhold the rest of the
   * reply for the verdict on the whole of it.
   */
  async function* releaseOrBlock(
    result: ProgressiveYieldResult,
    template: StreamedReplyEvent,
  ): AsyncGenerator<StreamEvent, 'stop' | 'go'> {
    if (result.blocked) {
      recordPromptLeak(result.hits);
      // why: A detector's stop is reported once, by the verdict on the whole reply. The trace
      // still records that this check is the one that stopped it.
      const stopped =
        result.boundary &&
        detectEvent(
          result.boundary,
          { action: 'block', hits: result.hits },
          undefined,
          'output_delta',
        );
      if (stopped) call.guardrail?.(stopped);
      yield* drainBlockedDelta(result.boundary ? [] : result.hits, template);
      return 'go';
    }
    yield* yieldDetected('reply', result.found);
    if (result.emit) {
      yield { ...template, text: result.emit };
    }
    return 'go';
  }

  async function* gateStreamEvent(
    event: StreamedReplyEvent,
  ): AsyncGenerator<StreamEvent, 'continue' | 'stop'> {
    if (!gate) {
      yield event;
      return 'continue';
    }
    if (withholding()) {
      // why: Keep recording ungated fragments for egress context; host will not see them.
      yield { ...event, text: event.text ?? '' };
      return 'continue';
    }
    pendingStream = event;
    const result = await timed('output_stream', () => gate.process(event.text ?? ''));
    return (yield* releaseOrBlock(result, event)) === 'stop' ? 'stop' : 'continue';
  }

  /** Whether a thought has streamed since the guard last flushed. */
  let thinking = false;

  /** A thought, through the guard when there is one; false for any other event. */
  function* guardThought(event: StreamEvent): Generator<StreamEvent, boolean> {
    if (event.type !== 'thought' || !thoughts) return false;
    thinking = true;
    yield* yieldThought(thoughts.push(event.text), event);
    return true;
  }

  /** The reply ends the thought: release its hold, as a call's end does, reading on from the carry. */
  function* endThought(): Generator<StreamEvent> {
    if (!thinking) return;
    thinking = false;
    yield* flushThoughts(thoughts, control);
  }

  throwIfAborted(signal);
  let providerFailed = false;
  for await (const event of provider.complete({ ...request, signal, tapUpstream: call.tap })) {
    call.observe(event);
    throwIfAborted(signal);
    if (event.type === 'response') {
      // why: Identity is the trace's alone; the call span already recorded it.
      continue;
    }
    if (event.type === 'reasoning') {
      // why: Signed reasoning goes back to the model as it came; no one reads it in between.
      yield event;
      continue;
    }

    if (yield* guardThought(event)) continue;

    if (isStreamedCanaryEvent(event)) {
      yield* endThought();
      const status = yield* gateStreamEvent(event);
      if (status === 'stop') {
        return;
      }
      continue;
    }

    // why: Release held reply text first so the host sees events in order.
    const flushed = yield* flushGate();
    if (flushed === 'stop') {
      return;
    }

    if (yield* drafts.take(event, withholding(), timed)) continue;

    const leak = isReadElsewhere(event)
      ? undefined
      : await timed('stream_canary', () => eventLeak(event, context, policy.detect, 'reply'));
    if (leak?.stop) {
      yield* yieldLeakStop(leak.hits);
      return;
    }
    if (leak) yield* yieldDetected('reply', { action: 'flag', hits: leak.hits });

    if (withholding() && isWithheldOnBlock(event)) {
      // why: Record for attempt egress / repair; step runner withholds from host.
      yield event;
      continue;
    }

    if (event.type === 'error') {
      providerFailed = true;
    }
    if (event.type === 'done') yield* flushThoughts(thoughts, control);
    yield event;
  }

  yield* flushThoughts(thoughts, control);

  const flushed = yield* flushGate();
  if (flushed === 'stop') {
    return;
  }
  if (control && gate) {
    control.canaryCarry = gate.carryOut();
  }
  if (providerFailed) {
    // why: An error from the provider outranks any `done` it sent: the call's output is not whole.
    yield { type: 'done', stop: { kind: 'provider_error' } };
  }
}

export type { OutboundStreamControl, StreamArgs };
export {
  isWithheldOnBlock,
  keepsThought,
  RenderableDrafts,
  StructuredDrafts,
  shownToHost,
  yieldProviderEvents,
};
