import type { SessionEventOf } from '@theoremjs/agents';

export type LiveSessionStatus =
  | 'disconnected'
  | 'connecting'
  /** The call dropped and the client is taking it up again. */
  | 'reconnecting'
  | 'ready'
  | 'listening'
  | 'speaking'
  | 'working'
  | 'error';

export type LiveConnectPhase = 'socket' | 'microphone';

/** What a live call is doing, for its status line; the UI words it. */
export type LiveState =
  | 'calling_tool'
  | 'connecting'
  | 'reconnecting'
  | 'requesting_mic'
  | 'speaking'
  | 'connected'
  | 'muted'
  | 'listening'
  | 'error'
  | 'ended';

export function liveState(args: {
  status: LiveSessionStatus;
  connectPhase: LiveConnectPhase | null;
  toolName: string | null;
  isMuted: boolean;
  voiceEnabled?: boolean;
}): LiveState {
  if (args.status === 'reconnecting') return 'reconnecting';
  if (args.toolName) return 'calling_tool';
  if (args.connectPhase === 'socket') return 'connecting';
  if (args.connectPhase === 'microphone') return 'requesting_mic';
  if (args.status === 'speaking') return 'speaking';
  if (args.status === 'listening' || args.status === 'ready') {
    if (args.voiceEnabled === false) return 'connected';
    return args.isMuted ? 'muted' : 'listening';
  }
  if (args.status === 'connecting') return 'connecting';
  if (args.status === 'error') return 'error';
  return 'ended';
}

/**
 * Why a live call ended, as `onCallEnded` gets it.
 *
 * - `cancelled`: the person ended the call before it first connected.
 * - `user`: the person ended the call after it connected.
 * - `agent`: the other side closed the call: the relay closed the socket, or the provider ended
 *   the session (`session`) and the call was not taken up again.
 * - `failed`: the call failed, with the error, as `onError` got it.
 */
export type LiveCallEnd =
  | { cause: 'cancelled' }
  | { cause: 'user' }
  | { cause: 'agent'; session?: SessionEventOf<'ended'> }
  | { cause: 'failed'; error: Error };
