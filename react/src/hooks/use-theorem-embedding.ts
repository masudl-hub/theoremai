import type {
  EmbeddingController,
  EmbeddingTransport,
  TheoremEmbeddingState,
} from '@theoremjs/web/client';
import { createEmbeddingController } from '@theoremjs/web/client';
import { useCallback } from 'react';
import { useController } from './use-controller.ts';

const stop = (controller: EmbeddingController) => controller.cancel();

/**
 * One embedding profile: describe it once, then `embed(inputs)` as often as
 * needed. A new embedding aborts the one still running. A React binding of
 * `createEmbeddingController` from `@theoremjs/web/client`.
 */
export function useTheoremEmbedding(
  transport: EmbeddingTransport,
): TheoremEmbeddingState & Pick<EmbeddingController, 'embed' | 'cancel'> {
  const [controller, state] = useController(createEmbeddingController, { transport }, stop);
  const embed = useCallback<EmbeddingController['embed']>(
    (...args) => {
      // why: `embed` is of its render's transport, so an effect that lists it embeds again on a new one.
      controller.update({ transport });
      return controller.embed(...args);
    },
    [controller, transport],
  );
  return { ...state, embed, cancel: controller.cancel };
}
