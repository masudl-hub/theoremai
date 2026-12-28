/**
 * The part of Web Audio a live call uses, over the host's one output and its microphone: buffers
 * played at a time, a level meter, and the microphone's samples.
 *
 * @module
 */

import { Event, EventTarget, eventWith, Handler } from './events.ts';
import { DOMException } from './exception.ts';
import type { HostSound, MicrophoneEvents, Running, SoundEvents } from './host.ts';
import { readWave } from './wav.ts';

export type Audio = {
  openSound(events: SoundEvents): HostSound;
  openMicrophone(asked: unknown, events: MicrophoneEvents): Running;
};

/** What an output runs at until the host says. */
const USUAL_RATE = 48_000;
const MIC_PROCESSOR = 'mic-capture-processor';

function wrongState(message: string): DOMException {
  return new DOMException(message, 'InvalidStateError');
}

class AudioBuffer {
  readonly length: number;
  readonly sampleRate: number;
  readonly #channels: Float32Array<ArrayBuffer>[];

  constructor(channels: Float32Array<ArrayBuffer>[], sampleRate: number) {
    this.length = channels[0].length;
    this.sampleRate = sampleRate;
    this.#channels = channels;
  }

  get numberOfChannels(): number {
    return this.#channels.length;
  }

  get duration(): number {
    return this.length / this.sampleRate;
  }

  getChannelData(channel: number): Float32Array<ArrayBuffer> {
    const data = this.#channels[channel];
    if (!data) throw new DOMException(`There is no channel ${channel}`, 'IndexSizeError');
    return data;
  }
}

/** The channels as one, each as loud as the others. */
function mono(buffer: AudioBuffer, gain: number): Float32Array<ArrayBuffer> {
  const count = buffer.numberOfChannels;
  const out = new Float32Array(buffer.length);
  for (let channel = 0; channel < count; channel++) {
    const data = buffer.getChannelData(channel);
    for (let at = 0; at < out.length; at++) out[at] += (data[at] * gain) / count;
  }
  return out;
}

class AudioNode extends EventTarget {
  readonly context: AudioContext;
  #to: AudioNode[] = [];

  constructor(context: AudioContext) {
    super();
    this.context = context;
  }

  connect(node: AudioNode): AudioNode {
    if (!this.#to.includes(node)) this.#to.push(node);
    return node;
  }

  disconnect(node?: AudioNode): void {
    this.#to = node ? this.#to.filter((one) => one !== node) : [];
  }

  /** The nodes this one feeds. */
  get to(): readonly AudioNode[] {
    return this.#to;
  }
}

class GainNode extends AudioNode {
  readonly gain = { value: 1 };
}

/** One sound that plays or will: its samples, and the nodes it goes through. */
type Playing = {
  id: number;
  source: AudioBufferSourceNode;
  samples: Float32Array<ArrayBuffer>;
  sampleRate: number;
  at: number;
  through: Set<AudioNode>;
};

class AnalyserNode extends AudioNode {
  smoothingTimeConstant = 0.8;
  #size = 2048;

  get fftSize(): number {
    return this.#size;
  }

  set fftSize(size: number) {
    if (size < 32 || size > 32768 || !Number.isInteger(Math.log2(size))) {
      throw new DOMException(`${size} is not a size for an analyser`, 'IndexSizeError');
    }
    this.#size = size;
  }

  /** The last samples that went through, as bytes: 128 is silence. */
  getByteTimeDomainData(into: Uint8Array): void {
    const { sampleRate, currentTime } = this.context;
    const playing = this.context.playing().filter(({ through }) => through.has(this));
    const count = Math.min(into.length, this.#size);
    for (let at = 0; at < count; at++) {
      const time = currentTime - (this.#size - at) / sampleRate;
      let sum = 0;
      for (const one of playing) {
        sum += one.samples[Math.floor((time - one.at) * one.sampleRate)] ?? 0;
      }
      into[at] = Math.min(255, Math.max(0, Math.floor(128 * (1 + sum))));
    }
  }
}

class AudioBufferSourceNode extends AudioNode {
  buffer: AudioBuffer | null = null;
  readonly #onended = new Handler(this, 'ended');
  #started = false;

  get onended() {
    return this.#onended.get();
  }

  set onended(handler: unknown) {
    this.#onended.set(handler);
  }

  start(at = 0): void {
    if (this.#started) throw wrongState('The source has already started');
    this.#started = true;
    this.context.play(this, at);
  }

  stop(): void {
    if (!this.#started) throw wrongState('The source has not started');
    this.context.stopPlaying(this);
  }
}

class MediaStreamTrack {
  readonly kind = 'audio';
  readyState: 'live' | 'ended' = 'live';
  readonly #stop: () => void;

  constructor(stop: () => void) {
    this.#stop = stop;
  }

  stop(): void {
    if (this.readyState === 'ended') return;
    this.readyState = 'ended';
    this.#stop();
  }
}

type Ear = (samples: ArrayBuffer) => void;

/** The microphone, from when it opens until its track stops. */
class MediaStream {
  readonly #track: MediaStreamTrack;
  readonly #ears = new Set<Ear>();

  constructor(stop: () => void) {
    this.#track = new MediaStreamTrack(stop);
  }

  getTracks(): MediaStreamTrack[] {
    return [this.#track];
  }

  getAudioTracks(): MediaStreamTrack[] {
    return [this.#track];
  }

  hear(samples: ArrayBuffer): void {
    if (this.#track.readyState === 'live') for (const ear of this.#ears) ear(samples.slice(0));
  }

  listen(ear: Ear): void {
    this.#ears.add(ear);
  }

  unlisten(ear: Ear): void {
    this.#ears.delete(ear);
  }
}

class MediaStreamAudioSourceNode extends AudioNode {
  readonly mediaStream: MediaStream;
  readonly #ear: Ear = (samples) => {
    for (const node of this.to) if (node instanceof AudioWorkletNode) node.hear(samples);
  };

  constructor(context: AudioContext, stream: MediaStream) {
    super(context);
    this.mediaStream = stream;
  }

  override connect(node: AudioNode): AudioNode {
    this.mediaStream.listen(this.#ear);
    return super.connect(node);
  }

  override disconnect(node?: AudioNode): void {
    super.disconnect(node);
    if (this.to.length === 0) this.mediaStream.unlisten(this.#ear);
  }
}

class Port extends EventTarget {
  readonly #onmessage = new Handler(this, 'message');

  get onmessage() {
    return this.#onmessage.get();
  }

  set onmessage(handler: unknown) {
    this.#onmessage.set(handler);
  }
}

/** The client's one worklet, which hands on the microphone's samples as they are. */
class AudioWorkletNode extends AudioNode {
  readonly port = new Port();

  constructor(context: AudioContext, name: string) {
    super(context);
    if (name !== MIC_PROCESSOR || !context.audioWorklet.loaded) {
      throw wrongState(`No processor '${name}' is loaded`);
    }
  }

  hear(data: ArrayBuffer): void {
    this.port.dispatchEvent(eventWith('message', { data }));
  }
}

class AudioWorklet {
  loaded = false;

  /** Takes only the client's own module, whose work `AudioWorkletNode` does itself. */
  addModule(url: unknown): Promise<void> {
    if (!/\/mic-capture\.js$/.test(String(url))) {
      const refused = new DOMException(`The worklet ${url} cannot run here`, 'AbortError');
      return Promise.reject(refused);
    }
    this.loaded = true;
    return Promise.resolve();
  }
}

/** Runs something in a later turn. */
export type Later = (run: () => void) => void;

class AudioContext extends EventTarget {
  readonly destination: AudioNode = new AudioNode(this);
  readonly audioWorklet = new AudioWorklet();
  readonly #audio: Audio;
  readonly #later: Later;
  readonly #onstatechange = new Handler(this, 'statechange');
  #state: 'suspended' | 'running' | 'closed' = 'suspended';
  #sampleRate = USUAL_RATE;
  #sound: HostSound | undefined;
  #opening: PromiseWithResolvers<void> | undefined;
  #playing: Playing[] = [];
  #nextId = 1;

  constructor(audio: Audio, later: Later) {
    super();
    this.#audio = audio;
    this.#later = later;
  }

  get state(): 'suspended' | 'running' | 'closed' {
    return this.#state;
  }

  get sampleRate(): number {
    return this.#sampleRate;
  }

  get currentTime(): number {
    return this.#state === 'running' ? (this.#sound?.time() ?? 0) : 0;
  }

  get onstatechange() {
    return this.#onstatechange.get();
  }

  set onstatechange(handler: unknown) {
    this.#onstatechange.set(handler);
  }

  #become(state: 'suspended' | 'running' | 'closed'): void {
    this.#state = state;
    this.dispatchEvent(new Event('statechange'));
  }

  /** Opens the host's output. A person's refusal rejects it; a later call asks again. */
  resume(): Promise<void> {
    if (this.#state === 'closed') return Promise.reject(wrongState('The output is closed'));
    if (this.#state === 'running') return Promise.resolve();
    if (this.#opening) return this.#opening.promise;
    const opening = Promise.withResolvers<void>();
    this.#opening = opening;
    this.#sound = this.#audio.openSound({
      opened: (sampleRate) => {
        if (this.#opening !== opening) return;
        this.#opening = undefined;
        this.#sampleRate = sampleRate;
        this.#become('running');
        for (const one of this.#playing) this.#send(one);
        opening.resolve();
      },
      refused: (name, message) => {
        if (this.#opening !== opening) return;
        this.#opening = undefined;
        this.#sound = undefined;
        opening.reject(new DOMException(message, name));
      },
      ended: (id) => this.#end(id),
    });
    return opening.promise;
  }

  close(): Promise<void> {
    if (this.#state === 'closed') return Promise.reject(wrongState('The output is already closed'));
    this.#opening?.reject(wrongState('The output was closed before it opened'));
    this.#opening = undefined;
    this.#playing = [];
    this.#sound?.close();
    this.#sound = undefined;
    this.#become('closed');
    return Promise.resolve();
  }

  createGain(): GainNode {
    return new GainNode(this);
  }

  createAnalyser(): AnalyserNode {
    return new AnalyserNode(this);
  }

  createBufferSource(): AudioBufferSourceNode {
    return new AudioBufferSourceNode(this);
  }

  createMediaStreamSource(stream: unknown): MediaStreamAudioSourceNode {
    if (!(stream instanceof MediaStream))
      throw new TypeError('This is not a stream of getUserMedia');
    return new MediaStreamAudioSourceNode(this, stream);
  }

  createBuffer(channels: number, length: number, sampleRate: number): AudioBuffer {
    if (!(channels > 0 && length > 0 && sampleRate > 0)) {
      throw new DOMException('A buffer needs a channel, a length and a rate', 'NotSupportedError');
    }
    const made = Array.from({ length: channels }, () => new Float32Array(length));
    return new AudioBuffer(made, sampleRate);
  }

  /** Reads WAV alone, which is what a live model sends. The buffer keeps the file's own rate. */
  decodeAudioData(file: ArrayBuffer): Promise<AudioBuffer> {
    // why: What a promise's own function throws rejects the promise, as a file that is no WAV must.
    return new Promise((resolve) => {
      const { channels, sampleRate } = readWave(file);
      resolve(new AudioBuffer(channels, sampleRate));
    });
  }

  play(source: AudioBufferSourceNode, at: number): void {
    const { buffer } = source;
    if (!buffer || this.#state === 'closed') return;
    const { gain, through } = this.#way(source);
    const playing: Playing = {
      id: this.#nextId++,
      source,
      samples: mono(buffer, gain),
      sampleRate: buffer.sampleRate,
      at: Math.max(at, this.currentTime),
      through,
    };
    this.#playing.push(playing);
    if (this.#state === 'running') this.#send(playing);
  }

  #send({ id, samples, sampleRate, at }: Playing): void {
    // why: The meter keeps these samples, and the host may keep or move what it is given.
    this.#sound?.play(id, samples.slice().buffer, sampleRate, at);
  }

  /** The nodes from a source to the output, and how loud they make it: 0 when there is no way. */
  #way(source: AudioNode): { gain: number; through: Set<AudioNode> } {
    const through = new Set<AudioNode>();
    let gain = 0;
    const walk = (node: AudioNode, loud: number) => {
      through.add(node);
      const here = node instanceof GainNode ? loud * node.gain.value : loud;
      if (node === this.destination) gain += here;
      for (const next of node.to) walk(next, here);
    };
    walk(source, 1);
    return { gain, through };
  }

  stopPlaying(source: AudioBufferSourceNode): void {
    const found = this.#playing.find((one) => one.source === source);
    if (!found) return;
    this.#sound?.stopPlaying(found.id);
    this.#later(() => this.#end(found.id));
  }

  #end(id: number): void {
    const found = this.#playing.find((one) => one.id === id);
    if (!found) return;
    this.#playing = this.#playing.filter((one) => one !== found);
    found.source.dispatchEvent(new Event('ended'));
  }

  /** What plays or waits to. Only this folder's nodes ask. */
  playing(): readonly Playing[] {
    return this.#playing;
  }
}

type Asked = { audio?: unknown; video?: unknown };

/** `navigator.mediaDevices.getUserMedia` for the microphone. A live call takes its camera from `startVideo`. */
function openMicrophone(audio: Audio, asked: Asked): Promise<{ getTracks(): { stop(): void }[] }> {
  return new Promise((resolve, reject) => {
    if (asked.video) {
      throw new DOMException('Give the call its camera with startVideo', 'NotSupportedError');
    }
    if (!asked.audio) throw new TypeError('getUserMedia was asked for nothing');
    const running = audio.openMicrophone(asked.audio, {
      opened: () => resolve(stream),
      refused: (name, message) => reject(new DOMException(message, name)),
      heard: (samples) => stream.hear(samples),
    });
    const stream = new MediaStream(() => running.stop());
  });
}

/** The web's sound over a host: the two classes a live call plays through, and its microphone. */
export function soundOver(audio: Audio, later: Later) {
  return {
    AudioContext: class extends AudioContext {
      constructor() {
        super(audio, later);
      }
    },
    AudioWorkletNode,
    getUserMedia: (asked: { audio?: unknown; video?: unknown } = {}) =>
      openMicrophone(audio, asked),
  };
}
