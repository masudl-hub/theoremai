/**
 * The device and the relay of a live call: sockets the scenario drives, an audio output that plays
 * on the world's clock, a microphone it speaks into, and a camera it shows pictures to. It logs what the client asks of each. It
 * uses nothing of Deno.
 *
 * @module
 */

import { base64ToBytes } from '../../src/kernel/mod.ts';
import type { startLiveVideoCapture } from '../../web/src/client/live/live-video.ts';
import type { LiveSocket } from '../../web/src/client/live-client.ts';
import type { Device, RelayStep, WaitKind } from './format.ts';

export type Log = (entry: Record<string, unknown>) => void;
type Wait = { resolve: (value: unknown) => void; reject: (err: unknown) => void };

/** Everything that waits for the scenario to settle it, oldest first. */
export class Waits {
  #open = new Map<WaitKind, Wait[]>();

  wait(kind: WaitKind): Promise<unknown> {
    return new Promise((resolve, reject) => {
      this.#open.set(kind, [...(this.#open.get(kind) ?? []), { resolve, reject }]);
    });
  }

  settle(kind: WaitKind, settled: { value?: unknown; fail?: string }): void {
    const [first, ...others] = this.#open.get(kind) ?? [];
    if (!first) throw new Error(`no ${kind} waits`);
    this.#open.set(kind, others);
    if (settled.fail === undefined) first.resolve(settled.value);
    else first.reject(named(settled.fail));
  }
}

function named(name: string): Error {
  const err = new Error(`refused: ${name}`);
  err.name = name;
  return err;
}

/** What `WebSocket` itself says of its states. */
export const SOCKET_STATES = { CONNECTING: 0, OPEN: 1, CLOSED: 3 } as const;
const { CONNECTING, OPEN, CLOSED } = SOCKET_STATES;

/** One socket the client opened, and the relay's side of it. */
export class Socket implements LiveSocket {
  readyState: LiveSocket['readyState'] = CONNECTING;
  binaryType: BinaryType = 'blob';
  onopen: ((event: unknown) => void) | null = null;
  onmessage: ((event: unknown) => void) | null = null;
  onclose: ((event: unknown) => void) | null = null;
  onerror: ((event: unknown) => void) | null = null;
  readonly sent: unknown[] = [];
  closed: { code?: number; reason?: string } | null = null;
  readonly url: string;
  readonly nth: number;
  readonly reconnect: boolean | undefined;
  #log: Log;

  constructor(url: string, nth: number, reconnect: boolean | undefined, log: Log) {
    this.url = url;
    this.nth = nth;
    this.reconnect = reconnect;
    this.#log = log;
    log({ socket: nth, opens: url, ...(reconnect === undefined ? {} : { reconnect }) });
  }

  send(data: string): void {
    if (this.readyState !== OPEN) throw new Error(`socket ${this.nth} is not open`);
    const message = JSON.parse(data);
    this.sent.push(message);
    this.#log({ socket: this.nth, sent: message });
  }

  close(code?: number, reason?: string): void {
    this.readyState = CLOSED;
    if (this.closed) return;
    this.closed = {
      ...(code === undefined ? {} : { code }),
      ...(reason === undefined ? {} : { reason }),
    };
    this.#log({ socket: this.nth, closed: this.closed });
  }

  play({ relay }: RelayStep): void {
    if (relay === 'opens') {
      this.readyState = OPEN;
      this.onopen?.({});
    } else if (relay === 'breaks') this.onerror?.({});
    else if ('closes' in relay) {
      this.readyState = CLOSED;
      const { code, clean } = relay.closes;
      this.onclose?.({ code, wasClean: clean, reason: '' });
    } else if ('says' in relay) {
      for (const said of relay.says) this.onmessage?.({ data: JSON.stringify(said) });
    } else {
      const data = 'text' in relay ? relay.text : base64ToBytes(relay.bytes).buffer;
      this.onmessage?.({ data });
    }
  }
}

/** What an audio node does that no sound comes of. */
class Node {
  connect(): void {}
  disconnect(): void {}
}

type Buffer = { duration: number; samples: Float32Array; getChannelData: () => Float32Array };

function bufferOf(samples: Float32Array, rate: number): Buffer {
  return { duration: samples.length / rate, samples, getChannelData: () => samples };
}

/** One sound given to the output: it ends on the world's clock, once it has played. */
class Source extends Node {
  buffer: Buffer | null = null;
  onended: (() => void) | null = null;
  #sound: Sound;
  #output: number;
  #since: number;
  #ends: ReturnType<typeof setTimeout> | undefined;

  constructor(sound: Sound, output: number, since: number) {
    super();
    this.#sound = sound;
    this.#output = output;
    this.#since = since;
  }

  start(at: number): void {
    const { duration, samples } = this.buffer ?? bufferOf(new Float32Array(0), 1);
    this.#sound.log({ output: this.#output, plays: { at, duration, samples: samples.length } });
    this.#sound.playing.add(this);
    const wait = this.#since + (at + duration) * 1000 - Date.now();
    this.#ends = setTimeout(() => {
      this.#sound.playing.delete(this);
      this.onended?.();
    }, wait);
  }

  stop(): void {
    if (!this.#sound.playing.delete(this)) throw new Error('the sound has ended');
    clearTimeout(this.#ends);
    this.#sound.log({ output: this.#output, stops: true });
  }
}

/** The sound side of the device: its outputs and its microphone. */
export class Sound {
  readonly log: Log;
  readonly playing = new Set<object>();
  outputs = 0;
  readonly #device: Device;
  readonly #waits: Waits;
  #capture: ((event: { data: ArrayBuffer }) => void) | undefined;

  constructor(device: Device, waits: Waits, log: Log) {
    this.#device = device;
    this.#waits = waits;
    this.log = log;
  }

  /** The globals a live call reads of the engine. */
  globals(): Record<string, unknown> {
    return Sound.#globalsOf(this);
  }

  static #globalsOf(sound: Sound): Record<string, unknown> {
    const { audio } = sound.#device;
    class Output {
      state: string = audio?.state ?? 'running';
      readonly sampleRate = audio?.sampleRate ?? 48_000;
      readonly destination = new Node();
      readonly audioWorklet = { addModule: () => Promise.resolve() };
      readonly #nth = sound.outputs++;
      readonly #since = Date.now();

      constructor() {
        sound.log({ output: this.#nth, opens: this.state });
      }

      get currentTime(): number {
        return (Date.now() - this.#since) / 1000;
      }

      async resume(): Promise<void> {
        sound.log({ output: this.#nth, resumes: true });
        if (audio?.resume === 'refused') throw named('NotAllowedError');
        if (audio?.resume === 'waits') await sound.#waits.wait('resume');
        this.state = 'running';
      }

      close(): Promise<void> {
        this.state = 'closed';
        sound.log({ output: this.#nth, closes: true });
        return Promise.resolve();
      }

      createGain() {
        return Object.assign(new Node(), { gain: { value: 1 } });
      }

      createMediaStreamSource() {
        return new Node();
      }

      createAnalyser() {
        // why: The loudest swing while a sound plays, so the level told does not hang on its waves.
        const read = (into: Uint8Array) => void into.fill(sound.playing.size > 0 ? 255 : 128);
        return Object.assign(new Node(), {
          fftSize: 2048,
          smoothingTimeConstant: 0,
          getByteTimeDomainData: read,
        });
      }

      createBuffer(_channels: number, length: number, rate: number) {
        return bufferOf(new Float32Array(length), rate);
      }

      /** Reads a WAV file: 16-bit samples of one channel after a header of 44 bytes. */
      decodeAudioData(data: ArrayBuffer): Promise<Buffer> {
        const view = new DataView(data);
        if (data.byteLength < 44 || view.getUint32(0) !== 0x52494646)
          return Promise.reject(named('EncodingError'));
        const length = (data.byteLength - 44) / 2;
        return Promise.resolve(bufferOf(new Float32Array(length), view.getUint32(24, true)));
      }

      createBufferSource() {
        return new Source(sound, this.#nth, this.#since);
      }
    }
    return {
      AudioContext: Output,
      AudioWorkletNode: class extends Node {
        readonly port = Sound.#portOf(sound);
      },
      navigator: { mediaDevices: { getUserMedia: (asked: unknown) => sound.#open(asked) } },
      location: sound.#device.location ?? { protocol: 'https:', host: 'orchid.test' },
      requestAnimationFrame: (run: () => void) => setTimeout(run, 16),
      cancelAnimationFrame: (id: number) => clearTimeout(id),
    };
  }

  static #portOf(sound: Sound) {
    return {
      set onmessage(capture: ((event: { data: ArrayBuffer }) => void) | null) {
        sound.#capture = capture ?? undefined;
      },
    };
  }

  async #open(asked: unknown): Promise<unknown> {
    this.log({ microphone: 'opens', asked });
    const { microphone } = this.#device;
    if (typeof microphone === 'object') throw named(microphone.refused);
    if (microphone === 'waits') await this.#waits.wait('microphone');
    return { getTracks: () => [{ stop: () => this.log({ microphone: 'stops' }) }] };
  }

  /** One microphone frame that swings between `level` and `-level`; nothing hears it when it is off. */
  speak({ level, samples }: { level: number; samples: number }): void {
    const frame = Float32Array.from({ length: samples }, (_, i) => (i % 2 ? -level : level));
    this.#capture?.({ data: frame.buffer });
  }
}

export type StartVideo = typeof startLiveVideoCapture;
type Capture = Awaited<ReturnType<StartVideo>>;

/** The camera of the device: it sends a picture when the scenario says it is time. */
export class Camera {
  readonly #device: Device;
  readonly #waits: Waits;
  readonly #log: Log;
  #opened = 0;
  /** Every camera that is on, by when it opened. */
  readonly #on = new Map<number, (picture: { data: string; mimeType: string }) => void>();

  constructor(device: Device, waits: Waits, log: Log) {
    this.#device = device;
    this.#waits = waits;
    this.#log = log;
  }

  /** One picture for the camera that is on. */
  sees(picture: { data: string; mimeType: string }): void {
    const last = [...this.#on.values()].at(-1);
    if (!last) throw new Error('no camera is on');
    last(picture);
  }

  async #given(kind: 'camera' | 'flip'): Promise<void> {
    const given = this.#device[kind];
    if (typeof given === 'object') throw named(given.refused);
    if (given === 'waits') await this.#waits.wait(kind);
  }

  readonly start: StartVideo = async (send, { onFrame, ...asked }) => {
    const camera = this.#opened++;
    this.#log({ camera, opens: asked });
    await this.#given('camera');
    let facing = asked.initialFacingMode ?? 'user';
    let seen: { data: string; mimeType: string } | null = null;
    const grab: Capture['grab'] = () =>
      seen && {
        ...seen,
        id: crypto.randomUUID(),
        bytes: base64ToBytes(seen.data),
        width: 640,
        height: 480,
        capturedAt: Date.now(),
        facingMode: facing,
      };
    this.#on.set(camera, (picture) => {
      seen = picture;
      const frame = grab();
      if (frame && send(frame.data, frame.mimeType)) onFrame?.(frame);
    });
    return {
      video: { camera } as unknown as HTMLVideoElement,
      grab,
      facingMode: () => facing,
      flip: async () => {
        this.#log({ camera, flips: true });
        await this.#given('flip');
        facing = facing === 'user' ? 'environment' : 'user';
        return facing;
      },
      setFrameIntervalMs: (ms) => this.#log({ camera, everyMs: ms }),
      stop: () => {
        this.#on.delete(camera);
        this.#log({ camera, stops: true });
      },
    };
  };
}
