import { assertEquals } from '@std/assert';
import { ERROR_KINDS, TheoremError } from '../../src/guardrails/error.ts';
import {
  caughtStatus,
  flushMintTrace,
  HTTP_BUSY,
  HTTP_METHOD,
  HTTP_NOT_FOUND,
  HTTP_OK,
  json,
  outputForModel,
} from '../../src/host/mod.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { resolveObservabilityPolicy } from '../../src/observability/resolve-policy.ts';
import { buildRecord, contentOf, type TraceRecord } from '../../src/observability/trace-record.ts';
import { startTrace } from '../../src/observability/trace-span.ts';
import { geminiModels } from '../fixtures/models.ts';
import { catalogedSink, catalogGate } from '../fixtures/trace-catalog.ts';

const CUTOUT_MS = 12;
const NANOS_PER_MS = 1_000_000n;

const CHAT = defineProfile({
  type: 'text',
  identity: { handle: 'chat', system: 'test' },
  tools: { allow: [] },
  id: 'chat',
  ...geminiModels('gemini35FlashLite'),
  inputs: { text: true },
});

async function heldTurn(): Promise<TraceRecord> {
  const tree = startTrace('invoke_agent chat', { attributes: { 'gen_ai.agent.name': 'chat' } });
  tree.root.end();
  return await buildRecord({
    spans: tree.collect(),
    policy: resolveObservabilityPolicy(undefined),
    metadata: { user: 'u1' },
  });
}

Deno.test('host reply helpers map status codes and JSON bodies', async () => {
  const res = json(HTTP_OK, { ok: true }, { 'Access-Control-Allow-Origin': '*' });
  assertEquals(res.status, HTTP_OK);
  assertEquals(await res.json(), { ok: true });
  assertEquals(caughtStatus(new Error('boom')), 500);
  assertEquals(caughtStatus(new DOMException('gone', 'AbortError')), 499);
});

Deno.test('caughtStatus replies with the status of the error kind', () => {
  const statuses = Object.fromEntries(
    ERROR_KINDS.map((kind) => [kind, caughtStatus(new TheoremError(kind, 'synthetic'))]),
  );
  assertEquals(statuses, {
    config: 500,
    request: 400,
    conflict: 409,
    not_found: 404,
    input: 422,
    action: 403,
    auth: 401,
    rate_limit: 429,
    busy: 503,
    unsupported: 422,
    unavailable: 503,
    bad_response: 502,
    network: 502,
    timeout: 504,
    safety: 422,
    blocked: 403,
    declined: 409,
    failed: 502,
    cancelled: 499,
    internal: 500,
  });
  assertEquals(HTTP_BUSY, 429);
  assertEquals(HTTP_METHOD, 405);
  assertEquals(HTTP_NOT_FOUND, 404);
});

Deno.test('flushMintTrace writes the held turn, then a cutout span under its root', async () => {
  const into: TraceRecord[] = [];
  const turn = await heldTurn();

  await flushMintTrace({
    profile: CHAT,
    held: [turn],
    app: { route: 'vinylator' },
    cutout: {
      ok: false,
      ms: CUTOUT_MS,
      url: 'https://cutout.example/v1/cut?key=secret',
      http: { status: 502 },
      error: 'cutout failed',
    },
    sink: catalogedSink(into),
  });

  const [first, second] = into;
  assertEquals(first, turn);
  const [span] = second?.spans ?? [];
  const [root] = turn.spans;
  assertEquals(span?.name, 'cutout');
  assertEquals(span?.traceId, root?.traceId);
  assertEquals(span?.parentSpanId, root?.spanId);
  assertEquals(span?.status, { code: 'ERROR' });
  assertEquals(span?.attributes['url.path'], '/v1/cut');
  assertEquals(
    span?.events.map((e) => e.name),
    ['theorem.upstream.row', 'exception'],
  );
  const failure = span?.events[1]?.attributes['exception.message'];
  assertEquals(second && contentOf(second, failure), 'cutout failed');
  assertEquals(
    BigInt(span?.endTimeUnixNano ?? 0) - BigInt(span?.startTimeUnixNano ?? 0),
    BigInt(CUTOUT_MS) * NANOS_PER_MS,
  );
  assertEquals(second?.metadata, { user: 'u1', app: { route: 'vinylator' } });
});

Deno.test('outputForModel leaves out the fields a schema keeps from the model, at any depth', () => {
  const schema = {
    type: 'object',
    properties: {
      name: { type: 'string' },
      photoUrl: { type: 'string', exposeToModel: false },
      tracks: {
        type: 'array',
        items: {
          type: 'object',
          properties: { title: { type: 'string' }, file: { type: 'string', exposeToModel: false } },
        },
      },
    },
  };
  const output = {
    name: 'Blue Train',
    photoUrl: 'https://covers.example/blue-train.jpg',
    tracks: [{ title: 'Moment\'s Notice', file: 'a1.flac' }],
  };
  assertEquals(outputForModel(schema, output), {
    name: 'Blue Train',
    tracks: [{ title: 'Moment\'s Notice' }],
  });
  assertEquals(output.photoUrl, 'https://covers.example/blue-train.jpg');
});

catalogGate();
