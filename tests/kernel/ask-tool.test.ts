import { assertEquals, assertRejects, assertThrows } from '@std/assert';
import { z } from 'zod';
import { labelText } from '../../src/guardrails/labels.ts';
import { TheoremError } from '../../src/guardrails/theorem-error.ts';
import {
  ASK_QUESTION_KINDS,
  type AskOptionResolver,
  askUserQuestionTool,
  getTool,
  isAwaitingUserInput,
  projectForModel,
  registerTool,
} from '../../src/kernel/mod.ts';
import { askCardInputSchema } from '../../src/kernel/tools/harness.ts';
import type { ToolContext } from '../../src/kernel/tools/types.ts';

const ctx = { profile: { labels: {} }, host: { keeper: 'k1' } } as unknown as ToolContext;
const PLANTS: Record<string, { label: string; description: string }> = {
  pl_1: { label: 'Figgy', description: 'Fiddle-leaf fig · Living room' },
  pl_2: { label: 'Monty', description: 'Monstera · Kitchen window' },
};
const seenHosts: unknown[] = [];
const plant: AskOptionResolver = {
  resolve: (ids, call) => {
    seenHosts.push(call.host);
    return ids.flatMap((id) => {
      const known = PLANTS[id];
      return known
        ? [{ id, ...known, image: { uri: `media://${id}`, mimeType: 'image/jpeg' } }]
        : [];
    });
  },
  returns: ['label'],
};

const written = {
  title: 'Repot',
  questions: [
    {
      id: 'time',
      kind: 'single_select',
      label: 'How long?',
      options: [
        { id: 'hour', label: 'An hour' },
        { id: 'day', label: 'A day' },
      ],
    },
  ],
};

function handle(config: Parameters<typeof askUserQuestionTool>[0], input: unknown) {
  const tool = askUserQuestionTool(config);
  return tool.handler(tool.input.parse(input), ctx);
}

Deno.test('ask tool: the input offers only the kinds the host keeps', () => {
  const schema = askCardInputSchema({ kinds: { single_select: false } });
  assertEquals(schema.safeParse(written).success, false);
  assertEquals(askCardInputSchema().safeParse(written).success, true);
  assertThrows(
    () =>
      askCardInputSchema({
        kinds: Object.fromEntries(ASK_QUESTION_KINDS.map((kind) => [kind, false])),
      }),
    TheoremError,
  );
});

Deno.test('ask tool: the host bounds how many questions a call asks', () => {
  const one = askCardInputSchema({ questions: { max: 1 } });
  const two = {
    ...written,
    questions: [written.questions[0], { id: 'why', kind: 'text', label: 'Why?' }],
  };
  assertEquals(one.safeParse(two).success, false);
  assertEquals(askCardInputSchema().safeParse(two).success, true);
  assertThrows(() => askCardInputSchema({ questions: { min: 3, max: 2 } }), TheoremError);
});

Deno.test('ask tool: an option by id is in the input only for the kinds the host resolves', () => {
  const byRef = {
    title: 'Which plant?',
    questions: [
      {
        id: 'which',
        kind: 'entity_picker',
        label: 'Which?',
        options: [{ ref: { kind: 'plant', id: 'pl_1' } }, { ref: { kind: 'plant', id: 'pl_2' } }],
      },
    ],
  };
  assertEquals(askCardInputSchema().safeParse(byRef).success, false);
  assertEquals(askCardInputSchema({ resolve: { plant } }).safeParse(byRef).success, true);
  const other = structuredClone(byRef);
  other.questions[0].options[0].ref.kind = 'shop';
  assertEquals(askCardInputSchema({ resolve: { plant } }).safeParse(other).success, false);
  const renamed = structuredClone(byRef) as { questions: { options: Record<string, unknown>[] }[] };
  renamed.questions[0].options[0].label = 'Not Figgy';
  assertEquals(askCardInputSchema({ resolve: { plant } }).safeParse(renamed).success, false);
});

Deno.test('ask tool: a call awaits the user with every option resolved, and the model reads back what the host lets it', async () => {
  seenHosts.length = 0;
  const output = await handle(
    { resolve: { plant }, skip: false },
    {
      title: 'Which plant?',
      questions: [
        {
          id: 'which',
          kind: 'entity_picker',
          label: 'Which?',
          options: [{ ref: { kind: 'plant', id: 'pl_1' } }, { ref: { kind: 'plant', id: 'pl_2' } }],
        },
      ],
    },
  );
  assertEquals(isAwaitingUserInput(output), true);
  assertEquals(seenHosts, [{ keeper: 'k1' }]);
  const awaited = output as {
    prompt: string;
    card: { questions: { options: unknown[] }[] };
    allows: unknown;
    resolved: unknown;
  };
  assertEquals(awaited.prompt, 'Which plant?');
  assertEquals(awaited.allows, { agentDecides: true, somethingElse: true, skip: false });
  assertEquals(awaited.card.questions[0].options[0], {
    id: 'plant:pl_1',
    label: 'Figgy',
    description: 'Fiddle-leaf fig · Living room',
    image: { uri: 'media://pl_1', mimeType: 'image/jpeg' },
    ref: { kind: 'plant', id: 'pl_1' },
  });
  assertEquals(awaited.resolved, [
    { ref: { kind: 'plant', id: 'pl_1' }, label: 'Figgy' },
    { ref: { kind: 'plant', id: 'pl_2' }, label: 'Monty' },
  ]);
  registerTool(askUserQuestionTool({ name: 'ask_with_plants', resolve: { plant } }));
  const def = getTool('ask_with_plants');
  if (def?.type !== 'function') throw new Error('ask_with_plants is not registered');
  const seen = projectForModel(def, output);
  assertEquals(JSON.stringify(seen).includes('media://pl_1'), false);
  assertEquals(JSON.stringify(seen).includes('Figgy'), true);
});

Deno.test('ask tool: an id the resolver does not give refuses the call, naming it', async () => {
  const error = await assertRejects(
    async () =>
      await handle(
        { resolve: { plant } },
        {
          title: 'Which plant?',
          questions: [
            {
              id: 'which',
              kind: 'single_select',
              label: 'Which?',
              options: [
                { ref: { kind: 'plant', id: 'pl_1' } },
                { ref: { kind: 'plant', id: 'pl_9' } },
              ],
            },
          ],
        },
      ),
    TheoremError,
  );
  assertEquals(error.kind, 'not_found');
  assertEquals(
    error.message,
    'No plant has the id pl_9 that this user can see. Ask about one they have.',
  );
});

Deno.test('ask tool: written options pass through, and the host renames the tool', async () => {
  const tool = askUserQuestionTool({ name: 'ask_keeper', description: 'Ask the keeper.' });
  assertEquals(tool.name, 'ask_keeper');
  assertEquals(tool.description, 'Ask the keeper.');
  const output = (await handle({}, written)) as { card: unknown; resolved: unknown[] };
  assertEquals(output.card, written);
  assertEquals(output.resolved, []);
});

Deno.test('ask tool: the model reads what each kind is for, and each kind keeps its own rules', () => {
  const schema = askCardInputSchema();
  const shape = JSON.stringify(z.toJSONSchema(schema, { io: 'input', unrepresentable: 'any' }));
  for (const kind of ASK_QUESTION_KINDS) {
    assertEquals(
      shape.includes(JSON.stringify(labelText(`ask.kind_${kind}`)).slice(1, -1)),
      true,
      kind,
    );
  }
  const confirm = (options: { id: string; label: string }[]) => ({
    title: 'Repot',
    questions: [{ id: 'now', kind: 'confirm', label: 'Repot now?', options }],
  });
  const yes = { id: 'yes', label: 'Repot now' };
  const no = { id: 'no', label: 'Wait' };
  assertEquals(schema.safeParse(confirm([yes, no])).success, true);
  assertEquals(schema.safeParse(confirm([yes])).success, false);
  assertEquals(
    schema.safeParse(confirm([yes, no, { id: 'maybe', label: 'Maybe' }])).success,
    false,
  );
  const picker = (described: boolean) => ({
    title: 'Which plant?',
    questions: [
      {
        id: 'which',
        kind: 'entity_picker',
        label: 'Which?',
        options: ['Figgy', 'Monty'].map((label) => ({
          id: label.toLowerCase(),
          label,
          ...(described ? { description: `${label} in the window` } : {}),
        })),
      },
    ],
  });
  assertEquals(schema.safeParse(picker(true)).success, true);
  const bare = schema.safeParse(picker(false));
  assertEquals(bare.success, false);
  assertEquals(
    bare.error?.issues.every((issue) => issue.path.slice(0, 3).join('.') === 'questions.0.options'),
    true,
  );
  const twice = { ...written, questions: [written.questions[0], written.questions[0]] };
  assertEquals(schema.safeParse(twice).error?.issues[0].message, 'Each question needs its own id');
});

Deno.test('ask tool: the description names only the choices the card adds', () => {
  const both = askUserQuestionTool({}).description;
  assertEquals(both.includes('Something else') && both.includes('You decide'), true);
  const neither = askUserQuestionTool({ somethingElse: false, agentDecides: false }).description;
  assertEquals(neither.includes('Something else') || neither.includes('You decide'), false);
  const own = askUserQuestionTool({ agentDecides: false }).description;
  assertEquals(own.includes('Something else') && !own.includes('You decide'), true);
});
