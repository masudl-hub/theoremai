import { assert, assertEquals } from '@std/assert';
import { wireRoots } from '../../scripts/gen-swift-wire.ts';
import type { ChatLine, ChatLineSink } from '../../web/src/client/transport.ts';
import {
  OLDEST_WIRE_VERSION,
  WIRE_VERSION,
  WIRE_VERSION_HEADER,
} from '../../web/src/client/wire-version.ts';
import { browserOf } from '../fixtures/browser.ts';
import { breaking } from './changes.ts';
import { messages, refusals } from './freeze.ts';
import { keptVersions, type OldApp, oldApp } from './old-app.ts';
import { placed } from './places.ts';
import { type Handler, SERVERS } from './servers.ts';

const SHOWN = 20;

/** Fails with each fault on a line, and with what to do about them. */
function noFaults(app: OldApp, faults: string[], what: string): void {
  const all = [...new Set(faults)];
  if (all.length === 0) return;
  const more = all.length > SHOWN ? [`  and ${all.length - SHOWN} more`] : [];
  throw new Error(
    [
      `This change breaks the installed apps of wire version ${app.version}: ${what}`,
      ...all.slice(0, SHOWN).map((fault) => `  ${fault}`),
      ...more,
      'Keep what the app knows, and add beside it. The rule is in swift/old-app/README.md.',
    ].join('\n'),
  );
}

const apps = await Promise.all(keptVersions().map(oldApp));
const served = apps.filter(({ version }) => version >= OLDEST_WIRE_VERSION);
const now = messages();
const schemas = new Map(wireRoots().map(({ name, schema }) => [name, schema]));

Deno.test('the app of each wire version the host serves is kept', () => {
  const versions = [];
  for (let version = OLDEST_WIRE_VERSION; version <= WIRE_VERSION; version++)
    versions.push(version);
  assertEquals(
    served.map(({ version }) => version),
    versions,
    'Keep the app of the new wire version: deno run -A tests/old-app/freeze.ts',
  );
});

for (const app of served) {
  const v = `the app of wire ${app.version}`;

  Deno.test(`${v}: the wire has all that it had, as the app knows it`, () => {
    const faults = Object.entries(app.roots).flatMap(([name, { side, json }]) => {
      const next = now[name];
      if (!next) return [`${name}: the message is gone`];
      const verb = side === 'sent' ? 'the app sends' : 'the app reads';
      return breaking(side, json, next.json).map(
        ({ at, what }) => `${name} (${verb} it) ${at}: ${what}`,
      );
    });
    noFaults(app, faults, 'the schemas changed.');
  });

  Deno.test(`${v}: the host takes each message the app can send`, () => {
    const faults = Object.entries(app.roots).flatMap(([name, { side, json, refused = [] }]) => {
      const schema = schemas.get(name);
      if (side !== 'sent' || !schema) return [];
      return refusals(schema, placed(json))
        .filter((at) => !refused.includes(at))
        .map((at) => `${name} ${at}: the host refuses it`);
    });
    noFaults(app, faults, 'the host refuses what the app sends.');
  });

  Deno.test(`${v}: the app reads each message the host can send`, async () => {
    const faults: string[] = [];
    for (const [name, { side, json }] of Object.entries(now)) {
      const old = app.roots[name];
      const schema = schemas.get(name);
      if (side !== 'read' || !old || !schema) continue;
      const known = new Set(placed(old.json).flatMap(({ at, added }) => (added ? [] : [at])));
      let sent = 0;
      for (const { at, value, added } of placed(json)) {
        if (added || !schema.safeParse(value).success) continue;
        sent += 1;
        const { is, why } = await app.read(name, value);
        // why: The app may leave out a line of a kind it never knew. It may not leave out one it knew.
        if (is === 'lost' || (is === 'skipped' && known.has(at)))
          faults.push(`${name} ${at}: ${is}, ${why}`);
      }
      assert(sent > 0, `no message was made for ${name}`);
    }
    noFaults(app, faults, 'the app cannot read what the host sends.');
  });

  Deno.test(`${v}: the host serves each request the app makes`, async () => {
    const faults: string[] = [];
    for (const { host, method, route, body } of app.requests) {
      const answer = await SERVERS[host]()(
        new Request(`https://host.test/api/${host}${route && `/${route}`}`, {
          method,
          headers: {
            'content-type': 'application/json',
            [WIRE_VERSION_HEADER]: String(app.version),
          },
          ...(body === undefined ? {} : { body: JSON.stringify(body) }),
        }),
      );
      const fault = await unread(answer, route === 'notify');
      if (fault) faults.push(`${method} ${host}/${route} ${JSON.stringify(body)}: ${fault}`);
    }
    noFaults(app, faults, 'the host refuses a request it served.');
  });

  Deno.test(`${v}: a chat goes through on the host as it is now`, () => through(app, chatRun));
  Deno.test(`${v}: a host profile's calls go through`, () => through(app, hostRun));
  Deno.test(`${v}: a decision and an embedding go through`, () => through(app, actionRun));
}

Deno.test('wire 1: what the app does with each thing a later host could add', async () => {
  const [app] = apps;
  assertEquals(app?.version, 1);
  const found: Record<string, unknown> = {};
  for (const [name, { side, json }] of Object.entries(app?.roots ?? {})) {
    if (side !== 'read') continue;
    const counts: Record<string, Record<string, number>> = {};
    for (const { value, added } of placed(json)) {
      if (!added) continue;
      const { is = '', why = '' } = (await app?.read(name, value)) ?? {};
      // why: The sample itself is wrong: JSON Schema does not say that this text is a date.
      if (is === 'lost' && why.includes('invalid_format')) continue;
      const count = counts[added] ?? {};
      counts[added] = { ...count, [is]: (count[is] ?? 0) + 1 };
    }
    found[name] = counts;
  }
  // invariant: The kept app never changes, so neither do these. `lost` is what a later host must not add.
  assertEquals(found, {
    HostErrorBody: { field: { read: 3 }, word: { lost: 3 } },
    ChatLine: {
      field: { read: 211 },
      word: { read: 61, lost: 23 },
      kind: { lost: 4, read: 10, skipped: 1 },
    },
    NotifyLine: { field: { read: 1 } },
    ConversationView: {
      field: { read: 631 },
      kind: { read: 48 },
      word: { read: 222 },
    },
    EarlierPage: { field: { read: 140 }, kind: { read: 11 }, word: { read: 46 } },
    RewoundConversation: {
      field: { read: 632 },
      kind: { read: 48 },
      word: { read: 222 },
    },
    SteerReply: { field: { read: 2 } },
    LiveServerEnvelope: {
      field: { read: 22 },
      word: { read: 13, lost: 2 },
      kind: { lost: 1, skipped: 1 },
    },
    ProfileInterface: { field: { read: 259 }, word: { read: 2303 }, kind: { lost: 1 } },
  });
});

/**
 * Why the host did not read a request, if it did not. A host that read one and refused it says why
 * by a copy key, as `session.conversation_unknown`. One that could not read it has no words for it.
 */
async function unread(answer: Response, stays: boolean): Promise<string | undefined> {
  if (answer.ok) {
    // why: `/notify` stays open, so nothing ends it but the reader.
    if (stays) {
      await answer.body?.cancel();
      return undefined;
    }
    const lines = (await answer.text()).split('\n');
    return lines.find((line) => line.startsWith('{"type":"error"'));
  }
  const text = await answer.text();
  const { errorCopy } = JSON.parse(text);
  const keys = [errorCopy ?? []].flat().map(({ key }: { key: string }) => key);
  if (keys.length > 0 && !keys.includes('session.app_outdated')) return undefined;
  return `${answer.status} ${text}`;
}

function toward(app: OldApp, handler: Handler) {
  assert(app.version >= OLDEST_WIRE_VERSION);
  return { endpoint: 'https://host.test/api/x', fetch: browserOf(handler), sendWireVersion: true };
}

/** Keeps the lines the app read, and fails on one it could not. */
function reading() {
  const lines: ChatLine[] = [];
  return {
    lines,
    on: ((line) => {
      if (line.type === 'malformed') throw line.error;
      if (line.type === 'unsupported') throw new Error(`the app does not know '${line.received}'`);
      lines.push(line);
    }) satisfies ChatLineSink,
    types: () => new Set(lines.map(({ type }) => type)),
    ref: () => lines.findLast((line) => line.type === 'conversation')?.ref ?? '',
    gate: () => {
      const paused = lines.findLast((line) => line.type === 'tool' && line.tool.phase === 'gate');
      assert(paused?.type === 'tool' && paused.tool.operationId, 'no call waits');
      return { gateId: paused.tool.callId, operationId: paused.tool.operationId };
    },
  };
}

/** Runs the app against the host, and says that a failure is an installed app's. */
async function through(app: OldApp, run: (app: OldApp) => Promise<void>): Promise<void> {
  await run(app).catch((err) => {
    noFaults(app, [err instanceof Error ? err.message : String(err)], 'a run on the host fails.');
  });
}

/** The label of the refusal that `call` ends with. */
const refusal = (call: Promise<unknown>) =>
  call.then(
    () => 'none',
    (err) => err.copy?.key ?? err.message,
  );

async function chatRun(app: OldApp): Promise<void> {
  const chat = app.client.createHttpTransport(toward(app, SERVERS.theorem()));
  assertEquals((await chat.describe()).type, 'text');

  const first = reading();
  await chat.turn({ input: { text: 'use old_app_look' }, turnId: 't1', id: 'm1' }, first.on);
  for (const type of ['conversation', 'tool', 'text', 'tokens', 'done'] as const)
    assert(first.types().has(type), `the reply has no '${type}' line`);

  const asks = reading();
  const conversation = first.ref();
  await chat.turn({ input: { text: 'use old_app_delete' }, conversation }, asks.on);
  const paused = await chat.conversation({ conversation: asks.ref() });
  assert('paused' in paused && paused.paused, 'the view does not show the call that waits');

  const goesOn = reading();
  await chat.invoke({ ...asks.gate(), decision: 'approve', conversation: asks.ref() }, goesOn.on);
  assert(goesOn.types().has('text'), 'the reply did not go on after the approval');

  const view = await chat.conversation({ conversation: goesOn.ref() });
  assertEquals(view.transcript.filter(({ kind }) => kind === 'user-text').length, 2);
  await chat.follow?.({ conversation: goesOn.ref() }, () => {
    throw new Error('an ended reply is followed');
  });
  const push = new AbortController();
  await chat.notify?.({}, () => push.abort(), push.signal).catch(() => undefined);
  assert(push.signal.aborted, 'the push did not say that the chat changed');
  const late = { conversation: goesOn.ref(), turnId: 't1' };
  assertEquals(await refusal(chat.stop(late)), 'session.turn_ended');
  assertEquals(
    await refusal(chat.steer({ ...late, id: 's1', input: { text: 'Wait' } })),
    'session.turn_ended',
  );

  const cut = await chat.rewind({ conversation: goesOn.ref(), after: null });
  assertEquals(cut.view.transcript, []);

  const failure = await chat.turn({ input: { text: 'fail' } }, reading().on).then(
    () => undefined,
    (err) => err,
  );
  assertEquals(typeof failure?.publicMessage, 'string');
}

async function hostRun(app: OldApp): Promise<void> {
  const host = app.client.createHostTransport(toward(app, SERVERS.host()));
  assertEquals((await host.describe()).tools.length, 2);
  const called = reading();
  await host.call({ name: 'old_app_look', input: { q: 'fern' } }, called.on);
  assert(called.types().has('done'));
  const asks = reading();
  await host.call({ name: 'old_app_delete', input: { q: 'fern' } }, asks.on);
  const goesOn = reading();
  await host.invoke({ ...asks.gate(), decision: 'approve' }, goesOn.on);
  assert(goesOn.types().has('done'));
}

async function actionRun(app: OldApp): Promise<void> {
  const decision = app.client.createDecisionTransport(toward(app, SERVERS.decision()));
  assertEquals((await decision.describe()).type, 'decision');
  assertEquals(Object.keys((await decision.decide({ state: 'wilted' })).result.answers), ['next']);
  const embedding = app.client.createEmbeddingTransport(toward(app, SERVERS.embedding()));
  assertEquals((await embedding.describe()).type, 'embedding');
  assertEquals((await embedding.embed(['fern'])).result.embeddings.length, 1);
}
