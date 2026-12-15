/**
 * Taking photos and videos on another device, such as a phone, so each lands attached in this
 * composer. The profile turns it on (`inputs.attachments.anotherDevice`); the page's host carries
 * it, through the two contracts here: `AnotherDeviceCaptureHost` for the composer that shows the
 * code, and `AnotherDeviceSendHost` for the page the other device opens.
 *
 * One code pairs one device, once, and only after the person says yes in the composer. The pair
 * then stays open for several shots, until either side ends it or the host's limits do.
 *
 * Theorem owns the flow: the code the composer shows, the yes, reading where the session stands,
 * taking each shot as it arrives and staging it as a picked file, and ending the session when the
 * composer stops. The host owns the session itself: who may start one, the address the code holds,
 * the credentials, its limits, and where a shot waits.
 *
 * @module
 */

/** Why a session is over. */
export type AnotherDeviceEndReason =
  /** No device opened the code before it stopped working. */
  | 'expired'
  /** A newer code replaced it. */
  | 'replaced'
  /** The person said the device that opened the code was not theirs. */
  | 'declined'
  /** No shot came for the host's idle limit. */
  | 'idle'
  /** The session reached the host's total limit. */
  | 'time_up'
  /** The other device ended it. */
  | 'ended_there'
  /** The host closed it, such as when this composer stopped checking in. */
  | 'closed';

/** Where a session stands, as the host reads it. */
export type AnotherDeviceSession =
  /** The code is shown; no device has opened it. */
  | { state: 'waiting' }
  /** A device opened the code and waits for the person's yes; `device` names it, as "iPhone · Safari". */
  | { state: 'asking'; device: string }
  /** The device can send. `shots` are the ids of the shots waiting to be taken, oldest first. */
  | { state: 'connected'; device: string; shots: readonly string[] }
  /**
   * The session is over. `shots` are those that arrived before it ended and wait to be taken, so
   * a device that disconnects the moment it sends loses nothing.
   */
  | { state: 'ended'; reason: AnotherDeviceEndReason; shots: readonly string[] };

/** A started session: its id, the address its code holds, and when the code stops working. */
export type AnotherDeviceSessionStart = {
  id: string;
  address: string;
  expiresAt: number;
};

/**
 * A start the host refused: this person made as many codes as it allows for now. `retryAt` is
 * when one may be made again, in epoch milliseconds.
 */
export type AnotherDeviceStartRefused = { refused: 'too_many_codes'; retryAt: number };

/**
 * The host's half of the composer's side. One session is open at a time: `start` again ends the
 * one before. invariant: each `read` is also the host's sign that this composer is still open, so
 * a host can close a session nobody checks in on.
 */
export interface AnotherDeviceCaptureHost {
  /** Starts a session for this composer, or says why it may not now. */
  start(signal: AbortSignal): Promise<AnotherDeviceSessionStart | AnotherDeviceStartRefused>;
  /** Where the session stands now. */
  read(id: string, signal: AbortSignal): Promise<AnotherDeviceSession>;
  /** The person's answer to the device that opened the code: connect it, or end the session. */
  answer(id: string, connect: boolean, signal: AbortSignal): Promise<void>;
  /** A shot that arrived. The host drops its copy as it answers, so a shot is taken once. */
  take(id: string, shot: string, signal: AbortSignal): Promise<File>;
  /** Ends the session: the composer stopped. It must not wait for an answer. */
  end(id: string): void;
}

/** What the composer shows while a session runs. */
export type AnotherDeviceCaptureView =
  | { phase: 'starting' }
  /** The code is shown, waiting for a device to open it. */
  | { phase: 'showing'; address: string; expiresAt: number }
  /** A device opened the code; the person connects it or turns it away. */
  | { phase: 'asking'; device: string }
  /** The device can send; `received` counts the shots staged so far. */
  | { phase: 'connected'; device: string; received: number }
  | { phase: 'ended'; reason: AnotherDeviceEndReason; received: number }
  /** The host made no code: too many for now, until `retryAt`. */
  | { phase: 'refused'; retryAt: number }
  /** The host could not be reached. */
  | { phase: 'failed' };

/**
 * How often the composer reads the session. Each read is also its check-in, and is how soon a
 * shot shows after the other device sends it. why: three seconds keeps a shot's arrival within
 * seconds while a 30-minute session makes 600 reads, not 1,200, against a host's request limits.
 */
export const ANOTHER_DEVICE_READ_EVERY_MS = 3000;

/**
 * Reads that may fail in a row before the composer gives up: about twelve seconds at the usual pace,
 * long enough to ride out a dropped request and short enough that the person is told.
 */
const READ_FAILURES_TOLERATED = 4;

export type StartAnotherDeviceCaptureArgs = {
  host: AnotherDeviceCaptureHost;
  /** Called with each new view. */
  onView: (view: AnotherDeviceCaptureView) => void;
  /** Called with each shot taken; the caller stages it as a picked file. */
  onFile: (file: File) => void;
  /** Stops the run and ends the session: the composer stopped. */
  signal: AbortSignal;
  readEveryMs?: number;
  /** Waits `ms`, or rejects when `signal` aborts. Tests pass their own clock. */
  sleep?: (ms: number, signal: AbortSignal) => Promise<void>;
};

/** A running session: the person's answer to the device that asks, and the run's end. */
export type AnotherDeviceCaptureRun = {
  /** Connects the device that opened the code. Does nothing unless one is asking. */
  connect: () => void;
  /** Turns the device away; the session ends as `declined`. Does nothing unless one is asking. */
  decline: () => void;
  /** Settles once the session is over, told through `onView`. It never rejects. */
  done: Promise<void>;
};

function abortableSleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Two views show the same thing; a read every few seconds redraws only on a change. */
function sameView(a: AnotherDeviceCaptureView | null, b: AnotherDeviceCaptureView): boolean {
  return a !== null && JSON.stringify(a) === JSON.stringify(b);
}

/**
 * One session, from its code to its end. Aborting `signal` ends the session with the host and
 * settles quietly. invariant: every session it starts is ended, by the host or by `end`.
 */
export function startAnotherDeviceCapture(
  args: StartAnotherDeviceCaptureArgs,
): AnotherDeviceCaptureRun {
  const { host, signal, onFile } = args;
  const sleep = args.sleep ?? abortableSleep;
  const readEveryMs = args.readEveryMs ?? ANOTHER_DEVICE_READ_EVERY_MS;
  let started: AnotherDeviceSessionStart | null = null;
  let asking = false;
  let shown: AnotherDeviceCaptureView | null = null;
  const show = (view: AnotherDeviceCaptureView) => {
    if (sameView(shown, view)) return;
    shown = view;
    args.onView(view);
  };

  const answer = (connect: boolean) => {
    if (started === null || !asking) return;
    asking = false;
    // why: The next read shows what the answer did; a failed answer leaves the device asking,
    // and the person can answer again.
    host.answer(started.id, connect, signal).catch(() => {
      asking = true;
    });
  };

  async function takeShots(id: string, shots: readonly string[], taken: Set<string>) {
    for (const shot of shots) {
      if (taken.has(shot)) continue;
      const file = await host.take(id, shot, signal);
      taken.add(shot);
      onFile(file);
    }
  }

  async function run(): Promise<void> {
    let ended = false;
    try {
      show({ phase: 'starting' });
      const answer = await host.start(signal);
      if ('refused' in answer) {
        show({ phase: 'refused', retryAt: answer.retryAt });
        return;
      }
      started = answer;
      const { id } = started;
      show({
        phase: 'showing',
        address: started.address,
        expiresAt: started.expiresAt,
      });
      const taken = new Set<string>();
      let failures = 0;
      for (;;) {
        let session: AnotherDeviceSession;
        try {
          session = await host.read(id, signal);
          // why: A shot the host could not hand over stays listed, and is taken on a later read.
          if (session.state === 'connected' || session.state === 'ended') {
            await takeShots(id, session.shots, taken);
          }
          failures = 0;
        } catch (error) {
          if (signal.aborted) throw error;
          // why: A read or a take can drop like any request; only failures in a row end the run.
          failures += 1;
          if (failures >= READ_FAILURES_TOLERATED) {
            show({ phase: 'failed' });
            return;
          }
          await sleep(readEveryMs, signal);
          continue;
        }
        asking = session.state === 'asking';
        if (session.state === 'ended') {
          ended = true;
          show({
            phase: 'ended',
            reason: session.reason,
            received: taken.size,
          });
          return;
        }
        if (session.state === 'asking') {
          show({ phase: 'asking', device: session.device });
        }
        if (session.state === 'connected') {
          show({
            phase: 'connected',
            device: session.device,
            received: taken.size,
          });
        }
        await sleep(readEveryMs, signal);
      }
    } catch {
      // why: An abort is the composer stopping; anything else is a host that could not answer,
      // which the person is told about. Either way the session is ended below.
      if (!signal.aborted) show({ phase: 'failed' });
    } finally {
      if (started !== null && !ended) host.end(started.id);
    }
  }

  return {
    connect: () => answer(true),
    decline: () => answer(false),
    done: run(),
  };
}

/** The file types the other device may send: the profile's photos and videos, nothing else. */
export function anotherDeviceAccept(accept: readonly string[]): string[] {
  return accept.filter((mime) => mime.startsWith('image/') || mime.startsWith('video/'));
}

/** Where the session stands, as the other device's page reads it. */
export type AnotherDeviceSendState =
  /** Waiting for the person's yes on the composer's side. */
  | { state: 'asking' }
  /** It may send: photos and videos of these types. */
  | { state: 'connected'; accept: readonly string[] }
  /**
   * It can send nothing: another device opened this code first (`used`), the host refused
   * more tries from this device's network for now (`too_many_tries`), or the session is over
   * (`ended`).
   */
  | { state: 'closed'; reason: 'used' | 'too_many_tries' | 'ended' };

/** Why a shot was not taken. */
export type AnotherDeviceSendRefusal =
  /** Bigger than the profile takes for its type. */
  | 'too_large'
  /** A video longer than the host takes. */
  | 'too_long'
  /** Not a photo or video the profile takes, judged by its contents. */
  | 'not_accepted'
  /** The session took as many shots as it takes. */
  | 'too_many'
  /** The session is over. */
  | 'ended'
  /** Sent faster than the host takes; the same shot may be sent again in a moment. */
  | 'too_fast'
  | 'failed';

export type AnotherDeviceSent =
  | { ok: true }
  | {
      ok: false;
      reason: AnotherDeviceSendRefusal;
    };

/**
 * The host's half of the other device's page. The page holds nothing but the credential its
 * address gave it, and reads nothing of the person's: it opens once, waits for the yes, then
 * sends shots until the session ends.
 */
export interface AnotherDeviceSendHost {
  /** Opens the session; a second device that opens the same code is refused as `used`. */
  open(signal: AbortSignal): Promise<AnotherDeviceSendState>;
  /** Where the session stands now. */
  read(signal: AbortSignal): Promise<AnotherDeviceSendState>;
  /** Sends one shot; `onProgress` hears the share sent, from 0 to 1. */
  send(
    file: File,
    onProgress: (fraction: number) => void,
    signal: AbortSignal,
  ): Promise<AnotherDeviceSent>;
  /** Ends the session from this side. It must not wait for an answer. */
  end(): void;
}
