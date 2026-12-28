/**
 * Plays seeded random and hostile scenarios against the web client, and holds what it does to the
 * rules in `tests/scenarios/random-rules.ts`. The seeds here are fixed. To play many more, and to
 * shrink what they find:
 *
 * ```bash
 * deno run -A --no-check tests/scenarios/random-cli.ts all 1 1000 --shrink
 * ```
 *
 * @module
 */

import { assert, assertEquals } from '@std/assert';
import { readInterfaces } from '../scenarios/files.ts';
import { chatScenarios, controllerScenarios, liveScenarios } from '../scenarios/format.ts';
import { KINDS, type Kind, randomScenario } from '../scenarios/random.ts';
import { takeEngine } from '../scenarios/random-engine.ts';
import { check } from '../scenarios/random-run.ts';

const SEEDS: Record<Kind, number> = { chat: 150, live: 150, controllers: 200 };

const FORMAT = { chat: chatScenarios, live: liveScenarios, controllers: controllerScenarios };

const interfaces = await readInterfaces();

async function withEngine(run: (unhandled: () => Promise<string[]>) => Promise<void>) {
  const { unhandled, stop } = takeEngine();
  try {
    await run(unhandled);
  } finally {
    stop();
  }
}

for (const kind of KINDS) {
  Deno.test(`${kind}: ${SEEDS[kind]} random scenarios break no rule`, () =>
    withEngine(async (unhandled) => {
      const found: string[] = [];
      for (let seed = 1; seed <= SEEDS[kind]; seed++) {
        const random = randomScenario(kind, seed);
        assert(FORMAT[kind].safeParse([random.scenario]).success, `${kind} seed ${seed}: format`);
        const { broken } = await check(random, interfaces, unhandled);
        for (const { rule, what } of broken) found.push(`seed ${seed}: ${rule}: ${what}`);
      }
      assertEquals(found, []);
    }));
}

Deno.test('a seed always makes the same scenario', () => {
  for (const kind of KINDS) {
    for (let seed = 1; seed <= 20; seed++) {
      assertEquals(randomScenario(kind, seed), randomScenario(kind, seed));
    }
  }
});
