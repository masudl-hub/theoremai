import { assertEquals, assertStrictEquals } from '@std/assert';
import {
  createKernelScope,
  defaultKernelScope,
  localProvider,
  openRouterProvider,
} from '../../mod.ts';
import { toolAccessForCall } from '../../src/kernel/tools/access.ts';
import { newConversationKey } from '../../studio/conversation-key.ts';
import { defaultToolSpec } from '../../studio/draft.ts';
import { registerStudioProvider } from '../../studio/providers.ts';
import {
  changedSettings,
  editedQuestions,
  type ProjectEdits,
  registerEdits,
} from '../../studio/server/edits.ts';
import registerExample from '../../studio/server/example.ts';
import { createStudioHandler, type StudioDescription } from '../../studio/server/handler.ts';
import {
  projectDiffers,
  projectNames,
  providerSettings,
  saveSubjects,
} from '../../studio/server/save.ts';
import { type StudioWorkspace, setToolAllowed, withProvider } from '../../studio/workspace.ts';

registerExample();

/** The project as the page opens it now. */
async function described(): Promise<StudioDescription> {
  const handler = createStudioHandler({
    conversationKey: newConversationKey(),
    project: 'example',
    pageOrigins: ['http://localhost:5174'],
    listenHost: '127.0.0.1:4983',
  });
  const answer = await handler(
    new Request('http://127.0.0.1:4983/api/studio', { headers: { host: '127.0.0.1:4983' } }),
  );
  return answer.json();
}

Deno.test('the settings that differ are named by path, and a list is one setting', () => {
  assertEquals(
    changedSettings(
      { id: 'desk', tools: { allow: ['a'] }, turn: { maxSteps: 4, note: 'x' } },
      { id: 'desk', tools: { allow: ['a', 'b'] }, turn: { maxSteps: 6 }, usage: true },
    ),
    [
      { path: ['tools', 'allow'], value: ['a', 'b'] },
      { path: ['turn', 'maxSteps'], value: 6 },
      { path: ['turn', 'note'] },
      { path: ['usage'], value: true },
    ],
  );
});

Deno.test("edits laid over the project load as what the builder tested, on the project's own handlers", async () => {
  const { workspace } = await described();
  const [agent] = workspace.agents;
  const removal = workspace.toolSpecs.find((tool) => tool.toolName === 'remove_book');
  if (!agent || !removal) throw new Error('The example changed.');
  const count = defaultToolSpec({
    toolName: 'count_books',
    description: 'Counts the books on a shelf.',
    inputJson: JSON.stringify({
      type: 'object',
      properties: {
        bed: { type: 'string', enum: ['north', 'south'] },
        since: { type: 'string', format: 'date' },
      },
      required: ['bed'],
      additionalProperties: false,
    }),
  });
  const edited: StudioWorkspace = [removal.key, count.key].reduce(
    (held, key) => setToolAllowed(held, agent.key, key, true),
    {
      ...workspace,
      toolSpecs: [
        ...workspace.toolSpecs.map((tool) =>
          tool.toolName === 'log_loan'
            ? { ...tool, description: 'Notes a loan.', access: 'destructive' as const }
            : tool,
        ),
        count,
      ],
    },
  );
  const subjects = saveSubjects(edited, projectNames(workspace));
  if (!subjects.ok) throw new Error(subjects.issues.join(' '));
  const handlerOf = (name: string) => {
    const tool = defaultKernelScope.tools.get(name);
    return tool?.type === 'function' ? tool.handler : undefined;
  };
  const own = handlerOf('log_loan');

  await registerEdits(defaultKernelScope, subjects);

  assertEquals(projectDiffers((await described()).workspace, edited), []);
  assertEquals(handlerOf('log_loan'), own);
  const allowed = defaultKernelScope.profiles.get('reading-desk');
  assertEquals('tools' in allowed && allowed.tools.allow, [
    'list_books',
    'log_loan',
    'remove_book',
    'count_books',
  ]);
  // The new tool reads its request as the file Save writes would: a bed it does not know is refused.
  const added = defaultKernelScope.tools.get('count_books');
  if (added?.type !== 'function') throw new Error('The new tool was not registered.');
  assertEquals(added.input.safeParse({ bed: 'north' }).success, true);
  assertEquals(added.input.safeParse({ bed: 'west' }).success, false);
});

Deno.test("a decision the setup does not name is asked the page's questions; the setup's own win", () => {
  const mood = { kind: 'choice', options: ['calm', 'tense'] };
  const page = { kind: 'choice', options: ['dry', 'wet'] };
  const edits = {
    subjects: [],
    added: {
      agents: [
        { agentId: 'new-check', questions: { shelf: page } },
        { agentId: 'loan-check', questions: { shelf: page } },
        { agentId: 'desk' },
      ],
      profiles: [],
      tools: [],
    },
  } as unknown as ProjectEdits;
  const named = { 'loan-check': { mood } } as unknown as Parameters<typeof editedQuestions>[1];
  assertEquals(editedQuestions(edits, named) as unknown, {
    'loan-check': { mood },
    'new-check': { shelf: page },
  });
  assertEquals(editedQuestions(edits) as unknown, {
    'new-check': { shelf: page },
    'loan-check': { shelf: page },
  });
});

Deno.test('a provider the builder changed runs as edited, with everything else as the project registered it', async () => {
  const registered = defaultKernelScope.providers.register(localProvider, {
    id: 'house',
    connection: { baseUrl: 'https://house.example/v1' },
    keySlot: 'team',
  });
  const { workspace } = await described();
  const provider = workspace.providers.find((each) => each.id === 'house');
  if (!provider) throw new Error('The provider did not open.');
  const edited = withProvider(workspace, {
    ...provider,
    connection: { baseUrl: 'https://other.example/v1' },
    keySlot: undefined,
    fallbackKeySlot: 'spare',
  });
  // The example's models name providers this project does not register: only the provider is read.
  const subjects = {
    subjects: [
      {
        kind: 'provider' as const,
        of: 'house',
        before: providerSettings(provider),
        after: providerSettings(providerOf(edited)),
      },
    ],
    added: { agents: [], profiles: [], tools: [], providers: [] },
  };
  await registerEdits(defaultKernelScope, subjects);
  const now = defaultKernelScope.providers.require('house', 'house/model');
  assertEquals([now.keySlot, now.fallbackKeySlot], [undefined, 'spare']);
  assertStrictEquals(now.definition, registered.definition);
  assertEquals(now.connection, { baseUrl: 'https://other.example/v1' });
  assertEquals(providerOf((await described()).workspace), providerOf(edited));
});

Deno.test('a provider the builder added is registered for the run', async () => {
  const scope = createKernelScope();
  const added = {
    agents: [],
    profiles: [],
    tools: [],
    providers: [{ id: 'spare-house', definition: 'openrouter', connection: {}, keySlot: 'spare' }],
  };
  await registerEdits(scope, { subjects: [], added });
  const now = scope.providers.require('spare-house', 'openrouter/free');
  assertStrictEquals(now.definition, openRouterProvider);
  assertEquals(now.keySlot, 'spare');
});

Deno.test('a provider the builder moved to another definition runs on it', async () => {
  const scope = createKernelScope();
  registerStudioProvider(scope.providers, {
    id: 'moved',
    definition: 'local',
    connection: { baseUrl: 'https://one.example/v1' },
    keySlot: 'team',
  });
  const before = {
    definition: 'local',
    connection: { baseUrl: 'https://one.example/v1' },
    keySlot: 'team',
  };
  await registerEdits(scope, {
    subjects: [
      {
        kind: 'provider',
        of: 'moved',
        before,
        after: { definition: 'openrouter', connection: {}, keySlot: 'team' },
      },
    ],
    added: { agents: [], profiles: [], tools: [], providers: [] },
  });
  const now = scope.providers.require('moved', 'openrouter/free');
  assertStrictEquals(now.definition, openRouterProvider);
  assertEquals([now.connection, now.keySlot], [{}, 'team']);
});

const providerOf = (workspace: StudioWorkspace) => {
  const held = workspace.providers.find((each) => each.id === 'house');
  if (!held) throw new Error('The provider did not open.');
  return JSON.parse(JSON.stringify(held));
};

Deno.test('a tool that sets after registers again when the builder edits it', async () => {
  const project = defaultKernelScope.tools.get('log_loan');
  if (project?.type !== 'function') throw new Error('The example changed.');
  defaultKernelScope.tools.register({ ...project, after: true });
  const { workspace } = await described();
  const edited: StudioWorkspace = {
    ...workspace,
    toolSpecs: workspace.toolSpecs.map((tool) =>
      tool.toolName === 'log_loan' ? { ...tool, description: 'Notes a loan, in order.' } : tool,
    ),
  };
  const subjects = saveSubjects(edited, projectNames(workspace));
  if (!subjects.ok) throw new Error(subjects.issues.join(' '));
  await registerEdits(defaultKernelScope, subjects);
  const tool = defaultKernelScope.tools.get('log_loan');
  if (tool?.type !== 'function') throw new Error('The edit was not registered.');
  assertEquals(tool.description, 'Notes a loan, in order.');
  const properties = (tool.inputSchema as { properties?: Record<string, unknown> }).properties;
  assertEquals(
    Object.keys(properties ?? {}).filter((key) => key === 'after'),
    ['after'],
  );
  defaultKernelScope.tools.register(project);
});

Deno.test('a tool that picks its access per call keeps picking it when the builder edits the tool', async () => {
  const project = defaultKernelScope.tools.get('log_loan');
  if (project?.type !== 'function') throw new Error('The example changed.');
  defaultKernelScope.tools.register({
    ...project,
    access: {
      values: ['read-write', 'destructive'],
      of: (input) => ((input as { days: number }).days > 30 ? 'destructive' : 'read-write'),
    },
  });
  const { workspace } = await described();
  const edited: StudioWorkspace = {
    ...workspace,
    toolSpecs: workspace.toolSpecs.map((tool) =>
      tool.toolName === 'log_loan'
        ? { ...tool, description: 'Notes a loan, short or long.' }
        : tool,
    ),
  };
  const subjects = saveSubjects(edited, projectNames(workspace));
  if (!subjects.ok) throw new Error(subjects.issues.join(' '));
  await registerEdits(defaultKernelScope, subjects);
  const tool = defaultKernelScope.tools.get('log_loan');
  if (tool?.type !== 'function') throw new Error('The edit was not registered.');
  assertEquals(tool.description, 'Notes a loan, short or long.');
  assertEquals(
    [
      { bookId: 'b1', days: 7 },
      { bookId: 'b1', days: 45 },
    ].map((input) => toolAccessForCall(tool, input)),
    ['read-write', 'destructive'],
  );
  defaultKernelScope.tools.register(project);
});
