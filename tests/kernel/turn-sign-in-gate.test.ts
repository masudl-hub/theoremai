import { createTestKernelScope } from '../fixtures/provider-scope.ts';
import { runScopedTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assertEquals } from '@std/assert';
import { z } from 'zod';
import { memoryCredentialSource } from '../../src/kernel/auth/credential-source.ts';
import type { ToolCredential } from '../../src/kernel/auth/types.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { KernelScope } from '../../src/kernel/scope.ts';
import { executeRegisteredTool } from '../../src/kernel/tools/mod.ts';
import type { FunctionToolDef, ToolAuthConfig } from '../../src/kernel/tools/types.ts';
import type { ModelRequest, TurnEvent, TurnModel, TurnRequest } from '../../src/kernel/types.ts';
import { failureOf, finalStop, lastTool, toolEventsOf } from '../fixtures/events.ts';
import { geminiModels } from '../fixtures/models.ts';

const PROFILE = 'scheduled';
const TOOL = 'read_agenda';
const AUTH: ToolAuthConfig = { slot: 'agenda', service: 'Agenda', type: 'oauth2' };
/** What the failure names: the sign-in that is missing. */
const SIGN_IN = { slot: AUTH.slot, service: AUTH.service };
const TOKEN = 'agenda-token-sentinel';

const profile = defineProfile({
  type: 'text',
  id: PROFILE,
  identity: { handle: PROFILE, system: 'You help.' },
  ...geminiModels('gemini35FlashLite'),
  maxSteps: 4,
  tools: { allow: [TOOL] },
  inputs: { text: true },
});

function scopeWith(auth: FunctionToolDef['auth']): KernelScope {
  const scope = createTestKernelScope();
  scope.tools.register({
    type: 'function',
    name: TOOL,
    description: "Reads the day's agenda.",
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.strictObject({}),
    output: z.object({ status: z.number() }),
    auth,
    handler: async (_input, ctx) => {
      if (!ctx.signedInFetch) throw new Error('no signed-in fetch');
      const response = await ctx.signedInFetch('https://agenda.example/today');
      return { status: response.status };
    },
  } as FunctionToolDef);
  scope.profiles.register(profile);
  return scope;
}

/** A turn whose model reads the agenda, then answers; nobody is signed in. */
async function turn(auth: FunctionToolDef['auth'], request: Pick<TurnRequest, 'signInGate'>) {
  const seen: ModelRequest[] = [];
  const model: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      seen.push(req);
      if (seen.length === 1) {
        yield { type: 'tool', tool: { name: TOOL, callId: 'call_1', arguments: {} } };
        return;
      }
      yield { type: 'text', text: 'Time to water.' };
    },
  };
  const events = await Array.fromAsync(
    runScopedTurn(
      scopeWith(auth),
      {
        profile: PROFILE,
        input: { text: 'Go' },
        credentials: memoryCredentialSource({}),
        ...request,
      },
      model,
    ),
  );
  return { events, steps: seen.length };
}

/** One call that holds `credential`, in a turn that waits for no one. */
async function call(credential: ToolCredential, respond: () => Response) {
  let sent = 0;
  const events: TurnEvent[] = [];
  const exec = executeRegisteredTool({
    tools: scopeWith(AUTH).tools,
    profile,
    name: TOOL,
    input: {},
    callId: 'call_1',
    ctx: {
      credentials: memoryCredentialSource({ agenda: credential }),
      signInGate: 'fail',
      resolveHost: () => Promise.resolve(['93.184.216.34']),
      fetch: () => {
        sent += 1;
        return Promise.resolve(respond());
      },
    },
  });
  for (;;) {
    const next = await exec.next();
    if (next.done) return { events, settlement: next.value, sent };
    events.push(next.value);
  }
}

Deno.test('a turn stops on the sign-in gate unless it says otherwise', async () => {
  for (const request of [{}, { signInGate: 'hold' as const }]) {
    const { events, steps } = await turn(AUTH, request);
    assertEquals(toolEventsOf(events, 'gate')[0]?.gate.kind, 'auth');
    assertEquals(finalStop(events)?.kind, 'gate');
    assertEquals(steps, 1);
  }
});

Deno.test("under signInGate 'fail' the call fails and the turn goes on to its answer", async () => {
  // why: a tool may pick its sign-in per call, and the turn's setting must reach that pick too.
  for (const auth of [AUTH, () => AUTH]) {
    const { events, steps } = await turn(auth, { signInGate: 'fail' });
    assertEquals(toolEventsOf(events, 'gate').length, 0);
    const failure = failureOf(lastTool(events, TOOL));
    assertEquals(
      { code: failure?.code, kind: failure?.kind, details: failure?.details },
      { code: 'not_authorized', kind: 'auth', details: SIGN_IN },
    );
    assertEquals(finalStop(events)?.kind === 'gate', false);
    assertEquals(steps, 2);
  }
});

Deno.test("signInGate 'fail' leaves a tool that reports to the model alone", async () => {
  const { events, steps } = await turn(
    { ...AUTH, onUnauthenticated: 'report_to_model' },
    { signInGate: 'fail' },
  );
  assertEquals(lastTool(events, TOOL)?.phase, 'complete');
  assertEquals(steps, 2);
});

Deno.test("under signInGate 'fail' an expired token fails its call before anything is sent", async () => {
  const { events, settlement, sent } = await call(
    {
      type: 'oauth2',
      issuer: 'https://auth.agenda.example',
      resource: 'https://agenda.example',
      accessToken: TOKEN,
      tokenEndpoint: 'https://auth.agenda.example/token',
      clientId: 'client',
      expiresAt: Date.now() - 1000,
    },
    () => new Response('{}'),
  );
  assertEquals(toolEventsOf(events, 'gate').length, 0);
  assertEquals(settlement.failure?.code, 'not_authorized');
  assertEquals(settlement.failure?.details, SIGN_IN);
  assertEquals(settlement.callNotStarted, true);
  assertEquals(sent, 0);
});

Deno.test("under signInGate 'fail' a refused key fails as a call that started", async () => {
  const { events, settlement, sent } = await call(
    { type: 'bearer', token: TOKEN },
    () => new Response('{}', { status: 401 }),
  );
  assertEquals(toolEventsOf(events, 'gate').length, 0);
  assertEquals(settlement.failure?.code, 'not_authorized');
  assertEquals(settlement.failure?.details, SIGN_IN);
  assertEquals(settlement.callNotStarted, undefined);
  assertEquals(sent, 1);
  assertEquals(JSON.stringify({ events, settlement }).includes(TOKEN), false);
});
