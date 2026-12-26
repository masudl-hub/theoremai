import { assert, assertEquals } from '@std/assert';
import { DETECTORS, type DetectSpec, recordOf, resolveDetect } from '@theoremjs/agents/guardrails';
import { ON_OWN_KEYS } from '../../studio/lent-keys.ts';
import {
  agentDraft,
  compileStudio,
  createDecisionExampleDraft,
  createExampleDraft,
  providerSource,
  readProviderSource,
  readStudioSource,
  setProfileType,
  studioPageTools,
  studioSource,
  withAgentDraft,
  workspaceFromDraft,
} from '../../studio/mod.ts';
import { TEST_KEYS } from '../fixtures/lent-keys.ts';

/** The file the printer emits, read back, prints as the same file. */
function roundTrip(draft: ReturnType<typeof createExampleDraft>): void {
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok, compiled.ok ? '' : compiled.issues.map((issue) => issue.message).join('\n'));
  const source = studioSource(compiled);
  const read = readStudioSource(source, draft);
  if (!read.ok) {
    throw new Error(
      read.errors.map((error) => `${error.line}:${error.column} ${error.message}`).join('\n'),
    );
  }
  const again = compileStudio(read.draft, ON_OWN_KEYS);
  assert(again.ok, again.ok ? '' : again.issues.map((issue) => issue.message).join('\n'));
  const printed = studioSource(again);
  if (printed !== source) {
    const left = source.split('\n');
    const right = printed.split('\n');
    const line = left.findIndex((row, index) => row !== right[index]);
    throw new Error(`line ${line + 1}\n- ${left[line] ?? ''}\n+ ${right[line] ?? ''}`);
  }
  assertEquals(printed, source);
}

Deno.test('the concierge file reads back into the same file', () => {
  roundTrip(createExampleDraft());
});

Deno.test('a Max characters limit reads back from the file, and an absent one stays off', () => {
  const draft = createExampleDraft();
  const limited = { ...draft, inputs: { ...draft.inputs, text: true, maxTextChars: 4000 } };
  roundTrip(limited);
  const compiled = compileStudio(limited, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), draft);
  assert(read.ok);
  assertEquals(read.draft.inputs.maxTextChars, 4000);
  const plain = compileStudio(
    { ...draft, inputs: { ...draft.inputs, maxTextChars: null } },
    ON_OWN_KEYS,
  );
  assert(plain.ok);
  const back = readStudioSource(studioSource(plain), limited);
  assert(back.ok);
  assertEquals(back.draft.inputs.maxTextChars, null);
});

Deno.test('a list label reads back from the file as a line each', () => {
  const draft = createExampleDraft();
  const list = 'when name is Paris: Finding the capital\n+ Finding {name}\nFinding a place';
  const withList = {
    ...draft,
    toolSpecs: draft.toolSpecs.map((tool) =>
      tool.toolName === 'geocode_city' ? { ...tool, activity: list } : tool,
    ),
  };
  roundTrip(withList);
  const compiled = compileStudio(withList, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), draft);
  assert(read.ok);
  assertEquals(
    read.draft.toolSpecs.find((tool) => tool.toolName === 'geocode_city')?.activity,
    list,
  );
});

Deno.test('the decision example file reads back into the same file', async () => {
  roundTrip(await createDecisionExampleDraft());
});

Deno.test('a prompt and its options read back as one box and a row each', () => {
  const draft = createExampleDraft();
  const edited = {
    ...draft,
    identity: {
      ...draft.identity,
      options: [
        {
          key: 'option-plan',
          name: 'plan',
          label: '',
          isShownInChat: false,
          choices: [
            { key: 'choice-free', value: 'free', description: '' },
            { key: 'choice-paid', value: 'paid', description: '' },
          ],
        },
      ],
      system: 'Be brief.\n\nwhen plan is paid: Take your time. {private: One.\n\nTwo.}',
    },
  };
  roundTrip(edited);
  const compiled = compileStudio(edited, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), edited);
  assert(read.ok);
  assertEquals(read.draft.identity.system, edited.identity.system);
  assertEquals(read.draft.identity.options, edited.identity.options);
});

Deno.test('a when line with a blank line in it reads back exactly as written', () => {
  const draft = createExampleDraft();
  const line = 'when plan is paid: Take your time.';
  const compiled = compileStudio(
    {
      ...draft,
      identity: {
        ...draft.identity,
        options: [
          {
            key: 'option-plan',
            name: 'plan',
            label: '',
            isShownInChat: false,
            choices: [
              { key: 'choice-free', value: 'free', description: '' },
              { key: 'choice-paid', value: 'paid', description: '' },
            ],
          },
        ],
        system: ['Be brief.', line],
      },
    },
    ON_OWN_KEYS,
  );
  assert(compiled.ok);
  const source = studioSource(compiled);
  assert(source.includes(line));
  const read = readStudioSource(source.replace(line, `${line}\\n\\nAnd more.`), draft);
  assert(read.ok);
  assertEquals(read.draft.identity.system, ['Be brief.', `${line}\n\nAnd more.`]);
});

Deno.test('both taint settings in the file come back into the draft', () => {
  const draft = createExampleDraft();
  draft.guardrails.taintWrite = 'confirm';
  draft.guardrails.taintDestructive = 'block';
  draft.guardrails.taintRemoteDestination = 'block';
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), createExampleDraft());
  assert(read.ok);
  assertEquals(read.draft.guardrails.taintWrite, 'confirm');
  assertEquals(read.draft.guardrails.taintDestructive, 'block');
  assertEquals(read.draft.guardrails.taintRemoteDestination, 'block');
});

const SHORT_DETECTS: [string, DetectSpec][] = [
  [`'flag'`, 'flag'],
  [
    `{ ids: 'flag', financial: { action: 'block', at: { reply: 'ignore' } } }`,
    { ids: 'flag', financial: { action: 'block', at: { reply: 'ignore' } } },
  ],
];
for (const [detect, spec] of SHORT_DETECTS) {
  Deno.test(`detect written as ${detect} opens as the kernel reads it`, () => {
    const compiled = compileStudio(createExampleDraft(), ON_OWN_KEYS);
    assert(compiled.ok);
    const source = studioSource(compiled).replace(
      /detect: \{[\s\S]*?\n {4}\},\n(?= {4}blockedReply)/,
      `detect: ${detect},\n`,
    );
    assert(source.includes(`detect: ${detect},`));
    const read = readStudioSource(source, createExampleDraft());
    assert(read.ok);
    const kernel = resolveDetect(spec);
    assertEquals(
      read.draft.guardrails.detect,
      recordOf(DETECTORS, (detector) => ({ ...kernel[detector] })),
    );
  });
}

Deno.test('an unknown tool type is marked and does not become the draft', () => {
  const draft = createExampleDraft();
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok, compiled.ok ? '' : compiled.issues.map((issue) => issue.message).join('\n'));
  const source = studioSource(compiled);
  const broken = source.replace("type: 'http'", "type: 'mc'");
  assert(broken !== source);
  const read = readStudioSource(broken, draft);
  assert(!read.ok);
  const error = read.errors[0];
  assert(error);
  assert(error.line > 1);
  assert(error.message.includes('http'));
  assert((broken.split('\n')[error.line - 1] ?? '').includes("type: 'mc'"));
});

Deno.test('an unknown tool type is an issue, not a throw', () => {
  const draft = createExampleDraft();
  draft.toolSpecs = draft.toolSpecs.map((tool, index) =>
    index === 0 ? { ...tool, toolType: 'mc' as typeof tool.toolType } : tool,
  );
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(!compiled.ok);
  assert(
    compiled.issues.some((issue) => issue.field === 'toolType' && issue.message.includes('mcp')),
  );
});

function exampleFile(): { draft: ReturnType<typeof createExampleDraft>; source: string } {
  const draft = createExampleDraft();
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok, compiled.ok ? '' : compiled.issues.map((issue) => issue.message).join('\n'));
  return { draft, source: studioSource(compiled) };
}

/** The first `registerTool` call, removed. Its name stays in `tools.allow`. */
function withoutFirstCall(source: string, name: string): string {
  const at = source.indexOf(`name: '${name}'`);
  const start = source.lastIndexOf('registerTool(', at);
  const end = source.indexOf(');\n', at);
  return source.slice(0, start) + source.slice(end + 3);
}

for (const background of ['always', 'ask', { afterMs: 10000 }] as const) {
  Deno.test(`a tool's background ${JSON.stringify(background)} reads back from the file`, () => {
    const draft = createExampleDraft();
    const [first, ...rest] = draft.toolSpecs;
    assert(first);
    const set = { ...draft, toolSpecs: [{ ...first, background }, ...rest] };
    roundTrip(set);
    const compiled = compileStudio(set, ON_OWN_KEYS);
    assert(compiled.ok);
    const read = readStudioSource(studioSource(compiled), set);
    if (!read.ok) throw new Error(read.errors.map((error) => error.message).join('\n'));
    assertEquals(read.draft.toolSpecs[0]?.background, background);
  });
}

Deno.test('leaving a tool out of tools.allow takes it off this agent', () => {
  const { draft, source } = exampleFile();
  const name = 'geocode_city';
  const allowAt = source.indexOf('allow: [');
  const allowEnd = source.indexOf(']', allowAt);
  const allow = source.slice(allowAt, allowEnd).replace(`'${name}',\n`, '');
  const read = readStudioSource(source.slice(0, allowAt) + allow + source.slice(allowEnd), draft);
  if (!read.ok) throw new Error(read.errors.map((error) => error.message).join('\n'));
  assert(!read.draft.toolSpecs.some((tool) => tool.toolName === name));
  assert(read.registered.some((tool) => tool.toolName === name));
  const workspace = workspaceFromDraft(draft);
  const key = workspace.agents[0]?.key;
  assert(key);
  const written = withAgentDraft(workspace, key, read.draft, read.registered);
  const agent = agentDraft(written, key);
  assert(agent);
  assert(!agent.toolSpecs.some((tool) => tool.toolName === name));
  assert(written.toolSpecs.some((tool) => tool.toolName === name));
});

Deno.test('removing the T2 loader from tools.allow clears the loader and still compiles', () => {
  const { draft, source } = exampleFile();
  const name = 'discover_tools';
  const allowAt = source.indexOf('allow: [');
  const allowEnd = source.indexOf(']', allowAt);
  const allow = source.slice(allowAt, allowEnd).replace(`'${name}',\n`, '');
  const read = readStudioSource(source.slice(0, allowAt) + allow + source.slice(allowEnd), draft);
  if (!read.ok) throw new Error(read.errors.map((error) => error.message).join('\n'));
  assertEquals(read.draft.tools.t2Loader, '');
  const again = compileStudio(read.draft, ON_OWN_KEYS);
  assert(again.ok, again.ok ? '' : again.issues.map((issue) => issue.message).join('\n'));
});

Deno.test('a name in tools.allow with no registerTool is marked on that name', () => {
  const { draft, source } = exampleFile();
  const name = 'geocode_city';
  const next = withoutFirstCall(source, name);
  const read = readStudioSource(next, draft);
  assert(!read.ok);
  const error = read.errors[0];
  assert(error);
  assert(error.message.includes(name));
  assert(error.message.includes('registerTool'));
  const line = next.split('\n')[error.line - 1] ?? '';
  assert(line.includes(`'${name}'`));
  assert(!line.includes('name:'));
});

Deno.test('a structured output with streaming and repair settings reads back', () => {
  const draft = createExampleDraft();
  draft.outputs = {
    ...draft.outputs,
    mode: 'structured',
    schemaId: 'trip_plan',
    schemaJson: JSON.stringify({
      type: 'object',
      properties: { city: { type: 'string' } },
      required: ['city'],
    }),
    streamThoughts: false,
    validationEnabled: true,
    maxRetries: 2,
    itemRules: { stops: 'fix' },
    repairGuidance: 'Return the plan as JSON.',
  };
  roundTrip(draft);
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), createExampleDraft());
  assert(read.ok);
  assertEquals(read.draft.outputs.mode, 'structured');
  assertEquals(read.draft.outputs.schemaId, 'trip_plan');
  assertEquals(read.draft.outputs.streamThoughts, false);
  assertEquals(read.draft.outputs.validationEnabled, true);
  assertEquals(read.draft.outputs.maxRetries, 2);
  assertEquals(read.draft.outputs.itemRules, { stops: 'fix' });
  assertEquals(read.draft.outputs.repairGuidance, 'Return the plan as JSON.');
});

Deno.test('a continue list the file leaves out opens as the kernel reads it, not as none', () => {
  const compiled = compileStudio(createExampleDraft(), ON_OWN_KEYS);
  assert(compiled.ok);
  const source = studioSource(compiled).replace(/\n\s*allowContinue: \[[^\]]*\],/, '');
  const read = readStudioSource(source, createExampleDraft());
  assert(read.ok);
  assertEquals(read.draft.turnBehaviour.allowContinue, [
    'length',
    'stream_incomplete',
    'provider_error',
    'answer_missing',
  ]);
  assertEquals(read.draft.turnBehaviour.resumeEnabled, true);
});

Deno.test("what becomes of a failed call's words reads back, and a left-out continue-by-itself list stays left out", () => {
  const draft = createExampleDraft();
  const resends = {
    ...draft,
    turnBehaviour: {
      ...draft.turnBehaviour,
      resumeEnabled: true,
      autoContinueList: 'own' as const,
      autoContinue: ['provider_error' as const],
      partialReply: 'continue' as const,
    },
  };
  const compiled = compileStudio(resends, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), draft);
  assert(read.ok);
  assertEquals(read.draft.turnBehaviour.partialReply, 'continue');
  assertEquals(read.draft.turnBehaviour.autoContinueList, 'own');
  const leftOut = studioSource(compiled)
    .replace(/\n\s*autoContinue: \[[^\]]*\],/, '')
    .replace(/\n\s*partialReply: '[a-z]+',/, '');
  const back = readStudioSource(leftOut, draft);
  assert(back.ok);
  assertEquals(back.draft.turnBehaviour.autoContinueList, 'left_out');
  assertEquals(back.draft.turnBehaviour.partialReply, '');
  const again = compileStudio(back.draft, ON_OWN_KEYS);
  assert(again.ok);
  assertEquals(studioSource(again).includes('autoContinue'), false);
});

Deno.test('a live profile’s session settings read back', () => {
  const draft = setProfileType(createExampleDraft(), 'live', TEST_KEYS);
  draft.live = {
    ...draft.live,
    ingressVideo: !draft.live.ingressVideo,
    sessionResumption: true,
    greeting: 'Greet the visitor.',
    resumedPrompt: 'Say you are back.',
    resumedAfterMs: 5000,
    contextCompression: true,
    compressionTriggerTokens: 20_000,
    compressionTargetTokens: 8_000,
    transcriptionInput: true,
    transcriptionOutput: true,
    vadPrefixPaddingMs: 200,
    vadSilenceDurationMs: 600,
  };
  roundTrip(draft);
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), draft);
  assert(read.ok);
  assertEquals(read.draft.live, draft.live);
});

Deno.test('context and a tool the page answers read back', () => {
  const draft = createExampleDraft();
  draft.inputs = { ...draft.inputs, contextFrom: ['client', 'server'], contextMaxChars: 4000 };
  const at = draft.toolSpecs.findIndex((tool) => tool.toolType === 'function');
  const first = draft.toolSpecs[at];
  assert(first);
  draft.toolSpecs = draft.toolSpecs.map((tool, index) =>
    index === at ? { ...tool, answeredBy: 'page' as const, stubOutputJson: '{"ok":true}' } : tool,
  );
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok);
  const source = studioSource(compiled);
  const read = readStudioSource(source, draft);
  assert(read.ok);
  assertEquals(read.draft.inputs, draft.inputs);
  assertEquals(read.draft.toolSpecs[at]?.answeredBy, 'page');
  assertEquals(read.draft.toolSpecs[at]?.stubOutputJson, '{"ok":true}');
  // The studio's page answers that tool with its stub.
  const pageTools = studioPageTools(compiled);
  assertEquals(Object.keys(pageTools), [first.toolName]);
  assertEquals(pageTools[first.toolName]?.({}, { callId: 'call-1', operationId: 'operation-1' }), {
    output: { ok: true },
  });
});

Deno.test('options and sizes by type read back, each option and choice keeping its key', () => {
  const draft = createExampleDraft();
  draft.inputs = {
    ...draft.inputs,
    limitsByMime: { 'application/pdf': 2000000, 'image/*': 500000 },
  };
  draft.identity = {
    ...draft.identity,
    options: [
      {
        key: 'option-tier',
        name: 'tier',
        label: '',
        isShownInChat: false,
        choices: [{ key: 'choice-gold', value: 'gold', description: '' }],
      },
      {
        key: 'option-tone',
        name: 'tone',
        label: 'Tone',
        isShownInChat: true,
        choices: [
          { key: 'choice-plain', value: 'plain', description: 'Short words.' },
          { key: 'choice-warm', value: 'warm', description: '' },
        ],
      },
    ],
  };
  roundTrip(draft);
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok);
  const read = readStudioSource(studioSource(compiled), draft);
  assert(read.ok);
  assertEquals(read.draft.inputs.limitsByMime, draft.inputs.limitsByMime);
  assertEquals(read.draft.identity.options, draft.identity.options);
});

Deno.test('who holds the conversation survives a Studio source round trip', () => {
  const draft = createExampleDraft();
  draft.models.providerHistory = 'provider';
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok);
  assert(compiled.profile.type === 'text');
  assertEquals(compiled.profile.providerContinuation, { history: 'provider' });
  const read = readStudioSource(studioSource(compiled), createExampleDraft());
  assert(read.ok);
  assertEquals(read.draft.models.providerHistory, 'provider');
  roundTrip(draft);
});

Deno.test('a stateless profile survives a Studio source round trip', () => {
  const draft = createExampleDraft();
  draft.models.providerHistory = 'stateless';
  const compiled = compileStudio(draft, ON_OWN_KEYS);
  assert(compiled.ok);
  assert(compiled.profile.type === 'text');
  assertEquals(compiled.profile.providerContinuation, { history: 'stateless' });
  const read = readStudioSource(studioSource(compiled), createExampleDraft());
  assert(read.ok);
  assertEquals(read.draft.models.providerHistory, 'stateless');
  roundTrip(draft);
});

Deno.test("a provider's file reads back as the provider, and an edit to it is what the provider becomes", () => {
  const house = {
    id: 'house',
    definition: 'local',
    connection: { baseUrl: 'https://one.example/v1' },
    keySlot: 'team',
  };
  const source = providerSource(house);
  assertEquals(
    source,
    "registerProvider(localProvider, {\n  id: 'house',\n  connection: { baseUrl: 'https://one.example/v1' },\n  keySlot: 'team',\n});\n",
  );
  const read = readProviderSource(source, house);
  assert(read.ok);
  assertEquals(read.provider, house);

  const moved = readProviderSource(
    source.replace('localProvider', 'openRouterProvider').replace("  keySlot: 'team',\n", ''),
    house,
  );
  assert(moved.ok);
  assertEquals(moved.provider, {
    id: 'house',
    definition: 'openrouter',
    connection: house.connection,
  });

  // One that opened with no connection reads back with none.
  const bare = { id: 'bare', definition: 'gemini', keySlot: 'gemini' };
  const again = readProviderSource(providerSource(bare), bare);
  assert(again.ok);
  assertEquals(again.provider, bare);
});

Deno.test("a provider's file keeps its id, a kernel definition, and only what a provider holds", () => {
  const house = { id: 'house', definition: 'openrouter', connection: { siteName: 'House' } };
  const source = providerSource(house);
  const errors = (text: string) => {
    const read = readProviderSource(text, house);
    return read.ok ? [] : read.errors.map((error) => `${String(error.line)}: ${error.message}`);
  };
  assertEquals(errors(source.replace("id: 'house'", "id: 'home'")), [
    "2: The id stays 'house': models and code name the provider by it.",
  ]);
  assertEquals(errors(source.replace('openRouterProvider', 'houseProvider')), [
    "1: 'houseProvider' isn't one of the kernel's providers: anthropicProvider, geminiProvider, openRouterProvider, localProvider, typesafeProvider.",
  ]);
  const connected = "connection: { siteName: 'House' }";
  assertEquals(errors(source.replace(connected, `${connected}, model: 'x'`)), [
    "3: 'model' isn't a provider setting the studio holds.",
  ]);
  assertEquals(errors(`${source}registerTool(house);\n`), [
    "5: 'registerTool' isn't part of a provider's code.",
  ]);
  assertEquals(errors(`${source}${source}`), ['8: This code registers two providers.']);
  // What the file would run with is what it reads as: a name is not its own text, a key is set
  // once, and `__proto__` is no setting. `undefined` is none, and a byte-order mark is no text.
  const slotted = source.replace(connected, `${connected},\n  keySlot: 'k'`);
  assertEquals(errors(slotted.replace("keySlot: 'k'", 'keySlot: SLOT')), [
    "4: 'SLOT' is set somewhere else. Write its value here.",
  ]);
  assertEquals(errors(slotted.replace("keySlot: 'k'", "keySlot: 'k', keySlot: 'j'")), [
    "4: 'keySlot' is set twice.",
  ]);
  assertEquals(errors(source.replace(connected, "connection: { __proto__: 'x' }")), [
    "3: '__proto__' sets what an object inherits, not a setting.",
  ]);
  const unset = readProviderSource(
    `\ufeff${slotted.replace("keySlot: 'k'", 'fallbackKeySlot: undefined')}`,
    house,
  );
  assert(unset.ok);
  assertEquals(unset.provider, house);
  // An agent's file still names no provider of its own.
  const draft = createExampleDraft();
  assertEquals(readStudioSource(source, draft).ok, false);
});

/** The line of `source` where `text` is, counted from 1. */
function lineOf(source: string, text: string): number {
  return source.slice(0, source.indexOf(text)).split('\n').length;
}

Deno.test('a setting the kernel lists, set to another value, fails where it is written', () => {
  const { draft, source } = exampleFile();
  const written = source.replace('turnBehaviour: {', "turnBehaviour: {\n    atStepLimit: 'answr',");
  const read = readStudioSource(written, draft);
  assert(!read.ok);
  assertEquals(
    read.errors[0]?.message,
    `turnBehaviour.atStepLimit "answr" is not one of 'stop', 'answer'.`,
  );
  assertEquals(read.errors[0]?.line, lineOf(written, "atStepLimit: 'answr'"));
});

Deno.test('a summary writer no agent here has fails where it is written, not as the agent itself', () => {
  const { draft, source } = exampleFile();
  const model = draft.modelBindings[0]?.modelId;
  assert(model);
  const at = source.indexOf(`${model}: {`, source.indexOf('models: {'));
  assert(at > 0);
  const opening = `${model}: {`;
  const written = `${source.slice(0, at)}${opening}\n      compaction: { timing: 'before', maxTokens: 1000, profile: 'sumarizer' },${source.slice(at + opening.length)}`;
  const read = readStudioSource(written, draft, () => undefined);
  assert(!read.ok);
  assertEquals(
    read.errors[0]?.message,
    "'sumarizer' is not an agent here, so it can't write this model's summaries.",
  );
  assertEquals(read.errors[0]?.line, lineOf(written, "profile: 'sumarizer'"));
});
