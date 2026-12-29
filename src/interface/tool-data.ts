import { profileToolsShowData } from '../kernel/tools/resolve.ts';
import type {
  ToolCallEvent,
  ToolFailure,
  ToolOutputPart,
  ToolPhaseEvent,
} from '../kernel/turn-events.ts';
import type { Profile, TurnEvent } from '../kernel/types.ts';
import { callStep } from './tool-calls.ts';
import type {
  ComposerProfileInterface,
  ToolCall,
  ToolCallDetached,
  ToolCallState,
  TranscriptBlock,
} from './types.ts';

/** A call's state that a host set from its own records, not a kernel phase. */
type HostState = Extract<ToolCallState, { setBy: 'host' }>;

/** A call's state that a kernel phase set. */
type PhaseState = Exclude<ToolCallState, HostState>;

function isHostState(state: ToolCallState): state is HostState {
  return 'setBy' in state;
}

/** A failure as a person reads it: its code, its kind and the person's wording, not the model's. */
function failureWithoutData(failure: ToolFailure): ToolFailure {
  const { details: _details, ...rest } = failure;
  return { ...rest, message: '' };
}

/**
 * A call's state as a person may have it when the profile sets `tools.showData: false`: its labels
 * and where it stands stay, what it ran with and what it returned go. What it made for the person is
 * a `client_renderable` event of its own.
 */
function phaseStateWithoutData(state: PhaseState): PhaseState {
  switch (state.phase) {
    case 'running': {
      const { edited: _edited, ...rest } = state;
      return rest;
    }
    case 'complete': {
      const { readBack: _readBack, modelRead: _modelRead, parts, ...rest } = state;
      const shown = parts?.filter(isShownPart) ?? [];
      return {
        ...rest,
        output: null,
        ...(shown.length > 0 ? { parts: shown } : {}),
      };
    }
    case 'gate': {
      const { readBack: _readBack, gate, ...rest } = state;
      const { preparedArguments: _prepared, ...shownGate } = gate;
      return { ...rest, gate: shownGate };
    }
    case 'background':
      return { ...state, readBack: '' };
    case 'error': {
      const { readBack: _readBack, failure, ...rest } = state;
      return { ...rest, failure: failureWithoutData(failure) };
    }
    case 'cancel':
      return state;
  }
}

/**
 * What a host found of a saved call: it keeps where the call stands and its labels, not what the
 * model read or what the call returned.
 */
function hostStateWithoutData(state: HostState): HostState {
  const { readBack: _readBack, ...rest } = state;
  if (rest.phase === 'complete') return { ...rest, output: null };
  return rest.phase === 'error' ? { ...rest, failure: failureWithoutData(rest.failure) } : rest;
}

function stateWithoutData(state: ToolCallState): ToolCallState {
  return isHostState(state) ? hostStateWithoutData(state) : phaseStateWithoutData(state);
}

/**
 * A call's progress as a person reads it: a step's call event (`callStep`) by `eventWithoutToolData`'s
 * rule, so the step keeps its row; `undefined` for any other progress, which is only data.
 */
function progressWithoutData(
  phase: Extract<ToolPhaseEvent, { phase: 'progress' }>,
): ToolPhaseEvent | undefined {
  const step = callStep(phase.data);
  const event = step && eventWithoutToolData(step);
  if (!event) return undefined;
  const { data } = phase as { data: { agent: string } | { tool: string } };
  const by = 'agent' in data ? { agent: data.agent } : { tool: data.tool };
  return { ...phase, data: { ...by, event } };
}

/**
 * A tool call's phase by `phaseStateWithoutData`'s rule, `progressWithoutData`'s for progress, or
 * `undefined` for a phase that is only data (`draft`): the person is sent nothing for it.
 *
 * invariant: `dispatch` keeps its arguments: the page runs that call, and cannot run it without them.
 */
function phaseWithoutData(phase: ToolPhaseEvent): ToolPhaseEvent | undefined {
  switch (phase.phase) {
    case 'progress':
      return progressWithoutData(phase);
    case 'draft':
      return undefined;
    case 'dispatch':
    case 'warning':
      return phase;
    default:
      return phaseStateWithoutData(phase);
  }
}

/** A part the person is shown: media sent to them, or a reference (only the person sees those). */
function isShownPart(part: ToolOutputPart): boolean {
  if (part.type === 'text') return false;
  return 'uri' in part || ('sent' in part && part.sent === true);
}

function callEventWithoutData(tool: ToolCallEvent): ToolCallEvent | undefined {
  if (tool.phase === undefined) return { ...tool, arguments: {} };
  return phaseWithoutData(tool);
}

/**
 * A turn event as a person reads it when the profile sets `tools.showData: false`, or `undefined`
 * when the event is only a tool's data. Under that setting a request's `arguments` is `{}`, a
 * completed call's `output` is `null`, a failed call's `failure.message` is `''` with no `details`,
 * and a background call's `readBack` is `''`: the interface's
 * `tools.showData` says so, and a page reads it there, not from the empty values. The
 * `client_renderable` events pass whole: a tool declared their content as the person's.
 */
export function eventWithoutToolData(event: TurnEvent): TurnEvent | undefined {
  switch (event.type) {
    case 'tool': {
      const tool = callEventWithoutData(event.tool);
      return tool ? { ...event, tool } : undefined;
    }
    case 'tool_draft':
    case 'late_results':
      return undefined;
    default:
      return event;
  }
}

/** When a call went on in the background, with no words of what the model read then. */
function detachedWithoutData(detached: ToolCallDetached): ToolCallDetached {
  return detached.readBack === undefined ? detached : { ...detached, readBack: '' };
}

/**
 * A call as a person reads it: its labels and where it stands, without what it ran with or returned.
 * why: A step is a call of its own, so each keeps its row by the same rule; its data goes.
 */
function callWithoutData(call: ToolCall): ToolCall {
  const {
    draft: _draft,
    edited: _edited,
    outputDraft: _outputDraft,
    detached,
    steps,
    state,
    ...rest
  } = call;
  return {
    ...rest,
    arguments: {},
    ...(detached ? { detached: detachedWithoutData(detached) } : {}),
    ...(state ? { state: stateWithoutData(state) } : {}),
    ...(steps ? { steps: steps.map(callWithoutData) } : {}),
  };
}

/**
 * A transcript block as a person reads it when the profile sets `tools.showData: false`, or
 * `undefined` for a block that is only tools' data (`late-results`). By `eventWithoutToolData`'s rule.
 */
export function blockWithoutToolData(block: TranscriptBlock): TranscriptBlock | undefined {
  switch (block.kind) {
    case 'tool':
    case 'tool-end':
      return { ...block, tool: callWithoutData(block.tool) };
    case 'late-results':
      return undefined;
    default:
      return block;
  }
}

/** Whether the people in a profile's chat may read a tool call's input and output (`tools.showData`). */
export function profileShowsToolData(profile: Profile): boolean {
  return profileToolsShowData(profile) !== false;
}

/** Whether a profile's interface lets the people in its chat read a tool call's input and output. */
export function interfaceShowsToolData(iface: ComposerProfileInterface): boolean {
  return !('tools' in iface) || iface.tools.showData !== false;
}
