/**
 * A live call from a seed, as the session client alone or as a whole call screen has it: presses
 * at any time, a relay that says anything, and a device that grants late or not at all.
 *
 * @module
 */

import type {
  Act,
  CallSetup,
  Device,
  LiveScenario,
  LiveSetup,
  LiveStep,
  RelayStep,
  WaitKind,
} from './format.ts';
import { gateOf, liveEvents } from './random-lines.ts';
import { base64, type Json, type JsonObject, type Pick } from './random-pick.ts';

const CHECKPOINT: Json = {
  type: 'provider_checkpoint',
  providerState: {
    protocol: 'external',
    provider: 'company',
    version: 1,
    apiId: 'model',
    compatibilityKey: 'deployment',
    coveredHistoryLength: 0,
    coveredHistoryHash: '4f53cda18c2baa0c0354bb5f9a3ecbe5ed12ab4d8e11ba873c2f11161202b945',
    data: { liveHandle: 'handle-1' },
  },
};

const REFUSALS = ['NotAllowedError', 'NetworkError', 'AbortError', 'Offline'];

type Grant = NonNullable<Device['microphone']>;

const grant = (pick: Pick): Grant =>
  pick.weighted<Grant>([
    [4, () => 'now'],
    [4, () => 'waits'],
    [1, () => ({ refused: pick.of(REFUSALS) })],
  ]);

function pageTools(pick: Pick): NonNullable<LiveSetup['pageTools']> {
  const after = (): 'told' | 'disconnect' | 'throws' => pick.of(['told', 'disconnect', 'throws']);
  return {
    show_page: pick.of<NonNullable<LiveSetup['pageTools']>[string]>([
      { output: { shown: true }, afterDelivered: after(), afterHeard: after() },
      { output: { shown: true } },
      { failed: 'No page.' },
      { throws: 'It threw.' },
      {},
    ]),
  };
}

function shared(pick: Pick): Omit<LiveSetup, 'profile' | 'openMessage' | 'relayUrl' | 'onGate'> {
  return {
    pageTools: pageTools(pick),
    ...(pick.chance(0.5)
      ? { reconnectDelaysMs: pick.of([[], [0], [100], [100, 200], [1, 1, 1, 1]]) }
      : {}),
    ...(pick.chance(0.3) ? { connectTimeoutMs: pick.of([1, 500, 5000]) } : {}),
    ...(pick.chance(0.4) ? { resumeOnEnded: pick.chance(0.7) } : {}),
    ...(pick.chance(0.3) ? { onHostMessage: pick.of(['disconnect', false] as const) } : {}),
    ...(pick.chance(0.2) ? { context: { page: pick.text() } } : {}),
  };
}

/** Whole messages of the relay for one stretch of a call. */
function relayMessages(pick: Pick, call: number): Json[] {
  const messages: Json[] = [];
  if (pick.chance(0.85)) {
    const ready: JsonObject = { type: 'ready' };
    if (pick.chance(0.5)) ready.startsToolCalls = 'relay';
    if (pick.chance(0.3)) ready.sessionId = 'session-1';
    messages.push(ready);
  }
  let events = liveEvents(pick, call);
  if (pick.chance(0.4)) events.splice(pick.int(0, events.length), 0, CHECKPOINT);
  if (pick.chance(0.6)) events = pick.disturb(events);
  while (events.length > 0) {
    const some = events.splice(0, pick.int(1, 4));
    messages.push({ type: 'events', events: some });
  }
  const status = (): Json => {
    const callId = `call-${call * 10 + pick.int(1, 5)}`;
    const about = { type: 'executeToolResult', callId, operationId: callId.replace('call', 'op') };
    return pick.of<Json>([
      { ...about, status: 'dispatched', grantId: 'grant-1', arguments: { q: 1 } },
      { ...about, status: 'gated', gate: gateOf(pick, 'lookup') },
      { ...about, status: 'settled' },
      { ...about, status: 'refused', body: { error: 'No.', errorKind: 'unavailable' } },
    ]);
  };
  const extra = (message: () => Json, of: number) => {
    if (pick.chance(of)) messages.splice(pick.int(0, messages.length), 0, message());
  };
  extra(status, 0.4);
  extra(status, 0.3);
  extra(() => ({ type: 'host', message: { kind: 'hang_up' } }), 0.1);
  extra(() => ({ type: 'error', error: 'It broke.', errorKind: 'unavailable' }), 0.12);
  extra(() => ({ type: 'presence', who: pick.junk() }), 0.1);
  extra(() => pick.junk(), 0.1);
  return pick.chance(0.5) ? pick.disturb(messages) : messages;
}

const said = (pick: Pick, messages: Json[]): RelayStep =>
  pick.weighted<RelayStep>([
    [12, () => ({ relay: { says: messages } })],
    [1, () => ({ relay: { text: pick.rawLine(messages[0] ?? null) } })],
    [1, () => ({ relay: { text: pick.of(['', '{not json', 'null', '[]', '"ready"']) } })],
    [1, () => ({ relay: { bytes: base64([123, 34, pick.int(0, 255), 255]) } })],
  ]);

function randomDevice(pick: Pick): Device {
  return {
    socket: pick.of(['given', 'given', 'default', 'waits']),
    audio: {
      state: pick.of(['running', 'suspended']),
      sampleRate: pick.of([48_000, 44_100, 16_000]),
      resume: pick.of(['now', 'now', 'waits', 'refused']),
    },
    microphone: grant(pick),
    camera: grant(pick),
    flip: grant(pick),
  };
}

function randomCall(pick: Pick, video: boolean): CallSetup {
  const call: CallSetup = {
    ...shared(pick),
    iface: video ? 'liveVideo' : pick.of(['liveText', 'liveVoice', 'liveSpoken']),
  };
  if (video) call.video = { frameIntervalMs: pick.of([100, 1000]) };
  if (pick.chance(0.4)) {
    call.connection = pick.of<NonNullable<CallSetup['connection']>>([
      { waits: true },
      { waits: true, relayUrl: 'wss://relay.example/live' },
      { fails: 'Offline' },
      {},
    ]);
  }
  if (pick.chance(0.4)) call.onSnapshot = true;
  if (pick.chance(0.4)) call.finishedStepHoldMs = pick.of([0, 100, 5000]);
  return call;
}

function randomClient(pick: Pick): LiveSetup {
  const live: LiveSetup = { ...shared(pick), profile: 'liveVoice' };
  if (pick.chance(0.3)) live.voiceIngress = pick.chance(0.5);
  if (pick.chance(0.2)) live.onGate = false;
  if (pick.chance(0.2)) live.relayUrl = 'wss://relay.example/live';
  return live;
}

/** What the device and the app are asked for and give later. */
function waitsOf(device: Device, call: CallSetup | undefined, video: boolean): WaitKind[] {
  return [
    'gate',
    'page',
    'gate',
    'page',
    ...(device.socket === 'waits' ? (['socket', 'socket'] as const) : []),
    ...(device.audio?.resume === 'waits' ? (['resume'] as const) : []),
    ...(device.microphone === 'waits' ? (['microphone', 'microphone'] as const) : []),
    ...(device.camera === 'waits' && video ? (['camera'] as const) : []),
    ...(device.flip === 'waits' && video ? (['flip'] as const) : []),
    ...(call?.connection?.waits ? (['connection', 'connection'] as const) : []),
  ];
}

function randomSettle(pick: Pick, waits: readonly WaitKind[]): LiveStep {
  const kind = pick.of(waits);
  if (pick.chance(0.2)) return { settle: kind, fail: pick.of(REFUSALS) };
  if (kind === 'gate') {
    return { settle: kind, value: { decision: pick.of(['approve', 'deny']) } };
  }
  if (kind === 'page') return { settle: kind, value: { output: pick.junk(1) } };
  return { settle: kind };
}

/** What a person presses, each with a name of its own. */
class Presses {
  #acts = 0;
  readonly #pick: Pick;
  readonly #whole: boolean;
  readonly #video: boolean;

  constructor(pick: Pick, { whole, video }: { whole: boolean; video: boolean }) {
    this.#pick = pick;
    this.#whole = whole;
    this.#video = video;
  }

  act(done: Act): Act {
    this.#acts++;
    return { ...done, as: `a${this.#acts}` };
  }

  start(): Act {
    if (!this.#whole) return this.act({ do: 'connect' });
    const args = this.#video ? [{ video: this.#pick.chance(0.7) }] : [];
    return this.act({ do: 'start', args });
  }

  #leave(): Act {
    return this.act({ do: this.#whole ? this.#pick.of(['end', 'end', 'close']) : 'disconnect' });
  }

  #onScreen(): [number, () => Act][] {
    const pick = this.#pick;
    const often = this.#video ? 3 : 0.3;
    return [
      [3, () => this.act({ do: 'restart' })],
      [3, () => this.act({ do: 'toggleMic' })],
      [often, () => this.act({ do: 'toggleVideo' })],
      [often, () => this.act({ do: 'flipCamera' })],
      [1, () => this.act({ do: 'snapshot' })],
      [1, () => this.act({ do: 'grabFrame' })],
      [2, () => this.act({ do: 'setTextDraft', args: [pick.text()] })],
      [2, () => this.act({ do: 'sendText', args: pick.chance(0.5) ? [] : [pick.text()] })],
      [3, () => this.act({ do: 'resolveGate', args: [{ action: pick.of(['approve', 'deny']) }] })],
      [1, () => this.act({ do: 'update', args: [{ finishedStepHoldMs: 10 }] })],
    ];
  }

  #onClient(): [number, () => Act][] {
    const pick = this.#pick;
    return [
      [3, () => this.act({ do: 'toggleMute' })],
      [2, () => this.act({ do: 'setContext', args: [{ page: pick.text() }] })],
      [3, () => this.act({ do: 'sendText', args: [pick.text()] })],
      [1, () => this.act({ do: 'sendVideo', args: ['AAAA'] })],
      [2, () => this.act({ do: 'cancelPlayback' })],
      [1, () => this.act({ do: 'setOptions', args: [{ tone: 'dry' }] })],
    ];
  }

  press(): Act {
    return this.#pick.weighted<Act>([
      [3, () => this.start()],
      [2, () => this.#leave()],
      ...(this.#whole ? this.#onScreen() : this.#onClient()),
    ]);
  }
}

/** The relay of a call: it opens, says what it has to in pieces, and closes at any time. */
class Relay {
  #call = 0;
  /** What it has yet to say on the open socket. */
  #coming: Json[] = [];
  readonly #pick: Pick;

  constructor(pick: Pick) {
    this.#pick = pick;
  }

  opens(): RelayStep {
    this.#call++;
    this.#coming = relayMessages(this.#pick, this.#call);
    return { relay: 'opens' };
  }

  #closes(): RelayStep {
    const code = this.#pick.of([1000, 1001, 1006, 1011, 1012, 4000]);
    return { relay: { closes: { code, clean: this.#pick.chance(0.5) } } };
  }

  step(): RelayStep {
    const pick = this.#pick;
    const more = this.#coming.length > 0;
    return pick.weighted<RelayStep>([
      [more ? 12 : 1, () => said(pick, this.#coming.splice(0, pick.int(1, 3)))],
      [more ? 0.5 : 2, () => this.opens()],
      [1.5, () => this.#closes()],
      [0.7, () => ({ relay: 'breaks' })],
    ]);
  }
}

function together(pick: Pick, relay: Relay, presses: Presses): LiveStep {
  // What the relay did came before the press, so that a press that opens a socket has none of it.
  const first = pick.chance(0.5) ? [relay.step()] : [];
  const pressed = Array.from({ length: pick.int(1, 3) }, () => presses.press());
  if (!pick.chance(0.2)) return { together: [...first, ...pressed] };
  const prepared = presses.act({ do: 'prepareLiveAudio' });
  return { together: [...first, prepared, presses.start(), ...pressed] };
}

export function randomLive(pick: Pick, name: string): LiveScenario {
  const whole = pick.chance(0.55);
  const video = whole && pick.chance(0.5);
  const device = randomDevice(pick);
  const setup: Partial<LiveScenario> = whole
    ? { call: randomCall(pick, video) }
    : { live: randomClient(pick) };
  const waits = waitsOf(device, setup.call, video);
  const presses = new Presses(pick, { whole, video });
  const relay = new Relay(pick);

  const steps: LiveStep[] = [presses.start()];
  if (pick.chance(0.7)) {
    for (const kind of ['connection', 'socket', 'microphone', 'camera'] as const) {
      if (waits.includes(kind) && pick.chance(0.8)) steps.push({ settle: kind });
    }
    steps.push(relay.opens());
  }
  for (let left = pick.int(4, 24); left > 0; left--) {
    steps.push(
      pick.weighted<LiveStep>([
        [10, () => relay.step()],
        [5, () => presses.press()],
        [2, () => together(pick, relay, presses)],
        [4, () => randomSettle(pick, waits)],
        [
          2,
          () => ({
            microphone: {
              level: pick.of([0, 0.1, 0.9, 1]),
              samples: pick.of([1, 128, 2048, 4096]),
            },
          }),
        ],
        [video ? 2 : 0, () => ({ camera: { data: 'AAAA', mimeType: 'image/jpeg' } })],
        [3, () => ({ clock: pick.of([1, 100, 300, 1000, 5000]) })],
      ]),
    );
  }

  // The person leaves; what the device and the app still had to give comes after that.
  steps.push({ do: whole ? pick.of(['end', 'close']) : 'disconnect', as: 'left' });
  for (const kind of new Set(waits)) steps.push({ settle: kind }, { settle: kind });
  steps.push({ clock: 10_000 });
  return { name, ...setup, device, steps };
}
