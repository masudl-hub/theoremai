import type {
  EmbeddingIndexController,
  EmbeddingIndexState,
  EmbeddingTransport,
} from '@theoremjs/web/client';
import { createEmbeddingIndexController } from '@theoremjs/web/client';
import { useController } from './use-controller.ts';

const stop = (controller: EmbeddingIndexController) => controller.cancel();

/**
 * Documents embedded for search with `task: 'document'`, as many requests as
 * the profile's limits need, one after another. A new index aborts the one
 * still running; a request that fails stops it. A React binding of
 * `createEmbeddingIndexController` from `@theoremjs/web/client`.
 */
export function useEmbeddingIndex(
  transport: EmbeddingTransport,
): EmbeddingIndexState & Pick<EmbeddingIndexController, 'index' | 'cancel'> {
  const [controller, state] = useController(createEmbeddingIndexController, { transport }, stop);
  return { ...state, index: controller.index, cancel: controller.cancel };
}
