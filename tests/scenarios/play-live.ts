/**
 * Plays a live-call scenario against the web client: the real `LiveSessionClient`, with the relay,
 * the sound and the microphone the scenario drives. It uses nothing of Deno.
 *
 * @module
 */

import type { PageTools } from '../../web/src/client/live/live-page-tool.ts';
import type { LiveGateReply } from '../../web/src/client/live/live-tool.ts';
import {
  type LiveClientOptions,
  LiveSessionClient,
  type LiveSocket,
  prepareLiveAudio,
} from '../../web/src/client/live-client.ts';
import type {
  Act,
  LiveExpected,
  LiveScenario,
  LiveSetup,
  LiveStep,
  LiveStepTrace,
  RelayStep,
} from './format.ts';
import { Socket, Sound, Waits } from './live-world.ts';
import { type Fields, isFields, mismatches } from './match.ts';
import { errorFields } from './play-chat.ts';
import { World } from './world.ts';

export type PlayedLive = { failures: string[]; trace: LiveStepTrace[] };

/** Plays `scenario`; `failures` says each way it did not go as written, and `trace` all it did. */
export async function playLive(scenario: LiveScenario): Promise<PlayedLive> {
  const player = new LivePlayer(scenario);
  const failures: string[] = [];
  const trace: LiveStepTrace[] = [];
  try {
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
  #client: LiveSessionClient | undefined;
  #prepared: AudioContext | undefined;
  #results: Fields = {};
  #log: Fields[] = [];
  #seen = { log: 0, results: new Set<string>() };

  constructor(scenario: LiveScenario) {
    this.#scenario = scenario;
    this.#sound = new Sound(scenario.device ?? {}, this.#waits, (entry) => this.#note(entry));
    const sockets = this.#sockets;
    const note = (entry: Fields) => this.#note(entry);
    this.#restore = this.#world.install({
      ...this.#sound.globals(),
      WebSocket: class extends Socket {
        constructor(url: string) {
          super(url, sockets.length, undefined, note);
          sockets.push(this);
        }
      },
    });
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

  #socket(url: string, reconnect?: boolean): Socket {
    const socket = new Socket(url, this.#sockets.length, reconnect, (entry) => this.#note(entry));
    this.#sockets.push(socket);
    return socket;
  }

  #options(): LiveClientOptions {
    const { pageTools, onGate, onHostMessage, hangUpReason, ...data } = this.#scenario.live;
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
            createSocket: (url, { reconnect }) => {
              if (socket === 'given') return this.#socket(url, reconnect) as unknown as LiveSocket;
              this.#note({ asked: 'socket', url, reconnect });
              return this.#waits
                .wait('socket')
                .then(() => this.#socket(url, reconnect) as unknown as LiveSocket);
            },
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
      ...(onHostMessage === false
        ? {}
        : {
            onHostMessage: (message) => {
              this.#tell('onHostMessage', message);
              if (onHostMessage === 'disconnect' && isFields(message) && message.kind === 'hang_up')
                this.#client?.disconnect();
            },
          }),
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
          if (what === 'disconnect') this.#client?.disconnect();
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
      device: this.#log.filter((entry) => 'output' in entry || 'microphone' in entry),
      playing: this.#sound.playing.size,
    };
    return mismatches(expected, root, root);
  }

  /** What was logged and settled since the last call. */
  changes(): LiveStepTrace {
    const log = this.#log.slice(this.#seen.log);
    const results = Object.entries(this.#results).filter(([key]) => !this.#seen.results.has(key));
    this.#seen = {
      log: this.#log.length,
      results: new Set([...this.#seen.results, ...results.map(([key]) => key)]),
    };
    return structuredClone({
      ...(log.length ? { log } : {}),
      ...(results.length ? { results: Object.fromEntries(results) } : {}),
    });
  }
}
