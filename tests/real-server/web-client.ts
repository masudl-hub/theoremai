/**
 * Plays the cases through the web client over real HTTP and WebSocket, as a page does. Only the
 * sound of a call is not real: Deno has none.
 *
 * @module
 */

import {
  type ChatController,
  createChatController,
  keptOutgoing,
  keptPending,
} from '../../web/src/client/chat.ts';
import { createDecisionController } from '../../web/src/client/decision-controller.ts';
import { createDecisionTransport } from '../../web/src/client/decision-transport.ts';
import { createEmbeddingController } from '../../web/src/client/embedding-controller.ts';
import { createEmbeddingTransport } from '../../web/src/client/embedding-transport.ts';
import { createHostController } from '../../web/src/client/host-controller.ts';
import { createHostTransport } from '../../web/src/client/host-transport.ts';
import {
  createLiveCallController,
  type LiveCallInput,
} from '../../web/src/client/live-call-controller.ts';
import { createHttpTransport } from '../../web/src/client/transport.ts';
import { errorFields } from '../scenarios/journal.ts';
import { Sound, Waits } from '../scenarios/live-world.ts';
import { type Fields, isFields, mismatches, valueAt } from '../scenarios/match.ts';

export type Step = { do: string; args?: unknown[]; until?: Fields };
export type Case = {
  name: string;
  part: string;
  kind?: 'chat' | 'decision' | 'embedding' | 'host' | 'live';
  files?: { name: string; type: string; data: string }[];
  steps: Step[];
  /** What the web client must come to; `said` is in the last reply. */
  expect: { state: Fields; said?: string; streamed?: string[] };
};
/** What a client came to: its state at rest after each step, and all that went by. */
export type PlayedOnWeb = {
  states: unknown[];
  streamed: string[];
  told: unknown[];
  device: Fields[];
};

/** How long nothing must change for a client to be at rest: longer than any wait of the server. */
const QUIET_MS = 500;
const LIMIT_MS = 15_000;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/** A browser's fetch keeps cookies, and Deno's does not. */
function fetchWithCookies(): typeof fetch {
  let cookie: string | undefined;
  return async (input, init) => {
    const headers = new Headers(init?.headers);
    if (cookie) headers.set('cookie', cookie);
    const response = await fetch(input, { ...init, headers });
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return response;
  };
}

type Client = {
  getState: () => object;
  subscribe: (listener: () => void) => () => void;
  act: (name: string, args: unknown[]) => unknown;
  close?: () => void;
};

/** Plays `test` as the client `name` of the server at `url`. */
export async function playOnWeb(test: Case, url: string, name: string): Promise<PlayedOnWeb> {
  const played: PlayedOnWeb = { states: [], streamed: [], told: [], device: [] };
  const client = await CLIENTS[test.kind ?? 'chat'](test, `${url}/${name}/${test.part}`, played);
  let changed = Date.now();
  const leave = client.subscribe(() => {
    changed = Date.now();
    const text = textOf(valueAt(client.getState(), 'streamBlocks'));
    if (text && text !== played.streamed.at(-1)) played.streamed.push(text);
  });
  const rest = async (until: Fields = {}) => {
    const began = Date.now();
    const isThere = () =>
      valueAt(client.getState(), 'streaming') !== true &&
      Object.entries(until).every(([path, want]) => valueAt(client.getState(), path) === want);
    while (!isThere() || Date.now() - changed < QUIET_MS) {
      if (Date.now() - began > LIMIT_MS)
        throw new Error(`${test.name}: never came to ${JSON.stringify(until)}`);
      await wait(5);
    }
  };
  try {
    await rest();
    for (const step of test.steps) {
      changed = Date.now();
      const args = (step.args ?? []).map((arg) =>
        isFields(arg) && typeof arg.$from === 'string'
          ? valueAt(client.getState(), arg.$from)
          : arg,
      );
      await client.act(step.do, args);
      await rest(step.until);
      played.states.push(plain(client.getState()));
    }
  } finally {
    leave();
    client.close?.();
  }
  return played;
}

/** Each way `played` is not what the case says of it. */
export function faultsOf({ name, expect }: Case, played: PlayedOnWeb): string[] {
  const state = played.states.at(-1);
  const faults = mismatches(expect.state, state, state, name);
  if (expect.streamed) faults.push(...mismatches(expect.streamed, played.streamed, {}, name));
  if (expect.said && !JSON.stringify(state).includes(JSON.stringify(expect.said).slice(1, -1)))
    faults.push(`${name}: nobody said ${expect.said}`);
  return faults;
}

/** The words of `blocks`, as they are drawn. */
function textOf(blocks: unknown): string {
  if (!Array.isArray(blocks)) return '';
  return blocks
    .map((block) => (isFields(block) && typeof block.text === 'string' ? block.text : ''))
    .join('');
}

function plain(value: unknown): unknown {
  if (value instanceof File) return { name: value.name, type: value.type, size: value.size };
  if (value instanceof Error) return plain(errorFields(value));
  if (Array.isArray(value)) return value.map((item) => plain(item) ?? null);
  if (!isFields(value)) return typeof value === 'function' ? undefined : value;
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, plain(item)]));
}

type Make = (test: Case, endpoint: string, played: PlayedOnWeb) => Client | Promise<Client>;

const CLIENTS: Record<NonNullable<Case['kind']>, Make> = {
  async chat(test, endpoint, played) {
    const transport = createHttpTransport({ endpoint, fetch: fetchWithCookies() });
    const iface = await transport.describe();
    if (iface.type === 'live') throw new Error('a chat needs a profile that is not live');
    const files = (test.files ?? []).map(
      ({ name, type, data }) => new File([bytesOf(data)], name, { type }),
    );
    let conversation: string | undefined;
    const made = (kept: Partial<Parameters<typeof createChatController>[0]> = {}) =>
      createChatController({
        transport,
        iface,
        ...(conversation === undefined ? {} : { conversation }),
        onConversationChange: (ref) => {
          conversation = ref;
          played.told.push({ onConversationChange: ref ?? null });
        },
        ...kept,
      });
    let chat: ChatController = made();
    const listeners = new Set<() => void>();
    const follow = () => chat.subscribe(() => listeners.forEach((listener) => void listener()));
    let leave = follow();
    return {
      getState: () => chat.getState(),
      subscribe: (listener) => {
        listeners.add(listener);
        return () => {
          listeners.delete(listener);
          leave();
        };
      },
      act(name, args) {
        if (name === 'setPendingFiles') return chat.setPendingFiles(files);
        if (name !== 'reload') return call(chat, name, args);
        const state = chat.getState();
        leave();
        // why: An app keeps these on disk, so they come back as text does.
        const { pending, notSent } = JSON.parse(
          JSON.stringify({ pending: keptPending(state), notSent: keptOutgoing(state) }),
        );
        chat = made({
          initialText: state.draftText,
          initialPending: pending,
          initialNotSent: notSent,
        });
        leave = follow();
      },
    };
  },
  decision: (_test, endpoint) =>
    controlled(
      createDecisionController({
        transport: createDecisionTransport({ endpoint, fetch: fetchWithCookies() }),
      }),
    ),
  embedding: (_test, endpoint) =>
    controlled(
      createEmbeddingController({
        transport: createEmbeddingTransport({ endpoint, fetch: fetchWithCookies() }),
      }),
    ),
  host(_test, endpoint) {
    const host = createHostController({
      transport: createHostTransport({ endpoint, fetch: fetchWithCookies() }),
    });
    return {
      ...host,
      act: (name, args) =>
        name === 'answer'
          ? host.answer(String(args[0]), { action: args[1] === 'allow' ? 'allow' : 'deny' })
          : call(host, name, args),
    };
  },
  async live(_test, endpoint, played) {
    const iface = await createHttpTransport({ endpoint }).describe();
    if (iface.type !== 'live') throw new Error('a call needs a live profile');
    const sound = new Sound({}, new Waits(), (entry) => void played.device.push(entry));
    const restore = Object.entries(sound.globals()).map(([key, value]) => put(key, value));
    const input: LiveCallInput = {
      iface,
      connection: () => ({ relayUrl: endpoint.replace(/^http/, 'ws') }),
      onSessionReady: (info) => void played.told.push({ onSessionReady: plain(info) }),
      onCallEnded: (ending) => void played.told.push({ onCallEnded: plain(ending) }),
    };
    const call_ = createLiveCallController(input);
    return {
      getState: call_.getState,
      subscribe: call_.subscribe,
      async act(name, args) {
        if (name === 'start') return call_.start({ video: false });
        if (name !== 'speak') return call(call_, name, args);
        const { times, ...frame } = args[0] as { level: number; samples: number; times: number };
        for (let nth = 0; nth < times; nth++) {
          sound.speak(frame);
          await wait(20);
        }
      },
      close() {
        call_.close();
        for (const undo of restore) undo();
      },
    };
  },
};

function controlled(controller: Pick<Client, 'getState' | 'subscribe'> & object): Client {
  return {
    getState: controller.getState,
    subscribe: controller.subscribe,
    act: (name, args) => call(controller, name, args),
  };
}

function call(target: object, name: string, args: unknown[]): unknown {
  const method = Reflect.get(target, name);
  if (typeof method !== 'function') throw new Error(`the client has no ${name}`);
  return method.apply(target, args);
}

function bytesOf(base64: string): Uint8Array<ArrayBuffer> {
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

function put(key: string, value: unknown): () => void {
  const was = Object.getOwnPropertyDescriptor(globalThis, key);
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  return () => {
    if (was) Object.defineProperty(globalThis, key, was);
    else Reflect.deleteProperty(globalThis, key);
  };
}
