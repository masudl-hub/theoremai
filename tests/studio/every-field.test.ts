import { assertEquals } from '@std/assert';
import { z } from 'zod';
import {
  anthropicProvider,
  defineProfile,
  defineProvider,
  geminiProvider,
  openRouterProvider,
  PROFILE_FIELDS,
  registerProfile,
  registerStructured,
  registerTool,
  typesafeProvider,
} from '../../mod.ts';
import { compileDetect } from '../../src/guardrails/compile-egress.ts';
import { labelPlaceholders } from '../../src/guardrails/labels.ts';
import { catalogPathFor } from '../../src/kernel/schema.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import { newConversationKey } from '../../studio/conversation-key.ts';
import { PROFILE_LABEL_KEYS } from '../../studio/label-areas.ts';
import { connectionFields, kernelDefinitions } from '../../studio/providers.ts';
import { createStudioHandler, type StudioDescription } from '../../studio/server/handler.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';

/**
 * Profiles written as a project writes them, which between them set every profile field the
 * kernel has. They open in the studio as themselves: a field the studio does not hold, or holds
 * as something else, fails here by name. A new kernel field fails until a profile here sets it.
 */
const HOST = '127.0.0.1:4983';
registerFixtureProviders(defaultKernelScope);

/** Providers that between them set everything a provider on a kernel definition connects with. */
function registerEveryProvider() {
  defaultKernelScope.providers.register(anthropicProvider, {
    id: 'every-anthropic',
    connection: { baseUrl: 'https://anthropic.example/v1' },
  });
  defaultKernelScope.providers.register(openRouterProvider, {
    id: 'every-router',
    connection: {
      decisionUrl: 'https://decide.example/v1',
      baseUrl: 'https://router.example/v1',
      siteUrl: 'https://reading.example',
      siteName: 'Reading',
    },
    keySlot: 'slot_a',
    fallbackKeySlot: 'slot_b',
  });
  defaultKernelScope.providers.register(typesafeProvider, {
    id: 'every-typesafe',
    connection: { baseUrl: 'https://typesafe.example/v1' },
  });
  defaultKernelScope.providers.register(geminiProvider, {
    id: 'every-gemini',
    connection: { host: 'https://gemini.example' },
  });
}
registerEveryProvider();

type Json = Record<string, unknown>;
const isRecord = (value: unknown): value is Json =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What only code can say: the studio shows where each is set and leaves it to the file. */
const CODE = [
  'tools.t1Policy',
  'outputs.validation.fields.*',
  'outputs.validation.items.*.check',
  'outputs.validation.items.*.key',
  'guardrails.disclosure.enforce',
  'guardrails.detect.*.find',
  'models.*.compaction.trigger',
  'observability.onWriteError',
];

const catalog = Object.keys(PROFILE_FIELDS);
const leaves = catalog.filter((path) => !catalog.some((child) => child.startsWith(`${path}.`)));

/** A `detect` block that sets every field the catalog has under it. */
function everyDetectField(): Json {
  const detect: Json = {};
  const set = (keys: string[], value: unknown) => {
    let at = detect;
    for (const key of keys.slice(0, -1)) {
      at[key] ??= {};
      at = at[key] as Json;
    }
    at[keys[keys.length - 1]] = value;
  };
  for (const path of leaves) {
    const keys = path.split('.').slice(2);
    if (
      !path.startsWith('guardrails.detect.') ||
      keys.includes('compiled') ||
      keys.includes('find')
    )
      continue;
    const named = keys.map((key, index) => (index === 0 && key === '*' ? 'house.rule' : key));
    const [, field, inner] = named;
    if (field === 'patterns') {
      set(
        [named[0], 'patterns'],
        [
          { name: 'ticket', pattern: 'T-\\d+', flags: 'i' },
          { name: 'word', words: ['ticket'] },
        ],
      );
    } else if (field === 'at' || field === 'action') set(named, 'flag');
    else if (field === 'theorem') set(named, true);
    else if (field === 'contentOf') set(named, { except: ['draw_note'] });
    else if (field === 'allow') set(named, inner === 'fromTools' ? true : ['example.com']);
    else set(named, 'A ticket number');
  }
  return detect;
}

const NOTE = {
  type: 'object',
  properties: { notes: { type: 'array', items: { type: 'string' } } },
  required: ['notes'],
};
registerStructured('every.note', { jsonSchema: NOTE });
registerTool({
  type: 'http',
  name: 'every_fetch',
  description: 'Fetches a page.',
  method: 'GET',
  endpoint: 'https://example.com/page',
  maxResponseBytes: 1_000_000,
  input: z.object({}),
  output: z.object({ page: z.string() }),
  access: 'read-only',
  category: 'studio',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
});

registerTool({
  type: 'function',
  name: 'every_load',
  description: 'Loads more tools.',
  access: 'read-only',
  category: 'studio',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.object({}),
  output: z.object({}),
  handler: () => ({}),
});

registerTool({
  type: 'builtin',
  name: 'googleSearch',
  description: 'Searches the web.',
  category: 'studio',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T2',
  permission: 'auto',
} as never);

const observability = {
  writeTo: 'traces',
  sampleRate: 0.5,
  include: {
    upstreamLog: false,
    outboundWire: true,
    evidenceRaw: true,
    usage: false,
    guardrailDecisions: false,
    guardrailMatchPreview: true,
  },
  resource: { team: 'desk' },
  scrub: { sensitive: false, injection: false, canary: false },
  retainForDays: 7,
  rotateAfterMiB: 8,
};

const PROFILES = [
  // The profile the writer's history is compacted with.
  defineProfile({
    type: 'text',
    id: 'every-compactor',
    identity: { handle: 'compactor' },
    models: {
      main: { protocol: 'geminiInteractions', provider: 'gemini', apiId: 'gemini-3.5-flash' },
    },
    defaultModel: 'main',
    inputs: {},
    tools: { allow: [] },
  } as never),
  // why: Only a profile that limits message length reaches inputs.maxTextChars.
  defineProfile({
    type: 'text',
    id: 'every-limited',
    identity: { handle: 'limited' },
    models: {
      main: { protocol: 'geminiInteractions', provider: 'gemini', apiId: 'gemini-3.5-flash' },
    },
    defaultModel: 'main',
    inputs: { maxTextChars: 4000 },
    tools: { allow: [] },
  }),
  // Every message a profile can word, on a profile that turns on nothing a message belongs to.
  defineProfile({
    type: 'text',
    id: 'every-label',
    identity: { handle: 'worded' },
    models: {
      main: { protocol: 'geminiInteractions', provider: 'gemini', apiId: 'gemini-3.5-flash' },
    },
    defaultModel: 'main',
    inputs: {},
    tools: { allow: [] },
    labels: Object.fromEntries(
      PROFILE_LABEL_KEYS.map((key) => [
        key,
        `Worded for ${key}. ${labelPlaceholders(key)
          .map((name) => `{${name}}`)
          .join(' ')}`.trim(),
      ]),
    ),
  } as never),
  defineProfile({
    type: 'text',
    id: 'every-text',
    identity: {
      handle: 'writer',
      options: {
        plan: {
          label: 'Plan',
          choices: [{ value: 'free', description: 'No cost.' }, { value: 'paid' }],
        },
      },
      system: [['You write.', { private: 'House rules.' }]],
    },
    models: {
      main: {
        protocol: 'geminiInteractions',
        provider: 'gemini',
        apiId: 'gemini-3.5-flash',
        keySlot: 'slot_a',
        fallbackKeySlot: 'slot_b',
        options: { store: true, persistViaInteractionId: true },
        efforts: { quick: 'low', deep: 'high' },
        defaultEffort: 'quick',
        allowEffortSelect: true,
        summaries: true,
        maxOutputTokens: 2048,
        temperature: 0.4,
        builtInTools: ['googleSearch'],
        limits: {
          operationTimeoutMs: 60_000,
          connectTimeoutMs: 5000,
          liveStepTimeoutMs: 30_000,
          maxWireRecordBytes: 1_000_000,
          maxWireResponseBytes: 8_000_000,
          maxEventBytes: 500_000,
          maxStepBytes: 4_000_000,
          maxStepEvents: 10_000,
          maxPendingToolCalls: 16,
        },
        compaction: {
          maxTokens: 100_000,
          compactAt: 0.8,
          previousExchanges: 2,
          profile: 'every-compactor',
          timing: 'after',
          meter: 'input',
          writer: 'compactor',
        },
      },
      cached: {
        protocol: 'openRouterOpenAi',
        provider: 'openrouter',
        apiId: 'anthropic/claude-sonnet-4.5',
        options: { cache: { mode: 'system', ttl: '1h' } },
      },
      second: { protocol: 'openAi', provider: 'local', apiId: 'local-model' },
    },
    defaultModel: 'main',
    allowModelSelect: true,
    maxSteps: 12,
    providerContinuation: { history: 'provider' },
    tools: {
      allow: ['every_fetch', 'every_load'],
      t2Loader: 'every_load',
      parallel: true,
      showData: false,
      loopGuard: { sameCall: true, toolFailures: 3 },
    },
    inputs: {
      text: false,
      attachments: { accept: ['image/png'], anotherDevice: true },
      voice: { accept: ['audio/wav'] },
      maxFiles: 3,
      maxBytes: 1_000_000,
      maxTurnBytes: 2_000_000,
      limitsByMime: { 'image/png': 500_000 },
      options: {
        role: { choices: [{ value: 'admin' }, { value: 'guest' }] },
        tone: {
          label: 'Tone',
          choices: [{ value: 'plain', description: 'Short words.' }, { value: 'warm' }],
        },
      },
      context: { from: ['client', 'server'], maxChars: 4000 },
    },
    outputs: {
      structured: 'every.note',
      validation: {
        maxRetries: 2,
        items: { notes: { check: () => ({ ok: true }), onFail: 'fix' } },
      },
      streaming: { mode: 'buffered', streamThoughts: false },
    },
    turnBehaviour: {
      resumption: {
        allowContinue: ['length'],
        autoContinue: ['stream_incomplete'],
        maxContinues: 2,
        partialReply: 'continue',
      },
      allowSteering: false,
      atStepLimit: 'answer',
    },
    guardrails: {
      quota: { perDay: 100 },
      detect: compileDetect(everyDetectField() as never),
      blockedReply: { onBlock: 'refuse', maxRetries: 2 },
      network: {
        allowPrivateNetworks: true,
        allowedHosts: ['example.com'],
        allowedSchemes: ['https'],
      },
      taint: {
        afterRemoteRead: { write: 'confirm', destructive: 'block' },
        remoteDestination: 'confirm',
      },
    },
    labels: { 'repair.default_guidance': 'Return the notes as JSON.' },
    observability,
  } as never),
  defineProfile({
    type: 'image',
    id: 'every-image',
    identity: { handle: 'painter', system: 'You paint.' },
    models: {
      main: {
        protocol: 'geminiInteractions',
        provider: 'gemini',
        apiId: 'gemini-3.1-flash-lite-image',
      },
    },
    defaultModel: 'main',
    tools: { allow: [] },
    inputs: {},
    image: {
      aspectRatio: '16:9',
      resolution: '2K',
      mimeType: 'image/png',
      quality: 'high',
      background: 'transparent',
      n: 2,
      seed: 7,
      outputCompression: 80,
      references: [
        { mimeType: 'image/png', uri: 'https://example.com/style.png', name: 'style.png' },
      ],
      includeText: true,
    },
  } as never),
  defineProfile({
    type: 'speech',
    id: 'every-speech',
    identity: { handle: 'reader' },
    models: {
      main: {
        protocol: 'geminiInteractions',
        provider: 'gemini',
        apiId: 'gemini-3.1-flash-tts-preview',
      },
    },
    defaultModel: 'main',
    speech: { voice: 'Kore', style: 'Warm and unhurried.', speed: 1.1, format: 'pcm' },
  } as never),
  defineProfile({
    type: 'live',
    id: 'every-live',
    identity: { handle: 'caller', system: 'You take calls.' },
    models: {
      main: { protocol: 'geminiLive', provider: 'gemini', apiId: 'gemini-3.1-flash-live-preview' },
    },
    defaultModel: 'main',
    tools: { allow: [] },
    live: {
      ingress: { audio: false, video: false, text: true },
      voice: 'Aoede',
      vad: {
        activityHandling: 'NO_INTERRUPTION',
        startSensitivity: 'START_SENSITIVITY_LOW',
        endSensitivity: 'END_SENSITIVITY_HIGH',
        prefixPaddingMs: 200,
        silenceDurationMs: 800,
      },
      sessionResumption: true,
      greeting: 'Hello, how can I help?',
      resumed: { prompt: 'Welcome back.', afterMs: 60_000 },
      contextCompression: { triggerTokens: 100_000, slidingWindow: { targetTokens: 40_000 } },
      transcription: { input: true, output: true },
    },
    guardrails: { speech: 'as_it_arrives' },
  } as never),
  defineProfile({
    type: 'decision',
    id: 'every-decision',
    identity: { handle: 'judge' },
    models: {
      main: {
        protocol: 'systemOne',
        provider: 'typesafe',
        apiId: 'jev-latest',
        timeoutMs: 1000,
        limits: { operationTimeoutMs: 2000 },
      },
    },
    inputs: { state: 'json', maxStateBytes: 1000 },
    decision: { contract: 'every.v1' },
  } as never),
  defineProfile({
    type: 'host',
    id: 'every-host',
    tools: { allow: ['every_fetch'], parallel: true },
  }),
];
for (const profile of PROFILES) registerProfile(profile);

/** The catalog path of every setting a profile sets. A list of records is read through. */
function settingsOf(value: unknown, keys: string[] = [], found = new Set<string>()): Set<string> {
  if (Array.isArray(value) && value.some(isRecord))
    for (const item of value) settingsOf(item, [...keys, '*'], found);
  else if (isRecord(value)) {
    // A detector of the project's own has a dot in its key, and the catalog holds it as `*`.
    for (const [key, inner] of Object.entries(value))
      settingsOf(inner, [...keys, key.includes('.') ? '*' : key], found);
  } else found.add(catalogPathFor(keys));
  return found;
}

const matches = (pattern: string, path: string) => {
  const [held, keys] = [pattern.split('.'), path.split('.')];
  return held.length === keys.length && held.every((key, at) => key === '*' || key === keys[at]);
};

Deno.test('the profiles here set every profile field the kernel has, but for what only code says', () => {
  const set = new Set(PROFILES.flatMap((profile) => [...settingsOf(profile)]));
  const covered = (leaf: string) =>
    [...set].some((path) => path === leaf || matches(leaf, path) || path.startsWith(`${leaf}.`));
  const missing = leaves.filter(
    (leaf) => !covered(leaf) && !CODE.includes(leaf) && !leaf.endsWith('.compiled'),
  );
  assertEquals(missing, []);
});

Deno.test('every field opens in the studio as the project wrote it', async () => {
  const handler = createStudioHandler({
    conversationKey: newConversationKey(),
    project: 'every',
    pageOrigins: [],
    listenHost: HOST,
  });
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  const { differences, unheld }: StudioDescription = await (await handler(request)).json();
  assertEquals(unheld, undefined);
  assertEquals(differences, undefined);
});

async function described(): Promise<StudioDescription> {
  const handler = createStudioHandler({
    conversationKey: newConversationKey(),
    project: 'every',
    pageOrigins: [],
    listenHost: HOST,
  });
  const request = new Request(`http://${HOST}/api/studio`, { headers: { host: HOST } });
  return (await handler(request)).json();
}

Deno.test('the providers here set everything a kernel definition connects with', () => {
  const registered = defaultKernelScope.providers.list();
  const missing = kernelDefinitions().flatMap((definition) =>
    (connectionFields(definition) ?? [])
      .filter(
        (field) =>
          !registered.some(
            (provider) =>
              provider.definition.id === definition &&
              field.name in (provider.connection as Record<string, unknown>),
          ),
      )
      .map((field) => `${definition}.${field.name}`),
  );
  assertEquals(missing, []);
});

Deno.test('a provider the studio cannot hold whole is named with what it shows differently', async () => {
  // A project's own definition under a kernel definition's id, connecting with what is not text.
  // The scope keeps no way to take a provider out, so this test is the file's last.
  defaultKernelScope.providers.register(
    defineProvider({
      ...typesafeProvider,
      connection: z.strictObject({ retries: z.number() }),
      serves: () => typesafeProvider.serves({}),
    }),
    { id: 'wrapped', connection: { retries: 3 } },
  );
  const { differences } = await described();
  assertEquals(differences, [
    { kind: 'provider', of: 'wrapped', settings: ['connection.retries'] },
  ]);
});
