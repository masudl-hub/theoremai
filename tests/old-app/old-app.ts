/**
 * The apps that are installed: for each wire version, what its client sent and how it read a reply,
 * as `freeze.ts` kept them. Nothing here comes from the client as it is now, except types.
 *
 * @module
 */

import type { Schema } from '../../scripts/gen-swift-wire.ts';
import type { createDecisionTransport } from '../../web/src/client/decision-transport.ts';
import type { createEmbeddingTransport } from '../../web/src/client/embedding-transport.ts';
import type { createHostTransport } from '../../web/src/client/host-transport.ts';
import type { parseLiveServerEnvelope } from '../../web/src/client/live-messages.ts';
import type { ChatLine, createHttpTransport } from '../../web/src/client/transport.ts';

const FOLDER = new URL('../../swift/old-app/', import.meta.url);
/** The kept files: `built`, as Biome and the people who read a change skip it. */
export const kept = (version: number, file = '') => new URL(`v${version}/built/${file}`, FOLDER);

/** Who writes a message. An app sends some, and reads the others. */
export type Side = 'sent' | 'read';
/**
 * A message by its JSON Schema. `refused` is the places where the host refused the smallest message
 * on the day it was kept, by a rule JSON Schema does not say, such as a real date.
 */
export type Root = { side: Side; json: Schema; refused?: string[] };
export type Roots = Record<string, Root>;
/** A request the app makes in a shared scenario, which the host could read on the day it was kept. */
export type KeptRequest = { host: Host; method: string; route: string; body?: unknown };
/** The handler a request goes to: a chat, a host profile, a decision or an embedding. */
export type Host = 'theorem' | 'host' | 'decision' | 'embedding';

export type Client = {
  createHttpTransport: typeof createHttpTransport;
  createHostTransport: typeof createHostTransport;
  createDecisionTransport: typeof createDecisionTransport;
  createEmbeddingTransport: typeof createEmbeddingTransport;
  parseLiveServerEnvelope: typeof parseLiveServerEnvelope;
};

/**
 * What a reply does to the app. `read`: it has the message. `skipped`: it leaves out a line of a kind
 * it never knew. `lost`: the whole reply fails, or it drops a line of a kind it knows, such as a gate
 * the person must answer.
 */
export type Outcome = { is: 'read' | 'skipped' | 'lost'; why?: string };

export type OldApp = {
  version: number;
  roots: Roots;
  requests: KeptRequest[];
  client: Client;
  read(name: string, value: unknown): Promise<Outcome>;
};

const messageOf = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Loads a client that was made into one file. */
async function loadClient(code: string): Promise<Client> {
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  try {
    return await import(url);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function lineOutcome(sent: unknown, line: { type: string; error?: unknown }): Outcome {
  if (line.type === 'unsupported') return { is: 'skipped', why: 'a kind the app does not know' };
  if (line.type !== 'malformed') return { is: 'read' };
  // why: Nobody using the app sees a trace record.
  const trace = (sent as { type?: string }).type === 'trace';
  return { is: trace ? 'skipped' : 'lost', why: messageOf(line.error) };
}

/** Has `client` read `value` as the reply that carries the root `name`. */
async function readWith(client: Client, name: string, value: unknown): Promise<Outcome> {
  const answering = (body: unknown, status = 200) =>
    client.createHttpTransport({
      endpoint: 'https://host.test/api/theorem',
      fetch: () => Promise.resolve(new Response(JSON.stringify(body), { status })),
    });
  const conversation = 'c';
  const whole = async (read: Promise<unknown>): Promise<Outcome> => {
    try {
      await read;
      return { is: 'read' };
    } catch (err) {
      return { is: 'lost', why: messageOf(err) };
    }
  };
  switch (name) {
    case 'ConversationView':
      return whole(answering(value).conversation({ conversation }));
    case 'EarlierPage':
      return whole(answering(value).earlier?.({ conversation, before: 'b' }) ?? Promise.reject());
    case 'RewoundConversation':
      return whole(answering(value).rewind({ conversation, after: null }));
    case 'SteerReply':
      return whole(answering(value).steer({ turnId: 't', id: 'm', input: { text: 'x' } }));
    case 'ProfileInterface':
      return whole(answering({ interface: value }).describe());
    case 'HostErrorBody':
      return refusal(answering(value, 503).conversation({ conversation }));
    case 'NotifyLine': {
      let heard = false;
      const outcome = await whole(
        answering(value).notify?.({}, () => (heard = true), new AbortController().signal) ??
          Promise.reject(),
      );
      return outcome.is === 'read' && !heard ? { is: 'skipped', why: 'not heard' } : outcome;
    }
    case 'ChatLine': {
      const lines: ChatLine[] = [];
      try {
        await answering(value).turn({ input: { text: 'x' } }, (line) => lines.push(line));
      } catch {
        // why: Only an `error` line that was read ends a reply this way.
        return { is: 'read' };
      }
      return lineOutcome(value, lines[0]);
    }
    case 'LiveServerEnvelope': {
      const envelope = client.parseLiveServerEnvelope(JSON.stringify(value));
      return lineOutcome(value, envelope);
    }
    default:
      throw new Error(`no reply of the wire carries '${name}'`);
  }
}

/** A refusal is read when the app has the host's own words for it. */
async function refusal(reply: Promise<unknown>): Promise<Outcome> {
  try {
    await reply;
  } catch (err) {
    const { message, kind } = err as { message: string; kind?: string };
    return kind === 'bad_response' && message.includes('failed its wire check')
      ? { is: 'lost', why: message }
      : { is: 'read' };
  }
  return { is: 'lost', why: 'a refusal was read as a reply' };
}

const json = async (url: URL) => JSON.parse(await Deno.readTextFile(url));

/** The versions that are kept, oldest first. */
export function keptVersions(): number[] {
  return [...Deno.readDirSync(FOLDER)]
    .flatMap(({ name }) => (/^v\d+$/.test(name) ? [Number(name.slice(1))] : []))
    .sort((a, b) => a - b);
}

export async function oldApp(version: number): Promise<OldApp> {
  const [roots, requests, code] = await Promise.all([
    json(kept(version, 'wire.json')),
    json(kept(version, 'requests.json')),
    Deno.readTextFile(kept(version, 'reader.js.txt')),
  ]);
  const client = await loadClient(code);
  return {
    version,
    roots,
    requests,
    client,
    read: (name, value) => readWith(client, name, value),
  };
}
