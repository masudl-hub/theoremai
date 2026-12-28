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

export function randomLive(pick: Pick, name: string): LiveScenario {
  const whole = pick.chance(0.55);
  const video = whole && pick.chance(0.5);
  const device: Device = {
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
  const waits: WaitKind[] = ['gate', 'page', 'gate', 'page'];
  if (device.socket === 'waits') waits.push('socket', 'socket');
  if (device.audio?.resume === 'waits') waits.push('resume');
  if (device.microphone === 'waits') waits.push('microphone', 'microphone');
  if (device.camera === 'waits' && video) waits.push('camera');
  if (device.flip === 'waits' && video) waits.push('flip');

  const setup: Partial<LiveScenario> = {};
  if (whole) {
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
      if (call.connection.waits) waits.push('connection', 'connection');
    }
    if (pick.chance(0.4)) call.onSnapshot = true;
    if (pick.chance(0.4)) call.finishedStepHoldMs = pick.of([0, 100, 5000]);
    setup.call = call;
  } else {
    const live: LiveSetup = { ...shared(pick), profile: 'liveVoice' };
    if (pick.chance(0.3)) live.voiceIngress = pick.chance(0.5);
    if (pick.chance(0.2)) live.onGate = false;
    if (pick.chance(0.2)) live.relayUrl = 'wss://relay.example/live';
    setup.live = live;
  }

  let acts = 0;
  const act = (done: Act): Act => {
    acts++;
    return { ...done, as: `a${acts}` };
  };
  const start = (): Act =>
    act(
      whole ? { do: 'start', args: video ? [{ video: pick.chance(0.7) }] : [] } : { do: 'connect' },
    );
  const leave = (): Act => act({ do: whole ? pick.of(['end', 'end', 'close']) : 'disconnect' });
  const press = (): Act =>
    pick.weighted<Act>([
      [3, start],
      [2, leave],
      ...(whole
        ? ([
            [3, () => act({ do: 'restart' })],
            [3, () => act({ do: 'toggleMic' })],
            [video ? 3 : 0.3, () => act({ do: 'toggleVideo' })],
            [video ? 3 : 0.3, () => act({ do: 'flipCamera' })],
            [1, () => act({ do: 'snapshot' })],
            [1, () => act({ do: 'grabFrame' })],
            [2, () => act({ do: 'setTextDraft', args: [pick.text()] })],
            [2, () => act({ do: 'sendText', args: pick.chance(0.5) ? [] : [pick.text()] })],
            [3, () => act({ do: 'resolveGate', args: [{ action: pick.of(['approve', 'deny']) }] })],
            [1, () => act({ do: 'update', args: [{ finishedStepHoldMs: 10 }] })],
          ] as const)
        : ([
            [3, () => act({ do: 'toggleMute' })],
            [2, () => act({ do: 'setContext', args: [{ page: pick.text() }] })],
            [3, () => act({ do: 'sendText', args: [pick.text()] })],
            [1, () => act({ do: 'sendVideo', args: ['AAAA'] })],
            [2, () => act({ do: 'cancelPlayback' })],
            [1, () => act({ do: 'setOptions', args: [{ tone: 'dry' }] })],
          ] as const)),
    ]);
  const settle = (): LiveStep => {
    const kind = pick.of(waits);
    if (pick.chance(0.2)) return { settle: kind, fail: pick.of(REFUSALS) };
    if (kind === 'gate') {
      return { settle: kind, value: { decision: pick.of(['approve', 'deny']) } };
    }
    if (kind === 'page') return { settle: kind, value: { output: pick.junk(1) } };
    return { settle: kind };
  };

  const steps: LiveStep[] = [];
  let call = 0;
  /** What the relay has yet to say on the open socket. */
  let coming: Json[] = [];
  const relay = (): RelayStep =>
    pick.weighted<RelayStep>([
      [coming.length > 0 ? 12 : 1, () => said(pick, coming.splice(0, pick.int(1, 3)))],
      [
        coming.length > 0 ? 0.5 : 2,
        () => {
          call++;
          coming = relayMessages(pick, call);
          return { relay: 'opens' };
        },
      ],
      [
        1.5,
        () => ({
          relay: {
            closes: {
              code: pick.of([1000, 1001, 1006, 1011, 1012, 4000]),
              clean: pick.chance(0.5),
            },
          },
        }),
      ],
      [0.7, () => ({ relay: 'breaks' })],
    ]);
  const together = (): LiveStep => {
    // What the relay did came before the press, so that a press that opens a socket has none of it.
    const first = pick.chance(0.5) ? [relay()] : [];
    const pressed = Array.from({ length: pick.int(1, 3) }, press);
    if (pick.chance(0.2)) {
      return {
        together: [...first, act({ do: 'prepareLiveAudio' }), start(), ...pressed],
      };
    }
    return { together: [...first, ...pressed] };
  };

  steps.push(start());
  if (pick.chance(0.7)) {
    for (const kind of ['connection', 'socket', 'microphone', 'camera'] as const) {
      if (waits.includes(kind) && pick.chance(0.8)) steps.push({ settle: kind });
    }
    call++;
    coming = relayMessages(pick, call);
    steps.push({ relay: 'opens' });
  }
  for (let left = pick.int(4, 24); left > 0; left--) {
    steps.push(
      pick.weighted<LiveStep>([
        [10, relay],
        [5, press],
        [2, together],
        [4, settle],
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
