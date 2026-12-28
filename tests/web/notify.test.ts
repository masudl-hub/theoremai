import { assert, assertEquals, assertRejects, assertThrows } from '@std/assert';
import {
  defaultKernelScope,
  type ProfileDefinition,
  registerTool,
  type ToolBackgroundHandle,
  type TurnModel,
  z,
} from '../../mod.ts';
import { createMemoryInbox } from '../../src/conversation/mod.ts';
import { createChatController } from '../../web/src/client/chat.ts';
import { createHttpTransport, type TheoremTransport } from '../../web/src/client/transport.ts';
import {
  createMemoryConversationStore,
  createMemoryNotifier,
  createMemoryReplyFeed,
  createMemorySessionStore,
  createTheoremConversationCore,
  createTheoremHandler,
  type TheoremHandlerOptions,
  type TheoremNotifier,
} from '../../web/src/server/mod.ts';
import { underSession } from '../fixtures/core-session.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const TOOL = 'web_notify_job';

/** The view's push offer without its mark, once the mark is checked to be there. */
function offered(notify: { retryMs?: number; since?: string } | undefined) {
  if (!notify) return notify;
  const { since, ...rest } = notify;
  assert(typeof since === 'string' && since.length > 0, 'the offer names no mark');
  return rest;
}

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'web-notify',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [TOOL] },
  inputs: { text: true },
  guardrails: { detect: 'ignore' },
};

function caller(): TurnModel {
  let step = 0;
  return {
    complete: () =>
      (async function* () {
        await Promise.resolve();
        step += 1;
        if (step === 1) {
          yield {
            type: 'tool' as const,
            tool: { name: TOOL, callId: `call_${step}`, arguments: {} },
          };
          return;
        }
        yield { type: 'text' as const, text: 'Looking into it.' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
}

/** What the tool's body waits on, for the test that runs now. */
const held = { until: Promise.resolve(), free: () => {} };

registerFixtureProviders(defaultKernelScope);
registerTool({
  type: 'function',
  name: TOOL,
  description: 'A slow job.',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  background: 'always',
  input: z.strictObject({}),
  output: z.object({ done: z.string() }),
  sources: ({ done }) => [{ type: 'web', uri: `https://example.com/${done}`, title: 'A page' }],
  handler: async () => {
    await held.until;
    return { done: 'late' };
  },
});

type Harness = {
  transport: TheoremTransport;
  handles: ToolBackgroundHandle[];
  release: () => void;
};

/** A chat with one background tool, held until `release`. */
function harness(
  overrides: Partial<TheoremHandlerOptions>,
  sessionId: () => string = () => 'one-person',
): Harness {
  held.until = new Promise<void>((resolve) => {
    held.free = resolve;
  });
  const handles: ToolBackgroundHandle[] = [];
  // why: One model for the chat, so a wake answers in text instead of starting the job again.
  const model = caller();
  const options: TheoremHandlerOptions = {
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(model),
    conversationStore: createMemoryConversationStore(),
    sessionStore: createMemorySessionStore(),
    session: sessionId,
    background: () => ({ detached: (handle) => handles.push(handle), event: () => {} }),
    ...overrides,
  };
  const handler = createTheoremHandler(options);
  const transport = createHttpTransport({
    endpoint: 'http://host.test/api/theorem',
    fetch: (url, init) => handler(new Request(url, init)),
  });
  return { transport, handles, release: () => held.free() };
}

async function startTurn(transport: TheoremTransport): Promise<string> {
  let ref = '';
  await transport.turn({ input: { text: 'hello' } }, (line) => {
    if (line.type === 'conversation') ref = line.ref;
  });
  return ref;
}

const phases = (view: Awaited<ReturnType<TheoremTransport['conversation']>>) =>
  view.transcript.flatMap((block) =>
    block.kind === 'tool' || block.kind === 'tool-end' ? [block.tool.state?.phase] : [],
  );

function waitFor(check: () => boolean): Promise<void> {
  return new Promise((resolve, reject) => {
    const started = Date.now();
    const tick = () => {
      if (check()) return resolve();
      if (Date.now() - started > 2000) return reject(new Error('the wait ran out'));
      setTimeout(tick, 1);
    };
    tick();
  });
}

Deno.test('the push says changed at once and again when a background call ends', async () => {
  const { transport, handles, release } = harness({ notifier: createMemoryNotifier() });
  try {
    const ref = await startTurn(transport);
    let lines = 0;
    const stop = new AbortController();
    const push = transport.notify?.(
      {},
      () => {
        lines += 1;
      },
      stop.signal,
    );
    await waitFor(() => lines === 1);
    release();
    await handles[0].done;
    await waitFor(() => lines === 2);
    assertEquals(phases(await transport.conversation({ conversation: ref })), [
      'background',
      'complete',
    ]);
    stop.abort();
    await push?.catch(() => {});
  } finally {
    held.free();
  }
});

Deno.test('a push under the mark of a read says nothing at once while nothing was published since', async () => {
  const notifier = createMemoryNotifier();
  const { transport, release } = harness({ notifier });
  try {
    const ref = await startTurn(transport);
    const { since } = (await transport.conversation({ conversation: ref })).notify ?? {};
    assert(since);
    let lines = 0;
    const stop = new AbortController();
    const push = transport.notify?.(
      { since },
      () => {
        lines += 1;
      },
      stop.signal,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    assertEquals(lines, 0, 'the push asked for a read the page already made');
    await notifier.publish('one-person');
    await waitFor(() => lines === 1);
    stop.abort();
    await push?.catch(() => {});
  } finally {
    release();
  }
});

Deno.test('a publish after the read and before the push opens is heard as the push opens', async () => {
  const notifier = createMemoryNotifier();
  const { transport, release } = harness({ notifier });
  try {
    const ref = await startTurn(transport);
    const { since } = (await transport.conversation({ conversation: ref })).notify ?? {};
    assert(since);
    await notifier.publish('one-person');
    let lines = 0;
    const stop = new AbortController();
    const push = transport.notify?.(
      { since },
      () => {
        lines += 1;
      },
      stop.signal,
    );
    await waitFor(() => lines === 1);
    stop.abort();
    await push?.catch(() => {});
  } finally {
    release();
  }
});

Deno.test('a publish while the push subscribes is heard', async () => {
  const memory = createMemoryNotifier();
  // why: The publish lands after the subscribe and before the mark is compared.
  const notifier: TheoremNotifier = {
    publish: (id) => memory.publish(id),
    mark: (id) => memory.mark(id),
    async subscribe(id, changed) {
      const off = await memory.subscribe(id, changed);
      await memory.publish(id);
      return off;
    },
  };
  const { transport, release } = harness({ notifier });
  try {
    const ref = await startTurn(transport);
    const { since } = (await transport.conversation({ conversation: ref })).notify ?? {};
    assert(since);
    let lines = 0;
    const stop = new AbortController();
    const push = transport.notify?.(
      { since },
      () => {
        lines += 1;
      },
      stop.signal,
    );
    await waitFor(() => lines >= 1);
    stop.abort();
    await push?.catch(() => {});
  } finally {
    release();
  }
});

Deno.test('a memory mark moves with each publish to its session only, and never matches another process', async () => {
  const one = createMemoryNotifier();
  const before = await one.mark('a');
  assertEquals(await one.mark('a'), before);
  await one.publish('b');
  assertEquals(await one.mark('a'), before, "another session's publish moved the mark");
  await one.publish('a');
  const after = await one.mark('a');
  assert(after !== before);
  const restarted = createMemoryNotifier();
  assert((await restarted.mark('a')) !== before, 'a new process named an old mark');
  await restarted.publish('a');
  assert((await restarted.mark('a')) !== after, 'a new process named an old mark');
});

Deno.test('a page that opens on a running call reads the conversation once', async () => {
  const h = harness({ notifier: createMemoryNotifier() });
  try {
    const ref = await startTurn(h.transport);
    let reads = 0;
    const read = h.transport.conversation.bind(h.transport);
    h.transport.conversation = (request, signal) => {
      reads += 1;
      return read(request, signal);
    };
    let pushes = 0;
    const listen = h.transport.notify?.bind(h.transport);
    assert(listen);
    h.transport.notify = async (body, changed, signal) => {
      pushes += 1;
      await listen(body, changed, signal);
    };
    const iface = await h.transport.describe();
    assert(iface.type === 'text');
    const chat = createChatController({ iface, transport: h.transport, conversation: ref });
    const leave = chat.subscribe(() => {});
    await waitFor(() => pushes === 1 && toolPhase(chat) === 'background');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assertEquals(reads, 1);
    h.release();
    await h.handles[0].done;
    await waitFor(() => toolPhase(chat) === 'complete');
    assertEquals(reads, 2);
    leave();
  } finally {
    held.free();
  }
});

Deno.test('what a background call cited is saved after its end and read back', async () => {
  const { transport, handles, release } = harness({});
  try {
    const ref = await startTurn(transport);
    release();
    await handles[0].done;
    const { transcript } = await transport.conversation({ conversation: ref });
    const end = transcript.findIndex((block) => block.kind === 'tool-end');
    assert(end >= 0);
    assertEquals(transcript[end + 1], {
      id: `end-${handles[0].operationId}-sources`,
      kind: 'citation',
      callId: handles[0].callId,
      sources: [{ type: 'web', uri: 'https://example.com/late', title: 'A page' }],
    });
    assertEquals(transcript.filter((block) => block.kind === 'citation').length, 1);
  } finally {
    held.free();
  }
});

Deno.test('the page learns of the end only after the store holds it', async () => {
  const { transport, handles, release } = harness({ notifier: createMemoryNotifier() });
  try {
    const ref = await startTurn(transport);
    const read: string[] = [];
    const stop = new AbortController();
    let lines = 0;
    const push = transport.notify?.(
      {},
      () => {
        lines += 1;
        if (lines === 2) {
          void transport
            .conversation({ conversation: ref })
            .then((view) => read.push(...phases(view).map(String)));
        }
      },
      stop.signal,
    );
    release();
    await handles[0].done;
    await waitFor(() => read.length > 0);
    assertEquals(read, ['background', 'complete']);
    stop.abort();
    await push?.catch(() => {});
  } finally {
    held.free();
  }
});

Deno.test("a view on an app's inbox asks for the push after its call ends too", async () => {
  const inbox = createMemoryInbox({ leaseMs: 60_000 });
  const on = harness({
    notifier: createMemoryNotifier(),
    inbox: () => ({
      inbox,
      conversation: 'one-person',
      policy: () => ({ tell: [] }),
      leaseMs: 60_000,
    }),
  });
  try {
    const ref = await startTurn(on.transport);
    on.release();
    await on.handles[0].done;
    const view = await on.transport.conversation({ conversation: ref });
    assertEquals(phases(view), ['background', 'complete']);
    assertEquals(offered(view.notify), {});
  } finally {
    held.free();
  }
});

Deno.test('a view asks for the push only while a call runs and a notifier is set', async () => {
  const on = harness({ notifier: createMemoryNotifier(), notifyRetryMs: 25 });
  try {
    const ref = await startTurn(on.transport);
    assertEquals(offered((await on.transport.conversation({ conversation: ref })).notify), {
      retryMs: 25,
    });
    on.release();
    await on.handles[0].done;
    assertEquals((await on.transport.conversation({ conversation: ref })).notify, undefined);
  } finally {
    held.free();
  }
  const off = harness({});
  try {
    const ref = await startTurn(off.transport);
    assertEquals((await off.transport.conversation({ conversation: ref })).notify, undefined);
    off.release();
    await off.handles[0].done;
  } finally {
    held.free();
  }
});

Deno.test('with no notifier the route is refused and the turn runs as before', async () => {
  const { transport, handles, release } = harness({});
  try {
    await startTurn(transport);
    await assertRejects(() =>
      (transport.notify as NonNullable<typeof transport.notify>)(
        {},
        () => {},
        new AbortController().signal,
      ),
    );
    release();
    await handles[0].done;
  } finally {
    held.free();
  }
});

Deno.test('a stateless chat keeps no conversation, so /notify and /follow are refused', async () => {
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: { ...PROFILE, providerContinuation: { history: 'stateless' } },
    provider: () => fixtureHostOptions(caller()),
    sessionStore: createMemorySessionStore(),
    session: () => 'one-person',
    notifier: createMemoryNotifier(),
    replyFeed: createMemoryReplyFeed(),
  });
  const post = (route: string, body: unknown) =>
    handler(
      new Request(`http://host.test/api/theorem/${route}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body),
      }),
    );
  for (const [route, body] of [
    ['notify', {}],
    ['follow', { conversation: 'some-ref' }],
  ] as const) {
    const response = await post(route, body);
    await response.body?.cancel();
    assertEquals(response.status, 404, route);
  }
});

Deno.test("a page on an app's core hears the core's session, not its own", async () => {
  const notifier = createMemoryNotifier();
  const conversationStore = createMemoryConversationStore();
  const handles: ToolBackgroundHandle[] = [];
  const core = createTheoremConversationCore({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(caller()),
    conversationStore,
    sessionStore: createMemorySessionStore(),
    background: () => ({ detached: (handle) => handles.push(handle), event: () => {} }),
    notifier,
  });
  const { transport, release } = harness({
    core: underSession(core, 'the-app'),
    conversationStore,
    background: undefined,
  });
  try {
    const ref = await startTurn(transport);
    assertEquals(offered((await transport.conversation({ conversation: ref })).notify), {});
    let lines = 0;
    const stop = new AbortController();
    const push = transport.notify?.(
      {},
      () => {
        lines += 1;
      },
      stop.signal,
    );
    await waitFor(() => lines === 1);
    await notifier.publish('one-person');
    await new Promise((resolve) => setTimeout(resolve, 20));
    assertEquals(lines, 1, "the page heard its own session, not the core's");
    release();
    await handles[0].done;
    await waitFor(() => lines === 2);
    await notifier.publish('the-app');
    await waitFor(() => lines === 3);
    assertEquals(phases(await transport.conversation({ conversation: ref })), [
      'background',
      'complete',
    ]);
    stop.abort();
    await push?.catch(() => {});
  } finally {
    held.free();
  }
});

Deno.test("the handler refuses `notifier` and `notifyRetryMs` beside an app's core", () => {
  const core = createTheoremConversationCore({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(caller()),
    conversationStore: createMemoryConversationStore(),
    notifier: createMemoryNotifier(),
  });
  const beside = (more: Partial<TheoremHandlerOptions>) => () =>
    createTheoremHandler({
      operationRetentionMs: TEST_OPERATION_RETENTION_MS,
      profile: PROFILE,
      provider: () => fixtureHostOptions(caller()),
      conversationStore: createMemoryConversationStore(),
      core,
      ...more,
    });
  assertThrows(beside({ notifier: createMemoryNotifier() }), Error, '`notifier`');
  assertThrows(beside({ notifyRetryMs: 25 }), Error, '`notifyRetryMs`');
  beside({})();
});

Deno.test('a push reaches its own session only', async () => {
  const notifier = createMemoryNotifier();
  let who = 'one';
  const { transport, handles, release } = harness({ notifier }, () => who);
  try {
    await startTurn(transport);
    who = 'two';
    let other = 0;
    const stop = new AbortController();
    const push = transport.notify?.(
      {},
      () => {
        other += 1;
      },
      stop.signal,
    );
    await waitFor(() => other === 1);
    release();
    await handles[0].done;
    await notifier.publish('one');
    await new Promise((resolve) => setTimeout(resolve, 5));
    assertEquals(other, 1);
    stop.abort();
    await push?.catch(() => {});
  } finally {
    held.free();
  }
});

Deno.test('a stream that ends leaves no subscriber behind', async () => {
  let live = 0;
  const memory = createMemoryNotifier();
  const notifier: TheoremNotifier = {
    publish: (id) => memory.publish(id),
    mark: (id) => memory.mark(id),
    async subscribe(id, changed) {
      live += 1;
      const off = await memory.subscribe(id, changed);
      return () => {
        live -= 1;
        off();
      };
    },
  };
  const { transport, handles, release } = harness({ notifier });
  try {
    await startTurn(transport);
    const stop = new AbortController();
    let lines = 0;
    const push = transport.notify?.(
      {},
      () => {
        lines += 1;
      },
      stop.signal,
    );
    await waitFor(() => lines === 1);
    assertEquals(live, 1);
    stop.abort();
    await push?.catch(() => {});
    await waitFor(() => live === 0);
    release();
    await handles[0].done;
  } finally {
    held.free();
  }
});

Deno.test('a publish that fails reaches onError and the call still ends', async () => {
  const errors: unknown[] = [];
  const failure = new Error('the bus is down');
  const notifier: TheoremNotifier = {
    subscribe: () => () => {},
    publish: () => Promise.reject(failure),
    mark: () => 'never published',
  };
  const { transport, handles, release } = harness({
    notifier,
    onError: (err) => errors.push(err),
  });
  try {
    const ref = await startTurn(transport);
    release();
    await handles[0].done;
    await waitFor(() => errors.length === 1);
    assertEquals(errors, [failure]);
    assertEquals(phases(await transport.conversation({ conversation: ref })), [
      'background',
      'complete',
    ]);
  } finally {
    held.free();
  }
});

Deno.test('a read does not show a result that authorizeToolReplay refuses', async () => {
  let allowed = false;
  const { transport, handles, release } = harness({
    authorizeToolReplay: () => allowed,
  });
  try {
    const ref = await startTurn(transport);
    release();
    await handles[0].done;
    const refused = await transport.conversation({ conversation: ref });
    assertEquals(phases(refused), ['background', 'error']);
    // why: the result is the string "late"; the running note's "comes later" is not it.
    assert(!JSON.stringify(refused).includes('"late"'));
    allowed = true;
    assertEquals(phases(await transport.conversation({ conversation: ref })), [
      'background',
      'complete',
    ]);
  } finally {
    held.free();
  }
});

Deno.test('notifyRetryMs must be a time', () => {
  assertThrows(() => harness({ notifyRetryMs: Number.NaN }));
});

async function chatOn(h: Harness) {
  const iface = await h.transport.describe();
  assert(iface.type === 'text');
  const chat = createChatController({ iface, transport: h.transport });
  return chat;
}

function toolPhase(chat: ReturnType<typeof createChatController>): string | undefined {
  const block = chat
    .getState()
    .blocks.findLast((one) => one.kind === 'tool' || one.kind === 'tool-end');
  return block?.kind === 'tool' || block?.kind === 'tool-end' ? block.tool.state?.phase : undefined;
}

Deno.test('an idle open page redraws when the call ends, with no turn or reload', async () => {
  const h = harness({ notifier: createMemoryNotifier() });
  try {
    const chat = await chatOn(h);
    const leave = chat.subscribe(() => {});
    await chat.sendText('hello');
    await waitFor(() => toolPhase(chat) === 'background' && chat.getState().phase === 'idle');
    h.release();
    await h.handles[0].done;
    await waitFor(() => toolPhase(chat) === 'complete');
    leave();
  } finally {
    held.free();
  }
});

Deno.test('the page drops the stream when nobody is listening or nothing runs', async () => {
  let opened = 0;
  let open = 0;
  const h = harness({ notifier: createMemoryNotifier() });
  const inner = h.transport.notify?.bind(h.transport);
  assert(inner);
  h.transport.notify = async (body, changed, signal) => {
    opened += 1;
    open += 1;
    try {
      await inner(body, changed, signal);
    } finally {
      open -= 1;
    }
  };
  try {
    const chat = await chatOn(h);
    const leave = chat.subscribe(() => {});
    await chat.sendText('hello');
    await waitFor(() => open === 1);
    leave();
    await waitFor(() => open === 0);
    const back = chat.subscribe(() => {});
    await waitFor(() => open === 1);
    assertEquals(opened, 2);
    h.release();
    await h.handles[0].done;
    await waitFor(() => toolPhase(chat) === 'complete' && open === 0);
    back();
  } finally {
    held.free();
  }
});

Deno.test('a page with a retry reopens a cut stream and catches an end it missed', async () => {
  const h = harness({ notifier: createMemoryNotifier(), notifyRetryMs: 1 });
  const inner = h.transport.notify?.bind(h.transport);
  assert(inner);
  let opens = 0;
  h.transport.notify = async (body, changed, signal) => {
    opens += 1;
    if (opens === 1) {
      throw new Error('cut');
    }
    await inner(body, changed, signal);
  };
  try {
    const chat = await chatOn(h);
    const leave = chat.subscribe(() => {});
    await chat.sendText('hello');
    await waitFor(() => opens === 2);
    h.release();
    await h.handles[0].done;
    await waitFor(() => toolPhase(chat) === 'complete');
    leave();
  } finally {
    held.free();
  }
});

Deno.test('a page with no retry stays as it stands after a cut', async () => {
  const h = harness({ notifier: createMemoryNotifier() });
  let opens = 0;
  h.transport.notify = () => {
    opens += 1;
    return Promise.reject(new Error('cut'));
  };
  try {
    const chat = await chatOn(h);
    const leave = chat.subscribe(() => {});
    await chat.sendText('hello');
    await waitFor(() => opens === 1);
    await new Promise((resolve) => setTimeout(resolve, 10));
    assertEquals(opens, 1);
    assertEquals(chat.getState().failure, null);
    h.release();
    await h.handles[0].done;
    await chat.refresh();
    assertEquals(toolPhase(chat), 'complete');
    leave();
  } finally {
    held.free();
  }
});

Deno.test('a read that sees the end but loses to an older draw reads again', async () => {
  const h = harness({ notifier: createMemoryNotifier() });
  h.transport.notify = undefined;
  const conversation = h.transport.conversation.bind(h.transport);
  let hold: Promise<void> | null = null;
  h.transport.conversation = async (request, signal) => {
    const waited = hold;
    hold = null;
    if (waited) await waited;
    return conversation(request, signal);
  };
  try {
    const chat = await chatOn(h);
    const leave = chat.subscribe(() => {});
    await chat.sendText('hello');
    await waitFor(() => toolPhase(chat) === 'background');
    let free = () => {};
    hold = new Promise((resolve) => {
      free = resolve;
    });
    const read = chat.refresh();
    await chat.sendText('again');
    await waitFor(() => chat.getState().phase === 'idle');
    assertEquals(toolPhase(chat), 'background');
    h.release();
    await Promise.all(h.handles.map((handle) => handle.done));
    free();
    await read;
    assertEquals(toolPhase(chat), 'complete');
    leave();
  } finally {
    held.free();
  }
});

Deno.test('a quiet stream sends blank lines, which no line of the page comes from', async () => {
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => fixtureHostOptions(caller()),
    conversationStore: createMemoryConversationStore(),
    session: () => 'one-person',
    notifier: createMemoryNotifier(),
    keepAliveMs: 5,
  });
  const leave = new AbortController();
  const response = await handler(
    new Request('http://host.test/api/theorem/notify', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{}',
      signal: leave.signal,
    }),
  );
  assertEquals(response.headers.get('x-theorem-keep-alive'), '5');
  assert(response.body);
  let text = '';
  for await (const chunk of response.body.pipeThrough(new TextDecoderStream())) {
    text += chunk;
    if (text.endsWith('\n\n\n')) leave.abort();
  }
  assertEquals(text.trim(), '{"type":"changed"}');
});

Deno.test('a keep-alive a timer cannot hold is a config error', () => {
  for (const keepAliveMs of [0, -1, 1.5, 2 ** 31]) {
    assertThrows(
      () =>
        createTheoremHandler({
          operationRetentionMs: TEST_OPERATION_RETENTION_MS,
          profile: PROFILE,
          provider: () => fixtureHostOptions(caller()),
          conversationStore: createMemoryConversationStore(),
          keepAliveMs,
        }),
      Error,
      'keepAliveMs',
    );
  }
});
