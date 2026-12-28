/**
 * Writes `swift/scenarios/interfaces.json` and `swift/scenarios/built`: what each scenario did,
 * step by step, in the web client. Swift must do the same. Run it with `deno task scenarios`
 * after a change to a scenario, or to what the web client does, and read the difference.
 *
 * @module
 */

import {
  INTERFACES,
  readChatScenarios,
  readLiveScenarios,
  SCENARIOS,
  type ScenarioFile,
  traceFile,
  traceText,
} from './files.ts';
import type { LiveStepTrace, StepTrace } from './format.ts';
import { scenarioInterfaces } from './interfaces.ts';
import { playChat } from './play-chat.ts';
import { playLive } from './play-live.ts';

let failed = 0;

async function build<Scenario extends { name: string }>(
  folder: 'chat' | 'live',
  files: ScenarioFile<Scenario>[],
  play: (
    scenario: Scenario,
  ) => Promise<{ failures: string[]; trace: (StepTrace | LiveStepTrace)[] }>,
): Promise<void> {
  await Deno.mkdir(new URL(`built/${folder}/`, SCENARIOS), { recursive: true });
  for (const { name, scenarios } of files) {
    const traces: Record<string, (StepTrace | LiveStepTrace)[]> = {};
    for (const scenario of scenarios) {
      const { failures, trace } = await play(scenario);
      traces[scenario.name] = trace;
      failed += failures.length;
      for (const failure of failures) console.error(`${name}: ${scenario.name}: ${failure}`);
    }
    await Deno.writeTextFile(traceFile(folder, name), traceText(traces));
  }
}

const interfaces = JSON.parse(JSON.stringify(scenarioInterfaces()));
await Deno.writeTextFile(INTERFACES, `${JSON.stringify(interfaces, null, 2)}\n`);
await build('chat', await readChatScenarios(), (scenario) => playChat(scenario, interfaces));
await build('live', await readLiveScenarios(), playLive);
if (failed > 0) Deno.exit(1);
