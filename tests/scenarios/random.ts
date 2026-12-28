/**
 * Scenarios made from a seed, in the format of the files under `swift/scenarios`. The same kind
 * and seed make the same scenario in every JavaScript engine: nothing here is of Deno.
 *
 * @module
 */

import type { ChatScenario, ControllerScenario, LiveScenario } from './format.ts';
import { randomChat } from './random-chat.ts';
import { randomController } from './random-controllers.ts';
import { randomLive } from './random-live.ts';
import { Pick } from './random-pick.ts';

export const KINDS = ['chat', 'live', 'controllers'] as const;
export type Kind = (typeof KINDS)[number];

/** A scenario with the folder it belongs in. */
export type RandomScenario =
  | { kind: 'chat'; scenario: ChatScenario }
  | { kind: 'live'; scenario: LiveScenario }
  | { kind: 'controllers'; scenario: ControllerScenario };

export function randomScenario(kind: Kind, seed: number): RandomScenario {
  const pick = new Pick(seed);
  const name = `${kind} seed ${seed}`;
  if (kind === 'chat') return { kind, scenario: randomChat(pick, name) };
  if (kind === 'live') return { kind, scenario: randomLive(pick, name) };
  return { kind, scenario: randomController(pick, name) };
}
