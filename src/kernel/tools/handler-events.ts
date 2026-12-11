import type { ToolBoundary } from '../../guardrails/boundaries.ts';
import { TheoremError } from '../../guardrails/error.ts';
import type { LabelOverrides } from '../../guardrails/labels.ts';
import {
  createDraftGate,
  DraftReader,
  type ProgressiveYieldGate,
} from '../../guardrails/progressive-yield.ts';
import { guardToolResult, guardToolValue } from '../../guardrails/tool-result.ts';
import type { Provenance, ResolvedGuardrailPolicy } from '../../guardrails/types.ts';
import type { TurnEvent } from '../types.ts';
import { fillActivityLabel, type LabelName } from './activity-label.ts';
import {
  failedActivity,
  type ToolCallBase,
  toolCallArguments,
  toolCallRequestEvent,
  toolEvent,
} from './events.ts';
import type { ToolStepDef, ToolStepEvent, ToolStreamEvent } from './types.ts';

/** A handler's event as the tool phase it is, unchecked. */
export function* yieldHandlerSideEvent(
  base: ToolCallBase,
  event: Exclude<ToolStreamEvent, { kind: 'complete' | 'step' }>,
): Generator<TurnEvent> {
  if (event.kind === 'progress') {
    yield toolEvent(base, { phase: 'progress', data: event.data });
  } else if (event.kind === 'draft') {
    yield toolEvent(base, { phase: 'draft', text: event.text });
  } else if (event.kind === 'warning') {
    yield toolEvent(base, { phase: 'warning', warning: event.warning });
  }
}

/** What a handler's events are read against: what its output is read against at the end. */
export interface HandlerEventChecks {
  profileId: string;
  provenance: Provenance;
  policy: ResolvedGuardrailPolicy;
  /** `tool_output_<kind>`. */
  boundary: ToolBoundary;
  /** `tool_shown_<kind>`: what its trace is read at. */
  shown: ToolBoundary;
  callableTools: readonly string[];
  /** Whether the host sees the handler's drafts (`outputs.streaming.mode` `sse`). */
  drafts: boolean;
}

/** What a function tool's steps are worded with: its declared steps and the run's labels. */
export interface HandlerSteps {
  declared: Record<string, ToolStepDef> | undefined;
  profileLabels?: LabelOverrides;
  labelName?: LabelName;
}

/** A step that started and has not ended: its call as the step's events carry it. */
interface OpenStep {
  base: ToolCallBase;
  def: ToolStepDef;
  input: unknown;
  /** Whether its start was sent: a step whose start a check blocked sends nothing more. */
  shown: boolean;
}

/**
 * A handler's events before its output, as the host may see them; an HTTP tool's body as it arrives
 * comes through here as drafts too. Its `progress` is read whole at
 * the output's boundary: one a check stops is not sent, and its guardrail event is. Its drafts are
 * read piece by piece there, as one text: a match stops the rest of them, and the output's own
 * check reports it.
 */
export class HandlerEvents {
  private readonly drafts: DraftReader | undefined;
  private readonly open = new Map<string, OpenStep>();

  constructor(
    private readonly base: ToolCallBase,
    private readonly checks: HandlerEventChecks | undefined,
    private readonly steps?: HandlerSteps,
  ) {
    if (checks?.drafts) this.drafts = new DraftReader(() => draftGate(checks));
  }

  async *show(event: Exclude<ToolStreamEvent, { kind: 'complete' }>): AsyncGenerator<TurnEvent> {
    if (event.kind === 'draft') {
      yield* this.draft(event.text);
      return;
    }
    if (event.kind === 'step') {
      yield* this.step(event);
      return;
    }
    if (event.kind === 'progress' && (yield* this.progressStops(event.data))) return;
    yield* yieldHandlerSideEvent(this.base, event);
  }

  /** The drafts' tail the gate still holds, once the handler has returned. */
  *end(): Generator<TurnEvent> {
    const text = this.drafts?.end();
    if (text) yield toolEvent(this.base, { phase: 'draft', text });
  }

  /**
   * Each step still open once the handler is done, cancelled.
   * invariant: A step settles no later than the call it is a step of.
   */
  *closeSteps(): Generator<TurnEvent> {
    for (const { base, shown } of this.open.values()) {
      if (shown) yield* this.sendStep(toolEvent(base, { phase: 'cancel' }));
    }
    this.open.clear();
  }

  /**
   * The step's own call events, worded by its declared labels.
   * invariant: A step the person was shown settles: one whose end a check blocks is cancelled.
   */
  private *step(event: ToolStepEvent): Generator<TurnEvent> {
    const steps = this.steps;
    const named = this.base.name;
    if (event.status === 'running') {
      const def = steps?.declared?.[event.step];
      if (!def)
        throw stepError(`Tool "${named}" reported step "${event.step}", which it does not declare`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      if (this.open.has(event.id))
        throw stepError(`Tool "${named}" started step id "${event.id}" twice`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      const input = checkedStep(def.input, event.input, named, event.step, 'input');
      const base = { name: event.step, callId: `${this.base.callId}/${event.id}` };
      const activity = fillActivityLabel(def.labels.activity, { input }, steps?.labelName);
      const request = toolCallRequestEvent(
        base,
        toolCallArguments(input),
        activity ? { activity } : {},
      );
      const shown = yield* this.sendStep(request);
      this.open.set(event.id, { base, def, input, shown });
      if (shown) {
        yield* this.sendStep(
          toolEvent(base, { phase: 'running', ...(activity ? { activity } : {}) }),
        );
      }
      return;
    }
    const open = this.open.get(event.id);
    if (!open) throw stepError(`Tool "${named}" ended step id "${event.id}", which never started`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    this.open.delete(event.id);
    const { base } = open;
    const ended = this.stepEnd(event, open);
    if (!open.shown) return;
    if (!(yield* this.sendStep(ended))) yield* this.sendStep(toolEvent(base, { phase: 'cancel' }));
  }

  /** The event that ends a step: its output and past label, or its failure and failed label. */
  private stepEnd(
    event: Exclude<ToolStepEvent, { status: 'running' }>,
    { base, def, input }: OpenStep,
  ): TurnEvent {
    const steps = this.steps;
    if (event.status === 'complete') {
      const output = checkedStep(def.output, event.output, this.base.name, base.name, 'output');
      const past = fillActivityLabel(def.labels.activityPast, { input, output }, steps?.labelName);
      return toolEvent(base, {
        phase: 'complete',
        output,
        ...(past ? { activityPast: past } : {}),
      });
    }
    return toolEvent(base, {
      phase: 'error',
      failure: event.failure,
      activityPast: failedActivity(
        base.name,
        steps?.profileLabels,
        def.labels,
        input,
        steps?.labelName,
      ),
    });
  }

  /**
   * A step's event as the call's `progress`, as an agent tool's steps are sent. It is what the
   * person is shown of the step, so it is read at `tool_shown_<kind>`; one a match blocks is not sent.
   */
  private *sendStep(event: TurnEvent): Generator<TurnEvent, boolean> {
    const read = yield* this.shown(event);
    if (!read.shown) return false;
    yield toolEvent(this.base, {
      phase: 'progress',
      data: { tool: this.base.name, event: read.value },
    });
    return true;
  }

  private async *draft(piece: string): AsyncGenerator<TurnEvent> {
    const text = await this.drafts?.read(piece);
    if (text) yield toolEvent(this.base, { phase: 'draft', text });
  }

  /** `value` as the person is shown it, read at `tool_shown_<kind>`; one a match blocks is not sent. */
  private *shown(value: unknown): Generator<TurnEvent, { shown: boolean; value?: unknown }> {
    const checks = this.checks;
    if (!checks) return { shown: true, value };
    const read = guardToolValue(value, checks.provenance, checks.policy, checks.shown);
    if (read.event) yield { type: 'guardrail', guardrail: read.event };
    return 'value' in read ? { shown: true, value: read.value } : { shown: false };
  }

  /** Whether a check at the output's boundary stops `data`; a flag lets it through unreported. */
  private *progressStops(data: unknown): Generator<TurnEvent, boolean> {
    const checks = this.checks;
    if (!checks) return false;
    const { event, text } = guardToolResult(
      '',
      data,
      checks.provenance,
      checks.policy,
      checks.boundary,
      checks.callableTools,
    );
    if (text !== undefined && (event === undefined || event.action === 'flag')) return false;
    if (event) yield { type: 'guardrail', guardrail: event };
    return true;
  }
}

/** The gate a handler's drafts are read through, at the output's boundary. */
function draftGate(checks: HandlerEventChecks): Promise<ProgressiveYieldGate | null> {
  return createDraftGate(
    checks.policy,
    {
      stage: 'tool_result',
      trust: 'untrusted',
      profileId: checks.profileId,
      provenance: checks.provenance,
    },
    checks.boundary,
    { callable: checks.callableTools },
  );
}

function stepError(message: string): TheoremError {
  return new TheoremError('config', message);
}

/** A step's input or output as its schema parses it; one it refuses is the tool's bug. */
function checkedStep(
  schema: ToolStepDef['input'],
  value: unknown,
  tool: string,
  step: string,
  side: 'input' | 'output',
): unknown {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  throw stepError(
    `Tool "${tool}" step "${step}" ${side}: ${parsed.error.issues.map((issue) => issue.message).join('; ')}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}
