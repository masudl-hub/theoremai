import {
  type ErrorCopies,
  type ErrorKind,
  toErrorEvent,
  withPublicLabels,
} from '../guardrails/error.ts';
import { projectGuardrailTurnEvent } from '../guardrails/events.ts';
import type { LabelOverrides } from '../guardrails/labels.ts';
import type { JsonObject } from '../kernel/json.ts';
import type { TurnEvent } from '../kernel/types.ts';

/** Options for `forClient` and `clientError`: who reads the copy, whether evidence keeps its provider-native payload, and the app's own rule for the copy. */
export interface ClientTurnOptions {
  /** Keep provider-native payloads on `evidence` events. Default: false; parsed fields remain. */
  includeEvidenceRaw?: boolean;
  /**
   * Who reads the copy. A `'visitor'` (the default) reads the profile's wording, and every
   * builder-only diagnostic is stripped. A `'builder'` is whoever builds the app, on their own
   * machine and keys, as in a local development tool: a failed turn, an ended session, and a tool
   * call's failure read their raw reason in place of the profile's wording, and builder-only
   * diagnostics stay. Never for a page visitors reach.
   */
  reader?: 'visitor' | 'builder';
  /**
   * The app's own rule for what a reader may have, run on each copy after Theorem's rules. Use it
   * for what only the app knows is not the reader's, such as a field of a tool's payload. It
   * returns the event to send.
   */
  redact?: (event: TurnEvent) => TurnEvent;
  /**
   * The app's own rule for the values it keeps on a saved block (`host`), run on each block of a
   * conversation the page reads. It returns the values to send, or `undefined` for none. Default:
   * the page gets them all. The stored block keeps its own.
   */
  redactHost?: (host: JsonObject) => JsonObject | undefined;
}

/**
 * For the builder, the wording of a failure is its raw reason, wherever a visitor's wording
 * stands: a failed turn, an ended session, a tool call's failure.
 */
function builderWording(event: TurnEvent): TurnEvent {
  if (event.type === 'error' && event.errorInternal !== undefined) {
    // why: `errorCopy` stays: worded raw or not, its key still names what failed for the page.
    const { errorInternal, ...rest } = event;
    return { ...rest, error: errorInternal };
  }
  if (
    event.type === 'session' &&
    event.session.kind === 'ended' &&
    event.errorInternal !== undefined
  ) {
    const { errorInternal, ...rest } = event;
    return { ...rest, session: { ...event.session, message: errorInternal } };
  }
  if (
    event.type === 'tool' &&
    event.tool.phase === 'error' &&
    event.tool.failure.error !== undefined
  ) {
    const { failure } = event.tool;
    return {
      ...event,
      tool: { ...event.tool, failure: { ...failure, error: failure.message } },
    };
  }
  return event;
}

/** Raw diagnostics ride on error events, an ended session's close, a tool call's failure, and a hook's crash. */
function stripErrorInternal(event: TurnEvent): TurnEvent {
  if (event.type === 'error' && event.refusedMedia !== undefined) {
    // invariant: what the provider refused is the builder's to read, as `done.mediaRefused` is.
    const { errorInternal: _internal, refusedMedia: _refused, ...rest } = event;
    return rest;
  }
  if (
    (event.type !== 'error' &&
      event.type !== 'session' &&
      event.type !== 'tool' &&
      event.type !== 'hook_failed') ||
    event.errorInternal === undefined
  ) {
    return event;
  }
  const { errorInternal: _internal, ...rest } = event;
  return rest;
}

function stripCompactionInternal(event: TurnEvent): TurnEvent {
  if (event.type !== 'compaction') return event;
  const copy = { ...event };
  for (const field of ['failure', 'providerFailure'] as const) {
    const failed = event[field];
    if (failed?.errorInternal === undefined) continue;
    const { errorInternal: _internal, ...failure } = failed;
    copy[field] = failure;
  }
  return copy;
}

/**
 * What the host saves to go on from, which is not the reader's: the provider's saved state, and the
 * history the model reads. Both hold the app's private context, hidden tool data, and the model's
 * signed thinking. A live call's page resumes the call itself, from its `provider_checkpoint`.
 */
function stripSavedState(event: TurnEvent): TurnEvent {
  if (event.type === 'compaction') {
    const { providerState: _state, summary: _summary, ...rest } = event;
    return { ...rest, history: [] };
  }
  if (event.type !== 'done') return event;
  const { providerState: _state, ...rest } = event;
  return rest.compaction ? { ...rest, compaction: { ...rest.compaction, history: [] } } : rest;
}

function stripGuardrailInternal(event: TurnEvent): TurnEvent {
  if (
    event.type !== 'guardrail' ||
    !(event.guardrail?.errorInternal || event.guardrail?.errorSummary)
  ) {
    return event;
  }
  const { errorInternal: _internal, errorSummary: _summary, ...guardrail } = event.guardrail;
  return { ...event, guardrail };
}

function stripMediaRefused(event: TurnEvent): TurnEvent {
  if (event.type !== 'done' || event.mediaRefused === undefined) {
    return event;
  }
  const { mediaRefused: _refused, ...rest } = event;
  return rest;
}

/** The declarations of added tools are for the process that runs the call, not for the page. */
function stripLoadedTools(event: TurnEvent): TurnEvent {
  if (event.type === 'stage' && event.tools) {
    const { tools: _tools, ...stage } = event;
    return stage;
  }
  if (event.type !== 'tool' || event.tool.phase !== 'complete' || !event.tool.loadedTools) {
    return event;
  }
  const { loadedTools: _loaded, ...tool } = event.tool;
  return { ...event, tool };
}

/** The signed thinking a call was made with goes back to the model from the host's copy, never the page's. */
function stripReasoning(event: TurnEvent): TurnEvent {
  if (event.type !== 'tool' || event.tool.phase !== undefined || !event.tool.reasoning) {
    return event;
  }
  const { reasoning: _reasoning, ...tool } = event.tool;
  return { ...event, tool };
}

function stripEvidenceRaw(event: TurnEvent): TurnEvent {
  if (event.type !== 'evidence' || !event.evidence?.raw) {
    return event;
  }
  const { raw: _raw, ...evidence } = event.evidence;
  return { ...event, evidence };
}

/** A called agent's event, which rides in its call's progress, is copied by the same rule. */
function nestedForClient(event: TurnEvent, options?: ClientTurnOptions): TurnEvent {
  if (event.type !== 'tool' || event.tool.phase !== 'progress') return event;
  const { data } = event.tool;
  if (typeof data !== 'object' || data === null || !('agent' in data) || !('event' in data)) {
    return event;
  }
  const inner = forClient(data.event as TurnEvent, options);
  return { ...event, tool: { ...event.tool, data: { ...data, event: inner } } };
}

/**
 * The copy of an event its reader may have. For a visitor (the default) host-only diagnostics are
 * stripped, so the copy is safe to forward to browsers or end-user SSE.
 */
function forClient(event: TurnEvent, options?: ClientTurnOptions): TurnEvent {
  const outer = nestedForClient(event, options);
  let out =
    options?.reader === 'builder'
      ? builderWording(outer)
      : stripReasoning(
          stripLoadedTools(
            stripMediaRefused(
              stripSavedState(
                stripCompactionInternal(stripGuardrailInternal(stripErrorInternal(outer))),
              ),
            ),
          ),
        );
  if (!options?.includeEvidenceRaw) {
    out = stripEvidenceRaw(out);
  }
  // invariant: Clients never receive matched substrings, even if the host opted into guardrailMatchPreview.
  out = projectGuardrailTurnEvent(out, false);
  // invariant: The app's rule runs last, so it reads the copy and never restores what Theorem removed.
  return options?.redact ? options.redact(out) : out;
}

/** `forClient` over a list of events. */
function forClientEvents(events: TurnEvent[], options?: ClientTurnOptions): TurnEvent[] {
  return events.map((event) => forClient(event, options));
}

/** A failure's wording and kind as a client reads them: the body of an error reply or line. */
type ClientError = {
  error: string;
  errorKind: ErrorKind;
  errorCopy?: ErrorCopies;
};

/**
 * A caught failure as its reader may have it, by the same rule as `forClient`: the profile's
 * wording (pass its `labels`) for a visitor, the raw diagnostic for a builder.
 */
function clientError(
  err: unknown,
  labels?: LabelOverrides,
  options?: ClientTurnOptions,
): ClientError {
  const event = forClient(withPublicLabels(toErrorEvent(err), labels), options);
  // why: An error event stays one through `withPublicLabels` and `forClient`, worded by the first.
  const { error = '', errorKind, errorCopy } = event as Extract<TurnEvent, { type: 'error' }>;
  // why: The key tells the page what failed (a conversation the host lost), which `errorKind` cannot.
  return { error, errorKind, ...(errorCopy ? { errorCopy } : {}) };
}

export type { ClientError };
export { clientError, forClient, forClientEvents };
