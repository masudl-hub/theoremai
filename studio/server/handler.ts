/**
 * The studio's local server: a project's registered profiles and tools, as the
 * studio's workspace, and each profile served to run.
 *
 * The page is the studio. It reads its workspace from `GET <base>` and runs
 * the open profile at `<base>/profiles/<id>`, so a run is the project's own
 * code, not the page's draft.
 *
 * It reads and runs. Writing an edit back to the project is the server's
 * (`serve.ts`), which starts this in a process of its own and starts it again
 * after a Save, so a run is always the code on disk.
 *
 * @module
 */

import {
  checkKey,
  type DecisionAsset,
  type DecisionQuestion,
  defineProfile,
  getStructured,
  type KeyCheck,
  listProfiles,
  listProviders,
  listTools,
  type Profile,
  type ProviderHostOptions,
  type RegisteredProvider,
  type TurnWiring,
} from '@theoremjs/agents';
import { compileDetect } from '@theoremjs/agents/guardrails/compile';
import {
  createProviderRegistry,
  declaredInputSchema,
  jsonSchemaFromZod,
  toolAccessCeiling,
} from '@theoremjs/agents/kernel';
import type { TheoremRewound } from '@theoremjs/web/client';
import {
  createMemoryNotifier,
  createSealedConversationStore,
  createTheoremDecisionHandler,
  createTheoremEmbeddingHandler,
  createTheoremHandler,
  createTheoremHostHandler,
  type DecisionQuestionsBuilder,
  isQuestionsBuilder,
  readBody,
  startConversation,
  type TheoremConversationStore,
  type TheoremHandlerOptions,
  type TheoremSessionStore,
  theoremStartRequestSchema,
} from '@theoremjs/web/server';
import { differingSettings } from '../agreement.ts';
import { compileWorkspace } from '../compile-workspace.ts';
import type { StudioConversation, StudioConversations } from '../conversation.ts';
import { createBlankDraft, type StudioDraft, type ToolSpecDraft } from '../draft.ts';
import { FORWARD_HEADERS, FORWARD_STATUS } from '../forwarded-fetch.ts';
import { shownConnection, withoutCredentials } from '../held-credentials.ts';
import { ON_OWN_KEYS } from '../lent-keys.ts';
import {
  ACTING_AS_HEADER,
  actingAsSession,
  peopleFault,
  peopleOffer,
  readActingAs,
  readPerson,
  readPlace,
  type StudioActingAs,
  type StudioPeople,
  type StudioPeopleOffer,
} from '../people.ts';
import { STUDIO_TRACE_DESTINATION } from '../policy.ts';
import {
  kernelDefinition,
  modelSlots,
  registerStudioProvider,
  type StudioProvider,
} from '../providers.ts';
import { readStudioSource } from '../read-source.ts';
import { STUDIO_READER } from '../reader.ts';
import type { ToolRegistration } from '../registrations.ts';
import {
  STUDIO_BACKGROUND,
  STUDIO_OPERATION_RETENTION_MS,
  withPatterns,
} from '../runtime-scope.ts';
import { studioSource } from '../source.ts';
import { createStudioDraftHandler, STUDIO_BASE } from './draft-handler.ts';
import { errorJson } from './draft-replies.ts';
import { createStudioLiveHandler, type StudioUpgrade } from './live.ts';

export { STUDIO_BASE } from './draft-handler.ts';

import {
  addAgent,
  agentNodeId,
  createBlankWorkspace,
  type StudioWorkspace,
  workspaceFromDraft,
} from '../workspace.ts';
import { tracedToPage, withJsonTraces, withRunTraces } from './run-traces.ts';
import type { ProjectOrigins, ProviderPlace, SharedSetting, Unregistered } from './save-wire.ts';

/** A profile the page could not show or run, and why. */
export type StudioProblem = { profile: string; message: string };

/** A model that cannot run as the project's files set it, and why. Its agent still opens and runs. */
export type StudioModelProblem = { profile: string; model: string; message: string };

/** A profile or provider the studio shows differently from the project, and each setting it differs in, by path. */
export type StudioDifference = { kind: 'profile' | 'provider'; of: string; settings: string[] };

/** What the page opens. */
export type StudioDescription = {
  project: string;
  /** The project as the studio holds one: an agent per profile, and the tools they share. */
  workspace: StudioWorkspace;
  problems: StudioProblem[];
  /** The models that cannot run as the files set them. None when every one can. */
  modelProblems?: StudioModelProblem[];
  /** Where what the studio shows is not what the project registered. None when they agree. */
  differences?: StudioDifference[];
  /** Why the project does not compile as the studio opened it, when it does not. */
  unheld?: string[];
  /** The settings several profiles share. The studio command reads them from the project's files. */
  shared?: SharedSetting[];
  /** The settings the project's files set in code, which the studio shows and does not change. */
  origins?: ProjectOrigins;
  /** The profiles and tools the files define that the project did not register. */
  unregistered?: Unregistered[];
  /** Where the files define each provider the project registered. */
  providerPlaces?: ProviderPlace[];
  /** What the project printed when its files stopped loading. The page then shows the last load that did. */
  unloaded?: string;
  /** The editor the studio command opens files in when the page names none, by its command. */
  editor?: string;
  /** The setup file the studio command was started on, from the folder it ran in. */
  setup?: string;
  /** The places and people the setup file offers a run to act as. None: every run acts as no one. */
  people?: StudioPeopleOffer;
  /** Why the people the setup file exports cannot be offered, when they cannot. */
  peopleProblem?: string;
};

export type StudioHandlerOptions = {
  /** The project's name, shown at the top of the page. */
  project: string;
  /** The origins whose page may call the server. Any other origin is refused. */
  pageOrigins: readonly string[];
  /** The `host:port` the server listens on. A request that names another host is refused. */
  listenHost: string;
  /**
   * Opaque application context for tool handlers (`ctx.host`): a database client, and the person
   * the builder picked, in the place they picked. `undefined` is no one. A promise is awaited
   * before the run starts.
   */
  host?: (request: Request, actingAs: StudioActingAs | undefined) => unknown;
  /** The places and people a run may act as. Without them every run acts as no one. */
  people?: StudioPeople;
  /** How the project's registered providers find their keys. Default: as the project registered them. */
  provider?: ProviderHostOptions;
  /** The application's own turn, from the one a chat builds: its entry's `theorem.prepare`. */
  prepare?: TurnWiring['prepare'];
  /** Who tells a chat's model that a background call ended: its entry's `theorem.lateResultsDecider`. */
  lateResultsDecider?: TurnWiring['lateResultsDecider'];
  /**
   * The agents whose chats run on the application's own conversation core, as its setup file's
   * `conversation` names them. An agent it names runs on that core and nothing of the studio's
   * own: not `prepare`, `lateResultsDecider`, the studio's conversation store or its background
   * service. Unset, every chat keeps the studio's own conversation.
   */
  conversation?: StudioConversations;
  /** What each decision profile asks, by the profile's id: the questions the application passes when it decides. */
  questions?: ProjectQuestions;
  /** The pictures each decision profile sends, by the profile's id: the images the application passes when it decides. */
  images?: ProjectImages;
  /** How the server takes a socket, which a voice call needs. Without it a live profile is not run. */
  upgrade?: StudioUpgrade;
  /**
   * The key the chats' conversations are sealed with. `serve.ts` makes one per
   * studio run and hands it to every load, so a chat outlives a Save or an edit.
   */
  conversationKey: string;
  /** Where a profile's sessions live, when they must outlive this handler. Unset, in its memory. */
  sessionStore?: (profileId: string) => TheoremSessionStore;
};

/**
 * A project's decision questions: for each decision profile's id, its questions by their ids, or
 * a builder that makes them for each decision.
 */
export type ProjectQuestions = Record<
  string,
  Record<string, DecisionQuestion> | DecisionQuestionsBuilder<unknown>
>;

/** A project's decision pictures: for each decision profile's id, its images by reference. */
export type ProjectImages = Record<string, Record<string, DecisionAsset>>;

type Serve = (request: Request) => Promise<Response>;

/** The registered tools as the studio's printer takes them: their fields and JSON schemas. */
function registeredTools(): ToolRegistration[] {
  return (
    listTools()
      // A provider's built-in tool is a model's setting, not a tool the project registers.
      .filter((tool) => tool.type !== 'builtin')
      .map((tool) => {
        // The input as the project declared it: the kernel adds `after` again when the studio registers it.
        // An access picked per call shows as its ceiling, what a reader with no call in view takes:
        // the function that picks is the file's, set in code there, and an edit keeps it.
        // An agent tool's host fields are schemas, sent as JSON Schema like its input.
        const fields: Record<string, unknown> = {
          ...tool,
          access: toolAccessCeiling(tool),
          inputSchema: declaredInputSchema(tool),
          ...(tool.type === 'agent' && tool.hostFields
            ? {
                hostFields: Object.fromEntries(
                  Object.entries(tool.hostFields).map(([field, schema]) => [
                    field,
                    jsonSchemaFromZod(schema, 'input'),
                  ]),
                ),
              }
            : {}),
        };
        for (const own of ['handler', 'input', 'output']) delete fields[own];
        // What the file writes as code (a hook before the call, its sources) is left to the file.
        // A credential in its URL or headers stays in this load: the page gets a mask.
        return withoutCredentials(plainSetting(fields) as ToolRegistration);
      })
  );
}

type ProfileRead =
  | { ok: true; draft: StudioDraft; registered: ToolSpecDraft[] }
  | { ok: false; message: string };

/** A setting with what only code can say taken out, or nothing when it is code itself. */
function plainSetting(value: unknown): unknown {
  if (typeof value === 'function') return undefined;
  if (Array.isArray(value)) return value.map(plainSetting).filter((item) => item !== undefined);
  if (!isRecord(value)) return value;
  const kept = Object.entries(value)
    .map(([key, item]) => [key, plainSetting(item)] as const)
    .filter(([, item]) => item !== undefined);
  // A setting that was all code is left out whole, not shown as an empty one.
  return kept.length || !Object.keys(value).length ? Object.fromEntries(kept) : undefined;
}

/**
 * A profile as the studio can print it. What a file writes as code (a validator, a trigger, a
 * trace sink of its own) cannot be shown as a setting, so it is left to the file: the editor
 * says where it is set, Save does not touch it, and a run is still the profile as registered.
 */
export function printableProfile<P extends Profile>(profile: P): P {
  const { observability } = profile;
  // A sink of the project's own still records, so the studio shows the profile as one that does.
  const recording = isRecord(observability?.writeTo)
    ? { ...profile, observability: { ...observability, writeTo: STUDIO_TRACE_DESTINATION } }
    : profile;
  return plainSetting(recording) as P;
}

const registeredShape = (id: string) => ({
  id,
  spec: { jsonSchema: getStructured(id).jsonSchema },
});

/**
 * The schemas a profile's replies take, as registered: its one schema, or the fallback beside the
 * shapes a slot picks. None when the profile names one nothing registers.
 */
function replySchema(profile: Profile) {
  const written = 'outputs' in profile ? profile.outputs?.structured : undefined;
  if (!written) return undefined;
  try {
    if (typeof written === 'string') return registeredShape(written);
    const picked = new Set(Object.values(written.map));
    picked.delete(written.fallback);
    return { ...registeredShape(written.fallback), also: [...picked].map(registeredShape) };
  } catch {
    return undefined;
  }
}

/** Whether `provider` is registered from one of the kernel's own definitions, whose connection the page edits. */
function onKernelDefinition(provider: RegisteredProvider): boolean {
  return kernelDefinition(provider.definition.id) !== undefined;
}

/**
 * The project's providers as the page gets them: the definition each is registered from, its key
 * slots, and what it connects with when its definition is the kernel's. What a project's own
 * definition connects with is its own to say, so it stays here.
 */
function registeredProviders(): StudioProvider[] {
  return listProviders().map((provider) => {
    const connection = onKernelDefinition(provider)
      ? shownConnection(provider.connection)
      : undefined;
    return {
      id: provider.id,
      definition: provider.definition.id,
      ...(connection ? { connection } : {}),
      ...(provider.keySlot ? { keySlot: provider.keySlot } : {}),
      ...(provider.fallbackKeySlot ? { fallbackKeySlot: provider.fallbackKeySlot } : {}),
    };
  });
}

/** One registered profile as the draft the editor shows, read from the source the studio prints for it. */
function readProfile(
  profile: Profile,
  tools: readonly ToolRegistration[],
  questions: Record<string, DecisionQuestion> | undefined,
  images: Record<string, DecisionAsset> | undefined,
  built = false,
): ProfileRead {
  try {
    const structured = replySchema(profile);
    const source = studioSource({
      ...(questions ? { questions } : {}),
      ...(images ? { images } : {}),
      agentId: profile.id,
      profile: printableProfile(profile) as Parameters<typeof studioSource>[0]['profile'],
      customTools: [...tools],
      providers: registeredProviders(),
      ...(structured ? { structured } : {}),
    });
    const read = readStudioSource(source, createBlankDraft());
    if (!read.ok)
      return { ok: false, message: read.errors.map((error) => error.message).join(' ') };
    const draft = built
      ? { ...read.draft, decision: { ...read.draft.decision, questionsBuilt: true as const } }
      : read.draft;
    return { ok: true, draft, registered: read.registered };
  } catch (error) {
    return { ok: false, message: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Each opened profile that is not the one the project registered: what the workspace compiles to
 * for it, beside the registered profile. A workspace that does not compile holds something the
 * kernel took and the studio does not: that is said whole, in the studio's own words.
 */
function disagreements(workspace: StudioWorkspace): {
  differences: StudioDifference[];
  unheld: string[];
} {
  const compiled = compileWorkspace(workspace, ON_OWN_KEYS);
  if (!compiled.ok)
    return { differences: [], unheld: compiled.issues.map((issue) => issue.message) };
  const registered = new Map(listProfiles().map((profile) => [profile.id as string, profile]));
  const differences = compiled.agents.flatMap((agent): StudioDifference[] => {
    const profile = registered.get(agent.agentId);
    if (!profile) return [];
    const shown = plainSetting(defineProfile(withPatterns(agent.profile, compileDetect)));
    const settings = differingSettings(plainSetting(printableProfile(profile)), shown);
    return settings.length ? [{ kind: 'profile', of: agent.agentId, settings }] : [];
  });
  return { differences: [...differences, ...providerDifferences(workspace)], unheld: [] };
}

/**
 * Each opened provider that is not the one the project registered: the provider the kernel registers
 * from what the studio holds, beside the registered one. What a project's own definition connects
 * with stays with the project, so only its definition and its slots are compared.
 */
function providerDifferences(workspace: StudioWorkspace): StudioDifference[] {
  const registered = new Map(listProviders().map((provider) => [provider.id, provider]));
  const read = (provider: RegisteredProvider, connects: boolean) =>
    plainSetting({
      definition: provider.definition.id,
      ...(connects ? { connection: provider.connection } : {}),
      keySlot: provider.keySlot,
      fallbackKeySlot: provider.fallbackKeySlot,
    });
  return workspace.providers.flatMap((provider): StudioDifference[] => {
    const held = registered.get(provider.id);
    if (!held) return [];
    const kernel = kernelDefinition(provider.definition);
    const definition =
      kernel ?? (held.definition.id === provider.definition ? held.definition : undefined);
    if (!definition) return [{ kind: 'provider', of: provider.id, settings: ['definition'] }];
    let shown: RegisteredProvider;
    try {
      shown = kernel
        ? registerStudioProvider(createProviderRegistry(), provider, kernel)
        : createProviderRegistry().register(definition, {
            id: provider.id,
            connection: held.connection,
            ...(provider.keySlot ? { keySlot: provider.keySlot } : {}),
            ...(provider.fallbackKeySlot ? { fallbackKeySlot: provider.fallbackKeySlot } : {}),
          });
    } catch {
      // The kernel took a connection the studio cannot register again: all of it is shown differently.
      return [{ kind: 'provider', of: provider.id, settings: ['connection'] }];
    }
    const settings = differingSettings(
      read(held, kernel !== undefined),
      read(shown, kernel !== undefined),
    );
    return settings.length ? [{ kind: 'provider', of: provider.id, settings }] : [];
  });
}

/** The agent that writes each model's summaries, by the model's name, where a profile names one. */
function compactors(profile: Profile): Record<string, string> {
  const models = 'models' in profile && isRecord(profile.models) ? profile.models : {};
  return Object.fromEntries(
    Object.entries(models).flatMap(([name, model]) => {
      const writer =
        isRecord(model) && isRecord(model.compaction) ? model.compaction.profile : undefined;
      return typeof writer === 'string' ? [[name, writer] as const] : [];
    }),
  );
}

/** The tools of `registered` the workspace does not hold yet, by name. */
function unlisted(workspace: StudioWorkspace, registered: ToolSpecDraft[]): ToolSpecDraft[] {
  const held = new Set(workspace.toolSpecs.map((tool) => tool.toolName));
  return registered.filter((tool) => !held.has(tool.toolName));
}

/** The registered profiles and tools, as the workspace the studio opens. */
function describeStudio(
  project: string,
  questions: ProjectQuestions,
  images: ProjectImages,
): StudioDescription {
  const tools = registeredTools();
  const problems: StudioProblem[] = [];
  const modelProblems: StudioModelProblem[] = [];
  let workspace: StudioWorkspace | undefined;
  let library: ToolSpecDraft[] = [];
  for (const profile of listProfiles()) {
    const asked = questions[profile.id];
    // A decision the studio cannot ask is left out, with why: a draft with no questions would not compile.
    const fault = profile.type === 'decision' ? questionsFault(profile.id, asked) : undefined;
    if (fault) {
      problems.push({ profile: profile.id, message: fault });
      continue;
    }
    const built = isQuestionsBuilder(asked);
    const read = readProfile(profile, tools, built ? undefined : asked, images[profile.id], built);
    if (!read.ok) {
      problems.push({ profile: profile.id, message: read.message });
      continue;
    }
    workspace = workspace ? addAgent(workspace, read.draft) : workspaceFromDraft(read.draft);
    library = read.registered;
  }
  const opened = workspace ?? createBlankWorkspace();
  // A tool no profile allows is still the project's: it joins the library.
  const extra = unlisted(opened, library);
  const first = opened.agents[0];
  // A tool that runs an agent names it by id. Each profile is read alone, so the agent is found once all are.
  const runs = new Map(
    tools.flatMap((tool) => (tool.type === 'agent' ? [[tool.name, tool.profile] as const] : [])),
  );
  const linked = (tool: ToolSpecDraft): ToolSpecDraft => {
    const id = tool.toolType === 'agent' && !tool.agentKey ? runs.get(tool.toolName) : undefined;
    const agentKey = id && opened.agents.find((agent) => agent.identity.agentId === id)?.key;
    return agentKey ? { ...tool, agentKey } : tool;
  };
  const toolSpecs = [...opened.toolSpecs, ...extra].map(linked);
  // A model's summaries are written by an agent it names by id, found the same way.
  const writers = new Map(
    listProfiles().map((profile) => [profile.id as string, compactors(profile)]),
  );
  const agents = opened.agents.map((agent) => {
    const named = writers.get(agent.identity.agentId);
    const modelBindings = agent.modelBindings.map((binding) => {
      const id = binding.compactWith ? undefined : named?.[binding.modelId];
      if (!id) return binding;
      const key = opened.agents.find((each) => each.identity.agentId === id)?.key;
      // A blank writer is the agent itself, so a writer this project does not open is said, not dropped.
      if (!key) {
        modelProblems.push({
          profile: agent.identity.agentId,
          model: binding.modelId,
          message: `It has '${id}' write its summaries, and this project registers no agent '${id}'.`,
        });
        return binding;
      }
      return { ...binding, compactWith: key };
    });
    return modelBindings.some((binding, index) => binding !== agent.modelBindings[index])
      ? { ...agent, modelBindings }
      : agent;
  });
  // The project's own providers are the ones a model here can name.
  const registered = registeredProviders();
  const providers = registered.length > 0 ? registered : opened.providers;
  const whole: StudioWorkspace = {
    ...opened,
    providers,
    agents,
    toolSpecs,
    // What opened is what the files hold: nothing here is a change yet.
    starts: {
      ...opened.starts,
      agents: Object.fromEntries(agents.map((agent) => [agent.key, agent])),
      tools: Object.fromEntries(toolSpecs.map((tool) => [tool.key, tool])),
      providers: Object.fromEntries(providers.map((provider) => [provider.id, provider])),
    },
    ...(first ? { selected: agentNodeId(first.key), chatWith: first.key } : {}),
  };
  const { differences, unheld } = disagreements(whole);
  return {
    project,
    workspace: whole,
    problems,
    ...(modelProblems.length ? { modelProblems } : {}),
    ...(differences.length ? { differences } : {}),
    ...(unheld.length ? { unheld } : {}),
  };
}

export function json(status: number, body: unknown, headers: HeadersInit): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8', ...headers },
  });
}

/**
 * Whether a request comes from somewhere other than the studio's own page.
 * A page on another site can reach 127.0.0.1 through the builder's browser: the
 * origin check stops its requests, and the host check stops a name it pointed at
 * this machine. A browser's request that names no page at all (an image or a script tag, an
 * address typed in) is refused too: the studio's page always names itself.
 */
export function isForeign(
  request: Request,
  options: Pick<StudioHandlerOptions, 'listenHost' | 'pageOrigins'>,
): boolean {
  if (request.headers.get('host') !== options.listenHost) return true;
  const origin = request.headers.get('origin');
  // Only a browser says where a request was fetched from; the studio's command and server say nothing.
  if (origin === null) return request.headers.has('sec-fetch-site');
  return !options.pageOrigins.includes(origin);
}

/** What the application answered when it was asked for people and could not say. */
function applicationFailed(error: unknown, cors: Record<string, string>): Response {
  // why: only an Error's own message reaches the page, never whatever else was thrown, which may carry a stack.
  const message = error instanceof Error ? error.message : 'The application did not say why.'; // labels-exempt: builder diagnostic
  return json(502, { message }, cors);
}

/** `GET <base>/people?place=<id>`: the people the application offers in a place. */
async function existingPeople(
  people: StudioPeople | undefined,
  request: Request,
  cors: Record<string, string>,
): Promise<Response> {
  if (!people?.existing) return json(404, {}, cors);
  const read = readPlace(new URL(request.url).searchParams.get('place'), people.places);
  if (!read.ok) return json(400, { message: read.message }, cors);
  const { place } = read;
  try {
    const found = await people.existing(place);
    return json(200, { people: found.map((person) => readPerson(person, 'existing')) }, cors);
  } catch (error) {
    return applicationFailed(error, cors);
  }
}

/** `POST <base>/people/fresh` with `{ place }`: a new person the application made in a place. */
async function freshPerson(
  people: StudioPeople | undefined,
  request: Request,
  cors: Record<string, string>,
): Promise<Response> {
  if (!people?.fresh) return json(404, {}, cors);
  const body: unknown = await request.json().catch(() => undefined);
  const read = readPlace(isRecord(body) ? body.place : undefined, people.places);
  if (!read.ok) return json(400, { message: read.message }, cors);
  const { place } = read;
  try {
    return json(200, { person: readPerson(await people.fresh(place), 'fresh') }, cors);
  } catch (error) {
    return applicationFailed(error, cors);
  }
}

/** The page's own origin, echoed: a request from any other was refused before this. */
export function corsHeaders(
  request: Request,
  pageOrigins: readonly string[],
): Record<string, string> {
  return {
    'access-control-allow-origin': request.headers.get('origin') ?? pageOrigins[0] ?? '',
    'access-control-allow-headers': `content-type, ${ACTING_AS_HEADER}`,
    'access-control-allow-methods': 'GET, POST, OPTIONS',
    // why: a tool request the page sends through this server reads its host's reply from these.
    'access-control-expose-headers': `${FORWARD_STATUS}, ${FORWARD_HEADERS}`,
    vary: 'origin',
  };
}

/** Why a decision profile is not run: the setup file does not name its questions. */
export function noQuestions(profileId: string): string {
  return `The studio does not know what ${profileId} asks. Export the questions your application passes it from the setup file: export const questions = { '${profileId}': { ... } }, or, when they change with each decision, the builder that makes them: { '${profileId}': { input, build } }.`;
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** What each kind of question needs of its criteria, and what is wrong when it lacks it. */
const CRITERIA = new Map<unknown, { fits: (criteria: unknown) => boolean; fault: string }>([
  [
    'choice',
    {
      fits: (criteria) => isRecord(criteria) && Object.keys(criteria).length > 0,
      fault: 'needs criteria: an object of the labels it picks from',
    },
  ],
  [
    'score',
    {
      fits: (criteria) => Array.isArray(criteria) && criteria.length > 0,
      fault: 'needs criteria: a list, lowest score first',
    },
  ],
  [
    'noul',
    {
      fits: (criteria) => criteria === undefined || isRecord(criteria),
      fault: 'has criteria that are not an object',
    },
  ],
  [
    'box',
    {
      fits: (criteria) => criteria === undefined,
      fault: 'has criteria, and a box takes none',
    },
  ],
]);

/** What is wrong with one question as the setup wrote it, or nothing. */
function questionFault(question: unknown): string | undefined {
  if (!isRecord(question)) return 'is not a question';
  const kind = CRITERIA.get(question.type);
  if (!kind) return "needs a type: 'choice', 'noul', 'score', or 'box'";
  if (question.instructions === undefined) return 'needs instructions';
  return kind.fits(question.criteria) ? undefined : kind.fault;
}

/**
 * Why a decision profile's questions cannot be asked, or nothing. A setup file is not always
 * type-checked, so the studio reads what it exports before it trusts it.
 */
export function questionsFault(profileId: string, questions: unknown): string | undefined {
  if (isQuestionsBuilder(questions)) {
    const { input } = questions as { input?: unknown };
    const zod = isRecord(input) && typeof input.safeParse === 'function';
    return input === undefined || zod
      ? undefined
      : `The questions the setup file exports for ${profileId} build from an \`input\` that is not a zod schema.`;
  }
  if (!isRecord(questions) || !Object.keys(questions).length) return noQuestions(profileId);
  for (const [id, question] of Object.entries(questions)) {
    const fault = questionFault(question);
    if (fault) return `The question '${id}' the setup file exports for ${profileId} ${fault}.`;
  }
  return undefined;
}

/** Why a live profile is not run: a voice call needs a socket, and the server was given no way to take one. */
const NO_SOCKET =
  'A live profile runs over a socket, and this server was not given a way to take one (`upgrade`).';

/**
 * What runs a chat's turns: the application's own conversation when the setup names one for the
 * agent, which brings its own prepare, provider, stores, notifier and background calls, else the
 * studio's own, on the app's `prepare` and `lateResultsDecider`.
 */
function turnWiring(
  options: StudioHandlerOptions,
  own: StudioConversation | undefined,
): Partial<TheoremHandlerOptions> {
  if (own) {
    return {
      core: own.core,
      ...(own.intake ? { intake: own.intake } : {}),
      ...(own.onContinue ? { onContinue: own.onContinue } : {}),
    };
  }
  return {
    ...(options.prepare ? { prepare: options.prepare } : {}),
    ...(options.lateResultsDecider ? { lateResultsDecider: options.lateResultsDecider } : {}),
    background: () => STUDIO_BACKGROUND,
    // why: A call that ends after its turn redraws the open chat, as it would on the project's page.
    notifier: createMemoryNotifier(),
  };
}

/** Each registered profile's own handler, by id; a profile that cannot be served is a problem. */
function profileHandlers(
  options: StudioHandlerOptions,
  problems: StudioProblem[],
): Map<string, Serve> {
  const served = new Map<string, Serve>();
  // `run` refused a pick it cannot read before any handler is reached, so here it reads.
  const actingAs = (request: Request) => {
    const read = readActingAs(request, options.people);
    return read.ok ? read.actingAs : undefined;
  };
  const host = options.host;
  const sessionStore = options.sessionStore;
  const sessionsOf = (id: string) => (sessionStore ? { sessionStore: sessionStore(id) } : {});
  const shared = {
    // Each person is a session of their own: their chats and held calls are theirs alone.
    session: (request: Request) => actingAsSession(actingAs(request)),
    clientEvents: STUDIO_READER,
    ...(host ? { host: (request: Request) => host(request, actingAs(request)) } : {}),
  };
  // One store for every chat profile: one key, so any of them opens a ref its session holds.
  let conversationStore: TheoremConversationStore | undefined;
  const chatStore = () =>
    (conversationStore ??= createSealedConversationStore({
      keys: { 1: options.conversationKey },
      keyVersion: 1,
    }));
  /** A decision is asked the project's questions. The profile does not hold them, so the setup names them. */
  const decision = (profile: Profile & { type: 'decision' }): Serve | undefined => {
    const questions = options.questions?.[profile.id];
    // The description already says why a decision with no questions to ask is left out.
    if (!questions || questionsFault(profile.id, questions)) return undefined;
    const { vault, fetch } = options.provider ?? {};
    // The page shows a decision's trace, so the profile is served writing its records to the reply.
    return withJsonTraces(
      createTheoremDecisionHandler({
        profile: tracedToPage(profile),
        questions,
        images: options.images?.[profile.id],
        vault,
        fetch,
        clientEvents: STUDIO_READER,
      }),
    );
  };
  for (const profile of listProfiles()) {
    try {
      if (profile.type === 'decision') {
        const serve = decision(profile);
        if (serve) served.set(profile.id, serve);
        continue;
      }
      if (profile.type === 'live') {
        if (options.upgrade) {
          served.set(
            profile.id,
            createStudioLiveHandler(profile, options.provider ?? {}, options.upgrade, {
              session: shared.session,
              host: shared.host,
            }),
          );
        } else problems.push({ profile: profile.id, message: NO_SOCKET });
        continue;
      }
      if (profile.type === 'embedding') {
        // The page shows an embedding's trace, so its records ride in the reply as a decision's do.
        served.set(
          profile.id,
          withJsonTraces(
            createTheoremEmbeddingHandler({
              profile: tracedToPage(profile),
              provider: options.provider,
              clientEvents: STUDIO_READER,
            }),
          ),
        );
        continue;
      }
      // The page shows a run's trace, so the profile is served writing its records to the run.
      if (profile.type === 'host') {
        served.set(
          profile.id,
          withRunTraces(
            createTheoremHostHandler({
              profile: tracedToPage(profile),
              ...sessionsOf(profile.id),
              operationRetentionMs: STUDIO_OPERATION_RETENTION_MS,
              ...shared,
            }),
          ),
        );
        continue;
      }
      // A stateless profile keeps no conversation, so it takes no store.
      const isStateless = profile.providerContinuation?.history === 'stateless';
      const own = options.conversation?.(profile.id);
      const chat = createTheoremHandler({
        profile: tracedToPage(profile),
        provider: options.provider ?? {},
        ...turnWiring(options, own),
        ...(isStateless ? {} : { conversationStore: chatStore() }),
        ...sessionsOf(profile.id),
        // The studio's page is the builder's own: its picks choose the prompt lines.
        pageStatesTurn: true,
        operationRetentionMs: STUDIO_OPERATION_RETENTION_MS,
        ...shared,
      });
      served.set(
        profile.id,
        withRunTraces(
          isStateless
            ? chat
            : own
              ? withoutReplayStart(chat)
              : startsConversations(chat, profile, chatStore(), shared.session),
        ),
      );
    } catch (error) {
      problems.push({
        profile: profile.id,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return served;
}

/**
 * `serve`, and `<profile>/conversation/start`: a chat that opens on blocks a trace holds, in the
 * asking person's session, for a replay that goes on live.
 * why: the project's run must open it, on the project's providers, and this server is the
 * builder's alone. `createTheoremHandler` takes no transcript from a browser.
 */
function startsConversations(
  serve: Serve,
  profile: Profile,
  store: TheoremConversationStore,
  session: (request: Request) => string,
): Serve {
  return async (request) => {
    const path = new URL(request.url).pathname;
    if (!path.endsWith('/conversation/start')) return serve(request);
    if (request.method !== 'POST') return new Response(null, { status: 405 });
    try {
      const { blocks } = await readBody(request, theoremStartRequestSchema);
      const host = { sessionId: session(request), store, clientEvents: STUDIO_READER };
      const { ref, view } = await startConversation(host, profile, blocks);
      return json(200, { conversation: ref, view } satisfies TheoremRewound, {});
    } catch (error) {
      return errorJson(error);
    }
  };
}

/**
 * `serve`, with `<profile>/conversation/start` refused in words. A replay that goes on live opens
 * its chat in the studio's own store, which the application's conversation core cannot read.
 */
function withoutReplayStart(serve: Serve): Serve {
  return (request) => {
    if (!new URL(request.url).pathname.endsWith('/conversation/start')) return serve(request);
    return Promise.resolve(
      json(
        409,
        {
          error:
            "This agent's chat runs on your app's own conversation, so a replay cannot go on live in it. Start a new chat to run it.",
          errorKind: 'request',
        },
        {},
      ),
    );
  };
}

/** `answer` with the page's CORS headers on it. */
async function withCors(
  answer: Promise<Response>,
  cors: Record<string, string>,
): Promise<Response> {
  const response = await answer;
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(cors)) headers.set(key, value);
  return new Response(response.body, { status: response.status, headers });
}

/**
 * Serves the studio for the tools and profiles registered when it is called.
 * Register the project first.
 */
/** Where the studio asks the project's keys: one check for each provider an agent's models name. */
export const KEYS_PATH = `${STUDIO_BASE}/keys`;

/**
 * The key check of each slot a model of `workspace` reads, first or as fallback, on the registered
 * provider that serves it, with the vault the project's turns read. A provider whose check cannot
 * be sent is `unchecked`, with why.
 */
async function keyChecks(
  workspace: StudioWorkspace,
  provider: ProviderHostOptions = {},
): Promise<KeyCheck[]> {
  const registered = new Map(listProviders().map((each) => [each.id, each]));
  const read = new Map<string, { on: RegisteredProvider; slot: string | undefined }>();
  for (const agent of workspace.agents) {
    for (const binding of agent.modelBindings) {
      const on = registered.get(binding.provider);
      if (!on) continue;
      const slots = modelSlots(workspace.providers, {
        provider: binding.provider,
        keySlot: binding.keySlot || agent.models.key,
        fallbackKeySlot: binding.fallbackKeySlot || agent.models.fallbackKey,
      });
      const named = [slots.keySlot, slots.fallbackKeySlot].filter(Boolean);
      for (const slot of named.length ? named : [undefined]) {
        read.set(`${on.id}\u0000${slot ?? ''}`, { on, slot });
      }
    }
  }
  const { vault, fetch } = provider;
  return await Promise.all(
    [...read.values()].map(({ on, slot }) =>
      checkKey(on, {
        ...(slot ? { slot } : {}),
        ...(vault ? { vault } : {}),
        ...(fetch ? { fetch } : {}),
      }).catch(
        (error: unknown): KeyCheck => ({
          provider: on.id,
          ...(slot ? { slot } : {}),
          state: 'unchecked',
          said: error instanceof Error ? error.message : String(error),
        }),
      ),
    ),
  );
}

export function createStudioHandler(
  options: StudioHandlerOptions,
): (request: Request) => Promise<Response> {
  const base = STUDIO_BASE;
  const corsFor = (request: Request) => corsHeaders(request, options.pageOrigins);
  const description = describeStudio(
    options.project,
    options.questions ?? {},
    options.images ?? {},
  );
  const peopleProblem = options.people === undefined ? undefined : peopleFault(options.people);
  // People the page cannot be offered are not offered: every run acts as no one, and the page says why.
  const people = options.people && !peopleProblem ? options.people : undefined;
  if (people) description.people = peopleOffer(people);
  if (peopleProblem) description.peopleProblem = peopleProblem;
  const handlerOptions = { ...options, people };
  const served = profileHandlers(handlerOptions, description.problems);
  const prefix = `${base}/profiles/`;
  const peoplePath = `${base}/people`;
  // The screen's own requests (the guardrail probe, the key and connection tests) need no project.
  // This server is the builder's alone, so a connection test reaches what the draft's runs reach.
  const draft = createStudioDraftHandler({
    draftNetwork: true,
    projectProviders: listProviders,
  });

  const run = async (request: Request, path: string): Promise<Response> => {
    const cors = corsFor(request);
    const id = decodeURIComponent(path.slice(prefix.length).split('/')[0] ?? '');
    const serve = served.get(id);
    if (!serve) return json(404, {}, cors);
    const read = readActingAs(request, people);
    if (!read.ok) return json(400, { message: read.message }, cors);
    const response = await serve(request);
    // A socket's answer goes back as it is: it is not a response the page reads.
    if (response.status === 101) return response;
    return withCors(Promise.resolve(response), cors);
  };

  const answer = (request: Request): Response | Promise<Response> => {
    if (isForeign(request, options)) return json(403, {}, {});
    const cors = corsFor(request);
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
    const path = new URL(request.url).pathname;
    if (path === base && request.method === 'GET') return json(200, description, cors);
    if (path === KEYS_PATH && request.method === 'GET') {
      return keyChecks(description.workspace, options.provider).then((checks) =>
        json(200, checks, cors),
      );
    }
    if (path.startsWith(prefix)) return run(request, path);
    if (path === peoplePath && request.method === 'GET')
      return existingPeople(people, request, cors);
    if (path === `${peoplePath}/fresh` && request.method === 'POST')
      return freshPerson(people, request, cors);
    return withCors(draft(request), cors);
  };
  return (request) => Promise.resolve(answer(request));
}
