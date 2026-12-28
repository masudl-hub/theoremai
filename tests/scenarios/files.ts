/**
 * Reads the scenario files, and writes what is made from them.
 *
 * @module
 */

import { z } from 'zod';
import {
  type ChatScenario,
  type ControllerScenario,
  chatScenarios,
  controllerScenarios,
  type FunctionScenario,
  type FunctionTrace,
  functionScenarios,
  type LiveScenario,
  type LiveStepTrace,
  liveScenarios,
  type StepTrace,
} from './format.ts';
import type { Interfaces } from './play-chat.ts';

export const SCENARIOS = new URL('../../swift/scenarios/', import.meta.url);
export const INTERFACES = new URL('interfaces.json', SCENARIOS);

/** One file of scenarios about one part of the client, by its name without `.json`. */
export type ScenarioFile<Scenario> = { name: string; scenarios: Scenario[] };

type Checked<Scenario> = {
  safeParse: (
    value: unknown,
  ) => { success: true; data: Scenario[] } | { success: false; error: z.ZodError };
};

async function readFolder<Scenario>(
  folder: string,
  schema: Checked<Scenario>,
): Promise<ScenarioFile<Scenario>[]> {
  const files: ScenarioFile<Scenario>[] = [];
  const from = new URL(`${folder}/`, SCENARIOS);
  for await (const { name } of Deno.readDir(from)) {
    if (!name.endsWith('.json')) continue;
    const parsed = schema.safeParse(JSON.parse(await Deno.readTextFile(new URL(name, from))));
    if (!parsed.success) throw new Error(`${name}: ${z.prettifyError(parsed.error)}`);
    files.push({ name: name.slice(0, -'.json'.length), scenarios: parsed.data });
  }
  return files.sort((a, b) => a.name.localeCompare(b.name));
}

export const readChatScenarios = (): Promise<ScenarioFile<ChatScenario>[]> =>
  readFolder('chat', chatScenarios);
export const readLiveScenarios = (): Promise<ScenarioFile<LiveScenario>[]> =>
  readFolder('live', liveScenarios);

export const readFunctionScenarios = (): Promise<ScenarioFile<FunctionScenario>[]> =>
  readFolder('functions', functionScenarios);

export const readControllerScenarios = (): Promise<ScenarioFile<ControllerScenario>[]> =>
  readFolder('controllers', controllerScenarios);

export type Folder = 'chat' | 'live' | 'functions' | 'controllers';

export async function readInterfaces(): Promise<Interfaces> {
  return JSON.parse(await Deno.readTextFile(INTERFACES));
}

/** Where the traces of a file's scenarios are kept: each scenario's name with its steps. */
export const traceFile = (folder: Folder, name: string) =>
  new URL(`built/${folder}/${name}.json`, SCENARIOS);

/** One step a line, so a change reads as the steps it changed. */
export function traceText(
  traces: Record<string, (StepTrace | LiveStepTrace | FunctionTrace)[]>,
): string {
  const scenarios = Object.entries(traces).map(
    ([name, steps]) =>
      `${JSON.stringify(name)}: [\n${steps.map((step) => JSON.stringify(step)).join(',\n')}\n]`,
  );
  return `{\n${scenarios.join(',\n')}\n}\n`;
}
