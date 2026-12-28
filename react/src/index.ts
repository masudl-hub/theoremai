/**
 * Headless React bindings for Theorem — hooks and a transport, no styling.
 *
 * - `@theoremjs/react`         hooks + transport (this entry)
 * - `@theoremjs/react/ui`      Astryx chat UI built on these hooks
 * - `@theoremjs/react/server`  `@theoremjs/web/server`: `createTheoremHandler` (and `createTheoremDecisionHandler`, `createTheoremEmbeddingHandler`, `createTheoremHostHandler`) for the host side
 *
 * @module
 */

export * from '@theoremjs/web/client';
export { useEmbeddingIndex } from './hooks/use-embedding-index.ts';
export {
  type TheoremChatState,
  type UseTheoremChatOptions,
  useChatDraft,
  useTheoremChat,
} from './hooks/use-theorem-chat.ts';
export { useTheoremDecision } from './hooks/use-theorem-decision.ts';
export { useTheoremEmbedding } from './hooks/use-theorem-embedding.ts';
export { useTheoremHost } from './hooks/use-theorem-host.ts';
export { useTheoremInterface } from './hooks/use-theorem-interface.ts';
