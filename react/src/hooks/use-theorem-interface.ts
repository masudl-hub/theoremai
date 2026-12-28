import type { TheoremInterfaceState, TheoremTransport } from '@theoremjs/web/client';
import { createInterfaceController } from '@theoremjs/web/client';
import { useController } from './use-controller.ts';

/**
 * Ask the transport for the host profile's client-safe interface. A new transport keeps the last
 * interface up until it describes itself. A React binding of `createInterfaceController` from
 * `@theoremjs/web/client`.
 */
export function useTheoremInterface(transport: TheoremTransport): TheoremInterfaceState {
  return useController(createInterfaceController, { transport })[1];
}
