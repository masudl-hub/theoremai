// why: This is browser code; a Deno program that reaches it through `@theoremjs/web/client` checks it with the DOM.
/// <reference lib="dom" />
import { liveIngressEnabledFromSpec, TheoremError } from '@theoremjs/agents';
import type { LiveProfileInterface } from '@theoremjs/agents/interface';
import type { ChatUpdate } from './chat.ts';
import { type ClientFailure, clientFailure } from './failure.ts';
import {
  applyLiveTurnToolEvent,
  type LiveActiveTool,
  nextActiveTool,
} from './live/apply-live-turn-tool-event.ts';
import {
  applyLiveTranscript,
  applyLiveTurnEvent,
  clearLiveCaptionInterim,
  emptyLiveCaptionState,
  endLiveCaptions,
  type LiveCaptionState,
  type LiveCaptionTurn,
  type LiveFinishedStep,
  stashLiveCaptionCall,
} from './live/live-captions.ts';
import { type LiveCallOptions, warnPageToolMismatch } from './live/live-page-tool.ts';
import {
  type LiveConnectPhase,
  type LiveSessionStatus,
  type LiveState,
  liveState,
} from './live/live-state.ts';
import type { LiveGateAnswer, LiveGateReply, LiveToolGatePrompt } from './live/live-tool.ts';
import {
  type LiveFacingMode,
  type LiveVideoCapture,
  type LiveVideoFrame,
  type LiveVideoOptions,
  resolveVideoOptions,
  startLiveVideoCapture,
} from './live/live-video.ts';
import { type LiveConnection, LiveSessionClient, prepareLiveAudio } from './live-client.ts';
import { Store } from './store.ts';
import { continueGatedToolInvocation, type ToolGateResolution } from './tool-resume.ts';
import { createTraceFeed, type TraceFeed } from './trace-feed.ts';
import type { ClientTurnEvent } from './transport.ts';

/** How a live call is started. */
export interface LiveStartOptions {
  /** Turn the camera on once the call connects, when the profile takes video. */
  video: boolean;
  /**
   * The audio output the host opened with `prepareLiveAudio` in the person's press, such as one
   * made before this call existed. The call plays through it, opens no other, keeps it across
   * reconnects, and closes it once when the call ends. Default: the call opens its own.
   */
  audio?: AudioContext;
}

/** What a live call takes: the profile, what the call opens, and the host's part in the call. */
export type LiveCallInput = {
  iface: LiveProfileInterface;
  /**
   * What the call opens: a host with a fixed profile returns its id; the studio
   * returns its draft as the relay's open message.
   */
  connection: () => LiveConnection | Promise<LiveConnection>;
  /**
   * How the call captures the camera; see {@link LiveVideoOptions}. Required when the profile
   * takes video ingress, since only the host picks the frame rate.
   */
  video?: LiveVideoOptions;
  /**
   * What the snapshot control does. Left out, the call shows no snapshot control. Pressed while
   * the camera is on, it gets the camera's picture, or `null` before the first one. Theorem keeps
   * and sends nothing for it: the host sends the session what it chooses.
   */
  onSnapshot?: (frame: LiveVideoFrame | null) => void;
  /**
   * How long a tool step that has ended stays on the call's status line, unless a newer step
   * replaces it. Left out, a step shows only while it runs.
   */
  finishedStepHoldMs?: number;
} & LiveCallOptions;

/** The parts of a call that its platform makes. */
export type LiveCallPlatform = {
  /** Starts the camera. Default: the browser's, `startLiveVideoCapture`. */
  startVideo?: typeof startLiveVideoCapture;
};

/** What a call screen shows. */
export type LiveCallState = {
  /** A call was started; the call view stays from then on. */
  callStarted: boolean;
  /** When this call first connected; a reconnect keeps it, a new call clears it. */
  connectedAt: number | null;
  /** The lines of the calls before this one. */
  pastCalls: LiveCaptionTurn[][];
  captions: LiveCaptionState;
  failure: ClientFailure | null;
  /** The user's line for a session the provider ended after warning it would. */
  sessionEnded: string | null;
  isMuted: boolean;
  isVideoOn: boolean;
  sessionActive: boolean;
  liveState: LiveState;
  activeTool: LiveActiveTool | null;
  /** The step that ended last, while the host's `finishedStepHoldMs` holds it; else `null`. */
  heldStep: LiveFinishedStep | null;
  status: LiveSessionStatus;
  textDraft: string;
  toolActive: boolean;
  videoFacingMode: LiveFacingMode;
  videoPreview: HTMLVideoElement | null;
  voiceAvailable: boolean;
  videoAvailable: boolean;
  textAvailable: boolean;
  snapshotAvailable: boolean;
  /** The call is over, or never connected, and can be started again. */
  canRestart: boolean;
  gatePrompt: LiveToolGatePrompt | null;
};

/** One live call: its session, state and controls, with no framework. Each method is bound. */
export interface LiveCallController {
  getState(): LiveCallState;
  /** Called after each change of the state, not when only a level moves. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Gives the call the host's latest input. */
  update(input: LiveCallInput): void;
  /** The trace records of every session this call opens. */
  readonly traces: TraceFeed;
  /** How loud each side is now, 0 to 1. Outside the state, so a sample draws nothing again. */
  readonly levels: { input: number; output: number };
  /** Opens the call's audio output ahead of `start`. Call it inside the person's press. */
  prepareAudio(): void;
  /** Starts the call. Call it inside the person's press. A call that is on or starting stays as it is. */
  start(options: LiveStartOptions): void;
  end(): void;
  /** Starts a new call; this one's lines stay in `pastCalls`. */
  restart(): Promise<void>;
  /** Lets go of everything the call holds, as when its screen goes for good. */
  close(): void;
  /** Sends `text`, or the draft, as a typed message. */
  sendText(text?: string): void;
  setTextDraft(value: ChatUpdate<string>): void;
  toggleMic(): void;
  toggleVideo(): Promise<void>;
  flipCamera(): Promise<void>;
  /** The camera's picture now, not sent; `null` while the camera is off or before its first picture. */
  grabFrame(): LiveVideoFrame | null;
  /** Gives the host's `onSnapshot` the camera's picture. */
  snapshot(): void;
  /** The person's answer to `gatePrompt`. */
  resolveGate(resolution: ToolGateResolution): void;
}

/** Throws a `config` error for input no call can run with. */
export function checkLiveCallInput({ iface, video }: LiveCallInput): void {
  // why: A video option that cannot work throws here, at setup, not later as a camera failure.
  if (video) resolveVideoOptions(video);
  else if (liveIngressEnabledFromSpec(iface.live.ingress, 'video')) {
    // labels-exempt: builder config error at setup; no user sees it
    throw new TheoremError(
      'config',
      'live video takes video ingress, so it needs video.frameIntervalMs',
    );
  }
}

function releaseAudio(audio: AudioContext | null): void {
  if (!audio || audio.state === 'closed') return;
  audio.close().catch(() => {
    // why: a context that closed meanwhile has nothing left to release.
  });
}

/** What the profile and the host let the person do in the call. */
function available({ iface, onSnapshot }: LiveCallInput) {
  const { ingress } = iface.live;
  return {
    voiceAvailable: liveIngressEnabledFromSpec(ingress, 'audio'),
    videoAvailable: liveIngressEnabledFromSpec(ingress, 'video'),
    textAvailable: liveIngressEnabledFromSpec(ingress, 'text'),
    snapshotAvailable: onSnapshot !== undefined,
  };
}

const CAMERA_OFF = {
  isVideoOn: false,
  videoPreview: null,
  videoFacingMode: 'user',
} as const satisfies Partial<LiveCallState>;

function isOver(status: LiveSessionStatus): boolean {
  return status === 'disconnected' || status === 'error';
}

type OpenGate = { resolve: (answer: LiveGateAnswer) => void; reject: (reason: Error) => void };

/** A value the host may build anew on each render, compared by its JSON. */
class ByValue {
  #json: string | undefined;
  readonly #changed: (value: unknown) => void;

  constructor(value: unknown, changed: (value: unknown) => void) {
    this.#json = JSON.stringify(value);
    this.#changed = changed;
  }

  see(value: unknown): void {
    const json = JSON.stringify(value);
    if (json === this.#json) return;
    this.#json = json;
    this.#changed(json === undefined ? undefined : JSON.parse(json));
  }
}

class LiveCallModel implements LiveCallController {
  readonly traces: TraceFeed = createTraceFeed();
  readonly levels = { input: 0, output: 0 };
  readonly #store: Store<LiveCallState>;
  readonly #startVideo: typeof startLiveVideoCapture;
  readonly #followed: readonly [ByValue, ByValue, ByValue];
  #input: LiveCallInput;
  #client: LiveSessionClient | null = null;
  #phase: LiveConnectPhase | null = null;
  #everConnected = false;
  #ended = false;
  #permissions: string[] = [];
  // invariant: A start still waiting on its connection is the open call: ending it ends that call.
  #starting: { ended: boolean; audio: AudioContext } | null = null;
  /** The audio output `prepareAudio` opened, until a start takes it. */
  #preparedAudio: AudioContext | null = null;
  #videoOnConnect = false;
  #capture: LiveVideoCapture | null = null;
  /** The camera that is opening; a camera whose turn has passed is let go when it opens. */
  #cameraOpening: object | null = null;
  #gate: OpenGate | null = null;
  #expiredStep: LiveFinishedStep | null = null;
  #hold: { step: LiveFinishedStep; ms: number; timer: ReturnType<typeof setTimeout> } | null = null;
  #pageToolsWarned: string | undefined;

  constructor(input: LiveCallInput, platform: LiveCallPlatform) {
    checkLiveCallInput(input);
    this.#input = input;
    this.#startVideo = platform.startVideo ?? startLiveVideoCapture;
    this.#store = new Store<LiveCallState>({
      callStarted: false,
      connectedAt: null,
      pastCalls: [],
      captions: emptyLiveCaptionState(),
      failure: null,
      sessionEnded: null,
      isMuted: false,
      sessionActive: false,
      liveState: 'ended',
      activeTool: null,
      heldStep: null,
      status: 'disconnected',
      textDraft: '',
      toolActive: false,
      canRestart: false,
      gatePrompt: null,
      ...CAMERA_OFF,
      ...available(input),
    });
    this.#followed = [
      new ByValue(input.context, (value) => this.#client?.setContext(value)),
      new ByValue(input.options, (value) =>
        this.#client?.setOptions(value as LiveCallInput['options']),
      ),
      new ByValue(input.stated, (value) =>
        this.#client?.setStated(value as LiveCallInput['stated']),
      ),
    ];
  }

  getState = (): LiveCallState => this.#store.get();

  subscribe = (listener: () => void): (() => void) => this.#store.subscribe(listener);

  update = (input: LiveCallInput): void => {
    checkLiveCallInput(input);
    this.#input = input;
    this.#warnPageTools();
    const [context, options, stated] = this.#followed;
    context.see(input.context);
    options.see(input.options);
    stated.see(input.stated);
    // why: A new rate reaches the running camera at once, as the host's own tool may set it mid-call.
    if (input.video) this.#capture?.setFrameIntervalMs(input.video.frameIntervalMs);
    this.#set(available(input));
  };

  #warnPageTools(): void {
    const declared = this.#input.iface.tools.page;
    if (declared === undefined) return;
    const handled = Object.keys(this.#input.pageTools ?? {}).sort();
    const key = JSON.stringify([declared, handled]);
    if (key === this.#pageToolsWarned) return;
    this.#pageToolsWarned = key;
    warnPageToolMismatch(declared, handled);
  }

  /** Puts `change` over the state, with what follows from it. */
  #set(change: Partial<LiveCallState> = {}): void {
    const next = { ...this.#store.get(), ...change };
    this.#store.set({
      ...change,
      liveState: liveState({
        status: next.status,
        connectPhase: this.#phase,
        toolName: next.activeTool?.name ?? null,
        isMuted: next.isMuted,
        voiceEnabled: next.voiceAvailable,
      }),
      heldStep: this.#heldStep(next),
      toolActive: next.activeTool !== null || next.gatePrompt !== null,
      // why: Also after ending (or failing) before the first connect, so the call can't get stuck.
      canRestart:
        !next.sessionActive &&
        next.status !== 'connecting' &&
        (this.#everConnected || this.#ended || next.failure !== null),
    });
  }

  /** The step to keep on the status line. A step that ends later starts its own hold. */
  #heldStep({ captions, sessionActive }: LiveCallState): LiveFinishedStep | null {
    const step = captions.lastFinished;
    const ms = this.#input.finishedStepHoldMs;
    if (this.#hold && (this.#hold.step !== step || this.#hold.ms !== ms)) {
      clearTimeout(this.#hold.timer);
      this.#hold = null;
    }
    if (step === null || ms === undefined || step === this.#expiredStep) return null;
    this.#hold ??= {
      step,
      ms,
      timer: setTimeout(() => {
        this.#hold = null;
        this.#expiredStep = step;
        this.#set();
      }, ms),
    };
    // why: A held step belongs to the call that is on; an ended call shows how it ended.
    return sessionActive ? step : null;
  }

  #report = (err: unknown): void => {
    this.#set({ failure: clientFailure(err, this.#input.iface.labels) });
  };

  #caption(change: (captions: LiveCaptionState) => LiveCaptionState): void {
    this.#set({ captions: change(this.#store.get().captions) });
  }

  prepareAudio = (): void => {
    const held = this.#preparedAudio;
    if (held && held.state !== 'closed') return;
    this.#preparedAudio = prepareLiveAudio();
  };

  start = (options: LiveStartOptions): void => {
    const { status, videoAvailable } = this.#store.get();
    // why: A second press must not open a second call, nor wipe the words of the one that is on.
    if (this.#starting || !isOver(status)) {
      if (options.audio !== this.#starting?.audio) releaseAudio(options.audio ?? null);
      return;
    }
    this.#videoOnConnect = options.video && videoAvailable;
    this.#ended = false;
    this.#warnPageTools();
    this.#set({ callStarted: true });
    void this.#open(options.audio);
  };

  end = (): void => {
    this.#videoOnConnect = false;
    this.#teardown();
    this.#ended = true;
    this.#set({ connectedAt: null });
  };

  restart = async (): Promise<void> => {
    const { captions, pastCalls } = this.#store.get();
    this.#ended = false;
    this.#set({ connectedAt: null, pastCalls: stashLiveCaptionCall(pastCalls, captions.turns) });
    this.#teardown();
    await this.#open();
  };

  close = (): void => {
    this.#videoOnConnect = false;
    this.#teardown();
    releaseAudio(this.#preparedAudio);
    this.#preparedAudio = null;
    if (this.#hold) clearTimeout(this.#hold.timer);
    this.#hold = null;
  };

  #teardown(): void {
    const starting = this.#starting;
    this.#starting = null;
    if (starting) {
      starting.ended = true;
      releaseAudio(starting.audio);
      this.#input.onCallEnded?.({ cause: 'cancelled' });
    }
    // labels-exempt: internal diagnostic; the user reads error.cancelled
    this.#gate?.reject(new TheoremError('cancelled', 'live session ended with a gate open'));
    this.#gate = null;
    const client = this.#client;
    this.#client = null;
    client?.disconnect();
    this.#stopVideo();
    this.#permissions = [];
    this.#phase = null;
    this.#set({
      isMuted: false,
      sessionActive: false,
      status: 'disconnected',
    });
  }

  /** `given` is an audio output the host opened in the press, before the call existed. */
  async #open(given?: AudioContext): Promise<void> {
    // invariant: The audio opens before the first await, inside the press that started the call.
    const prepared = this.#preparedAudio;
    this.#preparedAudio = null;
    if (given && prepared !== given) releaseAudio(prepared);
    const held = given ?? prepared;
    this.#set({ failure: null, captions: emptyLiveCaptionState() });
    let audio: AudioContext;
    try {
      audio = held && held.state !== 'closed' ? held : prepareLiveAudio();
    } catch (err) {
      this.#failStart(err);
      return;
    }
    const starting = { ended: false, audio };
    this.#starting = starting;
    let connection: LiveConnection;
    try {
      connection = await this.#input.connection();
    } catch (err) {
      if (starting.ended) return;
      this.#starting = null;
      releaseAudio(audio);
      this.#failStart(err);
      return;
    }
    if (starting.ended) return;
    this.#starting = null;
    try {
      this.#client ??= this.#session(connection);
      await this.#client.connect({ audio });
    } catch (err) {
      releaseAudio(audio);
      this.#report(err);
    }
  }

  #failStart(err: unknown): void {
    this.#report(err);
    this.#input.onCallEnded?.({
      cause: 'failed',
      error: err instanceof Error ? err : new Error(String(err)),
    });
  }

  /** The call's session. Each of the host's functions is read as it is called, so the latest one answers. */
  #session(connection: LiveConnection): LiveSessionClient {
    const input = this.#input;
    const latest = () => this.#input;
    return new LiveSessionClient({
      ...connection,
      options: input.options,
      stated: input.stated,
      model: input.model,
      effort: input.effort,
      context: input.context,
      reconnectDelaysMs: input.reconnectDelaysMs,
      connectTimeoutMs: input.connectTimeoutMs,
      resumeOnEnded: input.resumeOnEnded,
      audio: input.audio,
      voiceIngress: this.#store.get().voiceAvailable,
      onSessionClosing: (timeLeftMs) => latest().onSessionClosing?.(timeLeftMs),
      onSessionReady: (info) => latest().onSessionReady?.(info),
      onCallEnded: (end) => latest().onCallEnded?.(end),
      ...(input.onHostMessage
        ? { onHostMessage: (message) => latest().onHostMessage?.(message) }
        : {}),
      onConnectPhase: (phase) => {
        this.#phase = phase;
        this.#set();
      },
      onStatusChange: this.#onStatus,
      // why: A thought or a tool call in the same batch is already in; each folds onto the last.
      onTranscript: (text, isUser, meta) =>
        this.#caption((captions) => applyLiveTranscript(captions, text, isUser, meta?.interim)),
      onTurnEvent: this.#onTurnEvent,
      onTrace: (record) => this.traces.push(record),
      onVolumeLevel: (level, isUser) => {
        if (isUser) this.levels.input = level;
        else this.levels.output = level;
      },
      onError: this.#report,
      onSessionEnded: (session) => this.#set({ sessionEnded: session.message }),
      // why: Read as the call hangs up, so the host's reason is the one it holds then.
      hangUpReason: () => latest().hangUpReason?.(),
      get pageTools() {
        return latest().pageTools;
      },
      onGate: this.#onGate,
    });
  }

  #onStatus = (status: LiveSessionStatus): void => {
    if (status === 'listening' || status === 'ready') {
      this.#everConnected = true;
      const connectedAt = this.#store.get().connectedAt ?? Date.now();
      this.#set({ status, sessionActive: true, connectedAt, failure: null, sessionEnded: null });
      // why: Camera capture needs a live session, so a video call turns it on once connected.
      if (this.#videoOnConnect) {
        this.#videoOnConnect = false;
        void this.toggleVideo();
      }
      return;
    }
    if (!isOver(status)) {
      this.#set({ status });
      return;
    }
    this.#stopVideo();
    this.levels.input = 0;
    this.levels.output = 0;
    // why: A call that is over runs no tool and waits on no answer.
    this.#answerGate('withdrawn');
    this.#set({ status, sessionActive: false, activeTool: null });
    this.#caption(endLiveCaptions);
  };

  #onTurnEvent = (event: ClientTurnEvent): void => {
    this.#input.onTurnEvent?.(event);
    // why: An `unsupported` event is the host's to read; Theorem's UI shows nothing for it.
    if (event.type === 'unsupported') return;
    // why: A `malformed` one was left out and the call goes on; the user reads that part was skipped.
    if (event.type === 'malformed') {
      this.#report(event.error);
      return;
    }
    // why: A new call from the model clears the last failure.
    if (event.type === 'tool' && event.tool.phase === undefined) this.#set({ failure: null });
    this.#caption((captions) => applyLiveTurnEvent(captions, event));
    applyLiveTurnToolEvent(event, {
      gateCallId: this.#store.get().gatePrompt?.callId,
      withdrawGate: () => this.#answerGate('withdrawn'),
      clearInterim: () => this.#caption(clearLiveCaptionInterim),
      clearActiveTool: () => this.#set({ activeTool: null }),
      reportFailure: this.#report,
      setActiveTool: (tool) =>
        this.#set({ activeTool: nextActiveTool(this.#store.get().activeTool, tool) }),
    });
  };

  /** The person's answer to a gate, as the session takes it; an approval records the permissions it grants. */
  #onGate = async (prompt: LiveToolGatePrompt): Promise<LiveGateReply> => {
    const resolution = await new Promise<LiveGateAnswer>((resolve, reject) => {
      this.#gate = { resolve, reject };
      this.#set({ gatePrompt: prompt });
    });
    if (resolution === 'withdrawn') return 'withdrawn';
    const reply = continueGatedToolInvocation({
      toolName: prompt.toolName,
      gate: prompt.gate,
      sessionPermissions: this.#permissions,
      resolution,
    });
    if (reply.decision === 'approve') this.#permissions = reply.sessionPermissions;
    return reply;
  };

  #answerGate(answer: LiveGateAnswer): void {
    this.#gate?.resolve(answer);
    this.#gate = null;
    this.#set({ gatePrompt: null });
  }

  resolveGate = (resolution: ToolGateResolution): void => this.#answerGate(resolution);

  setTextDraft = (value: ChatUpdate<string>): void => {
    const { textDraft } = this.#store.get();
    this.#set({ textDraft: typeof value === 'function' ? value(textDraft) : value });
  };

  sendText = (text?: string): void => {
    const { sessionActive, textAvailable, textDraft } = this.#store.get();
    const message = (typeof text === 'string' ? text : textDraft).trim();
    if (!message || !this.#client || !sessionActive || !textAvailable) return;
    this.#client.sendText(message);
    this.#set({ textDraft: '' });
    this.#caption((captions) =>
      applyLiveTranscript(captions, message, true, false, { forceNew: true }),
    );
  };

  toggleMic = (): void => {
    const { sessionActive, voiceAvailable } = this.#store.get();
    if (!this.#client || !sessionActive || !voiceAvailable) return;
    const isMuted = this.#client.toggleMute();
    // why: No level comes from a microphone that is off, so the last one would stay.
    if (isMuted) this.levels.input = 0;
    this.#set({ isMuted });
  };

  toggleVideo = async (): Promise<void> => {
    const { isVideoOn, sessionActive, videoAvailable } = this.#store.get();
    const { video } = this.#input;
    if (!this.#client || !sessionActive || !videoAvailable || !video) return;
    if (isVideoOn) {
      this.#stopVideo();
      return;
    }
    // why: A second press while the camera opens must not open a second camera.
    if (this.#cameraOpening) return;
    const opening = {};
    this.#cameraOpening = opening;
    try {
      const capture = await this.#startVideo(
        (data, mimeType) => this.#client?.sendVideo(data, mimeType) ?? false,
        { ...video, onFrame: (frame) => this.#input.video?.onFrame?.(frame) },
      );
      // why: The person may end the call while the browser asks for the camera; allowing it after must not leave it on.
      if (this.#cameraOpening !== opening) {
        capture.stop();
        return;
      }
      this.#cameraOpening = null;
      this.#capture = capture;
      const { frameIntervalMs } = this.#input.video ?? video;
      capture.setFrameIntervalMs(frameIntervalMs);
      this.#set({
        isVideoOn: true,
        videoPreview: capture.video,
        videoFacingMode: capture.facingMode(),
      });
    } catch (err) {
      if (this.#cameraOpening !== opening) return;
      this.#stopVideo();
      this.#report(err);
    }
  };

  #stopVideo(): void {
    this.#cameraOpening = null;
    this.#capture?.stop();
    this.#capture = null;
    this.#set(CAMERA_OFF);
  }

  flipCamera = async (): Promise<void> => {
    const capture = this.#capture;
    if (!capture) return;
    try {
      const videoFacingMode = await capture.flip();
      if (this.#capture === capture) this.#set({ videoFacingMode, videoPreview: capture.video });
    } catch (err) {
      if (this.#capture === capture) this.#report(err);
    }
  };

  grabFrame = (): LiveVideoFrame | null => this.#capture?.grab() ?? null;

  snapshot = (): void => this.#input.onSnapshot?.(this.grabFrame());
}

/**
 * Owns a live call: its session, state and controls. A view follows it with `subscribe`, and
 * gives it the host's latest input with `update`. `useLiveCall` of `@theoremjs/react/live` is its
 * React binding.
 */
export function createLiveCallController(
  input: LiveCallInput,
  platform: LiveCallPlatform = {},
): LiveCallController {
  return new LiveCallModel(input, platform);
}
