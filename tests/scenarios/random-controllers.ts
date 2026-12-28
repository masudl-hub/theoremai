/**
 * A scenario from a seed for one of the smaller controllers: host calls, decisions, embeddings,
 * the interface loader, the chat view and the live captions.
 *
 * @module
 */

import type { Act, Answer, ControllerScenario, ControllerStep } from './format.ts';
import { liveEvents, toolLines, turnLines } from './random-lines.ts';
import type { Json, JsonObject, Pick } from './random-pick.ts';

/** Whether `event` says it is a tool event and has none. */
const isBareTool = (event: unknown): boolean =>
  typeof event === 'object' &&
  event !== null &&
  Reflect.get(event, 'type') === 'tool' &&
  !Reflect.get(event, 'tool');

type ControllerAct = Act & { on?: string };
type Made = ControllerScenario['make'];

/** One kind of controller: how it is made, what is pressed on it, and how its host answers. */
type Kind = {
  make: Made;
  endpoint?: string;
  routes: string[];
  press: () => ControllerAct;
  answer: (route: string) => Answer;
};

const refused = (pick: Pick): Answer =>
  pick.of<Answer>([
    { status: 503, json: { error: 'No.', errorKind: 'unavailable' } },
    { status: 500, json: pick.junk() },
    { fail: 'Offline' },
    { text: '{not json', end: true },
    { json: pick.junk() },
  ]);

const described = (pick: Pick, iface: JsonObject): Answer => ({
  json: { interface: pick.chance(0.15) ? pick.mutate(iface) : iface },
});

/** A host of one contract: it refuses, says what it has, or answers a call. */
const hostOf =
  (pick: Pick, iface: JsonObject, called: () => Answer): Kind['answer'] =>
  (route) => {
    if (pick.chance(0.15)) return refused(pick);
    return route === 'describe' ? described(pick, iface) : called();
  };

const resulting = (pick: Pick, result: JsonObject): Answer => ({
  json: { result: pick.chance(0.2) ? pick.mutate(result) : result },
});

const transports = (call: string, endpoint: string): Made =>
  [
    { as: 't', endpoint },
    { as: 't2', endpoint: `${endpoint}/two` },
  ].map((made) => ({
    call,
    args: [{ fetch: { $fetch: true }, endpoint: made.endpoint }],
    as: made.as,
  }));

const nextTransport = (pick: Pick): ControllerAct => ({
  do: 'update',
  args: [{ transport: { $kept: pick.of(['t', 't2']) } }],
});

function host(pick: Pick): Kind {
  const tool: JsonObject = {
    name: 'lookup',
    description: 'Looks up.',
    kind: 'function',
    access: 'read-only',
    permission: 'auto',
    inputSchema: { type: 'object' },
    outputSchema: { type: 'object' },
  };
  return {
    endpoint: '/api/host',
    make: [
      ...transports('createHostTransport', '/api/host'),
      {
        call: 'createHostController',
        args: [
          {
            transport: { $kept: 't' },
            ...(pick.chance(0.5)
              ? { pageTools: { $pageTools: { lookup: { output: { shown: true } } } } }
              : {}),
          },
        ],
        as: 'it',
      },
    ],
    routes: ['describe', 'invoke', 'call'],
    press: () =>
      pick.weighted<ControllerAct>([
        [6, () => ({ do: 'run', args: ['lookup', { q: pick.junk(1) }] })],
        [3, () => ({ do: 'cancel', args: [{ $kept: 'state.calls.0.id' }] })],
        [1, () => ({ do: 'cancelAll' })],
        [
          3,
          () => ({
            do: 'answer',
            args: [{ $kept: 'state.calls.0.id' }, { action: pick.of(['approve', 'deny']) }],
          }),
        ],
        [1, () => nextTransport(pick)],
      ]),
    answer: hostOf(pick, { type: 'host', id: 'h', tools: [tool] }, () => {
      const [part] = pick.parts(pick.disturb(toolLines(pick, 'lookup', pick.int(1, 5))));
      return { ...(part ?? {}), ...(pick.chance(0.6) ? { end: true } : {}) };
    }),
  };
}

function decision(pick: Pick): Kind {
  const answers: JsonObject = {
    q: { type: 'choice', choice: 'yes', confidence: 0.9, probabilities: { yes: 0.9, no: 0.1 } },
  };
  return {
    endpoint: '/api/decision',
    make: [
      ...transports('createDecisionTransport', '/api/decision'),
      { call: 'createDecisionController', args: [{ transport: { $kept: 't' } }], as: 'it' },
    ],
    routes: ['describe', 'decide'],
    press: () =>
      pick.weighted<ControllerAct>([
        [6, () => ({ do: 'decide', args: [pick.text()] })],
        [3, () => ({ do: 'cancel' })],
        [1, () => nextTransport(pick)],
      ]),
    answer: hostOf(
      pick,
      {
        type: 'decision',
        identity: { handle: 'd' },
        contract: 'c1',
        questions: [{ id: 'q', type: 'choice', labels: ['yes', 'no'] }],
      },
      () => resulting(pick, { model: 'm', answers, usage: { inputTokens: 1, outputTokens: 1 } }),
    ),
  };
}

function embedding(pick: Pick): Kind {
  const index = pick.chance(0.5);
  const texts = (): Json => Array.from({ length: pick.int(0, 4) }, () => pick.text());
  return {
    endpoint: '/api/embedding',
    make: [
      ...transports('createEmbeddingTransport', '/api/embedding'),
      {
        call: index ? 'createEmbeddingIndexController' : 'createEmbeddingController',
        args: [{ transport: { $kept: 't' } }],
        as: 'it',
      },
    ],
    routes: ['describe', 'embed'],
    press: () =>
      pick.weighted<ControllerAct>([
        [
          6,
          () =>
            index
              ? {
                  do: 'index',
                  args: [texts(), { text: true, maxInputs: pick.of([1, 2, 100]) }],
                }
              : { do: 'embed', args: [texts(), { task: 'retrieval_query' }] },
        ],
        [3, () => ({ do: 'cancel' })],
        [1, () => nextTransport(pick)],
      ]),
    answer: hostOf(
      pick,
      { type: 'embedding', identity: { handle: 'e' }, inputs: { text: true } },
      () =>
        resulting(pick, {
          model: 'm',
          embeddings: Array.from({ length: pick.int(0, 3) }, (_, at) => ({
            index: at,
            values: [1, 0],
            dimensions: 2,
          })),
          usage: { inputTokens: 1, costUsd: 0.1 },
        }),
    ),
  };
}

function loader(pick: Pick): Kind {
  return {
    make: [
      { call: 'createHttpTransport', args: [{ fetch: { $fetch: true } }], as: 't' },
      {
        call: 'createHttpTransport',
        args: [{ fetch: { $fetch: true }, endpoint: '/api/theorem/two' }],
        as: 't2',
      },
      { call: 'createInterfaceController', args: [{ transport: { $kept: 't' } }], as: 'it' },
    ],
    routes: ['describe', 'two'],
    press: () => nextTransport(pick),
    answer: () =>
      pick.chance(0.4)
        ? refused(pick)
        : described(pick, { type: 'chat', id: 'text', identity: { handle: 'text' } }),
  };
}

function view(pick: Pick): Kind {
  return {
    make: [
      { call: 'createHttpTransport', args: [{ fetch: { $fetch: true } }], as: 't' },
      {
        call: 'createChatController',
        args: [{ iface: { $iface: pick.of(['text', 'hosted']) }, transport: { $kept: 't' } }],
        as: 'chat',
      },
      { call: 'createChatView', args: [{ $kept: 'chat' }], as: 'it' },
    ],
    routes: ['turn', 'stop'],
    press: () =>
      pick.weighted<ControllerAct>([
        [4, () => ({ do: 'sendText', on: 'chat', args: [pick.text()] })],
        [2, () => ({ do: 'setDraftText', on: 'chat', args: [pick.text()] })],
        [2, () => ({ do: 'decide', on: 'chat', args: [pick.of(['allow', 'deny'])] })],
        [2, () => ({ do: 'stop', on: 'chat' })],
      ]),
    answer: (route) => {
      if (pick.chance(0.1)) return refused(pick);
      if (route === 'stop') return pick.chance(0.5) ? { json: {} } : { fail: 'Offline' };
      return {
        lines: pick.disturb(turnLines(pick, pick.int(1, 9))),
        ...(pick.chance(0.6) ? { end: true } : {}),
      };
    },
  };
}

function captions(pick: Pick): Kind {
  let events: Json[] = [];
  return {
    make: [{ call: 'createLiveCaptionLog', as: 'it' }],
    routes: [],
    press: () =>
      pick.weighted<ControllerAct>([
        [
          5,
          () => ({
            do: 'applyTranscript',
            args: [pick.text(), pick.chance(0.5), pick.chance(0.5)],
          }),
        ],
        [
          6,
          () => {
            // The client checks an event before the log has it: here only their order is hostile.
            if (events.length === 0) {
              const all = pick.disturb(liveEvents(pick, pick.int(1, 9)));
              events = all.filter((event) => !isBareTool(event));
            }
            return { do: 'applyTurnEvent', args: [events.shift() ?? { type: 'hologram' }] };
          },
        ],
        [1, () => ({ do: 'noteSentText', args: [pick.text()] })],
        [1, () => ({ do: 'beginNextCall' })],
        [1, () => ({ do: 'clear' })],
      ]),
    answer: () => ({ json: {} }),
  };
}

export function randomController(pick: Pick, name: string): ControllerScenario {
  const kind = pick.of([host, host, decision, embedding, embedding, loader, view, captions])(pick);
  const steps: ControllerStep[] = [];
  let acts = 0;
  const act = (done: ControllerAct): ControllerAct => {
    acts++;
    return { ...done, as: `a${acts}` };
  };
  if (pick.chance(0.9)) steps.push(act({ do: 'subscribe' }));
  for (let left = pick.int(4, 20); left > 0; left--) {
    const hosted = kind.routes.length > 0;
    steps.push(
      pick.weighted<ControllerStep>([
        [5, () => act(kind.press())],
        [2, () => ({ together: Array.from({ length: pick.int(2, 4) }, () => act(kind.press())) })],
        [
          hosted ? 7 : 0,
          () => {
            const route = pick.of(kind.routes);
            // Any request of the route, so that an earlier one is answered after a later one.
            const nth = pick.chance(0.3) ? { nth: pick.int(0, 3) } : {};
            return { host: route, ...nth, ...kind.answer(route) };
          },
        ],
        [
          hosted ? 1 : 0,
          () => {
            const route = pick.of(kind.routes);
            return { answers: { [route]: pick.chance(0.4) ? null : kind.answer(route) } };
          },
        ],
        [1, () => ({ clock: pick.of([1, 1000, 60_000]) })],
        [0.5, () => act({ do: 'subscribe' })],
        [0.7, () => act({ do: 'unsubscribe' })],
      ]),
    );
  }

  // Whatever is still open ends, and then nobody listens any more.
  const ends: Record<string, Answer> = {};
  for (const route of kind.routes) {
    ends[route] = { fail: 'Offline' };
    steps.push({ host: route, fail: 'Offline' }, { host: route, fail: 'Offline' });
  }
  if (kind.routes.length > 0) steps.push({ answers: ends });
  if (kind.routes.includes('stop')) {
    steps.push({ do: 'stop', on: 'chat', as: 'stopped' });
  }
  steps.push({ clock: 60_000 });
  return {
    name,
    ...(kind.endpoint ? { endpoint: kind.endpoint } : {}),
    make: kind.make,
    steps,
  };
}
