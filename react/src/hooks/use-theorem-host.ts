import type {
  HostController,
  HostTransport,
  PageTools,
  TheoremHostState,
} from '@theoremjs/web/client';
import { createHostController } from '@theoremjs/web/client';
import { useCallback } from 'react';
import { useController } from './use-controller.ts';

const stop = (controller: HostController) => controller.cancelAll();

/**
 * One host profile: describe it once, then `run(name, input)` any of its tools
 * as often as needed, and answer the gates a call pauses on. `run` returns the
 * call's id at once; calls run side by side, and `cancel` stops one. A React
 * binding of `createHostController` from `@theoremjs/web/client`.
 */
export function useTheoremHost(
  transport: HostTransport,
  pageTools?: PageTools,
): TheoremHostState & Pick<HostController, 'run' | 'answer' | 'cancel'> {
  const [controller, state] = useController(createHostController, { transport, pageTools }, stop);
  const run = useCallback<HostController['run']>(
    (name, input) => {
      // why: `run` is of its render's transport, so an effect that lists it runs again on a new one.
      controller.update({ transport, pageTools });
      return controller.run(name, input);
    },
    [controller, transport, pageTools],
  );
  return {
    ...state,
    run,
    answer: controller.answer,
    cancel: controller.cancel,
  };
}
