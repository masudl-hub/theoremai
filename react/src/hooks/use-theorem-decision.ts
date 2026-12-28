import type {
  DecisionController,
  DecisionTransport,
  TheoremDecisionState,
} from '@theoremjs/web/client';
import { createDecisionController } from '@theoremjs/web/client';
import { useCallback } from 'react';
import { useController } from './use-controller.ts';

const stop = (controller: DecisionController) => controller.cancel();

/**
 * One decision profile: describe it once, then `decide(state)` as often as
 * needed. A new decision aborts the one still running. When the host builds its
 * questions for each decision, `input` is what its builder takes (`iface.build.input`).
 * A React binding of `createDecisionController` from `@theoremjs/web/client`.
 */
export function useTheoremDecision(
  transport: DecisionTransport,
): TheoremDecisionState & Pick<DecisionController, 'decide' | 'cancel'> {
  const [controller, state] = useController(createDecisionController, { transport }, stop);
  const decide = useCallback<DecisionController['decide']>(
    (...args) => {
      // why: `decide` is of its render's transport, so an effect that lists it decides again on a new one.
      controller.update({ transport });
      return controller.decide(...args);
    },
    [controller, transport],
  );
  return { ...state, decide, cancel: controller.cancel };
}
