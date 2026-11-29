/// <reference lib="dom" />
import { defaultKernelScope, type LiveProfile } from '../../mod.ts';
import { clientProfileInterface } from '../../src/interface/mod.ts';
import { installDom, loadReact } from '../fixtures/react-page.ts';

/**
 * Calls run through `useLiveCall` and ended in each way a page ends one. Prints, as JSON, the
 * ends each host's `onCallEnded` got, and how many sockets each call opened.
 */

const PROFILE: LiveProfile = {
  type: 'live',
  id: 'live-call-end',
  identity: { handle: 'helper' },
  models: { stub: { protocol: 'geminiLive', provider: 'gemini', apiId: 'stub' } },
  defaultModel: 'stub',
  live: { voice: 'Aoede', ingress: { text: true, audio: false, video: false } },
  tools: { allow: [] },
};
const iface = clientProfileInterface(PROFILE, defaultKernelScope.tools);

installDom();
/** Each audio output the page opened, and how often it was asked to play. */
const opened: Array<{ state: string; resumes: number; closes: number }> = [];
/** When set, the browser refuses to open audio, as one with no audio output does. */
let refuseAudio = false;
Object.assign(globalThis, {
  AudioContext: class {
    state = 'suspended';
    resumes = 0;
    constructor() {
      if (refuseAudio) throw new Error('no audio output');
      opened.push(this);
    }
    resume() {
      this.resumes += 1;
      this.state = 'running';
      return Promise.resolve();
    }
    closes = 0;
    close() {
      this.closes += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
  },
  location: { protocol: 'https:', host: 'app.test' },
});
const { React, createRoot } = await loadReact();
const { useLiveCall } = await import('../../react/src/components/live/use-live-call.ts');
const { prepareLiveAudio } = await import('../../web/src/client/live-client.ts');
const { act, createElement } = React;

type End = { cause: string };
type Call = {
  startCall: (options: { video: boolean; audio?: AudioContext }) => void;
  handleEnd: () => void;
  handleRestart: () => Promise<void>;
  prepareAudio: () => void;
};
type Socket = {
  readyState: number;
  binaryType: string;
  send: (data: string) => void;
  close: () => void;
  onopen: (() => void) | null;
  onmessage: ((event: { data: string }) => void) | null;
  onclose: (() => void) | null;
  onerror: (() => void) | null;
};

const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));

/** A page with one call; `connection` is what it opens, `heard` the host's handler. */
function page(connection: () => unknown) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  let call: Call | undefined;
  function Page({ heard }: { heard: (end: End) => void }) {
    call = useLiveCall({ iface, connection, onCallEnded: heard }) as unknown as Call;
    return null;
  }
  const draw = (heard: (end: End) => void) =>
    act(() => root.render(createElement(Page, { heard })));
  return {
    draw,
    /** Starts the call as a press does, and what audio was open as the press returned. */
    press: (before?: () => void) => {
      let inPress: Array<[string, number]> = [];
      act(() => {
        before?.();
        call?.startCall({ video: false });
        inPress = opened.map((audio) => [audio.state, audio.resumes]);
      });
      return inPress;
    },
    prepare: () => call?.prepareAudio(),
    /** Starts the call with an audio output the host opened before the call existed. */
    startWith: async (audio: AudioContext) => {
      await act(() => call?.startCall({ video: false, audio }));
      await settle();
    },
    /** Presses start again on an ended call, and what audio was open as the press returned. */
    restart: () => {
      let inPress: string[] = [];
      act(() => {
        void call?.handleRestart();
        inPress = opened.map((audio) => audio.state);
      });
      return inPress;
    },
    start: async () => {
      await act(() => call?.startCall({ video: false }));
      await settle();
    },
    end: async () => {
      await act(() => call?.handleEnd());
      await settle();
    },
    unmount: async () => {
      await act(() => root.unmount());
      host.remove();
    },
  };
}

/** A connection whose sockets the relay answers with `ready` as each opens. */
function relay() {
  const sockets: Socket[] = [];
  return {
    sockets,
    connection: () => ({
      createSocket: () => {
        const socket: Socket = {
          readyState: WebSocket.CONNECTING,
          binaryType: 'blob',
          send: () => {},
          close: () => {},
          onopen: null,
          onmessage: null,
          onclose: null,
          onerror: null,
        };
        sockets.push(socket);
        setTimeout(() => {
          socket.readyState = WebSocket.OPEN;
          socket.onopen?.();
          socket.onmessage?.({ data: JSON.stringify({ type: 'ready' }) });
        }, 0);
        return socket;
      },
    }),
  };
}

async function pendingConnection() {
  let open: (value: unknown) => void = () => {};
  const live = relay();
  const ends: string[] = [];
  const p = page(() => new Promise((resolve) => (open = resolve)));
  await p.draw((end) => void ends.push(end.cause));
  await p.start();
  await p.end();
  open(live.connection());
  await settle();
  await p.unmount();
  return { ends, sockets: live.sockets.length };
}

async function failingConnection() {
  const ends: string[] = [];
  const p = page(() => Promise.reject(new Error('no relay')));
  await p.draw((end) => void ends.push(end.cause));
  await p.start();
  await p.unmount();
  return { ends };
}

async function hangUp() {
  const live = relay();
  const ends: string[] = [];
  const p = page(live.connection);
  await p.draw((end) => void ends.push(`first:${end.cause}`));
  await p.start();
  await p.draw((end) => void ends.push(`second:${end.cause}`));
  await p.end();
  await p.unmount();
  return { ends, sockets: live.sockets.length };
}

async function unmounted() {
  const live = relay();
  const ends: string[] = [];
  const p = page(live.connection);
  await p.draw((end) => void ends.push(end.cause));
  await p.start();
  await p.unmount();
  return { ends };
}

/** The call opens its audio inside the press, while its connection still waits. */
async function audioInPress(prepareFirst: boolean) {
  opened.length = 0;
  let open: (value: unknown) => void = () => {};
  const live = relay();
  const p = page(() => new Promise((resolve) => (open = resolve)));
  await p.draw(() => {});
  const inPress = p.press(prepareFirst ? () => p.prepare() : undefined);
  open(live.connection());
  await settle();
  const connected = opened.map((audio) => audio.state);
  await p.end();
  await p.unmount();
  return {
    inPress,
    connected,
    ended: opened.map((audio) => audio.state),
    sockets: live.sockets.length,
  };
}

/** The browser refuses to open audio: the call fails, and no socket opens. */
async function audioRefused() {
  const live = relay();
  const ends: string[] = [];
  const p = page(live.connection);
  await p.draw((end) => void ends.push(end.cause));
  refuseAudio = true;
  await p.start();
  refuseAudio = false;
  await p.unmount();
  return { ends, sockets: live.sockets.length };
}

/** Start call on an ended call opens a new audio output inside that press. */
async function restartInPress() {
  opened.length = 0;
  const live = relay();
  const p = page(live.connection);
  await p.draw(() => {});
  await p.start();
  await p.end();
  const inPress = p.restart();
  await settle();
  const connected = opened.map((audio) => audio.state);
  await p.unmount();
  return { inPress, connected, sockets: live.sockets.length };
}

/** The host opens the audio in a press before any call exists, and the call starts later. */
async function hostPrepared(connects: boolean) {
  opened.length = 0;
  const audio = prepareLiveAudio();
  const live = relay();
  const p = page(connects ? live.connection : () => new Promise(() => {}));
  await p.draw(() => {});
  await p.startWith(audio);
  const started = opened.map((a) => [a === (audio as unknown), a.state]);
  await p.end();
  await p.unmount();
  return { started, ended: opened.map((a) => [a.state, a.closes]), sockets: live.sockets.length };
}

console.log(
  JSON.stringify({
    hostPrepared: await hostPrepared(true),
    hostPreparedNeverConnects: await hostPrepared(false),
    refused: await audioRefused(),
    restarted: await restartInPress(),
    pressed: await audioInPress(false),
    prepared: await audioInPress(true),
    pending: await pendingConnection(),
    failing: await failingConnection(),
    hangUp: await hangUp(),
    unmounted: await unmounted(),
  }),
);
