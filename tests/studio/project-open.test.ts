import { defineProvider, localProvider, openRouterProvider } from '../../mod.ts';
import { createKernelScope, defaultKernelScope } from '../../src/kernel/scope.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';

registerFixtureProviders(defaultKernelScope);
// A provider under the project's own name, on a kernel definition.
defaultKernelScope.providers.register(openRouterProvider, { id: 'open-router', keySlot: 'slot_a' });
// A provider on a definition of the project's own.
defaultKernelScope.providers.register(defineProvider({ ...localProvider, id: 'house-chat' }), {
  id: 'house',
  connection: { baseUrl: 'https://house.example/v1' },
});

import { assert, assertEquals } from '@std/assert';
import { z } from 'zod';
import { defineProfile, registerProfile, registerStructured, registerTool } from '../../mod.ts';
import { compileStudio } from '../../studio/compile.ts';
import { compileWorkspace } from '../../studio/compile-workspace.ts';
import { newConversationKey } from '../../studio/conversation-key.ts';
import { createBlankDraft, setProfileType } from '../../studio/draft.ts';
import { ON_OWN_KEYS } from '../../studio/lent-keys.ts';
import { createStudioHandler, type StudioDescription } from '../../studio/server/handler.ts';
import { registerCustomTool } from '../../studio/tools.ts';
import { TEST_KEYS } from '../fixtures/lent-keys.ts';

const HOST = '127.0.0.1:4983';
const SCHEMA = { type: 'object', properties: { note: { type: 'string' } }, required: ['note'] };

// An agent whose replies take a schema, a tool that runs it, and a profile that allows the tool.
const example = setProfileType(createBlankDraft(), 'text', TEST_KEYS);
const thinker = compileStudio(
  {
    ...example,
    identity: { ...example.identity, agentId: 'open-thinker', handle: 'thinker' },
    included: [...example.included, 'outputs'],
    outputs: {
      ...example.outputs,
      mode: 'structured',
      schemaId: 'open.note',
      schemaJson: JSON.stringify(SCHEMA),
    },
  },
  ON_OWN_KEYS,
);
assert(thinker.ok && thinker.structured);
registerStructured(thinker.structured.id, thinker.structured.spec);
registerProfile(thinker.profile);
// An agent whose reply takes the shape an option picks.
const SHORT = { type: 'object', properties: { line: { type: 'string' } }, required: ['line'] };
const shaper = compileStudio(
  {
    ...example,
    identity: {
      ...example.identity,
      agentId: 'open-shaper',
      handle: 'shaper',
      options: [
        {
          key: 'option-length',
          name: 'length',
          label: '',
          isShownInChat: true,
          choices: [{ key: 'choice-short', value: 'short', description: '' }],
        },
      ],
    },
    included: [...example.included, 'inputs', 'outputs'],
    outputs: {
      ...example.outputs,
      mode: 'structured',
      schemaId: 'open.full',
      schemaJson: JSON.stringify(SCHEMA),
      byOption: {
        option: 'length',
        shapes: [{ choice: 'short', schemaId: 'open.short', schemaJson: JSON.stringify(SHORT) }],
      },
    },
  },
  ON_OWN_KEYS,
);
assert(shaper.ok && shaper.structured);
registerStructured(shaper.structured.id, shaper.structured.spec);
for (const { id, spec } of shaper.structured.also ?? []) registerStructured(id, spec);
registerProfile(shaper.profile);
registerTool({
  type: 'agent',
  name: 'open_think',
  description: 'Thinks it through.',
  profile: 'open-thinker',
  access: 'read-only',
  category: 'studio',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
});
// An agent tool with a field only the host reads, which its labels name, and its own words on text.
registerTool({
  type: 'agent',
  name: 'open_ponder',
  description: 'Ponders a topic.',
  profile: 'open-thinker',
  access: 'read-only',
  category: 'studio',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  labels: { activity: 'pondering {topic|it}' },
  fieldText: { text: 'The question, whole.' },
  hostFields: { topic: z.string().min(1).describe('What the keeper reads after "pondering".') },
});
registerProfile(
  defineProfile({ type: 'host', id: 'open-desk', tools: { allow: ['open_think', 'open_ponder'] } }),
);
// A second tool, and a profile that allows the two in the other order than they were registered in.
registerTool({
  type: 'http',
  name: 'open_fetch',
  description: 'Fetches a page.',
  method: 'GET',
  endpoint: 'https://example.com/page',
  input: z.object({}),
  output: z.object({ page: z.string() }),
  access: 'read-only',
  category: 'studio',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
});
registerProfile(
  defineProfile({ type: 'host', id: 'open-shelf', tools: { allow: ['open_fetch', 'open_think'] } }),
);
// A tool whose calls the model can order, and the background it may ask for: the kernel adds a field for each.
registerTool({
  type: 'function',
  name: 'open_lookup',
  description: 'Looks a word up.',
  input: z.object({ word: z.string() }),
  output: z.object({ meaning: z.string() }),
  handler: () => Promise.resolve({ meaning: 'a meaning' }),
  after: true,
  background: 'ask',
  access: 'read-only',
  category: 'studio',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
});
registerProfile(
  defineProfile({
    type: 'host',
    id: 'open-lookup',
    tools: { allow: ['open_lookup', 'open_fetch'] },
  }),
);
// A tool that picks its access per call, from its input.
registerTool({
  type: 'function',
  name: 'open_lamp',
  description: 'Turns a lamp on or off, or forgets it.',
  input: z.object({ action: z.enum(['on', 'off', 'forget']) }),
  output: z.object({ done: z.boolean() }),
  handler: () => Promise.resolve({ done: true }),
  access: {
    values: ['read-write', 'destructive'],
    of: ({ action }) => (action === 'forget' ? 'destructive' : 'read-write'),
  },
  category: 'studio',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
});
registerProfile(defineProfile({ type: 'host', id: 'open-lamps', tools: { allow: ['open_lamp'] } }));
// A profile of a type that takes no tools.
const speaker = compileStudio(
  {
    ...setProfileType(createBlankDraft(), 'speech', TEST_KEYS),
    identity: {
      ...example.identity,
      agentId: 'open-speaker',
      handle: 'speaker',
      profileType: 'speech',
    },
  },
  ON_OWN_KEYS,
);
assert(speaker.ok);
registerProfile(speaker.profile);

const handler = createStudioHandler({
  conversationKey: newConversationKey(),
  project: 'open',
  pageOrigins: [],
  listenHost: HOST,
});

Deno.test('a project opens with the schema its replies take and the agent each agent tool runs', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace }: StudioDescription = await (await handler(request)).json();
  const agent = workspace.agents.find((held) => held.identity.agentId === 'open-thinker');
  assert(agent);
  assertEquals(JSON.parse(agent.outputs.schemaJson), SCHEMA);
  const tool = workspace.toolSpecs.find((held) => held.toolName === 'open_think');
  assert(tool);
  assertEquals([tool.agentKey, workspace.starts.tools[tool.key]], [agent.key, tool]);
  // Nothing the files hold is missing: the project compiles as it opens, so it can be saved.
  const compiled = compileWorkspace(workspace, ON_OWN_KEYS);
  assertEquals(compiled.ok ? [] : compiled.issues.map((issue) => issue.message), []);
});

Deno.test('a tool that picks its access per call opens at its ceiling, and its agent with it', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace, problems }: StudioDescription = await (await handler(request)).json();
  assertEquals(problems, []);
  const agent = workspace.agents.find((held) => held.identity.agentId === 'open-lamps');
  const tool = workspace.toolSpecs.find((held) => held.toolName === 'open_lamp');
  assert(agent && tool);
  assertEquals([agent.tools.allow, tool.access], [[tool.key], 'destructive']);
  const compiled = compileWorkspace(workspace, ON_OWN_KEYS);
  assertEquals(compiled.ok ? [] : compiled.issues.map((issue) => issue.message), []);
});

Deno.test('an agent tool opens with its host fields and words, and its labels read its host fields', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace, problems }: StudioDescription = await (await handler(request)).json();
  assertEquals(problems, []);
  const tool = workspace.toolSpecs.find((held) => held.toolName === 'open_ponder');
  assert(tool);
  assertEquals(
    [tool.fieldText, Object.keys(tool.hostFields ?? {})],
    [{ text: 'The question, whole.' }, ['topic']],
  );
  const compiled = compileWorkspace(workspace, ON_OWN_KEYS);
  assertEquals(compiled.ok ? [] : compiled.issues.map((issue) => issue.message), []);
  assert(compiled.ok);
  const registration = compiled.agents
    .flatMap((agent) => agent.customTools)
    .find((held) => held.name === 'open_ponder');
  assert(registration?.type === 'agent');
  const properties = registration.inputSchema.properties as Record<
    string,
    { description?: string }
  >;
  assertEquals(
    [properties.text?.description, Object.hasOwn(properties, 'topic')],
    ['The question, whole.', true],
  );
  // The page registers what the studio compiled, and the kernel takes it: the label names a field the input has.
  assert(thinker.ok && thinker.structured);
  const scope = createKernelScope();
  registerFixtureProviders(scope);
  scope.schemas.register(thinker.structured.id, thinker.structured.spec);
  scope.profiles.register(thinker.profile);
  registerCustomTool(scope.tools, registration);
  assertEquals(scope.tools.get('open_ponder')?.labels?.activity, 'pondering {topic|it}');
});

Deno.test('a project opens with each shape an option picks, not only the fallback', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace }: StudioDescription = await (await handler(request)).json();
  const agent = workspace.agents.find((held) => held.identity.agentId === 'open-shaper');
  assert(agent);
  assertEquals(JSON.parse(agent.outputs.schemaJson), SCHEMA);
  const [shape] = agent.outputs.byOption?.shapes ?? [];
  assertEquals(agent.outputs.byOption?.option, 'length');
  assertEquals([shape?.choice, shape?.schemaId], ['short', 'open.short']);
  assertEquals(JSON.parse(shape?.schemaJson ?? 'null'), SHORT);
});

Deno.test('a project opens with its own providers, each with the definition it is registered from', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace }: StudioDescription = await (await handler(request)).json();
  const definitions = Object.fromEntries(
    workspace.providers.map(({ id, definition }) => [id, definition]),
  );
  assertEquals(definitions['open-router'], 'openrouter');
  assertEquals(definitions.local, 'local');
  assertEquals(definitions.house, 'house-chat');
});

Deno.test('a provider opens with its key slot and what it connects with', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace }: StudioDescription = await (await handler(request)).json();
  const held = (id: string) => workspace.providers.find((provider) => provider.id === id);
  assertEquals(held('open-router'), {
    id: 'open-router',
    definition: 'openrouter',
    keySlot: 'slot_a',
  });
  assertEquals(held('local')?.connection, { baseUrl: 'http://localhost:11434/v1' });
  // What a project's own definition connects with stays with the project.
  assertEquals(held('house'), { id: 'house', definition: 'house-chat' });
});

Deno.test('a profile with no tools opens allowing none, whatever the project registers', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace }: StudioDescription = await (await handler(request)).json();
  const agent = workspace.agents.find((held) => held.identity.agentId === 'open-speaker');
  assert(agent);
  assertEquals(agent.tools.allow, []);
});

Deno.test('a project opens as the profiles it registered, but for what studio policy sets', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { differences }: StudioDescription = await (await handler(request)).json();
  assertEquals(differences, undefined);
});

Deno.test('a tool with after opens with the input it declared, and the kernel adds after once', async () => {
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { workspace, unheld }: StudioDescription = await (await handler(request)).json();
  assertEquals(unheld, undefined);
  const tool = workspace.toolSpecs.find((held) => held.toolName === 'open_lookup');
  assert(tool);
  assertEquals(JSON.parse(tool.inputJson).properties, { word: { type: 'string' } });
  const compiled = compileWorkspace(workspace, ON_OWN_KEYS);
  assertEquals(compiled.ok ? [] : compiled.issues.map((issue) => issue.message), []);
  assert(compiled.ok);
  const opened = compiled.agents
    .flatMap((agent) => agent.customTools)
    .find((held) => held.name === 'open_lookup');
  assertEquals([opened?.after, opened?.background], [true, 'ask']);
});
