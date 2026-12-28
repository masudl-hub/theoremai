/**
 * What must hold of the client whatever a person, a host and a device do.
 *
 * @module
 */

import type { Answer, Device, LiveStepTrace, StepTrace } from './format.ts';
import type { RandomScenario } from './random.ts';

type Fields = Record<string, unknown>;

/** One rule, by its name, and how it was broken. */
export type Broken = { rule: string; what: string };

/** What a player gave back, or what it threw. */
export type Outcome = {
  failures: string[];
  trace: (StepTrace | LiveStepTrace)[];
  thrown?: string;
};

type Made<Kind extends RandomScenario['kind']> = Extract<
  RandomScenario,
  { kind: Kind }
>['scenario'];

const isFields = (value: unknown): value is Fields =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What an engine says when code reads what is not there: a fault of the client, not a refusal. */
const FAULT =
  /cannot read prop|is not a function|is not iterable|cannot convert|undefined is not|null is not|cannot set prop|not defined|circular structure|call stack|invalid array length|cannot destructure|could not be cloned|invalid time value/i;

/** The first part of a value that JSON would lose or change, by its path. */
function lostInJson(value: unknown, path: string): string | undefined {
  if (typeof value === 'number') return Number.isFinite(value) ? undefined : path;
  if (typeof value === 'function' || typeof value === 'symbol' || typeof value === 'bigint') {
    return path;
  }
  if (typeof value !== 'object' || value === null) return undefined;
  if (isFields(value) && '$number' in value && value.$number !== '-0') return path;
  for (const [key, inner] of Object.entries(value)) {
    const found = lostInJson(inner, `${path}.${key}`);
    if (found) return found;
  }
}

function common({ failures, trace, thrown }: Outcome): Broken[] {
  const broken: Broken[] = [];
  if (thrown !== undefined) {
    broken.push({ rule: /clone/.test(thrown) ? 'json-safe' : 'no-throw', what: thrown });
  }
  for (const failure of failures) broken.push({ rule: 'no-throw', what: failure });
  for (const step of trace) {
    for (const [name, result] of Object.entries(step.results ?? {})) {
      const said = isFields(result) && 'failed' in result ? JSON.stringify(result.failed) : '';
      if (FAULT.test(said)) broken.push({ rule: 'no-fault', what: `${name} failed: ${said}` });
    }
    const said = FAULT.exec(JSON.stringify([step.state, 'told' in step ? step.told : null]));
    if (said) broken.push({ rule: 'no-fault', what: `the state or a callback says: ${said[0]}` });
    const lost = lostInJson(step.state, 'state') ?? lostInJson(step.results, 'results');
    if (lost) broken.push({ rule: 'json-safe', what: `${lost} is not JSON` });
  }
  if (Object.keys(Object.prototype).length > 0 || 'evil' in {}) {
    broken.push({ rule: 'no-pollution', what: 'Object.prototype has a new key' });
  }
  return broken;
}

const actsOf = (step: object): { do: string; args?: unknown[]; as?: string; on?: string }[] => {
  const all = 'together' in step && Array.isArray(step.together) ? step.together : [step];
  return all.filter((one) => 'do' in one);
};

const ends = (answer: Answer): boolean =>
  answer.end === true || answer.json !== undefined || answer.fail !== undefined;

type Requests = {
  /** The most requests of the route that were open at once, and the step after which they were. */
  most: number;
  at: number;
  /** How many are open after the last step, and how the host answers the next one. */
  left: number;
  answered: Answer | null;
};

/** The requests to one route, as the steps of a scenario open and end them. */
class RouteRequests {
  readonly #route: string;
  readonly #open: boolean[] = [];
  answered: Answer | null;

  constructor(route: string, answered: Answer | null) {
    this.#route = route;
    this.answered = answered;
  }

  get left(): number {
    return this.#open.filter(Boolean).length;
  }

  /** What the step itself does: the host's answers, a reload, and the end of a reply. */
  #did(done: Fields): void {
    if (isFields(done.answers) && this.#route in done.answers) {
      this.answered = done.answers[this.#route] as Answer | null;
    }
    if ('reload' in done) this.#open.fill(false);
    if (done.host !== this.#route || !ends(done as Answer)) return;
    const nth = typeof done.nth === 'number' ? done.nth : this.#open.lastIndexOf(true);
    if (nth in this.#open) this.#open[nth] = false;
  }

  read(done: Fields, { sent = [], aborted = [] }: StepTrace): void {
    this.#did(done);
    for (const one of sent) {
      if (!isFields(one) || one.route !== this.#route) continue;
      // The page before a reload may send one more as it goes.
      if ('reload' in done) this.#open.fill(false);
      this.#open.push(!(this.answered && ends(this.answered)));
    }
    for (const name of aborted) {
      const nth = Number(name.slice(name.lastIndexOf('.') + 1));
      if (name.startsWith(`${this.#route}.`)) this.#open[nth] = false;
    }
  }
}

/** What became of the requests to a route. */
function requestsTo(
  route: string,
  { steps, answers }: { steps: readonly object[]; answers?: Record<string, Answer> },
  trace: readonly StepTrace[],
): Requests {
  const requests = new RouteRequests(route, answers?.[route] ?? null);
  let most = 0;
  let worst = -1;
  for (const [at, step] of trace.entries()) {
    requests.read({ ...steps[at - 1] }, step);
    if (requests.left > most) [most, worst] = [requests.left, at - 1];
  }
  return { most, at: worst, left: requests.left, answered: requests.answered };
}

function oneOpen(route: string, { most, at }: Requests): Broken[] {
  if (most < 2) return [];
  return [{ rule: 'one-open', what: `${most} requests to ${route} are open after step ${at}` }];
}

/** The state after the last step. */
function endOf(trace: readonly { state?: Fields; gone?: string[] }[]): Fields {
  const state: Fields = {};
  for (const step of trace) {
    Object.assign(state, step.state);
    for (const key of step.gone ?? []) delete state[key];
  }
  return state;
}

/** Whether listeners were called while nobody listened. `reload` listens again as before. */
function heardByNobody(steps: readonly object[], trace: readonly StepTrace[]): Broken[] {
  let listeners = 0;
  for (const [at, step] of steps.entries()) {
    const before = listeners;
    for (const { do: name } of actsOf(step)) {
      if (name === 'subscribe') listeners++;
      if (name === 'unsubscribe') listeners = Math.max(0, listeners - 1);
    }
    if ('reload' in step) return [];
    if (trace[at + 1]?.heard && before === 0 && listeners === 0) {
      return [{ rule: 'quiet-after-unsubscribe', what: `a listener was called in step ${at}` }];
    }
  }
  return [];
}

function chatRules(scenario: Made<'chat'>, trace: StepTrace[]): Broken[] {
  const { steps } = scenario;
  const turns = requestsTo('turn', scenario, trace);
  const broken = [...heardByNobody(steps, trace), ...oneOpen('turn', turns)];
  const end = endOf(trace);
  // The person pressed stop, the host could not be asked, and time went by: the reply is given up.
  const stops = requestsTo('stop', scenario, trace);
  const last = steps[steps.length - 2];
  const over =
    last !== undefined &&
    'do' in last &&
    last.do === 'stop' &&
    stops.left === 0 &&
    stops.answered?.fail !== undefined;
  // The answer to a gate has no stop: its reply goes on while the request is open.
  const answering = requestsTo('invoke', scenario, trace).left > 0;
  if (over && !answering && (end.runningElsewhere ?? null) === null) {
    if (end.streaming === true) broken.push({ rule: 'over-when-ended', what: 'streaming stays' });
    if (end.phase === 'streaming') broken.push({ rule: 'over-when-ended', what: 'phase stays' });
  }
  return broken;
}

/** Where the first and the second transport ask what the host has: no call, so no cancel ends it. */
const DESCRIBES = ['describe', 'two'];

/** Requests that may outlive a cancel: a page tool's answer goes out after its call has ended. */
const OUTLIVES = [...DESCRIBES, 'page-result', 'two/page-result'];

const callRuns = ({ calls }: Fields): boolean =>
  Array.isArray(calls) && calls.some((call) => isFields(call) && call.isRunning === true);

const hasStarted = ({ startedAt = null }: Fields): boolean => startedAt !== null;

/** The routes the client sent a request to. */
function routesOf(trace: readonly StepTrace[]): string[] {
  const sent = trace.flatMap((step) => step.sent ?? []).filter(isFields);
  return [...new Set(sent.flatMap(({ route }) => (typeof route === 'string' ? [route] : [])))];
}

/** The one press of a step, when it is a cancel. */
function cancelIn(step: object): { do: string; args?: unknown[] } | undefined {
  if ('together' in step) return undefined;
  return actsOf(step).find((act) => act.do.startsWith('cancel'));
}

/** What still goes on right after the cancel in step `at`. */
function goesOn(
  scenario: Made<'controllers'>,
  trace: StepTrace[],
  { at, kind, state }: { at: number; kind: string; state: Fields },
): Broken[] {
  const until = trace.slice(0, at + 2);
  const broken = routesOf(trace)
    .filter((route) => !OUTLIVES.includes(route) && requestsTo(route, scenario, until).left > 0)
    .map((route) => ({ rule: 'cancel-ends', what: `${route} runs on after step ${at}` }));
  if (hasStarted(state)) {
    broken.push({ rule: 'cancel-ends', what: `${kind} is busy after step ${at}` });
  }
  return broken;
}

/** After a cancel nothing goes on, and what the host still says about the calls changes nothing. */
function cancelRules(scenario: Made<'controllers'>, trace: StepTrace[], kind: string): Broken[] {
  const broken: Broken[] = [];
  const state: Fields = { ...trace[0]?.state };
  let cancelled = false;
  for (const [at, step] of scenario.steps.entries()) {
    const changed = trace[at + 1]?.state;
    Object.assign(state, changed);
    const cancel = cancelIn(step);
    if (actsOf(step).length > 0) {
      const ofAll = cancel?.do === 'cancelAll' || (cancel?.do === 'cancel' && !cancel.args);
      cancelled = ofAll && !callRuns(state);
    }
    if (cancel && (cancel.do === 'cancelAll' || !kind.startsWith('createHost'))) {
      broken.push(...goesOn(scenario, trace, { at, kind, state }));
    }
    if (cancelled && 'host' in step && !DESCRIBES.includes(step.host) && changed) {
      const what = `${step.host} changed ${Object.keys(changed).join(', ')} after a cancel, in step ${at}`;
      broken.push({ rule: 'cancel-holds', what });
    }
  }
  return broken;
}

/** The route of which a controller has one request open at most. */
const ONE_OPEN: Record<string, string> = {
  createDecisionController: 'decide',
  createEmbeddingController: 'embed',
  createEmbeddingIndexController: 'embed',
};

function controllerRules(scenario: Made<'controllers'>, trace: StepTrace[]): Broken[] {
  const { steps, make } = scenario;
  const broken = heardByNobody(steps, trace);
  const kind = make[make.length - 1].call;
  const end = endOf(trace);
  const open = routesOf(trace).some((route) => requestsTo(route, scenario, trace).left > 0);
  const busy = end.isRunning === true || callRuns(end) || hasStarted(end);
  if (busy && !open) broken.push({ rule: 'over-when-ended', what: `${kind} still runs` });
  const route = ONE_OPEN[kind];
  if (route) broken.push(...oneOpen(route, requestsTo(route, scenario, trace)));
  return [...broken, ...cancelRules(scenario, trace, kind)];
}

/** How many times the device gave what was asked for, given the steps that settled its waits. */
function granted(given: Device['microphone'], asked: number, settled: boolean[]): number {
  if (typeof given === 'object') return 0;
  return given === 'waits' ? settled.slice(0, asked).filter(Boolean).length : asked;
}

/** What a call has on, by what the device and the relay were asked. */
class CallTally {
  readonly sockets = new Set<number>();
  readonly outputs = new Set<number>();
  readonly #stopped = new Set<number>();
  #cameras = 0;
  #microphones = 0;
  #stops = 0;
  called = 0;
  ended = 0;

  press(name: string): void {
    if (name === 'connect' || name === 'start' || name === 'restart') this.called++;
  }

  read(entry: Fields): void {
    if (typeof entry.socket === 'number') {
      if ('opens' in entry) this.sockets.add(entry.socket);
      if ('closed' in entry) this.sockets.delete(entry.socket);
    }
    if (typeof entry.output === 'number') {
      if ('opens' in entry) this.outputs.add(entry.output);
      if ('closes' in entry) this.outputs.delete(entry.output);
    }
    this.#readDevice(entry);
    if (entry.told === 'onCallEnded') this.ended++;
  }

  #readDevice(entry: Fields): void {
    if (typeof entry.camera === 'number') {
      if ('opens' in entry) this.#cameras++;
      if ('stops' in entry) this.#stopped.add(entry.camera);
    }
    if (entry.microphone === 'opens') this.#microphones++;
    if (entry.microphone === 'stops') this.#stops++;
  }

  microphones(given: Device['microphone'], settled: boolean[]): { given: number; on: number } {
    const count = granted(given, this.#microphones, settled);
    return { given: count, on: count - this.#stops };
  }

  camerasOn(given: Device['camera'], settled: boolean[]): number {
    return granted(given, this.#cameras, settled) - this.#stopped.size;
  }
}

/** What stays on when the client has said that the call ended. */
function onAfterEnd(tally: CallTally, microphone: Device['microphone']): string[] {
  if (tally.called === 0 || tally.ended !== tally.called) return [];
  return [
    ...(tally.sockets.size > 0 ? ['a socket'] : []),
    ...(tally.outputs.size > 0 ? ['an output'] : []),
    ...(microphone !== 'waits' && tally.microphones(microphone, []).on > 0 ? ['a microphone'] : []),
  ];
}

/** What stays on once the person left and the device gave all it had to. */
function staysOn({ steps, device }: Made<'live'>, tally: CallTally): string[] {
  const settled = (kind: string): boolean[] =>
    steps.flatMap((step) =>
      'settle' in step && step.settle === kind ? [step.fail === undefined] : [],
    );
  const { sockets, outputs } = tally;
  const microphones = tally.microphones(device?.microphone, settled('microphone'));
  const cameras = tally.camerasOn(device?.camera, settled('camera'));
  return [
    ...(sockets.size > 0 ? [`socket ${[...sockets].join()} stays open`] : []),
    ...(outputs.size > 0 ? [`output ${[...outputs].join()} stays open`] : []),
    ...(microphones.on > 0
      ? [`${microphones.on} of ${microphones.given} microphones stay on`]
      : []),
    ...(cameras > 0 ? [`${cameras} cameras stay on`] : []),
  ];
}

/** Whether an entry of the log starts something. */
function starts(entry: Fields, device: Device | undefined): boolean {
  // The app makes the socket it was asked for before the end: the client has only to close it.
  if ('socket' in entry && 'opens' in entry && device?.socket === 'waits') return false;
  if (entry.asked === 'socket' || entry.microphone === 'opens') return true;
  return ['opens', 'plays', 'sent'].some((key) => key in entry);
}

/** Whether a field of a call's state means that something still goes on. */
const goes = ([field, value]: [string, unknown]): boolean =>
  field === 'status'
    ? value !== 'disconnected' && value !== 'error'
    : OVER.includes(field) && Boolean(value);

function liveRules(scenario: Made<'live'>, trace: LiveStepTrace[]): Broken[] {
  const broken: Broken[] = [];
  const { steps, device } = scenario;
  const say = (rule: string, what: string) => void broken.push({ rule, what });
  const log = trace.map((step) => (step.log ?? []) as Fields[]);
  const tally = new CallTally();
  let held = false;
  for (const [at, entries] of log.entries()) {
    for (const entry of entries) tally.read(entry);
    for (const act of actsOf(steps[at])) tally.press(act.do);
    const { called, ended, sockets } = tally;
    if (ended > called) say('one-end', `call ${called} ended ${ended} times by step ${at}`);
    const on = held ? [] : onAfterEnd(tally, device?.microphone);
    if (on.length > 0) {
      held = true;
      say('off-when-ended', `after onCallEnded ${on.join(' and ')} stays on`);
    }
    if (sockets.size > 1) say('one-open', `${sockets.size} sockets are open after step ${at}`);
  }

  const left = steps.findIndex((step) => actsOf(step).some(({ as }) => as === 'left'));
  if (left < 0) return broken;
  for (const what of staysOn(scenario, tally)) say('off-when-over', what);
  for (const entry of log.slice(left + 1).flat()) {
    if (!starts(entry, device)) continue;
    say('quiet-when-over', `after the end: ${JSON.stringify(entry).slice(0, 80)}`);
  }
  if (!scenario.call) return broken;
  for (const [field, value] of Object.entries(endOf(trace)).filter(goes)) {
    say('over-when-ended', `${field} is ${JSON.stringify(value).slice(0, 60)}`);
  }
  return broken;
}

/** The fields of a call's state that mean something still goes on. */
const OVER = ['sessionActive', 'toolActive', 'gatePrompt', 'activeTool', 'heldStep', 'isVideoOn'];

export function brokenRules(made: RandomScenario, outcome: Outcome): Broken[] {
  const broken = common(outcome);
  // why: A play that broke off never came to its end, so the rules about the end say nothing.
  if (outcome.failures.length > 0 || outcome.thrown !== undefined) return broken;
  const trace = outcome.trace;
  if (made.kind === 'chat') return [...broken, ...chatRules(made.scenario, trace as StepTrace[])];
  if (made.kind === 'live')
    return [...broken, ...liveRules(made.scenario, trace as LiveStepTrace[])];
  return [...broken, ...controllerRules(made.scenario, trace as StepTrace[])];
}
