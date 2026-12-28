import type { TurnEvent } from '@theoremjs/agents';
import { type ToolCall, toolCallsOf, toolSnapshotFromEvents } from '@theoremjs/agents/interface';
import { Describer, type Description } from './described.ts';
import { type ClientFailure, clientFailure } from './failure.ts';
import type { HostInterface, HostTransport } from './host-transport.ts';
import type { PageTools } from './live/live-page-tool.ts';
import { withPageToolDispatch } from './page-dispatch.ts';
import { Store } from './store.ts';
import { continueGatedToolInvocation, type PersonGateResolution } from './tool-resume.ts';
import type { ClientTurnEvent } from './transport.ts';
import { issuedOperationId } from './turn-client.ts';

/** One call of one of the host's tools, as it streams. */
export type TheoremHostCall = {
  /** The page's id for the call, before the host names it. */
  id: string;
  name: string;
  input: unknown;
  /** Everything the host streamed for the call, answers included. */
  events: TurnEvent[];
  /** The call as its events fold: its state is the phase it is in. */
  call: ToolCall | null;
  /** The tool's latest progress report while it runs. */
  progress: unknown;
  isRunning: boolean;
  /** The call never reached its tool, or its stream broke. */
  failure: ClientFailure | null;
  /** The answer on its way to the gate the call paused on. */
  answering: PersonGateResolution['action'] | null;
  startedAt: number;
  /** Round trip, once it settles or pauses. */
  elapsedMs: number | null;
};

/** A host as the page sees it, and this page's calls of its tools. */
export type TheoremHostState = Description<HostInterface> & {
  /** This page's calls, newest first. */
  calls: TheoremHostCall[];
};

export type HostControllerOptions = { transport: HostTransport; pageTools?: PageTools };

/**
 * One host profile, with no framework. Read it with `getState` and follow it with `subscribe`;
 * each method is bound. The host is asked to describe itself once someone follows.
 */
export interface HostController {
  getState(): TheoremHostState;
  /** Called after each change. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Uses another transport, or other page tools, from the next request on. The calls stay. */
  update(options: HostControllerOptions): void;
  /** Starts a call of the tool `name` and returns its id at once. Calls run side by side. */
  run(name: string, input: unknown): string;
  /**
   * Answers the gate the call `id` paused on. It does nothing while the call waits at no gate, or
   * while an answer to that gate is on its way. It never rejects: a failure is in the call.
   */
  answer(id: string, resolution: PersonGateResolution): Promise<void>;
  /** Stops the call `id`; what it streamed stays. */
  cancel(id: string): void;
  /** Stops every call. */
  cancelAll(): void;
}

function callId(): string {
  return typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `call-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function withEvent(call: TheoremHostCall, event: TurnEvent): Partial<TheoremHostCall> {
  const events = [...call.events, event];
  const progress =
    event.type === 'tool' && event.tool.phase === 'progress' ? event.tool.data : call.progress;
  return { events, call: toolCallsOf(events)[0] ?? null, progress };
}

type Send = (onEvent: (event: ClientTurnEvent) => void, signal: AbortSignal) => Promise<void>;

class HostCalls implements HostController {
  #options: HostControllerOptions;
  #transport: HostTransport;
  #permissions: string[] = [];
  readonly #running = new Map<string, AbortController>();
  readonly #describer: Describer<HostInterface>;
  readonly #store: Store<TheoremHostState>;

  constructor(options: HostControllerOptions) {
    this.#options = options;
    this.#transport = withPageToolDispatch(options.transport, options.pageTools);
    this.#describer = new Describer(options.transport, (said) => this.#store.set(said));
    this.#store = new Store<TheoremHostState>(
      { iface: null, describeFailure: null, calls: [] },
      this.#describer.follow,
    );
  }

  getState = (): TheoremHostState => this.#store.get();
  subscribe = (listener: () => void): (() => void) => this.#store.subscribe(listener);

  update = (options: HostControllerOptions): void => {
    const { transport, pageTools } = this.#options;
    if (options.transport === transport && options.pageTools === pageTools) return;
    this.#options = options;
    this.#transport = withPageToolDispatch(options.transport, options.pageTools);
    this.#describer.setTransport(options.transport);
  };

  run = (name: string, input: unknown): string => {
    const id = callId();
    const call: TheoremHostCall = {
      id,
      name,
      input,
      events: [],
      call: null,
      progress: undefined,
      isRunning: true,
      failure: null,
      answering: null,
      startedAt: Date.now(),
      elapsedMs: null,
    };
    this.#store.set({ calls: [call, ...this.getState().calls] });
    const transport = this.#transport;
    void this.#stream(id, (onEvent, signal) => transport.call({ name, input }, onEvent, signal));
    return id;
  };

  answer = async (id: string, resolution: PersonGateResolution): Promise<void> => {
    const held = this.#callOf(id);
    const state = held?.call?.state;
    if (!held?.call || state?.phase !== 'gate' || held.answering !== null) return;
    const { callId: gateId } = held.call;
    const operationId = issuedOperationId(held.call);
    const reply = continueGatedToolInvocation({
      toolName: held.name,
      gate: state.gate,
      sessionPermissions: this.#permissions,
      resolution,
    });
    if (reply.decision === 'approve') this.#permissions = reply.sessionPermissions;
    const snapshot = toolSnapshotFromEvents(held.events);
    const sessionPermissions = this.#permissions;
    const transport = this.#transport;
    this.#change(id, { answering: resolution.action });
    await this.#stream(id, (onEvent, signal) =>
      transport.invoke(
        {
          gateId,
          operationId,
          decision: reply.decision,
          ...(reply.decision === 'approve' && reply.secret !== undefined
            ? { secret: reply.secret }
            : {}),
          // why: A host without sessions (the studio) replays the paused call; others ignore it.
          replay: {
            name: held.name,
            input: state.gate.preparedArguments ?? held.input,
            gateKind: state.gate.kind,
            sessionPermissions,
            ...(snapshot ? { snapshot } : {}),
          },
        },
        onEvent,
        signal,
      ),
    );
  };

  cancel = (id: string): void => {
    this.#running.get(id)?.abort();
    this.#running.delete(id);
  };

  cancelAll = (): void => {
    for (const id of [...this.#running.keys()]) this.cancel(id);
  };

  #callOf(id: string): TheoremHostCall | undefined {
    return this.getState().calls.find((call) => call.id === id);
  }

  #change(id: string, change: Partial<TheoremHostCall>): void {
    const { calls } = this.getState();
    this.#store.set({
      calls: calls.map((call) => (call.id === id ? { ...call, ...change } : call)),
    });
  }

  /** Streams one request's events into the call, then marks it settled or failed. */
  async #stream(id: string, send: Send): Promise<void> {
    const running = new AbortController();
    this.#running.set(id, running);
    const started = performance.now();
    this.#change(id, { isRunning: true, failure: null });
    let failure: ClientFailure | null = null;
    try {
      await send((event) => {
        if (event.type === 'unsupported' || event.type === 'malformed') return;
        const call = this.#callOf(id);
        if (call) this.#change(id, withEvent(call, event));
      }, running.signal);
    } catch (err) {
      failure = running.signal.aborted ? null : clientFailure(err);
    }
    if (this.#running.get(id) === running) this.#running.delete(id);
    this.#change(id, {
      isRunning: false,
      answering: null,
      failure,
      elapsedMs: performance.now() - started,
    });
  }
}

export function createHostController(options: HostControllerOptions): HostController {
  return new HostCalls(options);
}
