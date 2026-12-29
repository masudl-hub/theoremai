/**
 * What the page and the server do with a message no saved reply has read, in each state it can be
 * in: after a reload, behind one that is stuck, and read by a run the page did not start.
 */
import { assert, assertEquals } from '@std/assert';
import {
  defaultKernelScope,
  type ModelRequest,
  type ProfileDefinition,
  registerTool,
  type StageHandler,
  type ToolBackgroundHandle,
  type TurnModel,
  z,
} from '../../mod.ts';
import { createComposerPendingMessage } from '../../src/interface/mod.ts';
import {
  type ChatController,
  createChatController,
  keptPending,
} from '../../web/src/client/chat.ts';
import {
  createHttpTransport,
  type RunningReply,
  type TheoremTransport,
} from '../../web/src/client/transport.ts';
import {
  createMemoryConversationStore,
  createMemoryNotifier,
  createMemoryReplyFeed,
  createMemorySessionStore,
  createTheoremHandler,
  tellEveryResult,
} from '../../web/src/server/mod.ts';
import { CHAT_MEDIA_LIMITS } from '../fixtures/models.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const TOOL = 'web_waiting_messages_job';
const ASK = 'web_waiting_messages_ask';

const PROFILE: ProfileDefinition = {
  type: 'text',
  id: 'web-waiting-messages',
  identity: { handle: 'helper', system: 'You help.' },
  models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
  tools: { allow: [TOOL, ASK] },
  inputs: { text: true, attachments: { accept: ['image/*'] }, ...CHAT_MEDIA_LIMITS },
  guardrails: { detect: 'ignore' },
};

/** More tries than any wake here needs: past it the replies run, so a loop ends. */
const TOO_MANY = 20;

const job = { until: Promise.resolve() };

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
  handler: async () => {
    await job.until;
    return { done: 'the-late-answer' };
  },
});

registerTool({
  type: 'function',
  name: ASK,
  description: 'Asks first.',
  category: 'test',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'always_confirm',
  input: z.strictObject({}),
  output: z.object({ ok: z.boolean() }),
  handler: () => ({ ok: true }),
});

async function waitFor(what: string, check: () => boolean): Promise<void> {
  const started = Date.now();
  while (!check()) {
    if (Date.now() - started > 3000) throw new Error(`the wait ran out: ${what}`);
    await new Promise((resolve) => setTimeout(resolve, 1));
  }
}

type Stage = (stage: Parameters<StageHandler>[0]['stage']) => ReturnType<StageHandler>;

/** A chat whose first reply starts a slow job, and whose server runs a wake as the job ends. */
function slowJobChat(options: { follow?: boolean } = {}) {
  const jobEnds = Promise.withResolvers<void>();
  job.until = jobEnds.promise;
  const woken = Promise.withResolvers<void>();
  const seen: ModelRequest[] = [];
  const handles: ToolBackgroundHandle[] = [];
  const now = {
    ref: '',
    /** Whether the provider throws, asked each time a reply wants it. */
    broken: false,
    /** Whether the model's next request calls the tool that asks first. */
    asks: false,
    failures: 0,
    /** The reply the app's store says runs, as a store that keeps one says it. */
    running: undefined as RunningReply | undefined,
    stage: undefined as Stage | undefined,
  };
  const model: TurnModel = {
    complete: (request) =>
      (async function* () {
        seen.push(request);
        await Promise.resolve();
        if (seen.length === 1) {
          yield { type: 'tool' as const, tool: { name: TOOL, callId: 'call_1', arguments: {} } };
          return;
        }
        if (now.asks) {
          now.asks = false;
          yield { type: 'tool' as const, tool: { name: ASK, callId: 'ask_1', arguments: {} } };
          return;
        }
        yield { type: 'text' as const, text: 'Noted.' };
        yield { type: 'done' as const, stop: { kind: 'completed' } };
      })(),
  };
  const memory = createMemoryConversationStore();
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: PROFILE,
    provider: () => {
      if (now.broken && now.failures < TOO_MANY) {
        now.failures += 1;
        throw new Error('no provider now');
      }
      return fixtureHostOptions(model);
    },
    conversationStore: {
      ...memory,
      read: async (...args) => {
        const read = await memory.read(...args);
        return read && now.running ? { ...read, running: now.running } : read;
      },
    },
    sessionStore: createMemorySessionStore(),
    session: () => 'one-person',
    background: () => ({ detached: (handle) => handles.push(handle), event: () => {} }),
    notifier: createMemoryNotifier(),
    ...(options.follow ? { replyFeed: createMemoryReplyFeed() } : {}),
    lateResultsDecider: {
      policy: tellEveryResult.policy,
      ended: async ({ wake }) => {
        try {
          await wake(now.ref);
        } finally {
          now.running = undefined;
          woken.resolve();
        }
      },
    },
    onStage: ({ stage }) => now.stage?.(stage),
  });
  const transport: TheoremTransport = createHttpTransport({
    endpoint: 'http://host.test/api/theorem',
    fetch: (url, init) => handler(new Request(url, init)),
  });
  return {
    transport,
    seen,
    now,
    endJob: () => jobEnds.resolve(),
    /** The wake the server ran as the job ended is over. */
    woken: woken.promise,
    view: () => transport.conversation({ conversation: now.ref }),
    /** The requests from `from` on that hold `text`. */
    asked: (text: string, from = 0) =>
      seen.slice(from).filter((request) => JSON.stringify(request).includes(text)).length,
    async page(): Promise<ChatController> {
      const iface = await transport.describe();
      assert(iface.type === 'text');
      return createChatController({
        iface: { ...iface, allowSteering: true },
        transport,
        ...(now.ref ? { conversation: now.ref } : {}),
        onConversationChange: (ref) => {
          now.ref = ref ?? '';
        },
      });
    },
    /** Sends 'start the job', with `message` steered in after the reply's last read of the inbox. */
    async sendWithLateSteer(message: Parameters<TheoremTransport['steer']>[0]['input']) {
      now.stage = async (stage) => {
        if (stage !== 'post_turn') return undefined;
        now.stage = undefined;
        await transport.steer({ turnId: 'turn-1', id: 'steer-1', input: message });
        return undefined;
      };
      await transport.turn({ turnId: 'turn-1', input: { text: 'start the job' } }, (line) => {
        if (line.type === 'conversation') now.ref = line.ref;
      });
    },
    /** Wakes until no wake is due, with a provider that throws each time. */
    async failEachWake() {
      now.broken = true;
      while ((await transport.conversation({ conversation: now.ref })).wake) {
        await transport.wake?.({ conversation: now.ref }, () => {}).catch(() => {});
      }
      now.broken = false;
      return now.failures;
    },
  };
}

/** How many times the page shows `text` as the person's: in the transcript, a reply, or waiting. */
function shown(page: ChatController, text: string): number {
  const { blocks, streamBlocks, pendingMessages } = page.getState();
  const read = [...blocks, ...streamBlocks].filter(
    (b) => b.kind === 'user-text' && b.text === text,
  );
  return read.length + pendingMessages.filter(({ draft }) => draft.text === text).length;
}

Deno.test('a page opened after two failed replies shows the message they left, with its file, and the next reply reads it', async () => {
  const chat = slowJobChat();
  const photo = { name: 'leaf.png', mimeType: 'image/png', data: btoa('png') };
  try {
    await chat.sendWithLateSteer({ text: 'go north', attachments: [photo] });
    assertEquals(await chat.failEachWake(), 2);
    const page = await chat.page();
    const leave = page.subscribe(() => {});
    await waitFor('the message', () => page.getState().pendingMessages.length > 0);
    const [row] = page.getState().pendingMessages;
    assertEquals(row.saved, { landsAs: ['steer-1'] });
    assertEquals(row.draft.text, 'go north');
    assertEquals(
      row.draft.attachments?.map(({ mimeType, data }) => ({ mimeType, data })),
      [{ mimeType: photo.mimeType, data: photo.data }],
    );
    assertEquals(keptPending(page.getState()), [], "the host's message is sent again by a reload");
    const before = chat.seen.length;
    await page.sendText('and then?');
    assert(chat.asked('go north', before) > 0, 'the next reply does not read the message');
    assertEquals(page.getState().pendingMessages, []);
    assertEquals(shown(page, 'go north'), 1);
    assertEquals((await chat.view()).waiting, []);
    leave();
  } finally {
    chat.endJob();
  }
});

Deno.test('a page that kept its own copy of a steer the host saved shows it once, and does not send it', async () => {
  const chat = slowJobChat();
  try {
    await chat.sendWithLateSteer({ text: 'go north' });
    await chat.failEachWake();
    const iface = await chat.transport.describe();
    assert(iface.type === 'text');
    const page = createChatController({
      iface,
      transport: chat.transport,
      conversation: chat.now.ref,
      initialPending: [
        createComposerPendingMessage({ kind: 'queue', id: 'steer-1', draft: { text: 'go north' } }),
      ],
    });
    const leave = page.subscribe(() => {});
    await waitFor('the read', () => page.getState().pendingMessages[0]?.saved !== undefined);
    assertEquals(shown(page, 'go north'), 1);
    assertEquals(page.getState().pendingMessages[0].kind, 'steer');
    leave();
  } finally {
    chat.endJob();
  }
});

Deno.test('a message steered into a wake is read there with the stuck one before it, in order', async () => {
  const chat = slowJobChat();
  try {
    await chat.sendWithLateSteer({ text: 'go north' });
    assertEquals(await chat.failEachWake(), 2);
    const before = chat.seen.length;
    chat.now.stage = async (stage) => {
      if (stage !== 'pre_turn') return undefined;
      chat.now.stage = undefined;
      const conversation = chat.now.ref;
      await chat.transport.steer({ conversation, id: 'steer-2', input: { text: 'then east' } });
      return undefined;
    };
    chat.endJob();
    await chat.woken;
    assert(chat.asked('go north', before) > 0, 'the stuck message is not read');
    assert(chat.asked('then east', before) > 0, 'the new message is not read');
    const { transcript, waiting, wake } = await chat.view();
    const said = transcript.flatMap((b) => (b.kind === 'user-text' ? [b.text] : []));
    assertEquals(said, ['start the job', 'go north', 'then east']);
    assertEquals(waiting, []);
    assertEquals(wake, undefined);
  } finally {
    chat.endJob();
  }
});

Deno.test('a new message behind a stuck one allows two more tries, and the wakes end', async () => {
  const chat = slowJobChat();
  try {
    await chat.sendWithLateSteer({ text: 'go north' });
    assertEquals(await chat.failEachWake(), 2);
    chat.now.stage = async (stage) => {
      if (stage !== 'pre_turn') return undefined;
      chat.now.stage = undefined;
      const conversation = chat.now.ref;
      await chat.transport.steer({ conversation, id: 'steer-2', input: { text: 'then east' } });
      chat.now.broken = true;
      return { abort: true };
    };
    chat.endJob();
    await chat.woken;
    await chat.failEachWake();
    assertEquals(chat.now.failures, 4, 'the tries after the new message');
    const { waiting } = await chat.view();
    assertEquals(
      waiting?.map(({ id }) => id),
      ['steer-1', 'steer-2'],
    );
    const before = chat.seen.length;
    await chat.transport.turn({ conversation: chat.now.ref, input: { text: 'and?' } }, () => {});
    assert(chat.asked('go north', before) > 0);
    assert(chat.asked('then east', before) > 0);
    assertEquals((await chat.view()).waiting, []);
  } finally {
    chat.endJob();
  }
});

for (const follow of [true, false]) {
  Deno.test(`a steer a server wake reads while its page is open shows once, ${follow ? 'with' : 'without'} a reply feed`, async () => {
    const chat = slowJobChat({ follow });
    const opened = Promise.withResolvers<void>();
    const steered = Promise.withResolvers<void>();
    try {
      const page = await chat.page();
      let most = 0;
      const leave = page.subscribe(() => {
        most = Math.max(most, shown(page, 'go north'));
      });
      await page.sendText('start the job');
      chat.now.stage = async (stage) => {
        if (stage !== 'pre_turn') return undefined;
        chat.now.stage = undefined;
        chat.now.running = { since: 1, prompt: [], heldUntil: Date.now() + 60_000 };
        opened.resolve();
        await steered.promise;
        return undefined;
      };
      const before = chat.seen.length;
      chat.endJob();
      await opened.promise;
      await page.refresh();
      assert(page.getState().runningElsewhere, 'the page does not see the wake');
      await page.pend(createComposerPendingMessage({ kind: 'steer', draft: { text: 'go north' } }));
      assertEquals(
        page.getState().pendingMessages.map(({ saved }) => saved !== undefined),
        [true],
      );
      steered.resolve();
      await chat.woken;
      assert(chat.asked('go north', before) > 0, 'the wake does not read the steer');
      if (!follow) await page.refresh();
      await waitFor('the read', () => page.getState().runningElsewhere === null);
      assertEquals(page.getState().pendingMessages, [], 'the row stays beside the transcript');
      assertEquals(shown(page, 'go north'), 1);
      assertEquals(most, 1, 'the page shows the steer twice as the wake runs');
      leave();
    } finally {
      steered.resolve();
      chat.endJob();
    }
  });
}

Deno.test('a message read by a reply that then waits on an approval no longer waits', async () => {
  const chat = slowJobChat();
  try {
    await chat.sendWithLateSteer({ text: 'go north' });
    assertEquals(
      (await chat.view()).waiting?.map(({ id }) => id),
      ['steer-1'],
    );
    chat.now.asks = true;
    await chat.transport.wake?.({ conversation: chat.now.ref }, (line) => {
      if (line.type === 'conversation') chat.now.ref = line.ref;
    });
    const { paused, waiting } = await chat.view();
    assert(paused, 'the reply does not wait on the approval');
    assertEquals(waiting, []);
    const page = await chat.page();
    const leave = page.subscribe(() => {});
    await waitFor('the paused reply', () => page.getState().phase === 'gated');
    assertEquals(page.getState().pendingMessages, []);
    assertEquals(shown(page, 'go north'), 1);
    leave();
  } finally {
    chat.endJob();
  }
});
