/**
 * What the app and a controller give each other, beside its settings and its state.
 * `scripts/gen-swift-client.ts` writes each as Swift.
 *
 * @module
 */

import type {
  ClientFailure,
  LiveCallEnd,
  LiveConnection,
  LiveVideoFrame,
} from '../../web/src/client/index.ts';

export type { DecisionAsset } from '@theoremjs/agents';
export type {
  AnotherDeviceSession,
  AnotherDeviceSessionStart,
  AnotherDeviceStartRefused,
} from '../../react/src/client/another-device-capture.ts';
export type {
  DecisionReply,
  EmbeddingReply,
  EmbedOptions,
  PageDispatchResult,
  SendTextOptions,
  SentTurn,
  TheoremConversationRequest,
  TheoremEarlierPage,
  TheoremFollowRequest,
  TheoremHostCallRequest,
  TheoremInvokeRequest,
  TheoremRewindRequest,
  TheoremRewound,
  TheoremSteerReply,
  TheoremSteerRequest,
  TheoremStopRequest,
  TheoremTurnRequest,
  TheoremWakeRequest,
} from '../../web/src/client/index.ts';
export type { TheoremNotifyRequest } from '../../web/src/client/transport.ts';

/** What a live call opens. */
export type LiveOpening = Omit<LiveConnection, 'createSocket'>;

/** A picture of the call's camera. `data` is the image in base64. */
export type LivePicture = Omit<LiveVideoFrame, 'bytes'>;

/** The relay opened the call: the id it gave the call, and the profile it runs. */
export type LiveSessionInfo = { sessionId?: string; profile?: string };

/** Why a call ended. */
export type LiveCallEnding =
  | Exclude<LiveCallEnd, { cause: 'failed' }>
  | { cause: 'failed'; failure: ClientFailure };

export type { ConnectionSettings } from './controllers/app.ts';
export type { ChatSettings } from './controllers/chat.ts';
export type { LiveCallSettings } from './controllers/live.ts';
