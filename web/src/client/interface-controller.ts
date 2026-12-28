import type { ProfileInterface } from '@theoremjs/agents/interface';
import { Describer } from './described.ts';
import type { ClientFailure } from './failure.ts';
import { Store } from './store.ts';
import type { TheoremTransport } from './transport.ts';

/** `failure` is worded with the default labels: the profile's is not known until it loads. */
export type TheoremInterfaceState =
  | { status: 'loading'; iface: null; failure: null }
  | { status: 'ready'; iface: ProfileInterface; failure: null }
  | { status: 'error'; iface: null; failure: ClientFailure };

/**
 * A profile's client-safe interface, asked of the host once someone follows. Each method is bound.
 */
export interface InterfaceController {
  getState(): TheoremInterfaceState;
  /** Called after each change. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Asks another transport. The last interface stays until it describes itself. */
  update(options: { transport: TheoremTransport }): void;
}

export function createInterfaceController(options: {
  transport: TheoremTransport;
}): InterfaceController {
  const describer = new Describer<ProfileInterface>(
    options.transport,
    ({ iface, describeFailure }) => {
      if (describeFailure) store.set({ status: 'error', iface: null, failure: describeFailure });
      else if (iface) store.set({ status: 'ready', iface, failure: null });
    },
  );
  const store = new Store<TheoremInterfaceState>(
    { status: 'loading', iface: null, failure: null },
    describer.follow,
  );
  return {
    getState: store.get,
    subscribe: store.subscribe,
    update: ({ transport }) => describer.setTransport(transport),
  };
}
