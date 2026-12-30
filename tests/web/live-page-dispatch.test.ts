import { assert, assertEquals, assertRejects } from '@std/assert';
import {
  createKernelScope,
  geminiProvider,
  type TurnEvent,
  toolOutputPartSchema,
  z,
} from '../../mod.ts';
import {
  createMemoryPageToolBroker,
  createMemorySessionStore,
  createTheoremSessionBoundary,
  sessionPageDispatch,
  sessionStateStore,
  sessionToolCoordinator,
} from '../../web/src/server/mod.ts';
import { MockLiveWebSocket } from '../fixtures/live-socket.ts';
import { HOST_BINDINGS } from '../fixtures/models.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

/** The model ends its turn right after it calls a tool, before any answer (probed on Gemini Live). */
const TURN_ENDS = { serverContent: { turnComplete: true } };

Deno.test('native live approval dispatch uses saved prepared input and settles one authoritative result', async () => {
  const scope = createKernelScope();
  scope.providers.register(geminiProvider);
  scope.tools.register({
    type: 'function',
    name: 'page_write',
    description: 'Write on the page',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    answeredBy: 'page',
    input: z.object({ id: z.string() }),
    output: z.object({ ok: z.boolean() }),
    preTool: () => ({ mutate: { input: { id: 'prepared' } }, confirm: true }),
  });
  scope.profiles.register({
    id: 'live_page',
    type: 'live',
    identity: { handle: 'Live' },
    models: { default: { ...HOST_BINDINGS.gemini31FlashLive, keySlot: 'key' } },
    live: { voice: 'Aoede', ingress: { text: true } },
    tools: { allow: ['page_write'] },
  });
  const store = createMemorySessionStore();
  const boundary = await createTheoremSessionBoundary({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    request: new Request('https://live.test'),
    session: () => 'owner',
    sessionStore: store,
  });
  const socket = new MockLiveWebSocket();
  const session = await scope.runSession(
    {
      profile: 'live_page',
      execution: boundary.toolExecution,
      pageExecution: boundary.pageExecution,
    },
    {
      vault: { key: 'fixture' },
      openWebSocket: () => {
        queueMicrotask(() => socket.open());
        return Promise.resolve(socket as unknown as WebSocket);
      },
    },
  );
  // The kernel mints the call's id; the wire's id ('call') never reaches the host.
  const called = Promise.withResolvers<string>();
  const turnEnded = Promise.withResolvers<void>();
  let effects = 0;
  const events: TurnEvent[] = [];
  const drain = (async () => {
    for await (const event of session.events()) {
      events.push(event);
      if (event.type === 'done') turnEnded.resolve();
      if (event.type !== 'tool') continue;
      if (event.tool.phase === undefined) called.resolve(event.tool.callId);
      if (event.tool.phase !== 'dispatch') continue;
      const grant = event.tool;
      assert(grant.operationId);
      assertEquals(grant.arguments, { id: 'prepared' });
      const operation = (await store.load('owner'))?.state.operations[grant.operationId];
      assert(operation?.status === 'running');
      assertEquals(operation.invocation?.preparedInput, { id: 'prepared' });
      effects++;
      const result = {
        callId: grant.callId,
        operationId: grant.operationId,
        grantId: grant.grantId,
        page: { output: { ok: true } },
      };
      await boundary.answerPageResult(result);
      await boundary.answerPageResult(result);
    }
  })();
  try {
    socket.deliver({
      toolCall: { functionCalls: [{ id: 'call', name: 'page_write', args: { id: 'original' } }] },
    });
    socket.deliver(TURN_ENDS);
    const callId = await called.promise;
    await turnEnded.promise;
    assert(callId !== 'call');
    const held = await session.executeTool({ callId });
    assertEquals(held.gated?.kind, 'confirmation');
    assertEquals(held.gated?.preparedArguments, { id: 'prepared' });
    const completed = await session.executeTool({ callId, decision: 'approve' });
    assertEquals(completed.outputRaw, { ok: true });
    assertEquals(effects, 1);
    await assertRejects(() => session.executeTool({ callId }));
    const responses = socket.sent.flatMap(
      (frame) => JSON.parse(frame).toolResponse?.functionResponses ?? [],
    );
    assertEquals(responses.length, 1);
    // The wire hears its own id back.
    assertEquals(responses[0].id, 'call');
    const operation = Object.values((await store.load('owner'))?.state.operations ?? {})[0];
    assertEquals(operation.status, 'settled');
  } finally {
    socket.close();
    await session.close();
    await drain;
  }
  assert(events.some((event) => event.type === 'tool' && event.tool.phase === 'complete'));
});

Deno.test('a page tool run by a brain process: the relay hands the page its grant and settles the call', async () => {
  const scope = createKernelScope();
  scope.providers.register(geminiProvider);
  scope.tools.register({
    type: 'function',
    name: 'page_mark',
    description: 'Mark the page',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    answeredBy: 'page',
    input: z.object({ id: z.string() }),
    output: z.object({ ok: z.boolean() }),
  });
  scope.profiles.register({
    id: 'live_split',
    type: 'live',
    identity: { handle: 'Live' },
    models: { default: { ...HOST_BINDINGS.gemini31FlashLive, keySlot: 'key' } },
    live: { voice: 'Aoede', ingress: { text: true } },
    tools: { allow: ['page_mark'] },
  });
  // The store and the page broker are what the two processes share.
  const shared = createMemorySessionStore();
  const broker = createMemoryPageToolBroker();
  const state = () => sessionStateStore(shared, 30 * 60_000, TEST_OPERATION_RETENTION_MS);
  const brain = {
    execution: sessionToolCoordinator(state(), 'owner'),
    page: sessionPageDispatch(state(), 'owner', broker),
  };
  const relay = { page: sessionPageDispatch(state(), 'owner', broker) };

  const socket = new MockLiveWebSocket();
  const session = await scope.runSession(
    { profile: 'live_split' },
    {
      vault: { key: 'fixture' },
      openWebSocket: () => {
        queueMicrotask(() => socket.open());
        return Promise.resolve(socket as unknown as WebSocket);
      },
    },
  );
  const called = Promise.withResolvers<{ callId: string; operationId?: string }>();
  const turnEnded = Promise.withResolvers<void>();
  const drain = (async () => {
    for await (const event of session.events()) {
      if (event.type === 'done') turnEnded.resolve();
      if (event.type === 'tool' && event.tool.phase === undefined) {
        called.resolve({ callId: event.tool.callId, operationId: event.tool.operationId });
      }
    }
  })();
  try {
    socket.deliver({
      toolCall: { functionCalls: [{ id: 'call', name: 'page_mark', args: { id: 'x' } }] },
    });
    socket.deliver(TURN_ENDS);
    const { callId, operationId } = await called.promise;
    await turnEnded.promise;
    assert(operationId);
    const ran: TurnEvent[] = [];
    for await (const event of scope.invokeTool({
      profile: 'live_split',
      name: 'page_mark',
      callId,
      operationId,
      input: { id: 'x' },
      execution: brain.execution,
      pageExecution: brain.page.execution,
    })) {
      ran.push(event);
      if (event.type !== 'tool' || event.tool.phase !== 'dispatch') continue;
      // The relay pushes this grant to the page; the page's answer comes back to the relay.
      await relay.page.answer({
        callId,
        operationId,
        grantId: event.tool.grantId,
        page: { output: { ok: true } },
      });
    }
    const settled = await session.answerToolCall({ callId, events: ran });
    assertEquals(settled.outputRaw, { ok: true });
    const responses = socket.sent.flatMap(
      (frame) => JSON.parse(frame).toolResponse?.functionResponses ?? [],
    );
    assertEquals(
      responses.map((response: { id: string }) => response.id),
      ['call'],
    );
    assertEquals((await state().read('owner')).operations[operationId]?.status, 'settled');
  } finally {
    socket.close();
    await session.close();
    await drain;
  }
});

Deno.test('an always_confirm page tool run by a brain process: the gate, then the grant, then one settled call', async () => {
  const scope = createKernelScope();
  scope.providers.register(geminiProvider);
  scope.tools.register({
    type: 'function',
    name: 'page_mark',
    description: 'Mark the page',
    category: 'test',
    access: 'read-write',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'always_confirm',
    answeredBy: 'page',
    input: z.object({ id: z.string() }),
    output: z.object({ ok: z.boolean() }),
  });
  scope.profiles.register({
    id: 'live_split_ask',
    type: 'live',
    identity: { handle: 'Live' },
    models: { default: { ...HOST_BINDINGS.gemini31FlashLive, keySlot: 'key' } },
    live: { voice: 'Aoede', ingress: { text: true } },
    tools: { allow: ['page_mark'] },
  });
  // The store and the page broker are what the two processes share.
  const shared = createMemorySessionStore();
  const broker = createMemoryPageToolBroker();
  const state = () => sessionStateStore(shared, 30 * 60_000, TEST_OPERATION_RETENTION_MS);
  const brain = {
    execution: sessionToolCoordinator(state(), 'owner'),
    page: sessionPageDispatch(state(), 'owner', broker),
  };
  const relay = { page: sessionPageDispatch(state(), 'owner', broker) };

  const socket = new MockLiveWebSocket();
  const session = await scope.runSession(
    { profile: 'live_split_ask' },
    {
      vault: { key: 'fixture' },
      openWebSocket: () => {
        queueMicrotask(() => socket.open());
        return Promise.resolve(socket as unknown as WebSocket);
      },
    },
  );
  const called = Promise.withResolvers<{ callId: string; operationId?: string }>();
  const turnEnded = Promise.withResolvers<void>();
  const drain = (async () => {
    for await (const event of session.events()) {
      if (event.type === 'done') turnEnded.resolve();
      if (event.type === 'tool' && event.tool.phase === undefined) {
        called.resolve({ callId: event.tool.callId, operationId: event.tool.operationId });
      }
    }
  })();
  try {
    socket.deliver({
      toolCall: { functionCalls: [{ id: 'call', name: 'page_mark', args: { id: 'x' } }] },
    });
    socket.deliver(TURN_ENDS);
    const { callId, operationId } = await called.promise;
    await turnEnded.promise;
    assert(operationId);
    const run = async (resume?: { granted: true }) => {
      const ran: TurnEvent[] = [];
      for await (const event of scope.invokeTool({
        profile: 'live_split_ask',
        name: 'page_mark',
        callId,
        operationId,
        input: { id: 'x' },
        execution: brain.execution,
        pageExecution: brain.page.execution,
        ...(resume ? { resume } : {}),
      })) {
        ran.push(event);
        if (event.type !== 'tool' || event.tool.phase !== 'dispatch') continue;
        await relay.page.answer({
          callId,
          operationId,
          grantId: event.tool.grantId,
          page: { output: { ok: true } },
        });
      }
      return ran;
    };
    const asked = await run();
    const gates = asked.flatMap((e) =>
      e.type === 'tool' && e.tool.phase === 'gate' ? [e.tool.gate.kind] : [],
    );
    assertEquals(gates, ['permission']);
    assert(!asked.some((e) => e.type === 'tool' && e.tool.phase === 'dispatch'));
    const held = await session.answerToolCall({ callId, events: asked });
    assert(held.gated);
    // The page approved: the tool server runs the call again with the approval.
    const ran = await run({ granted: true });
    const settled = await session.answerToolCall({ callId, events: ran });
    assertEquals(settled.outputRaw, { ok: true });
    const responses = socket.sent.flatMap(
      (frame) => JSON.parse(frame).toolResponse?.functionResponses ?? [],
    );
    assertEquals(
      responses.map((response: { id: string }) => response.id),
      ['call'],
    );
    assertEquals((await state().read('owner')).operations[operationId]?.status, 'settled');
    // An approval is for that one call: the next call asks again.
    const again = [];
    for await (const event of scope.invokeTool({
      profile: 'live_split_ask',
      name: 'page_mark',
      callId: 'call-2',
      operationId: `${operationId}-2`,
      input: { id: 'y' },
      execution: brain.execution,
      pageExecution: brain.page.execution,
    })) {
      again.push(event);
    }
    assertEquals(
      again.flatMap((e) =>
        e.type === 'tool' && e.tool.phase === 'gate' ? [e.tool.gate.kind] : [],
      ),
      ['permission'],
    );
  } finally {
    socket.close();
    await session.close();
    await drain;
  }
});

Deno.test('a page tool run by a brain process that answers with a picture: Gemini Live reads the response, then the picture as a user turn', async () => {
  const scope = createKernelScope();
  scope.providers.register(geminiProvider);
  scope.tools.register({
    type: 'function',
    name: 'page_look',
    description: 'Look at the page',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    answeredBy: 'page',
    input: z.object({}),
    output: z.object({ seen: z.boolean(), parts: z.array(toolOutputPartSchema) }),
  });
  scope.profiles.register({
    id: 'live_look',
    type: 'live',
    identity: { handle: 'Live' },
    models: { default: { ...HOST_BINDINGS.gemini31FlashLive, keySlot: 'key' } },
    live: { voice: 'Aoede', ingress: { text: true } },
    tools: { allow: ['page_look'] },
  });
  const shared = createMemorySessionStore();
  const broker = createMemoryPageToolBroker();
  const state = () => sessionStateStore(shared, 30 * 60_000, TEST_OPERATION_RETENTION_MS);
  const brain = {
    execution: sessionToolCoordinator(state(), 'owner'),
    page: sessionPageDispatch(state(), 'owner', broker),
  };
  const relay = { page: sessionPageDispatch(state(), 'owner', broker) };
  const socket = new MockLiveWebSocket();
  const session = await scope.runSession(
    { profile: 'live_look' },
    {
      vault: { key: 'fixture' },
      openWebSocket: () => {
        queueMicrotask(() => socket.open());
        return Promise.resolve(socket as unknown as WebSocket);
      },
    },
  );
  const called = Promise.withResolvers<{ callId: string; operationId?: string }>();
  const turnEnded = Promise.withResolvers<void>();
  const drain = (async () => {
    for await (const event of session.events()) {
      if (event.type === 'done') turnEnded.resolve();
      if (event.type === 'tool' && event.tool.phase === undefined) {
        called.resolve({ callId: event.tool.callId, operationId: event.tool.operationId });
      }
    }
  })();
  const picture = { type: 'image' as const, mimeType: 'image/jpeg', data: '/9j/4AAQ' };
  try {
    socket.deliver({ toolCall: { functionCalls: [{ id: 'call', name: 'page_look', args: {} }] } });
    socket.deliver(TURN_ENDS);
    const { callId, operationId } = await called.promise;
    await turnEnded.promise;
    assert(operationId);
    const ran: TurnEvent[] = [];
    for await (const event of scope.invokeTool({
      profile: 'live_look',
      name: 'page_look',
      callId,
      operationId,
      input: {},
      execution: brain.execution,
      pageExecution: brain.page.execution,
    })) {
      ran.push(event);
      if (event.type !== 'tool' || event.tool.phase !== 'dispatch') continue;
      await relay.page.answer({
        callId,
        operationId,
        grantId: event.tool.grantId,
        page: { output: { seen: true, parts: [{ type: 'text', text: 'A note' }, picture] } },
      });
    }
    await session.answerToolCall({ callId, events: ran });
    const frames = socket.sent.map((frame) => JSON.parse(frame));
    const answered = frames.findIndex((frame) => frame.toolResponse);
    assertEquals(frames[answered].toolResponse.functionResponses[0].id, 'call');
    assertEquals(frames[answered].toolResponse.functionResponses[0].parts, undefined);
    // The text part was read for the person, not the model, so only the picture follows.
    assertEquals(frames[answered + 1], {
      clientContent: {
        turns: [
          { role: 'user', parts: [{ inlineData: { mimeType: 'image/jpeg', data: '/9j/4AAQ' } }] },
        ],
        turnComplete: true,
      },
    });
  } finally {
    socket.close();
    await session.close();
    await drain;
  }
});
