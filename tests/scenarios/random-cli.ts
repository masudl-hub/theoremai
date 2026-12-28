/**
 * Plays many seeds from the command line:
 *
 * ```bash
 * deno run -A --no-check tests/scenarios/random-cli.ts [chat|live|controllers|all] [first seed] [how many] [--shrink]
 * ```
 *
 * It prints how many seeds broke each rule with the first seed that did, and with `--shrink` the
 * smallest scenario of each, ready for a `found-*.json`.
 *
 * @module
 */

import { readInterfaces } from './files.ts';
import { chatScenarios, controllerScenarios, liveScenarios } from './format.ts';
import { KINDS, type RandomScenario, randomScenario } from './random.ts';
import { takeEngine } from './random-engine.ts';
import type { Broken } from './random-rules.ts';
import { check, sameTrouble, shrink } from './random-run.ts';

const FORMAT = { chat: chatScenarios, live: liveScenarios, controllers: controllerScenarios };

const valid = ({ kind, scenario }: RandomScenario): boolean =>
  FORMAT[kind].safeParse([scenario]).success;

if (import.meta.main) {
  const [which = 'all', first = '1', count = '1000'] = Deno.args.filter((arg) => arg[0] !== '-');
  const kinds = KINDS.filter((kind) => which === 'all' || which === kind);
  if (kinds.length === 0) throw new Error(`no kind ${which}: ${KINDS.join(', ')} or all`);
  const interfaces = await readInterfaces();
  const { unhandled, stop } = takeEngine();
  const found = new Map<string, { made: RandomScenario; trouble: Broken; times: number }>();
  let played = 0;
  let steps = 0;
  const since = performance.now();
  for (const kind of kinds) {
    for (let seed = Number(first); seed < Number(first) + Number(count); seed++) {
      const random = randomScenario(kind, seed);
      if (!valid(random)) throw new Error(`${random.scenario.name} is not in the format`);
      const { made, broken } = await check(random, interfaces, unhandled);
      played++;
      steps += made.scenario.steps.length;
      for (const [name, trouble] of new Map(broken.map((one) => [sameTrouble(one), one]))) {
        const before = found.get(`${kind} ${name}`);
        if (before) before.times++;
        else found.set(`${kind} ${name}`, { made, trouble, times: 1 });
      }
    }
  }
  const seconds = ((performance.now() - since) / 1000).toFixed(1);
  console.log(`${played} scenarios, ${steps} steps, ${seconds} s, ${found.size} kinds of trouble`);
  for (const [name, { made, trouble, times }] of found) {
    console.log(`${times}× ${name.slice(0, 300)} (${made.scenario.name})`);
    if (!Deno.args.includes('--shrink')) continue;
    const small = await shrink(made, trouble, interfaces, unhandled, valid);
    console.log(JSON.stringify(small.scenario));
  }
  stop();
  if (found.size > 0) Deno.exitCode = 1;
}
