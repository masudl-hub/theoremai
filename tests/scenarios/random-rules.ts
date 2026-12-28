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

/** What became of the requests to a route. */
function requestsTo(
  route: string,
  { steps, answers }: { steps: readonly object[]; answers?: Record<string, Answer> },
  trace: readonly StepTrace[],
): Requests {
  let answered: Answer | null = answers?.[route] ?? null;
  const open: boolean[] = [];
  let most = 0;
  let worst = -1;
  for (const [at, step] of trace.entries()) {
    const done: Fields = { ...steps[at - 1] };
    if (isFields(done.answers) && route in done.answers) {
      answered = done.answers[route] as Answer | null;
    }
    if ('reload' in done) open.fill(false);
    if (done.host === route && ends(done as Answer)) {
      const nth = typeof done.nth === 'number' ? done.nth : open.lastIndexOf(true);
      if (nth in open) open[nth] = false;
    }
    for (const sent of step.sent ?? []) {
      if (!isFields(sent) || sent.route !== route) continue;
      // The page before a reload may send one more as it goes.
      if ('reload' in done) open.fill(false);
      open.push(!(answered && ends(answered)));
    }
    for (const name of step.aborted ?? []) {
      const nth = Number(name.slice(name.lastIndexOf('.') + 1));
      if (name.startsWith(`${route}.`)) open[nth] = false;
    }
    const now = open.filter(Boolean).length;
    if (now > most) [most, worst] = [now, at - 1];
  }
  return { most, at: worst, left: open.filter(Boolean).length, answered };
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

function controllerRules(scenario: Made<'controllers'>, trace: StepTrace[]): Broken[] {
  const { steps, make } = scenario;
  const broken = heardByNobody(steps, trace);
  const kind = make[make.length - 1].call;
  const end = endOf(trace);
  const routes = new Set(
    trace.flatMap(({ sent = [] }) =>
      sent.flatMap((one) => (isFields(one) && typeof one.route === 'string' ? [one.route] : [])),
    ),
  );
  const open = [...routes].some((route) => requestsTo(route, scenario, trace).left > 0);
  const calls = Array.isArray(end.calls) ? end.calls : [];
  const runs =
    end.isRunning === true || calls.some((call) => isFields(call) && call.isRunning === true);
  const busy = runs || (end.startedAt ?? null) !== null;
  if (busy && !open) broken.push({ rule: 'over-when-ended', what: `${kind} still runs` });
  if (kind === 'createDecisionController') {
    broken.push(...oneOpen('decide', requestsTo('decide', scenario, trace)));
  }
  if (kind === 'createEmbeddingController' || kind === 'createEmbeddingIndexController') {
    broken.push(...oneOpen('embed', requestsTo('embed', scenario, trace)));
  }

  // After a cancel, what the host still says about the calls changes nothing.
  const state: Fields = { ...trace[0]?.state };
  let cancelled = false;
  for (const [at, step] of steps.entries()) {
    const changed = trace[at + 1]?.state;
    Object.assign(state, changed);
    const acts = actsOf(step);
    if (acts.length > 0) {
      const calls = Array.isArray(state.calls) ? state.calls : [];
      cancelled =
        !('together' in step) &&
        (acts[0].do === 'cancelAll' || (acts[0].do === 'cancel' && !acts[0].args)) &&
        !calls.some((call) => isFields(call) && call.isRunning === true);
      const all = acts[0].do === 'cancelAll' || !kind.startsWith('createHost');
      if (!('together' in step) && acts[0].do.startsWith('cancel') && all) {
        const until = trace.slice(0, at + 2);
        for (const route of routes) {
          const { left } = requestsTo(route, scenario, until);
          if (!OUTLIVES.includes(route) && left > 0) {
            broken.push({ rule: 'cancel-ends', what: `${route} runs on after step ${at}` });
          }
        }
        if ((state.startedAt ?? null) !== null) {
          broken.push({ rule: 'cancel-ends', what: `${kind} is busy after step ${at}` });
        }
      }
    }
    if (cancelled && 'host' in step && !DESCRIBES.includes(step.host) && changed) {
      broken.push({
        rule: 'cancel-holds',
        what: `${step.host} changed ${Object.keys(changed).join(', ')} after a cancel, in step ${at}`,
      });
    }
  }
  return broken;
}

/** How many times the device gave what was asked for, given the steps that settled its waits. */
function granted(given: Device['microphone'], asked: number, settled: boolean[]): number {
  if (typeof given === 'object') return 0;
  return given === 'waits' ? settled.slice(0, asked).filter(Boolean).length : asked;
}

function liveRules(scenario: Made<'live'>, trace: LiveStepTrace[]): Broken[] {
  const broken: Broken[] = [];
  const { steps, device } = scenario;
  const say = (rule: string, what: string) => void broken.push({ rule, what });
  const log = trace.map((step) => (step.log ?? []) as Fields[]);
  const sockets = new Set<number>();
  const outputs = new Set<number>();
  const cameras: number[] = [];
  const stopped = new Set<number>();
  let microphones = 0;
  let stops = 0;
  let called = 0;
  let ended = 0;
  let held = false;
  for (const [at, entries] of log.entries()) {
    for (const entry of entries) {
      if (typeof entry.socket === 'number') {
        if ('opens' in entry) sockets.add(entry.socket);
        if ('closed' in entry) sockets.delete(entry.socket);
      }
      if (typeof entry.output === 'number') {
        if ('opens' in entry) outputs.add(entry.output);
        if ('closes' in entry) outputs.delete(entry.output);
      }
      if (typeof entry.camera === 'number') {
        if ('opens' in entry) cameras.push(entry.camera);
        if ('stops' in entry) stopped.add(entry.camera);
      }
      if (entry.microphone === 'opens') microphones++;
      if (entry.microphone === 'stops') stops++;
      if (entry.told === 'onCallEnded') ended++;
    }
    for (const { do: name } of actsOf(steps[at])) {
      if (name === 'connect' || name === 'start' || name === 'restart') called++;
    }
    if (ended > called) say('one-end', `call ${called} ended ${ended} times by step ${at}`);
    if (called > 0 && ended === called && !held) {
      const on = [
        ...(sockets.size > 0 ? ['a socket'] : []),
        ...(outputs.size > 0 ? ['an output'] : []),
        ...(device?.microphone !== 'waits' && granted(device?.microphone, microphones, []) > stops
          ? ['a microphone']
          : []),
      ];
      held = on.length > 0;
      if (held) say('off-when-ended', `after onCallEnded ${on.join(' and ')} stays on`);
    }
    if (sockets.size > 1) say('one-open', `${sockets.size} sockets are open after step ${at}`);
  }

  const left = steps.findIndex((step) => actsOf(step).some(({ as }) => as === 'left'));
  if (left < 0) return broken;
  const settled = (kind: string): boolean[] =>
    steps.flatMap((step) =>
      'settle' in step && step.settle === kind ? [step.fail === undefined] : [],
    );
  if (sockets.size > 0) say('off-when-over', `socket ${[...sockets].join()} stays open`);
  if (outputs.size > 0) say('off-when-over', `output ${[...outputs].join()} stays open`);
  const on = granted(device?.microphone, microphones, settled('microphone'));
  if (stops < on) say('off-when-over', `${on - stops} of ${on} microphones stay on`);
  const given = granted(device?.camera, cameras.length, settled('camera'));
  if (stopped.size < given) say('off-when-over', `${given - stopped.size} cameras stay on`);
  for (const entry of log.slice(left + 1).flat()) {
    // The app makes the socket it was asked for before the end: the client has only to close it.
    if ('socket' in entry && 'opens' in entry && device?.socket === 'waits') continue;
    const starts = ['opens', 'plays', 'sent'].find((key) => key in entry);
    if (starts || entry.asked === 'socket' || entry.microphone === 'opens') {
      say('quiet-when-over', `after the end: ${JSON.stringify(entry).slice(0, 80)}`);
    }
  }
  if (scenario.call) {
    const end = endOf(trace);
    for (const [field, value] of Object.entries(end)) {
      const works =
        (OVER.includes(field) && value) ||
        (field === 'status' && value !== 'disconnected' && value !== 'error');
      if (works) say('over-when-ended', `${field} is ${JSON.stringify(value).slice(0, 60)}`);
    }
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
