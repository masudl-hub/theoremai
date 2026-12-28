/**
 * Plays a live-call scenario against the web client: the real `LiveSessionClient`, or
 * the real call controller over it, with the relay, the sound, the microphone and the camera the
 * scenario drives. It uses nothing of Deno.
 *
 * @module
 */

import type { PageTools } from '../../web/src/client/live/live-page-tool.ts';
import type { LiveGateReply } from '../../web/src/client/live/live-tool.ts';
import {
  createLiveCallController,
  type LiveCallController,
  type LiveCallInput,
} from '../../web/src/client/live-call-controller.ts';
import {
  type LiveClientOptions,
  LiveSessionClient,
  type LiveSocket,
  prepareLiveAudio,
} from '../../web/src/client/live-client.ts';
import type {
  Act,
  CallSetup,
  LiveExpected,
  LiveScenario,
  LiveSetup,
  LiveStep,
  LiveStepTrace,
  RelayStep,
} from './format.ts';
import { errorFields } from './journal.ts';
import { Camera, Socket, Sound, Waits } from './live-world.ts';
import { type Fields, isFields, mismatches } from './match.ts';
import type { Interfaces } from './play-chat.ts';
import { World } from './world.ts';

export type PlayedLive = { failures: string[]; trace: LiveStepTrace[] };

/** Plays `scenario`; `failures` says each way it did not go as written, and `trace` all it did. */
export async function playLive(
  scenario: LiveScenario,
  interfaces: Interfaces,
): Promise<PlayedLive> {
  const player = new LivePlayer(scenario, interfaces);
  const failures: string[] = [];
  const trace: LiveStepTrace[] = [];
  try {
    player.open();
    for (const [at, step] of scenario.steps.entries()) {
      try {
        failures.push(...(await player.play(step)).map((failure) => `step ${at}: ${failure}`));
      } catch (err) {
        failures.push(`step ${at}: ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
      trace.push(player.changes());
    }
    failures.push(...player.unexpected);
  } finally {
    player.close();
  }
  return { failures, trace };
}

/** `value` as JSON has it, with each error by what it says of itself. */
function plain(value: unknown): unknown {
  if (value instanceof Error) return plain(errorFields(value));
  if (Array.isArray(value)) return value.map((item) => plain(item) ?? null);
  if (!isFields(value)) return value;
  return Object.fromEntries(
    Object.entries(value)
      .filter(([key, item]) => key !== 'errorStack' && item !== undefined)
      .map(([key, item]) => [key, plain(item)]),
  );
}

class LivePlayer {
  readonly unexpected: string[] = [];
  #world = new World();
  #waits = new Waits();
  #sound: Sound;
  #restore: () => void;
  #sockets: Socket[] = [];
  #scenario: LiveScenario;
  #interfaces: Interfaces;
  #client: LiveSessionClient | undefined;
  #setup: CallSetup | undefined;
  #screen: LiveCallController | undefined;
  #camera: Camera;
  #heard = 0;
  #prepared: AudioContext | undefined;
  #results: Fields = {};
  #log: Fields[] = [];
  #seen = { log: 0, heard: 0, state: {} as Fields, results: new Set<string>() };

  constructor(scenario: LiveScenario, interfaces: Interfaces) {
    this.#scenario = scenario;
    this.#interfaces = interfaces;
    this.#setup = scenario.call;
    this.#sound = new Sound(scenario.device ?? {}, this.#waits, (entry) => this.#note(entry));
    this.#camera = new Camera(scenario.device ?? {}, this.#waits, (entry) => this.#note(entry));
    const sockets = this.#sockets;
    const note = (entry: Fields) => this.#note(entry);
    this.#restore = this.#world.install({
      ...this.#sound.globals(),
      console: { ...console, warn: (said: unknown) => this.#tell('warned', said) },
      WebSocket: class extends Socket {
        constructor(url: string) {
          super(url, sockets.length, undefined, note);
          sockets.push(this);
        }
      },
    });
  }

  /** Makes the call's screen, when the scenario is of one. */
  open(): void {
    if (!this.#setup) return;
    const screen = createLiveCallController(this.#input(this.#setup), {
      startVideo: this.#camera.start,
    });
    screen.subscribe(() => {
      this.#heard += 1;
    });
    this.#screen = screen;
  }

  #note(entry: Fields): void {
    this.#log.push(structuredClone(entry));
  }

  #tell(name: string, value: unknown): void {
    this.#note({ told: name, value: plain(value) ?? null });
  }

  close(): void {
    this.#world.forget();
    this.#restore();
  }

  async play(step: LiveStep): Promise<string[]> {
    if ('expect' in step) return this.#mismatches(step.expect);
    if ('clock' in step) {
      await this.#world.advance(step.clock);
      return [];
    }
    if ('together' in step) for (const one of step.together) this.#one(one);
    else if ('settle' in step) this.#waits.settle(step.settle, step);
    else if ('microphone' in step) this.#sound.speak(step.microphone);
    else if ('camera' in step) this.#camera.sees(step.camera);
    else this.#one(step);
    await this.#world.settle();
    return [];
  }

  #one(step: Act | RelayStep): void {
    if ('do' in step) this.#act(step);
    else this.#at(step.nth).play(step);
  }

  #at(nth = -1): Socket {
    const socket = this.#sockets.at(nth);
    if (!socket) throw new Error(`the client opened no socket ${nth}`);
    return socket;
  }

  #act({ do: name, args = [], as }: Act): void {
    this.#call(name, args).then(
      (value) => {
        if (as) this.#results[as] = { value: plain(value) ?? null };
      },
      (err) => {
        if (as) this.#results[as] = { failed: plain(err) };
        else this.unexpected.push(`${name} failed: ${JSON.stringify(plain(err))}`);
      },
    );
  }

  /** Calls the client at once, as an app does, so what it throws or returns is told by the promise. */
  #call(name: string, args: unknown[]): Promise<unknown> {
    try {
      if (name === 'prepareLiveAudio') {
        this.#prepared = prepareLiveAudio();
        return Promise.resolve();
      }
      if (this.#screen) return Promise.resolve(this.#press(this.#screen, name, args));
      this.#client ??= new LiveSessionClient(this.#options());
      if (name === 'connect') {
        const audio = this.#prepared;
        this.#prepared = undefined;
        return this.#client.connect(audio ? { audio } : {});
      }
      const method = Reflect.get(this.#client, name);
      if (typeof method !== 'function') throw new Error(`a call has no ${name}`);
      return Promise.resolve(method.apply(this.#client, args));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /** One action of the call screen. */
  #press(screen: LiveCallController, name: string, args: unknown[]): unknown {
    if (name === 'update') {
      this.#setup = { ...this.#setup, ...(args[0] as CallSetup) };
      return screen.update(this.#input(this.#setup));
    }
    if (name === 'start') {
      const audio = this.#prepared;
      this.#prepared = undefined;
      return screen.start({ ...(args[0] as { video: boolean }), ...(audio ? { audio } : {}) });
    }
    const method = Reflect.get(screen, name);
    if (typeof method !== 'function') throw new Error(`a call has no ${name}`);
    return method(...args);
  }

  #disconnect(): void {
    this.#client?.disconnect();
    this.#screen?.end();
  }

  #input(setup: CallSetup): LiveCallInput {
    const { iface, connection = {}, video, onSnapshot, pageTools, onHostMessage, ...data } = setup;
    const { waits, fails, ...opens } = connection;
    const { hangUpReason, ...tuning } = data;
    const tell = (name: string) => (value: unknown) => this.#tell(name, value);
    const opened = { ...opens, createSocket: this.#createSocket } as Awaited<
      ReturnType<LiveCallInput['connection']>
    >;
    return {
      ...(tuning as Partial<LiveCallInput>),
      iface: this.#interfaces[iface] as unknown as LiveCallInput['iface'],
      connection: () => {
        if (fails !== undefined) throw Object.assign(new Error('no connection'), { name: fails });
        return waits ? this.#waits.wait('connection').then(() => opened) : opened;
      },
      ...(video
        ? {
            video: {
              ...(video as NonNullable<LiveCallInput['video']>),
              onFrame: ({ bytes, ...frame }) =>
                this.#tell('onFrame', { ...frame, bytes: bytes.length }),
            },
          }
        : {}),
      ...(onSnapshot
        ? {
            onSnapshot: (frame) =>
              this.#tell('onSnapshot', frame && { ...frame, bytes: frame.bytes.length }),
          }
        : {}),
      ...(pageTools ? { pageTools: this.#pageTools(pageTools) } : {}),
      ...this.#hostMessages(onHostMessage),
      ...(hangUpReason === undefined ? {} : { hangUpReason: () => hangUpReason }),
      onTurnEvent: tell('onTurnEvent'),
      onSessionClosing: tell('onSessionClosing'),
      onSessionReady: tell('onSessionReady'),
      onCallEnded: tell('onCallEnded'),
    };
  }

  #hostMessages(
    onHostMessage: LiveSetup['onHostMessage'],
  ): Pick<LiveClientOptions, 'onHostMessage'> {
    if (onHostMessage === false) return {};
    return {
      onHostMessage: (message) => {
        this.#tell('onHostMessage', message);
        if (onHostMessage === 'disconnect' && isFields(message) && message.kind === 'hang_up')
          this.#disconnect();
      },
    };
  }

  readonly #createSocket: NonNullable<LiveClientOptions['createSocket']> = (url, { reconnect }) => {
    const open = () => this.#socket(url, reconnect) as unknown as LiveSocket;
    if (this.#scenario.device?.socket !== 'waits') return open();
    this.#note({ asked: 'socket', url, reconnect });
    return this.#waits.wait('socket').then(open);
  };

  #socket(url: string, reconnect?: boolean): Socket {
    const socket = new Socket(url, this.#sockets.length, reconnect, (entry) => this.#note(entry));
    this.#sockets.push(socket);
    return socket;
  }

  #options(): LiveClientOptions {
    const { pageTools, onGate, onHostMessage, hangUpReason, ...data } = this.#scenario.live ?? {};
    const { socket = 'given' } = this.#scenario.device ?? {};
    const tell =
      (name: string) =>
      (...values: unknown[]) =>
        this.#tell(name, values.length > 1 ? values : values[0]);
    let level = -1;
    return {
      ...(data as Partial<LiveClientOptions>),
      ...(socket === 'default'
        ? {}
        : {
            createSocket: this.#createSocket,
          }),
      ...(pageTools ? { pageTools: this.#pageTools(pageTools) } : {}),
      ...(onGate === false
        ? {}
        : {
            onGate: (prompt) => {
              this.#tell('onGate', prompt);
              return this.#waits.wait('gate') as Promise<LiveGateReply>;
            },
          }),
      ...this.#hostMessages(onHostMessage),
      ...(hangUpReason === undefined ? {} : { hangUpReason: () => hangUpReason }),
      onStatusChange: tell('onStatusChange'),
      onConnectPhase: tell('onConnectPhase'),
      onTranscript: tell('onTranscript'),
      onTurnEvent: tell('onTurnEvent'),
      onTrace: tell('onTrace'),
      onError: tell('onError'),
      onSessionClosing: tell('onSessionClosing'),
      onSessionEnded: tell('onSessionEnded'),
      onSessionReady: tell('onSessionReady'),
      onCallEnded: tell('onCallEnded'),
      onVolumeLevel: (now, isUser) => {
        // why: The meter of the voice tells its level at each frame drawn, whose rate is the screen's.
        if (!isUser && now === level) return;
        if (!isUser) level = now;
        this.#tell('onVolumeLevel', [now, isUser]);
      },
    };
  }

  #pageTools(tools: NonNullable<LiveSetup['pageTools']>): PageTools {
    const after = (what: 'told' | 'disconnect' | 'throws' | undefined, name: string) =>
      what && {
        [name]: () => {
          this.#tell(name, null);
          if (what === 'disconnect') this.#disconnect();
          if (what === 'throws') throw new Error(`${name} threw`);
        },
      };
    return Object.fromEntries(
      Object.entries(tools).map(([name, tool]) => [
        name,
        async (args, call) => {
          this.#tell('pageTool', { name, args, ...call });
          if (tool.throws !== undefined) throw new Error(tool.throws);
          const answers = 'output' in tool || 'failed' in tool;
          const { afterDelivered, afterHeard, throws: _throws, ...said } = tool;
          const answer = answers ? said : await this.#waits.wait('page');
          return {
            ...(answer as Awaited<ReturnType<PageTools[string]>>),
            ...after(afterDelivered, 'afterDelivered'),
            ...after(afterHeard, 'afterHeard'),
          };
        },
      ]),
    );
  }

  #mismatches(expected: LiveExpected): string[] {
    const told: Record<string, unknown[]> = {};
    for (const { told: name, value } of this.#log) {
      if (typeof name === 'string') told[name] = [...(told[name] ?? []), value];
    }
    const sockets = this.#sockets.map(({ url, reconnect, sent, closed }) =>
      plain({ url, reconnect, sent, closed }),
    );
    const root = {
      status: told.onStatusChange?.at(-1),
      phase: told.onConnectPhase?.at(-1),
      sockets,
      sent: this.#sockets.at(-1)?.sent,
      told,
      results: this.#results,
      device: this.#log.filter(
        (entry) => 'output' in entry || 'microphone' in entry || 'camera' in entry,
      ),
      playing: this.#sound.playing.size,
      ...(this.#screen ? { state: this.#state(), levels: this.#screen.levels } : {}),
      heard: this.#heard,
    };
    return mismatches(expected, root, root);
  }

  #state(): Fields {
    return this.#screen ? (plain(this.#screen.getState()) as Fields) : {};
  }

  /** What was logged and settled since the last call. */
  changes(): LiveStepTrace {
    const log = this.#log.slice(this.#seen.log);
    const results = Object.entries(this.#results).filter(([key]) => !this.#seen.results.has(key));
    const state = this.#state();
    const changed = Object.entries(state).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(this.#seen.state[key]),
    );
    const heard = this.#heard - this.#seen.heard;
    this.#seen = {
      log: this.#log.length,
      heard: this.#heard,
      state,
      results: new Set([...this.#seen.results, ...results.map(([key]) => key)]),
    };
    return structuredClone({
      ...(log.length ? { log } : {}),
      ...(changed.length ? { state: Object.fromEntries(changed) } : {}),
      ...(heard ? { heard } : {}),
      ...(results.length ? { results: Object.fromEntries(results) } : {}),
    });
  }
}
