/**
 * Plays the shared scenarios in JavaScriptCore, with the players Deno has. `main.swift` hands it
 * the text of each file and hears what is wrong. `swift/core/start.ts` has run before it.
 *
 * @module
 */

import {
  chatScenarios,
  controllerScenarios,
  functionScenarios,
  liveScenarios,
} from '../../tests/scenarios/format.ts';
import { type Interfaces, playChat } from '../../tests/scenarios/play-chat.ts';
import { playControllers } from '../../tests/scenarios/play-controllers.ts';
import { playFunctions } from '../../tests/scenarios/play-functions.ts';
import { playLive } from '../../tests/scenarios/play-live.ts';
import { differences } from './compare.ts';
import { askShims } from './shims.ts';

type Played = { failures: string[]; trace: unknown[] };
type Play = (scenario: unknown, interfaces: Interfaces) => Promise<Played>;

/** A folder's scenarios and what plays one of them. */
type Folder = { read: (value: unknown) => { name: string }[]; play: Play };

function folderOf<Scenario extends { name: string }>(
  schema: { parse: (value: unknown) => Scenario[] },
  play: (scenario: Scenario, interfaces: Interfaces) => Promise<Played>,
): Folder {
  // invariant: `play` is given only what `read` gave.
  return { read: (value) => schema.parse(value), play: play as Play };
}

const FOLDERS: Record<string, Folder> = {
  chat: folderOf(chatScenarios, playChat),
  controllers: folderOf(controllerScenarios, playControllers),
  functions: folderOf(functionScenarios, async (scenario, interfaces) => ({
    failures: [],
    trace: await playFunctions(scenario, interfaces),
  })),
  live: folderOf(liveScenarios, playLive),
};

/** What was thrown and never caught since this was last read. */
let loose: string[] = [];

const turn = () => new Promise<void>((resolve) => void setTimeout(resolve, 0));
const textOf = (err: unknown) =>
  err instanceof Error ? `${err}\n${err.stack ?? ''}` : String(err);

async function problemsOf(run: () => Promise<string[]>): Promise<string[]> {
  const problems = await run().catch((err: unknown) => [`the player threw ${textOf(err)}`]);
  // why: The engine tells of a rejection that nothing handled only when its queue is empty.
  await turn();
  const all = [...problems, ...loose];
  loose = [];
  return all;
}

type Result = { name: string; problems: string[] };

async function playFile(
  folderName: string,
  scenarios: string,
  built: string,
  interfaces: string,
): Promise<Result[]> {
  const folder = Object.hasOwn(FOLDERS, folderName) ? FOLDERS[folderName] : undefined;
  if (!folder) throw new Error(`nothing plays the folder ${folderName}`);
  const list = folder.read(JSON.parse(scenarios));
  const traces: Record<string, unknown> = JSON.parse(built);
  const results: Result[] = [];
  for (const scenario of list) {
    const problems = await problemsOf(async () => {
      const { failures, trace } = await folder.play(scenario, JSON.parse(interfaces));
      if (!Object.hasOwn(traces, scenario.name)) return ['the built file does not have it'];
      return [...failures, ...differences(trace, traces[scenario.name])];
    });
    results.push({ name: scenario.name, problems });
  }
  const known = new Set(list.map(({ name }) => name));
  for (const name of Object.keys(traces)) {
    if (!known.has(name)) results.push({ name, problems: ['only the built file has it'] });
  }
  return results;
}

/** Whether a rejection that nothing handles is told, and the shims answer as they do in Deno. */
async function checkEngine(shims: string): Promise<Result[]> {
  void Promise.reject(new Error('on purpose'));
  await turn();
  const told = loose.length === 1 && loose[0].includes('on purpose');
  loose = [];
  return [
    {
      name: 'an unhandled rejection is told',
      problems: told ? [] : ['the engine told of none'],
    },
    {
      name: 'the shims answer as in Deno',
      problems: await problemsOf(async () => differences(await askShims(), JSON.parse(shims))),
    },
  ];
}

const answer = (results: Promise<Result[]>, done: (results: string) => void) =>
  void results
    .catch((err: unknown) => [{ name: 'the file', problems: [textOf(err)] }])
    .then((all) => done(JSON.stringify(all)));

Object.assign(globalThis, {
  runner: {
    play: (
      [folder, scenarios, built, interfaces]: [string, string, string, string],
      done: (results: string) => void,
    ) => answer(playFile(folder, scenarios, built, interfaces), done),
    check: (shims: string, done: (results: string) => void) => answer(checkEngine(shims), done),
    rejected: (_promise: unknown, reason: unknown) =>
      void loose.push(`nothing handled the rejection ${textOf(reason)}`),
    uncaught: (text: string) => void loose.push(`nothing caught ${text}`),
  },
});
