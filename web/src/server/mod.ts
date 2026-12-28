/**
 * Server half of `@theoremjs/web`: serve one profile to the chat UI, a
 * decision profile to the decision UI, or a host profile's tools to the host UI or to MCP clients.
 * `@theoremjs/react/server` re-exports it.
 *
 * @module
 */

export { theoremHostCallRequestSchema } from '../client/host-transport.ts';
export type { LiveClientMessage, LiveOpenMessage } from '../client/live-messages.ts';
export { transcriptBlockSchema } from '../client/transcript-schema.ts';
export {
  type StatedTurn,
  theoremConversationRequestSchema,
  theoremFollowRequestSchema,
  theoremInvokeRequestSchema,
  theoremNotifyRequestSchema,
  theoremReplaySchema,
  theoremRewindRequestSchema,
  theoremStartRequestSchema,
  theoremSteerRequestSchema,
  theoremStopRequestSchema,
  theoremTurnRequestSchema,
  theoremWakeRequestSchema,
} from '../client/transport.ts';
export {
  answerReply,
  type ConversationHost,
  type ConversationUse,
  conversationView,
  type IssuedWalkAway,
  messageReply,
  type OpenedConversation,
  openConversation,
  type PostedMessage,
  postedMessage,
  type ReplyCompaction,
  type ReplyLine,
  type ReplyRead,
  type ReplyRunner,
  type ReplySaving,
  type ReplyToSave,
  type ReplyTurn,
  readerConversationHost,
  rewindConversation,
  type ShapedReply,
  startConversation,
  statelessRefusal,
  type WalkedAwayCall,
  waitingCalls,
  wakeReply,
} from './conversation.ts';
export type {
  AppInbox,
  CheckedMessage,
  ContinueChoice,
  ConversationCore,
  FollowUpArgs,
  Generation,
  HoldStop,
  MessageArgs,
  Reply,
  ReplyPrepare,
  ReplyWiring,
  RunEnd,
  SaveHooks,
  WakeArgs,
} from './conversation-core.ts';
export { followedUp, type NamedHold, namedRun } from './conversation-core.ts';
export { type ChatReader, detachedEnding, readerOf, uncertainEnd } from './conversation-inbox.ts';
export {
  type ConversationSnapshot,
  type ConversationState,
  type ConversationStateSnapshot,
  type ConversationWriteResult,
  conversationStateSchema,
  createMemoryConversationStore,
  createSealedConversationStore,
  type DetachedEnding,
  emptyConversation,
  type PausedReply,
  type ReplyEnd,
  type SealedConversationStoreOptions,
  type StoredConversation,
  storedConversationSchema,
  type TheoremConversationStore,
  type ToolEndBlocks,
  type TranscriptPaging,
  type TranscriptWindow,
  toolEndBlocks,
  transcriptWindow,
  type UncompactedBase,
  unknownConversation,
  type WriteContext,
  withToolEnd,
} from './conversation-store.ts';
export {
  createTheoremConversationCore,
  type TheoremConversationCoreOptions,
} from './create-conversation-core.ts';
export {
  createMemoryCredentialStore,
  type TheoremCredentialStore,
  type TheoremCredentials,
} from './credential-store.ts';
export {
  createTheoremDecisionHandler,
  type DecisionQuestionsBuilder,
  isQuestionsBuilder,
  type TheoremDecisionHandlerOptions,
} from './decision-handler.ts';
export {
  createTheoremEmbeddingHandler,
  embedBodySchema,
  embedRequest,
  type TheoremEmbeddingHandlerOptions,
} from './embedding-handler.ts';
export {
  createTheoremHandler,
  createTheoremHostHandler,
  type MessageIntake,
  readBody,
  type TheoremHandlerOptions,
  type TheoremHostHandlerOptions,
  type TheoremRequestContext,
  theoremSession,
  theoremSessionId,
} from './handler.ts';
export { liveHostEnvelope } from './live-envelopes.ts';
export { createTheoremMcpHandler, type TheoremMcpHandlerOptions } from './mcp-handler.ts';
export { createMemoryNotifier, type TheoremNotifier } from './notifier.ts';
export {
  createOwnInbox,
  type OwnInbox,
  openRun,
  personMessageOf,
  type RunInbox,
  scopedStop,
  steerRun,
} from './own-inbox.ts';
export {
  createMemoryPageToolBroker,
  type PageToolBroker,
  type PageToolResult,
  pageToolResultSchema,
  sessionPageDispatch,
} from './page-dispatch.ts';
export {
  createMemoryReplyFeed,
  type ReplyFeedListener,
  type TheoremReplyFeed,
} from './reply-feed.ts';
export { checkRequest, parseLiveClientMessage, parseLiveOpenMessage } from './request-check.ts';
export { sessionStateStore } from './session-authority.ts';
export {
  createTheoremSessionBoundary,
  type PreparedLiveOpen,
  type SessionBoundaryOptions,
  type TheoremSessionBoundary,
} from './session-boundary.ts';
export type { CoreContext } from './session-calls.ts';
export type { TheoremSessionCapacity } from './session-limits.ts';
export {
  createMemorySessionStore,
  type MemorySessionStoreOptions,
  type PendingToolGate,
  type SessionSnapshot,
  type SessionToolOperation,
  type SessionWriteResult,
  type TheoremSessionState,
  type TheoremSessionStore,
  theoremSessionStateSchema,
} from './session-store.ts';
export { tellEveryResult } from './tell-every-result.ts';
export { sessionToolCoordinator } from './tool-operations.ts';
export { kernelTurnInput, liveSessionOpen } from './turn-input.ts';
export type { ReplyRefusal } from './turn-wiring.ts';
