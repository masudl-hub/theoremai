/**
 * Keeps the app of the wire version the code has now, in `swift/old-app/v<version>/built/`:
 *
 * - `wire.json`: what the app sends and reads, as JSON Schema
 * - `requests.json`: requests its client made in the shared scenarios
 * - `reader.js.txt`: the client that reads the replies, as one file
 *
 * Run it once for each wire version, on the day the first app that speaks it ships:
 *
 *     deno run -A tests/old-app/freeze.ts
 *
 * It stops when the version is kept already. The kept files are the installed app. A test that fails
 * on them is a fault in the change, not in the files.
 *
 * @module
 */

import type { z } from '../../mod.ts';
import { wireRoots } from '../../scripts/gen-swift-wire.ts';
import { WIRE_VERSION } from '../../web/src/client/wire-version.ts';
import { type Host, type KeptRequest, kept, type Roots, type Side } from './old-app.ts';
import { isObject, type Placed, placed } from './places.ts';

const REPO = new URL('../../', import.meta.url);
const HOSTS: Host[] = ['theorem', 'host', 'decision', 'embedding'];
const SENT = /(Request|Result|Message)$/;

/** The side of each message. A part that both sides hold, as `UserPart`, is in the messages that carry it. */
const sideOf = (name: string): Side => (SENT.test(name) ? 'sent' : 'read');
const READ = [
  'ChatLine',
  'NotifyLine',
  'ConversationView',
  'EarlierPage',
  'RewoundConversation',
  'SteerReply',
  'LiveServerEnvelope',
  'ProfileInterface',
  'HostErrorBody',
];

/** The places whose message `schema` refuses. */
export function refusals(schema: z.ZodType, messages: Placed[]): string[] {
  const refused = messages.filter(({ added, value }) => !added && !schema.safeParse(value).success);
  return [...new Set(refused.map(({ at }) => at))];
}

/** The messages of the wire as it is now. The parts in them are not messages of their own. */
export function messages(): Roots {
  return Object.fromEntries(
    wireRoots()
      .filter(({ name }) => READ.includes(name) || (SENT.test(name) && name !== 'HistoryMessage'))
      .map(({ name, json, schema }) => {
        const side = sideOf(name);
        const refused = refusals(schema, placed(json));
        return [name, { side, json, ...(side === 'sent' && { refused }) }];
      }),
  );
}

/** The fields and kinds of a value, without its words: two requests with one shape test one thing. */
function shape(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(shape);
  if (!isObject(value)) return typeof value;
  return Object.fromEntries(
    Object.entries(value)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, held]) => [key, ['kind', 'type', 'mode'].includes(key) ? held : shape(held)]),
  );
}

type Sent = { method: string; path: string; body?: unknown };

function sentIn(value: unknown): Sent[] {
  if (Array.isArray(value)) return value.flatMap(sentIn);
  if (!isObject(value)) return [];
  const own = Array.isArray(value.sent) ? (value.sent as Sent[]) : [];
  return [
    ...own,
    ...Object.entries(value).flatMap(([key, held]) => (key === 'sent' ? [] : sentIn(held))),
  ];
}

/** One request of each shape that the client makes in the shared scenarios. */
async function requests(): Promise<KeptRequest[]> {
  const found = new Map<string, KeptRequest>();
  for (const folder of ['chat', 'controllers']) {
    const from = new URL(`swift/scenarios/built/${folder}/`, REPO);
    const files = [...Deno.readDirSync(from)].map(({ name }) => name).sort();
    for (const file of files) {
      for (const sent of sentIn(JSON.parse(await Deno.readTextFile(new URL(file, from))))) {
        const [, host, route = ''] = /^\/api\/(\w+)(?:\/([\w-]+))?$/.exec(sent.path) ?? [];
        // why: `two` is a second endpoint a scenario moves its page to, not a route.
        if (!HOSTS.includes(host as Host) || route === 'two') continue;
        const request = { host: host as Host, method: sent.method, route, body: sent.body };
        const key = JSON.stringify([host, sent.method, route, shape(sent.body)]);
        if (!found.has(key)) found.set(key, request);
      }
    }
  }
  return [...found].sort(([a], [b]) => a.localeCompare(b)).map(([, request]) => request);
}

/** The client of now, made into one file. */
async function bundled(): Promise<string> {
  const { success, stdout, stderr } = await new Deno.Command(Deno.execPath(), {
    args: ['bundle', '--quiet', '--platform', 'browser', '--minify', 'tests/old-app/reader.ts'],
    cwd: REPO,
  }).output();
  if (!success) throw new Error(new TextDecoder().decode(stderr));
  return new TextDecoder().decode(stdout);
}

if (import.meta.main) {
  const folder = kept(WIRE_VERSION);
  const isKept = await Deno.stat(folder).then(
    () => true,
    () => false,
  );
  if (isKept) {
    console.error(
      `Wire ${WIRE_VERSION} is kept already. A change that breaks it needs a new wire version.`,
    );
    Deno.exit(1);
  }
  const files = {
    'wire.json': `${JSON.stringify(messages())}\n`,
    'requests.json': `${JSON.stringify(await requests(), null, 1)}\n`,
    'reader.js.txt': await bundled(),
  };
  await Deno.mkdir(folder, { recursive: true });
  for (const [file, text] of Object.entries(files)) {
    await Deno.writeTextFile(kept(WIRE_VERSION, file), text);
  }
}
