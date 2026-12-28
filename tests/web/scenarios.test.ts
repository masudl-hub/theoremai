import { assertEquals } from '@std/assert';
import {
  type Folder,
  readChatScenarios,
  readControllerScenarios,
  readFunctionScenarios,
  readInterfaces,
  readLiveScenarios,
  type ScenarioFile,
  traceFile,
} from '../scenarios/files.ts';
import { scenarioInterfaces, scenarioLiveInterfaces } from '../scenarios/interfaces.ts';
import { playChat } from '../scenarios/play-chat.ts';
import { playControllers } from '../scenarios/play-controllers.ts';
import { playFunctions } from '../scenarios/play-functions.ts';
import { playLive } from '../scenarios/play-live.ts';

const interfaces = await readInterfaces();

Deno.test('swift/scenarios/interfaces.json is what the profiles make (`deno task scenarios`)', () => {
  assertEquals(
    interfaces,
    JSON.parse(JSON.stringify({ ...scenarioInterfaces(), ...scenarioLiveInterfaces() })),
  );
});

async function testAll<Scenario extends { name: string }>(
  folder: Folder,
  files: ScenarioFile<Scenario>[],
  play: (scenario: Scenario) => Promise<{ failures: string[]; trace: unknown[] }>,
): Promise<void> {
  for (const { name, scenarios } of files) {
    const built = JSON.parse(await Deno.readTextFile(traceFile(folder, name)));
    Deno.test(`${folder}/${name}: the built file has each scenario once (\`deno task scenarios\`)`, () => {
      assertEquals(
        Object.keys(built),
        scenarios.map((scenario) => scenario.name),
      );
    });
    for (const scenario of scenarios) {
      Deno.test(`${folder}/${name}: ${scenario.name}`, async () => {
        const { failures, trace } = await play(scenario);
        assertEquals(failures, []);
        assertEquals(trace, built[scenario.name]);
      });
    }
  }
}

await testAll('chat', await readChatScenarios(), (scenario) => playChat(scenario, interfaces));
await testAll('live', await readLiveScenarios(), (scenario) => playLive(scenario, interfaces));
await testAll('controllers', await readControllerScenarios(), (scenario) =>
  playControllers(scenario, interfaces),
);
await testAll('functions', await readFunctionScenarios(), async (scenario) => ({
  failures: [],
  trace: await playFunctions(scenario, interfaces),
}));
