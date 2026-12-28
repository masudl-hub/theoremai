/**
 * What native code gives the client core: the few things a JavaScript engine cannot do for itself.
 * Everything else a browser has is built from these in this folder. The app sets one
 * `TheoremHost` as the global `theoremHost` before it loads the core.
 *
 * Every function runs on the thread that runs the core. No event is told before the call that
 * asks for it has returned, and none after its `stop` or `close`. Bytes cross as an `ArrayBuffer`.
 *
 * @module
 */

/** Something native that goes on until it ends by itself or is stopped. A second stop does nothing. */
export interface Running {
  stop(): void;
}

export type HostRequest = {
  /** Absolute. */
  url: string;
  method: string;
  /** Names in lower case; a name may come more than once. */
  headers: [name: string, value: string][];
  body: string | ArrayBuffer | null;
  /** Which requests may send and keep cookies, as the Fetch standard has it. */
  credentials: 'include' | 'omit' | 'same-origin';
};

/** `head` once, then each `chunk` as it comes, then `end`. `fail` in place of any of them is the last. */
export type ResponseEvents = {
  head(head: {
    status: number;
    statusText: string;
    /** `set-cookie` is left out. */
    headers: [name: string, value: string][];
    /** Where the reply came from, after redirects. */
    url: string;
  }): void;
  chunk(bytes: ArrayBuffer): void;
  end(): void;
  fail(message: string): void;
};

/** `opened` once, then messages. `closed` is the last, also when the socket never opened. */
export type SocketEvents = {
  opened(protocol: string): void;
  text(message: string): void;
  bytes(message: ArrayBuffer): void;
  /** `clean` is whether both sides said goodbye; a broken connection has the code 1006. */
  closed(code: number, reason: string, clean: boolean): void;
};

export interface HostSocket {
  sendText(message: string): void;
  sendBytes(message: ArrayBuffer): void;
  close(code: number | undefined, reason: string): void;
}

export type SoundEvents = {
  /** The system lets it play. `sampleRate` is what the output, and so the microphone, runs at. */
  opened(sampleRate: number): void;
  /** The system does not let it play. `name` is a `DOMException` name, such as `NotAllowedError`. */
  refused(name: string, message: string): void;
  /** The sound of this `play` is over. Not told for one that was stopped. */
  ended(id: number): void;
};

/**
 * One sound output, for a whole call. When the system takes it away, for a phone call say, the host
 * brings it back by itself, and the microphone too; until then `time()` stands still.
 */
export interface HostSound {
  /** Seconds this output has run since it opened. */
  time(): number;
  /** Plays one channel of 32-bit float samples when `time()` reaches `at`, or now if that is past. */
  play(id: number, samples: ArrayBuffer, sampleRate: number, at: number): void;
  stopPlaying(id: number): void;
  close(): void;
}

export type MicrophoneEvents = {
  opened(): void;
  /** `NotAllowedError` when the person or the system said no, `NotFoundError` when there is none. */
  refused(name: string, message: string): void;
  /** One channel of 32-bit float samples, at the output's sample rate. */
  heard(samples: ArrayBuffer): void;
};

export type CameraFacing = 'user' | 'environment';

/** What the camera takes: the size asked for, and how each picture is encoded. */
export type CameraAsked = {
  facing: CameraFacing;
  width: number;
  height: number;
  mimeType: string;
  /** 0 to 1. */
  quality: number;
};

export type CameraEvents = {
  opened(facing: CameraFacing): void;
  /** A `DOMException` name: `NotAllowedError`, `NotFoundError` or `NotReadableError`. */
  refused(name: string, message: string): void;
  /** The camera stopped by itself after it opened. */
  ended(name: string, message: string): void;
};

/** One camera, from its opening to its stop. The host draws its preview itself. */
export interface HostCamera {
  stop(): void;
  /** Changes to the other camera. When that one is refused, this one goes on. */
  flip(events: Pick<CameraEvents, 'opened' | 'refused'>): void;
  /** The newest picture, upright and encoded; `null` before the first. `data` is base64. */
  grab(): { data: string; mimeType: string; width: number; height: number } | null;
}

export interface TheoremHost {
  /** Where the app's own server is. A relative request and the default relay URL start from it. */
  readonly baseUrl: string;
  /** Milliseconds on a clock that never goes back. */
  now(): number;
  /** Calls `ring` once, `ms` from now. There is one alarm: setting it again drops the one before. */
  setAlarm(ms: number, ring: () => void): void;
  /** Random bytes that are safe for a secret. */
  randomBytes(count: number): ArrayBuffer;
  log(level: 'debug' | 'info' | 'warn' | 'error', text: string): void;
  /** An error that a timer or an event listener threw and nothing caught. */
  uncaught(text: string): void;
  fetch(request: HostRequest, events: ResponseEvents): Running;
  openSocket(url: string, protocols: string[], events: SocketEvents): HostSocket;
  openSound(events: SoundEvents): HostSound;
  /** `asked` is the `audio` of a `getUserMedia` call: echo cancellation and the like. */
  openMicrophone(asked: unknown, events: MicrophoneEvents): Running;
  openCamera(asked: CameraAsked, events: CameraEvents): HostCamera;
}
