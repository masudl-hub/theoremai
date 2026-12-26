import { TheoremError } from '@theoremjs/agents';
import type {
  LiveCallEnd,
  LiveConnection,
  LiveConnectPhase,
  LiveSessionClient,
  LiveSessionStatus,
} from '@theoremjs/web/client';
import { prepareLiveAudio } from '@theoremjs/web/client';
import {
  type Dispatch,
  type MutableRefObject,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from 'react';
import { applyLiveTranscript, type LiveCaptionState } from '../../client/live/live-captions.ts';
import {
  type LiveFacingMode,
  type LiveVideoCapture,
  type LiveVideoOptions,
  startLiveVideoCapture,
} from '../../client/live/live-video.ts';

/** Media + session lifecycle handlers for LiveRunner. */
export function useLiveRunnerControls(args: {
  clientRef: MutableRefObject<LiveSessionClient | null>;
  videoCaptureRef: MutableRefObject<LiveVideoCapture | null>;
  connectionRef: MutableRefObject<() => LiveConnection | Promise<LiveConnection>>;
  /** The host's camera options, read when the camera starts; `onFrame` is read at each frame. */
  videoOptionsRef: MutableRefObject<LiveVideoOptions | undefined>;
  statusRef: MutableRefObject<LiveSessionStatus>;
  isMutedRef: MutableRefObject<boolean>;
  sessionPermissionsRef: MutableRefObject<string[]>;
  ensureClient: (connection: LiveConnection) => LiveSessionClient;
  clearClient: () => void;
  /** The host's `onCallEnded`, for a call that ends before its client exists. */
  callEnded: (end: LiveCallEnd) => void;
  cancelGateDecision: (reason?: string) => void;
  stopVideo: () => void;
  resetCaptions: () => void;
  sessionActive: boolean;
  textAvailable: boolean;
  videoAvailable: boolean;
  voiceAvailable: boolean;
  isVideoOn: boolean;
  textDraft: string;
  setTextDraft: Dispatch<SetStateAction<string>>;
  setCaptions: Dispatch<SetStateAction<LiveCaptionState>>;
  reportFailure: (err: unknown) => void;
  clearFailure: () => void;
  setIsMuted: Dispatch<SetStateAction<boolean>>;
  setSessionActive: Dispatch<SetStateAction<boolean>>;
  setSessionPermissions: Dispatch<SetStateAction<string[]>>;
  setStatus: Dispatch<SetStateAction<LiveSessionStatus>>;
  setConnectPhase: Dispatch<SetStateAction<LiveConnectPhase | null>>;
  setInputLevel: Dispatch<SetStateAction<number>>;
  setOutputLevel: Dispatch<SetStateAction<number>>;
  setVideoPreview: Dispatch<SetStateAction<HTMLVideoElement | null>>;
  setVideoFacingMode: Dispatch<SetStateAction<LiveFacingMode>>;
  setIsVideoOn: Dispatch<SetStateAction<boolean>>;
}) {
  // invariant: A start still waiting on its connection is the open call: ending it ends that call.
  const startingRef = useRef<{ ended: boolean; audio: AudioContext } | null>(null);
  /** The audio output `prepareAudio` opened, until a start takes it. */
  const preparedAudioRef = useRef<AudioContext | null>(null);

  const prepareAudio = useCallback(() => {
    const held = preparedAudioRef.current;
    if (held && held.state !== 'closed') return;
    preparedAudioRef.current = prepareLiveAudio();
  }, []);

  useEffect(
    () => () => {
      releaseAudio(preparedAudioRef.current);
      preparedAudioRef.current = null;
    },
    [],
  );

  const teardownSession = useCallback(() => {
    const starting = startingRef.current;
    startingRef.current = null;
    if (starting) {
      starting.ended = true;
      releaseAudio(starting.audio);
      args.callEnded({ cause: 'cancelled' });
    }
    args.cancelGateDecision();
    args.clearClient();
    args.stopVideo();
    args.setIsMuted(false);
    args.isMutedRef.current = false;
    args.setSessionActive(false);
    args.setSessionPermissions([]);
    args.sessionPermissionsRef.current = [];
    args.statusRef.current = 'disconnected';
    args.setStatus('disconnected');
    args.setConnectPhase(null);
    args.setInputLevel(0);
    args.setOutputLevel(0);
  }, [args]);

  /** `given` is an audio output the host opened in the press, before the call existed. */
  const startSession = useCallback(
    async (given?: AudioContext) => {
      // invariant: The audio opens before the first await, inside the press that started the call.
      const prepared = preparedAudioRef.current;
      preparedAudioRef.current = null;
      if (given && prepared !== given) releaseAudio(prepared);
      const held = given ?? prepared;
      args.clearFailure();
      args.resetCaptions();
      const failStart = (err: unknown) => {
        args.reportFailure(err);
        args.callEnded({
          cause: 'failed',
          error: err instanceof Error ? err : new Error(String(err)),
        });
      };
      let audio: AudioContext;
      try {
        audio = held && held.state !== 'closed' ? held : prepareLiveAudio();
      } catch (err) {
        failStart(err);
        return;
      }
      const starting = { ended: false, audio };
      startingRef.current = starting;
      let connection: LiveConnection;
      try {
        connection = await args.connectionRef.current();
      } catch (err) {
        if (starting.ended) return;
        startingRef.current = null;
        releaseAudio(audio);
        failStart(err);
        return;
      }
      if (starting.ended) return;
      startingRef.current = null;
      try {
        const liveClient = args.ensureClient(connection);
        if (args.statusRef.current === 'disconnected' || args.statusRef.current === 'error') {
          await liveClient.connect({ audio });
        } else releaseAudio(audio);
      } catch (err) {
        releaseAudio(audio);
        args.reportFailure(err);
      }
    },
    [args],
  );

  const handleSendText = useCallback(
    (text?: string) => {
      const message = (typeof text === 'string' ? text : args.textDraft).trim();
      if (!message || !args.clientRef.current || !args.sessionActive || !args.textAvailable) return;
      args.clientRef.current.sendText(message);
      args.setTextDraft('');
      args.setCaptions((prev) =>
        applyLiveTranscript(prev, message, true, false, { forceNew: true }),
      );
    },
    [args],
  );

  const handleToggleVideo = useCallback(async () => {
    if (!args.clientRef.current || !args.sessionActive || !args.videoAvailable) return;
    if (args.isVideoOn) {
      args.stopVideo();
      return;
    }
    try {
      const video = args.videoOptionsRef.current;
      if (!video) {
        // labels-exempt: builder config error; useLiveCall refuses this at setup
        throw new TheoremError('config', 'live video needs video.frameIntervalMs');
      }
      const capture = await startLiveVideoCapture(
        (data, mimeType) => args.clientRef.current?.sendVideo(data, mimeType) ?? false,
        {
          ...video,
          onFrame: (frame) => args.videoOptionsRef.current?.onFrame?.(frame),
        },
      );
      args.videoCaptureRef.current = capture;
      args.setVideoPreview(capture.video);
      args.setVideoFacingMode(capture.facingMode());
      args.setIsVideoOn(true);
    } catch (err) {
      args.reportFailure(err);
      args.stopVideo();
    }
  }, [args]);

  const handleFlipCamera = useCallback(async () => {
    const capture = args.videoCaptureRef.current;
    if (!capture || !args.sessionActive || !args.isVideoOn) return;
    try {
      const facing = await capture.flip();
      args.setVideoFacingMode(facing);
      args.setVideoPreview(capture.video);
    } catch (err) {
      args.reportFailure(err);
    }
  }, [args]);

  const handleToggleMic = useCallback(() => {
    if (!args.clientRef.current || !args.sessionActive || !args.voiceAvailable) return;
    const muted = args.clientRef.current.toggleMute();
    args.isMutedRef.current = muted;
    args.setIsMuted(muted);
  }, [args]);

  const handleRestart = useCallback(async () => {
    teardownSession();
    await startSession();
  }, [startSession, teardownSession]);

  return {
    prepareAudio,
    teardownSession,
    startSession,
    handleSendText,
    handleToggleVideo,
    handleFlipCamera,
    handleToggleMic,
    handleRestart,
  };
}

function releaseAudio(audio: AudioContext | null): void {
  if (!audio || audio.state === 'closed') return;
  audio.close().catch(() => {
    // why: a context that closed meanwhile has nothing left to release.
  });
}
