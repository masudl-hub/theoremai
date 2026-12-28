import type { DecisionAsset, DecisionJson } from '@theoremjs/agents';
import type {
  DecisionInterface,
  DecisionReplyResult,
  DecisionTransport,
} from './decision-transport.ts';
import { Describer, type Description } from './described.ts';
import { NOT_CALLED, OneCall, type OneCallState } from './one-call.ts';
import { Store } from './store.ts';

/** A decision profile and its last decision, which stays while the next one runs. */
export type TheoremDecisionState = Description<DecisionInterface> &
  OneCallState<'deciding', DecisionReplyResult>;

/**
 * One decision profile, with no framework. Read it with `getState` and follow it with
 * `subscribe`; each method is bound. The host is asked to describe the profile once someone
 * follows.
 */
export interface DecisionController {
  getState(): TheoremDecisionState;
  /** Called after each change. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /**
   * Uses another transport from the next call on. The description, the result and a call still
   * running stay until the new transport describes itself or is called.
   */
  update(options: { transport: DecisionTransport }): void;
  /**
   * Decides on `state`. A new decision aborts the one still running. When the host builds its
   * questions for each decision, `input` is what its builder takes (`iface.build.input`). It
   * never rejects: a failure is in the state.
   */
  decide(
    state: Exclude<DecisionJson, null>,
    assets?: Record<string, DecisionAsset>,
    input?: unknown,
  ): Promise<void>;
  /** Stops the decision still running; the last result stays. */
  cancel(): void;
}

export function createDecisionController(options: {
  transport: DecisionTransport;
}): DecisionController {
  let { transport } = options;
  const describer = new Describer(transport, (description) => store.set(description));
  const store = new Store<TheoremDecisionState>(
    { iface: null, describeFailure: null, ...NOT_CALLED },
    describer.follow,
  );
  const call = new OneCall<'deciding', DecisionReplyResult>('deciding', store);
  return {
    getState: store.get,
    subscribe: store.subscribe,
    update: (next) => {
      transport = next.transport;
      describer.setTransport(transport);
    },
    decide: (state, assets, input) => {
      const to = transport;
      return call.run(to.traces, (signal) => to.decide(state, signal, assets, input));
    },
    cancel: () => call.cancel(),
  };
}
