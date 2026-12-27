import {
  type DecisionAsset,
  type DecisionEntry,
  type DecisionQuestion,
  defineProfile,
  describeError,
  type ImageProfileDefinition,
  type LabelKey,
  type LabelOverrides,
  type LiveProfileDefinition,
  liveIngressChannelDefault,
  type ProfileDefinitionBase,
  type ProfileGuardrailsSpec,
  type ProfileObservabilitySpec,
  type ProfileTurnBehaviourSpec,
  type ProfileTurnResumptionSpec,
  type SpeechProfileDefinition,
  type TextProfileDefinition,
  TheoremError,
  TIMER_MAX_MS,
  type TranscriptionProfileDefinition,
} from '@theoremjs/agents';
import {
  BOUNDARIES,
  type Boundary,
  type ContentOf,
  DETECT_DEFAULTS,
  DETECTOR_META,
  DETECTORS,
  type Detector,
  type DetectorConfig,
  type DetectorRule,
  type DetectSpec,
  detectProblem,
  type HostDetectorConfig,
  type HostPattern,
  hintProblem,
  type NameAllow,
  patternListProblem,
  TOOL_BOUNDARIES,
  type UrlAllow,
  type UrlDetector,
  validateLabelOverrides,
} from '@theoremjs/agents/guardrails';
import {
  activityLabelProblem,
  agentToolInputFor,
  agentToolOutput,
  type DecisionProfileDefinition,
  type EmbeddingProfileDefinition,
  type HostProfileDefinition,
  jsonSchemaFromZod,
  type LiveContextCompressionSpec,
  type LiveInputsSpec,
  type ModelBinding,
  mimeAllowed,
  optionsProblem,
  outOfScopeFields,
  type ProfileContextSpec,
  type ProfileDefinition,
  type ProfileImageSpec,
  type ProfileInputsSpec,
  type ProfileItemRule,
  type ProfileLiveSpec,
  type ProfileOptions,
  type ProfileOutputsSpec,
  type ProfileSpeechSpec,
  type ProfileSystem,
  type ProviderLimits,
  systemLinesProblem,
} from '@theoremjs/agents/kernel';
import { resolveObservabilityPolicy } from '@theoremjs/agents/observability';
import {
  HTTP_METHODS,
  IMAGE_ATTACHMENT_ACCEPT_MIMES,
  PROFILE_HANDLE_MAX_CHARS,
  PROFILE_ID_MAX_CHARS,
} from '@theoremjs/agents/schema';
import { isCredentialName, MASK } from '@theoremjs/agents/surface';
import { STUDIO_KEY_SLOT_CAP } from './browser-connection.ts';
import { GOOGLE_SPEECH_FORMATS } from './cookbooks/providers.ts';
import type {
  DecisionDraft,
  GuardrailsDraft,
  ImageDraft,
  ImageReferenceDraft,
  InputsDraft,
  LiveDraft,
  ModelBindingDraft,
  ObservabilityDraft,
  OptionDraft,
  OutputsDraft,
  OwnDetectorDraft,
  PatternDraft,
  PatternSourceDraft,
  SpeechDraft,
  StudioDraft,
  StudioProfileType,
  StudioTurnProfileType,
  ToolSpecDraft,
  UrlAllowDraft,
} from './draft.ts';
import {
  COMPACTION_DRAFT_DEFAULTS,
  draftAllows,
  draftFacets,
  draftResendsFailedCalls,
  INLINE_LABELS,
  MODEL_LIMITS,
  takesContinueInstruction,
} from './draft.ts';
import type { LentKeys, StudioRunsOn } from './lent-keys.ts';
import { isGoogleRoute, isProviderBuiltinId, modelBindingViolation } from './policy.ts';
import {
  type ModelRoute,
  modelRoute,
  protocolOptionFields,
  type StudioProvider,
  servedProtocols,
  servesProfileType,
} from './providers.ts';
import type {
  StructuredRegistration,
  StudioToolLabels,
  ToolRegistration,
} from './registrations.ts';
import {
  bindingSlots,
  defaultEffortRequired,
  defaultModelRequired,
  inputLimitsRequired,
} from './requirements.ts';
import { linesOf } from './system-markup.ts';
import {
  type AgentInputSettings,
  kernelAgentInputSettings,
  parseJsonSchema,
} from './tool-schema.ts';
import { modelBindingNodeId, toolSpecNodeId } from './tree.ts';
import { STUDIO_TOOL_TYPE_MESSAGE, STUDIO_TOOL_TYPES } from './types.ts';

export type StudioProfileDefinition =
  | TextProfileDefinition
  | ImageProfileDefinition
  | SpeechProfileDefinition
  | TranscriptionProfileDefinition
  | LiveProfileDefinition
  | DecisionProfileDefinition
  | EmbeddingProfileDefinition
  | HostProfileDefinition;

/** A profile that runs a model turn: every studio type but decision and host. */
export type StudioTurnProfileDefinition = Exclude<
  StudioProfileDefinition,
  DecisionProfileDefinition | HostProfileDefinition
>;

/**
 * `field` is the draft key at fault on that node (e.g. `handle`, `defaultEffort`) and `index`
 * the list entry; issues about the node as a whole have neither.
 */
export interface StudioIssue {
  nodeId: string;
  message: string;
  field?: string;
  index?: number;
}

export interface CompiledStudio {
  agentId: string;
  profile: StudioProfileDefinition;
  customTools: ToolRegistration[];
  structured?: StructuredRegistration;
  /** A decision's questions, by id. */
  questions?: Record<string, DecisionQuestion>;
  /** The pictures a decision can send, by the reference its questions write. A decision sends only those its state or questions name. */
  images?: Record<string, DecisionAsset>;
  /** The providers its models can name, each with its adapter. */
  providers: readonly StudioProvider[];
}

export type StudioCompileResult =
  | ({ ok: true } & CompiledStudio)
  | { ok: false; issues: StudioIssue[] };

type Report = (nodeId: string, message: string, field?: string, index?: number) => void;

/**
 * The agent id another agent of the workspace has, by its draft key; `undefined` when
 * none has that key. A single draft names no other agent.
 */
export type AgentIdOf = (key: string) => string | undefined;

const NO_AGENTS: AgentIdOf = () => undefined;

/**
 * What a tool that runs another agent of the workspace takes, by that agent's draft key and the
 * tool's own input settings; `undefined` when none has that key or an agent tool can't run it.
 * Throws the kernel's error for settings the agent does not take.
 */
export type AgentToolInputOf = (
  key: string,
  tool?: AgentInputSettings,
) => Record<string, unknown> | undefined;

const NO_AGENT_INPUTS: AgentToolInputOf = () => undefined;

function cleanList(list: readonly string[] | undefined): string[] {
  return (list ?? []).map((item) => item.trim()).filter(Boolean);
}

/** Reports `field`, captioned `label`, unless `value` is unset or a whole number ≥ `min`. */
function checkWhole(
  report: Report,
  nodeId: string,
  field: string,
  label: string,
  value: number | null,
  min: 0 | 1,
): void {
  if (value === null || (Number.isInteger(value) && value >= min)) return;
  report(nodeId, `${label} must be a ${min ? 'positive' : 'non-negative'} whole number.`, field);
}

const NAME_LIMITS = {
  agentId: { label: 'Profile id', max: PROFILE_ID_MAX_CHARS },
  handle: { label: 'Handle', max: PROFILE_HANDLE_MAX_CHARS },
} as const;

/** A name is set, and fits the kernel's limit for it. */
function checkName(report: Report, field: keyof typeof NAME_LIMITS, name: string): void {
  const { label, max } = NAME_LIMITS[field];
  if (!name.trim()) {
    report('identity', `${label} is required.`, field);
  } else if (Array.from(name).length > max) {
    report('identity', `${label} is at most ${max} characters.`, field);
  }
}

function checkIdentity(draft: StudioDraft, report: Report): void {
  checkName(report, 'agentId', draft.identity.agentId);
  // A host has no agent identity: it runs no model.
  if (draft.identity.profileType !== 'host') {
    checkName(report, 'handle', draft.identity.handle);
  }
}

/** The model's provider is one the workspace has, and it serves this kind of agent on the model's protocol. */
function checkBindingRoute(
  binding: ModelBindingDraft,
  type: Exclude<StudioProfileType, 'host'>,
  providers: readonly StudioProvider[],
  report: Report,
): ModelRoute {
  const nodeId = modelBindingNodeId(binding.key);
  const route = modelRoute(providers, type, { ...binding, apiId: binding.apiId.trim() });
  const provider = providers.find((each) => each.id === binding.provider);
  if (!provider) {
    report(nodeId, `No provider is defined as ${binding.provider}.`, 'provider');
  } else if (!servesProfileType(provider, type)) {
    report(nodeId, `${binding.provider} doesn't serve ${type} agents.`, 'provider');
  } else if (!servesProfileType(provider, type, binding.protocol)) {
    // why: The builder needs the protocol that works, not only the one that doesn't.
    const served = (servedProtocols(provider, type) ?? []).map((each) => each.id).join(' or ');
    report(
      nodeId,
      served
        ? `${binding.provider} runs ${type} agents on ${served}, not ${binding.protocol}.`
        : `${binding.provider} doesn't serve ${type} agents on ${binding.protocol}.`,
      'protocol',
    );
  }
  if (!route.apiId) {
    report(nodeId, 'API model is required.', 'apiId');
  }
  return route;
}

/** `a`, `a or b`, or `a, b or c`. */
function orList(items: readonly string[]): string {
  return items.length < 2
    ? (items[0] ?? '')
    : `${items.slice(0, -1).join(', ')} or ${items.at(-1)}`;
}

/** An option the protocol doesn't have, with the one it has under another case, as a typo usually is. */
function unknownOptionMessage(
  protocol: NonNullable<ReturnType<typeof servedProtocols>>[number],
  name: string,
): string {
  const known = protocolOptionFields(protocol).map(
    (field) => field.path.split('.')[0] ?? field.path,
  );
  const meant = known.find((each) => each.toLowerCase() === name.toLowerCase());
  return meant
    ? `${protocol.id} has no option ${name}. Did you mean ${meant}?`
    : `${protocol.id} has no option ${name}.`;
}

/** The binding's efforts, keyed by alias, and its default; each problem is reported on the binding. */
function compileEfforts(
  binding: ModelBindingDraft,
  nodeId: string,
  report: Report,
): {
  efforts: Record<string, ModelBindingDraft['efforts'][number]['level']>;
  defaultEffort: string;
} {
  const efforts: Record<string, ModelBindingDraft['efforts'][number]['level']> = {};
  binding.efforts.forEach(({ alias, level }, index) => {
    const name = alias.trim();
    if (!name) report(nodeId, 'Every effort needs an alias.', 'efforts', index);
    else if (name in efforts) {
      report(nodeId, `Effort alias '${name}' is used twice.`, 'efforts', index);
    } else efforts[name] = level;
  });
  if (binding.allowEffortSelect && Object.keys(efforts).length < 2) {
    report(nodeId, 'Effort select needs at least two efforts.', 'allowEffortSelect');
  }
  const defaultEffort = binding.defaultEffort.trim();
  if (!defaultEffort && defaultEffortRequired(binding)) {
    report(nodeId, 'Pick a default effort — there is more than one.', 'defaultEffort');
  } else if (defaultEffort && !(defaultEffort in efforts)) {
    const names = Object.keys(efforts);
    report(
      nodeId,
      names.length
        ? `Default effort '${defaultEffort}' is not one of the efforts. Pick ${orList(names)}.`
        : `Default effort '${defaultEffort}' is not one of the efforts.`,
      'defaultEffort',
    );
  }
  return { efforts, defaultEffort };
}

function compileBinding(
  binding: ModelBindingDraft,
  type: Exclude<StudioProfileType, 'host'>,
  providers: readonly StudioProvider[],
  report: Report,
  agentIdOf: AgentIdOf,
): ModelBinding {
  const nodeId = modelBindingNodeId(binding.key);
  const route = checkBindingRoute(binding, type, providers, report);
  const { apiId } = route;
  const { efforts, defaultEffort } = compileEfforts(binding, nodeId, report);
  const effortCount = Object.keys(efforts).length;
  checkWhole(report, nodeId, 'maxOutputTokens', 'Max output tokens', binding.maxOutputTokens, 1);
  if (
    binding.temperature !== null &&
    !(Number.isFinite(binding.temperature) && binding.temperature >= 0)
  ) {
    report(nodeId, 'Temperature must be zero or more.', 'temperature');
  }
  checkOptions(binding, providers, type, nodeId, report);
  const compaction = compileCompaction(binding, type, nodeId, report, agentIdOf);
  const limits = compileLimits(binding, nodeId, report);

  return {
    protocol: binding.protocol,
    provider: binding.provider,
    apiId,
    ...(binding.keySlot ? { keySlot: binding.keySlot } : {}),
    ...(binding.fallbackKeySlot ? { fallbackKeySlot: binding.fallbackKeySlot } : {}),
    ...(effortCount ? { efforts } : {}),
    ...(defaultEffort ? { defaultEffort } : {}),
    ...(binding.allowEffortSelect ? { allowEffortSelect: true } : {}),
    ...(binding.summaries !== null ? { summaries: binding.summaries } : {}),
    ...(binding.maxOutputTokens !== null ? { maxOutputTokens: binding.maxOutputTokens } : {}),
    ...(binding.temperature !== null ? { temperature: binding.temperature } : {}),
    ...(binding.builtInTools.length ? { builtInTools: [...binding.builtInTools] } : {}),
    ...(Object.keys(binding.options).length ? { options: binding.options } : {}),
    ...(limits ? { limits } : {}),
    ...(compaction ? { compaction } : {}),
  };
}

function compileLimits(
  binding: ModelBindingDraft,
  nodeId: string,
  report: Report,
): ProviderLimits | undefined {
  const limits: ProviderLimits = {};
  for (const { name, label, isTimer } of MODEL_LIMITS) {
    const value = binding.limits?.[name] ?? null;
    if (value === null) continue;
    checkWhole(report, nodeId, `limits.${name}`, label, value, 1);
    if (isTimer && value > TIMER_MAX_MS) {
      report(nodeId, `${label} must be at most ${TIMER_MAX_MS} ms.`, `limits.${name}`);
    }
    limits[name] = value;
  }
  return Object.keys(limits).length ? limits : undefined;
}

/**
 * The binding's options, as its protocol's own schema reads them, each problem at the option it is
 * about. A protocol the studio does not hold is the project's to judge.
 */
function checkOptions(
  binding: Pick<ModelBindingDraft, 'protocol' | 'provider' | 'apiId' | 'options'>,
  providers: readonly StudioProvider[],
  type: Exclude<StudioProfileType, 'host'>,
  nodeId: string,
  report: Report,
): void {
  const provider = providers.find((each) => each.id === binding.provider);
  const protocol =
    provider && servedProtocols(provider, type)?.find((each) => each.id === binding.protocol);
  for (const issue of protocol?.options.safeParse(binding.options).error?.issues ?? []) {
    const name = issue.code === 'unrecognized_keys' ? issue.keys[0] : issue.path[0];
    const message =
      protocol && issue.code === 'unrecognized_keys' && typeof name === 'string'
        ? unknownOptionMessage(protocol, name)
        : issue.message;
    report(nodeId, message, typeof name === 'string' ? `options.${name}` : 'options');
  }
  const apiId = binding.apiId.trim();
  for (const key of apiId ? (protocol?.refusedOptions?.(apiId) ?? []) : []) {
    if (binding.options[key] !== undefined)
      report(nodeId, `${apiId} takes no ${key}.`, `options.${key}`);
  }
}

/** The agent compacts its own history, or another agent of the workspace writes the summary. */
function compileCompaction(
  binding: ModelBindingDraft,
  type: StudioProfileType,
  nodeId: string,
  report: Report,
  agentIdOf: AgentIdOf,
): ModelBinding['compaction'] {
  const timing = binding.compactTiming;
  if (!timing) return undefined;
  if (type !== 'text') {
    report(nodeId, 'Only a text agent compacts its own history.', 'compactTiming');
  }
  const maxTokens = binding.compactMaxTokens ?? null;
  const compactAt = binding.compactAt ?? COMPACTION_DRAFT_DEFAULTS.compactAt;
  const keep = binding.compactKeep ?? null;
  if (maxTokens === null) report(nodeId, 'Compaction needs a budget.', 'compactMaxTokens');
  checkWhole(report, nodeId, 'compactMaxTokens', 'Budget', maxTokens, 1);
  if (!(compactAt > 0 && compactAt < 1)) {
    report(nodeId, 'Compaction must start between 0 and 1 of the budget.', 'compactAt');
  }
  const keepValid =
    keep !== null &&
    (keep === 0 || (Number.isInteger(keep) && keep >= 1) || (keep > 0 && keep < compactAt));
  if (!keepValid) {
    report(
      nodeId,
      'Keep a whole number of exchanges, a fraction of the budget below where compaction starts, or 0.',
      'compactKeep',
    );
  }
  const compactWith = binding.compactWith ?? '';
  const profile = compactWith ? agentIdOf(compactWith) : undefined;
  if (compactWith && !profile) {
    report(
      nodeId,
      'The agent that summarised is gone. Pick another, or this agent.',
      'compactWith',
    );
  }
  return {
    maxTokens: maxTokens ?? 0,
    compactAt,
    ...(profile ? { profile } : {}),
    previousExchanges: keep ?? 0,
    timing,
    ...(binding.compactMeter ? { meter: binding.compactMeter } : {}),
    ...(binding.compactWriter ? { writer: binding.compactWriter } : {}),
  };
}

function validateModelPolicy(
  draft: StudioDraft,
  models: Record<string, ModelBinding>,
  report: Report,
): string {
  const { models: policy, modelBindings } = draft;
  if (!modelBindings.length) report('models', 'Add at least one model.');
  const defaultModel = policy.defaultModel.trim();
  if (defaultModel && !(defaultModel in models)) {
    report('models', `Default model '${defaultModel}' is not one of the models.`, 'defaultModel');
  } else if (!defaultModel && defaultModelRequired(draft)) {
    report('models', 'Pick a default model — there is more than one.', 'defaultModel');
  }
  if (policy.maxSteps !== null && !Number.isInteger(policy.maxSteps)) {
    report('models', 'Max steps must be a whole number.', 'maxSteps');
  }
  return defaultModel;
}

function compileModels(
  draft: StudioDraft,
  type: Exclude<StudioProfileType, 'host'>,
  report: Report,
  agentIdOf: AgentIdOf,
): Pick<
  ProfileDefinitionBase,
  'models' | 'defaultModel' | 'allowModelSelect' | 'maxSteps' | 'providerContinuation'
> {
  const { models: policy, modelBindings } = draft;
  const models: Record<string, ModelBinding> = {};
  for (const binding of modelBindings) {
    const compiled = compileBinding(
      {
        ...binding,
        keySlot: binding.keySlot || policy.key || undefined,
        fallbackKeySlot: binding.fallbackKeySlot || policy.fallbackKey || undefined,
      },
      type,
      draft.providers,
      report,
      agentIdOf,
    );
    const modelId = binding.modelId.trim();
    const nodeId = modelBindingNodeId(binding.key);
    if (!modelId) report(nodeId, 'Model id is required.', 'modelId');
    else if (modelId in models) {
      report(nodeId, `Model id '${modelId}' is used twice.`, 'modelId');
    } else models[modelId] = compiled;
  }

  const defaultModel = validateModelPolicy(draft, models, report);

  const heldElsewhere =
    policy.providerHistory === 'provider' || policy.providerHistory === 'stateless'
      ? policy.providerHistory
      : undefined;
  return {
    models,
    ...(defaultModel ? { defaultModel } : {}),
    ...(heldElsewhere ? { providerContinuation: { history: heldElsewhere } } : {}),
    ...(policy.allowModelSelect ? { allowModelSelect: true } : {}),
    ...(policy.maxSteps !== null ? { maxSteps: policy.maxSteps } : {}),
  };
}

/**
 * A JSON object typed in a field: `undefined` when blank or empty, `null` when it isn't an
 * object or a value fails `isValue`.
 */
function parseRecord<T>(
  raw: string | undefined,
  isValue: (value: unknown) => value is T,
): Record<string, T> | undefined | null {
  if (!raw?.trim()) return undefined;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const entries = Object.entries(parsed);
  if (!entries.every(([, value]) => isValue(value))) return null;
  return entries.length ? (Object.fromEntries(entries) as Record<string, T>) : undefined;
}

const isString = (value: unknown): value is string => typeof value === 'string';
const isAny = (_value: unknown): _value is unknown => true;

function parseHeaders(raw: string | undefined): Record<string, string> | undefined | null {
  return parseRecord(raw, isString);
}

/** The options a draft declares so far: each one named with a value, the first of a name. */
export function draftOptions(options: readonly OptionDraft[]): OptionDraft[] {
  const seen = new Set<string>();
  return options.flatMap((option) => {
    const name = option.name.trim();
    if (!name || option.choices.length === 0 || seen.has(name)) return [];
    seen.add(name);
    return [{ ...option, name }];
  });
}

/** A draft's options as a profile declares them. A blank label or description is left out. */
function compileOptions(options: readonly OptionDraft[]): ProfileOptions | undefined {
  if (options.length === 0) return undefined;
  return Object.fromEntries(
    options.map(({ name, label, choices }) => [
      name,
      {
        ...(label.trim() ? { label: label.trim() } : {}),
        choices: choices.map(({ value, description }) =>
          description.trim() ? { value, description: description.trim() } : { value },
        ),
      },
    ]),
  );
}

/** Says which value an option lists twice. */
function twiceListed({ choices }: OptionDraft): string | undefined {
  const value = choices.find(
    (choice, at) => choices.findIndex((each) => each.value === choice.value) !== at,
  )?.value;
  return value === undefined ? undefined : `${value} is listed twice.`;
}

/** What is wrong with each option, reported on its row. Gives whether any was. */
function reportOptions(options: readonly OptionDraft[], report: Report): boolean {
  const seen = new Set<string>();
  let isWrong = false;
  options.forEach((option, at) => {
    const named = option.name.trim();
    if (!named && option.choices.length === 0) return;
    const declared = { [named]: { choices: option.choices.map(({ value }) => ({ value })) } };
    const problem = !named
      ? 'This option needs a name.'
      : seen.has(named)
        ? `Two options are called "${named}".`
        : option.choices.length === 0
          ? 'This option needs a value.'
          : (twiceListed(option) ?? optionsProblem(declared, undefined));
    seen.add(named);
    if (!problem) return;
    isWrong = true;
    report('identity', problem, 'options', at);
  });
  return isWrong;
}

/** The prompt as written and the options it reads, each problem reported on the identity section. */
function compilePrompt(draft: StudioDraft, report: Report) {
  const written = draft.identity.system;
  const system: ProfileSystem | undefined = linesOf(written).length === 0 ? undefined : written;
  const isWrong = reportOptions(draft.identity.options, report);
  const declared = draftOptions(draft.identity.options);
  const code = compileOptions(declared.filter((option) => !option.isShownInChat));
  const person = compileOptions(declared.filter((option) => option.isShownInChat));
  if (system !== undefined && !isWrong) {
    const problem = systemLinesProblem(system, code, person);
    if (problem) report('identity', problem, 'system');
  }
  return { system, code, person };
}

/** A record field's value, reporting `message` on `field` when it doesn't parse. */
function recordField<T>(
  raw: string,
  isValue: (value: unknown) => value is T,
  report: () => void,
): Record<string, T> | undefined {
  const parsed = parseRecord(raw, isValue);
  if (parsed === null) report();
  return parsed ?? undefined;
}

function compileAuth(
  tool: ToolSpecDraft,
  fail: Fail,
): Extract<ToolRegistration, { type: 'http' }>['auth'] {
  if (!tool.authType || tool.authType === 'none') return undefined;
  const service = tool.authService?.trim() ?? '';
  if (!service) fail('Service is required.', 'authService');
  const scopes = cleanList(tool.authScopes);
  const queryParam = tool.authType === 'api_key' ? tool.authQueryParam?.trim() : undefined;
  if (queryParam && cleanList(tool.queryParams).includes(queryParam)) {
    fail(`${queryParam} is also one of the query parameters the model fills.`, 'authQueryParam');
  }
  const placement = queryParam
    ? { queryParam }
    : {
        ...(tool.authHeaderName?.trim() ? { headerName: tool.authHeaderName.trim() } : {}),
        ...(tool.authHeaderPrefix !== undefined ? { headerPrefix: tool.authHeaderPrefix } : {}),
      };
  return {
    slot: tool.authSlot?.trim() || 'default',
    type: tool.authType,
    service,
    ...placement,
    onUnauthenticated: tool.authUnauthenticated ?? 'gate',
    ...(scopes.length ? { scopes } : {}),
    ...(tool.authClientId?.trim() ? { clientId: tool.authClientId.trim() } : {}),
    ...(tool.authRedirectUri?.trim() ? { redirectUri: tool.authRedirectUri.trim() } : {}),
  };
}

function isUrl(raw: string): boolean {
  try {
    new URL(raw);
    return true;
  } catch {
    return false;
  }
}

type Fail = (message: string, field: keyof ToolSpecDraft) => void;

function checkToolName(name: string, fail: Fail): void {
  if (!name) fail('Tool name is required.', 'toolName');
  else if (isProviderBuiltinId(name)) {
    fail(
      `${name} is a provider builtin — turn it on under the model's built-in tools.`,
      'toolName',
    );
  }
}

function toolCommon(tool: ToolSpecDraft, fail: Fail, agentInputOf: AgentToolInputOf) {
  const name = tool.toolName.trim();
  checkToolName(name, fail);
  const description = tool.description.trim();
  if (!description) fail('Description is required.', 'description');
  const schemas =
    tool.toolType === 'agent'
      ? {
          inputSchema: agentToolInput(tool, name, fail, agentInputOf),
          outputSchema: AGENT_TOOL_OUTPUT,
        }
      : toolSchemas(tool, fail);
  const paths = cleanList(tool.paths);
  return {
    name,
    description,
    category: tool.category.trim() || 'studio',
    access: tool.access,
    permission: tool.permission,
    loadTier: tool.loadTier,
    paths: paths.length ? paths : ['*'],
    ...(tool.after ? { after: true } : {}),
    ...(tool.background ? { background: tool.background } : {}),
    ...schemas,
  };
}

function toolSchemas(tool: ToolSpecDraft, fail: Fail) {
  const input = parseJsonSchema(tool.inputJson, 'Input');
  if (!input.ok) fail(input.error, 'inputJson');
  const output = parseJsonSchema(tool.outputJson, 'Output');
  if (!output.ok) fail(output.error, 'outputJson');
  return {
    inputSchema: input.ok ? input.schema : {},
    outputSchema: output.ok ? output.schema : {},
  };
}

/** Every agent tool takes text; what else it takes is the called agent's `inputs`. */
const AGENT_TOOL_TEXT_INPUT = jsonSchemaFromZod(agentToolInputFor({ type: 'text' }), 'input');

/** An agent tool returns the agent's reply: the kernel fixes it. */
const AGENT_TOOL_OUTPUT = jsonSchemaFromZod(agentToolOutput, 'output');

/**
 * What a tool that runs this draft's agent takes, as the kernel derives it from the agent's inputs
 * and the tool's own input settings.
 */
export function agentToolInputSchema(
  draft: StudioDraft,
  tool?: AgentInputSettings,
): Record<string, unknown> | undefined {
  const type = draft.identity.profileType;
  if (type !== 'text' && type !== 'image' && type !== 'speech') return undefined;
  const inputs =
    type !== 'speech' && draftFacets(draft).includes('inputs')
      ? compileInputs(draft.inputs, compilePrompt(draft, () => {}).person, type, () => {})
      : undefined;
  return jsonSchemaFromZod(
    agentToolInputFor(
      { type, ...(inputs ? { inputs } : {}) },
      tool && kernelAgentInputSettings(tool),
    ),
    'input',
  );
}

/** An agent tool's own input settings, or none when it sets none. */
function agentInputSettingsOf(tool: ToolSpecDraft, name: string): AgentInputSettings | undefined {
  const { fieldText, hostOnly, hostFields } = tool;
  if (!fieldText && !hostOnly && !hostFields) return undefined;
  return {
    name,
    ...(fieldText ? { fieldText } : {}),
    ...(hostOnly ? { hostOnly } : {}),
    ...(hostFields ? { hostFields } : {}),
  };
}

/**
 * What an agent tool takes: its agent's input, shaped by the tool's own settings as the kernel
 * shapes it, so its labels are checked against the input the kernel registers.
 */
function agentToolInput(
  tool: ToolSpecDraft,
  name: string,
  fail: Fail,
  agentInputOf: AgentToolInputOf,
): Record<string, unknown> {
  const settings = agentInputSettingsOf(tool, name);
  try {
    return (
      agentInputOf(tool.agentKey ?? '', settings) ??
      (settings
        ? jsonSchemaFromZod(
            agentToolInputFor({ type: 'text' }, kernelAgentInputSettings(settings)),
            'input',
          )
        : AGENT_TOOL_TEXT_INPUT)
    );
  } catch (error) {
    if (!(error instanceof TheoremError)) throw error;
    fail(error.message, 'agentKey');
    return AGENT_TOOL_TEXT_INPUT;
  }
}

type ToolCommon = ReturnType<typeof toolCommon>;

/** The lines of a label as its box holds them: one line of wording, or a list with a line each. */
function labelLines(label: string | undefined): string[] {
  return (label ?? '')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
}

function toolLabels(
  tool: ToolSpecDraft,
  common: ToolCommon,
  fail: Fail,
): StudioToolLabels | undefined {
  const labels: StudioToolLabels = {};
  const schemas = {
    activity: { input: common.inputSchema },
    activityPast: { input: common.inputSchema, output: common.outputSchema },
    activityFailed: { input: common.inputSchema },
    request: { input: common.inputSchema },
  };
  for (const field of ['activity', 'activityPast', 'activityFailed', 'request'] as const) {
    const lines = labelLines(tool[field]);
    const [only] = lines;
    if (only === undefined) continue;
    const label = lines.length === 1 ? only : lines;
    const problem = activityLabelProblem(label, schemas[field]);
    if (problem) {
      fail(problem, field);
      continue;
    }
    labels[field] = label;
  }
  return Object.keys(labels).length ? labels : undefined;
}

// Headers are saved in the draft, sent on every run, and written into the export; a secret there outlives the call.
/** Why these headers can't be saved, when one of them looks like a credential. */
export function credentialHeaderProblem(
  headers: Record<string, string> | undefined,
): string | undefined {
  // A masked one is the project's own: its value never came to the page, and the project fills it in.
  const name = Object.entries(headers ?? {}).find(
    ([header, value]) => isCredentialName(header) && value !== MASK,
  )?.[0];
  return name
    ? `${name} looks like a credential. Put it under Auth instead: Auth asks for it when a call runs and nothing saves it.` // labels-exempt: builder diagnostic
    : undefined;
}

/**
 * Why a tool's URL can't be saved, when a query parameter in it looks like a credential. A masked
 * one is the project's own; a new one goes under Auth, which can send an API key in the URL.
 */
export function credentialUrlProblem(url: string | undefined): string | undefined {
  if (!url || !URL.canParse(url)) return undefined;
  const name = [...new URL(url).searchParams].find(
    ([param, value]) => isCredentialName(param) && value && value !== MASK,
  )?.[0];
  return name
    ? `${name} in the URL looks like a credential. Put it under Auth instead, as an API key with ${name} as its query parameter: Auth asks for it when a call runs and nothing saves it.` // labels-exempt: builder diagnostic
    : undefined;
}

function remoteToolFields(tool: ToolSpecDraft, fail: Fail) {
  const headers = parseHeaders(tool.headersJson);
  if (headers === null) {
    fail(
      'Headers must be a JSON object of strings. Until they are, a reload brings back the headers as they started.',
      'headersJson',
    );
  }
  const credential = credentialHeaderProblem(headers ?? undefined);
  if (credential) fail(credential, 'headersJson');
  const field = tool.toolType === 'mcp' ? 'serverUrl' : 'endpoint';
  const inUrl = credentialUrlProblem(tool[field]?.trim());
  if (inUrl) fail(inUrl, field);
  const auth = compileAuth(tool, fail);
  const maxResponseBytes = tool.maxResponseBytes ?? null;
  if (maxResponseBytes !== null && !(Number.isInteger(maxResponseBytes) && maxResponseBytes >= 1)) {
    fail('Max response must be a positive whole number.', 'maxResponseBytes');
  }
  return {
    ...(headers ? { headers } : {}),
    ...(auth ? { auth } : {}),
    ...(maxResponseBytes !== null ? { maxResponseBytes } : {}),
  };
}

function checkUrl(
  tool: ToolSpecDraft,
  field: 'endpoint' | 'serverUrl',
  label: string,
  fail: Fail,
): string {
  const url = tool[field]?.trim() ?? '';
  if (!url) fail(`${label} is required.`, field);
  else if (!isUrl(url)) fail(`${label} must be a full URL.`, field);
  return url;
}

function httpTool(tool: ToolSpecDraft, common: ToolCommon, fail: Fail): ToolRegistration {
  const endpoint = checkUrl(tool, 'endpoint', 'Endpoint URL', fail);
  const pathParams = cleanList(tool.pathParams);
  const queryParams = cleanList(tool.queryParams);
  const bodyParam = tool.bodyParam?.trim();
  const mapping = {
    ...(pathParams.length ? { pathParams } : {}),
    ...(queryParams.length ? { queryParams } : {}),
    ...(bodyParam ? { bodyParam } : {}),
  };
  return {
    type: 'http',
    ...common,
    endpoint,
    method: tool.method ?? HTTP_METHODS[0],
    ...remoteToolFields(tool, fail),
    ...(Object.keys(mapping).length ? { mapping } : {}),
  };
}

function mcpTool(tool: ToolSpecDraft, common: ToolCommon, fail: Fail): ToolRegistration {
  const serverUrl = checkUrl(tool, 'serverUrl', 'MCP server URL', fail);
  const mcpToolName = tool.mcpToolName?.trim() ?? '';
  if (!mcpToolName) fail('MCP tool name is required.', 'mcpToolName');
  return {
    type: 'mcp',
    ...common,
    serverUrl,
    mcpToolName,
    ...remoteToolFields(tool, fail),
    ...mcpSession(tool, fail),
  };
}

function mcpSession(tool: ToolSpecDraft, fail: Fail) {
  const idleMs = tool.sessionIdleMs ?? null;
  const max = tool.sessionMax ?? null;
  if (idleMs !== null && !(Number.isInteger(idleMs) && idleMs >= 1)) {
    fail('Idle must be a positive whole number.', 'sessionIdleMs');
  }
  if (max !== null && !(Number.isInteger(max) && max >= 1)) {
    fail('Max must be a positive whole number.', 'sessionMax');
  }
  const session = {
    ...(idleMs !== null ? { idleMs } : {}),
    ...(max !== null ? { max } : {}),
  };
  return Object.keys(session).length ? { session } : {};
}

function functionTool(tool: ToolSpecDraft, common: ToolCommon, fail: Fail): ToolRegistration {
  const settings = {
    ...(tool.answeredBy === 'page' ? { answeredBy: 'page' as const } : {}),
    ...(tool.clientRenderable ? { clientRenderable: tool.clientRenderable } : {}),
  };
  if (!tool.stubOutputJson?.trim()) return { type: 'function', ...common, ...settings };
  const stub = parseJsonSchema(tool.stubOutputJson, 'Stub output');
  if (!stub.ok) fail(stub.error.replace(' JSON Schema', ''), 'stubOutputJson');
  return {
    type: 'function',
    ...common,
    ...settings,
    ...(stub.ok ? { stubResponse: stub.schema } : {}),
  };
}

function agentTool(
  tool: ToolSpecDraft,
  common: ToolCommon,
  fail: Fail,
  agentIdOf: AgentIdOf,
): ToolRegistration {
  const key = tool.agentKey ?? '';
  const profile = key ? agentIdOf(key) : undefined;
  if (!key) fail('Pick the agent this tool runs.', 'agentKey');
  else if (!profile) fail('The agent this tool ran is gone. Pick another.', 'agentKey');
  const max = tool.maxCallsPerTurn ?? null;
  if (max !== null && !(Number.isInteger(max) && max >= 1)) {
    fail('Calls per turn must be a positive whole number.', 'maxCallsPerTurn');
  }
  return {
    type: 'agent',
    ...common,
    profile: profile ?? '',
    ...(max !== null ? { maxCallsPerTurn: max } : {}),
    ...(tool.fieldText ? { fieldText: tool.fieldText } : {}),
    ...(tool.hostOnly ? { hostOnly: tool.hostOnly } : {}),
    ...(tool.hostFields ? { hostFields: tool.hostFields } : {}),
  };
}

const TOOL_COMPILERS = {
  http: httpTool,
  mcp: mcpTool,
  function: functionTool,
  agent: agentTool,
};

function isCompiledToolType(type: string): type is keyof typeof TOOL_COMPILERS {
  return (STUDIO_TOOL_TYPES as readonly string[]).includes(type);
}

function compileTool(
  tool: ToolSpecDraft,
  report: Report,
  agentIdOf: AgentIdOf,
  agentInputOf: AgentToolInputOf,
): ToolRegistration | undefined {
  const nodeId = toolSpecNodeId(tool.key);
  if (!isCompiledToolType(tool.toolType)) {
    report(nodeId, STUDIO_TOOL_TYPE_MESSAGE, 'toolType');
    return undefined;
  }
  let failed = false;
  const fail: Fail = (message, field) => {
    failed = true;
    report(nodeId, message, field);
  };
  const common = toolCommon(tool, fail, agentInputOf);
  const labels = toolLabels(tool, common, fail);
  const compiled = TOOL_COMPILERS[tool.toolType](tool, common, fail, agentIdOf);
  // why: stageAgentKey is an optional post_tool reader on a library tool. A
  // dangling key must not fail the tool — the tool still runs; only the filter
  // is dropped (same as sound() / removeAgent clearing the link).
  const stageKey = tool.toolType !== 'agent' ? (tool.stageAgentKey?.trim() ?? '') : '';
  const stageAgent = stageKey ? agentIdOf(stageKey) : undefined;
  return failed
    ? undefined
    : {
        ...compiled,
        ...(labels ? { labels } : {}),
        ...(stageAgent && compiled.type !== 'agent' ? { stageAgent } : {}),
      };
}

function compileTools(
  draft: StudioDraft,
  allows: (path: string) => boolean,
  report: Report,
  agentIdOf: AgentIdOf,
  agentInputOf: AgentToolInputOf,
) {
  const customTools: ToolRegistration[] = [];
  const names = new Set<string>();
  for (const tool of draft.toolSpecs) {
    const compiled = compileTool(tool, report, agentIdOf, agentInputOf);
    if (!compiled) continue;
    if (names.has(compiled.name)) {
      report(toolSpecNodeId(tool.key), `Tool name '${compiled.name}' is used twice.`, 'toolName');
      continue;
    }
    names.add(compiled.name);
    customTools.push(compiled);
  }
  const allow = customTools.map((tool) => tool.name);
  const t2Loader = allows('tools.t2Loader') ? draft.tools.t2Loader.trim() : '';
  if (t2Loader && !names.has(t2Loader)) {
    report('tools', `T2 loader '${t2Loader}' must be one of the custom tools.`, 't2Loader');
  }
  const parallel = allows('tools.parallel') && draft.tools.parallel;
  const hidesData = allows('tools.showData') && !draft.tools.showData;
  const sameCall = allows('tools.loopGuard.sameCall') && draft.tools.sameCall;
  const toolFailures = allows('tools.loopGuard.toolFailures') ? draft.tools.toolFailures : null;
  if (toolFailures !== null && !(Number.isInteger(toolFailures) && toolFailures >= 1)) {
    report('tools', 'Tool failures must be a whole number, 1 or more.', 'toolFailures');
  }
  const loopGuard = {
    ...(sameCall ? { sameCall } : {}),
    ...(toolFailures !== null ? { toolFailures } : {}),
  };
  return {
    customTools,
    tools: {
      allow,
      ...(t2Loader ? { t2Loader } : {}),
      ...(parallel ? { parallel } : {}),
      ...(hidesData ? { showData: false } : {}),
      ...(Object.keys(loopGuard).length > 0 ? { loopGuard } : {}),
    },
  };
}

/** Max characters must be a whole number, and it limits text, so Text must be on. */
function checkTextLimit(inputs: InputsDraft, report: Report): void {
  if (inputs.maxTextChars !== null && !inputs.text) {
    report(
      'inputs',
      'Max characters limits text, so turn Text on or the limit off.',
      'maxTextChars',
    );
  }
  checkWhole(report, 'inputs', 'maxTextChars', 'Max characters', inputs.maxTextChars, 1);
}

function compileInputs(
  inputs: InputsDraft,
  options: ProfileOptions | undefined,
  type: StudioProfileType,
  report: Report,
): ProfileInputsSpec {
  const outside =
    type === 'image'
      ? inputs.attachmentsAccept.filter((rule) => !mimeAllowed(IMAGE_ATTACHMENT_ACCEPT_MIMES, rule))
      : [];
  if (outside.length) {
    report(
      'inputs',
      `An image profile takes images, video, and PDF only, not ${outside.join(', ')}.`,
      'attachmentsAccept',
    );
  }
  if (!inputs.text && !inputs.attachmentsAccept.length && !inputs.voiceAccept.length) {
    report(
      'inputs',
      'Take text, files, or voice notes: with none, the agent can be sent nothing.',
      'text',
    );
  }
  if (inputLimitsRequired(inputs)) {
    const limits = [
      ['maxFiles', 'Max files', inputs.maxFiles],
      ['maxBytes', 'Max bytes', inputs.maxBytes],
      ['maxTurnBytes', 'Max turn bytes', inputs.maxTurnBytes],
    ] as const;
    for (const [field, label, value] of limits) {
      if (value !== null) continue;
      report('inputs', `${label} is required with attachments or voice.`, field);
    }
  }
  checkTextLimit(inputs, report);
  checkWhole(report, 'inputs', 'maxFiles', 'Max files', inputs.maxFiles, 1);
  checkWhole(report, 'inputs', 'maxBytes', 'Max bytes', inputs.maxBytes, 1);
  checkWhole(report, 'inputs', 'maxTurnBytes', 'Max turn bytes', inputs.maxTurnBytes, 1);
  const limitsByMime = compileLimitsByMime(inputs, report);
  const context = compileContext(inputs, report);
  return {
    ...(inputs.text ? {} : { text: false }),
    ...(inputs.maxTextChars !== null ? { maxTextChars: inputs.maxTextChars } : {}),
    ...(inputs.attachmentsAccept.length
      ? {
          attachments: {
            accept: [...inputs.attachmentsAccept],
            ...(inputs.attachmentsAnotherDevice ? { anotherDevice: true } : {}),
          },
        }
      : {}),
    ...(inputs.voiceAccept.length ? { voice: { accept: [...inputs.voiceAccept] } } : {}),
    ...(inputs.maxFiles !== null ? { maxFiles: inputs.maxFiles } : {}),
    ...(inputs.maxBytes !== null ? { maxBytes: inputs.maxBytes } : {}),
    ...(inputs.maxTurnBytes !== null ? { maxTurnBytes: inputs.maxTurnBytes } : {}),
    ...(limitsByMime ? { limitsByMime } : {}),
    ...(options ? { options } : {}),
    ...(context ? { context } : {}),
  };
}

/** Context is on when a sender is listed; then it needs its limit. */
function compileContext(inputs: InputsDraft, report: Report): ProfileContextSpec | undefined {
  if (!inputs.contextFrom.length) return undefined;
  if (inputs.contextMaxChars === null) {
    report('inputs', 'Max characters is required with context.', 'contextMaxChars');
  }
  checkWhole(report, 'inputs', 'contextMaxChars', 'Max characters', inputs.contextMaxChars, 1);
  return { from: [...inputs.contextFrom], maxChars: inputs.contextMaxChars ?? 0 };
}

/** Each type's largest file; a type left blank keeps `maxBytes`. */
function compileLimitsByMime(
  inputs: InputsDraft,
  report: Report,
): Record<string, number> | undefined {
  const entries = Object.entries(inputs.limitsByMime);
  for (const [mime, bytes] of entries) {
    if (Number.isInteger(bytes) && bytes >= 1) continue;
    report('inputs', `Max size for ${mime} must be a whole number of at least 1.`, 'limitsByMime');
  }
  return entries.length ? { ...inputs.limitsByMime } : undefined;
}

/** A call profile's inputs are its options and context, and are left out when it has neither. */
function compileLiveInputs(
  inputs: InputsDraft,
  options: ProfileOptions | undefined,
  report: Report,
): { inputs?: LiveInputsSpec } {
  const context = compileContext(inputs, report);
  if (!options && !context) return {};
  return { inputs: { ...(options ? { options } : {}), ...(context ? { context } : {}) } };
}

/** The shapes an option's value picks: its schemas, and what `outputs.structured` writes. */
function compileOptionShapes(
  outputs: OutputsDraft,
  fallback: string,
  report: (nodeId: string, message: string, field?: string) => void,
) {
  const { option, shapes } = outputs.byOption ?? { option: '', shapes: [] };
  const also: NonNullable<StructuredRegistration['also']> = [];
  const map: Record<string, string> = {};
  for (const shape of shapes) {
    const schema = parseJsonSchema(shape.schemaJson, `The reply shape for '${shape.choice}'`);
    if (!schema.ok) report('outputs', schema.error, 'schemaJson');
    else {
      also.push({ id: shape.schemaId, spec: { jsonSchema: schema.schema } });
      map[shape.choice] = shape.schemaId;
    }
  }
  return also.length ? { also, written: { by: option, map, fallback } } : undefined;
}

/** `shaped`: the type takes a structured reply and its validation (text only). */
function compileOutputs(
  outputs: OutputsDraft,
  shaped: boolean,
  report: Report,
): { outputs?: ProfileOutputsSpec; structured?: StructuredRegistration } {
  let structured: StructuredRegistration | undefined;
  const validationEnabled = shaped && outputs.validationEnabled;
  if (shaped && outputs.mode === 'structured') {
    const id = outputs.schemaId.trim();
    if (!id) {
      report('outputs', 'Structured output needs a schema id.', 'schemaId');
    }
    const schema = parseJsonSchema(outputs.schemaJson, 'Structured output');
    if (!schema.ok) report('outputs', schema.error, 'schemaJson');
    if (id && schema.ok) {
      structured = { id, spec: { jsonSchema: schema.schema } };
    }
  }
  const byOption = structured && compileOptionShapes(outputs, structured.id, report);
  if (structured && byOption) structured = { ...structured, also: byOption.also };
  if (validationEnabled) {
    checkWhole(report, 'outputs', 'maxRetries', 'Validation max retries', outputs.maxRetries, 0);
  }
  // why: a rule's check is the project's code; a run and Save lay this over the rule as registered.
  const items = Object.fromEntries(
    Object.entries(outputs.itemRules).map(([list, onFail]) => [
      list,
      { onFail } as ProfileItemRule,
    ]),
  );
  const validation = validationEnabled
    ? {
        ...(outputs.maxRetries !== null ? { maxRetries: outputs.maxRetries } : {}),
        ...(Object.keys(items).length ? { items } : {}),
      }
    : {};
  const streaming = {
    ...(outputs.streamMode ? { mode: outputs.streamMode } : {}),
    ...(outputs.streamThoughts ? {} : { streamThoughts: false }),
  };
  const spec: ProfileOutputsSpec = {
    ...(structured ? { structured: byOption?.written ?? structured.id } : {}),
    ...(Object.keys(validation).length ? { validation } : {}),
    ...(Object.keys(streaming).length ? { streaming } : {}),
  };
  return {
    ...(Object.keys(spec).length ? { outputs: spec } : {}),
    ...(structured ? { structured } : {}),
  };
}

function compileResumption(draft: StudioDraft, report: Report): ProfileTurnResumptionSpec {
  const turn = draft.turnBehaviour;
  // "Never" is written out, both lists: left out, the kernel offers every kind and continues two itself.
  if (!turn.resumeEnabled) return { allowContinue: [], autoContinue: [] };
  checkWhole(report, 'turnBehaviour', 'maxContinues', 'Max continues', turn.maxContinues, 1);
  const resumption: ProfileTurnResumptionSpec = {
    // Always written: left out, the kernel offers Continue on every kind.
    allowContinue: [...turn.allowContinue],
    // Written once it is the profile's own: left out, the kernel's list differs from any list written.
    ...(turn.autoContinueList === 'own' ? { autoContinue: [...turn.autoContinue] } : {}),
    ...(turn.maxContinues !== null ? { maxContinues: turn.maxContinues } : {}),
  };
  if (!draftResendsFailedCalls(draft)) return resumption;
  if (turn.partialReply === '') {
    report(
      'turnBehaviour',
      "Pick what happens to a failed call's words: Auto sends a failed call again.",
      'partialReply',
    );
    return resumption;
  }
  return { ...resumption, partialReply: turn.partialReply };
}

function compileTurnBehaviour(
  draft: StudioDraft,
  withResumption: boolean,
  report: Report,
): ProfileTurnBehaviourSpec | undefined {
  const turn = draft.turnBehaviour;
  const resumption = withResumption ? compileResumption(draft, report) : undefined;
  const spec: ProfileTurnBehaviourSpec = {
    ...(resumption ? { resumption } : {}),
    ...(turn.allowSteering ? {} : { allowSteering: false }),
    ...(turn.atStepLimit === 'answer' ? { atStepLimit: turn.atStepLimit } : {}),
  };
  return Object.keys(spec).length ? spec : undefined;
}

/**
 * Each line is checked by the kernel's labels rules and reported on the node that owns it. A line
 * edited beside a setting is written whenever it is worded and the profile's type takes it, with
 * the setting on or off: the kernel holds it either way, and so does a project's file.
 */
function compileLabels(
  draft: StudioDraft,
  facets: ReadonlySet<string>,
  allows: (path: string) => boolean,
  report: Report,
): LabelOverrides | undefined {
  const entries: Array<[nodeId: string, field: string, key: LabelKey, template: string]> = [];
  const shown = (facet: string) => facets.has(facet) || facets.has('labels');
  const { turnBehaviour: turn, guardrails, outputs } = draft;
  if (shown('turnBehaviour') && takesContinueInstruction(draft)) {
    entries.push([
      'turnBehaviour',
      'continueInstruction',
      'continue.instruction',
      turn.continueInstruction.trim(),
    ]);
  }
  if (shown('guardrails') && allows('identity.system')) {
    entries.push([
      'guardrails',
      'canaryBindNote',
      'canary.bind_note',
      guardrails.canaryBindNote.trim(),
    ]);
  }
  if (shown('guardrails') && allows('guardrails.quota')) {
    entries.push(['guardrails', 'quotaMessage', 'quota.exhausted', guardrails.quotaMessage.trim()]);
  }
  if (shown('outputs') && allows('outputs.validation')) {
    entries.push([
      'outputs',
      'repairGuidance',
      'repair.default_guidance',
      outputs.repairGuidance.trim(),
    ]);
  }
  if (shown('guardrails') && allows('guardrails.blockedReply')) {
    entries.push([
      'guardrails',
      'egressRepairGuidance',
      'egress.default_repair_guidance',
      guardrails.egressRepairGuidance.trim(),
    ]);
    entries.push([
      'guardrails',
      'egressRefusal',
      'egress.refusal',
      guardrails.egressRefusal.trim(),
    ]);
  }
  if (facets.has('labels')) {
    for (const [key, template] of Object.entries(draft.labels) as [LabelKey, string][]) {
      if (!INLINE_LABELS[key]) entries.push(['labels', key, key, template.trim()]);
    }
  }
  const labels: LabelOverrides = {};
  for (const [nodeId, field, key, template] of entries) {
    if (!template) continue;
    try {
      validateLabelOverrides({ [key]: template }, 'Profile labels');
      labels[key] = template;
    } catch (err) {
      report(nodeId, describeError(err), field);
    }
  }
  return Object.keys(labels).length ? labels : undefined;
}

function compileQuota(guardrails: GuardrailsDraft, report: Report): ProfileGuardrailsSpec['quota'] {
  if (!guardrails.quotaEnabled) return undefined;
  if (guardrails.quotaPerDay === null) {
    report('guardrails', 'Quota needs turns per day.', 'quotaPerDay');
    return undefined;
  }
  checkWhole(report, 'guardrails', 'quotaPerDay', 'Quota per day', guardrails.quotaPerDay, 1);
  return { perDay: guardrails.quotaPerDay };
}

function compileBlockedReply(
  guardrails: GuardrailsDraft,
  report: Report,
): ProfileGuardrailsSpec['blockedReply'] {
  checkWhole(
    report,
    'guardrails',
    'blockedReplyMaxRetries',
    'Blocked reply max retries',
    guardrails.blockedReplyMaxRetries,
    0,
  );
  const spec = {
    ...(guardrails.blockedReplyOnBlock ? { onBlock: guardrails.blockedReplyOnBlock } : {}),
    ...(guardrails.blockedReplyMaxRetries !== null
      ? { maxRetries: guardrails.blockedReplyMaxRetries }
      : {}),
  };
  return Object.keys(spec).length ? spec : undefined;
}

/** The network guardrail `guardrails` compiles to, which a draft's runs keep to: what a connection test sends. */
export function draftNetwork(guardrails: GuardrailsDraft): ProfileGuardrailsSpec['network'] {
  return compileNetwork(guardrails, () => {});
}

function compileNetwork(
  guardrails: GuardrailsDraft,
  report: Report,
): ProfileGuardrailsSpec['network'] {
  const hosts = guardrails.allowedHosts.map((host) => host.trim());
  const blank = hosts.indexOf('');
  if (blank !== -1) {
    report('guardrails', 'Allowed hosts cannot be blank.', 'allowedHosts', blank);
  }
  const schemes = cleanList(guardrails.allowedSchemes);
  if (!guardrails.allowPrivateNetworks && !hosts.length && !schemes.length) return undefined;
  return {
    ...(guardrails.allowPrivateNetworks ? { allowPrivateNetworks: true } : {}),
    ...(hosts.length ? { allowedHosts: hosts } : {}),
    ...(schemes.length ? { allowedSchemes: schemes } : {}),
  };
}

/** What the detector lets through, where it differs from the kernel's: omitted when it does not. */
function compileUrlAllow(
  detector: UrlDetector,
  allow: UrlAllowDraft,
  report: Report,
): UrlAllow | undefined {
  const hosts = allow.hosts.map((host) => host.trim());
  const blank = hosts.indexOf('');
  if (blank !== -1) {
    report('guardrails', 'Allowed hosts cannot be blank.', `allow.${detector}.hosts`, blank);
  }
  const named = hosts.filter(Boolean);
  const spec: UrlAllow = {
    ...(named.length ? { hosts: named } : {}),
    ...(allow.fromTools ? {} : { fromTools: false }),
  };
  return Object.keys(spec).length ? spec : undefined;
}

/**
 * What is wrong with the builder's patterns, as the builder reads it: a pattern by its place in
 * the list, where the kernel names it by its path in the profile.
 */
function patternIssue(
  drafts: readonly PatternDraft[],
  patterns: readonly HostPattern[],
): string | undefined {
  for (const [index, draft] of drafts.entries()) {
    const which = `Pattern ${index + 1}`;
    if (!draft.name.trim()) return `${which} needs a name.`;
    if (draft.kind === 'words') {
      if (!cleanList(draft.words).length) return `${which} needs a word to match.`;
    } else if (!draft.pattern) return `${which} needs a regular expression.`;
  }
  const problem = patternListProblem('', patterns);
  if (problem === undefined) return undefined;
  const at = /^\.patterns\[(\d+)\](?:\.(\w+))?:? (.*)$/s.exec(problem);
  if (!at) return problem.replace(/^\.patterns/, 'This');
  const [, index, setting, rest] = at;
  return `Pattern ${Number(index) + 1}${setting ? `, ${setting}` : ''}: ${rest}`;
}

/** The builder's patterns as the kernel takes them; what is wrong with one is reported at `field`. */
function compilePatterns(
  drafts: readonly PatternDraft[],
  field: string,
  report: Report,
): HostPattern[] {
  const patterns = drafts.map((draft): HostPattern => {
    const name = draft.name.trim();
    if (draft.kind === 'words') return { name, words: cleanList(draft.words) };
    const flags = draft.flags.trim();
    return { name, pattern: draft.pattern, ...(flags ? { flags } : {}) };
  });
  const problem = patternIssue(drafts, patterns);
  if (problem !== undefined) report('guardrails', problem, field);
  return patterns;
}

/** Whose patterns `detector` reads with, where that differs from Theorem's alone. */
function compileSource(
  detector: Detector,
  source: PatternSourceDraft | undefined,
  report: Report,
): Pick<DetectorConfig, 'theorem' | 'patterns' | 'hint'> {
  if (!source || !DETECTOR_META[detector].patterns) return {};
  const hint = compileHint(source.hint, `sources.${detector}.hint`, report);
  const patterns = compilePatterns(source.patterns, `sources.${detector}.patterns`, report);
  return {
    ...(source.theorem ? {} : { theorem: false }),
    ...(patterns.length ? { patterns } : {}),
    // A hint speaks for the builder's patterns, so it goes only beside some.
    ...(patterns.length && hint ? { hint } : {}),
  };
}

/** A hint as the kernel takes it, or `undefined` when the builder wrote none. */
function compileHint(draft: string, field: string, report: Report): string | undefined {
  const hint = draft.trim();
  if (!hint) return undefined;
  const problem = hintProblem('The retry hint', hint);
  if (problem !== undefined) report('guardrails', `${problem}.`, field);
  return hint;
}

/** Which tools' content a detector reads, as the kernel takes it; `undefined` when it reads everything. */
function compileContentOf(
  { reads, tools }: OwnDetectorDraft['contentOf'],
  field: string,
  report: Report,
): ContentOf | undefined {
  if (reads === 'everything') return undefined;
  const names = tools.map((name) => name.trim()).filter(Boolean);
  if (!names.length) {
    report('guardrails', 'Name at least one tool, or let this detector read everything.', field);
    return undefined;
  }
  return reads === 'only' ? { only: names } : { except: names };
}

/** What is wrong with the key of one of the builder's detectors; the kernel judges its form. */
function ownKeyIssue(key: string, boundaries: readonly Boundary[]): string | undefined {
  if (!key) return 'Give this detector a key, such as acme.codenames.';
  const sound = { label: key, action: 'flag', find: PATTERNS_PENDING };
  return detectProblem('Detect', { [key]: sound }, boundaries) === undefined
    ? undefined
    : 'A key is a namespace, a dot, and a name, in lower case letters, digits and _, such as acme.codenames.';
}

/** The builder's own detectors, each read at the boundaries of the profile it sets above `ignore`. */
function compileOwnDetectors(
  own: readonly OwnDetectorDraft[],
  boundaries: readonly Boundary[],
  report: Report,
): Record<string, HostDetectorConfig> {
  const spec: Record<string, HostDetectorConfig> = {};
  for (const [index, detector] of own.entries()) {
    const key = detector.key.trim();
    if (Object.hasOwn(spec, key)) {
      report('guardrails', `Detector ${key} is listed twice.`, 'own', index);
      continue;
    }
    const read = boundaries.filter((boundary) => detector.at[boundary] !== 'ignore');
    const hint = compileHint(detector.hint, `own.${index}.hint`, report);
    const patterns = compilePatterns(detector.patterns, `own.${index}.patterns`, report);
    const contentOf = compileContentOf(detector.contentOf, `own.${index}.contentOf`, report);
    const label = detector.label.trim();
    const keyed = ownKeyIssue(key, boundaries);
    if (keyed !== undefined) report('guardrails', keyed, 'own', index);
    if (!label) report('guardrails', 'Give this detector a name.', `own.${index}.label`);
    if (!read.length) {
      report('guardrails', 'Pick what a match does. It is ignored now.', `own.${index}.at`);
    }
    // Each is said above in the builder's words, so the kernel is not asked to say it again.
    if (keyed !== undefined || !label || !read.length) continue;
    spec[key] = {
      label,
      at: Object.fromEntries(read.map((boundary) => [boundary, detector.at[boundary]])),
      patterns,
      ...(contentOf ? { contentOf } : {}),
      ...(hint ? { hint } : {}),
    };
  }
  return spec;
}

/** A `find` that stands for patterns not yet compiled, while the rest of a detector is checked. */
const PATTERNS_PENDING = () => [];

/**
 * `detect` as it can be checked before its patterns are compiled: the run's server compiles them
 * as it registers the profile, so here each list is left out and checked on its own.
 */
function withoutPatterns(detect: DetectSpec | undefined): DetectSpec | undefined {
  if (detect === undefined || typeof detect === 'string') return detect;
  return Object.fromEntries(
    Object.entries(detect as Record<string, DetectorRule | HostDetectorConfig>).map(
      ([key, rule]) => {
        if (typeof rule === 'string' || rule.patterns === undefined) return [key, rule];
        const { patterns: _patterns, ...rest } = rule;
        if (key.includes('.')) return [key, { ...rest, find: PATTERNS_PENDING }];
        // A hint goes with the patterns left out, and `compileHint` has checked it.
        const { hint: _hint, ...settings } = rest;
        return [key, settings];
      },
    ),
  ) as DetectSpec;
}

/** `profile` as it can be defined here, before the run's server compiles its patterns. */
export function uncompiled<P extends ProfileDefinition>(profile: P): P {
  const { guardrails } = profile;
  if (!guardrails || !('detect' in guardrails) || guardrails.detect === undefined) return profile;
  return {
    ...profile,
    guardrails: { ...guardrails, detect: withoutPatterns(guardrails.detect) },
  };
}

/**
 * The actions that differ from the defaults, at the boundaries the profile has; what each URL
 * detector that reads one of them lets through; whose patterns each detector reads with; and the
 * builder's own detectors.
 */
function compileDetect(
  guardrails: Pick<GuardrailsDraft, 'detect' | 'allow' | 'innocentNames' | 'sources' | 'own'>,
  boundaries: readonly Boundary[],
  report: Report,
): DetectSpec | undefined {
  const { detect } = guardrails;
  const spec: Record<string, DetectorConfig | HostDetectorConfig> = {};
  for (const detector of DETECTORS) {
    const changed = boundaries.filter(
      (boundary) => detect[detector][boundary] !== DETECT_DEFAULTS[detector][boundary],
    );
    const reads = boundaries.some((boundary) => detect[detector][boundary] !== 'ignore');
    const allow = reads ? compileAllow(detector, guardrails, report) : undefined;
    const source = compileSource(detector, guardrails.sources[detector], report);
    if (!changed.length && !allow && !Object.keys(source).length) continue;
    spec[detector] = {
      ...(changed.length
        ? {
            at: Object.fromEntries(
              changed.map((boundary) => [boundary, detect[detector][boundary]]),
            ),
          }
        : {}),
      ...source,
      ...(allow ? { allow } : {}),
    };
  }
  Object.assign(spec, compileOwnDetectors(guardrails.own, boundaries, report));
  const problem = detectProblem('Detect', withoutPatterns(spec as DetectSpec), boundaries);
  if (problem !== undefined) report('guardrails', problem, 'detect');
  return Object.keys(spec).length ? (spec as DetectSpec) : undefined;
}

/** What `detector` lets through: addresses, names, or for most detectors nothing. */
function compileAllow(
  detector: Detector,
  guardrails: Pick<GuardrailsDraft, 'allow' | 'innocentNames'>,
  report: Report,
): UrlAllow | NameAllow | undefined {
  if (isUrlDetector(detector)) return compileUrlAllow(detector, guardrails.allow[detector], report);
  if (DETECTOR_META[detector].allow !== 'names') return undefined;
  const names = guardrails.innocentNames.map((name) => name.trim());
  const blank = names.indexOf('');
  if (blank !== -1) report('guardrails', 'Allowed names cannot be blank.', 'innocentNames', blank);
  const named = names.filter(Boolean);
  return named.length ? { names: named } : undefined;
}

function isUrlDetector(detector: Detector): detector is UrlDetector {
  return DETECTOR_META[detector].allow === 'urls';
}

function compileTaint(guardrails: GuardrailsDraft): ProfileGuardrailsSpec['taint'] {
  const {
    taintWrite: write,
    taintDestructive: destructive,
    taintRemoteDestination: remoteDestination,
  } = guardrails;
  if (!write && !destructive && !remoteDestination) return undefined;
  return {
    ...(write || destructive
      ? {
          afterRemoteRead: {
            ...(write ? { write } : {}),
            ...(destructive ? { destructive } : {}),
          },
        }
      : {}),
    ...(remoteDestination ? { remoteDestination } : {}),
  };
}

function compileGuardrails(
  guardrails: GuardrailsDraft,
  report: Report,
  boundaries: readonly Boundary[] = BOUNDARIES,
): ProfileGuardrailsSpec | undefined {
  const parts: ProfileGuardrailsSpec = {
    detect: compileDetect(guardrails, boundaries, report),
    quota: compileQuota(guardrails, report),
    blockedReply: compileBlockedReply(guardrails, report),
    ...(guardrails.speech ? { speech: guardrails.speech } : {}),
    network: compileNetwork(guardrails, report),
    taint: compileTaint(guardrails),
  };
  const spec = Object.fromEntries(
    Object.entries(parts).filter(([, value]) => value !== undefined),
  ) as ProfileGuardrailsSpec;
  return Object.keys(spec).length ? spec : undefined;
}

function compileObservability(
  observability: ObservabilityDraft,
  report: Report,
): ProfileObservabilitySpec | undefined {
  // why: a profile that writes this block is read with the kernel's defaults for one that does.
  const defaults = resolveObservabilityPolicy({});
  const { writeTo } = observability;
  const { sampleRate } = observability;
  if (!(Number.isFinite(sampleRate) && sampleRate >= 0 && sampleRate <= 1)) {
    report('observability', 'Sample rate must be between 0 and 1.', 'sampleRate');
  }
  if (observability.retainForDays !== null && !Number.isFinite(observability.retainForDays)) {
    report('observability', 'Retain for days must be a number.', 'retainForDays');
  }
  if (
    observability.rotateAfterMiB !== null &&
    !(Number.isFinite(observability.rotateAfterMiB) && observability.rotateAfterMiB > 0)
  ) {
    report('observability', 'Rotate after MiB must be more than zero.', 'rotateAfterMiB');
  }
  const resource = recordField(observability.resourceJson, isAny, () => {
    report('observability', 'Resource must be a JSON object.', 'resourceJson');
  });

  const include = Object.fromEntries(
    Object.entries(observability.include).filter(
      ([name, on]) => on !== defaults.include[name as keyof typeof defaults.include],
    ),
  );
  const scrub = Object.fromEntries(
    Object.entries(observability.scrub).filter(
      ([name, on]) => on !== defaults.scrub[name as keyof typeof defaults.scrub],
    ),
  );
  const spec: ProfileObservabilitySpec = {
    writeTo,
    ...(sampleRate !== defaults.sampleRate ? { sampleRate } : {}),
    ...(Object.keys(include).length ? { include } : {}),
    ...(Object.keys(scrub).length ? { scrub } : {}),
    ...(observability.retainForDays !== null ? { retainForDays: observability.retainForDays } : {}),
    ...(observability.rotateAfterMiB !== null
      ? { rotateAfterMiB: observability.rotateAfterMiB }
      : {}),
    ...(resource
      ? { resource: resource as NonNullable<ProfileObservabilitySpec['resource']> }
      : {}),
  };
  return Object.keys(spec).length ? spec : undefined;
}

/** The image types a reference link may name, by its file extension. */
const REFERENCE_LINK_MIMES: Record<string, string> = {
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  webp: 'image/webp',
  gif: 'image/gif',
};

/** A link's image type, from its path's extension; undefined unless it is an http(s) image link. */
function referenceLinkMime(uri: string): string | undefined {
  if (!URL.canParse(uri)) return undefined;
  const url = new URL(uri);
  if (url.protocol !== 'https:' && url.protocol !== 'http:') return undefined;
  const extension = url.pathname.split('.').pop()?.toLowerCase() ?? '';
  return REFERENCE_LINK_MIMES[extension];
}

type PinnedReference = NonNullable<ProfileImageSpec['references']>[number];

function compileReferences(
  references: readonly ImageReferenceDraft[],
  report: Report,
): PinnedReference[] {
  return references.flatMap((reference, index): PinnedReference[] => {
    if ('data' in reference) {
      if (reference.mimeType.startsWith('image/') && reference.data) {
        return [{ mimeType: reference.mimeType, data: reference.data, name: reference.name }];
      }
      report('image', `${reference.name || 'A reference'} is not an image.`, 'references', index);
      return [];
    }
    const uri = reference.uri.trim();
    const mimeType = referenceLinkMime(uri);
    if (mimeType) return [{ mimeType, uri, ...(reference.name ? { name: reference.name } : {}) }];
    report(
      'image',
      uri
        ? 'Link to a .png, .jpg, .webp or .gif image over http(s).'
        : 'Add a link or remove the reference.',
      'references',
      index,
    );
    return [];
  });
}

function compileImage(image: ImageDraft, report: Report): ProfileImageSpec {
  checkWhole(report, 'image', 'n', 'Images per request', image.n, 1);
  checkWhole(report, 'image', 'seed', 'Seed', image.seed, 0);
  checkWhole(report, 'image', 'outputCompression', 'Compression', image.outputCompression, 0);
  if (image.outputCompression !== null && image.outputCompression > 100) {
    report('image', 'Compression goes from 0 to 100.', 'outputCompression');
  }
  const references = compileReferences(image.references, report);
  return {
    ...(image.aspectRatio.trim() ? { aspectRatio: image.aspectRatio.trim() } : {}),
    ...(image.resolution.trim() ? { resolution: image.resolution.trim() } : {}),
    ...(image.mimeType.trim() ? { mimeType: image.mimeType.trim() } : {}),
    ...(image.quality.trim() ? { quality: image.quality.trim() } : {}),
    ...(image.background.trim() ? { background: image.background.trim() } : {}),
    ...(image.n !== null ? { n: image.n } : {}),
    ...(image.seed !== null ? { seed: image.seed } : {}),
    ...(image.outputCompression !== null ? { outputCompression: image.outputCompression } : {}),
    ...(image.includeText ? { includeText: true } : {}),
    ...(references.length ? { references } : {}),
  };
}

function compileSpeech(speech: SpeechDraft, draft: StudioDraft, report: Report): ProfileSpeechSpec {
  const { format } = speech;
  if (format) {
    const refused = draft.modelBindings.find(
      (binding) =>
        isGoogleRoute(modelRoute(draft.providers, 'speech', binding)) &&
        !(GOOGLE_SPEECH_FORMATS as readonly string[]).includes(format),
    );
    if (refused) {
      report(
        'speech',
        `Google doesn't make ${format}; ${refused.modelId} is on ${refused.provider}.`,
        'format',
      );
    }
  }
  const onGoogle = draft.modelBindings.find((binding) =>
    isGoogleRoute(modelRoute(draft.providers, 'speech', binding)),
  );
  if (onGoogle && !speech.voice.trim()) {
    report(
      'speech',
      `Gemini needs a voice to speak; ${onGoogle.modelId} is on ${onGoogle.provider}.`,
      'voice',
    );
  }
  const { speed } = speech;
  return {
    ...(speech.voice.trim() ? { voice: speech.voice.trim() } : {}),
    ...(speech.style.trim() ? { style: speech.style.trim() } : {}),
    ...(speed !== null ? { speed } : {}),
    ...(format ? { format } : {}),
  };
}

/** What a resumed call opens with; it needs resumption on, and the wait needs a prompt. */
function compileResumed(live: LiveDraft, report: Report): ProfileLiveSpec['resumed'] {
  checkWhole(report, 'live', 'resumedAfterMs', 'Away for', live.resumedAfterMs, 0);
  const prompt = live.resumedPrompt.trim();
  if (prompt && !live.sessionResumption) {
    report('live', 'A resume prompt needs Resumption on.', 'resumedPrompt');
  }
  if (!prompt) {
    if (live.resumedAfterMs !== null) {
      report('live', 'Away for needs a resume prompt.', 'resumedAfterMs');
    }
    return undefined;
  }
  return { prompt, ...(live.resumedAfterMs !== null ? { afterMs: live.resumedAfterMs } : {}) };
}

function compileLive(live: LiveDraft, report: Report, on: StudioRunsOn): ProfileLiveSpec {
  if (!live.ingressAudio && !live.ingressVideo && !live.ingressText) {
    report('live', 'Turn on at least one ingress channel.');
  }
  checkWhole(
    report,
    'live',
    'vadPrefixPaddingMs',
    'VAD prefix padding',
    live.vadPrefixPaddingMs,
    0,
  );
  checkWhole(
    report,
    'live',
    'vadSilenceDurationMs',
    'VAD silence duration',
    live.vadSilenceDurationMs,
    0,
  );

  if (live.contextCompression)
    checkCompression(live, report, on.mode === 'demo' ? on.keys.liveInputTokens : undefined);
  const resumed = compileResumed(live, report);

  const channels = {
    audio: live.ingressAudio,
    video: live.ingressVideo,
    text: live.ingressText,
  };
  const ingress = Object.fromEntries(
    Object.entries(channels).filter(
      ([channel, on]) => on !== liveIngressChannelDefault(channel as keyof typeof channels),
    ),
  );
  const vad = {
    ...(live.vadActivityHandling ? { activityHandling: live.vadActivityHandling } : {}),
    ...(live.vadStartSensitivity ? { startSensitivity: live.vadStartSensitivity } : {}),
    ...(live.vadEndSensitivity ? { endSensitivity: live.vadEndSensitivity } : {}),
    ...(live.vadPrefixPaddingMs !== null ? { prefixPaddingMs: live.vadPrefixPaddingMs } : {}),
    ...(live.vadSilenceDurationMs !== null ? { silenceDurationMs: live.vadSilenceDurationMs } : {}),
  };
  const transcription = {
    ...(live.transcriptionInput ? { input: true } : {}),
    ...(live.transcriptionOutput ? { output: true } : {}),
  };
  return {
    ...(Object.keys(ingress).length ? { ingress } : {}),
    ...(live.voice.trim() ? { voice: live.voice.trim() } : {}),
    ...(Object.keys(vad).length ? { vad } : {}),
    ...(live.sessionResumption ? { sessionResumption: true } : {}),
    ...(live.greeting.trim() ? { greeting: live.greeting.trim() } : {}),
    ...(resumed ? { resumed } : {}),
    ...(live.contextCompression ? { contextCompression: contextCompression(live) } : {}),
    ...(Object.keys(transcription).length ? { transcription } : {}),
  };
}

/** Whole numbers, the target below the trigger, and on lent keys both within the session they hold. */
function checkCompression(live: LiveDraft, report: Report, held: number | undefined): void {
  checkWhole(
    report,
    'live',
    'compressionTriggerTokens',
    'Compression trigger',
    live.compressionTriggerTokens,
    1,
  );
  checkWhole(
    report,
    'live',
    'compressionTargetTokens',
    'Compression target',
    live.compressionTargetTokens,
    1,
  );
  const trigger = live.compressionTriggerTokens;
  const target = live.compressionTargetTokens;
  const cap = held?.toLocaleString('en-US');
  if (held !== undefined && trigger !== null && trigger > held) {
    report(
      'live',
      `Compression trigger can't exceed the ${cap} input tokens a session holds on these keys.`,
      'compressionTriggerTokens',
    );
  }
  if (
    target !== null &&
    ((trigger !== null && target >= trigger) ||
      (held !== undefined && trigger === null && target >= held))
  ) {
    report(
      'live',
      trigger !== null
        ? 'Compression target must be below the trigger.'
        : `Compression target must be below the ${cap} input tokens a session holds on these keys.`,
      'compressionTargetTokens',
    );
  }
}

/** A blank number is left to the provider. */
function contextCompression(live: LiveDraft): LiveContextCompressionSpec {
  const trigger = live.compressionTriggerTokens;
  const target = live.compressionTargetTokens;
  return {
    ...(trigger !== null ? { triggerTokens: trigger } : {}),
    slidingWindow: target !== null ? { targetTokens: target } : {},
  };
}

/** `root` without the value at `segments`; its parents stay, even if left empty. */
function withoutPath(
  root: Record<string, unknown>,
  segments: readonly string[],
): Record<string, unknown> {
  const [head, ...rest] = segments;
  const { [head]: child, ...others } = root;
  if (!rest.length || child === null || typeof child !== 'object') {
    return others;
  }
  return { ...others, [head]: withoutPath(child as Record<string, unknown>, rest) };
}

/** Drop what the type may not set (`PROFILE_FIELD_SCOPE`); the draft keeps it across type changes. */
function omitOutOfScope(profile: Record<string, unknown> & { type: StudioProfileType }) {
  let out: Record<string, unknown> = profile;
  for (const { path } of outOfScopeFields(profile)) {
    out = withoutPath(out, path.split('.'));
  }
  return out as StudioProfileDefinition;
}

/** The draft's decision questions, each problem reported on the Decision facet. */
function compileQuestions(
  decision: DecisionDraft,
  report: Report,
): Record<string, DecisionQuestion> {
  const questions: Record<string, DecisionQuestion> = Object.create(null);
  if (decision.questionsBuilt) return questions;
  if (!decision.questions.length) {
    report('decision', 'Add at least one question.', 'questions');
  }
  decision.questions.forEach((question, index) => {
    const fail = (message: string) => report('decision', message, 'questions', index);
    const id = question.id.trim();
    const instructions = question.instructions.trim();
    if (!id) fail('Each question needs an id.');
    else if (Object.hasOwn(questions, id)) {
      fail(`Question id '${id}' is used twice.`);
    }
    if (!instructions) fail(`Question '${id || index + 1}' needs instructions.`);
    const rows = question.criteria.map((row) => ({
      label: row.label.trim(),
      text: row.text.trim(),
    }));
    if (!id || !instructions) return;
    if (question.type === 'box') {
      const image = question.image?.trim();
      questions[id] = { type: 'box', instructions, ...(image ? { image } : {}) };
      return;
    }
    if (question.type === 'score') {
      if (rows.length < 2 || rows.some((row) => !row.text)) {
        fail(`Score '${id}' needs at least two levels, each described.`);
      }
      questions[id] = {
        type: 'score',
        instructions,
        criteria: rows.map((row) => row.text),
      };
      return;
    }
    const labelled: Record<string, DecisionEntry> = Object.create(null);
    for (const row of rows) {
      if (!row.label) fail(`Every option of '${id}' needs a label.`);
      else if (Object.hasOwn(labelled, row.label)) {
        fail(`Option '${row.label}' of '${id}' is used twice.`);
      } // A label says enough on its own; its description, when given, says when to pick it.
      else labelled[row.label] = row.text || row.label;
    }
    if (question.type === 'choice') {
      if (rows.length < 2) fail(`Choice '${id}' needs at least two options.`);
      questions[id] = { type: 'choice', instructions, criteria: labelled };
    } else {
      questions[id] = {
        type: 'noul',
        instructions,
        ...(rows.length ? { criteria: labelled } : {}),
      };
    }
  });
  return questions;
}

const IMAGE_NAME = /^[a-z0-9_]+$/;
const IMAGE_MIME_TYPES: readonly string[] = ['image/png', 'image/jpeg'];

/** The draft's pictures by reference, and every reference a question writes checked against them. */
function compileDecisionImages(
  decision: DecisionDraft,
  report: Report,
): Record<string, DecisionAsset> {
  const images: Record<string, DecisionAsset> = Object.create(null);
  decision.images.forEach((image, index) => {
    const fail = (message: string) => report('decision', message, 'images', index);
    const name = image.name.trim();
    const reference = `<${name}>`;
    if (!IMAGE_NAME.test(name)) fail('Name an image with lowercase letters, digits, and _.');
    else if (Object.hasOwn(images, reference)) fail(`Image ${reference} is used twice.`);
    else if (!IMAGE_MIME_TYPES.includes(image.mimeType) || !image.data)
      fail(`${reference} is not a PNG or JPEG.`);
    else
      images[reference] = {
        mimeType: image.mimeType as DecisionAsset['mimeType'],
        data: image.data,
      };
  });
  decision.questions.forEach((question, index) => {
    const named = [...question.instructions.matchAll(/<[a-z0-9_]+>/g)].map(([each]) => each);
    const image = question.type === 'box' ? question.image?.trim() : undefined;
    if (image?.startsWith('<')) named.push(image);
    for (const reference of new Set(named)) {
      if (!Object.hasOwn(images, reference))
        report('decision', `No image is named ${reference}.`, 'questions', index);
    }
  });
  return images;
}

function compileProfileOptions(
  draft: StudioDraft,
  facets: Set<string>,
  report: Report,
): Pick<ProfileDefinitionBase, 'observability' | 'labels'> {
  const observability = facets.has('observability')
    ? compileObservability(draft.observability, report)
    : undefined;
  const labels = compileLabels(draft, facets, (path) => draftAllows(draft, path), report);
  return {
    ...(observability ? { observability } : {}),
    ...(labels ? { labels } : {}),
  };
}

function checkDecisionIdentity(draft: StudioDraft, report: Report): string {
  const { decision } = draft;
  const contract = decision.contract.trim();
  if (!contract) report('decision', 'Contract is required.', 'contract');
  return contract;
}

/** What a decision may hold on lent keys, each limit reported on the field it bounds. */
function checkLentDecision(
  draft: StudioDraft,
  questions: Record<string, DecisionQuestion>,
  keys: LentKeys,
  report: Report,
): void {
  const limits = keys.decision;
  const { decision, identity } = draft;
  const over = (text: string, most: number) => text.trim().length > most;
  if (over(decision.contract, limits.idChars)) {
    report(
      'decision',
      `Contract is limited to ${limits.idChars} characters on these keys.`,
      'contract',
    );
  }
  if (over(identity.agentId, limits.idChars)) {
    report(
      'identity',
      `Profile id is limited to ${limits.idChars} characters on these keys.`,
      'agentId',
    );
  }
  if (over(identity.handle, limits.nameChars)) {
    report(
      'identity',
      `Handle is limited to ${limits.nameChars} characters on these keys.`,
      'handle',
    );
  }
  const binding = draft.modelBindings[0];
  if (binding) {
    const nodeId = modelBindingNodeId(binding.key);
    if (binding.timeoutMs !== null && binding.timeoutMs > limits.timeoutMs) {
      report(nodeId, `Timeout is limited to ${limits.timeoutMs} ms on these keys.`, 'timeoutMs');
    }
    if (over(binding.modelId, limits.nameChars)) {
      report(
        nodeId,
        `Model id is limited to ${limits.nameChars} characters on these keys.`,
        'modelId',
      );
    }
    if (over(binding.apiId, limits.idChars)) {
      report(
        nodeId,
        `API model is limited to ${limits.idChars} characters on these keys.`,
        'apiId',
      );
    }
  }
  if (decision.maxStateBytes !== null && decision.maxStateBytes > limits.stateBytes) {
    report(
      'decision',
      `These keys take at most ${limits.stateBytes} bytes of state.`,
      'maxStateBytes',
    );
  }
  if (decision.questions.length > limits.questions) {
    report('decision', `These keys ask at most ${limits.questions} questions.`, 'questions');
  }
  if (decision.images.length > limits.images) {
    report('decision', `These keys send at most ${limits.images} images.`, 'images');
  }
  decision.images.forEach((image, index) => {
    if (Math.floor((image.data.length * 3) / 4) > limits.imageBytes) {
      report(
        'decision',
        `Each image is limited to ${limits.imageBytes} bytes on these keys.`,
        'images',
        index,
      );
    }
  });
  decision.questions.forEach((question, index) => {
    const fail = (message: string) => report('decision', message, 'questions', index);
    if (over(question.id, limits.nameChars)) {
      fail(`Question ids are limited to ${limits.nameChars} characters on these keys.`);
    }
    if (question.type === 'box' && limits.images === 0) {
      fail('These keys take no images, so a Box question has nothing to read.');
    }
    if (over(question.instructions, limits.instructionsChars)) {
      fail(`Instructions are limited to ${limits.instructionsChars} characters on these keys.`);
    }
    if (question.criteria.length > limits.criteria) {
      fail(`A question has at most ${limits.criteria} options or levels on these keys.`);
    }
    if (question.criteria.some((row) => over(row.text, limits.criterionChars))) {
      fail(`Each option or level is limited to ${limits.criterionChars} characters on these keys.`);
    }
    if (question.criteria.some((row) => over(row.label, limits.nameChars))) {
      fail(`Option labels are limited to ${limits.nameChars} characters on these keys.`);
    }
    const compiled = questions[question.id.trim()];
    const violation =
      binding &&
      compiled &&
      keys.questionViolation(modelRoute(draft.providers, 'decision', binding), compiled);
    if (violation) fail(violation);
  });
}

function compileDecision(
  draft: StudioDraft,
  report: Report,
  on: StudioRunsOn,
): Omit<CompiledStudio, 'agentId' | 'providers'> {
  const { decision } = draft;
  const facets = new Set<string>(draftFacets(draft));
  const contract = checkDecisionIdentity(draft, report);
  if (draft.modelBindings.length !== 1) {
    report('models', 'A decision needs exactly one model binding.');
  }
  const binding = draft.modelBindings[0];
  const nodeId = binding ? modelBindingNodeId(binding.key) : 'models';
  if (binding) {
    checkBindingRoute(binding, 'decision', draft.providers, report);
    checkOptions(binding, draft.providers, 'decision', nodeId, report);
    if (!binding.modelId.trim()) {
      report(nodeId, 'Model id is required.', 'modelId');
    }
    checkWhole(report, nodeId, 'timeoutMs', 'Timeout', binding.timeoutMs, 1);
  }
  const limits = binding ? compileLimits(binding, nodeId, report) : undefined;
  checkWhole(report, 'decision', 'maxStateBytes', 'Max state', decision.maxStateBytes, 1);
  const questions = compileQuestions(decision, report);
  const images = compileDecisionImages(decision, report);
  if (on.mode === 'demo') checkLentDecision(draft, questions, on.keys, report);
  const profile: DecisionProfileDefinition = {
    type: 'decision',
    id: draft.identity.agentId.trim(),
    identity: { handle: draft.identity.handle.trim() },
    models: binding
      ? {
          [binding.modelId.trim()]: {
            protocol: binding.protocol,
            provider: binding.provider,
            apiId: binding.apiId.trim(),
            ...(Object.keys(binding.options).length ? { options: binding.options } : {}),
            ...(binding.keySlot || draft.models.key
              ? { keySlot: binding.keySlot || draft.models.key }
              : {}),
            ...(binding.fallbackKeySlot ? { fallbackKeySlot: binding.fallbackKeySlot } : {}),
            ...(binding.timeoutMs !== null ? { timeoutMs: binding.timeoutMs } : {}),
            ...(limits ? { limits } : {}),
          },
        }
      : {},
    inputs: {
      state: 'json',
      ...(decision.maxStateBytes !== null ? { maxStateBytes: decision.maxStateBytes } : {}),
    },
    decision: { contract },
    ...compileProfileOptions(draft, facets, report),
  };
  return {
    profile,
    customTools: [],
    ...(decision.questionsBuilt ? {} : { questions }),
    ...(Object.keys(images).length ? { images: { ...images } } : {}),
  };
}

/** A host: its custom tools, called directly, and the guardrails, trace, and labels a host keeps. */
function compileHost(
  draft: StudioDraft,
  report: Report,
  agentIdOf: AgentIdOf,
  agentInputOf: AgentToolInputOf,
): Omit<CompiledStudio, 'agentId' | 'providers'> {
  const facets = new Set<string>(draftFacets(draft));
  const { customTools, tools } = compileTools(
    draft,
    (path) => draftAllows(draft, path),
    report,
    agentIdOf,
    agentInputOf,
  );
  if (!customTools.length) {
    report('tools', 'Add at least one tool: a host runs only its tools.');
  }
  const guardrails = facets.has('guardrails')
    ? compileGuardrails(draft.guardrails, report, TOOL_BOUNDARIES)
    : undefined;
  const profile = omitOutOfScope({
    type: 'host',
    id: draft.identity.agentId.trim(),
    tools,
    ...(guardrails ? { guardrails } : {}),
    ...compileProfileOptions(draft, facets, report),
  });
  return { profile, customTools };
}

function assemble(
  draft: StudioDraft,
  type: StudioTurnProfileType,
  report: Report,
  on: StudioRunsOn,
  agentIdOf: AgentIdOf,
  agentInputOf: AgentToolInputOf,
): Omit<CompiledStudio, 'agentId' | 'providers'> {
  const facets = new Set<string>(draftFacets(draft));
  const allows = (path: string) => draftAllows(draft, path);
  const { system, code, person } = compilePrompt(draft, report);
  const modelFields = compileModels(draft, type, report, agentIdOf);
  const { outputs, structured } = facets.has('outputs')
    ? compileOutputs(draft.outputs, allows('outputs.structured'), report)
    : {};
  const { customTools, tools } = facets.has('tools')
    ? compileTools(draft, allows, report, agentIdOf, agentInputOf)
    : { customTools: [] };
  const turnBehaviour = facets.has('turnBehaviour')
    ? compileTurnBehaviour(draft, allows('turnBehaviour.resumption'), report)
    : undefined;
  const guardrails = facets.has('guardrails')
    ? compileGuardrails(draft.guardrails, report)
    : undefined;

  const profile = omitOutOfScope({
    type,
    id: draft.identity.agentId.trim(),
    identity: {
      handle: draft.identity.handle.trim(),
      ...(code ? { options: code } : {}),
      ...(system ? { system } : {}),
    },
    ...modelFields,
    ...(facets.has('image') ? { image: compileImage(draft.image, report) } : {}),
    ...(facets.has('speech') ? { speech: compileSpeech(draft.speech, draft, report) } : {}),
    ...(facets.has('live') ? { live: compileLive(draft.live, report, on) } : {}),
    ...(tools ? { tools } : {}),
    ...(!facets.has('inputs')
      ? {}
      : type === 'live'
        ? compileLiveInputs(draft.inputs, person, report)
        : { inputs: compileInputs(draft.inputs, person, type, report) }),
    ...(outputs ? { outputs } : {}),
    ...(turnBehaviour ? { turnBehaviour } : {}),
    ...(guardrails ? { guardrails } : {}),
    ...compileProfileOptions(draft, facets, report),
  });
  return { profile, customTools, ...(structured ? { structured } : {}) };
}

/**
 * Every issue is reported, not just the first. `agentIdOf` and `agentInputOf` resolve the
 * agents a workspace draft names.
 */
export function compileStudio(
  draft: StudioDraft,
  on: StudioRunsOn,
  agentIdOf: AgentIdOf = NO_AGENTS,
  agentInputOf: AgentToolInputOf = NO_AGENT_INPUTS,
): StudioCompileResult {
  const issues: StudioIssue[] = [];
  const report: Report = (nodeId, message, field, index) => {
    issues.push({
      nodeId,
      message,
      ...(field !== undefined ? { field } : {}),
      ...(index !== undefined ? { index } : {}),
    });
  };

  checkIdentity(draft, report);
  const keySlots = new Set(
    [
      draft.models.key,
      draft.models.fallbackKey,
      ...draft.modelBindings.flatMap((binding) => {
        const { keySlot, fallbackKeySlot } = bindingSlots(draft, binding);
        return [keySlot, fallbackKeySlot];
      }),
    ].filter(Boolean),
  );
  if (keySlots.size > STUDIO_KEY_SLOT_CAP) {
    report('models', 'The studio supports up to 32 key slots.', 'key');
  }
  const type = draft.identity.profileType;
  if (!type) {
    report('identity', 'Pick a profile type.', 'profileType');
    return { ok: false, issues };
  }
  if (type !== 'host') {
    for (const binding of draft.modelBindings) {
      if (!binding.apiId.trim()) continue;
      const violation = modelBindingViolation(
        { ...modelRoute(draft.providers, type, binding), builtInTools: binding.builtInTools },
        on,
      );
      if (violation) {
        report(modelBindingNodeId(binding.key), violation.message, violation.field);
      }
    }
  }
  const compiled =
    type === 'decision'
      ? compileDecision(draft, report, on)
      : type === 'host'
        ? compileHost(draft, report, agentIdOf, agentInputOf)
        : assemble(draft, type, report, on, agentIdOf, agentInputOf);
  if (issues.length) return { ok: false, issues };

  try {
    defineProfile(uncompiled(compiled.profile));
  } catch (err) {
    if (!(err instanceof TheoremError)) throw err;
    return {
      ok: false,
      issues: [{ nodeId: 'identity', message: err.message }],
    };
  }
  return { ok: true, agentId: compiled.profile.id, providers: draft.providers, ...compiled };
}
