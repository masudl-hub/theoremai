import { TheoremError } from '../guardrails/error.ts';
import { labelText } from '../guardrails/labels.ts';
import type { LiveConnection, LiveQueueItem } from '../providers/types.ts';
import type { ProviderCheckpoint, ProviderContinuationPolicy } from './checkpoint.ts';
import { type ModelBinding, protocolOf } from './protocols/binding.ts';
import type { ProtocolEvent, ProtocolSession } from './protocols/protocol.ts';
import type { RegisteredProvider } from './protocols/provider.ts';
import type { ProviderHostOptions } from './protocols/runtime.ts';
import {
  checkpointProviderState,
  guardedCall,
  kernelCall,
  protocolRequest,
  restoreProviderState,
  withProviderAbort,
} from './provider-runtime.ts';
import type { ReasoningPart } from './turn-events.ts';
import type { KeySlot, ModelEvent, ModelRequest } from './types.ts';

async function liveTerminalBatch(
  provider: RegisteredProvider,
  binding: ModelBinding,
  keySlot: KeySlot | undefined,
  request: ModelRequest,
  event: Extract<ProtocolEvent, { type: 'done' }>,
  failed: boolean,
  pending: ModelEvent[],
  boundary: ModelEvent[],
): Promise<LiveQueueItem> {
  const success =
    !failed &&
    !event.interrupted &&
    (event.stop.kind === 'completed' || event.stop.kind === 'tool');
  const checkpoint = success
    ? await checkpointProviderState(provider, binding, keySlot, event.state, request.history ?? [])
    : undefined;
  return {
    type: 'batch',
    row: {},
    turnPhase: success ? (event.stop.kind === 'tool' ? 'streaming' : 'complete') : 'abort',
    events: [
      ...(success ? pending : []),
      ...boundary,
      ...(checkpoint ? [{ type: 'provider_checkpoint' as const, providerState: checkpoint }] : []),
      ...(event.stop.kind === 'tool'
        ? []
        : [
            {
              type: 'done' as const,
              stop: event.stop,
              interrupted: event.interrupted,
              providerState: checkpoint,
            },
          ]),
    ],
  };
}

function liveClosedItem(
  closed: ReturnType<NonNullable<ProtocolSession['closeInfo']>>,
): LiveQueueItem {
  return {
    type: 'closed',
    code: closed?.code ?? 1000,
    reason: closed?.reason ?? 'provider-closed',
    ...(closed?.error
      ? {
          error:
            closed.error instanceof TheoremError
              ? closed.error
              : new TheoremError('unavailable', labelText('provider.session_closed')),
        }
      : {}),
    ...(closed?.warning ? { goAway: closed.warning } : {}),
  };
}

function rememberLiveCall(
  call: { callId: string; name: string },
  callNames: Map<string, string>,
  history: ModelRequest['history'],
): void {
  if (
    callNames.has(call.callId) ||
    history?.some((message) => message.role === 'tool' && message.tool_call_id === call.callId)
  )
    throw new TheoremError('bad_response', labelText('provider.settled_call'));
  callNames.set(call.callId, call.name);
}

function streamingBatch(events: ModelEvent[]): LiveQueueItem {
  return { type: 'batch', row: {}, turnPhase: 'streaming', events };
}

/** A call the model made, for the step; a step's signed reasoning rides on its first call, as in a turn. */
function queuedCall(
  call: Parameters<typeof kernelCall>[0],
  pending: readonly ModelEvent[],
  reasoning: ReasoningPart[],
): ModelEvent {
  const tool = kernelCall(call);
  const first = !pending.some((item) => item.type === 'tool');
  return {
    type: 'tool',
    tool: first && reasoning.length ? { ...tool, reasoning: reasoning.splice(0) } : tool,
  };
}

/** The batch saying the model cancelled one of its calls. */
function cancelBatch(callId: string, callNames: ReadonlyMap<string, string>): LiveQueueItem {
  const name = callNames.get(callId);
  if (!name) throw new TheoremError('bad_response', labelText('provider.tool_cancel_missing'));
  return streamingBatch([
    { type: 'tool', tool: { callId, name, at: Date.now(), phase: 'cancel' } },
  ]);
}

type LiveDone = Extract<ProtocolEvent, { type: 'done' }>;

/** What a live call has read of the step it is in. */
type LiveStep = {
  pending: ModelEvent[];
  boundary: ModelEvent[];
  reasoning: ReasoningPart[];
  failed: boolean;
};

function openStep(): LiveStep {
  return { pending: [], boundary: [], reasoning: [], failed: false };
}

function clearStep(step: LiveStep): void {
  Object.assign(step, openStep());
}

function incompleteBatch(): LiveQueueItem {
  return {
    type: 'batch',
    row: {},
    turnPhase: 'abort',
    events: [{ type: 'done', stop: { kind: 'stream_incomplete' } }],
  };
}

async function* abortableEvents(
  session: ProtocolSession,
  signal: AbortSignal | undefined,
): AsyncGenerator<ProtocolEvent> {
  const iterator = session.events()[Symbol.asyncIterator]();
  try {
    while (true) {
      const next = await withProviderAbort(() => iterator.next(), signal);
      if (next.done) return;
      yield next.value;
    }
  } finally {
    const returned = iterator.return?.();
    if (returned) void returned.catch(() => {});
  }
}

/** The close that ends a call whose reopen failed; none when the new socket opened. */
async function reopenFailure(opened: Promise<void>): Promise<LiveQueueItem | undefined> {
  try {
    await opened;
    return undefined;
  } catch (error) {
    return {
      type: 'closed',
      code: 1011,
      reason: 'reopen-failed',
      error:
        error instanceof TheoremError
          ? error
          : new TheoremError('unavailable', labelText('provider.session_closed'), {
              cause: error,
            }),
    };
  }
}

/** A session event at a step's end: held, sent with the boundary, or passed on (undefined). */
function boundaryItems(
  event: Extract<ProtocolEvent, { type: 'session' }>,
  step: LiveStep,
): LiveQueueItem[] | undefined {
  if (event.session.kind === 'turn_complete') {
    step.boundary.push(event);
    return [];
  }
  if (
    !step.boundary.length ||
    step.pending.length ||
    (event.session.kind !== 'working' && event.session.kind !== 'idle')
  )
    return undefined;
  const items = [streamingBatch([...step.boundary, event])];
  step.boundary = [];
  return items;
}

async function doneItems(
  event: LiveDone,
  step: LiveStep,
  terminal: (event: LiveDone) => Promise<LiveQueueItem>,
): Promise<LiveQueueItem[]> {
  if (event.stop.kind === 'generation_complete')
    return [streamingBatch([{ type: 'done', stop: event.stop }])];
  const item = await terminal(event);
  clearStep(step);
  return [item];
}

/** What one event from the socket adds to the call's queue. */
async function stepItems(
  event: ProtocolEvent,
  step: LiveStep,
  callNames: Map<string, string>,
  history: ModelRequest['history'],
  terminal: (event: LiveDone) => Promise<LiveQueueItem>,
): Promise<LiveQueueItem[]> {
  switch (event.type) {
    case 'raw':
      return [];
    case 'reasoning': {
      const { type: _type, ...part } = event;
      step.reasoning.push(part as ReasoningPart);
      return [];
    }
    case 'tool_call':
      rememberLiveCall(event.call, callNames, history);
      step.pending.push(queuedCall(event.call, step.pending, step.reasoning));
      return [];
    case 'tool_cancel': {
      const cancelled = cancelBatch(event.callId, callNames);
      step.pending = step.pending.filter(
        (item) => item.type !== 'tool' || item.tool.callId !== event.callId,
      );
      return [cancelled];
    }
    case 'done':
      return await doneItems(event, step, terminal);
    case 'session': {
      const held = boundaryItems(event, step);
      if (held) return held;
      break;
    }
    case 'error':
      step.failed = true;
      break;
  }
  return [streamingBatch([event as ModelEvent])];
}

export async function openRegisteredLiveSession(
  provider: RegisteredProvider,
  binding: ModelBinding,
  request: ModelRequest,
  host: ProviderHostOptions,
  initial?: ProviderCheckpoint,
  policy: ProviderContinuationPolicy = {},
): Promise<LiveConnection> {
  const restored = await restoreProviderState(
    provider,
    binding,
    initial,
    request.history ?? [],
    policy,
  );
  const call = guardedCall(provider, binding, 'live', host, { ...request, liveConnection: true });
  let session = await call.openSession(
    protocolRequest(request, protocolOf(provider, binding), restored),
  );
  /** The request the open socket was set up with; a reopen replaces it. */
  let current = request;
  /** The socket a reopen closed, and the reopen that replaces it. */
  let retiring: { session: ProtocolSession; opened: Promise<void> } | undefined;
  let sends = Promise.resolve();
  const send = (fn: () => Promise<void>) => {
    sends = sends.then(() => withProviderAbort(fn, request.signal));
  };
  return {
    setup: {},
    flush: () => sends,
    sendInput(part) {
      if (part.type === 'text') send(() => session.sendText(part.text));
      else if (part.type === 'audio' && 'data' in part) send(() => session.sendAudio(part));
      else if (part.type === 'video' && 'data' in part) send(() => session.sendVideo(part));
      else throw new TheoremError('unsupported', labelText('provider.live_input'));
    },
    sendContext(text) {
      send(() => session.sendContext({ server: text }));
    },
    sendToolResponse(callId, name, output, parts, scheduling) {
      send(() =>
        session.sendToolResult({
          callId,
          name,
          text: typeof output === 'string' ? output : JSON.stringify(output),
          ...(parts?.length ? { parts } : {}),
          ...(scheduling ? { scheduling } : {}),
        }),
      );
    },
    reopen(next) {
      // invariant: Every send made after this call waits behind it, so it reaches the new socket,
      // in order, once that socket is set up.
      const opened = sends.then(() =>
        withProviderAbort(async () => {
          const { history, context, wireTools } = next();
          const retired = session;
          retiring = { session: retired, opened };
          current = { ...request, wireTools, history, context, input: [] };
          await retired.close('tools-loaded');
          session = await call.openSession(
            protocolRequest(current, protocolOf(provider, binding), {}),
          );
        }, request.signal),
      );
      sends = opened;
      return opened;
    },
    close(_code, reason) {
      sends = sends.then(
        () => session.close(reason),
        () => session.close(reason),
      );
    },
    async *batches(): AsyncGenerator<LiveQueueItem> {
      if (restored.warning)
        yield streamingBatch([{ type: 'provider_warning', warning: restored.warning }]);
      const callNames = new Map<string, string>();
      const step = openStep();
      const terminal = (event: LiveDone) =>
        liveTerminalBatch(
          provider,
          binding,
          call.keySlot(),
          current,
          event,
          step.failed,
          step.pending,
          step.boundary,
        );
      for (;;) {
        const reading = session;
        for await (const event of abortableEvents(reading, request.signal)) {
          // why: A reopen that fails rejects the sends; the socket it retired still has frames to
          // read, and the end of that socket reports the failure.
          await withProviderAbort(
            () =>
              sends.catch((error: unknown) => {
                if (retiring?.session !== reading) throw error;
              }),
            request.signal,
          );
          yield* await stepItems(event, step, callNames, current.history, terminal);
        }
        if (step.pending.length || step.boundary.length) yield incompleteBatch();
        clearStep(step);
        // why: A socket a reopen closed is not the call ending; its replacement is read next.
        if (retiring?.session !== reading) {
          yield liveClosedItem(reading.closeInfo?.());
          return;
        }
        const failure = await reopenFailure(retiring.opened);
        if (failure) {
          yield failure;
          return;
        }
      }
    },
  };
}
