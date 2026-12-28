import { assertEquals } from '@std/assert';
import { turnEventSchema } from '../../src/kernel/turn-events.ts';
import type { PersonGateResolution, ToolDecisionAction } from '../../web/src/client/index.ts';
import { transcriptBlockSchema } from '../../web/src/client/transcript-schema.ts';
import {
  readChatScenarios,
  readControllerScenarios,
  readFunctionScenarios,
  readLiveScenarios,
} from '../scenarios/files.ts';
import { isFields } from '../scenarios/match.ts';

type Shape = { block?: unknown; event?: unknown };

/** What a client reads an event of a newer host as, which no schema has. */
const NOT_KNOWN = 'unsupported';

/** The functions whose arguments hold transcript blocks or turn events, wherever they stand. */
const READS_BLOCKS = new Set([
  'assistantTurnCopyText',
  'composeAssistantTurn',
  'endedOperations',
  'groupTranscriptBlocks',
  'takenAnswers',
  'withOneCallPerItem',
]);
const READS_EVENTS = new Set(['applyLiveTurnEvent', 'applyLiveTurnToolEvent']);

/** The blocks and turn events a call is given: each block has an `id`, each event a `type`. */
function shapesOf({ call, args = [] }: { call: string; args?: unknown[] }): Shape[] {
  if (READS_BLOCKS.has(call))
    return args
      .flat()
      .filter((item) => isFields(item) && 'id' in item)
      .map((block) => ({ block }));
  if (READS_EVENTS.has(call))
    return args
      .filter((item) => isFields(item) && 'type' in item && item.type !== NOT_KNOWN)
      .map((event) => ({ event }));
  return [];
}

const faultsOf = ({ block, event }: Shape): string[] => {
  const read = block ? transcriptBlockSchema.safeParse(block) : turnEventSchema.safeParse(event);
  return read.success
    ? []
    : read.error.issues.map(
        (issue) => `${issue.path.join('.')}: ${issue.message} in ${JSON.stringify(block ?? event)}`,
      );
};

for (const { name, scenarios } of await readFunctionScenarios()) {
  Deno.test(`functions/${name}: its blocks and turn events have the shape the host sends`, () => {
    assertEquals(
      scenarios.flatMap((scenario) =>
        scenario.calls.flatMap((call) => shapesOf(call).flatMap(faultsOf)),
      ),
      [],
    );
  });
}

const DECIDED: Record<ToolDecisionAction, true> = { allow: true, deny: true };
const ANSWERED: Record<PersonGateResolution['action'], true> = { ...DECIDED, auth: true };

type Done = { do: string; args?: unknown[] };
const isDone = (value: unknown): value is Done => isFields(value) && typeof value.do === 'string';

/** The actions a scenario's steps take, those taken together too. */
const actionsOf = (step: unknown): Done[] =>
  isFields(step) && Array.isArray(step.together)
    ? step.together.flatMap(actionsOf)
    : isDone(step)
      ? [step]
      : [];

/** What a step answers a gate with that no person can: a chat's `decide`, else an `action`. */
function wrongAnswers({ do: name, args = [] }: Done): unknown[] {
  const [first] = args;
  // why: A decision controller's `decide` takes a state, not an answer; no gate is open there.
  if (name === 'decide') return typeof first === 'string' && !(first in DECIDED) ? [first] : [];
  return args.flatMap((arg) =>
    isFields(arg) && typeof arg.action === 'string' && !(arg.action in ANSWERED)
      ? [arg.action]
      : [],
  );
}

for (const [folder, files] of [
  ['chat', await readChatScenarios()],
  ['live', await readLiveScenarios()],
  ['controllers', (await readControllerScenarios()).filter(({ name }) => name !== 'decision')],
] as const) {
  Deno.test(`${folder}: each gate is answered as a person can answer it`, () => {
    for (const { name, scenarios } of files)
      for (const scenario of scenarios)
        assertEquals(
          scenario.steps.flatMap(actionsOf).flatMap(wrongAnswers),
          [],
          `${name}: ${scenario.name}`,
        );
  });
}
