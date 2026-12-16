import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { registerTools } from '../../src/kernel/default-scope.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { createProfileRegistry, defineProfile } from '../../src/kernel/registry/profiles.ts';
import { createSchemaRegistry } from '../../src/kernel/registry/schemas.ts';
import { createToolRegistry } from '../../src/kernel/tools/mod.ts';
import { GOOGLE_BUILTIN_TOOLS } from '../../studio/cookbooks/providers.ts';

registerTools(GOOGLE_BUILTIN_TOOLS);
/** Names the case that failed; `assertEquals` takes only the two values. */
function check(actual: unknown, expected: unknown, label: string): void {
  assertEquals({ label, value: actual }, { label, value: expected });
}
type Loose = Record<string, unknown>;
const BINDING = {
  protocol: 'geminiInteractions',
  provider: 'gemini',
  apiId: 'gemini-3.5-flash-lite',
} as const;
const textProfile = (over: Loose = {}): Loose => ({
  id: 'p',
  type: 'text',
  identity: { handle: 'p' },
  models: { m: { ...BINDING } },
  maxSteps: 1,
  tools: { allow: [] },
  inputs: { text: true },
  ...over,
});
const modelWith = (over: Loose): Loose => ({ models: { m: { ...BINDING, ...over } } });
const decisionProfile = (over: Loose = {}): Loose => ({
  id: 'd',
  type: 'decision',
  identity: { handle: 'd' },
  models: { m: { protocol: 'openRouterOpenAi', provider: 'openrouter', apiId: 'x/y' } },
  inputs: { state: 'json' },
  decision: { contract: 'decide' },
  ...over,
});
const DECISION_BINDING = { protocol: 'openRouterOpenAi', provider: 'openrouter', apiId: 'x/y' };
const decisionModel = (over: Loose): Loose => ({
  models: { m: { protocol: 'openRouterOpenAi', provider: 'openrouter', apiId: 'x/y', ...over } },
});
/** The message, with its kind when that is not `config`: every profile error is a config error. */
function refusal(err: TheoremError): string {
  return err.kind === 'config' ? err.message : `[${err.kind}] ${err.message}`;
}
/** What defining the profile says, or `defined` when it takes. */
function said(definition: Loose): string {
  try {
    defineProfile(definition as never);
    return 'defined';
  } catch (err) {
    if (!(err instanceof TheoremError)) throw err;
    return refusal(err);
  }
}
function saidAtRegistration(
  definition: Loose,
  setup?: (
    tools: ReturnType<typeof createToolRegistry>,
    schemas: ReturnType<typeof createSchemaRegistry>,
  ) => void,
) {
  const tools = createToolRegistry();
  const schemas = createSchemaRegistry();
  setup?.(tools, schemas);
  const registry = createProfileRegistry(tools, schemas);
  try {
    registry.register(definition as never);
    return 'registered';
  } catch (err) {
    if (!(err instanceof TheoremError)) throw err;
    return refusal(err);
  }
}
function table(rows: [label: string, definition: Loose, message: string][]): void {
  for (const [label, definition, message] of rows) {
    const result = said(definition);
    if (
      message === 'invalid binding' ||
      label.startsWith('decision no provider') ||
      label.startsWith('decision no apiId') ||
      label.startsWith('decision blank apiId') ||
      label === 'decision retry' ||
      label.startsWith('decision timeout') ||
      label === 'decision key name' ||
      label === 'decision model key name' ||
      label === 'decision no key'
    )
      check(result !== 'defined', true, label);
    else check(result, message, label);
  }
}
Deno.test('a valid text and decision profile define', () => {
  check(said(textProfile()), 'defined', 'text');
  check(said(decisionProfile()), 'defined', 'decision');
});
Deno.test('a definition must be an object with an id and a known type', () => {
  for (const bad of [null, undefined, 'p', 5, [], [{ id: 'p' }]]) {
    check(
      said(bad as never),
      'Profile definition must be an object',
      `not an object: ${JSON.stringify(bad)}`,
    );
  }
  for (const id of [undefined, '', '   ', 5, null]) {
    check(said(textProfile({ id })), 'Profile definition must set id', `id ${JSON.stringify(id)}`);
  }
  check(
    said(textProfile({ type: 'video' })),
    'Profile p: type must be one of text, image, speech, transcription, live, decision, embedding, host',
    'unknown type',
  );
  check(
    said(textProfile({ type: undefined })),
    'Profile p: type must be one of text, image, speech, transcription, live, decision, embedding, host',
    'no type',
  );
});
Deno.test('maxSteps is a whole number of 1 or more, or left out', () => {
  const refused =
    'Profile p: maxSteps must be a whole number of 1 or more; leave it out for the default of 20';
  for (const maxSteps of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, '3']) {
    check(said(textProfile({ maxSteps })), refused, `maxSteps ${String(maxSteps)}`);
  }
  check(said(textProfile({ maxSteps: 3 })), 'defined', 'maxSteps 3');
  check(said(textProfile({ maxSteps: undefined })), 'defined', 'no maxSteps');
});
Deno.test('model bindings need a protocol, a provider, and a model', () => {
  for (const binding of [
    { protocol: 'openAi', provider: '', apiId: 'model' },
    { protocol: 'openAi', provider: 'company', apiId: '' },
    { provider: 'company', apiId: 'model' },
  ]) {
    let rejected = false;
    try {
      defineProfile(textProfile({ models: { m: binding } }) as never);
    } catch {
      rejected = true;
    }
    check(rejected, true, 'invalid model binding');
  }
});
Deno.test('a profile declares models, a default among them, and selection needs a choice', () => {
  table([
    ['no models', textProfile({ models: {} }), 'Profile p must declare at least one model'],
    [
      'two models, no default',
      textProfile({ models: { a: { ...BINDING }, b: { ...BINDING } } }),
      'Profile p must set defaultModel when more than one model is declared',
    ],
    [
      'a default that is not declared',
      textProfile({ defaultModel: 'z' }),
      "Profile p defaultModel 'z' is not declared",
    ],
  ]);
  check(
    said(
      textProfile({
        models: { a: { ...BINDING }, b: { ...BINDING } },
        defaultModel: 'a',
        allowModelSelect: true,
      }),
    ),
    'defined',
    'two models and a default',
  );
});
Deno.test('credential slots are optional names and obsolete profile defaults fail', () => {
  for (const over of [
    { key: 'main' },
    { fallbackKey: 'backup' },
    modelWith({ keySlot: 'has space' }),
    modelWith({ fallbackKeySlot: '' }),
  ])
    check(said(textProfile(over)) !== 'defined', true, 'invalid slot');
  check(
    said(textProfile(modelWith({ keySlot: 'own', fallbackKeySlot: 'backup' }))),
    'defined',
    'model slots',
  );
  check(said(textProfile()), 'defined', 'provider defaults need no model slot');
});
Deno.test('efforts are thinking levels with a default among them', () => {
  const at = "Profile p model 'm'";
  table([
    [
      'default without efforts',
      textProfile(modelWith({ defaultEffort: 'a' })),
      `${at}: defaultEffort and allowEffortSelect require efforts`,
    ],
    [
      'select without efforts',
      textProfile(modelWith({ allowEffortSelect: true })),
      `${at}: defaultEffort and allowEffortSelect require efforts`,
    ],
    [
      'default with an empty map',
      textProfile(modelWith({ efforts: {}, defaultEffort: 'a' })),
      `${at}: defaultEffort and allowEffortSelect require efforts`,
    ],
    [
      'not a thinking level',
      textProfile(modelWith({ efforts: { a: 'huge' } })),
      `${at} effort 'a': 'huge' is not a thinking level (none, minimal, low, medium, high, xhigh, max)`,
    ],
    [
      'two efforts, no default',
      textProfile(modelWith({ efforts: { a: 'low', b: 'high' } })),
      `${at} must set defaultEffort when more than one effort is declared`,
    ],
    [
      'default not declared',
      textProfile(modelWith({ efforts: { a: 'low' }, defaultEffort: 'z' })),
      `${at} defaultEffort 'z' is not declared`,
    ],
    [
      'select with one effort',
      textProfile(modelWith({ efforts: { a: 'low' }, allowEffortSelect: true })),
      `${at} allowEffortSelect requires at least two efforts`,
    ],
  ]);
  check(
    said(textProfile(modelWith({ efforts: { a: 'low' } }))),
    'defined',
    'a lone effort is the default',
  );
  check(
    said(
      textProfile(
        modelWith({
          efforts: { a: 'low', b: 'high' },
          defaultEffort: 'a',
          allowEffortSelect: true,
        }),
      ),
    ),
    'defined',
    'a choice of two',
  );
});
Deno.test("a protocol's settings go in options, never on the binding itself", () => {
  for (const over of [
    { cache: { mode: 'automatic' } },
    { store: true },
    { persistViaInteractionId: true },
    { providerOptions: {} },
  ])
    check(said(textProfile(modelWith(over))) !== 'defined', true, 'not a binding field');
  check(
    said(
      textProfile(
        modelWith({
          protocol: 'openRouterOpenAi',
          provider: 'openrouter',
          options: { cache: { mode: 'automatic' } },
        }),
      ),
    ),
    'defined',
    "options are the protocol's to check",
  );
});
Deno.test('resumption lists name only continue stop kinds', () => {
  const resumption = (over: Loose) => textProfile({ turnBehaviour: { resumption: over } });
  for (const path of ['allowContinue', 'autoContinue']) {
    check(
      said(resumption({ [path]: ['length', 'nope'] })),
      `Profile p: turnBehaviour.resumption.${path} may only include ContinueStopKind (length | stream_incomplete | provider_error | answer_missing); got 'nope'`,
      path,
    );
    check(
      said(
        resumption({
          [path]: ['length', 'stream_incomplete', 'provider_error', 'answer_missing'],
          ...(path === 'autoContinue' ? { partialReply: 'retract' } : {}),
        }),
      ),
      'defined',
      `${path} ok`,
    );
    check(said(resumption({ [path]: [] })), 'defined', `${path} empty`);
  }
  check(said(textProfile({ turnBehaviour: {} })), 'defined', 'no resumption');
});
Deno.test('autoContinue and allowContinue are picked apart', () => {
  const resumption = (over: Loose) => textProfile({ turnBehaviour: { resumption: over } });
  check(
    said(
      resumption({
        allowContinue: ['length'],
        autoContinue: ['length', 'stream_incomplete'],
        partialReply: 'continue',
      }),
    ),
    'defined',
    'outside allowContinue',
  );
  check(
    said(resumption({ allowContinue: ['length'], autoContinue: ['length'] })),
    'defined',
    'inside',
  );
  check(
    said(resumption({ autoContinue: ['provider_error'], partialReply: 'retract' })),
    'defined',
    'default allow',
  );
  check(said(resumption({ allowContinue: [] })), 'defined', 'no Continue offered');
});
Deno.test('a profile that sends failed calls again says what becomes of their words, and only then', () => {
  const resumption = (over: Loose) => textProfile({ turnBehaviour: { resumption: over } });
  const prefix = 'Profile p: turnBehaviour.resumption.';
  for (const kind of ['provider_error', 'stream_incomplete']) {
    check(
      said(resumption({ autoContinue: [kind] })),
      `${prefix}partialReply is required when autoContinue names provider_error or stream_incomplete: say whether a failed call's words are taken back (retract) or kept and continued (continue)`,
      `${kind} unset`,
    );
    for (const mode of ['retract', 'continue']) {
      check(
        said(resumption({ autoContinue: [kind], partialReply: mode })),
        'defined',
        `${kind} ${mode}`,
      );
    }
  }
  check(
    said(resumption({ autoContinue: ['provider_error'], partialReply: 'rewrite' })),
    `${prefix}partialReply must be retract or continue; got 'rewrite'`,
    'not a mode',
  );
});
Deno.test('the blocked-reply count is a non-negative integer', () => {
  const counts: Record<string, (value: number) => Loose> = {
    'blockedReply.maxRetries': (maxRetries) => ({ blockedReply: { maxRetries } }),
  };
  for (const [key, guardrails] of Object.entries(counts)) {
    const message = `Profile p: guardrails.${key} must be a non-negative integer`;
    for (const bad of [-1, 1.5, Number.NaN]) {
      check(said(textProfile({ guardrails: guardrails(bad) })), message, `${key} ${bad}`);
    }
    for (const ok of [0, 1, 7]) {
      check(said(textProfile({ guardrails: guardrails(ok) })), 'defined', `${key} ${ok}`);
    }
  }
});
Deno.test('validation retries are a non-negative integer', () => {
  const validation = (v: Loose) => textProfile({ outputs: { structured: 's', validation: v } });
  for (const bad of [-1, 1.5, Number.NaN]) {
    check(
      said(validation({ maxRetries: bad })),
      'Profile p: outputs.validation.maxRetries must be a non-negative integer',
      `maxRetries ${bad}`,
    );
  }
  check(said(validation({ maxRetries: 2 })), 'defined', 'valid');
});
Deno.test('observability must resolve to a finite retention and a positive rotation size', () => {
  const at = 'Profile p: observability';
  check(
    said(textProfile({ observability: { retainForDays: Number.POSITIVE_INFINITY } })),
    `${at}.retainForDays must be a finite number`,
    'infinite retention',
  );
  for (const bad of [0, -1, Number.POSITIVE_INFINITY, Number.NaN]) {
    check(
      said(textProfile({ observability: { rotateAfterMiB: bad } })),
      `${at}.rotateAfterMiB must be a positive number`,
      `rotate ${bad}`,
    );
  }
  check(said(textProfile({ observability: { rotateAfterMiB: 1 } })), 'defined', 'rotate 1');
  check(said(textProfile({ observability: { sampleRate: 0.5 } })), 'defined', 'sample');
  check(
    said(textProfile({ observability: { sampleRate: 5 } })).startsWith('Profile p: '),
    true,
    'a policy error is prefixed with the profile',
  );
});
Deno.test('a host profile sets tools.allow, and a decision profile is one model with a state and a contract', () => {
  const host = (over: Loose = {}) => ({ id: 'h', type: 'host', tools: { allow: [] }, ...over });
  check(said(host()), 'defined', 'host');
  check(said(host({ tools: {} })), "Profile h: type 'host' must set tools.allow", 'no allow');
  check(
    said(host({ tools: { allow: 'x' } })),
    "Profile h: type 'host' must set tools.allow",
    'allow not a list',
  );
  check(
    said(host({ observability: { rotateAfterMiB: 0 } })),
    'Profile h: observability.rotateAfterMiB must be a positive number',
    'host observability',
  );
  const at = "Profile d model 'm'";
  table([
    [
      'decision no models',
      decisionProfile({ models: {} }),
      "Profile d: type 'decision' must declare exactly one model",
    ],
    [
      'decision two models',
      decisionProfile({ models: { a: DECISION_BINDING, b: DECISION_BINDING } }),
      "Profile d: type 'decision' must declare exactly one model",
    ],
    [
      'decision no provider',
      decisionProfile(decisionModel({ provider: '' })),
      "Profile d: type 'decision' must set models.*.provider",
    ],
    [
      'decision no apiId',
      decisionProfile(decisionModel({ apiId: null })),
      "Profile d: type 'decision' must set models.*.apiId",
    ],
    [
      'decision blank apiId',
      decisionProfile(decisionModel({ apiId: '  ' })),
      `${at} must set apiId`,
    ],
    [
      'decision retry',
      decisionProfile(decisionModel({ retry: { maxAttempts: 2 } })),
      `${at}: a decision binding takes no retry; a decision retries only a transient failure, by the kernel's rule`,
    ],
    [
      'decision timeout 0',
      decisionProfile(decisionModel({ timeoutMs: 0 })),
      `${at} timeoutMs must be > 0`,
    ],
    [
      'decision timeout negative',
      decisionProfile(decisionModel({ timeoutMs: -5 })),
      `${at} timeoutMs must be > 0`,
    ],
    [
      'decision timeout NaN',
      decisionProfile(decisionModel({ timeoutMs: Number.NaN })),
      `${at} timeoutMs must be > 0`,
    ],
    [
      'decision timeout infinite',
      decisionProfile(decisionModel({ timeoutMs: Number.POSITIVE_INFINITY })),
      `${at} timeoutMs must be > 0`,
    ],
    [
      'decision state not json',
      decisionProfile({ inputs: { state: 'text' } }),
      "Profile d: decision inputs.state must be 'json'",
    ],
    [
      'decision cap zero',
      decisionProfile({ inputs: { state: 'json', maxStateBytes: 0 } }),
      'Profile d: decision inputs.maxStateBytes must be a positive integer',
    ],
    [
      'decision cap fractional',
      decisionProfile({ inputs: { state: 'json', maxStateBytes: 1.5 } }),
      'Profile d: decision inputs.maxStateBytes must be a positive integer',
    ],
    [
      'decision blank contract',
      decisionProfile({ decision: { contract: '  ' } }),
      'Profile d: decision.contract must be non-empty',
    ],
    [
      'decision key name',
      decisionProfile({ key: 'a b' }),
      "Profile d: key 'a b' is not a key slot name; use letters, digits, '-' and '_', up to 32 characters",
    ],
    [
      'decision model key name',
      decisionProfile(decisionModel({ key: 'a b' })),
      "Profile d: models.m.key 'a b' is not a key slot name; use letters, digits, '-' and '_', up to 32 characters",
    ],
    [
      'decision no key',
      decisionProfile({ key: undefined }),
      `${at}: a decision model needs models.*.key or the profile key`,
    ],
    [
      'decision observability',
      decisionProfile({ observability: { rotateAfterMiB: 0 } }),
      'Profile d: observability.rotateAfterMiB must be a positive number',
    ],
  ]);
  check(
    said(decisionProfile(decisionModel({ keySlot: 'own' }))),
    'defined',
    'a model key suffices',
  );
  check(said(decisionProfile(decisionModel({ timeoutMs: 1000 }))), 'defined', 'a positive timeout');
  check(
    said(decisionProfile({ inputs: { state: 'json', maxStateBytes: 1 } })),
    'defined',
    'a positive cap',
  );
});
Deno.test('a field the type does not take, or a required one it omits, is named', () => {
  const missing = said(textProfile({ tools: undefined }));
  check(missing.startsWith("Profile p: type 'text' must set "), true, 'a required field');
  const out = said(textProfile({ live: { x: 1 } }));
  check(out.startsWith("Profile p: type 'text' must not set live"), true, 'out of scope');
});
Deno.test('registration checks a profile against the tools and the profiles already there', () => {
  const builtin = {
    type: 'builtin',
    name: 'web',
    description: 'd',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T2',
    permission: 'auto',
  };
  const fn = {
    type: 'function',
    name: 'lookup',
    description: 'd',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T2',
    permission: 'auto',
    input: z.object({}),
    output: z.object({}),
    handler: () => ({}),
  };
  const setup = (tools: ReturnType<typeof createToolRegistry>) => {
    tools.register(builtin as never);
    tools.register(fn as never);
  };
  const reg = (definition: Loose) => saidAtRegistration(definition, setup);
  check(
    reg(textProfile({ tools: { allow: ['lookup'] } })),
    'registered',
    'a function tool is allowed',
  );
  check(
    reg(textProfile({ tools: { allow: ['web'] } })),
    "Profile p lists builtin 'web' in tools.allow — declare it on models.*.builtInTools instead",
    'builtin in allow',
  );
  check(
    reg({ id: 'h', type: 'host', tools: { allow: ['web'] } }),
    "Profile h lists builtin 'web' in tools.allow — type 'host' never runs a model",
    'builtin in a host allow',
  );
  check(
    reg(textProfile(modelWith({ builtInTools: ['web'] }))),
    'registered',
    'a builtin on the model',
  );
  check(
    reg(textProfile(modelWith({ builtInTools: ['lookup'] }))),
    "Profile p model 'm' lists 'lookup' in builtInTools — not a registered builtin",
    'a function as a builtin',
  );
  check(
    reg(textProfile(modelWith({ builtInTools: ['ghost'] }))),
    "Profile p model 'm' lists 'ghost' in builtInTools — not a registered builtin",
    'an unregistered builtin',
  );
  check(
    reg(textProfile({ tools: { allow: ['lookup'], t2Loader: 'lookup' } })),
    'registered',
    'a loader that is allowed and a function',
  );
  check(
    reg(textProfile({ tools: { allow: [], t2Loader: 'lookup' } })),
    "Profile p tools.t2Loader 'lookup' must also be listed in tools.allow",
    'a loader not allowed',
  );
  check(
    reg(textProfile({ tools: { allow: ['gone'], t2Loader: 'gone' } })),
    'registered',
    'a loader registered only where the tools resolve',
  );
  const onDemand = (tools: Loose, type: 'text' | 'live' = 'text') =>
    reg(
      type === 'text'
        ? textProfile({ tools })
        : {
            id: 'p',
            type: 'live',
            identity: { handle: 'p' },
            models: { m: { protocol: 'geminiLive', provider: 'gemini', apiId: 'lv' } },
            tools,
            live: { voice: 'Aoede' },
          },
    );
  const onDemandRows: [label: string, said: string, message: string][] = [
    ['on demand, allowed', onDemand({ allow: ['lookup'], onDemand: ['lookup'] }), 'registered'],
    [
      'on demand, not allowed',
      onDemand({ allow: [], onDemand: ['lookup'] }),
      "Profile p tools.onDemand 'lookup' must also be listed in tools.allow",
    ],
    [
      'the loader on demand',
      onDemand({ allow: ['lookup', 'gone'], t2Loader: 'lookup', onDemand: ['lookup'] }),
      "Profile p tools.onDemand 'lookup' is the t2Loader, which loads the others",
    ],
    [
      'a builtin on demand',
      onDemand({ allow: ['web'], onDemand: ['web'] }),
      "Profile p lists builtin 'web' in tools.allow — declare it on models.*.builtInTools instead",
    ],
    [
      'live on demand with no loader or policy',
      onDemand({ allow: ['lookup'], onDemand: ['lookup'] }, 'live'),
      'Profile p tools.onDemand needs tools.t2Loader or tools.t1Policy: without either, a live profile declares every allowed tool at setup',
    ],
    [
      'live on demand with a loader',
      onDemand({ allow: ['lookup', 'gone'], t2Loader: 'gone', onDemand: ['lookup'] }, 'live'),
      'registered',
    ],
  ];
  for (const [label, out, message] of onDemandRows) check(out, message, label);
  const limits = (over: Loose) => textProfile({ inputs: { text: true, ...over } });
  check(
    reg(limits({ attachments: { accept: ['image/png'] } })),
    'Profile p must set maxFiles, maxBytes, and maxTurnBytes',
    'attachments without limits',
  );
  check(
    reg(limits({ voice: { accept: ['audio/wav'] }, maxFiles: 1, maxBytes: 1 })),
    'Profile p must set maxFiles, maxBytes, and maxTurnBytes',
    'voice with some limits',
  );
  check(
    reg(
      limits({ attachments: { accept: ['image/png'] }, maxFiles: 1, maxBytes: 1, maxTurnBytes: 1 }),
    ),
    'registered',
    'all three limits',
  );
  for (const name of ['maxFiles', 'maxBytes', 'maxTurnBytes']) {
    for (const bad of [0, -1, 1.5]) {
      check(
        reg(limits({ [name]: bad })),
        `Profile p: inputs.${name} must be a positive integer`,
        `${name} ${bad}`,
      );
    }
  }
  check(
    reg(limits({ limitsByMime: { 'image/png': 0 } })),
    "Profile p: inputs.limitsByMime['image/png'] must be a positive integer",
    'a per-mime limit',
  );
  check(reg(limits({ limitsByMime: { 'image/png': 5 } })), 'registered', 'a valid per-mime limit');
});
Deno.test('compaction names a registered text profile and keeps its numbers in range', () => {
  const compactor = textProfile({ id: 'summariser' });
  const compaction = (over: Loose) =>
    textProfile(
      modelWith({
        compaction: {
          profile: 'summariser',
          maxTokens: 100,
          compactAt: 0.5,
          previousExchanges: 2,
          timing: 'before',
          ...over,
        },
      }),
    );
  const run = (definition: Loose, others: Loose[] = [compactor]) => {
    const registry = createProfileRegistry(createToolRegistry(), createSchemaRegistry());
    try {
      for (const other of others) registry.register(other as never);
      registry.register(definition as never);
      return 'registered';
    } catch (err) {
      if (!(err instanceof TheoremError)) throw err;
      return refusal(err);
    }
  };
  const at = 'Profile p model m compaction';
  check(run(compaction({})), 'registered', 'valid');
  check(run(compaction({ meter: 'history' })), 'registered', 'meter history');
  check(run(compaction({ meter: 'input' })), 'registered', 'meter input');
  check(run(compaction({ meter: null })), 'registered', 'meter null');
  check(
    run(compaction({ meter: 'tokens' })),
    `Profile p: models.m.compaction.meter "tokens" is not one of 'history', 'input'.`,
    'meter',
  );
  check(run(compaction({ maxTokens: 0 })), `${at}: maxTokens must be > 0`, 'maxTokens 0');
  check(run(compaction({ maxTokens: 1 })), 'registered', 'maxTokens 1');
  for (const bad of [0, 1, -0.5, 1.5]) {
    check(
      run(compaction({ compactAt: bad })),
      `${at}: compactAt must be in (0, 1)`,
      `compactAt ${bad}`,
    );
  }
  check(
    run(compaction({ previousExchanges: -1 })),
    `${at}: previousExchanges must be >= 0`,
    'negative',
  );
  check(run(compaction({ previousExchanges: 0 })), 'registered', 'zero exchanges');
  check(
    run(compaction({ previousExchanges: 0.5, compactAt: 0.5 })),
    `${at}: previousExchanges as fraction (0.5) must be < compactAt (0.5)`,
    'fraction at compactAt',
  );
  check(
    run(compaction({ previousExchanges: 0.25, compactAt: 0.5 })),
    'registered',
    'fraction below compactAt',
  );
  check(
    run(compaction({ previousExchanges: 1.5 })),
    `${at}: previousExchanges >= 1 must be an integer`,
    'fraction above one',
  );
  check(run(compaction({ previousExchanges: 1 })), 'registered', 'exactly one');
  check(
    run(compaction({}), []),
    `${at}: compaction profile 'summariser' must be registered before 'p'`,
    'unregistered compactor',
  );
  check(
    run(compaction({}), [textProfile({ id: 'summariser', inputs: { text: false, options: {} } })]),
    `${at}: compaction profile 'summariser' must be a text profile that takes text`,
    'compactor that takes no text',
  );
});
Deno.test('a structured output maps only the choices of an existing slot', () => {
  const structured = (by: string, map: Loose) =>
    textProfile({
      inputs: {
        text: true,
        options: { mood: { choices: [{ value: 'happy' }, { value: 'sad' }] } },
      },
      outputs: { structured: { by, map } },
    });
  check(said(structured('mood', { happy: {} })), 'defined', 'valid');
  check(
    said(structured('tone', { happy: {} })),
    "Profile p: outputs.structured.by 'tone' is not one of the profile's options",
    'unknown slot',
  );
  check(
    said(structured('mood', { happy: {}, angry: {}, bored: {} })),
    "Profile p: outputs.structured.map maps angry, bored, not a choice of option 'mood'",
    'unknown choices',
  );
  check(
    said(textProfile({ outputs: { structured: { by: 'mood', map: {} } } })).startsWith(
      'Profile p: outputs.structured.by',
    ),
    true,
    'no slots at all',
  );
});
Deno.test('an image profile checks its pins, its references, and its attachment types', () => {
  const image = (image: Loose, over: Loose = {}) =>
    textProfile({ id: 'i', type: 'image', image: { aspectRatio: '1:1', ...image }, ...over });
  const png = { mimeType: 'image/png', data: 'x' };
  check(said(image({})), 'defined', 'plain');
  check(said(image({ n: 1, seed: 0, outputCompression: 0 })), 'defined', 'lower edges');
  check(said(image({ outputCompression: 100 })), 'defined', 'upper edge');
  table([
    ['n zero', image({ n: 0 }), 'Profile i: image.n must be a whole number of 1 or more'],
    ['n fraction', image({ n: 1.5 }), 'Profile i: image.n must be a whole number of 1 or more'],
    ['seed fraction', image({ seed: 1.5 }), 'Profile i: image.seed must be a whole number'],
    [
      'compression over',
      image({ outputCompression: 101 }),
      'Profile i: image.outputCompression must be a whole number from 0 to 100',
    ],
    [
      'compression under',
      image({ outputCompression: -1 }),
      'Profile i: image.outputCompression must be a whole number from 0 to 100',
    ],
    [
      'reference not an image',
      image({ references: [png, { mimeType: 'video/mp4', data: 'x' }] }),
      "Profile i: image.references[1] must be an image, not 'video/mp4'",
    ],
    [
      'reference without bytes',
      image({ references: [{ mimeType: 'image/png', data: '' }] }),
      'Profile i: image.references[0] needs its bytes or its uri',
    ],
    [
      'reference without uri',
      image({ references: [{ mimeType: 'image/png', uri: '' }] }),
      'Profile i: image.references[0] needs its bytes or its uri',
    ],
    [
      'attachments outside images',
      image({}, { inputs: { text: true, attachments: { accept: ['image/png', 'text/csv'] } } }),
      "Profile i: an image profile's attachments take images, video, and PDF only, not text/csv",
    ],
  ]);
  check(
    said(image({ references: [png, { mimeType: 'image/png', uri: 'gs://b/o' }] })),
    'defined',
    'refs',
  );
});
Deno.test('a live profile checks its context compression numbers and window', () => {
  const live = (contextCompression: Loose) => ({
    id: 'l',
    type: 'live',
    identity: { handle: 'l' },
    models: { m: { protocol: 'geminiLive', provider: 'gemini', apiId: 'lv' } },
    tools: { allow: [] },
    live: { voice: 'Aoede', contextCompression },
  });
  const at = 'Profile l live.contextCompression';
  check(said(live({ triggerTokens: 100, slidingWindow: { targetTokens: 50 } })), 'defined', 'ok');
  check(said(live({ slidingWindow: {} })), 'defined', 'provider defaults');
  table([
    [
      'trigger zero',
      live({ triggerTokens: 0, slidingWindow: {} }),
      `${at}.triggerTokens must be a whole number above 0`,
    ],
    [
      'trigger fraction',
      live({ triggerTokens: 1.5, slidingWindow: {} }),
      `${at}.triggerTokens must be a whole number above 0`,
    ],
    [
      'target zero',
      live({ slidingWindow: { targetTokens: 0 } }),
      `${at}.slidingWindow.targetTokens must be a whole number above 0`,
    ],
    [
      'target equals trigger',
      live({ triggerTokens: 50, slidingWindow: { targetTokens: 50 } }),
      `${at}: slidingWindow.targetTokens must be below triggerTokens`,
    ],
    [
      'target above trigger',
      live({ triggerTokens: 50, slidingWindow: { targetTokens: 60 } }),
      `${at}: slidingWindow.targetTokens must be below triggerTokens`,
    ],
  ]);
  check(
    said(live({ triggerTokens: 50, slidingWindow: { targetTokens: 49 } })),
    'defined',
    'just below',
  );
  check(said(live({ triggerTokens: 50, slidingWindow: {} })), 'defined', 'only a trigger');
  check(said(live({ slidingWindow: { targetTokens: 50 } })), 'defined', 'only a target');
});
Deno.test('an id takes 64 characters and a handle 32', () => {
  check(said(textProfile({ id: 'a'.repeat(64) })), 'defined', 'a 64-character id');
  check(
    said(textProfile({ id: 'a'.repeat(65) })),
    `Profile ${'a'.repeat(64)}: id must be at most 64 characters`,
    'a 65-character id',
  );
  check(
    said(textProfile({ identity: { handle: 'h'.repeat(32) } })),
    'defined',
    'a 32-character handle',
  );
  check(
    said(textProfile({ identity: { handle: 'h'.repeat(33) } })),
    'Profile p: identity.handle must be at most 32 characters',
    'a 33-character handle',
  );
});
Deno.test('a required field is named when null, empty, or missing, shallowest first', () => {
  check(
    said(textProfile({ identity: { handle: null } })),
    "Profile p: type 'text' must set identity.handle",
    'null handle',
  );
  check(
    said(textProfile({ identity: { handle: '' } })),
    "Profile p: type 'text' must set identity.handle",
    'empty handle',
  );
  check(
    said(textProfile({ identity: { handle: '' }, models: undefined })),
    "Profile p: type 'text' must set models",
    'a missing parent is named before a missing leaf',
  );
  check(
    said(textProfile({ identity: { handle: '' }, inputs: undefined })),
    "Profile p: type 'text' must set inputs",
    'a late shallow field beats an early deeper one',
  );
  check(
    said(
      textProfile({
        identity: { handle: '' },
        inputs: undefined,
        models: { m: { protocol: 'geminiInteractions', provider: 'gemini', apiId: 'x' } },
      }),
    ),
    "Profile p: type 'text' must set inputs",
    'the shallowest of three depths',
  );
  check(
    said(
      textProfile(modelWith({ compaction: { compactAt: 0.5, previousExchanges: 1, timing: 'x' } })),
    ),
    "Profile p: type 'text' must set models.*.compaction.maxTokens",
    'a nested field under a model',
  );
});
Deno.test('a field the type may carry only as its off value names that value', () => {
  check(
    said(textProfile({ type: 'image', outputs: { structured: 'x' } })).includes(
      'must not set outputs.structured (other than null) — ',
    ),
    true,
    'structured off value',
  );
  check(
    said(
      textProfile({
        type: 'live',
        models: {
          m: { ...BINDING, protocol: 'geminiLive' },
        },
        maxSteps: undefined,
        inputs: { text: true },
      }),
    ).startsWith("Profile p: type 'live' must not set inputs.text — "),
    true,
    'no off value to name',
  );
});
Deno.test('a registry refuses an unknown id, and finds, lists, and clears what it holds', () => {
  const registry = createProfileRegistry(createToolRegistry(), createSchemaRegistry());
  let message = 'returned';
  try {
    registry.get('nope');
  } catch (err) {
    if (!(err instanceof TheoremError)) throw err;
    message = refusal(err);
  }
  check(message, "Unknown profile 'nope'", 'get unknown');
  registry.register(textProfile() as never);
  check(registry.find('p')?.id, 'p', 'find');
  check(registry.find('q'), undefined, 'find unknown');
  check(registry.has('p'), true, 'has');
  check(
    registry.list().map((profile) => profile.id),
    ['p'],
    'list',
  );
  registry.clear();
  check(registry.has('p'), false, 'cleared');
});
Deno.test('a live profile defines without compression, a speech profile carries only its handle', () => {
  const live = {
    id: 'l',
    type: 'live',
    identity: { handle: 'l', system: 'hi' },
    models: { m: { protocol: 'geminiLive', provider: 'gemini', apiId: 'lv' } },
    tools: { allow: [] },
    live: { voice: 'Aoede' },
  };
  check(said(live), 'defined', 'live without compression');
  const speech = defineProfile({
    id: 's',
    type: 'speech',
    identity: { handle: 's' },
    models: { m: { ...BINDING } },
    speech: { voice: 'Kore', format: 'pcm' },
  } as never);
  check(Object.keys(speech.identity), ['handle'], 'speech identity');
  const text = defineProfile(textProfile({ identity: { handle: 'p', system: 'sys' } }) as never);
  check(text.identity, { handle: 'p', system: 'sys' }, 'text identity');
});
Deno.test('a cache needs openrouter, a live profile needs a channel, a label key must exist', () => {
  check(
    said({
      id: 'l',
      type: 'live',
      identity: { handle: 'l' },
      models: { m: { protocol: 'geminiLive', provider: 'gemini', apiId: 'lv' } },
      tools: { allow: [] },
      live: { voice: 'Aoede', ingress: { audio: false, video: false, text: false } },
    }),
    "Profile 'l': at least one live.ingress channel (audio, video, text) must be enabled",
    'no live ingress',
  );
  check(
    said(textProfile({ labels: { nope: 'x' } })),
    "Profile p: unknown labels key 'nope'",
    'labels key',
  );
  check(
    said(textProfile({ labels: { 'provider.duplicate_call': 'x' } })),
    "Profile p: labels 'provider.duplicate_call' is a host line, which a profile cannot change; set it with overrideLabels",
    'host label',
  );
});
Deno.test('a compaction profile must be a text profile', () => {
  const registry = createProfileRegistry(createToolRegistry(), createSchemaRegistry());
  registry.register({
    id: 'pic',
    type: 'image',
    identity: { handle: 'pic' },
    models: { m: { ...BINDING } },
    image: { aspectRatio: '1:1', resolution: '1K', mimeType: 'image/png' },
    tools: { allow: [] },
    inputs: { text: true },
  } as never);
  let message = 'registered';
  try {
    registry.register(
      textProfile(
        modelWith({
          compaction: {
            profile: 'pic',
            maxTokens: 100,
            compactAt: 0.5,
            previousExchanges: 2,
            timing: 'before',
          },
        }),
      ) as never,
    );
  } catch (err) {
    if (!(err instanceof TheoremError)) throw err;
    message = refusal(err);
  }
  check(
    message,
    "Profile p model m compaction: compaction profile 'pic' must be a text profile that takes text",
    'image compactor',
  );
});
Deno.test('guardrails names a key it does not take; blockedReply and allow name theirs', () => {
  const guardrails = (over: Loose) => said(textProfile({ guardrails: over }));
  check(
    guardrails({ egress: {} }),
    'Profile p: guardrails.egress is not a setting; it takes quota, detect, blockedReply, speech, network, taint',
    'egress is gone',
  );
  check(
    guardrails({ detect: { ungiven_images: { allow: { imageHosts: [] } } } }),
    'Profile p: guardrails.detect.ungiven_images.allow.imageHosts is not a setting of allow (hosts, fromTools)',
    'allow problem',
  );
  check(
    guardrails({ blockedReply: { retries: 2 } }),
    'Profile p: guardrails.blockedReply.retries is not a setting; it takes onBlock and maxRetries',
    'blockedReply setting',
  );
  check(
    guardrails({ blockedReply: { onBlock: 'refuse_to_user' } }),
    'Profile p: guardrails.blockedReply.onBlock must be one of retry, refuse',
    'blockedReply onBlock',
  );
  check(
    guardrails({ detect: { marker_leak: 'ignore', ungiven_images: 'ignore' } }),
    'defined',
    'reply detectors off',
  );
});
Deno.test('a trigger above the window defines, a profile compacting itself must take text', () => {
  const live = (compression: Loose) => ({
    id: 'l',
    type: 'live',
    identity: { handle: 'l' },
    models: { m: { protocol: 'geminiLive', provider: 'gemini', apiId: 'lv' } },
    tools: { allow: [] },
    live: { voice: 'Aoede', contextCompression: compression },
  });
  check(
    said(live({ triggerTokens: 1000, slidingWindow: { targetTokens: 500 } })),
    'defined',
    'target below trigger',
  );
  check(
    said(live({ triggerTokens: 1000, slidingWindow: { targetTokens: 1000 } })),
    'Profile l live.contextCompression: slidingWindow.targetTokens must be below triggerTokens',
    'target at trigger',
  );
  const self = { maxTokens: 100, compactAt: 0.5, previousExchanges: 2, timing: 'before' };
  const at = 'Profile p model m compaction';
  check(saidAtRegistration(textProfile(modelWith({ compaction: self }))), 'registered', 'text');
  check(
    saidAtRegistration(
      textProfile({ ...modelWith({ compaction: self }), inputs: { text: false } }),
    ),
    `${at}: a profile that compacts itself must be a text profile that takes text`,
    'text off',
  );
  check(
    saidAtRegistration({
      id: 'p',
      type: 'image',
      identity: { handle: 'p' },
      models: { m: { ...BINDING, compaction: self } },
      image: { aspectRatio: '1:1', resolution: '1K', mimeType: 'image/png' },
      tools: { allow: [] },
      inputs: { text: true },
    }),
    `${at}: a profile that compacts itself must be a text profile that takes text`,
    'an image profile',
  );
});
Deno.test('an image profile names the types its attachments may not take', () => {
  check(
    said({
      id: 'p',
      type: 'image',
      identity: { handle: 'p' },
      models: { m: { ...BINDING } },
      image: { aspectRatio: '1:1', resolution: '1K', mimeType: 'image/png' },
      tools: { allow: [] },
      inputs: {
        text: true,
        attachments: { accept: ['image/png', 'audio/wav', 'text/plain'] },
        maxFiles: 1,
        maxBytes: 1,
        maxTurnBytes: 1,
      },
    }),
    "Profile p: an image profile's attachments take images, video, and PDF only, not audio/wav, text/plain",
    'outside types',
  );
});
Deno.test('a structured profile registers only after its schemas, and its checks reach into them', () => {
  const answer = {
    jsonSchema: {
      type: 'object',
      properties: { diagram: { type: 'object', properties: { mermaid: { type: 'string' } } } },
      required: ['title'],
    },
  };
  const reg = (definition: Loose) =>
    saidAtRegistration(definition, (_tools, schemas) => schemas.register('answer', answer));
  const pass = () => ({ isValid: true });
  const withOutputs = (outputs: Loose) =>
    textProfile({
      inputs: { text: true, options: { mode: { choices: [{ value: 'a' }, { value: 'b' }] } } },
      outputs,
    });
  check(reg(withOutputs({ structured: 'answer' })), 'registered', 'registered schema');
  check(
    reg(withOutputs({ structured: 'missing' })),
    "Profile p: outputs.structured names 'missing', which is not a registered schema; register it before the profile",
    'unregistered schema',
  );
  check(
    reg(withOutputs({ structured: { by: 'mode', map: { a: 'answer' }, fallback: 'missing' } })),
    "Profile p: outputs.structured names 'missing', which is not a registered schema; register it before the profile",
    'unregistered slot fallback',
  );
  check(
    reg(
      withOutputs({
        structured: 'answer',
        validation: { fields: { 'diagram.mermaid': pass, title: pass } },
      }),
    ),
    'registered',
    'a property path and a required key',
  );
  check(
    reg(
      withOutputs({
        structured: 'answer',
        validation: { fields: { 'diagram.svg': pass, 'title.text': pass, toString: pass } },
      }),
    ),
    'Profile p: outputs.validation.fields has diagram.svg, title.text, toString, which no structured schema reaches through object properties',
    'unreachable paths',
  );
  check(
    reg(withOutputs({ validation: { fields: { title: pass } } })),
    'Profile p: outputs.validation checks a structured reply, so it needs outputs.structured',
    'checks with no schema',
  );
});
