// why: This is browser code; a Deno program that reaches it through `@theoremjs/web/client` checks it with the DOM.
/// <reference lib="dom" />
import { TheoremError, TIMER_MAX_MS } from '@theoremjs/agents';

/**
 * How the live client records the microphone and plays the model's voice. Each field left out
 * keeps Theorem's value.
 */
export type LiveAudioOptions = {
  /**
   * The microphone track the client asks the browser for. Default: one channel, with
   * `echoCancellation`, `noiseSuppression` and `autoGainControl` on.
   */
  microphone?: MediaTrackConstraints;
  /**
   * While the model's voice plays, a microphone frame quieter than this RMS (0 to 1) is not
   * sent, so speaker bleed does not interrupt the model. `0` sends every frame. Default `0.05`,
   * for a browser. A native iPhone app uses `IPHONE_BARGE_IN_RMS`.
   */
  bargeInRms?: number;
  /** The sample rate, in Hz, of the 16-bit PCM the client sends. Default `16000`. */
  inputSampleRate?: number;
  /** The sample rate, in Hz, of raw 16-bit PCM model audio (not WAV). Default `24000`. */
  outputSampleRate?: number;
};

/**
 * How a live call behaves, for the host to set. Each field left out keeps Theorem's behaviour.
 * The client reads them when it is made.
 */
export type LiveClientTuning = {
  /**
   * How long the client waits before each try at taking a dropped call up again, in
   * milliseconds. After the last try the call fails. `[]` never tries again. Default
   * `[500, 1000, 2000, 4000, 8000]`.
   */
  reconnectDelaysMs?: readonly number[];
  /** How long a connect may take before it fails as `timeout`, in milliseconds. Default `20000`. */
  connectTimeoutMs?: number;
  /**
   * When the provider ends the session (its time limit) and gave a resumption handle: `true`
   * takes the call up again as a drop is; `false` ends the call and calls `onSessionEnded`.
   * Default `true`.
   */
  resumeOnEnded?: boolean;
  audio?: LiveAudioOptions;
};

const DEFAULT_RECONNECT_DELAYS_MS: readonly number[] = [500, 1000, 2000, 4000, 8000];
const DEFAULT_CONNECT_TIMEOUT_MS = 20_000;
const DEFAULT_BARGE_IN_RMS = 0.05;

// probed 2026-12-28: an iPhone sent no echo at 0.05, but only 11 of about 60 frames of a person
// talking over the voice, at 0.076; a quiet room read under 0.001.
/**
 * `bargeInRms` for an iPhone app that records through the system's voice processing, which takes
 * the model's own voice out of the microphone.
 */
export const IPHONE_BARGE_IN_RMS = 0.02;
const DEFAULT_INPUT_SAMPLE_RATE = 16_000;
const DEFAULT_OUTPUT_SAMPLE_RATE = 24_000;
const DEFAULT_MICROPHONE: MediaTrackConstraints = {
  channelCount: 1,
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
};

function refuse(field: string, value: unknown): never {
  throw new TheoremError(
    'config',
    `live client ${field} is not valid: ${JSON.stringify(value)}`, // labels-exempt: builder config error at setup; no user sees it
  );
}

/** A number of milliseconds a timer can hold, or a `config` error that names the field. */
function checkTimerMs(field: string, value: number, allowZero: boolean): number {
  if (!Number.isSafeInteger(value) || value < (allowZero ? 0 : 1) || value > TIMER_MAX_MS)
    refuse(field, value);
  return value;
}

/** Theorem's values for each field the host left out; a value that cannot work is a `config` error. */
export function resolveLiveTuning(tuning: LiveClientTuning) {
  const audio = tuning.audio ?? {};
  const bargeInRms = audio.bargeInRms ?? DEFAULT_BARGE_IN_RMS;
  if (!Number.isFinite(bargeInRms) || bargeInRms < 0 || bargeInRms > 1)
    refuse('audio.bargeInRms', bargeInRms);
  for (const field of ['inputSampleRate', 'outputSampleRate'] as const) {
    const rate = audio[field];
    if (rate !== undefined && (!Number.isFinite(rate) || rate <= 0)) refuse(`audio.${field}`, rate);
  }
  return {
    reconnectDelaysMs: (tuning.reconnectDelaysMs ?? DEFAULT_RECONNECT_DELAYS_MS).map((ms) =>
      checkTimerMs('reconnectDelaysMs', ms, true),
    ),
    connectTimeoutMs: checkTimerMs(
      'connectTimeoutMs',
      tuning.connectTimeoutMs ?? DEFAULT_CONNECT_TIMEOUT_MS,
      false,
    ),
    resumeOnEnded: tuning.resumeOnEnded ?? true,
    microphone: audio.microphone ?? DEFAULT_MICROPHONE,
    bargeInRms,
    inputSampleRate: audio.inputSampleRate ?? DEFAULT_INPUT_SAMPLE_RATE,
    outputSampleRate: audio.outputSampleRate ?? DEFAULT_OUTPUT_SAMPLE_RATE,
  };
}

export type ResolvedLiveTuning = ReturnType<typeof resolveLiveTuning>;
