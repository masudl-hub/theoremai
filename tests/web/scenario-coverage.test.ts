import { assert, assertEquals } from '@std/assert';
import { readParity } from '../../scripts/swift-parity.ts';
import { NOT_CALLED, NOT_NAMED, uncalled, uncovered } from '../scenarios/coverage.ts';
import {
  readChatScenarios,
  readControllerScenarios,
  readFunctionScenarios,
  readLiveScenarios,
  type ScenarioFile,
  traceFile,
} from '../scenarios/files.ts';
import { EXPORTS } from '../scenarios/values.ts';

const { members, names } = await readParity();

async function played<Scenario>(folder: 'chat' | 'live', files: ScenarioFile<Scenario>[]) {
  return {
    scenarios: files.flatMap((file) => file.scenarios),
    traces: await Promise.all(
      files.map(async ({ name }) => JSON.parse(await Deno.readTextFile(traceFile(folder, name)))),
    ),
  };
}
const chat = await played('chat', await readChatScenarios());
const live = await played('live', await readLiveScenarios());
const controllers = (await readControllerScenarios()).flatMap((file) => file.scenarios);

Deno.test('a scenario uses each action, option, value, request, callback and kind of event', () => {
  assertEquals(uncovered(members, chat, live, controllers), []);
});

Deno.test('a member no scenario can name says what stands for it, and is a member', () => {
  for (const [name, why] of Object.entries(NOT_NAMED)) {
    const [type = '', member = ''] = name.split('.');
    assert(members[type]?.includes(member), name);
    assert(why.length > 20, name);
  }
});

Deno.test('a new action, and an action whose scenarios are gone, are named', () => {
  const grown = { ...members, ChatController: [...(members.ChatController ?? []), 'novel'] };
  assertEquals(uncovered(grown, chat, live, controllers), ['ChatController.novel']);
  const without = chat.scenarios.filter(
    (scenario) =>
      !JSON.stringify(scenario.steps).includes('"rewind"') &&
      !JSON.stringify(scenario.steps).includes('"do":"branch"'),
  );
  assert(
    uncovered(members, { ...chat, scenarios: without }, live, controllers).includes(
      'ChatController.branch',
    ),
  );
});

const client = names['web/client'];
const shared = [...Object.keys(client?.swift ?? {}), ...(client?.core ?? [])];
const calls = [
  ...(await readFunctionScenarios()).flatMap((file) => file.scenarios),
  ...controllers,
];

Deno.test('a scenario calls each function and constant the Swift package has from the core', () => {
  assertEquals(uncalled(shared, EXPORTS, calls), []);
});

Deno.test('each name of the core is a type, or something the scenarios can call', () => {
  const unknown = shared.filter((name) => EXPORTS[name] === undefined && /^[a-z]/.test(name));
  assertEquals(unknown, []);
});

Deno.test('a function no scenario calls says what stands for it; a new one is named', () => {
  for (const [name, why] of Object.entries(NOT_CALLED)) {
    assert(shared.includes(name) && EXPORTS[name] !== undefined, name);
    assert(why.length > 20, name);
  }
  assertEquals(uncalled([...shared, 'novel'], { ...EXPORTS, novel: () => 1 }, calls), ['novel']);
});
