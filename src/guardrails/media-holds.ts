/** What let a held media chunk go. */
type MediaRelease =
  /** Its own provider message carried transcript, so nothing held it. */
  | 'same_message'
  /** A later transcript chunk covered it and the scan cleared it. */
  | 'transcript'
  /** A non-media event (a tool call, a turn signal) flushed the scan. */
  | 'turn_event'
  /** The model finished speaking, so the audio after its last transcript went. */
  | 'generation_complete'
  /** The response's final verdict released it. */
  | 'finalize'
  /** It was dropped: the cycle was cut off, or its audio ran past its transcript. */
  | 'dropped'
  /** The profile plays speech as it arrives (`guardrails.speech`), so nothing held it. */
  | 'arrival';

/** How long the live gate held one response's media, measured from when the gate read each chunk. */
interface MediaHolds {
  /** Media chunks the gate read. */
  chunks: number;
  /** Of those, chunks read before any transcript of their own message, so held for one. */
  untranscribed: number;
  totalMs: number;
  maxMs: number;
  /** Holds of at least `LONG_HOLD_MS`, as `{ms}:{release}`, in release order, at most `LONG_HOLDS_KEPT`. */
  long: string[];
  /** The longest time between two media chunks reaching the gate. */
  maxArrivalGapMs: number;
}

/** Times media through the gate: when each chunk arrived and what released it. */
interface MediaHoldClock {
  /** A media chunk reached the gate; returns its arrival time. */
  arrive(transcribed: boolean): number;
  /** A chunk that arrived at `arrivedAt` left the gate. */
  release(arrivedAt: number, cause: MediaRelease): void;
  /** What the clock measured since the last take, or `undefined` when no media arrived. */
  take(): MediaHolds | undefined;
}

const LONG_HOLD_MS = 150;
const LONG_HOLDS_KEPT = 32;

function emptyHolds(): MediaHolds {
  return { chunks: 0, untranscribed: 0, totalMs: 0, maxMs: 0, long: [], maxArrivalGapMs: 0 };
}

function createMediaHoldClock(now: () => number = () => performance.now()): MediaHoldClock {
  let holds = emptyHolds();
  let lastArrival: number | undefined;
  return {
    arrive(transcribed) {
      const at = now();
      holds.chunks += 1;
      if (!transcribed) holds.untranscribed += 1;
      if (lastArrival !== undefined) {
        holds.maxArrivalGapMs = Math.max(holds.maxArrivalGapMs, at - lastArrival);
      }
      lastArrival = at;
      return at;
    },
    release(arrivedAt, cause) {
      const ms = now() - arrivedAt;
      holds.totalMs += ms;
      holds.maxMs = Math.max(holds.maxMs, ms);
      if (ms >= LONG_HOLD_MS && holds.long.length < LONG_HOLDS_KEPT) {
        holds.long.push(`${Math.round(ms)}:${cause}`);
      }
    },
    take() {
      const taken = holds;
      holds = emptyHolds();
      lastArrival = undefined;
      return taken.chunks === 0 ? undefined : taken;
    },
  };
}

export type { MediaHoldClock, MediaHolds, MediaRelease };
export { createMediaHoldClock };
