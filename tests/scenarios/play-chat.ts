/**
 * Plays a chat scenario against the web client: the real controller over the real HTTP transport,
 * in a world whose clock, ids and network the scenario drives. It uses nothing of Deno.
 *
 * @module
 */

import type { ComposerProfileInterface } from '../../src/interface/mod.ts';
import {
  type ChatController,
  type ChatOptions,
  type ChatState,
  createChatController,
  keptOutgoing,
  keptPending,
} from '../../web/src/client/chat.ts';
// why: The client loads this when first asked to send; loaded here, no scenario waits on the disk.
import '../../web/src/client/prepare-turn.ts';
import { createHttpTransport, type TheoremTransport } from '../../web/src/client/transport.ts';
import type { Act, Answer, ChatScenario, ChatSetup, Expected, Step, StepTrace } from './format.ts';
import { type Fields, isFields, mismatches, valueAt } from './match.ts';
import { Host, MemoryFile, type Request, World } from './world.ts';

/** What a page tool gives back. */
type PageAnswer = Awaited<ReturnType<NonNullable<ChatOptions['pageTools']>[string]>>;

/** The profiles' interfaces by name, as `interfaces.json` holds them. */
export type Interfaces = Record<string, ComposerProfileInterface>;

export type Played = { failures: string[]; trace: StepTrace[] };

/** Plays `scenario`; `failures` says each way it did not go as written, and `trace` all it did. */
export async function playChat(scenario: ChatScenario, interfaces: Interfaces): Promise<Played> {
  const world = new World();
  const restore = world.install();
  const player = new ChatPlayer(scenario, interfaces, world);
  const failures: string[] = [];
  const trace: StepTrace[] = [];
  try {
    await world.settle();
    trace.push(player.changes());
    for (const [at, step] of scenario.steps.entries()) {
      try {
        failures.push(...(await player.play(step)).map((failure) => `step ${at}: ${failure}`));
      } catch (err) {
        failures.push(`step ${at}: ${err instanceof Error ? err.message : String(err)}`);
        break;
      }
      // why: An `expect` changes nothing; its place keeps the trace in line with the steps.
      trace.push('expect' in step ? {} : player.changes());
    }
    failures.push(...player.unexpected);
  } finally {
    player.close();
    restore();
  }
  return { failures, trace };
}

class ChatPlayer {
  /** Failures of calls no step keeps the result of. */
  readonly unexpected: string[] = [];
  #names = new Map<ComposerProfileInterface, string>();
  #interfaces: Interfaces;
  #world: World;
  #host: Host;
  #transport: TheoremTransport;
  #files: Record<string, File>;
  #setup: ChatSetup;
  #described: ComposerProfileInterface | undefined;
  #chat: ChatController;
  #unsubscribe: (() => void) | undefined;
  #conversation: string | undefined;
  #told: Fields[] = [];
  #results: Fields = {};
  #heard = 0;
  /** `held` and `failure` as the state had them before the last step. */
  #before: Pick<ChatState, 'held' | 'failure'> = { held: null, failure: null };
  /** What the last trace saw. */
  #seen = {
    state: {} as Fields,
    sent: 0,
    told: 0,
    heard: 0,
    results: new Set<string>(),
    aborted: new Set<Request>(),
  };

  constructor(scenario: ChatScenario, interfaces: Interfaces, world: World) {
    this.#interfaces = interfaces;
    this.#world = world;
    const endpoint = scenario.http?.endpoint ?? '/api/theorem';
    this.#host = new Host(endpoint, scenario.answers);
    this.#transport = createHttpTransport({
      ...scenario.http,
      endpoint,
      fetch: this.#host.fetch,
    });
    this.#files = Object.fromEntries(
      Object.entries(scenario.files ?? {}).map(([key, file]) => [
        key,
        new MemoryFile([file.text], file.name, { type: file.type }) as unknown as File,
      ]),
    );
    this.#setup = scenario.chat;
    this.#conversation = scenario.chat.conversation;
    this.#chat = createChatController(this.#options());
  }

  close(): void {
    this.#unsubscribe?.();
    this.#world.forget();
  }

  /** Plays one step and lets all it starts run; each way an `expect` does not hold. */
  async play(step: Step): Promise<string[]> {
    if ('expect' in step) return this.#mismatches(step.expect);
    this.#before = this.#chat.getState();
    if ('clock' in step) {
      await this.#world.advance(step.clock);
      return [];
    }
    if ('do' in step) this.#act(step);
    else if ('together' in step) for (const act of step.together) this.#act(act);
    else if ('answers' in step) this.#host.answer(step.answers);
    else if ('reload' in step) await this.#reload(step.reload);
    else this.#host.at(step.host, step.nth).send(this.#value(step) as Answer);
    await this.#world.settle();
    return [];
  }

  #act({ do: name, args = [], as }: Act): void {
    const values = args.map((arg) => this.#value(arg));
    const settled = this.#call(name, values);
    if (as) this.#results[as] = undefined;
    settled.then(
      (value) => {
        if (as) this.#results[as] = { value: value === undefined ? null : this.#plain(value) };
      },
      (err) => {
        const said = this.#plain(errorFields(err));
        if (as) this.#results[as] = { failed: said };
        else this.unexpected.push(`${name} failed: ${JSON.stringify(said)}`);
      },
    );
  }

  /** Calls the chat at once, as an app does, so what it throws or returns is told by the promise. */
  #call(name: string, values: unknown[]): Promise<unknown> {
    const chat = this.#chat;
    if (name === 'subscribe') {
      this.#unsubscribe = chat.subscribe(() => {
        this.#heard += 1;
      });
      return Promise.resolve();
    }
    if (name === 'unsubscribe') return Promise.resolve(this.#unsubscribe?.());
    if (name === 'describe') return this.#describe();
    if (name === 'update') {
      this.#setup = { ...this.#setup, ...(values[0] as Partial<ChatSetup>) };
      return Promise.resolve(chat.update(this.#options()));
    }
    const method = Object.entries(chat).find(([key]) => key === name)?.[1];
    if (!method) throw new Error(`a chat has no ${name}`);
    try {
      return Promise.resolve((method as (...args: unknown[]) => unknown)(...values));
    } catch (err) {
      return Promise.reject(err);
    }
  }

  async #describe(): Promise<void> {
    const iface = await this.#transport.describe();
    this.#described = iface as ComposerProfileInterface;
    this.#chat.update(this.#options());
  }

  async #reload(changed: Partial<ChatSetup>): Promise<void> {
    const state = this.#chat.getState();
    const listening = this.#unsubscribe !== undefined;
    this.close();
    for (const { request } of this.#host.all) request.drop();
    await this.#world.settle();
    // why: An app keeps these on disk, so they come back as text does.
    const kept = JSON.parse(
      JSON.stringify({ pending: keptPending(state), notSent: keptOutgoing(state) }),
    );
    const { conversationView: _view, ...setup } = this.#setup;
    this.#setup = {
      ...setup,
      conversation: this.#conversation,
      initialText: state.draftText,
      initialFiles: this.#namesOf(state.pendingFiles),
      initialVoice: this.#namesOf(state.pendingVoice),
      initialPending: kept.pending,
      initialNotSent: kept.notSent,
      ...changed,
    };
    this.#chat = createChatController(this.#options());
    this.#unsubscribe = undefined;
    if (listening) this.#act({ do: 'subscribe' });
  }

  #namesOf(files: readonly File[]): string[] {
    return files.map((file) => {
      const name = this.#nameOf(file);
      if (!name) throw new Error(`the scenario does not name the file ${file.name}`);
      return name;
    });
  }

  #nameOf(file: unknown): string | undefined {
    return Object.keys(this.#files).find((key) => this.#files[key] === file);
  }

  #file(name: string): File {
    const file = this.#files[name];
    if (!file) throw new Error(`the scenario has no file ${name}`);
    return file;
  }

  #options(): ChatOptions {
    const { iface, held, refText, sentIdOf, pageTools, initialFiles, initialVoice, ...data } =
      this.#setup;
    const named = iface === null ? null : this.#interfaces[iface];
    if (named === undefined) throw new Error(`interfaces.json has no ${iface}`);
    const told = (name: string, value: unknown) =>
      void this.#told.push({ [name]: value === undefined ? null : this.#plain(value) });
    return {
      ...(data as Partial<ChatOptions>),
      transport: this.#transport,
      iface: this.#described ?? named,
      ...(held ? { held } : {}),
      ...(initialFiles ? { initialFiles: initialFiles.map((name) => this.#file(name)) } : {}),
      ...(initialVoice ? { initialVoice: initialVoice.map((name) => this.#file(name)) } : {}),
      ...(refText ? { refText: ({ id }) => refText[id] ?? id } : {}),
      ...(sentIdOf
        ? {
            sentIdOf: (host) => {
              const id = host[sentIdOf];
              return typeof id === 'string' ? id : undefined;
            },
          }
        : {}),
      ...(pageTools ? { pageTools: pageToolsOf(pageTools, told) } : {}),
      onConversationChange: (ref) => {
        this.#conversation = ref;
        told('onConversationChange', ref);
      },
      onOptionsChange: (options) => told('onOptionsChange', options),
      onTurnEvent: (event) => told('onTurnEvent', event),
    };
  }

  /** An argument with its references read: a file, a value seen before, an addition. */
  #value(arg: unknown): unknown {
    if (Array.isArray(arg)) return arg.map((item) => this.#value(item));
    if (!isFields(arg)) return arg;
    if (typeof arg.$file === 'string') return this.#file(arg.$file);
    if (typeof arg.$iface === 'string') return this.#interfaces[arg.$iface];
    if (typeof arg.$from === 'string') {
      const found = valueAt(this.#root(), arg.$from);
      if (found === undefined) throw new Error(`nothing is at ${arg.$from}`);
      return found;
    }
    if ('$append' in arg) {
      const added = this.#value(arg.$append);
      return (prev: unknown) => (Array.isArray(prev) ? [...prev, added] : `${prev}${added}`);
    }
    return Object.fromEntries(Object.entries(arg).map(([key, item]) => [key, this.#value(item)]));
  }

  #mismatches({ said, ...expected }: Expected): string[] {
    const root = this.#root();
    return [
      ...mismatches(expected, root, root),
      ...(said ? mismatches(said, saidIn(root.state), root, '$.said') : []),
    ];
  }

  /** All a scenario can name: the state, the requests, what the app was told, the results. */
  #root() {
    const sent: Record<string, unknown[]> = {};
    for (const { route, request } of this.#host.all) {
      sent[route] = [...(sent[route] ?? []), requestFields(request)];
    }
    const told: Record<string, unknown[]> = {};
    for (const [name, value] of this.#told.flatMap((one) => Object.entries(one))) {
      told[name] = [...(told[name] ?? []), value];
    }
    return {
      state: this.#state(),
      sent,
      told,
      results: this.#results,
      heard: this.#heard,
      again: this.#again(),
    };
  }

  #again(): string[] {
    const now = this.#chat.getState();
    return (['held', 'failure'] as const).filter(
      (key) =>
        now[key] !== this.#before[key] &&
        JSON.stringify(this.#plain(now[key])) === JSON.stringify(this.#plain(this.#before[key])),
    );
  }

  #state(): Fields {
    const state: ChatState = this.#chat.getState();
    const plain = this.#plain(state) as Fields;
    const name = this.#interfaceName(state.iface);
    return name ? { ...plain, iface: { $iface: name } } : plain;
  }

  /** The name of an interface as given, or of the same one as the host described it. */
  #interfaceName(iface: ComposerProfileInterface | null): string | undefined {
    if (!iface) return undefined;
    const known = this.#names.get(iface);
    if (known) return known;
    const said = this.#plain(iface);
    const name = Object.keys(this.#interfaces).find((key) => {
      const named = this.#interfaces[key];
      return mismatches(named, said, {}).length + mismatches(said, named, {}).length === 0;
    });
    if (name) this.#names.set(iface, name);
    return name;
  }

  /** `value` as JSON has it, with each file by its name and no stacks, which differ by engine. */
  #plain(value: unknown): unknown {
    if (value instanceof MemoryFile) {
      const name = this.#nameOf(value);
      return name ? { $file: name } : { name: value.name, type: value.type, size: value.size };
    }
    if (Array.isArray(value)) return value.map((item) => this.#plain(item) ?? null);
    if (!isFields(value)) return value;
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key, item]) => key !== 'errorStack' && item !== undefined)
        .map(([key, item]) => [key, this.#plain(item)]),
    );
  }

  /** What changed since the last call. */
  changes(): StepTrace {
    const seen = this.#seen;
    const state = this.#state();
    const changed = Object.entries(state).filter(
      ([key, value]) => JSON.stringify(value) !== JSON.stringify(seen.state[key]),
    );
    const gone = Object.keys(seen.state).filter((key) => !(key in state));
    const sent = this.#host.all.slice(seen.sent).map(({ route, request }) => ({
      route,
      ...requestFields(request),
    }));
    const aborted = this.#host.all.filter((s) => s.request.aborted && !seen.aborted.has(s.request));
    const told = this.#told.slice(seen.told);
    const results = Object.entries(this.#results).filter(
      ([key, value]) => value !== undefined && !seen.results.has(key),
    );
    const heard = this.#heard - seen.heard;
    const again = this.#again();
    this.#seen = {
      state,
      sent: this.#host.all.length,
      told: this.#told.length,
      heard: this.#heard,
      results: new Set([...seen.results, ...results.map(([key]) => key)]),
      aborted: new Set([...seen.aborted, ...aborted.map((s) => s.request)]),
    };
    return structuredClone({
      ...(changed.length ? { state: Object.fromEntries(changed) } : {}),
      ...(gone.length ? { gone } : {}),
      ...(sent.length ? { sent } : {}),
      ...(aborted.length ? { aborted: aborted.map((s) => `${s.route}.${s.nth}`) } : {}),
      ...(told.length ? { told } : {}),
      ...(results.length ? { results: Object.fromEntries(results) } : {}),
      ...(again.length ? { again } : {}),
      ...(heard ? { heard } : {}),
    });
  }
}

/** The app's page tools: each answers as the scenario says, and tells what it was asked. */
export function pageToolsOf(
  tools: NonNullable<ChatSetup['pageTools']>,
  told: (name: string, value: unknown) => void,
): ChatOptions['pageTools'] {
  return Object.fromEntries(
    Object.entries(tools).map(([name, answer]) => [
      name,
      (args, call) => {
        told('pageTool', { name, args, ...call });
        if ('holds' in answer) return new Promise(() => {});
        if ('throws' in answer) throw new Error(answer.throws);
        if ('output' in answer) {
          const { output, afterDelivered, afterHeard } = answer;
          return {
            output,
            ...(afterDelivered ? { afterDelivered: () => told('afterDelivered', name) } : {}),
            ...(afterHeard ? { afterHeard: () => told('afterHeard', name) } : {}),
          } as PageAnswer;
        }
        return answer as PageAnswer;
      },
    ]),
  );
}

export function requestFields(request: Request): Fields {
  const { method, path, headers, credentials, body } = request;
  return { method, path, headers, credentials, ...(body === undefined ? {} : { body }) };
}

/** What a thrown error says of itself, whichever engine made it. */
export function errorFields(err: unknown): Fields {
  if (!(err instanceof Error)) return { thrown: String(err) };
  const { kind, publicMessage, copy } = err as Error & Fields;
  return { name: err.name, message: err.message, kind, publicMessage, copy };
}

function saidIn(state: Fields): unknown[] {
  const blocks = Array.isArray(state.blocks) ? state.blocks : [];
  return blocks.flatMap((block) =>
    isFields(block) && (block.kind === 'user-text' || block.kind === 'text')
      ? [[block.kind, block.text]]
      : [],
  );
}
