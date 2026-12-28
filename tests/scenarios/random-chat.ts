/**
 * A chat scenario from a seed: a person who presses anything at any time, and a host that says
 * anything in any order.
 *
 * @module
 */

import type { Act, Answer, ChatScenario, ChatSetup, Step } from './format.ts';
import { turnLines } from './random-lines.ts';
import type { Json, JsonObject, Pick } from './random-pick.ts';

const INTERFACES = [
  'text',
  'hosted',
  'limited',
  'redacting25',
  'redacting35',
  'photos',
  'voice',
  'asking',
  'askingHosted',
  'options',
];

const FILES = {
  leaf: { name: 'leaf.png', type: 'image/png', text: 'leaf' },
  note: { name: 'note.txt', type: 'text/plain', text: 'note' },
  sound: { name: 'voice.webm', type: 'audio/webm', text: 'sound' },
};

/** The routes a host may answer by rule, apart from the turn itself. */
const SIDE_ROUTES = [
  'conversation',
  'follow',
  'notify',
  'stop',
  'steer',
  'wake',
  'page-result',
  'rewind',
];

const pendingMessage = (pick: Pick, id: string) =>
  ({
    id,
    kind: pick.of(['steer', 'queue', 'stash']),
    draft: { text: pick.text() },
    createdAt: 1,
    updatedAt: 1,
    ...(pick.chance(0.2) ? { saved: { landsAs: ['row-1'] } } : {}),
  }) satisfies JsonObject;

function transcript(pick: Pick): Json[] {
  const rows: Json[] = [];
  for (let turn = pick.int(0, 3); turn > 0; turn--) {
    rows.push(
      {
        id: `user-${turn}`,
        kind: 'user-text',
        text: pick.text(),
        ...(pick.chance(0.4) ? { host: { sent: `row-${turn}` } } : {}),
      },
      { id: `text-${turn}`, kind: 'text', text: pick.text() },
      { id: `done-${turn}`, kind: 'turn-done', text: '' },
    );
  }
  return rows;
}

function conversationView(pick: Pick): JsonObject {
  const view: JsonObject = { transcript: transcript(pick) };
  if (pick.chance(0.2)) view.earlier = 'text-1';
  if (pick.chance(0.3)) view.running = { since: 1, prompt: [pick.text()] };
  if (pick.chance(0.3)) view.notify = pick.chance(0.5) ? {} : { retryMs: pick.of([500, 5000]) };
  if (pick.chance(0.3)) view.follow = true;
  if (pick.chance(0.2)) view.wake = true;
  if (pick.chance(0.2)) view.paused = { events: turnLines(pick, 9) };
  return view;
}

const refusal = (pick: Pick): Answer => ({
  status: pick.of([400, 401, 404, 409, 429, 500, 503]),
  json: pick.chance(0.7) ? { error: 'No.', errorKind: 'unavailable' } : pick.junk(),
});

const broken = (pick: Pick): Answer =>
  pick.chance(0.6) ? { fail: 'Offline' } : { status: 200, text: '{not json', end: true };

/** How a host answers one of the routes beside the turn. */
function sideAnswer(pick: Pick, route: string): Answer {
  if (pick.chance(0.15)) return refusal(pick);
  if (pick.chance(0.1)) return broken(pick);
  if (pick.chance(0.05)) return { json: pick.junk() };
  if (route === 'conversation') {
    const view = conversationView(pick);
    return { json: pick.chance(0.2) ? pick.mutate(view) : view };
  }
  if (route === 'rewind') {
    return { json: { conversation: 'ref-2', view: { transcript: transcript(pick) } } };
  }
  if (route === 'follow' || route === 'wake') {
    return { lines: pick.disturb(turnLines(pick, pick.int(1, 9))), end: true };
  }
  if (route === 'notify') {
    return {
      headers: { 'x-theorem-keep-alive': '1' },
      lines: [{ type: 'changed' }],
      ...(pick.chance(0.7) ? { end: true } : {}),
    };
  }
  return { json: {} };
}

function setup(pick: Pick): ChatSetup {
  const chat: ChatSetup = {
    iface: pick.of(INTERFACES),
    pageTools: {
      highlight: pick.of<NonNullable<ChatSetup['pageTools']>[string]>([
        { output: { shown: true }, afterDelivered: 'told', afterHeard: 'told' },
        { failed: 'No page.' },
        { throws: 'It threw.' },
        { holds: true },
        { output: { shown: true } },
      ]),
    },
  };
  if (pick.chance(0.4)) chat.conversation = 'ref-1';
  if (chat.conversation && pick.chance(0.6)) chat.conversationView = conversationView(pick);
  if (pick.chance(0.3)) chat.initialText = pick.text();
  if (pick.chance(0.2)) chat.initialFiles = ['leaf'];
  if (pick.chance(0.2)) {
    // why: The client keeps no blank message, so an app that hands one over breaks its contract.
    chat.initialPending = [pendingMessage(pick, 'kept-1'), pendingMessage(pick, 'kept-2')].filter(
      ({ draft }) => draft.text.trim() !== '',
    );
  }
  if (pick.chance(0.2)) {
    chat.initialNotSent = [{ id: 'lost-1', draft: { text: pick.text() }, at: 1 }];
  }
  if (pick.chance(0.3)) chat.sentIdOf = 'sent';
  if (pick.chance(0.3)) chat.refText = { 'doc-7': '#doc-7' };
  if (pick.chance(0.1)) chat.held = { message: 'Wait.' };
  if (pick.chance(0.2)) chat.context = { page: pick.text() };
  return chat;
}

const pendingId = (pick: Pick): Json =>
  pick.of<Json>([
    { $from: 'state.pendingMessages.0.id' },
    { $from: 'state.pendingMessages.0.id' },
    'kept-1',
    'no-such-message',
  ]);

/** Something a person does, or an app does for one. */
function press(pick: Pick): Act {
  const say = (): Json => pick.text();
  return pick.weighted<Act>([
    [10, () => ({ do: 'sendText', args: [say()] })],
    [4, () => ({ do: 'setDraftText', args: [say()] })],
    [4, () => ({ do: 'submit' })],
    [5, () => ({ do: 'enqueue', args: [pick.of(['queue', 'stash', 'steer'])] })],
    [6, () => ({ do: 'stop' })],
    [2, () => ({ do: 'retry', args: [{ $from: 'state.outgoing.0.id' }] })],
    [2, () => ({ do: 'edit', args: [{ $from: 'state.outgoing.0.id' }] })],
    [2, () => ({ do: 'edit', args: [pendingId(pick)] })],
    [2, () => ({ do: 'refresh' })],
    [1, () => ({ do: 'loadEarlier' })],
    [1, () => ({ do: 'branch', args: [pick.of([1, -1])] })],
    [
      1,
      () => ({
        do: 'setDraftParts',
        args: [
          [
            { type: 'text', text: say() },
            { type: 'ref', kind: 'document', id: pick.of(['doc-7', '__proto__']) },
          ],
        ],
      }),
    ],
    [2, () => ({ do: 'restorePending', args: [pendingId(pick)] })],
    [2, () => ({ do: 'queuePending', args: [pendingId(pick)] })],
    [2, () => ({ do: 'movePending', args: [pendingId(pick), pick.of(['up', 'down'])] })],
    [1, () => ({ do: 'pend', args: [pendingMessage(pick, `pend-${pick.int(1, 3)}`)] })],
    [1, () => ({ do: 'setPendingMessages', args: [[pendingMessage(pick, 'set-1')]] })],
    [
      3,
      () => ({
        do: 'sendNow',
        args: pick.chance(0.5) ? [] : [{ $from: 'state.pendingMessages.0' }],
      }),
    ],
    [4, () => ({ do: 'decide', args: [pick.of(['allow', 'deny', 'approve'])] })],
    [2, () => ({ do: 'authenticate', args: pick.chance(0.5) ? [] : ['key-123'] })],
    [
      2,
      () => ({
        do: 'answer',
        args: [
          {
            callId: `call-${pick.int(1, 30)}`,
            status: pick.of(['answered', 'skipped']),
            answers: [{ questionId: 'when', kind: 'select', mode: 'answered', value: ['fall'] }],
          },
        ],
      }),
    ],
    [2, () => ({ do: 'menuAction', args: [pick.of(['stash', 'send_now', 'queue'])] })],
    [1, () => ({ do: 'setPendingFiles', args: [[{ $file: pick.of(['leaf', 'note']) }]] })],
    [1, () => ({ do: 'setPendingFiles', args: [{ $append: { $file: 'leaf' } }] })],
    [1, () => ({ do: 'setPendingVoice', args: [[{ $file: 'sound' }]] })],
    [1, () => ({ do: 'pickOption', args: ['tone', pick.of(['dry', 'warm', 'none'])] })],
    [1, () => ({ do: 'setGeneration', args: [{ modelId: 'fast', effort: 'high' }] })],
    [
      2,
      () => ({
        do: 'update',
        args: [
          pick.of<Json>([
            { held: { message: 'Wait.' } },
            { held: null },
            { conversation: 'ref-2' },
            { iface: pick.of(INTERFACES) },
          ]),
        ],
      }),
    ],
    [1, () => ({ do: 'subscribe' })],
    [1, () => ({ do: 'unsubscribe' })],
  ]);
}

/** A press that most likely starts a turn. */
const STARTS = ['sendText', 'submit', 'retry', 'sendNow', 'decide', 'authenticate', 'answer'];

export function randomChat(pick: Pick, name: string): ChatScenario {
  const steps: Step[] = [];
  let acts = 0;
  let turns = 0;
  /** What the host has yet to send on the open turn, a part at a time. */
  let coming: Answer[] = [];
  const act = (done: Act): Act => {
    acts++;
    if (STARTS.includes(done.do) && coming.length === 0) {
      turns++;
      coming = pick.chance(0.1)
        ? [refusal(pick)]
        : pick.parts(pick.disturb(turnLines(pick, turns)));
      if (pick.chance(0.8)) coming.push(pick.chance(0.8) ? { end: true } : { fail: 'Offline' });
    }
    return { ...done, as: `a${acts}` };
  };

  const answers: Record<string, Answer> = {};
  for (const route of SIDE_ROUTES) {
    if (pick.chance(0.7)) answers[route] = sideAnswer(pick, route);
  }
  if (pick.chance(0.85)) steps.push(act({ do: 'subscribe' }));
  if (pick.chance(0.8)) steps.push(act({ do: 'sendText', args: [pick.text()] }));
  for (let left = pick.int(4, 26); left > 0; left--) {
    steps.push(
      pick.weighted<Step>([
        [
          coming.length > 0 ? 14 : 0,
          () => {
            const part = coming.shift() ?? { end: true };
            return { host: 'turn', ...part };
          },
        ],
        [6, () => act(press(pick))],
        [3, () => ({ together: Array.from({ length: pick.int(2, 4) }, () => act(press(pick))) })],
        [2, () => ({ clock: pick.of([1, 50, 1000, 5000, 20_000, 60_000]) })],
        [
          1,
          () => {
            const route = pick.of(SIDE_ROUTES);
            return { host: route, ...sideAnswer(pick, route) };
          },
        ],
        [
          1,
          () => {
            const route = pick.of(SIDE_ROUTES);
            return {
              answers: { [route]: pick.chance(0.4) ? null : sideAnswer(pick, route) },
            };
          },
        ],
        [
          0.7,
          () => {
            coming = [];
            return { reload: pick.chance(0.5) ? {} : { conversation: 'ref-1' } };
          },
        ],
      ]),
    );
  }

  // The person leaves, and whatever the host still holds goes wrong or ends at once.
  steps.push({
    answers: {
      turn: { lines: [{ type: 'done', stop: { kind: 'completed' } }], end: true },
      invoke: { lines: [{ type: 'done', stop: { kind: 'completed' } }], end: true },
      conversation: { json: { transcript: [] } },
      follow: { end: true },
      wake: { end: true },
      notify: { end: true },
      steer: { status: 404, json: { error: 'No.', errorKind: 'unavailable' } },
      rewind: { status: 404, json: { error: 'No.', errorKind: 'unavailable' } },
      stop: { fail: 'Offline' },
      'page-result': { json: {} },
      describe: { fail: 'Offline' },
    },
  });
  steps.push({ do: 'stop', as: 'last1' }, { do: 'stop', as: 'last2' });
  steps.push({ do: 'unsubscribe', as: 'left' }, { clock: 60_000 }, { do: 'stop', as: 'last3' });
  steps.push({ clock: 60_000 });
  return { name, chat: setup(pick), files: FILES, answers, steps };
}
