/**
 * What the scenarios use of the client: each action, option, value of the state, request and
 * callback `swift/parity.json` lists, and each kind of value a host can send. What no scenario
 * uses, nothing proves the same in Swift.
 *
 * @module
 */

import { ERROR_KINDS } from '../../src/guardrails/theorem-error.ts';
import type { TranscriptBlock } from '../../src/interface/mod.ts';
import type { SessionEvent, ToolCallPhase } from '../../src/kernel/turn-events.ts';
import { TOOL_GATE_KINDS, TURN_STOP_KINDS } from '../../src/kernel/vocabulary.ts';
import { CHAT_LINES } from '../../web/src/client/transport.ts';
import type {
  ChatScenario,
  ControllerScenario,
  FunctionCall,
  FunctionScenario,
  LiveScenario,
} from './format.ts';

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** Each object within a value, itself included. */
function* objectsIn(value: unknown): Generator<Fields> {
  if (Array.isArray(value)) for (const one of value) yield* objectsIn(one);
  if (!isFields(value)) return;
  yield value;
  for (const one of Object.values(value)) yield* objectsIn(one);
}

/** The value of `field` in each object a scenario or its trace holds. */
const valuesOf = (field: string, played: unknown): Set<unknown> =>
  new Set([...objectsIn(played)].map((object) => object[field]));

const BLOCKS: Record<TranscriptBlock['kind'], true> = {
  'user-text': true,
  'user-attachment': true,
  'user-voice': true,
  thought: true,
  text: true,
  tool: true,
  'tool-end': true,
  'client-renderable': true,
  structured: true,
  media: true,
  grounding: true,
  citation: true,
  evidence: true,
  guardrail: true,
  'late-results': true,
  resumed: true,
  error: true,
  'turn-done': true,
};
const SESSION: Record<SessionEvent['kind'], true> = {
  closing_soon: true,
  ended: true,
  waiting_for_input: true,
  turn_complete: true,
  working: true,
  idle: true,
};
const PHASES: Record<ToolCallPhase, true> = {
  running: true,
  dispatch: true,
  progress: true,
  draft: true,
  warning: true,
  complete: true,
  gate: true,
  background: true,
  error: true,
  cancel: true,
};

/** Members a scenario cannot name, and what stands for each. */
export const NOT_NAMED: Record<string, string> = {
  'ChatController.getState': 'Every `expect` and every trace reads the state through it.',
  'ChatOptions.transport': 'Every scenario runs on the real HTTP transport.',
  'TheoremTransport.traces': 'A trace feed is a developer tool on the host, not a chat request.',
  'LiveCallController.getState':
    'Every `expect` and every trace of a call reads the state through it.',
  'LiveCallController.subscribe':
    'Every scenario of a call listens, and `heard` counts what it hears.',
  'LiveCallController.traces': 'It keeps what `onTrace` tells, which the client scenarios cover.',
};

/** What each function that makes a controller gives: its type, and the type of its state. */
const MADE: Record<string, { controller?: string; state: string }> = {
  createDecisionController: { controller: 'DecisionController', state: 'TheoremDecisionState' },
  createEmbeddingController: { controller: 'EmbeddingController', state: 'TheoremEmbeddingState' },
  createEmbeddingIndexController: {
    controller: 'EmbeddingIndexController',
    state: 'EmbeddingIndexState',
  },
  createHostController: { controller: 'HostController', state: 'TheoremHostState' },
  createInterfaceController: { controller: 'InterfaceController', state: 'TheoremInterfaceState' },
  createChatView: { state: 'ChatViewState' },
  createLiveCaptionLog: { state: 'LiveCaptionLogState' },
};

const actionsOf = (steps: readonly unknown[]) => valuesOf('do', steps);
const keysOf = (all: readonly unknown[]): Set<unknown> =>
  new Set(all.filter(isFields).flatMap((one) => Object.keys(one)));

/** What the controller scenarios use of each controller, its state and its options. */
function usedOfControllers(all: readonly ControllerScenario[]): Record<string, Set<unknown>> {
  const used: Record<string, Set<unknown>> = {};
  const add = (type: string, names: Iterable<unknown>) => {
    used[type] = new Set([...(used[type] ?? []), ...names]);
  };
  for (const { make, steps } of all) {
    const made = MADE[make.at(-1)?.call ?? ''];
    if (!made) continue;
    const states = steps.flatMap((step) => ('expect' in step ? [step.expect.state] : []));
    const acts = [...actionsOf(steps)].map((name) => String(name).split('.')[0]);
    add(made.state, [...keysOf(states), ...acts]);
    if (made.controller)
      add(made.controller, [...acts, ...(states.length > 0 ? ['getState'] : [])]);
    if (made.controller !== 'HostController') continue;
    const given = [...objectsIn(steps)].filter((step) => step.do === 'update');
    add('HostControllerOptions', keysOf([...make, ...given].flatMap(({ args }) => args ?? [])));
    add('HostCallState', keysOf(states.flatMap((state) => state?.calls ?? [])));
  }
  return used;
}

/** What of the client's surface no scenario uses, each as `Type.member`. */
export function uncovered(
  members: Record<string, readonly string[]>,
  chat: { scenarios: readonly ChatScenario[]; traces: unknown },
  live: { scenarios: readonly LiveScenario[]; traces: unknown },
  controllers: readonly ControllerScenario[],
): string[] {
  const chatSteps = chat.scenarios.flatMap(({ steps }) => steps);
  const liveSteps = live.scenarios.flatMap((scenario) => (scenario.live ? scenario.steps : []));
  const calls = live.scenarios.flatMap(({ call, steps }) => (call ? [{ call, steps }] : []));
  const callSteps = calls.flatMap(({ steps }) => steps);
  const callActs = [...objectsIn(callSteps)].filter((step) => typeof step.do === 'string');
  const givenTo = (name: string) =>
    callActs.filter((step) => step.do === name).flatMap((step) => step.args);
  const callExpects = callSteps.flatMap((step) => ('expect' in step ? [step.expect] : []));
  const callStates = callExpects.map(({ state }) => state);
  const setups = [...calls.map(({ call }) => call), ...givenTo('update')].filter(isFields);
  const toldOfCalls = keysOf(callExpects.map((expect) => expect.told));
  const told = keysOf([...valuesOf('told', chat.traces)].flat());
  const updates = [...objectsIn(chatSteps)].filter((step) => step.do === 'update');
  const expected = chatSteps.flatMap((step) => ('expect' in step ? [step.expect.state] : []));
  const routes = valuesOf('route', chat.traces);
  const played = [chat, live];
  const used: Record<string, Set<unknown>> = {
    ChatController: actionsOf(chatSteps),
    ChatOptions: new Set([
      ...keysOf(chat.scenarios.map((scenario) => scenario.chat)),
      ...keysOf(updates.flatMap((step) => step.args)),
      ...told,
    ]),
    ChatState: keysOf(expected),
    TheoremTransport: new Set([
      ...routes,
      // why: Two members name their request in other words than the address does.
      ...(routes.has('page-result') ? ['pageResult'] : []),
      ...(actionsOf(chatSteps).has('loadEarlier') ? ['earlier'] : []),
    ]),
    LiveClientOptions: new Set([
      ...keysOf(live.scenarios.map((scenario) => scenario.live)),
      ...valuesOf('told', live.traces),
      ...(live.scenarios.some(({ device }) => device?.socket !== 'default')
        ? ['createSocket']
        : []),
    ]),
    LiveSessionClient: actionsOf(liveSteps),
    LiveCallController: new Set([
      ...actionsOf(callSteps),
      ...(keysOf(callExpects).has('levels') ? ['levels'] : []),
    ]),
    LiveCallState: keysOf(callStates),
    LiveCaptionState: keysOf(callStates.map((state) => state?.captions)),
    LiveCallInput: new Set([...keysOf(setups), ...toldOfCalls]),
    LiveStartOptions: new Set([
      ...keysOf(givenTo('start')),
      ...(actionsOf(callSteps).has('prepareLiveAudio') ? ['audio'] : []),
    ]),
    LiveVideoOptions: new Set([
      ...keysOf(setups.map(({ video }) => video)),
      ...(toldOfCalls.has('onFrame') ? ['onFrame'] : []),
    ]),
    ...usedOfControllers(controllers),
    line: valuesOf('type', played),
    block: valuesOf('kind', chat.traces),
    session: valuesOf('kind', played),
    phase: valuesOf('phase', played),
    gate: valuesOf('kind', played),
    stop: valuesOf('kind', [...valuesOf('stop', played)]),
    failure: new Set([...valuesOf('errorKind', played), ...valuesOf('kind', played)]),
  };
  const all: Record<string, readonly string[]> = {
    ...Object.fromEntries(
      Object.keys(used).flatMap((type) => (members[type] ? [[type, members[type]]] : [])),
    ),
    line: Object.keys(CHAT_LINES),
    block: Object.keys(BLOCKS),
    session: Object.keys(SESSION),
    phase: Object.keys(PHASES),
    gate: TOOL_GATE_KINDS,
    stop: TURN_STOP_KINDS,
    failure: ERROR_KINDS,
  };
  return Object.entries(used).flatMap(([type, seen]) => {
    const wanted = all[type];
    if (!wanted) return [`${type}: swift/parity.json has no members for it`];
    return wanted
      .filter((member) => !seen.has(member))
      .map((member) => `${type}.${member}`)
      .filter((name) => !Object.hasOwn(NOT_NAMED, name));
  });
}

/** Functions no function scenario calls, and what stands for each. */
export const NOT_CALLED: Record<string, string> = {
  createChatController: 'Every chat scenario runs on the controller it makes.',
  LiveSessionClient: 'Every live scenario runs on one.',
  createLiveCallController: 'Every live scenario of a whole call runs on the controller it makes.',
  CHAT_LINES: 'The `$lines` mark hands it to each function that reads a stream.',
  startLiveVideoCapture:
    'It draws pictures from a browser’s camera, which Swift takes from the phone’s own; the camera scenarios hold what a call does with them.',
  TheoremStreamError: '`hostError` makes each one a scenario holds.',
  WIRE_VERSION:
    '`WireTypes.swift` is written from it, and `gen-swift-wire.test.ts` fails when the two differ.',
  OLDEST_WIRE_VERSION:
    '`WireTypes.swift` is written from it, and `gen-swift-wire.test.ts` fails when the two differ.',
  WIRE_VERSION_HEADER:
    '`WireTypes.swift` is written from it, and `gen-swift-wire.test.ts` fails when the two differ.',
};

/** Each of `names` that `exported` holds as a function or a constant and no scenario calls. */
export function uncalled(
  names: readonly string[],
  exported: Record<string, unknown>,
  scenarios: readonly (FunctionScenario | ControllerScenario)[],
): string[] {
  const called = new Set(
    scenarios
      .flatMap((scenario): FunctionCall[] => ('calls' in scenario ? scenario.calls : scenario.make))
      .filter(({ on }) => !on)
      .map(({ call }) => call),
  );
  return names.filter(
    (name) => exported[name] !== undefined && !called.has(name) && !Object.hasOwn(NOT_CALLED, name),
  );
}
