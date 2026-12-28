/**
 * Plays a scenario made from a seed, leaves out what could not happen, holds what did happen to
 * the rules, and makes a failing one as small as it can be.
 *
 * @module
 */

import type { LiveStep, LiveStepTrace, RelayStep } from './format.ts';
import { type Interfaces, playChat } from './play-chat.ts';
import { playControllers } from './play-controllers.ts';
import { playLive } from './play-live.ts';
import type { RandomScenario } from './random.ts';
import { copy } from './random-pick.ts';
import { type Broken, brokenRules, type Outcome } from './random-rules.ts';

/** What the engine heard of promises nobody caught, since the last time it was asked. */
export type Unhandled = () => Promise<string[]>;

/** The scenario as it was played at last, without the steps that could not happen. */
export type Checked = { made: RandomScenario; broken: Broken[] };

/** A step the players cannot do: the scenario asks for what is not there. */
const IMPOSSIBLE =
  /^step (\d+): (the client has no |the request to |nothing is at |the client opened no socket |no \w+ waits|no camera is on|the scenario does not name|the scenario has no |the state has no |the controller has no |socket \d+ is not open)/;

/** Turns of the event loop in which what a play left behind runs out, before the next begins. */
const REST = 20;

async function playOnce(made: RandomScenario, interfaces: Interfaces): Promise<Outcome> {
  for (let turn = 0; turn < REST; turn++) {
    await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  try {
    if (made.kind === 'chat') return await playChat(made.scenario, interfaces);
    if (made.kind === 'live') return await playLive(made.scenario, interfaces);
    return await playControllers(made.scenario, interfaces);
  } catch (err) {
    return { failures: [], trace: [], thrown: err instanceof Error ? err.message : String(err) };
  }
}

const isRelay = (step: LiveStep | RelayStep): step is RelayStep => 'relay' in step;

/** The first step of a relay that no relay could do: it speaks before it answers, or after it left. */
function unreal(steps: readonly LiveStep[], trace: readonly LiveStepTrace[]): number | undefined {
  const sockets: ('connecting' | 'open' | 'closed')[] = [];
  for (const [at, step] of steps.entries()) {
    const relays = 'together' in step ? step.together.filter(isRelay) : isRelay(step) ? [step] : [];
    for (const { nth, relay } of relays) {
      const socket = nth ?? sockets.length - 1;
      const now = sockets[socket];
      if (relay === 'opens' ? now !== 'connecting' : now === undefined || now === 'closed')
        return at;
      if (relay === 'opens') sockets[socket] = 'open';
      else if (relay === 'breaks' || 'closes' in relay) sockets[socket] = 'closed';
      else if (now !== 'open') return at;
    }
    for (const entry of (trace[at]?.log ?? []) as Record<string, unknown>[]) {
      if (typeof entry.socket !== 'number') continue;
      if ('opens' in entry) sockets[entry.socket] = 'connecting';
      if ('closed' in entry) sockets[entry.socket] = 'closed';
    }
  }
}

const sameHost = (step: object, next: object | undefined): boolean =>
  'host' in step && next !== undefined && 'host' in next && next.host === step.host;

/** Leaves out the step, or first the parts of a `together` that may be what could not be done. */
function without(made: RandomScenario, at: number): RandomScenario {
  const steps: unknown[] = made.scenario.steps.slice();
  const step = made.scenario.steps[at];
  const kept =
    'together' in step
      ? step.together.filter((one) => 'do' in one && !/"\$(from|kept)"/.test(JSON.stringify(one)))
      : [];
  if ('together' in step && kept.length > 0 && kept.length < step.together.length) {
    steps[at] = { together: kept };
  } else {
    // The parts of a reply that come next have no request either.
    let count = 1;
    while (sameHost(step, made.scenario.steps[at + count])) count++;
    steps.splice(at, count);
  }
  return { ...made, scenario: { ...made.scenario, steps } } as RandomScenario;
}

/** Plays the scenario, again and again without a step that could not happen, until all could. */
async function settle(
  made: RandomScenario,
  interfaces: Interfaces,
): Promise<{ made: RandomScenario; played: Outcome } | undefined> {
  let left = made;
  while (left.scenario.steps.length > 0) {
    const played = await playOnce(left, interfaces);
    const impossible = played.failures.map((said) => IMPOSSIBLE.exec(said)?.[1]).find(Boolean);
    const at =
      impossible !== undefined
        ? Number(impossible)
        : left.kind === 'live'
          ? unreal(left.scenario.steps, played.trace as LiveStepTrace[])
          : undefined;
    if (at === undefined) return { made: left, played };
    left = without(left, at);
  }
}

/** Plays a scenario and says which rules it broke. */
export async function check(
  made: RandomScenario,
  interfaces: Interfaces,
  unhandled: Unhandled,
  twice = true,
): Promise<Checked> {
  await unhandled();
  const settled = await settle(made, interfaces);
  if (!settled) return { made, broken: [] };
  const { played } = settled;
  const broken = brokenRules(settled.made, played);
  for (const reason of await unhandled()) broken.push({ rule: 'no-unhandled', what: reason });
  if (!twice) return { made: settled.made, broken };
  const again = await playOnce(settled.made, interfaces);
  if (JSON.stringify(again) !== JSON.stringify(played)) {
    broken.push({ rule: 'same-twice', what: 'the second play had another trace' });
  }
  return { made: settled.made, broken };
}

/** The same trouble, whichever call or number it is about. */
export const sameTrouble = ({ rule, what }: Broken): string =>
  `${rule}: ${what.replace(/\d+/g, 'N')}`;

type Path = (string | number)[];

/** What is never left out: a call without its arguments is a fault of whoever pressed. */
const NEEDED = ['args', 'name', 'make', 'iface'];

/** Every place in the scenario that could be left out, the largest first. */
function places(value: unknown, path: Path = []): Path[] {
  if (typeof value !== 'object' || value === null) return [];
  const keys = (Array.isArray(value) ? [...value.keys()].reverse() : Object.keys(value)).filter(
    (key) => !NEEDED.includes(String(key)),
  );
  return [
    ...keys.filter((key) => key !== 'steps').map((key) => [...path, key]),
    ...keys.flatMap((key) => places(Reflect.get(value, key), [...path, key])),
  ];
}

function leaveOut(made: RandomScenario, path: Path, count = 1): RandomScenario {
  const changed = copy(made);
  let at: unknown = changed.scenario;
  for (const key of path.slice(0, -1)) at = Reflect.get(Object(at), key);
  const last = path[path.length - 1];
  if (Array.isArray(at)) at.splice(Number(last), count);
  else Reflect.deleteProperty(Object(at), last);
  return changed;
}

/** The smallest scenario found that has the same trouble. `valid` holds it to the format. */
export async function shrink(
  from: RandomScenario,
  trouble: Broken,
  interfaces: Interfaces,
  unhandled: Unhandled,
  valid: (made: RandomScenario) => boolean,
  tries = 2000,
): Promise<RandomScenario> {
  const wanted = sameTrouble(trouble);
  const twice = trouble.rule === 'same-twice';
  let best = from;
  let left = tries;
  const attempt = async (candidate: RandomScenario): Promise<boolean> => {
    left--;
    if (candidate.scenario.steps.length === 0 || !valid(candidate)) return false;
    const { made, broken } = await check(candidate, interfaces, unhandled, twice);
    if (!valid(made) || !broken.some((one) => sameTrouble(one) === wanted)) return false;
    best = made;
    return true;
  };
  for (
    let size = Math.ceil(best.scenario.steps.length / 2);
    size > 0;
    size = Math.floor(size / 2)
  ) {
    for (let at = best.scenario.steps.length - size; at >= 0 && left > 0; at -= size) {
      await attempt(leaveOut(best, ['steps', at], size));
    }
  }
  for (let smaller = true; smaller && left > 0; ) {
    smaller = false;
    const all = places(best.scenario);
    for (let at = 0; at < all.length && left > 0; at++) {
      const now = JSON.stringify(best).length;
      const candidate = leaveOut(best, all[at]);
      if (JSON.stringify(candidate).length >= now) continue;
      if (await attempt(candidate)) smaller = true;
    }
  }
  return best;
}
