import { assert, assertEquals } from '@std/assert';
import { readParity } from '../../scripts/swift-parity.ts';
import { NOT_NAMED, uncovered } from '../scenarios/coverage.ts';
import {
  readChatScenarios,
  readLiveScenarios,
  type ScenarioFile,
  traceFile,
} from '../scenarios/files.ts';

const { members } = await readParity();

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

Deno.test('a scenario uses each action, option, value, request, callback and kind of event', () => {
  assertEquals(uncovered(members, chat, live), []);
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
  assertEquals(uncovered(grown, chat, live), ['ChatController.novel']);
  const without = chat.scenarios.filter(
    (scenario) =>
      !JSON.stringify(scenario.steps).includes('"rewind"') &&
      !JSON.stringify(scenario.steps).includes('"do":"branch"'),
  );
  assert(
    uncovered(members, { ...chat, scenarios: without }, live).includes('ChatController.branch'),
  );
});
