import { assert, assertEquals, assertRejects } from '@std/assert';
import type { TurnHistoryMessage, TurnModel } from '../../mod.ts';
import {
  type AskAnswer,
  type AskAsked,
  type AskCard,
  type AskResponse,
  askResponseIssues,
  askResponseText,
} from '../../mod.ts';
import {
  answersDraft,
  askedIn,
  type ComposerProfileInterface,
  interfaceFromProfile,
  type TranscriptBlock,
} from '../../src/interface/mod.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import {
  askDraftAction,
  askDraftAnswer,
  askDraftClear,
  askDraftDecide,
  askDraftGo,
  askDraftIssues,
  askDraftQuestion,
  askDraftSend,
  askDraftStart,
  askDraftUpload,
  askOwnWords,
  askSkipped,
  askWithOwnWords,
} from '../../web/src/client/ask-draft.ts';
import { type ChatHold, createChatController, isEditable } from '../../web/src/client/chat.ts';
import {
  type ChatLineSink,
  createHttpTransport,
  isTheoremStreamError,
  TheoremStreamError,
  type TheoremTransport,
  type TheoremTurnRequest,
} from '../../web/src/client/transport.ts';
import { createMemoryConversationStore, createTheoremHandler } from '../../web/src/server/mod.ts';
import '../fixtures/test-host.ts';
import { withCards } from '../fixtures/awaiting.ts';
import { CHAT_MEDIA_LIMITS, HOST_BINDINGS } from '../fixtures/models.ts';
import { fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';

const CARD: AskCard = {
  title: 'Your trip',
  questions: [
    {
      id: 'when',
      kind: 'select',
      label: 'When?',
      options: [
        { id: 'spring', label: 'Spring' },
        { id: 'fall', label: 'Fall' },
      ],
    },
    { id: 'who', kind: 'textarea', label: 'Who comes?' },
  ],
};
const ASKED: AskAsked = {
  callId: 'call-1',
  card: CARD,
  allows: { agentDecides: true, somethingElse: false, skip: false },
};
const ANSWERED: AskResponse = {
  callId: 'call-1',
  status: 'answered',
  answers: [
    { questionId: 'when', kind: 'select', mode: 'answered', value: ['fall'] },
    { questionId: 'who', kind: 'textarea', mode: 'agent_decides' },
  ],
};

Deno.test('a response answers only its own call, in the ways the card allows', () => {
  assertEquals(askResponseIssues(ASKED, ANSWERED, []), []);
  assertEquals(askResponseIssues(ASKED, { ...ANSWERED, callId: 'call-2' }, []), [
    { code: 'wrong_call' },
  ]);
  assertEquals(askResponseIssues(ASKED, { callId: 'call-1', status: 'skipped' }, []), [
    { code: 'skip_not_allowed' },
  ]);
  const allowsSkip = { ...ASKED, allows: { ...ASKED.allows, skip: true } };
  assertEquals(askResponseIssues(allowsSkip, { callId: 'call-1', status: 'skipped' }, []), []);
  const ownWords: AskResponse = {
    ...ANSWERED,
    answers: [
      { questionId: 'when', kind: 'select', mode: 'something_else', text: 'Winter' },
      { questionId: 'who', kind: 'textarea', mode: 'answered', value: 'Two of us' },
    ],
  };
  assertEquals(askResponseIssues(ASKED, ownWords, []), [
    { questionId: 'when', code: 'not_allowed' },
  ]);
  const noDeciding = { ...ASKED, allows: { ...ASKED.allows, agentDecides: false } };
  assertEquals(askResponseIssues(noDeciding, ANSWERED, []), [
    { questionId: 'who', code: 'not_allowed' },
  ]);
});

Deno.test('answers become the message: their words for the model, and typed for the page', () => {
  const answered = answersDraft(ASKED, ANSWERED, []);
  assert(answered.ok);
  assertEquals(answered.draft, { text: askResponseText(CARD, ANSWERED), answers: ANSWERED });
  const refused = answersDraft(ASKED, { ...ANSWERED, callId: 'call-2' }, []);
  assertEquals(refused, { ok: false, issues: [{ code: 'wrong_call' }] });
});

function askBlock(callId: string): TranscriptBlock {
  return {
    id: `tool-${callId}`,
    kind: 'tool',
    tool: {
      callId,
      name: 'ask_user_question',
      arguments: {},
      state: {
        name: 'ask_user_question',
        callId,
        at: 1,
        phase: 'complete',
        output: {
          status: 'awaiting_user_input',
          kind: 'questions',
          prompt: 'Your trip',
          card: CARD,
          allows: ASKED.allows,
        },
      },
    },
  } as TranscriptBlock;
}

Deno.test('the open card is the last call of the last reply, until the person writes', () => {
  const asked = withCards([
    { id: 'u1', kind: 'user-text', text: 'Plan it' },
    askBlock('call-1'),
    { id: 't1', kind: 'text', text: 'A few questions first.' },
  ]);
  assertEquals(askedIn(asked)?.callId, 'call-1');
  assertEquals(askedIn(asked)?.card, CARD);
  assertEquals(askedIn([...asked, { id: 'u2', kind: 'user-text', text: 'Never mind' }]), null);
  assertEquals(askedIn([{ id: 'u1', kind: 'user-text', text: 'Hi' }]), null);
});

Deno.test('the card stays asked while the reply goes on with other tools', () => {
  const lookup = {
    id: 'tool-call-2',
    kind: 'tool',
    tool: {
      callId: 'call-2',
      name: 'lookup',
      arguments: {},
      state: { callId: 'call-2', at: 1, phase: 'complete', output: { found: 3 } },
    },
  } as TranscriptBlock;
  const asked = withCards([
    { id: 'u1', kind: 'user-text', text: 'Plan it' },
    askBlock('call-1'),
    lookup,
  ]);
  assertEquals(askedIn(asked)?.callId, 'call-1');
});

/**
 * A reply that asks the card once, then answers in words, on a handler the test drives as a page
 * would. With `goesOn`, the reply calls another tool after the card and writes before it ends.
 */
function askingApp(
  options: {
    stateless?: boolean;
    goesOn?: boolean;
    holds?: Promise<void>;
    /** The card the reply asks. Default: `CARD`. */
    card?: AskCard;
    /** The files the profile takes. Default: none. */
    accept?: string[];
  } = {},
) {
  const card = options.card ?? CARD;
  const histories: (TurnHistoryMessage[] | undefined)[] = [];
  let calls = 0;
  const model: TurnModel = {
    complete: (req) =>
      (async function* () {
        calls += 1;
        histories.push(req.history);
        if (calls === 1) {
          yield {
            type: 'tool' as const,
            tool: {
              name: 'ask_user_question',
              callId: 'call-1',
              arguments: {
                title: card.title,
                questions: card.questions.map((question) => ({ ...question })),
              },
            },
          };
          yield { type: 'done' as const, stop: { kind: 'tool' as const } };
          return;
        }
        if (calls === 2) await options.holds;
        if (options.goesOn && calls === 2) {
          yield {
            type: 'tool' as const,
            tool: { name: 'stub_tool', callId: 'call-2', arguments: {} },
          };
          yield { type: 'done' as const, stop: { kind: 'tool' as const } };
          return;
        }
        yield { type: 'text' as const, text: 'ok' };
        yield { type: 'done' as const, stop: { kind: 'completed' as const } };
      })(),
  };
  const handler = createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    ...(options.stateless ? {} : { conversationStore: createMemoryConversationStore() }),
    profile: {
      type: 'text',
      id: 'ask-answers',
      ...(options.stateless ? { providerContinuation: { history: 'stateless' as const } } : {}),
      identity: { handle: 'helper', system: 'You reply.' },
      models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
      tools: { allow: ['ask_user_question', 'stub_tool'] },
      inputs: {
        text: true,
        ...(options.accept
          ? { attachments: { accept: options.accept }, ...CHAT_MEDIA_LIMITS }
          : {}),
      },
      guardrails: { detect: 'ignore' },
    },
    provider: () => fixtureHostOptions(model),
  });
  let cookie = '';
  const transport = createHttpTransport({
    endpoint: 'http://host.test/api/theorem',
    fetch: async (url, init) => {
      const headers = new Headers(init?.headers);
      if (cookie) headers.set('cookie', cookie);
      const response = await handler(new Request(url, { ...init, headers }));
      cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
      return response;
    },
  });
  return { transport, histories };
}

function refOf() {
  const seen = { ref: '' };
  const line: ChatLineSink = (event) => {
    if (event.type === 'conversation') seen.ref = event.ref;
  };
  return { seen, line };
}

/** The answers to the card the host asked, by the call id the host gave it. */
function answerTo(callId: string): AskResponse {
  return {
    callId,
    status: 'answered',
    answers: [
      { questionId: 'when', kind: 'select', mode: 'answered', value: ['fall'] },
      { questionId: 'who', kind: 'textarea', mode: 'answered', value: 'Two of us' },
    ],
  };
}

/** A conversation the host keeps, waiting on `card`, and the call id the host gave it. */
async function waiting(transport: ReturnType<typeof askingApp>['transport'], card = CARD) {
  const { seen, line } = refOf();
  await transport.turn({ input: { text: 'Plan a trip' } }, line);
  const asked = askedIn((await transport.conversation({ conversation: seen.ref })).transcript);
  assert(asked);
  assertEquals(asked.card, card);
  return { ref: seen.ref, line, callId: asked.callId };
}

Deno.test("the host writes the answers' words from its own card, and keeps them typed", async () => {
  const { transport, histories } = askingApp();
  const { ref, line, callId } = await waiting(transport);
  const answers = answerTo(callId);
  const before = histories.length;
  await transport.turn({ conversation: ref, input: { answers } }, line);
  const words = askResponseText(CARD, answers);
  assert(JSON.stringify(histories[before]).includes(JSON.stringify(words).slice(1, -1)));
  const { transcript } = await transport.conversation({ conversation: ref });
  const sent = transcript.filter((block) => block.kind === 'user-text').at(-1);
  assert(sent?.kind === 'user-text');
  assertEquals([sent.text, sent.answers], [words, answers]);
});

const PHOTOS: AskCard = {
  title: 'Your shelf',
  questions: [{ id: 'pots', kind: 'media_upload', label: 'Show each pot', min: 1, max: 4 }],
};

Deno.test('the photos and videos an upload names reach the model with the answers', async () => {
  const { transport, histories } = askingApp({ card: PHOTOS, accept: ['image/*', 'video/*'] });
  const { ref, line, callId } = await waiting(transport, PHOTOS);
  const answers: AskResponse = {
    callId,
    status: 'answered',
    answers: [
      {
        questionId: 'pots',
        kind: 'media_upload',
        mode: 'answered',
        value: [{ attachment: 0 }, { attachment: 1 }],
      },
    ],
  };
  const attachments = [
    { name: 'fern.png', mimeType: 'image/png', data: btoa('png') },
    { name: 'fern.mp4', mimeType: 'video/mp4', data: btoa('mp4') },
  ];
  const refused = (input: Parameters<typeof transport.turn>[0]['input']) =>
    assertRejects(() => transport.turn({ conversation: ref, input }, line));
  await refused({ answers });
  await refused({
    answers,
    attachments: [...attachments, { name: 'spare.png', mimeType: 'image/png', data: btoa('png') }],
  });
  const before = histories.length;
  await transport.turn({ conversation: ref, input: { answers, attachments } }, line);
  const said = histories[before]?.at(-1);
  assertEquals(
    said?.parts?.map((part) => part.type),
    ['text', 'image', 'video'],
  );
  assert(JSON.stringify(said).includes('Files 1, 2 of this message'));
  const { transcript } = await transport.conversation({ conversation: ref });
  const files = transcript.filter((block) => block.kind === 'user-attachment');
  assertEquals(
    files.map((block) => block.kind === 'user-attachment' && block.mimeType),
    ['image/png', 'video/mp4'],
  );
});

Deno.test('answers to a closed card, with words of their own, or that do not fit, are refused', async () => {
  const { transport } = askingApp();
  const { ref, line, callId } = await waiting(transport);
  const answers = answerTo(callId);
  const refused = (input: Parameters<typeof transport.turn>[0]['input']) =>
    assertRejects(() => transport.turn({ conversation: ref, input }, line));
  await refused({ answers, text: 'mine' });
  await refused({ answers: { ...answers, callId: 'call-9' } });
  const unknownOption: AskResponse = {
    callId,
    status: 'answered',
    answers: [
      { questionId: 'when', kind: 'select', mode: 'answered', value: ['winter'] },
      { questionId: 'who', kind: 'textarea', mode: 'answered', value: 'Two of us' },
    ],
  };
  await refused({ answers: unknownOption });
  await transport.turn({ conversation: ref, input: { answers } }, line);
  await refused({ answers });
});

/** A reply that asked the card and goes on, held until `release`, and the call id it gave the card. */
async function asking(transport: ReturnType<typeof askingApp>['transport']) {
  const seen = { ref: '', callId: '' };
  let shown = () => {};
  const asked = new Promise<void>((resolve) => {
    shown = resolve;
  });
  const line: ChatLineSink = (event) => {
    if (event.type === 'conversation') seen.ref = event.ref;
    if (event.type !== 'client_renderable') return;
    seen.callId = event.callId;
    shown();
  };
  const reply = transport.turn({ input: { text: 'Plan a trip' } }, line);
  await asked;
  return { ...seen, reply };
}

Deno.test('answers given while the reply runs steer it, in words the host writes from its card', async () => {
  let release = () => {};
  const holds = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { transport, histories } = askingApp({ holds });
  const { ref, callId, reply } = await asking(transport);
  const answers = answerTo(callId);
  await transport.steer({ conversation: ref, id: 'answers-1', input: { answers } });
  release();
  await reply;
  const words = askResponseText(CARD, answers);
  assert(
    JSON.stringify(histories.at(-1)).includes(JSON.stringify(words).slice(1, -1)),
    'the reply reads the answers in words',
  );
  const { transcript } = await transport.conversation({ conversation: ref });
  const sent = transcript.filter((block) => block.kind === 'user-text');
  assertEquals(sent.length, 2, 'the answers land in the reply, not as a message after it');
  const [, answered] = sent;
  assert(answered?.kind === 'user-text');
  assertEquals([answered.text, answered.answers], [words, answers]);
  assertEquals(askedIn(transcript), null, 'the card is answered');
});

Deno.test('answers steered into a reply are checked against the card it asked', async () => {
  let release = () => {};
  const holds = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { transport } = askingApp({ holds });
  const { ref, callId, reply } = await asking(transport);
  const steer = (input: { answers: AskResponse; text?: string }) =>
    transport.steer({ conversation: ref, id: crypto.randomUUID(), input });
  const other = await assertRejects(() =>
    steer({ answers: { ...answerTo(callId), callId: 'call-9' } }),
  );
  assert(isTheoremStreamError(other));
  assertEquals(other.copy, { key: 'error.request' }, 'answers to another call do not fit');
  await assertRejects(() => steer({ answers: answerTo(callId), text: 'mine' }));
  release();
  await reply;
});

Deno.test('a chat the host does not keep has no card to check answers against', async () => {
  const { transport } = askingApp({ stateless: true });
  const { line } = refOf();
  const error = await assertRejects(() =>
    transport.turn({ input: { answers: answerTo('call-1') } }, line),
  );
  assert(isTheoremStreamError(error));
  assertEquals(error.copy, { key: 'session.answers_closed' });
});

Deno.test('answers given while a kept reply runs steer it, and nothing waits once it ends', async () => {
  let release = () => {};
  const holds = new Promise<void>((resolve) => {
    release = resolve;
  });
  const { transport, histories } = askingApp({ holds });
  const chat = createChatController({ transport, iface: keptInterface() });
  const shown = new Promise<void>((resolve) => {
    const stop = chat.subscribe(() => {
      if (!chat.getState().asked) return;
      stop();
      resolve();
    });
  });
  const running = chat.sendText('Plan a trip');
  await shown;
  const { asked } = chat.getState();
  assert(asked && chat.getState().streaming);
  const answers = answerTo(asked.callId);
  const answering = chat.answer(answers);
  assertEquals(chat.getState().asked, null, 'the card closes once its answers are on their way');
  await answering;
  release();
  await running;
  await new Promise((resolve) => setTimeout(resolve, 0));
  const state = chat.getState();
  assertEquals(state.pendingMessages, [], 'nothing waits once the reply ends');
  assertEquals(state.outgoing, []);
  const sent = state.blocks.filter((block) => block.kind === 'user-text');
  assertEquals(
    sent.map((block) => (block.kind === 'user-text' ? (block.answers ?? null) : null)),
    [null, answers],
    'the answers land in the reply that asked',
  );
  assertEquals(histories.length, 3, 'one reply: it asks, goes on, and reads the answers');
  assertEquals(state.blocks.filter((block) => block.kind === 'turn-done').length, 1);
});

/** The page's interface for the profile `askingApp` serves, kept by the host. */
function keptInterface(): ComposerProfileInterface {
  const iface = interfaceFromProfile(
    defineProfile({
      id: 'ask-answers',
      type: 'text',
      identity: { handle: 'helper', system: 'You reply.' },
      models: { stub: { protocol: 'scripted', provider: 'scripted', apiId: 'stub-model' } },
      tools: { allow: ['ask_user_question', 'stub_tool'] },
      inputs: { text: true },
    }),
    defaultKernelScope.tools,
  );
  if (iface.type !== 'text') throw new Error('expected a text interface');
  return iface;
}

function statelessInterface(): ComposerProfileInterface {
  const iface = interfaceFromProfile(
    defineProfile({
      id: 'ask_answers_page',
      type: 'text',
      identity: { handle: 'ask_answers_page', system: 'You reply.' },
      models: { fast: HOST_BINDINGS.gemini35FlashLite },
      tools: { allow: ['ask_user_question'] },
      inputs: { text: true },
    }),
    defaultKernelScope.tools,
  );
  if (iface.type !== 'text') throw new Error('expected a text interface');
  return { ...iface, providerContinuation: { history: 'stateless' } };
}

/** A transport that answers each turn with `lines`, and keeps the requests. */
function scriptedTransport(lines: (turn: number) => Parameters<ChatLineSink>[0][]) {
  const requests: TheoremTurnRequest[] = [];
  const unused = () => Promise.reject(new Error('unused'));
  const transport: TheoremTransport = {
    turn: (request, line) => {
      requests.push(request);
      for (const event of lines(requests.length)) line(event);
      return Promise.resolve();
    },
    steer: unused,
    stop: () => Promise.resolve(),
    invoke: unused,
    describe: unused,
    conversation: unused,
    rewind: unused,
  };
  return { transport, requests };
}

const ASKING = [
  {
    type: 'tool',
    tool: { callId: 'call-1', name: 'ask_user_question', arguments: {} },
  },
  {
    type: 'tool',
    tool: {
      callId: 'call-1',
      name: 'ask_user_question',
      at: 1,
      phase: 'complete',
      arguments: {},
      output: {
        status: 'awaiting_user_input',
        kind: 'questions',
        prompt: 'Your trip',
        card: CARD,
        allows: ASKED.allows,
      },
    },
  },
  {
    type: 'client_renderable',
    callId: 'call-1',
    name: 'ask_user_question',
    content: {
      status: 'awaiting_user_input',
      kind: 'questions',
      prompt: 'Your trip',
      card: CARD,
      allows: ASKED.allows,
    },
  },
  { type: 'done', stop: { kind: 'completed' } },
] as Parameters<ChatLineSink>[0][];

Deno.test('the page holds the open card, and sends the answers alone as the next message', async () => {
  const { transport, requests } = scriptedTransport((turn) =>
    turn === 1
      ? ASKING
      : [
          { type: 'text', text: 'ok' },
          { type: 'done', stop: { kind: 'completed' } },
        ],
  );
  const chat = createChatController({ transport, iface: statelessInterface() });
  assertEquals(chat.getState().asked, null);
  await chat.sendText('Plan a trip');
  assertEquals(chat.getState().asked?.card, CARD);
  assertEquals(await chat.answer({ ...ANSWERED, callId: 'call-9' }), {
    issues: [{ code: 'wrong_call' }],
  });
  const sent = await chat.answer(ANSWERED);
  assert(sent && 'blocks' in sent);
  assertEquals(requests[1]?.input, { answers: ANSWERED });
  const said = sent.blocks.find((block) => block.kind === 'user-text');
  assert(said?.kind === 'user-text');
  assertEquals([said.text, said.answers], [askResponseText(CARD, ANSWERED), ANSWERED]);
  assertEquals(chat.getState().asked, null);
  assertEquals(await chat.answer(ANSWERED), null);
});

Deno.test('a reply goes on with other work after the card, and its answers are still taken', async () => {
  const host = askingApp({ goesOn: true });
  const iface = await host.transport.describe();
  assert(iface.type === 'text');
  const chat = createChatController({ transport: host.transport, iface });
  await chat.sendText('Plan a trip');
  const tools = chat
    .getState()
    .blocks.flatMap((block) => (block.kind === 'tool' ? [block.tool.name] : []));
  assertEquals(tools, ['ask_user_question', 'stub_tool'], 'the reply ran on after the card');
  const asked = chat.getState().asked;
  assert(asked);
  const sent = await chat.answer(answerTo(asked.callId));
  assert(sent && 'blocks' in sent, JSON.stringify(sent));
  assertEquals(chat.getState().failure, null);
  assertEquals(chat.getState().asked, null);
});

/**
 * A chat whose first reply asks the card and runs on until `finish`, and the requests it sent: every
 * later reply ends at once. `shown` settles once the card shows.
 */
function askWhileRunning(options: { held?: ChatHold } = {}) {
  const requests: TheoremTurnRequest[] = [];
  let finish = () => {};
  const unused = () => Promise.reject(new Error('unused'));
  const transport: TheoremTransport = {
    turn: (request, line) => {
      requests.push(request);
      if (requests.length > 1) {
        line({ type: 'done', stop: { kind: 'completed' } });
        return Promise.resolve();
      }
      for (const event of ASKING.slice(0, -1)) line(event);
      line({ type: 'text', text: 'Meanwhile, I am looking at flights.' });
      return new Promise<void>((resolve) => {
        finish = () => {
          line({ type: 'done', stop: { kind: 'completed' } });
          resolve();
        };
      });
    },
    steer: unused,
    stop: () => Promise.resolve(),
    invoke: unused,
    describe: unused,
    conversation: unused,
    rewind: unused,
  };
  const iface = statelessInterface();
  const chat = createChatController({ transport, iface });
  // why: The chat draws a stream once a frame, so the card shows on the change that draws it.
  const shown = new Promise<void>((resolve) => {
    const stop = chat.subscribe(() => {
      if (!chat.getState().asked) return;
      stop();
      resolve();
    });
  });
  const running = chat.sendText('Plan a trip');
  // why: A hold set before the send would hold the first message too.
  if (options.held) chat.update({ transport, iface, held: options.held });
  return { chat, requests, shown, running, finish: () => finish() };
}

Deno.test('the card shows while the reply runs, and answers given then wait for its end', async () => {
  const { chat, requests, shown, running, finish } = askWhileRunning();
  await shown;
  assert(chat.getState().streaming);
  assertEquals(chat.getState().asked?.callId, 'call-1', 'the card shows once it is asked');
  await chat.answer(ANSWERED);
  assertEquals(chat.getState().asked, null, 'the card closes once its answers wait');
  const [waiting] = chat.getState().pendingMessages;
  assert(waiting, 'the answers wait');
  assertEquals(waiting.draft.answers, ANSWERED);
  assertEquals(isEditable(waiting), false);
  assertEquals(requests.length, 1, 'the answers wait for the reply to end');
  finish();
  await running;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assertEquals(requests[1]?.input, { answers: ANSWERED });
});

Deno.test("the host's hold on sends holds no answers: the host asked for them", async () => {
  const { chat, requests, shown, running, finish } = askWhileRunning({
    held: { message: 'You have no messages left today.' },
  });
  await shown;
  await chat.answer(ANSWERED);
  assertEquals(
    chat.getState().pendingMessages.map((m) => m.kind),
    ['queue'],
  );
  finish();
  await running;
  await new Promise((resolve) => setTimeout(resolve, 0));
  assertEquals(requests[1]?.input, { answers: ANSWERED }, 'held, the answers still go');
  assertEquals(chat.getState().held?.message, 'You have no messages left today.');
});

Deno.test('answers the host never takes stay Not sent, the card opens again, and Retry, not Edit, sends them', async () => {
  const host = askingApp();
  const sent: TheoremTurnRequest[] = [];
  let down = false;
  const transport: TheoremTransport = {
    ...host.transport,
    turn: (request, line, signal) => {
      sent.push(request);
      return down
        ? Promise.reject(new TheoremStreamError('unavailable', 'the host is down'))
        : host.transport.turn(request, line, signal);
    },
  };
  const iface = await host.transport.describe();
  assert(iface.type === 'text');
  const chat = createChatController({ transport, iface });
  await chat.sendText('Plan a trip');
  const asked = chat.getState().asked;
  assert(asked);
  const answers = answerTo(asked.callId);
  down = true;
  await chat.answer(answers);
  const [message] = chat.getState().outgoing;
  assert(message?.status === 'not_sent');
  assertEquals(
    [message.draft.text, message.draft.answers],
    [askResponseText(CARD, answers), answers],
  );
  assertEquals(chat.getState().asked?.callId, asked.callId);
  assertEquals(isEditable(message), false);
  await chat.edit(message.id);
  assertEquals(chat.getState().outgoing, [message], 'Edit leaves answers where they are');
  assertEquals(chat.getState().draftText, '');
  down = false;
  await chat.retry(message.id);
  assertEquals(sent.at(-1)?.input, { answers });
  assertEquals(chat.getState().outgoing, []);
  assertEquals(chat.getState().asked, null);
  const said = chat
    .getState()
    .blocks.filter((block) => block.kind === 'user-text')
    .at(-1);
  assert(said?.kind === 'user-text');
  assertEquals(said.answers, answers);
});

Deno.test('a draft walks the card: leave it to the agent, go on, then send', () => {
  let draft = askDraftStart();
  assertEquals(askDraftQuestion(ASKED, draft).id, 'when');
  assertEquals(askDraftAction(ASKED, draft), 'agent_decides');
  draft = askDraftAnswer(draft, {
    questionId: 'when',
    kind: 'select',
    mode: 'answered',
    value: ['fall'],
  });
  assertEquals(askDraftAction(ASKED, draft), 'next');
  draft = askDraftGo(ASKED, draft, 9);
  assertEquals(askDraftQuestion(ASKED, draft).id, 'who');
  assertEquals(askDraftIssues(ASKED, draft, 'who'), [{ questionId: 'who', code: 'missing' }]);
  draft = askDraftDecide(ASKED, draft);
  assertEquals(draft.step, 1);
  assertEquals(askDraftAction(ASKED, draft), 'submit');
  assertEquals(askDraftIssues(ASKED, draft), []);
  assertEquals(askDraftSend(ASKED, draft), { response: ANSWERED, files: [] });
  assertEquals(askDraftClear(draft, 'who').answers.who, undefined);
  assertEquals(askSkipped(ASKED), { response: { callId: 'call-1', status: 'skipped' }, files: [] });
});

Deno.test('a draft keeps only the photos an answer names, each numbered by its place', () => {
  const [pots] = PHOTOS.questions;
  assert(pots?.kind === 'media_upload');
  const file = (name: string) => new File(['x'], name, { type: 'image/png' });
  const [a, b, c] = [file('a.png'), file('b.png'), file('c.png')];
  let draft = askDraftUpload(askDraftStart(), pots, [a, b, c]);
  assertEquals(draft.files, [a, b, c]);
  draft = askDraftAnswer(draft, {
    questionId: 'pots',
    kind: 'media_upload',
    mode: 'answered',
    value: [{ attachment: 2 }],
  });
  assertEquals(draft.files, [c], 'a photo no answer names is let go');
  assertEquals(draft.answers.pots, {
    questionId: 'pots',
    kind: 'media_upload',
    mode: 'answered',
    value: [{ attachment: 0 }],
  });
  draft = askDraftUpload(draft, pots, [a]);
  assertEquals(draft.files, [c, a]);
  assertEquals(askDraftClear(draft, 'pots').files, [], 'a cleared answer lets its photos go');
});

Deno.test('without "You decide", the main button goes on or sends, and the issues say why not', () => {
  const asked = { ...ASKED, allows: { ...ASKED.allows, agentDecides: false } };
  const draft = askDraftStart();
  assertEquals(askDraftAction(asked, draft), 'next');
  assertEquals(askDraftIssues(asked, draft, 'when'), [{ questionId: 'when', code: 'missing' }]);
  const wrong = askDraftAnswer(draft, {
    questionId: 'when',
    kind: 'select',
    mode: 'answered',
    value: ['winter'],
  });
  assertEquals(askDraftIssues(asked, wrong, 'when'), [
    { questionId: 'when', code: 'unknown_option' },
  ]);
  assertEquals(askDraftAction(asked, askDraftGo(asked, draft, -3)), 'next');
});

Deno.test("the person's own words go beside a pick, stand alone without one, and go when blanked", () => {
  const when = CARD.questions[0];
  const who = CARD.questions[1];
  assert(when && who);
  const fall: AskAnswer = {
    questionId: 'when',
    kind: 'select',
    mode: 'answered',
    value: ['fall'],
  };
  const added = askWithOwnWords(when, fall, 'Late fall');
  assertEquals(added, { ...fall, somethingElse: 'Late fall' });
  assertEquals(askOwnWords(added ?? undefined), 'Late fall');
  assertEquals(askWithOwnWords(when, added ?? undefined, '  '), fall);
  const alone = askWithOwnWords(when, undefined, 'Winter');
  assertEquals(alone, {
    questionId: 'when',
    kind: 'select',
    mode: 'something_else',
    text: 'Winter',
  });
  assertEquals(askOwnWords(alone ?? undefined), 'Winter');
  assertEquals(askWithOwnWords(when, alone ?? undefined, ''), null);
  const decided: AskAnswer = { questionId: 'when', kind: 'select', mode: 'agent_decides' };
  assertEquals(askWithOwnWords(when, decided, ''), null);
  assertEquals(askOwnWords(decided), '');
  assertEquals(askOwnWords(undefined), '');
  // why: a written answer is its own words already, so it takes no "Something else".
  const typed: AskAnswer = {
    questionId: 'who',
    kind: 'textarea',
    mode: 'answered',
    value: 'Two of us',
  };
  assertEquals(askWithOwnWords(who, typed, 'ignored'), typed);
  assertEquals(askWithOwnWords(who, undefined, 'ignored'), null);
});
