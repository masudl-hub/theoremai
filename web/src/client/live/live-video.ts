import { TheoremError, TIMER_MAX_MS } from '@theoremjs/agents';
import { base64ToBytes } from '@theoremjs/agents/kernel';

export type LiveFacingMode = 'user' | 'environment';

/** One camera frame the call sent to the model, for a host that pins marks to the frame the model saw. */
export type LiveVideoFrame = {
  /** Unique to this frame. */
  id: string;
  /** The encoded image, as sent. */
  bytes: Uint8Array;
  /** The same image, base64, as it went on the wire. */
  data: string;
  mimeType: string;
  /** The frame's size in pixels: the camera's whole picture, not the cropped preview. */
  width: number;
  height: number;
  /** When it was captured, in epoch milliseconds. */
  capturedAt: number;
  facingMode: LiveFacingMode;
};

/**
 * How a live call captures the camera. Each optional field left out keeps Theorem's value. A change
 * to `frameIntervalMs` during a call takes effect at once; the rest are read when the camera starts.
 */
export type LiveVideoOptions = {
  /**
   * How often a frame is sent, in milliseconds. Theorem sets no rate: each frame is billed as
   * input, so the host picks one.
   *
   * @remarks For reference only: Google's Live API page lists video input as "images (JPEG <=
   * 1FPS)", and its Live capabilities page says frames go "at a specific frame rate (max 1 frame
   * per second)" (https://aistudio.google.com/docs/live-api/capabilities).
   */
  frameIntervalMs: number;
  /** The image type frames are encoded as, for `canvas.toDataURL`. Default `image/jpeg`. */
  mimeType?: string;
  /** The encoder quality, 0 to 1, for a lossy `mimeType`. Default `0.62`. */
  quality?: number;
  /**
   * The camera track the call asks the browser for. `facingMode` is the call's own (see
   * `initialFacingMode`). Default: ideal `640` by `480`.
   */
  camera?: Omit<MediaTrackConstraints, 'facingMode'>;
  /** The camera the call starts on. Default `user`. */
  initialFacingMode?: LiveFacingMode;
  /** Called with each frame after it was sent; a frame the call could not send is not reported. */
  onFrame?: (frame: LiveVideoFrame) => void;
};

export type LiveVideoCapture = {
  stop: () => void;
  readonly video: HTMLVideoElement;
  facingMode: () => LiveFacingMode;
  flip: () => Promise<LiveFacingMode>;
  /** Sends frames this often from now on. */
  setFrameIntervalMs: (ms: number) => void;
  /** The camera's picture now, encoded as sent frames are, but not sent; `null` before the first picture. */
  grab: () => LiveVideoFrame | null;
};

const DEFAULT_QUALITY = 0.62;
const DEFAULT_MIME_TYPE = 'image/jpeg';
const DEFAULT_CAMERA: Omit<MediaTrackConstraints, 'facingMode'> = {
  width: { ideal: 640 },
  height: { ideal: 480 },
};

/** A frame interval a timer can hold, else a `config` error. */
function checkFrameIntervalMs(ms: number): number {
  if (!Number.isSafeInteger(ms) || ms < 1 || ms > TIMER_MAX_MS) {
    // labels-exempt: builder config error at setup; no user sees it
    throw new TheoremError('config', `live video frameIntervalMs is not valid: ${ms}`);
  }
  return ms;
}

/** `options` with Theorem's value for each optional field left out; a value that cannot work is a `config` error. */
export function resolveVideoOptions(options: LiveVideoOptions) {
  const quality = options.quality ?? DEFAULT_QUALITY;
  if (!Number.isFinite(quality) || quality < 0 || quality > 1) {
    // labels-exempt: builder config error at setup; no user sees it
    throw new TheoremError('config', `live video quality is not valid: ${quality}`);
  }
  return {
    frameIntervalMs: checkFrameIntervalMs(options.frameIntervalMs),
    mimeType: options.mimeType ?? DEFAULT_MIME_TYPE,
    quality,
    camera: options.camera ?? DEFAULT_CAMERA,
    initialFacingMode: options.initialFacingMode ?? 'user',
  };
}

function openCamera(
  facing: LiveFacingMode,
  camera: Omit<MediaTrackConstraints, 'facingMode'>,
): Promise<MediaStream> {
  return navigator.mediaDevices.getUserMedia({
    video: { ...camera, facingMode: { ideal: facing } },
    audio: false,
  });
}

/** The frame a data URL holds, or null when it has no image (a canvas with no size). */
export function liveVideoFrame(args: {
  dataUrl: string;
  width: number;
  height: number;
  facingMode: LiveFacingMode;
  capturedAt: number;
  id: string;
}): LiveVideoFrame | null {
  const comma = args.dataUrl.indexOf(',');
  const data = comma === -1 ? '' : args.dataUrl.slice(comma + 1);
  if (!data) return null;
  const mimeType = args.dataUrl.slice('data:'.length, args.dataUrl.indexOf(';'));
  return {
    id: args.id,
    bytes: base64ToBytes(data),
    data,
    mimeType,
    width: args.width,
    height: args.height,
    capturedAt: args.capturedAt,
    facingMode: args.facingMode,
  };
}

/**
 * Starts the camera, and calls `send` with each frame. `send` says whether the frame went;
 * `options.onFrame` hears each one that did.
 */
export function startLiveVideoCapture(
  send: (data: string, mimeType: string) => boolean,
  options: LiveVideoOptions,
): Promise<LiveVideoCapture> {
  const resolved = resolveVideoOptions(options);
  let frameIntervalMs = resolved.frameIntervalMs;

  return openCamera(resolved.initialFacingMode, resolved.camera).then((stream) => {
    const video = document.createElement('video');
    video.srcObject = stream;
    video.muted = true;
    video.playsInline = true;
    video.setAttribute('playsinline', '');

    const canvas = document.createElement('canvas');
    const context = canvas.getContext('2d');
    if (!context) {
      for (const track of stream.getTracks()) track.stop();
      throw new TheoremError('unsupported', 'no 2d canvas for live video'); // labels-exempt: internal diagnostic
    }

    let timer: ReturnType<typeof setInterval> | null = null;
    let playing = false;
    let stopped = false;
    let state = { stream, facing: resolved.initialFacingMode };

    const grab = (): LiveVideoFrame | null => {
      if (stopped || video.videoWidth === 0) return null;
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      context.drawImage(video, 0, 0);
      return liveVideoFrame({
        dataUrl: canvas.toDataURL(resolved.mimeType, resolved.quality),
        width: canvas.width,
        height: canvas.height,
        facingMode: state.facing,
        capturedAt: Date.now(),
        id: crypto.randomUUID(),
      });
    };

    const capture = () => {
      const frame = grab();
      if (frame && send(frame.data, frame.mimeType)) options.onFrame?.(frame);
    };

    const startTimer = () => {
      if (timer || stopped) return;
      timer = setInterval(capture, frameIntervalMs);
    };

    void video.play().then(() => {
      playing = true;
      startTimer();
    });

    return {
      video,
      grab,
      facingMode: () => state.facing,
      flip: async () => {
        if (stopped) return state.facing;
        const nextFacing: LiveFacingMode = state.facing === 'user' ? 'environment' : 'user';
        const nextStream = await openCamera(nextFacing, resolved.camera);
        // why: The call may end while the other camera opens; a camera that opens after that is let go.
        if (stopped) {
          for (const track of nextStream.getTracks()) track.stop();
          return state.facing;
        }
        for (const track of state.stream.getTracks()) track.stop();
        state = { stream: nextStream, facing: nextFacing };
        video.srcObject = nextStream;
        await video.play();
        return nextFacing;
      },
      setFrameIntervalMs: (ms) => {
        const next = checkFrameIntervalMs(ms);
        if (next === frameIntervalMs) return;
        frameIntervalMs = next;
        if (timer) clearInterval(timer);
        timer = null;
        if (playing) startTimer();
      },
      stop: () => {
        stopped = true;
        if (timer) clearInterval(timer);
        timer = null;
        video.srcObject = null;
        for (const track of state.stream.getTracks()) track.stop();
      },
    };
  });
}
