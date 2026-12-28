/**
 * Writes `swift/scenarios/interfaces.json` and `swift/scenarios/built`: what each scenario did,
 * step by step, in the web client. Swift must do the same. Run it with `deno task scenarios`
 * after a change to a scenario, or to what the web client does, and read the difference.
 *
 * @module
 */

import {
  type Folder,
  INTERFACES,
  readChatScenarios,
  readControllerScenarios,
  readFunctionScenarios,
  readLiveScenarios,
  SCENARIOS,
  type ScenarioFile,
  traceFile,
  traceText,
} from './files.ts';
import type { FunctionTrace, LiveStepTrace, StepTrace } from './format.ts';
import { scenarioInterfaces, scenarioLiveInterfaces } from './interfaces.ts';
import { playChat } from './play-chat.ts';
import { playControllers } from './play-controllers.ts';
import { playFunctions } from './play-functions.ts';
import { playLive } from './play-live.ts';

let failed = 0;

async function build<Scenario extends { name: string }>(
  folder: Folder,
  files: ScenarioFile<Scenario>[],
  play: (
    scenario: Scenario,
  ) => Promise<{ failures: string[]; trace: (StepTrace | LiveStepTrace | FunctionTrace)[] }>,
): Promise<void> {
  await Deno.mkdir(new URL(`built/${folder}/`, SCENARIOS), { recursive: true });
  for (const { name, scenarios } of files) {
    const traces: Record<string, (StepTrace | LiveStepTrace | FunctionTrace)[]> = {};
    for (const scenario of scenarios) {
      const { failures, trace } = await play(scenario);
      traces[scenario.name] = trace;
      failed += failures.length;
      for (const failure of failures) console.error(`${name}: ${scenario.name}: ${failure}`);
    }
    await Deno.writeTextFile(traceFile(folder, name), traceText(traces));
  }
}

const interfaces = JSON.parse(
  JSON.stringify({ ...scenarioInterfaces(), ...scenarioLiveInterfaces() }),
);
await Deno.writeTextFile(INTERFACES, `${JSON.stringify(interfaces, null, 2)}\n`);
await build('chat', await readChatScenarios(), (scenario) => playChat(scenario, interfaces));
await build('live', await readLiveScenarios(), (scenario) => playLive(scenario, interfaces));
await build('controllers', await readControllerScenarios(), (scenario) =>
  playControllers(scenario, interfaces),
);
await build('functions', await readFunctionScenarios(), async (scenario) => ({
  failures: [],
  trace: await playFunctions(scenario, interfaces),
}));
if (failed > 0) Deno.exit(1);
