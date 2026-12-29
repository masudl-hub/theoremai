// why: This is browser code; a Deno program that reaches it through `@theoremjs/web/client` checks it with the DOM.
/// <reference lib="dom" />
/**
 * Pure client-side SDK for THEOREM Gemini 3.1 Flash Live sessions over WebSocket relay.
 *
 * Handles:
 * - Bidirectional WebSocket connection to `/api/live/relay`.
 * - 16-bit 16kHz PCM microphone audio recording & streaming.
 * - Gapless 24kHz PCM / WAV model voice playback scheduling.
 * - Barge-in interruption cancellation (instant audio queue flush).
 * - Quiet-mic gate while model audio plays (reduces false barge-in from speaker bleed).
 * - UI tool execution and response routing.
 *
 * @module
 */

import {
  describeError,
  type JsonValue,
  labelText,
  type SessionEvent,
  type SessionEventOf,
  TheoremError,
  type TraceRecord,
  type TurnEventOf,
  type TurnHistoryMessage,
} from '@theoremjs/agents';
import { base64ToBytes, bytesToBase64 } from '@theoremjs/agents/kernel';
import { float32Rms, float32RmsToLevel, timeDomainBytesToLevel } from './audio-level.ts';
import {
  applyLiveToolTurnEvent,
  liveTranscriptFromEvidence,
  shouldForwardMicFrame,
} from './live/live-mic-forward.ts';
import {
  type LiveClientTuning,
  type ResolvedLiveTuning,
  resolveLiveTuning,
} from './live/live-options.ts';
import type { PageTools } from './live/live-page-tool.ts';
import type { LiveCallEnd, LiveConnectPhase, LiveSessionStatus } from './live/live-state.ts';
import type { LiveGateReply, LiveToolGatePrompt } from './live/live-tool.ts';
import { runLiveToolCall } from './live/run-live-tool-call.ts';
import { readWave } from './live/wav.ts';
import { isPermissionDeniedError } from './live-errors.ts';
import {
  type ExecuteToolOnRelay,
  type LiveClientMessage,
  type LiveOpenMessage,
  type LiveServerEnvelope,
  type LiveToolStep,
  liveClientMessageSchema,
  parseLiveServerEnvelope,
} from './live-messages.ts';
import { MIC_CAPTURE_PROCESSOR, micCaptureWorkletUrl } from './mic-capture.ts';
import { downsampleAndConvertToInt16, pcm16BytesToFloat32 } from './pcm-downsample.ts';
import { type ClientTurnEvent, hostError, type StatedTurn } from './transport.ts';
import { issuedOperationId } from './turn-client.ts';
import { WIRE_VERSION } from './wire-version.ts';

type LiveToolCall = {
  operationId?: string;
  id: string;
  name: string;
  arguments: Record<string, unknown>;
};

type ExecuteToolReply = Extract<LiveServerEnvelope, { type: 'executeToolResult' }>;

/** One message to the relay, in the shape a relay checks with `parseLiveClientMessage`. */
function clientMessage(message: LiveClientMessage): string {
  return JSON.stringify(message);
}

type MediaChunk = { data: string; mimeType?: string };

type InboundTurnAccum = {
  toolCalls: LiveToolCall[];
  mediaChunks: MediaChunk[];
  cancelledToolIds: Set<string>;
  /** Calls that ended in this batch, so a relay that starts calls sends them no step. */
  endedToolIds: Set<string>;
};

function emptyInboundTurnAccum(): InboundTurnAccum {
  return {
    toolCalls: [],
    mediaChunks: [],
    cancelledToolIds: new Set(),
    endedToolIds: new Set(),
  };
}

export type { LiveConnection, LiveSocket, LiveSocketOpen } from './live-messages.ts';

import type { LiveSocket, LiveSocketOpen } from './live-messages.ts';

export interface LiveClientOptions extends LiveClientTuning {
  profile?: string;
  /** The host's own JSON for its relay, sent as the open message's `host`. */
  openMessage?: Record<string, unknown>;
  /** The value chosen for each of the profile's `inputs.options`, fixed for the call. */
  options?: Record<string, string>;
  /** Which prompt lines the call gets, for a host that lets its page choose (`pageStatesTurn`). */
  stated?: StatedTurn;
  /** The model picked for the call, when the profile allows it. */
  model?: string;
  /** That model's effort, when the binding allows it. */
  effort?: string;
  /** What the page tells the agent as the call opens; `setContext` replaces it during the call. */
  context?: unknown;
  /** The relay's WebSocket URL. Default: `/api/live/relay` on the page's host, with `?profile=`. */
  relayUrl?: string;
  /**
   * Makes the socket for each open, the first connect and every reconnect, given the URL the
   * client would open. It may wait, such as to fetch a token for this one open; the connect
   * timeout counts the wait, and a refusal fails this open as a lost socket does. In-process
   * connections reuse the same microphone, playback, and tool client. Default: `new WebSocket(url)`.
   */
  createSocket?: (url: string, open: LiveSocketOpen) => LiveSocket | Promise<LiveSocket>;
  /** Opens each call with `WIRE_VERSION`, for an app that ships apart from its relay. Default `false`. */
  sendWireVersion?: boolean;
  /**
   * The host's own message from its relay (`liveHostEnvelope`), as it arrives: ahead of what the
   * client is still reading, so a hang-up it carries lands before a close that follows it. Without
   * it, a host message reaches `onTurnEvent` as `unsupported`.
   */
  onHostMessage?: (message: JsonValue) => void;
  /** When false, skip microphone capture; session still receives model audio. */
  voiceIngress?: boolean;
  onStatusChange?: (status: LiveSessionStatus) => void;
  onConnectPhase?: (phase: LiveConnectPhase | null) => void;
  onTranscript?: (text: string, isUser: boolean, meta?: { interim?: boolean }) => void;
  /**
   * Every event the session sends, `unsupported` for a kind this client does
   * not know, and `malformed` for one that failed its check (left out; the call goes on).
   */
  onTurnEvent?: (event: ClientTurnEvent) => void;
  /** A trace record the session wrote, when the relay delivers them. */
  onTrace?: (record: TraceRecord) => void;
  /** A failure, typed by kind; word it with `clientFailure` and the interface's `labels`. */
  onError?: (error: Error) => void;
  /** Provider signalled the upstream session is draining (e.g. goAway). */
  onSessionClosing?: (timeLeftMs?: number) => void;
  /**
   * The provider ended the session after warning it would: not a failure.
   * `session.message` is the user's line; `session.ended` the close, for the builder.
   */
  onSessionEnded?: (session: SessionEventOf<'ended'>) => void;
  /**
   * The page's tools, by name. The client runs each call the model makes on the relay, and
   * answers a call dispatched to the page with the tool of that name. A call the page has no
   * tool for, or whose tool throws, is answered with no answer, so the turn never waits on it.
   */
  pageTools?: PageTools;
  /**
   * The reason a hang-up's close frame carries, read as the call hangs up: a relay that reads it
   * tells a hang-up, and the host's own why, from a lost connection. At most 123 bytes of UTF-8:
   * a longer one hangs up with no reason and goes to `onError` after; `undefined` gives none. A hang-up closes the socket with code 1000 either way; a socket the
   * client lets go for a reconnect closes with no code.
   */
  hangUpReason?: () => string | undefined;
  /**
   * The host's answer to a gate on a call: ask the user, then send what
   * `continueGatedToolInvocation` makes of their answer. Without it, every gate is refused.
   */
  onGate?: (prompt: LiveToolGatePrompt) => Promise<LiveGateReply>;
  /** The relay opened the call: the id it gave the call, and the profile it runs. */
  onSessionReady?: (info: { sessionId?: string; profile?: string }) => void;
  /**
   * The call ended, and why: once for each `connect`, after the client let the call go.
   * Reconnects inside the call do not end it. `onSessionEnded` is only the provider's close.
   */
  onCallEnded?: (end: LiveCallEnd) => void;
  /** A sound level from 0 to 1: the microphone's when `isUser`, else the model's speech. */
  onVolumeLevel?: (level: number, isUser: boolean) => void;
}

/**
 * Why the client lets its socket go: the person or the host hung up, with the reason its close
 * frame carries, or the socket is lost or replaced.
 */
type SocketCut = { kind: 'hang-up'; reason: string | undefined } | { kind: 'drop' };

/** invariant: A WebSocket close frame's reason holds at most 123 bytes of UTF-8 (RFC 6455 5.5). */
const CLOSE_REASON_MAX_BYTES = 123;

/** The close frame's code for a socket closed on purpose (RFC 6455 7.4.1). */
const NORMAL_CLOSURE = 1000;
/** The least time a call stays open before a later drop starts the tries to reconnect afresh. */
const STAYED_OPEN_MS = 1000;

/** A caught value as an `Error`; one that is not keeps its text as `internal` detail. */
function asError(err: unknown): Error {
  return err instanceof Error
    ? err
    : new TheoremError('internal', describeError(err), { cause: err });
}

/** The far side closed an open call with no handle to take it up: a clean close ends it, a broken one fails it. */
function farSideEnd(close: CloseEvent | undefined): LiveCallEnd {
  if (close === undefined || close.wasClean) return { cause: 'agent' };
  return {
    cause: 'failed',
    // labels-exempt: internal diagnostic; the user reads error.network
    error: new TheoremError('network', `live socket closed (${close.code})`),
  };
}

function safeDisconnect(node?: { disconnect?: () => void } | null): void {
  if (!node || typeof node.disconnect !== 'function') return;
  try {
    node.disconnect();
  } catch {
    // why: disconnect() throws for a node that is not connected; it is disconnected either way.
  }
}

/** invariant: The tool phases after which the relay sends a call no more steps. */
const RELAY_CALL_ENDS: ReadonlySet<string> = new Set(['complete', 'error', 'cancel', 'background']);

/** Closes a socket the client will not use. */
function closeQuietly(socket: LiveSocket): void {
  try {
    socket.close();
  } catch {
    // why: closing a socket that already closed throws; it is closed either way.
  }
}

function stopMediaTracks(stream?: { getTracks?: () => Array<{ stop: () => void }> } | null): void {
  if (!stream || typeof stream.getTracks !== 'function') return;
  for (const track of stream.getTracks()) {
    track.stop();
  }
}

function checkMicFrameForward(args: {
  bargeInRms: number;
  isMuted: boolean;
  wsOpen: boolean;
  hasPlaybackNodes: boolean;
  status: LiveSessionStatus;
  inputFloat32: Float32Array;
}): boolean {
  const rms = float32Rms(args.inputFloat32);
  const modelPlaying = args.hasPlaybackNodes || args.status === 'speaking';
  return shouldForwardMicFrame({
    isMuted: args.isMuted,
    socketOpen: args.wsOpen,
    modelPlaying,
    rms,
    bargeInRmsWhileSpeaking: args.bargeInRms,
  });
}

function resolveWorkingStatusTransition(
  currentStatus: LiveSessionStatus,
  serverWorking: boolean,
): LiveSessionStatus | null {
  if (currentStatus === 'listening' && serverWorking) return 'working';
  if (currentStatus === 'working' && !serverWorking) return 'listening';
  return null;
}

/** What one `connect` takes. */
export interface LiveConnectOptions {
  /** The call's audio output, from `prepareLiveAudio`. Default: the call opens its own. */
  audio?: AudioContext;
}

/**
 * Opens the call's audio output and asks it to play. Call it inside the person's press, before
 * any `await`, and give it to `connect({ audio })`.
 */
export function prepareLiveAudio(): AudioContext {
  const audio = new globalThis.AudioContext();
  if (audio.state === 'suspended') {
    audio.resume().catch(() => {
      // why: connect resumes it again, and a refusal there reaches the call as before.
    });
  }
  return audio;
}

export class LiveSessionClient {
  private ws: LiveSocket | null = null;
  private audioContext: AudioContext | null = null;
  /** The page's own audio output, until the first open takes it. */
  private preparedAudio: AudioContext | null = null;
  private micStream: MediaStream | null = null;
  private micSource: MediaStreamAudioSourceNode | null = null;
  private micWorklet: AudioWorkletNode | null = null;
  private micWorkletModuleLoaded = false;
  private playbackNodes: AudioBufferSourceNode[] = [];
  private playbackBus: GainNode | null = null;
  private playbackAnalyser: AnalyserNode | null = null;
  private playbackMeterFrame = 0;
  private playbackMeterBuffer: Uint8Array<ArrayBuffer> | null = null;
  private nextPlaybackTime = 0;
  private status: LiveSessionStatus = 'disconnected';
  /** Server reported background work (reasoning / async tools) still in flight. */
  private serverWorking = false;
  private micActivating = false;
  private connectTimeout: ReturnType<typeof setTimeout> | null = null;
  private isMuted = false;
  private options: LiveClientOptions;
  private readonly tuning: ResolvedLiveTuning;
  /** Serialize control-plane handling (tools / status) without waiting on audio decode. */
  private inboundChain: Promise<void> = Promise.resolve();
  /** Ordered model-audio playback queue (separate so tools are not stuck behind decode). */
  private audioChain: Promise<void> = Promise.resolve();
  /**
   * Tool calls, one at a time in the order the model made them. Apart from
   * `inboundChain`: a call waits on the relay's reply, which arrives inbound.
   */
  private toolChain: Promise<void> = Promise.resolve();
  /** Bumped on barge-in / cancel so stale audioChain work is skipped. */
  private audioEpoch = 0;
  /** Page tools' `afterHeard` steps, waiting for the model's reply to be over and heard. */
  private heardSteps: Array<() => void> = [];
  /** The model's reply is still coming: it sent sound, words or a call since its last turn ended. */
  private replyOpen = false;
  private pendingExecuteResults = new Map<
    string,
    { callId: string; resolve: (value: LiveToolStep) => void; reject: (reason: Error) => void }
  >();
  /** The page's context package, and the JSON of the one the relay last got. */
  private context: unknown;
  private sentContext: string | undefined;
  /** The provider's latest handle for taking this call up again after a drop. */
  private history: TurnHistoryMessage[] = [];
  private providerState: import('@theoremjs/agents').ProviderCheckpoint | undefined;
  /** The session said it ended, or failed: a close after that is the end, not a drop. */
  private sessionOver = false;
  /** A call is open from `connect` until its end is told, so each call ends once. */
  private callOpen = false;
  /** The open call has connected at least once: a hang-up after that is not a cancel. */
  private callConnected = false;
  /** What the session last said of its own end: the provider's close, or a failure. */
  private sessionEnd: LiveCallEnd | undefined;
  /** When the call dropped, for the time away a resume reports. */
  private droppedAt: number | undefined;
  /** When the call that could not reconnect dropped: the next call takes it up again. */
  private lostAt: number | undefined;
  private reconnectTries = 0;
  /** When the call last opened: one that drops again soon after goes on with the same tries. */
  private openSince: number | undefined;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  /** Bumped on each teardown, so a socket that arrives after its open was given up is closed. */
  private openGeneration = 0;
  /** Why the last try at opening failed, kept as the cause when the reconnects run out. */
  private lastOpenError: Error | undefined;
  /** The relay said it starts each call (`ready.startsToolCalls`); the page answers only its steps. */
  private relayStartsCalls = false;
  /** The model's calls the relay may send a step for, by id, until each settles. */
  private relayCalls = new Map<string, LiveToolCall>();
  private gateChain: Promise<void> = Promise.resolve();
  /** Calls whose step the page is answering now. */
  private relayRunning = new Set<string>();

  constructor(options: LiveClientOptions) {
    this.options = options;
    this.tuning = resolveLiveTuning(options);
    this.context = options.context;
  }

  private setStatus(newStatus: LiveSessionStatus): void {
    this.status = newStatus;
    if (newStatus === 'listening' || newStatus === 'disconnected' || newStatus === 'error') {
      this.clearConnectTimeout();
    }
    this.options.onStatusChange?.(newStatus);
  }

  /** Tell the host the call ended, once per call, after everything else the end does. */
  private endCall(end: LiveCallEnd): void {
    // why: A call that ends some other way first runs its waiting steps now, not never.
    this.runHeardSteps();
    this.replyOpen = false;
    this.releaseAudio();
    if (!this.callOpen) return;
    this.callOpen = false;
    this.sessionEnd = undefined;
    this.options.onCallEnded?.(end);
  }

  /** Still opening: the first connect, or a try at taking a dropped call up again. */
  private get opening(): boolean {
    return this.status === 'connecting' || this.status === 'reconnecting';
  }

  private setConnectPhase(phase: LiveConnectPhase | null): void {
    this.options.onConnectPhase?.(phase);
  }

  private clearConnectTimeout(): void {
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
  }

  /**
   * Lets the socket go. A step still waiting on the relay fails as `network` when the socket is
   * lost, or as `cancelled` when the host hung up: its own `disconnect()` is no failure.
   */
  private detachWebSocket(cut: SocketCut): void {
    for (const [callId, pending] of this.pendingExecuteResults) {
      pending.reject(
        cut.kind === 'hang-up'
          ? // labels-exempt: internal diagnostic; a cancelled step reaches no onError
            new TheoremError('cancelled', `the call ended before call ${callId} settled`)
          : // labels-exempt: internal diagnostic; the user reads error.network
            new TheoremError('network', `live session closed before call ${callId} settled`),
      );
    }
    this.pendingExecuteResults.clear();
    this.relayCalls.clear();
    if (!this.ws) return;
    this.ws.onopen = null;
    this.ws.onmessage = null;
    this.ws.onclose = null;
    this.ws.onerror = null;
    try {
      if (cut.kind === 'hang-up') this.ws.close(NORMAL_CLOSURE, cut.reason);
      else this.ws.close();
    } catch {
      // why: closing a socket that already closed throws; the connection is over either way.
    }
    this.ws = null;
  }

  private clearReconnect(): void {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    this.reconnectTries = 0;
    this.openSince = undefined;
    this.droppedAt = undefined;
    this.lastOpenError = undefined;
  }

  private teardownConnection(cut: SocketCut): void {
    this.openGeneration += 1;
    this.clearConnectTimeout();
    this.micActivating = false;
    // why: The next connection's messages must not wait behind a microphone this one still asks for.
    this.inboundChain = Promise.resolve();
    this.setConnectPhase(null);
    this.detachWebSocket(cut);
    this.cleanupAudio();
  }

  /** End the session on `error`: a failed connect or a lost socket. */
  private failSession(error: Error): void {
    if (this.status === 'error' || this.status === 'disconnected') return;
    this.clearReconnect();
    this.teardownConnection({ kind: 'drop' });
    this.options.onError?.(error);
    this.setStatus('error');
    this.endCall({ cause: 'failed', error });
  }

  private createSocket(url: string, open: LiveSocketOpen): LiveSocket | Promise<LiveSocket> {
    return this.options.createSocket ? this.options.createSocket(url, open) : new WebSocket(url);
  }

  /**
   * Start a call. After one that dropped and could not reconnect, it takes that call up again,
   * so the agent neither greets twice nor forgets; after a hang-up it is a new call.
   */
  /**
   * Opens the call. `audio` is the output `prepareLiveAudio` opened inside the person's press:
   * the call plays through it in place of opening its own, and closes it when the call ends. A
   * browser can refuse to play audio opened after a wait, such as a network request.
   */
  public connect(options: LiveConnectOptions = {}): Promise<void> {
    if (options.audio) {
      closeAudio(this.takePreparedAudio());
      this.preparedAudio = options.audio;
    }
    if (!this.callOpen) {
      this.callOpen = true;
      this.callConnected = false;
      this.sessionEnd = undefined;
    }
    const lostAt = this.lostAt;
    this.clearReconnect();
    this.lostAt = undefined;
    if (lostAt === undefined) {
      this.providerState = undefined;
      this.history = [];
    } else this.droppedAt = lostAt;
    return this.open('connecting');
  }

  /** A lost call that cannot be taken up again, its handle refused or expired, starts as a new one. */
  private startOver(): boolean {
    if (this.status !== 'connecting' || !this.providerState) return false;
    this.providerState = undefined;
    this.droppedAt = undefined;
    void this.open('connecting');
    return true;
  }

  /** The first message: the call's values, and the handle and time away when it takes a dropped call up again. */
  private openMessage(): LiveOpenMessage {
    const { options, stated, model, effort, openMessage: host } = this.options;
    return {
      type: 'open',
      ...(this.options.sendWireVersion ? { wire: WIRE_VERSION } : {}),
      ...(this.history.length ? { history: structuredClone(this.history) } : {}),
      ...(options ? { options } : {}),
      ...(stated ? { stated } : {}),
      ...(model ? { model } : {}),
      ...(effort ? { effort } : {}),
      ...(this.context === undefined ? {} : { context: this.context }),
      ...(this.providerState
        ? {
            resume: {
              providerState: this.providerState,
              awayMs: this.droppedAt === undefined ? 0 : Date.now() - this.droppedAt,
            },
          }
        : {}),
      ...(host ? { host } : {}),
    };
  }

  /** The socket closed while the call was open: take it up again if the provider gave a handle, else end. */
  private handleDrop(close?: CloseEvent): void {
    if (!this.providerState || this.sessionOver) {
      this.teardownConnection({ kind: 'drop' });
      this.setStatus('disconnected');
      this.endCall(this.sessionEnd ?? farSideEnd(close));
      return;
    }
    this.droppedAt ??= Date.now();
    // why: A relay that opens each call and drops it would else be dialed again without end.
    if (this.openSince !== undefined && this.stayedOpen(this.openSince)) this.reconnectTries = 0;
    this.openSince = undefined;
    this.teardownConnection({ kind: 'drop' });
    this.setStatus('reconnecting');
    this.scheduleReconnect();
  }

  /** The call has been open since `since` for longer than any wait between two tries. */
  private stayedOpen(since: number): boolean {
    return Date.now() - since > Math.max(STAYED_OPEN_MS, ...this.tuning.reconnectDelaysMs);
  }

  private scheduleReconnect(): void {
    const delay = this.tuning.reconnectDelaysMs[this.reconnectTries];
    if (delay === undefined) {
      const droppedAt = this.droppedAt;
      const cause = this.lastOpenError;
      this.failSession(
        // labels-exempt: internal diagnostic; the user reads error.network
        new TheoremError('network', 'live call dropped and could not reconnect', { cause }),
      );
      this.lostAt = droppedAt;
      return;
    }
    this.reconnectTries += 1;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.open('reconnecting');
    }, delay);
  }

  /** A try at opening failed: a reconnect waits and tries again, a first connect fails the call. */
  private failOpen(error: Error): void {
    this.lastOpenError = error;
    if (this.status !== 'reconnecting') {
      if (!this.startOver()) this.failSession(error);
      return;
    }
    this.teardownConnection({ kind: 'drop' });
    this.scheduleReconnect();
  }

  private async open(as: 'connecting' | 'reconnecting'): Promise<void> {
    this.teardownConnection({ kind: 'drop' });
    const generation = this.openGeneration;
    this.sessionOver = false;
    this.setStatus(as);
    if (as === 'connecting') this.setConnectPhase('socket');

    this.connectTimeout = setTimeout(() => {
      if (this.opening) {
        // labels-exempt: internal diagnostic; the user reads error.timeout
        this.failOpen(new TheoremError('timeout', 'live connect timed out'));
      }
    }, this.tuning.connectTimeoutMs);

    try {
      // invariant: One audio output plays the whole call, across reconnects, until the call ends.
      const prepared = this.takePreparedAudio();
      if (prepared && prepared !== this.audioContext) {
        this.releaseAudio();
        this.audioContext = prepared;
      }
      if (!this.audioContext || this.audioContext.state === 'closed') {
        this.releaseAudio();
        this.audioContext = new globalThis.AudioContext();
      }
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
        if (generation !== this.openGeneration) return;
      }

      const protocol = globalThis.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const profileParam = this.options.profile
        ? `?profile=${encodeURIComponent(this.options.profile)}`
        : '';
      const defaultUrl = `${protocol}//${globalThis.location.host}/api/live/relay${profileParam}`;
      const url = this.options.relayUrl || defaultUrl;

      const made = this.createSocket(url, { reconnect: as === 'reconnecting' });
      // why: a socket made at once is wired at once, as before, so its open event is never missed.
      const socket = made instanceof Promise ? await made : made;
      if (generation !== this.openGeneration) {
        closeQuietly(socket);
        return;
      }
      this.ws = socket;
      this.ws.binaryType = 'arraybuffer';

      const sendOpen = () => {
        const open = this.openMessage();
        this.sentContext = JSON.stringify(open.context);
        this.ws?.send(JSON.stringify(open));
      };
      this.ws.onopen = sendOpen;

      this.ws.onmessage = (event: MessageEvent<string | ArrayBuffer | Blob>) => {
        this.enqueueServerMessage(event.data);
      };

      this.ws.onclose = (close) => {
        if (this.opening) {
          // labels-exempt: internal diagnostic; the user reads error.network
          this.failOpen(new TheoremError('network', 'live socket closed before ready'));
          return;
        }
        this.handleDrop(close);
      };

      this.ws.onerror = () => {
        if (!this.opening && this.providerState && !this.sessionOver) {
          this.handleDrop();
          return;
        }
        // labels-exempt: internal diagnostic; the user reads error.network
        this.failOpen(new TheoremError('network', 'live socket error'));
      };
      // why: a socket that came by promise may have opened while it was awaited; its open event is gone.
      if (made instanceof Promise && socket.readyState === WebSocket.OPEN) sendOpen();
    } catch (err) {
      if (generation !== this.openGeneration) return;
      this.failOpen(
        err instanceof TheoremError
          ? err
          : new TheoremError('internal', describeError(err), { cause: err }),
      );
    }
  }

  private async ensureAudioContext(): Promise<void> {
    if (!this.audioContext || this.audioContext.state === 'closed') {
      this.releaseAudio();
      this.audioContext = new globalThis.AudioContext();
      if (this.audioContext.state === 'suspended') {
        await this.audioContext.resume();
      }
    }
  }

  private async activateMicrophone(): Promise<void> {
    if (this.micActivating || !this.opening) return;
    this.micActivating = true;
    const generation = this.openGeneration;
    if (this.status === 'connecting') this.setConnectPhase('microphone');

    try {
      await this.ensureAudioContext();
      if (generation !== this.openGeneration) return;
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: this.tuning.microphone,
      });
      // why: The person may hang up while the browser asks; a microphone given after that is let go at once.
      if (generation !== this.openGeneration) {
        stopMediaTracks(stream);
        return;
      }
      this.micStream = stream;

      await this.setupMicrophonePipeline();
      if (generation !== this.openGeneration) return;
      this.becomeReady();
    } catch (err) {
      if (generation !== this.openGeneration) return;
      const denied = isPermissionDeniedError(err);
      this.failSession(
        new TheoremError(denied ? 'auth' : 'internal', describeError(err), {
          cause: err,
          copy: { key: denied ? 'voice.permission' : 'voice.unavailable' },
        }),
      );
    } finally {
      if (generation === this.openGeneration) this.micActivating = false;
    }
  }

  private sendMicFrame(inputFloat32: Float32Array, sampleRate: number): void {
    const pcm16 = downsampleAndConvertToInt16(
      inputFloat32,
      sampleRate,
      this.tuning.inputSampleRate,
    );
    const base64 = bytesToBase64(new Uint8Array(pcm16.buffer));
    const socket = this.ws;
    if (socket?.readyState === WebSocket.OPEN) {
      socket.send(clientMessage({ type: 'audio', data: base64 }));
    }
  }

  private reportMicVolume(inputFloat32: Float32Array): void {
    if (this.isMuted) return;
    this.options.onVolumeLevel?.(float32RmsToLevel(inputFloat32), true);
  }

  private forwardMicBuffer(inputFloat32: Float32Array): void {
    this.reportMicVolume(inputFloat32);
    const forward = checkMicFrameForward({
      bargeInRms: this.tuning.bargeInRms,
      isMuted: this.isMuted,
      wsOpen: this.ws?.readyState === WebSocket.OPEN,
      hasPlaybackNodes: this.playbackNodes.length > 0,
      status: this.status,
      inputFloat32,
    });
    if (forward) {
      const sampleRate = this.audioContext ? this.audioContext.sampleRate : 48000;
      this.sendMicFrame(inputFloat32, sampleRate);
    }
  }

  private async setupMicrophonePipeline(): Promise<void> {
    if (!this.micStream || !this.audioContext) return;
    const generation = this.openGeneration;

    this.micSource = this.audioContext.createMediaStreamSource(this.micStream);
    const silent = this.audioContext.createGain();
    silent.gain.value = 0;

    if (!this.micWorkletModuleLoaded) {
      await this.audioContext.audioWorklet.addModule(micCaptureWorkletUrl());
      if (generation !== this.openGeneration) return;
      this.micWorkletModuleLoaded = true;
    }

    this.micWorklet = new AudioWorkletNode(this.audioContext, MIC_CAPTURE_PROCESSOR);
    this.micWorklet.port.onmessage = (event: MessageEvent<ArrayBuffer>) => {
      const inputFloat32 = new Float32Array(event.data);
      this.forwardMicBuffer(inputFloat32);
    };

    this.micSource.connect(this.micWorklet);
    this.micWorklet.connect(silent);
    silent.connect(this.audioContext.destination);
  }

  private ensurePlaybackBus(): void {
    if (!this.audioContext || this.playbackBus) return;

    this.playbackBus = this.audioContext.createGain();
    this.playbackAnalyser = this.audioContext.createAnalyser();
    this.playbackAnalyser.fftSize = 512;
    this.playbackAnalyser.smoothingTimeConstant = 0.35;
    this.playbackBus.connect(this.playbackAnalyser);
    this.playbackAnalyser.connect(this.audioContext.destination);
    this.playbackMeterBuffer = new Uint8Array(this.playbackAnalyser.fftSize);
  }

  private stopPlaybackMeter(): void {
    if (this.playbackMeterFrame) {
      cancelAnimationFrame(this.playbackMeterFrame);
      this.playbackMeterFrame = 0;
    }
    this.options.onVolumeLevel?.(0, false);
  }

  private startPlaybackMeter(): void {
    if (this.playbackMeterFrame) return;

    const tick = () => {
      if (this.playbackNodes.length === 0 || !this.playbackAnalyser || !this.playbackMeterBuffer) {
        this.stopPlaybackMeter();
        return;
      }

      this.playbackAnalyser.getByteTimeDomainData(this.playbackMeterBuffer);
      this.options.onVolumeLevel?.(timeDomainBytesToLevel(this.playbackMeterBuffer), false);
      this.playbackMeterFrame = requestAnimationFrame(tick);
    };

    this.playbackMeterFrame = requestAnimationFrame(tick);
  }

  private async processServerEnvelope(payload: LiveServerEnvelope): Promise<void> {
    if (await this.tryHandleControlEnvelope(payload)) return;
    if (payload.type !== 'events') return;

    const accum = this.collectInboundTurn(payload.events);
    const runnableTools = accum.toolCalls.filter((call) => !accum.cancelledToolIds.has(call.id));
    for (const call of runnableTools) {
      if (this.relayStartsCalls) {
        if (!accum.endedToolIds.has(call.id)) this.relayCalls.set(call.id, call);
      } else this.runToolCall(call);
    }
    this.scheduleMediaChunks(accum.mediaChunks);
    this.checkHeard();
    this.checkSpoken();
  }

  /** Run `step` once the model's reply is over and heard; see `PageToolResult.afterHeard`. */
  private whenHeard(step: () => void): void {
    if (!this.callOpen) {
      step();
      return;
    }
    this.heardSteps.push(step);
    this.checkHeard();
  }

  /**
   * Runs the waiting steps once the reply is over and its sound has played: after the sound
   * already scheduled, so a turn's end and its last sound in one batch is no early drain.
   */
  private checkHeard(): void {
    if (this.heardSteps.length === 0 || this.replyOpen) return;
    void this.audioChain.then(() => {
      // why: a node still playing ends later, and its onended checks again.
      if (this.replyOpen || this.playbackNodes.length > 0) return;
      this.runHeardSteps();
    });
  }

  /**
   * Rests the status once no sound is left: none plays, and none waits to be decoded. So a reply
   * whose audio could not be decoded rests too.
   */
  private checkSpoken(): void {
    if (this.status !== 'speaking') return;
    void this.audioChain.then(() => {
      if (this.status !== 'speaking' || this.playbackNodes.length > 0) return;
      this.setStatus(this.restingStatus());
    });
  }

  /** invariant: Each step runs once, taken off the list before it runs, so one that hangs up runs once. */
  private runHeardSteps(): void {
    const steps = this.heardSteps;
    this.heardSteps = [];
    for (const step of steps) {
      try {
        step();
      } catch (err) {
        this.options.onError?.(asError(err));
      }
    }
  }

  /** One call, after the calls before it: from its start, or from the step the relay sent. */
  private runToolCall(call: LiveToolCall, firstStep?: LiveToolStep): void {
    const onGate = this.options.onGate;
    const run = () =>
      runLiveToolCall({
        executeToolOnRelay: (args) => this.executeToolOnRelay(args),
        pageTools: this.options.pageTools,
        ...(onGate ? { onGate: (prompt: LiveToolGatePrompt) => this.askGate(onGate, prompt) } : {}),
        name: call.name,
        toolArgs: call.arguments,
        callId: call.id,
        operationId: issuedOperationId(call),
        whenHeard: (step: () => void) => this.whenHeard(step),
        ...(firstStep ? { firstStep } : {}),
      });
    const settle = (ran: Promise<void>) =>
      ran
        .catch((err: unknown) => {
          // why: A step cut off by the host's own hang-up is no failure (`detachWebSocket`).
          if (err instanceof TheoremError && err.kind === 'cancelled') return;
          this.options.onError?.(asError(err));
        })
        .finally(() => {
          this.relayRunning.delete(call.id);
        });
    // why: The relay that sends a step may run calls side by side; a page answer never waits behind another call's open gate.
    if (firstStep) void settle(run());
    else this.toolChain = settle(this.toolChain.then(run));
  }

  /** invariant: One gate at a time reaches `onGate`; the call view shows one prompt. */
  private askGate(
    onGate: (prompt: LiveToolGatePrompt) => Promise<LiveGateReply>,
    prompt: LiveToolGatePrompt,
  ): Promise<LiveGateReply> {
    const asked = this.gateChain.then(() => onGate(prompt));
    this.gateChain = asked.then(
      () => undefined,
      () => undefined,
    );
    return asked;
  }

  /** A step the relay sent unasked, for a relay that starts each call: the page answers it. */
  private answerRelayStep(payload: ExecuteToolReply): void {
    if (!this.relayStartsCalls) return;
    if (payload.status !== 'dispatched' && payload.status !== 'gated') return;
    const call = this.relayCalls.get(payload.callId);
    if (
      !call ||
      call.operationId !== payload.operationId ||
      this.relayRunning.has(payload.callId)
    ) {
      this.options.onError?.(
        new TheoremError(
          'request',
          `the relay sent a step for call ${payload.callId}, which the page is not waiting to answer`, // labels-exempt: internal diagnostic
        ),
      );
      return;
    }
    this.relayRunning.add(call.id);
    this.runToolCall(
      call,
      payload.status === 'gated'
        ? { status: 'gated', gate: payload.gate }
        : { status: 'dispatched', grantId: payload.grantId, arguments: payload.arguments },
    );
  }

  private enqueueServerMessage(data: string | ArrayBuffer | Blob): void {
    if (typeof data !== 'string') return;
    const payload = parseLiveServerEnvelope(data);
    if (payload.type === 'host' && this.options.onHostMessage) {
      try {
        this.options.onHostMessage(payload.message);
      } catch (err) {
        this.options.onError?.(asError(err));
      }
      return;
    }
    const generation = this.openGeneration;
    this.inboundChain = this.inboundChain
      .then(async () => {
        if (generation !== this.openGeneration) return;
        // why: An envelope the client can't use reaches onTurnEvent like any event; the call goes on.
        if (payload.type === 'host') {
          this.options.onTurnEvent?.({ type: 'unsupported', received: 'host', raw: payload });
        } else if (payload.type === 'unsupported' || payload.type === 'malformed') {
          this.options.onTurnEvent?.(payload);
        } else await this.processServerEnvelope(payload);
      })
      .catch((err: unknown) => {
        this.options.onError?.(asError(err));
      });
  }

  private async handleReadyEnvelope(
    payload: Extract<LiveServerEnvelope, { type: 'ready' }>,
  ): Promise<void> {
    this.relayStartsCalls = payload.startsToolCalls === 'relay';
    this.options.onSessionReady?.({
      sessionId: payload.sessionId,
      profile: payload.profile,
    });
    if (this.options.voiceIngress === false) {
      this.becomeReady();
    } else {
      await this.activateMicrophone();
    }
  }

  /** The call is open, first or again: the page's context catches up with what changed meanwhile. */
  private becomeReady(): void {
    this.callConnected = true;
    this.sessionEnd = undefined;
    this.openSince = Date.now();
    this.droppedAt = undefined;
    this.lastOpenError = undefined;
    this.setConnectPhase(null);
    this.setStatus('listening');
    this.flushContext();
  }

  private handleExecuteToolResultEnvelope(payload: ExecuteToolReply): void {
    const pending = this.pendingExecuteResults.get(payload.operationId);
    if (!pending) {
      this.answerRelayStep(payload);
      return;
    }
    if (pending.callId !== payload.callId) return;
    this.pendingExecuteResults.delete(payload.operationId);
    if (payload.status === 'refused') {
      pending.reject(hostError(payload.body, 'request'));
    } else if (payload.status === 'dispatched') {
      pending.resolve({
        status: 'dispatched',
        grantId: payload.grantId,
        arguments: payload.arguments,
      });
    } else if (payload.status === 'gated') {
      pending.resolve({ status: 'gated', gate: payload.gate });
    } else pending.resolve({ status: 'settled' });
  }

  private async tryHandleControlEnvelope(payload: LiveServerEnvelope): Promise<boolean> {
    if (payload.type === 'ready') {
      await this.handleReadyEnvelope(payload);
      return true;
    }
    if (payload.type === 'executeToolResult') {
      this.handleExecuteToolResultEnvelope(payload);
      return true;
    }
    if (payload.type === 'trace') {
      this.options.onTrace?.(payload.record);
      return true;
    }
    if (payload.type === 'error') {
      if (this.startOver()) return true;
      this.sessionOver = true;
      this.failSession(hostError(payload, 'unavailable'));
      return true;
    }
    return false;
  }

  private collectInboundTurn(events: readonly ClientTurnEvent[]): InboundTurnAccum {
    const accum = emptyInboundTurnAccum();
    for (const event of events) {
      this.processTurnEvent(event, accum);
    }
    return accum;
  }

  private processTurnEvent(event: ClientTurnEvent, accum: InboundTurnAccum): void {
    if (event.type === 'provider_checkpoint' && event.history)
      this.history = structuredClone(event.history);
    if ((event.type === 'provider_checkpoint' || event.type === 'done') && event.providerState)
      this.providerState = event.providerState;
    if (event.type === 'provider_warning') this.providerState = undefined;
    // why: The session's last word before its socket closes says how the call ended.
    if (event.type === 'error') {
      this.sessionEnd = { cause: 'failed', error: hostError(event, 'unavailable') };
      // invariant: A session a guardrail ended is never taken up again: a resume would carry the
      // withheld reply on in the provider's context.
      if (event.errorKind === 'safety') this.sessionOver = true;
    } else if (event.type === 'done') this.sessionEnd = undefined;
    this.options.onTurnEvent?.(event);
    switch (event.type) {
      case 'evidence':
        this.handleEvidenceTurnEvent(event);
        break;
      case 'session':
        this.handleSessionTurnEvent(event);
        break;
      case 'media':
        this.replyOpen = true;
        this.collectMediaTurnEvent(event, accum);
        break;
      case 'tool':
        if (event.tool.phase === undefined) this.replyOpen = true;
        applyLiveToolTurnEvent(event.tool, accum);
        if (event.tool.phase && RELAY_CALL_ENDS.has(event.tool.phase)) {
          accum.endedToolIds.add(event.tool.callId);
          this.relayCalls.delete(event.tool.callId);
        }
        break;
      case 'done':
        this.handleDoneTurnEvent(event, accum);
        break;
    }
  }

  private handleEvidenceTurnEvent(event: TurnEventOf<'evidence'>): void {
    const transcript = liveTranscriptFromEvidence(event);
    if (transcript && !transcript.isUser) this.replyOpen = true;
    if (transcript) {
      this.options.onTranscript?.(transcript.text, transcript.isUser, {
        interim: transcript.interim,
      });
    }
  }

  private handleSessionTurnEvent(event: TurnEventOf<'session'>): void {
    if (this.notifySessionLifecycle(event.session)) return;
    this.serverWorking = event.session.kind === 'working';
    const nextStatus = resolveWorkingStatusTransition(this.status, this.serverWorking);
    if (nextStatus) this.setStatus(nextStatus);
  }

  /** Hand the session's closing and end to the host; `true` when it was one of them. */
  private notifySessionLifecycle(session: SessionEvent): boolean {
    if (session.kind === 'closing_soon') {
      this.options.onSessionClosing?.(session.timeLeftMs);
      return true;
    }
    if (session.kind !== 'ended') return false;
    // why: The provider ends a call at its time limit. With a handle the call is taken up
    // again unless the host said not to, so the person is not told it ended.
    if (this.providerState && this.tuning.resumeOnEnded) {
      this.handleDrop();
      return true;
    }
    this.sessionOver = true;
    this.sessionEnd = { cause: 'agent', session };
    this.options.onSessionEnded?.(session);
    return true;
  }

  /** Status to settle into once model speech stops. */
  private restingStatus(): LiveSessionStatus {
    return this.serverWorking ? 'working' : 'listening';
  }

  private collectMediaTurnEvent(event: TurnEventOf<'media'>, accum: InboundTurnAccum): void {
    if (!event.media.data) return;
    this.setStatus('speaking');
    accum.mediaChunks.push({
      data: event.media.data,
      mimeType: event.media.mimeType,
    });
  }

  private handleDoneTurnEvent(event: TurnEventOf<'done'>, accum: InboundTurnAccum): void {
    if (event.interrupted) {
      // why: Sound that came in the same envelope, before the interruption, is part of what it cuts off.
      accum.mediaChunks = [];
      this.cancelPlayback();
      this.runHeardSteps();
    }
    // why: a turn that ended in a call waits for its answer; the reply to it is still to come.
    if (
      event.interrupted ||
      (event.stop.kind !== 'generation_complete' && event.stop.kind !== 'tool')
    )
      this.replyOpen = false;
    if (event.stop.kind !== 'generation_complete') {
      this.serverWorking = false;
      // why: The host sends `done` once the reply is written, before its sound has played.
      if (event.interrupted || this.status !== 'speaking') this.setStatus('listening');
    }
  }

  private scheduleMediaChunks(mediaChunks: MediaChunk[]): void {
    if (mediaChunks.length === 0) return;
    const epoch = this.audioEpoch;
    for (const chunk of mediaChunks) {
      this.audioChain = this.audioChain
        .then(() => {
          if (epoch !== this.audioEpoch) return;
          this.enqueueAudioChunk(chunk.data, chunk.mimeType);
        })
        .catch((err: unknown) => {
          this.options.onError?.(asError(err));
        });
    }
  }

  /** The relay runs `LiveSession.executeTool`; see `ExecuteToolOnRelay`. */
  private executeToolOnRelay(args: Parameters<ExecuteToolOnRelay>[0]): Promise<LiveToolStep> {
    const socket = this.ws;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new TheoremError('request', 'live session is not connected'); // labels-exempt: internal diagnostic
    }
    const checked = liveClientMessageSchema.safeParse({ ...args, type: 'executeTool' });
    if (!checked.success || checked.data.type !== 'executeTool') {
      throw new TheoremError('request', labelText('error.request'));
    }
    const request = checked.data;
    if (this.pendingExecuteResults.has(request.operationId)) {
      throw new TheoremError('request', labelText('session.gate_expired'));
    }
    return new Promise<LiveToolStep>((resolve, reject) => {
      this.pendingExecuteResults.set(request.operationId, {
        callId: request.callId,
        resolve,
        reject,
      });
      try {
        socket.send(clientMessage(request));
      } catch (error) {
        this.pendingExecuteResults.delete(request.operationId);
        reject(asError(error));
      }
    });
  }

  private enqueueAudioChunk(base64Data: string, mimeType?: string): void {
    if (!this.audioContext) return;

    try {
      this.ensurePlaybackBus();
      if (!this.playbackBus) return;

      const bytes = base64ToBytes(base64Data);
      let audioBuffer: AudioBuffer;

      if (mimeType?.includes('wav')) {
        // why: Safari's `decodeAudioData` refuses a WAV file of fewer than 5 samples, and Gemini
        // Live starts a reply with files of one.
        const { channels, sampleRate } = readWave(bytes);
        audioBuffer = this.audioContext.createBuffer(
          channels.length,
          channels[0].length,
          sampleRate,
        );
        for (const [at, samples] of channels.entries()) audioBuffer.getChannelData(at).set(samples);
      } else {
        // why: Raw PCM is one channel of 16-bit little-endian samples.
        const float32 = pcm16BytesToFloat32(bytes);
        audioBuffer = this.audioContext.createBuffer(
          1,
          float32.length,
          this.tuning.outputSampleRate,
        );
        audioBuffer.getChannelData(0).set(float32);
      }

      const source = this.audioContext.createBufferSource();
      source.buffer = audioBuffer;
      source.connect(this.playbackBus);

      const now = this.audioContext.currentTime;
      const startTime = Math.max(now, this.nextPlaybackTime);
      source.start(startTime);

      this.nextPlaybackTime = startTime + audioBuffer.duration;
      this.playbackNodes.push(source);
      this.startPlaybackMeter();

      source.onended = () => {
        const idx = this.playbackNodes.indexOf(source);
        if (idx !== -1) this.playbackNodes.splice(idx, 1);
        if (this.playbackNodes.length === 0) {
          this.checkHeard();
          this.stopPlaybackMeter();
          this.checkSpoken();
        }
      };
    } catch (err) {
      this.options.onError?.(asError(err));
    }
  }

  public cancelPlayback(): void {
    this.audioEpoch += 1;
    this.audioChain = Promise.resolve();
    for (const node of this.playbackNodes) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // why: a node that already stopped throws on stop() and disconnect(); it leaves the list either way.
      }
    }
    this.playbackNodes = [];
    this.stopPlaybackMeter();
    if (this.audioContext) {
      this.nextPlaybackTime = this.audioContext.currentTime;
    }
  }

  public toggleMute(): boolean {
    this.isMuted = !this.isMuted;
    return this.isMuted;
  }

  public sendText(text: string): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(clientMessage({ type: 'text', text }));
    }
  }

  /**
   * The call's option values. An open call is taken up again with them when the provider gave a
   * handle; with none, the next call has them.
   */
  public setOptions(options: Record<string, string> | undefined): void {
    if (JSON.stringify(options) === JSON.stringify(this.options.options)) return;
    this.options = { ...this.options, options };
    this.takeUpAgain();
  }

  /** The call's prompt lines, as `setOptions` takes its options. */
  public setStated(stated: StatedTurn | undefined): void {
    if (JSON.stringify(stated) === JSON.stringify(this.options.stated)) return;
    this.options = { ...this.options, stated };
    this.takeUpAgain();
  }

  private takeUpAgain(): void {
    if (this.providerState && !this.opening && this.ws?.readyState === WebSocket.OPEN) {
      this.handleDrop();
    }
  }

  /**
   * Replace the page's context package. In a call it reaches the agent as
   * background, with no reply; before one, it goes with the call's opening.
   */
  public setContext(context: unknown): void {
    this.context = context;
    this.flushContext();
  }

  private flushContext(): void {
    if (this.opening || this.ws?.readyState !== WebSocket.OPEN) return;
    const next = JSON.stringify(this.context);
    if (next === this.sentContext) return;
    this.sentContext = next;
    this.ws.send(clientMessage({ type: 'context', context: this.context }));
  }

  /** Sends one camera frame (base64). `true` when it went to the open call, `false` when none is open. */
  public sendVideo(data: string, mimeType = 'image/jpeg'): boolean {
    if (this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(clientMessage({ type: 'video', data, mimeType }));
    return true;
  }

  public disconnect(): void {
    const asked = this.options.hangUpReason?.();
    const fits =
      asked === undefined || new TextEncoder().encode(asked).length <= CLOSE_REASON_MAX_BYTES;
    const end: LiveCallEnd = this.callConnected ? { cause: 'user' } : { cause: 'cancelled' };
    this.clearReconnect();
    this.lostAt = undefined;
    this.providerState = undefined;
    // why: a reason no close frame can carry must not keep the call up; it is reported after.
    this.teardownConnection({ kind: 'hang-up', reason: fits ? asked : undefined });
    closeAudio(this.takePreparedAudio());
    this.setStatus('disconnected');
    this.endCall(end);
    if (!fits) {
      this.options.onError?.(
        // labels-exempt: internal diagnostic; a host's reason that no socket can carry
        new TheoremError('request', `hangUpReason is over ${CLOSE_REASON_MAX_BYTES} bytes`),
      );
    }
  }

  /** The page's prepared audio output, once, while it is still open. */
  private takePreparedAudio(): AudioContext | null {
    const prepared = this.preparedAudio;
    this.preparedAudio = null;
    return prepared && prepared.state !== 'closed' ? prepared : null;
  }

  private cleanupAudio(): void {
    this.cancelPlayback();
    this.stopPlaybackMeter();

    safeDisconnect(this.playbackBus);
    this.playbackBus = null;
    this.playbackAnalyser = null;
    this.playbackMeterBuffer = null;

    if (this.micWorklet) {
      this.micWorklet.port.onmessage = null;
      safeDisconnect(this.micWorklet);
      this.micWorklet = null;
    }

    safeDisconnect(this.micSource);
    this.micSource = null;

    stopMediaTracks(this.micStream);
    this.micStream = null;
  }

  /** Closes the call's audio output: only when the call ends, or another output replaces it. */
  private releaseAudio(): void {
    closeAudio(this.audioContext);
    this.audioContext = null;
    // why: A worklet module belongs to its context; the next context loads it again.
    this.micWorkletModuleLoaded = false;
  }
}

function closeAudio(audio: AudioContext | null): void {
  if (!audio || audio.state === 'closed') return;
  try {
    void audio.close();
  } catch {
    // why: close() throws on a context that already closed.
  }
}
