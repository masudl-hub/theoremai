import type { z } from 'zod';
import { TOOL_BOUNDARIES } from '../../guardrails/boundaries.ts';
import { detectProblem } from '../../guardrails/detectors.ts';
import { errorKind, TheoremError } from '../../guardrails/error.ts';
import {
  HOST_LABEL_KEYS,
  type LabelOverrides,
  labelText,
  validateLabelOverrides,
} from '../../guardrails/labels.ts';
import {
  BLOCKED_REPLY_ON_BLOCK,
  type BlockedReplySpec,
  type DecisionGuardrailsSpec,
  type HostGuardrailsSpec,
  LIVE_SPEECH_MODES,
  type ProfileGuardrailsSpec,
  TAINT_GATES,
  type TaintGuardrailSpec,
} from '../../guardrails/types.ts';
import { resolveObservabilityPolicy } from '../../observability/resolve-policy.ts';
import type { ProfileObservabilitySpec } from '../../observability/types.ts';
import { providerContinuationSchema } from '../checkpoint.ts';
import { assertLiveIngressConfigured } from '../engine/live-ingress.ts';
import { itemSchemaAt, schemaReaches } from '../engine/runner/schema-validation.ts';
import { outOfScopeFields, profileKeysOf, profileTypesForField } from '../profile-scope.ts';
import {
  checkBinding,
  decisionModelBindingSchema,
  modelBindingSchema,
} from '../protocols/binding.ts';
import type { ProviderRegistry } from '../protocols/provider.ts';
import { PROFILE_FIELDS, profileFieldProblems } from '../schema.ts';
import { isContinueStopKind, type ProfileTurnResumptionSpec, resendsFailedCalls } from '../stop.ts';
import { assertSystemLines, systemLinesProblem } from '../system-lines.ts';
import type { ToolRegistry } from '../tools/registry.ts';
import { profileToolAllow, profileToolsSpec } from '../tools/resolve.ts';
import { issuePath } from '../tools/schema-issues.ts';
import type {
  CompactionSpec,
  DecisionModelBinding,
  DecisionProfile,
  EmbeddingProfile,
  HostProfile,
  HostProfileToolsSpec,
  ImageInputsSpec,
  ImageProfile,
  LiveContextCompressionSpec,
  LiveProfile,
  LiveProfileToolsSpec,
  MediaTurnBehaviourSpec,
  MimeInputs,
  ModelBinding,
  ModelId,
  ModelProfile,
  Profile,
  ProfileIdentity,
  ProfileImageSpec,
  ProfileInputsSpec,
  ProfileModelFields,
  ProfileOutputsSpec,
  ProfileToolsSpec,
  ProfileTurnBehaviourSpec,
  ProfileValidationSpec,
  SpeechProfile,
  TextProfile,
  ToolId,
  TranscriptionInputsSpec,
  TranscriptionProfile,
} from '../types.ts';
import {
  CONTEXT_SENDERS,
  CONTINUE_STOP_KINDS,
  IMAGE_ATTACHMENT_ACCEPT_MIMES,
  PARTIAL_REPLY_MODES,
  PROFILE_HANDLE_MAX_CHARS,
  PROFILE_ID_MAX_CHARS,
  PROFILE_TYPES,
  type ProfileType,
  THINKING_LEVELS,
} from '../vocabulary.ts';
import { isTurnMediaRef } from './attachments.ts';
import { mediaKindForMime, mimeAllowed, profileInputs } from './catalog.ts';
import { optionValues, profileOption } from './options.ts';
import type { SchemaRegistry } from './schemas.ts';
import { soleModelId } from './sole-model.ts';

/** Not shared by host profiles, which invoke tools without a model turn. */
export type ProfileDefinitionBase = {
  /**
   * The name this profile is registered and looked up by, at most 64 characters; registering the
   * same id again replaces it.
   */
  id: Profile['id'];
  /** The agent's display name and the system instruction it is given. */
  identity: ProfileIdentity;
  /**
   * The trained AI systems that turn input into results. Each entry binds a local name to an
   * upstream model and its call settings.
   *
   * @catalog models.* One model: how to reach it and the settings sent with it.
   */
  models: Record<ModelId, ModelBinding>;
  /** Who holds the conversation a saved provider state continues. */
  providerContinuation?: import('../checkpoint.ts').ProviderContinuationPolicy;
  /** The model a turn gets when it doesn't pick one. */
  defaultModel?: ModelId;
  /** Lets a turn name the model it runs on; a name the profile does not declare is refused. */
  allowModelSelect?: boolean;
  /**
   * The most model calls one turn may make while using tools, counted afresh for each rewrite; 1
   * runs the tools asked for but never sends their results back. Live sessions ignore it.
   */
  maxSteps?: number;
  /** The shape of the reply, how it is checked, and how it streams. */
  outputs?: ProfileOutputsSpec;
  /**
   * Theorem checks what enters or leaves an agent’s context and generation against built-in or
   * custom rules at each configured boundary.
   */
  guardrails?: ProfileGuardrailsSpec;
  /** Where this profile's traces go and what they keep. */
  observability?: ProfileObservabilitySpec;
  /**
   * This profile's own wording for error lines, notices, and notes to the model, by labels key.
   *
   * @catalog labels.* The wording for this labels key; canary.bind_note must keep its {canary} placeholder.
   */
  labels?: LabelOverrides;
};

/** What a host writes to define an embedding profile. */
export type EmbeddingProfileDefinition = Omit<
  ProfileDefinitionBase,
  'identity' | 'outputs' | 'maxSteps'
> & {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'embedding';
  /** The agent's display name and the system instruction it is given. */
  identity: Pick<ProfileIdentity, 'handle'>;
  /** What a turn may send (text, files, voice, choices), or on a decision, the state it reads. */
  inputs: EmbeddingProfile['inputs'];
};

/** What a host writes to define a text profile. */
export type TextProfileDefinition = ProfileDefinitionBase & {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'text';
  /**
   * The registered tools this profile may use, and how they load. Built-in tools are set per model.
   */
  tools: ProfileToolsSpec;
  /** What a turn may send (text, files, voice, choices), or on a decision, the state it reads. */
  inputs: ProfileInputsSpec;
  /**
   * Whether a reply that stopped early can be continued, and whether a running turn can be steered.
   */
  turnBehaviour?: ProfileTurnBehaviourSpec;
};

/** What a host writes to define an image profile. */
export type ImageProfileDefinition = ProfileDefinitionBase & {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'image';
  /**
   * How the images this profile generates are shaped and made: size, format, quality and
   * references. Each setting is sent only where the provider has it; one it lacks is refused or
   * ignored, as that setting says.
   */
  image: NonNullable<ImageProfile['image']>;
  /**
   * The registered tools this profile may use, and how they load. Built-in tools are set per model.
   */
  tools: ProfileToolsSpec;
  /** What a turn may send (text, files, voice, choices), or on a decision, the state it reads. */
  inputs: ImageInputsSpec;
  /**
   * Whether a reply that stopped early can be continued, and whether a running turn can be steered.
   */
  turnBehaviour?: MediaTurnBehaviourSpec;
};

/** What a host writes to define a speech profile. */
export type SpeechProfileDefinition = Omit<ProfileDefinitionBase, 'identity'> & {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'speech';
  /** The agent's display name and the system instruction it is given. */
  identity: SpeechProfile['identity'];
  /**
   * How the profile's speech sounds and is delivered: voice, style, speed and audio format. A turn
   * may replace voice, style and speed for that turn.
   */
  speech: NonNullable<SpeechProfile['speech']>;
  /**
   * Whether a reply that stopped early can be continued, and whether a running turn can be steered.
   */
  turnBehaviour?: MediaTurnBehaviourSpec;
};

/** What a host writes to define a transcription profile. */
export type TranscriptionProfileDefinition = Omit<
  ProfileDefinitionBase,
  'identity' | 'outputs' | 'maxSteps'
> & {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'transcription';
  /** The agent's display name and the system instruction it is given. */
  identity: TranscriptionProfile['identity'];
  /** What a turn may send (text, files, voice, choices), or on a decision, the state it reads. */
  inputs: TranscriptionInputsSpec & {
    /** Whether a turn may send text. */ text?: false;
  };
};

/** What a host writes to define a live profile. */
export type LiveProfileDefinition = Omit<ProfileDefinitionBase, 'maxSteps'> & {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'live';
  /**
   * How a realtime voice and video session runs: what it accepts from the user, the voice it
   * answers in, when it hears the user start and stop, and how it resumes and trims its context.
   */
  live: NonNullable<LiveProfile['live']>;
  /** What a turn may send (text, files, voice, choices), or on a decision, the state it reads. */
  inputs?: LiveProfile['inputs'];
  /**
   * The registered tools this profile may use, and how they load. Built-in tools are set per model.
   */
  tools: LiveProfileToolsSpec;
  /**
   * Whether a reply that stopped early can be continued, and whether a running turn can be steered.
   *
   * @remarks Inject gate only — resumption is `live.sessionResumption`.
   */
  turnBehaviour?: Pick<ProfileTurnBehaviourSpec, 'allowSteering'>;
};

/** What a host writes to define a decision profile. */
export type DecisionProfileDefinition = {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'decision';
  /**
   * The name this profile is registered and looked up by, at most 64 characters; registering the
   * same id again replaces it.
   */
  id: Profile['id'];
  /** The agent's display name and the system instruction it is given. */
  identity: Pick<ProfileIdentity, 'handle'>;
  /**
   * The trained AI systems that turn input into results. Each entry binds a local name to an
   * upstream model and its call settings.
   *
   * @remarks Exactly one model.
   * @catalog models.* One model: how to reach it and the settings sent with it.
   */
  models: Record<ModelId, DecisionModelBinding>;
  /** What a turn may send (text, files, voice, choices), or on a decision, the state it reads. */
  inputs: DecisionProfile['inputs'];
  /** Names the host decision this profile makes. */
  decision: DecisionProfile['decision'];
  /**
   * Theorem checks what enters or leaves an agent’s context and generation against built-in or
   * custom rules at each configured boundary.
   */
  guardrails?: DecisionGuardrailsSpec;
  /** Where this profile's traces go and what they keep. */
  observability?: ProfileObservabilitySpec;
  /**
   * This profile's own wording for error lines, notices, and notes to the model, by labels key.
   *
   * @catalog labels.* The wording for this labels key; canary.bind_note must keep its {canary} placeholder.
   */
  labels?: LabelOverrides;
};

/** What a host writes to define a host profile, which runs tools and no model. */
export type HostProfileDefinition = {
  /**
   * What kind of agent this is, and so what each call gives back: text, image, speech,
   * transcription, live, decision, embedding, or host.
   */
  type: 'host';
  /**
   * The name this profile is registered and looked up by, at most 64 characters; registering the
   * same id again replaces it.
   */
  id: Profile['id'];
  /**
   * The registered tools this profile may use, and how they load. Built-in tools are set per model.
   */
  tools: HostProfileToolsSpec;
  /**
   * Theorem checks what enters or leaves an agent’s context and generation against built-in or
   * custom rules at each configured boundary.
   *
   * @remarks Only the guards that fire on the `invokeTool` path.
   */
  guardrails?: HostGuardrailsSpec;
  /** Where this profile's traces go and what they keep. */
  observability?: ProfileObservabilitySpec;
  /**
   * This profile's own wording for error lines, notices, and notes to the model, by labels key.
   *
   * @catalog labels.* The wording for this labels key; canary.bind_note must keep its {canary} placeholder.
   */
  labels?: LabelOverrides;
};

/** Any profile definition, discriminated by `type`. */
export type ProfileDefinition =
  | TextProfileDefinition
  | ImageProfileDefinition
  | SpeechProfileDefinition
  | LiveProfileDefinition
  | DecisionProfileDefinition
  | TranscriptionProfileDefinition
  | EmbeddingProfileDefinition
  | HostProfileDefinition;

function assertModelRoute(
  _profileId: string,
  _modelId: string,
  binding: Pick<ModelBinding, 'provider' | 'apiId'>,
  _type?: ProfileType,
): void {
  if (!binding.provider?.trim() || !binding.apiId?.trim())
    throw new TheoremError('config', labelText('provider.binding_identity'));
}

function defineEmbeddingProfile(input: EmbeddingProfileDefinition): EmbeddingProfile {
  assertModelsNonEmpty(input.id, input.models);
  assertObservability(input.id, input.observability);
  assertMediaLimits(input.id, input.inputs);
  for (const [modelId, binding] of Object.entries(input.models))
    assertModelBinding(input.id, modelId, binding);
  return {
    type: 'embedding',
    id: input.id,
    identity: { handle: input.identity.handle },
    models: input.models,
    defaultModel: resolveDefaultModel(input.id, input),
    allowModelSelect: input.allowModelSelect,
    inputs: input.inputs,
    guardrails: input.guardrails,
    observability: input.observability,
    labels: input.labels,
  };
}

function defineTranscriptionProfile(input: TranscriptionProfileDefinition): TranscriptionProfile {
  assertModelsNonEmpty(input.id, input.models);
  assertGuardrails(input.id, input.guardrails as ProfileGuardrailsSpec | undefined);
  assertObservability(input.id, input.observability);
  for (const [modelId, binding] of Object.entries(input.models))
    assertModelBinding(input.id, modelId, binding);
  if ('text' in input.inputs && input.inputs.text !== false) {
    throw new TheoremError(
      'config',
      `Profile ${input.id}: a transcription takes a voice clip, so inputs.text must be false`, // labels-exempt: developer config error
    );
  }
  return {
    type: 'transcription',
    id: input.id,
    identity: { handle: input.identity.handle },
    ...profileModelFields(input),
    providerContinuation: undefined,
    maxSteps: undefined,
    inputs: { ...input.inputs, text: false },
    guardrails: input.guardrails,
    observability: input.observability,
    labels: input.labels,
  };
}

function assertBindingData(
  profileId: string,
  modelId: string,
  binding: unknown,
  schema: z.ZodType,
): void {
  const parsed = schema.safeParse(binding);
  if (!parsed.success)
    throw new TheoremError(
      'config',
      `Profile ${profileId} model '${modelId}': ${parsed.error.issues.map((issue) => `${issuePath(issue.path)}: ${issue.message}`).join('; ')}`,
    );
}

function validateDecisionBinding(
  profileId: string,
  modelId: string,
  binding: DecisionModelBinding,
): void {
  assertBindingData(profileId, modelId, binding, decisionModelBindingSchema);
  assertModelRoute(profileId, modelId, binding, 'decision');
  if ('retry' in binding) {
    throw new TheoremError(
      'config',
      // labels-exempt: developer contract / internal diagnostic
      `Profile ${profileId} model '${modelId}': a decision binding takes no retry; a decision retries only a transient failure, by the kernel's rule`,
    );
  }
  if (
    binding.timeoutMs !== undefined &&
    (!Number.isFinite(binding.timeoutMs) || binding.timeoutMs <= 0)
  ) {
    throw new TheoremError(
      'config',
      `Profile ${profileId} model '${modelId}' timeoutMs must be > 0`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function validateDecisionModel(input: DecisionProfileDefinition): void {
  const modelId = input.models ? soleModelId(input.models) : undefined;
  if (!modelId) {
    throw new TheoremError(
      'config',
      `Profile ${input.id}: type 'decision' must declare exactly one model`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  validateDecisionBinding(input.id, modelId, input.models[modelId]);
}

function validateDecisionConfig(input: DecisionProfileDefinition): void {
  if (input.inputs.state !== 'json') {
    throw new TheoremError('config', `Profile ${input.id}: decision inputs.state must be 'json'`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  const cap = input.inputs.maxStateBytes;
  if (cap !== undefined && !(Number.isInteger(cap) && cap > 0)) {
    throw new TheoremError(
      'config',
      `Profile ${input.id}: decision inputs.maxStateBytes must be a positive integer`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (!input.decision.contract.trim()) {
    throw new TheoremError('config', `Profile ${input.id}: decision.contract must be non-empty`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function defineDecisionProfile(input: DecisionProfileDefinition): DecisionProfile {
  validateDecisionModel(input);
  validateDecisionConfig(input);
  assertObservability(input.id, input.observability);
  return { ...input, identity: { handle: input.identity.handle } };
}

/** `tools.parallel` carried over only when the definition sets it. */
function optionalParallel(parallel: boolean | undefined): { parallel?: boolean } {
  return parallel === undefined ? {} : { parallel };
}

function defineHostProfile(input: HostProfileDefinition): HostProfile {
  assertHostTools(input.id, input.tools);
  assertObservability(input.id, input.observability);
  return {
    type: 'host',
    id: input.id,
    tools: { allow: input.tools.allow, ...optionalParallel(input.tools.parallel) },
    guardrails: input.guardrails,
    observability: input.observability,
    labels: input.labels,
  } satisfies HostProfile;
}

function assertHostTools(profileId: string, tools: HostProfileToolsSpec): void {
  if (!Array.isArray(tools.allow)) {
    throw new TheoremError('config', `Profile ${profileId}: type 'host' must set tools.allow`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function assertModelsNonEmpty(profileId: string, models: Record<ModelId, ModelBinding>): void {
  if (Object.keys(models).length === 0) {
    throw new TheoremError('config', `Profile ${profileId} must declare at least one model`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function resolveDefaultModel(profileId: string, input: ProfileDefinitionBase): ModelId {
  const inferred = input.defaultModel ?? soleModelId(input.models);
  if (!inferred) {
    throw new TheoremError(
      'config',
      `Profile ${profileId} must set defaultModel when more than one model is declared`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (!input.models[inferred]) {
    throw new TheoremError(
      'config',
      `Profile ${profileId} defaultModel '${inferred}' is not declared`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  return inferred;
}

function assertModelBinding(profileId: string, modelId: ModelId, binding: ModelBinding): void {
  assertModelEfforts(profileId, modelId, binding);
  assertBindingData(profileId, modelId, binding, modelBindingSchema);
  assertModelEfforts(profileId, modelId, binding);
}

function assertModelEfforts(profileId: string, modelId: ModelId, binding: ModelBinding): void {
  const efforts = binding.efforts;
  if (!efforts || Object.keys(efforts).length === 0) {
    if (binding.defaultEffort || binding.allowEffortSelect) {
      throw new TheoremError(
        'config',
        `Profile ${profileId} model '${modelId}': defaultEffort and allowEffortSelect require efforts`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    return;
  }
  for (const [alias, level] of Object.entries(efforts)) {
    if (!THINKING_LEVELS.includes(level)) {
      throw new TheoremError(
        'config',
        `Profile ${profileId} model '${modelId}' effort '${alias}': '${level}' is not a thinking level (${THINKING_LEVELS.join(', ')})`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  }
  const keys = Object.keys(efforts);
  const defaultAlias = binding.defaultEffort ?? (keys.length === 1 ? keys[0] : undefined);
  if (!defaultAlias) {
    throw new TheoremError(
      'config',
      `Profile ${profileId} model '${modelId}' must set defaultEffort when more than one effort is declared`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (!efforts[defaultAlias]) {
    throw new TheoremError(
      'config',
      `Profile ${profileId} model '${modelId}' defaultEffort '${defaultAlias}' is not declared`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (binding.allowEffortSelect && keys.length < 2) {
    throw new TheoremError(
      'config',
      `Profile ${profileId} model '${modelId}' allowEffortSelect requires at least two efforts`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function profileModelFields(input: ProfileDefinitionBase): ProfileModelFields {
  return {
    providerContinuation: input.providerContinuation
      ? providerContinuationSchema.parse(input.providerContinuation)
      : {},
    models: input.models,
    defaultModel: resolveDefaultModel(input.id, input),
    allowModelSelect: input.allowModelSelect,
    maxSteps: input.maxSteps,
  };
}

function assertContinueKindList(
  profileId: string,
  path: 'allowContinue' | 'autoContinue',
  kinds: readonly string[] | undefined,
): void {
  if (!kinds?.length) return;
  for (const kind of kinds) {
    if (!isContinueStopKind(kind)) {
      throw new TheoremError(
        'config',
        `Profile ${profileId}: turnBehaviour.resumption.${path} may only include ContinueStopKind ` + // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
          `(${CONTINUE_STOP_KINDS.join(' | ')}); got '${kind}'`,
      );
    }
  }
}

function assertResumption(
  profileId: string,
  type: ProfileType,
  resumption: ProfileTurnResumptionSpec | undefined,
): void {
  if (!resumption) return;
  assertContinueKindList(profileId, 'allowContinue', resumption.allowContinue);
  assertContinueKindList(profileId, 'autoContinue', resumption.autoContinue);
  assertPartialReply(profileId, type, resumption);
}

/**
 * A text profile that sends failed calls again says what becomes of the words they wrote.
 *
 * why: Theorem holds no default for what a reader is shown: the profile chooses.
 */
function assertPartialReply(
  profileId: string,
  type: ProfileType,
  { autoContinue, partialReply }: ProfileTurnResumptionSpec,
): void {
  const fail = (message: string) =>
    new TheoremError('config', `Profile ${profileId}: turnBehaviour.resumption.${message}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  if (partialReply !== undefined && !PARTIAL_REPLY_MODES.some((mode) => mode === partialReply)) {
    throw fail(`partialReply must be ${PARTIAL_REPLY_MODES.join(' or ')}; got '${partialReply}'`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (resendsFailedCalls(type, { autoContinue }) && partialReply === undefined) {
    throw fail(
      "partialReply is required when autoContinue names provider_error or stream_incomplete: say whether a failed call's words are taken back (retract) or kept and continued (continue)", // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** `*` spans a map's entries; a path through an absent parent yields nothing. */
function valuesAt(root: Record<string, unknown>, path: readonly string[]): unknown[] {
  let level: unknown[] = [root];
  for (const key of path) {
    level = level.flatMap((value) => {
      if (!isRecord(value)) return [];
      return key === '*' ? Object.values(value) : [value[key]];
    });
  }
  return level;
}

const REQUIRED_PATHS: readonly (readonly [string, readonly ProfileType[] | undefined])[] =
  Object.entries(PROFILE_FIELDS)
    .filter(([, meta]) => meta.required === true)
    .map(([path, meta]) => [path, meta.profileTypes] as const)
    .sort(([a], [b]) => a.split('.').length - b.split('.').length);

/** A definition may come over the network (a studio draft), so its shape is checked before anything reads it. */
function assertProfileShape(input: unknown): asserts input is ProfileDefinition {
  if (!isRecord(input)) {
    throw new TheoremError('config', 'Profile definition must be an object'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  const id = typeof input.id === 'string' && input.id.trim() ? input.id : undefined;
  if (!id) {
    throw new TheoremError('config', 'Profile definition must set id'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  const type = PROFILE_TYPES.find((known) => known === input.type);
  if (!type) {
    throw new TheoremError(
      'config',
      `Profile ${id}: type must be one of ${PROFILE_TYPES.join(', ')}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/** A profile's id and its handle each fit their limit. */
function assertNameLengths(input: ProfileDefinition): void {
  const handle = (input as { identity?: { handle?: unknown } }).identity?.handle;
  const names = [
    ['id', input.id, PROFILE_ID_MAX_CHARS],
    ['identity.handle', typeof handle === 'string' ? handle : '', PROFILE_HANDLE_MAX_CHARS],
  ] as const;
  for (const [path, name, max] of names) {
    if (Array.from(name).length <= max) continue;
    throw new TheoremError(
      'config',
      `Profile ${input.id.slice(0, PROFILE_ID_MAX_CHARS)}: ${path} must be at most ${max} characters`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/** A field under an optional parent the definition leaves out is not required. */
function assertRequiredFields(input: ProfileDefinition): void {
  const { id, type } = input;
  const root = input as unknown as Record<string, unknown>;
  for (const [path, profileTypes] of REQUIRED_PATHS) {
    if (profileTypes && !profileTypes.includes(type)) continue;
    const keys = profileKeysOf(path);
    const parents = valuesAt(root, keys.slice(0, -1));
    const last = keys[keys.length - 1];
    const missing = parents.some((parent) => {
      if (!isRecord(parent)) return false;
      const value = parent[last];
      return value === undefined || value === null || value === '';
    });
    if (missing) {
      throw new TheoremError(
        'config',
        `Profile ${id}: type '${type}' must set ${keys.join('.')}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  }
}

/** `inputs` is optional on a live profile only, where it holds options and context and nothing else. */
function assertInputsSet(input: ProfileDefinition): void {
  const { id, type } = input;
  if (type === 'live' || !profileTypesForField('inputs').includes(type)) return;
  const inputs = (input as { inputs?: unknown }).inputs;
  if (inputs === undefined || inputs === null) {
    throw new TheoremError('config', `Profile ${id}: type '${type}' must set inputs`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

/** Covers untyped hosts that the definition types can't stop. */
function assertFieldScope(input: ProfileDefinition): void {
  const [field] = outOfScopeFields(input);
  if (!field) return;
  const { offValue, reason } = field.scope;
  const allowed = offValue === undefined ? '' : ` (other than ${offValue})`;
  throw new TheoremError(
    'config',
    `Profile ${input.id}: type '${input.type}' must not set ${field.path}${allowed} — ${reason}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

function assertTurnBehaviour(
  profileId: string,
  input: Exclude<
    ProfileDefinition,
    | HostProfileDefinition
    | DecisionProfileDefinition
    | EmbeddingProfileDefinition
    | TranscriptionProfileDefinition
  >,
): void {
  const tb = input.turnBehaviour as ProfileTurnBehaviourSpec | undefined;
  assertResumption(profileId, input.type, tb?.resumption);
}

function assertValidation(profileId: string, validation: ProfileValidationSpec | undefined): void {
  const fail = (message: string) => new TheoremError('config', `Profile ${profileId}: ${message}`);
  const retries = validation?.maxRetries;
  if (retries !== undefined && (!Number.isInteger(retries) || retries < 0)) {
    throw fail('outputs.validation.maxRetries must be a non-negative integer'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function assertGuardrails(profileId: string, guardrails: ProfileGuardrailsSpec | undefined): void {
  const fail = (message: string) => new TheoremError('config', `Profile ${profileId}: ${message}`);
  // why: A key this does not read would be a check the builder believes is on.
  const unknown = Object.keys(guardrails ?? {}).find((key) => !GUARDRAIL_KEYS.includes(key));
  if (unknown !== undefined) {
    throw fail(`guardrails.${unknown} is not a setting; it takes ${GUARDRAIL_KEYS.join(', ')}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  assertBlockedReply(guardrails?.blockedReply, fail);
  const speech = guardrails?.speech;
  if (speech !== undefined && !LIVE_SPEECH_MODES.includes(speech)) {
    throw fail(`guardrails.speech must be one of ${LIVE_SPEECH_MODES.join(', ')}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  assertTaint(guardrails?.taint, fail);
}

const GUARDRAIL_KEYS: readonly string[] = [
  'quota',
  'detect',
  'blockedReply',
  'speech',
  'network',
  'taint',
] satisfies (keyof ProfileGuardrailsSpec)[];
const BLOCKED_REPLY_KEYS: readonly string[] = ['onBlock', 'maxRetries'];
const TAINT_KEYS: readonly string[] = ['afterRemoteRead', 'remoteDestination'];
const TAINT_ACCESS_KEYS: readonly string[] = ['write', 'destructive'];

function assertTaint(
  taint: TaintGuardrailSpec | undefined,
  fail: (message: string) => TheoremError,
): void {
  if (taint === undefined) return;
  const gates = TAINT_GATES.join(', ');
  const unknown = Object.keys(taint).find((key) => !TAINT_KEYS.includes(key));
  if (unknown !== undefined) {
    // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    throw fail(`guardrails.taint.${unknown} is not a setting; it takes ${TAINT_KEYS.join(', ')}`);
  }
  const { afterRemoteRead, remoteDestination } = taint;
  if (remoteDestination !== undefined && !TAINT_GATES.includes(remoteDestination)) {
    throw fail(`guardrails.taint.remoteDestination must be one of ${gates}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (afterRemoteRead === undefined) return;
  if (typeof afterRemoteRead !== 'object' || afterRemoteRead === null) {
    // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    throw fail('guardrails.taint.afterRemoteRead must be an object with write and destructive');
  }
  const extra = Object.keys(afterRemoteRead).find((key) => !TAINT_ACCESS_KEYS.includes(key));
  if (extra !== undefined) {
    throw fail(
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      `guardrails.taint.afterRemoteRead.${extra} is not a setting; it takes write and destructive`,
    );
  }
  for (const key of ['write', 'destructive'] as const) {
    const value = afterRemoteRead[key];
    if (value !== undefined && !TAINT_GATES.includes(value)) {
      throw fail(`guardrails.taint.afterRemoteRead.${key} must be one of ${gates}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
  }
  const { write, destructive } = afterRemoteRead;
  // why: A destructive call is also a write, so a weaker destructive gate would let the riskier call through.
  if (
    write !== undefined &&
    destructive !== undefined &&
    TAINT_GATES.indexOf(destructive) < TAINT_GATES.indexOf(write)
  ) {
    throw fail(
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      `guardrails.taint.afterRemoteRead.destructive is ${destructive}, weaker than write (${write}); a destructive call also writes`,
    );
  }
}

function assertBlockedReply(
  blockedReply: BlockedReplySpec | undefined,
  fail: (message: string) => TheoremError,
): void {
  if (blockedReply === undefined) return;
  const unknown = Object.keys(blockedReply).find((key) => !BLOCKED_REPLY_KEYS.includes(key));
  if (unknown !== undefined) {
    throw fail(
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      `guardrails.blockedReply.${unknown} is not a setting; it takes onBlock and maxRetries`,
    );
  }
  const { onBlock, maxRetries } = blockedReply;
  if (onBlock !== undefined && !BLOCKED_REPLY_ON_BLOCK.includes(onBlock)) {
    throw fail(
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      `guardrails.blockedReply.onBlock must be one of ${BLOCKED_REPLY_ON_BLOCK.join(', ')}`,
    );
  }
  if (maxRetries !== undefined && (!Number.isInteger(maxRetries) || maxRetries < 0)) {
    throw fail('guardrails.blockedReply.maxRetries must be a non-negative integer'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

/** A host profile runs no model turn, so the tool boundaries are the only ones it has. */
function assertDetect(input: ProfileDefinition): void {
  const spec = (input.guardrails as ProfileGuardrailsSpec | undefined)?.detect;
  const problem =
    input.type === 'host'
      ? detectProblem('guardrails.detect', spec, TOOL_BOUNDARIES)
      : detectProblem('guardrails.detect', spec);
  if (problem !== undefined) throw new TheoremError('config', `Profile ${input.id}: ${problem}`);
}

function assertObservability(profileId: string, spec: ProfileObservabilitySpec | undefined): void {
  try {
    const policy = resolveObservabilityPolicy(spec);
    if (!Number.isFinite(policy.retainForDays)) {
      throw new TheoremError(
        'config',
        `Profile ${profileId}: observability.retainForDays must be a finite number`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    if (policy.rotateAfterMiB <= 0 || !Number.isFinite(policy.rotateAfterMiB)) {
      throw new TheoremError(
        'config',
        `Profile ${profileId}: observability.rotateAfterMiB must be a positive number`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  } catch (err) {
    if (err instanceof TheoremError && err.message.startsWith('Profile ')) {
      throw err;
    }
    const message = err instanceof Error ? err.message : String(err);
    throw new TheoremError(errorKind(err), `Profile ${profileId}: ${message}`, { cause: err });
  }
}

function assertIdentitySystem(input: ProfileDefinition): void {
  if (
    input.type === 'host' ||
    input.type === 'decision' ||
    input.type === 'speech' ||
    input.type === 'transcription' ||
    input.type === 'embedding'
  )
    return;
  const { options, system } = input.identity;
  const prompt = system ?? '';
  assertSystemLines(prompt, `Profile ${input.id} identity.system`);
  const problem = systemLinesProblem(prompt, options, input.inputs?.options);
  if (problem) throw new TheoremError('config', `Profile ${input.id} identity.system: ${problem}`); // labels-exempt: developer contract error
}

/**
 * Checks a profile and returns it; a field the profile type cannot take is a config error.
 *
 * @remarks Validate a definition and return the profile; throws on a malformed one.
 */
function defineProfile(input: TextProfileDefinition): TextProfile;
/** Validate an image definition and return the profile. */
function defineProfile(input: ImageProfileDefinition): ImageProfile;
/** Validate a speech definition and return the profile. */
function defineProfile(input: SpeechProfileDefinition): SpeechProfile;
/** Validate a transcription definition and return the profile. */
function defineProfile(input: TranscriptionProfileDefinition): TranscriptionProfile;
/** Validate a live definition and return the profile. */
function defineProfile(input: LiveProfileDefinition): LiveProfile;
/** Validate a decision definition and return the profile. */
function defineProfile(input: DecisionProfileDefinition): DecisionProfile;
/** Validate a host definition and return the profile. */
function defineProfile(input: HostProfileDefinition): HostProfile;
/** Validate an embedding definition and return the profile. */
function defineProfile(input: EmbeddingProfileDefinition): EmbeddingProfile;
/** Validate a definition of any type except live and host, and return the profile. */
function defineProfile(
  input: Exclude<ProfileDefinition, LiveProfileDefinition | HostProfileDefinition>,
): Exclude<Profile, LiveProfile | HostProfile>;
/** Validate any definition and return the profile. */
function defineProfile(input: ProfileDefinition): Profile;
/** Validate any definition and return the profile. */
function defineProfile(input: ProfileDefinition): Profile {
  const profile = validatedProfile(input);
  const [problem] = profileFieldProblems(input);
  if (problem) {
    throw new TheoremError('config', `Profile ${input.id}: ${problem.path} ${problem.message}`); // labels-exempt: developer contract / internal diagnostic
  }
  return profile;
}

function validatedProfile(input: ProfileDefinition): Profile {
  assertProfileShape(input);
  for (const field of ['key', 'fallbackKey', 'protocol', 'provider'])
    if (field in input)
      throw new TheoremError(
        'config',
        labelText('provider.profile_configuration', { profile: input.id, field }),
      );
  assertFieldScope(input);
  assertInputsSet(input);
  assertRequiredFields(input);
  assertNameLengths(input);
  if (input.labels) validateLabelOverrides(input.labels, `Profile ${input.id}`);
  for (const key of HOST_LABEL_KEYS) {
    if (input.labels?.[key] !== undefined) {
      throw new TheoremError(
        'config',
        `Profile ${input.id}: labels '${key}' is a host line, which a profile cannot change; set it with overrideLabels`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  }
  assertIdentitySystem(input);
  assertDetect(input);
  if (input.type === 'host') {
    return defineHostProfile(input);
  }
  if (input.type === 'decision') {
    return defineDecisionProfile(input);
  }
  if (input.type === 'embedding') {
    return defineEmbeddingProfile(input);
  }
  if (input.type === 'transcription') {
    return defineTranscriptionProfile(input);
  }
  assertModelsNonEmpty(input.id, input.models);
  assertTurnBehaviour(input.id, input);
  assertGuardrails(input.id, input.guardrails as ProfileGuardrailsSpec | undefined);
  if (input.type === 'text') assertValidation(input.id, input.outputs?.validation);
  assertObservability(input.id, input.observability);
  for (const [modelId, binding] of Object.entries(input.models)) {
    assertModelBinding(input.id, modelId, binding);
  }

  const identity: ProfileIdentity =
    input.type === 'speech'
      ? { handle: input.identity.handle }
      : {
          handle: input.identity.handle,
          options: input.identity.options,
          system: input.identity.system,
        };
  const guardrails = input.guardrails;
  const observability = input.observability;
  const labels = input.labels;
  const modelFields = profileModelFields(input);

  let profile: ModelProfile;
  switch (input.type) {
    case 'text':
      profile = {
        type: 'text',
        id: input.id,
        identity,
        ...modelFields,
        tools: input.tools,
        inputs: input.inputs,
        outputs: input.outputs,
        turnBehaviour: input.turnBehaviour,
        guardrails,
        observability,
        labels,
      } satisfies TextProfile;
      break;
    case 'image':
      profile = {
        type: 'image',
        id: input.id,
        identity,
        ...modelFields,
        image: input.image,
        tools: input.tools,
        inputs: input.inputs,
        outputs: input.outputs,
        turnBehaviour: input.turnBehaviour,
        guardrails,
        observability,
        labels,
      } satisfies ImageProfile;
      assertImageAccept(profile.id, profile.inputs.attachments?.accept);
      assertImagePinValues(profile.id, profile.image);
      break;
    case 'speech':
      profile = {
        type: 'speech',
        id: input.id,
        identity,
        ...modelFields,
        speech: input.speech,
        outputs: input.outputs,
        turnBehaviour: input.turnBehaviour,
        guardrails,
        observability,
        labels,
      } satisfies SpeechProfile;
      break;
    case 'live': {
      profile = {
        type: 'live',
        id: input.id,
        identity,
        ...modelFields,
        live: input.live,
        inputs: input.inputs,
        tools: {
          allow: input.tools.allow,
          ...(input.tools.t1Policy ? { t1Policy: input.tools.t1Policy } : {}),
          ...(input.tools.t2Loader ? { t2Loader: input.tools.t2Loader } : {}),
          ...(input.tools.onDemand ? { onDemand: [...input.tools.onDemand] } : {}),
          ...optionalParallel(input.tools.parallel),
          ...(input.tools.loopGuard ? { loopGuard: input.tools.loopGuard } : {}),
        },
        turnBehaviour: input.turnBehaviour,
        guardrails,
        observability,
        labels,
      } satisfies LiveProfile;
      assertLiveIngressConfigured(profile);
      assertLiveCompression(profile.id, profile.live.contextCompression);
      assertLiveOpening(profile);
      break;
    }
    default: {
      const _exhaustive: never = input;
      throw new TheoremError('config', `Unknown profile type '${String(_exhaustive)}'`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
  }
  assertStructuredOption(profile);
  assertMaxSteps(profile);
  assertAnswerStep(profile);
  return profile;
}

/** Only a positive whole number is a cap; left out, the turn gets `DEFAULT_MAX_STEPS`. */
function assertMaxSteps(profile: ModelProfile): void {
  const { maxSteps } = profile;
  if (maxSteps === undefined || (Number.isInteger(maxSteps) && maxSteps > 0)) return;
  throw new TheoremError(
    'config',
    `Profile ${profile.id}: maxSteps must be a whole number of 1 or more; leave it out for the default of 20`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

/** The answering step takes no tools, so with one step the profile's tools could never run. */
function assertAnswerStep(profile: ModelProfile): void {
  if (profile.type !== 'text' || profile.turnBehaviour?.atStepLimit !== 'answer') return;
  if (profile.maxSteps !== 1) return;
  throw new TheoremError(
    'config',
    `Profile ${profile.id}: turnBehaviour.atStepLimit 'answer' with maxSteps 1 leaves no step that can call a tool`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

/** A turn can pass no value outside the option's choices, so any other mapped key is dead. */
function assertStructuredOption(profile: ModelProfile): void {
  if (profile.type === 'live') return;
  const structured = profile.outputs?.structured;
  if (!structured || typeof structured === 'string') return;
  const decl = profileOption(profile, structured.by);
  if (!decl) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: outputs.structured.by '${structured.by}' is not one of the profile's options`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const choices = optionValues(decl);
  const unknown = Object.keys(structured.map).filter((value) => !choices.includes(value));
  if (unknown.length) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: outputs.structured.map maps ${unknown.join(', ')}, not a choice of option '${structured.by}'`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

const IMAGE_PIN_RULES = {
  n: { ok: (v: number) => Number.isInteger(v) && v >= 1, rule: 'a whole number of 1 or more' }, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  seed: { ok: Number.isInteger, rule: 'a whole number' }, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  outputCompression: {
    ok: (v: number) => Number.isInteger(v) && v >= 0 && v <= 100,
    rule: 'a whole number from 0 to 100', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  },
} as const;

function assertImagePinValues(profileId: string, image: ProfileImageSpec) {
  for (const [name, { ok, rule }] of Object.entries(IMAGE_PIN_RULES)) {
    const value = image[name as keyof typeof IMAGE_PIN_RULES];
    if (value !== undefined && !ok(value)) {
      throw new TheoremError('config', `Profile ${profileId}: image.${name} must be ${rule}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
  }
  image.references?.forEach((reference, index) => {
    const where = `Profile ${profileId}: image.references[${index}]`;
    if (mediaKindForMime(reference.mimeType) !== 'image') {
      throw new TheoremError('config', `${where} must be an image, not '${reference.mimeType}'`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    const source = isTurnMediaRef(reference) ? reference.uri : reference.data;
    if (!source) {
      throw new TheoremError('config', `${where} needs its bytes or its uri`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
  });
}

function assertImageAccept(profileId: string, accept: string[] | undefined) {
  const outside = accept?.filter((rule) => !mimeAllowed(IMAGE_ATTACHMENT_ACCEPT_MIMES, rule));
  if (!outside?.length) return;
  throw new TheoremError(
    'config',
    // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    `Profile ${profileId}: an image profile's attachments take images, video, and PDF only, ` +
      `not ${outside.join(', ')}`,
  );
}

/** A greeting is a prompt, and a resume prompt needs the handles that make a resume. */
function assertLiveOpening(profile: LiveProfile): void {
  const { greeting, resumed, sessionResumption } = profile.live;
  const tag = `Profile ${profile.id} live`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  if (greeting !== undefined && (typeof greeting !== 'string' || !greeting.trim())) {
    throw new TheoremError('config', `${tag}.greeting must be a prompt; leave it out to wait`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (!resumed) return;
  if (typeof resumed.prompt !== 'string' || !resumed.prompt.trim()) {
    throw new TheoremError('config', `${tag}.resumed.prompt must be a prompt`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  const { afterMs } = resumed;
  if (afterMs !== undefined && !(Number.isFinite(afterMs) && afterMs >= 0)) {
    throw new TheoremError('config', `${tag}.resumed.afterMs must be 0 or more milliseconds`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (!sessionResumption) {
    throw new TheoremError(
      'config',
      `${tag}.resumed needs live.sessionResumption: without it no call resumes`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function assertLiveCompression(profileId: string, spec: LiveContextCompressionSpec | undefined) {
  if (!spec) return;
  const tag = `Profile ${profileId} live.contextCompression`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  const trigger = spec.triggerTokens;
  const target = spec.slidingWindow.targetTokens;
  assertWholeTokens(`${tag}.triggerTokens`, trigger);
  assertWholeTokens(`${tag}.slidingWindow.targetTokens`, target);
  if (trigger !== undefined && target !== undefined && target >= trigger) {
    throw new TheoremError(
      'config',
      // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      `${tag}: slidingWindow.targetTokens must be below triggerTokens`,
    );
  }
}

function assertWholeTokens(tag: string, value: number | undefined) {
  if (value === undefined || (Number.isInteger(value) && value > 0)) return;
  throw new TheoremError('config', `${tag} must be a whole number above 0`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
}

function assertCompactionSpec(
  registered: ReadonlyMap<string, Profile>,
  owner: Profile,
  modelId: ModelId,
  spec: CompactionSpec,
): void {
  const tag = `Profile ${owner.id} model ${modelId} compaction`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  assertCompactionBudget(tag, spec);
  assertCompactionRetain(tag, spec);
  if (spec.profile === undefined) {
    if (owner.type !== 'text' || owner.inputs.text === false) {
      throw new TheoremError(
        'config',
        `${tag}: a profile that compacts itself must be a text profile that takes text`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    return;
  }
  const compactor = registered.get(spec.profile);
  if (!compactor) {
    throw new TheoremError(
      'config',
      `${tag}: compaction profile '${spec.profile}' must be registered before '${owner.id}'`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (compactor.type !== 'text' || compactor.inputs.text === false) {
    throw new TheoremError(
      'config',
      `${tag}: compaction profile '${spec.profile}' must be a text profile that takes text`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function assertCompactionBudget(tag: string, spec: CompactionSpec): void {
  if (spec.maxTokens <= 0) {
    throw new TheoremError('config', `${tag}: maxTokens must be > 0`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (spec.compactAt <= 0 || spec.compactAt >= 1) {
    throw new TheoremError('config', `${tag}: compactAt must be in (0, 1)`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function assertCompactionRetain(tag: string, spec: CompactionSpec): void {
  if (spec.previousExchanges < 0) {
    throw new TheoremError('config', `${tag}: previousExchanges must be >= 0`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (spec.previousExchanges < 1 && spec.previousExchanges >= spec.compactAt) {
    throw new TheoremError(
      'config',
      `${tag}: previousExchanges as fraction (${spec.previousExchanges}) must be < compactAt (${spec.compactAt})`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (spec.previousExchanges > 1 && !Number.isInteger(spec.previousExchanges)) {
    throw new TheoremError('config', `${tag}: previousExchanges >= 1 must be an integer`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

function assertCustomToolsOnly(tools: ToolRegistry, profile: Profile): void {
  for (const id of profileToolAllow(profile)) {
    const tool = tools.get(id);
    if (tool?.type === 'builtin') {
      throw new TheoremError(
        'config',
        profile.type === 'host'
          ? `Profile ${profile.id} lists builtin '${id}' in tools.allow — type 'host' never runs a model` // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
          : `Profile ${profile.id} lists builtin '${id}' in tools.allow — declare it on models.*.builtInTools instead`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  }
}

function assertProfileToolLoader(tools: ToolRegistry, profile: Profile): void {
  const loaderId = profileToolsSpec(profile)?.t2Loader;
  if (!loaderId) {
    return;
  }
  if (!profileToolAllow(profile).includes(loaderId)) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id} tools.t2Loader '${loaderId}' must also be listed in tools.allow`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  // why: A process that only relays a call registers the profile without its tools; the
  // process that resolves the call's tools refuses a loader it does not have (`resolveTurnTools`).
  const tool = tools.get(loaderId);
  if (tool && tool.type !== 'function') {
    throw new TheoremError(
      'config',
      `Profile ${profile.id} tools.t2Loader '${loaderId}' must be a registered type: 'function' tool`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/** `tools.onDemand` names allowed custom tools a loader or policy can load. */
function assertOnDemand(tools: ToolRegistry, profile: Profile): void {
  const spec = profileToolsSpec(profile);
  const onDemand = spec?.onDemand;
  if (!onDemand) return;
  const problem = onDemandProblem(tools, profile, onDemand);
  if (problem) throw new TheoremError('config', `Profile ${profile.id} tools.onDemand ${problem}`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  if (profile.type === 'live' && !spec.t1Policy && !spec.t2Loader) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id} tools.onDemand needs tools.t2Loader or tools.t1Policy: without either, a live profile declares every allowed tool at setup`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function onDemandProblem(
  tools: ToolRegistry,
  profile: Profile,
  onDemand: readonly ToolId[],
): string | undefined {
  const allow = profileToolAllow(profile);
  for (const id of onDemand) {
    if (!allow.includes(id)) return `'${id}' must also be listed in tools.allow`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    if (id === profileToolsSpec(profile)?.t2Loader)
      return `'${id}' is the t2Loader, which loads the others`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    if (tools.get(id)?.type === 'builtin')
      return `'${id}' is a builtin; only custom tools load on demand`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  return undefined;
}

function assertLoopGuard(profile: Profile): void {
  const limit = profileToolsSpec(profile)?.loopGuard?.toolFailures;
  if (limit === undefined || (Number.isInteger(limit) && limit >= 1)) return;
  throw new TheoremError(
    'config',
    `Profile ${profile.id} tools.loopGuard.toolFailures must be a whole number, 1 or more`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

function* modelBuiltinIds(profile: ModelProfile): Generator<{ modelId: string; id: string }> {
  for (const [modelId, binding] of Object.entries(profile.models)) {
    for (const id of binding.builtInTools ?? []) {
      yield { modelId, id };
    }
  }
}

function assertModelBuiltInTools(tools: ToolRegistry, profile: ModelProfile): void {
  for (const { modelId, id } of modelBuiltinIds(profile)) {
    const tool = tools.get(id);
    if (tool?.type !== 'builtin') {
      throw new TheoremError(
        'config',
        `Profile ${profile.id} model '${modelId}' lists '${id}' in builtInTools — not a registered builtin`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  }
}

/** The schema ids `outputs.structured` can pick, by option and fallback. */
function structuredIds(profile: ModelProfile): string[] {
  const structured = profile.type === 'text' ? profile.outputs?.structured : undefined;
  if (!structured) return [];
  if (typeof structured === 'string') return [structured];
  return [...new Set([...Object.values(structured.map), structured.fallback])];
}

/** The reply schemas a profile can give, for the agent tools that call it. */
function structuredReplySchemas(
  schemas: SchemaRegistry,
  profile: Profile | undefined,
): Record<string, unknown>[] {
  if (profile?.type !== 'text') return [];
  return structuredIds(profile).flatMap((id) => {
    const spec = schemas.find(id);
    return spec ? [spec.jsonSchema] : [];
  });
}

/**
 * Every schema `outputs.structured` names is registered, and every
 * `outputs.validation.fields` path reaches a property of one of them.
 */
function assertStructuredSchemas(schemas: SchemaRegistry, profile: ModelProfile): void {
  const specs = structuredIds(profile).map((id) => {
    const spec = schemas.find(id);
    if (!spec) {
      throw new TheoremError(
        'config',
        `Profile ${profile.id}: outputs.structured names '${id}', which is not a registered schema; register it before the profile`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
    return spec;
  });
  const validation = profile.type === 'text' ? profile.outputs?.validation : undefined;
  const fields = Object.keys(validation?.fields ?? {});
  const lists = Object.keys(validation?.items ?? {});
  if (!fields.length && !lists.length) return;
  if (!specs.length) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: outputs.validation checks a structured reply, so it needs outputs.structured`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const notLists = lists.filter(
    (path) => !specs.some((spec) => itemSchemaAt(spec.jsonSchema, path)),
  );
  if (notLists.length) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: outputs.validation.items has ${notLists.join(', ')}, which no structured schema reaches as a list with an items schema`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  const unreached = fields.filter(
    (path) => !specs.some((spec) => schemaReaches(spec.jsonSchema, path)),
  );
  if (unreached.length) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: outputs.validation.fields has ${unreached.join(', ')}, which no structured schema reaches through object properties`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function assertContextSpec(profile: ModelProfile): void {
  const context = profileInputs(profile)?.context;
  if (!context) {
    return;
  }
  const senders: readonly string[] = CONTEXT_SENDERS;
  if (context.from.length === 0 || context.from.some((sender) => !senders.includes(sender))) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: inputs.context.from must list ${CONTEXT_SENDERS.join(' or ')}`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (!(Number.isInteger(context.maxChars) && context.maxChars > 0)) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: inputs.context.maxChars must be a positive integer`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function assertTextLimit(profile: ModelProfile): void {
  const inputs = profileInputs(profile);
  const limit = inputs?.maxTextChars;
  if (limit === undefined) {
    return;
  }
  if (!(Number.isInteger(limit) && limit > 0)) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: inputs.maxTextChars must be a positive integer`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (inputs?.text === false) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id}: inputs.maxTextChars limits text, so it needs inputs.text on`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

function assertMediaLimits(profileId: string, inputs: MimeInputs | undefined): void {
  if (!inputs) {
    return;
  }
  const { attachments, voice, maxFiles, maxBytes, maxTurnBytes, limitsByMime } = inputs;
  const limits: Record<string, number | undefined> = { maxFiles, maxBytes, maxTurnBytes };
  if ((attachments || voice) && Object.values(limits).some((value) => value === undefined)) {
    throw new TheoremError(
      'config',
      `Profile ${profileId} must set maxFiles, maxBytes, and maxTurnBytes`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  for (const [mime, value] of Object.entries(limitsByMime ?? {})) {
    limits[`limitsByMime['${mime}']`] = value;
  }
  for (const [name, value] of Object.entries(limits)) {
    if (value !== undefined && !(Number.isInteger(value) && value > 0)) {
      throw new TheoremError(
        'config',
        `Profile ${profileId}: inputs.${name} must be a positive integer`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      );
    }
  }
}

/** A set of registered profiles, kept by id. */
interface ProfileRegistry {
  register(profileInput: Profile | ProfileDefinition): void;
  registerMany(profilesList: Array<Profile | ProfileDefinition>): void;
  /** Throws when there is none. */
  get(id: string): Profile;
  find(id: string): Profile | undefined;
  has(id: string): boolean;
  list(): Profile[];
  clear(): void;
}

/** Profiles are checked against `tools` and `schemas`, so register a scope's tools and schemas before its profiles. */
function createProfileRegistry(
  tools: ToolRegistry,
  schemas: SchemaRegistry,
  providers?: ProviderRegistry,
): ProfileRegistry {
  const profiles = new Map<string, Profile>();
  const register = (profileInput: Profile | ProfileDefinition) => {
    const defined = defineProfile(profileInput as ProfileDefinition);
    const profile: Profile =
      providers && defined.type !== 'host'
        ? ({
            ...defined,
            models: Object.fromEntries(
              Object.entries(defined.models).map(([modelId, binding]) => [
                modelId,
                checkBinding(
                  providers.require(binding.provider, binding.apiId),
                  binding,
                  defined.type,
                ),
              ]),
            ),
          } as Profile)
        : defined;
    assertCustomToolsOnly(tools, profile);
    assertProfileToolLoader(tools, profile);
    assertOnDemand(tools, profile);
    assertLoopGuard(profile);
    if (profile.type !== 'host' && profile.type !== 'decision' && profile.type !== 'embedding') {
      assertModelBuiltInTools(tools, profile);
      assertMediaLimits(profile.id, profileInputs(profile));
      assertContextSpec(profile);
      assertTextLimit(profile);
      assertStructuredSchemas(schemas, profile);
      for (const [modelId, binding] of Object.entries(profile.models)) {
        if (binding.compaction) {
          assertCompactionSpec(profiles, profile, modelId, binding.compaction);
        }
      }
    }
    profiles.set(profile.id, profile);
  };
  return {
    register,
    registerMany(profilesList) {
      for (const p of profilesList) {
        register(p);
      }
    },
    get(id) {
      const profile = profiles.get(id);
      if (!profile) {
        throw new TheoremError('config', `Unknown profile '${id}'`);
      }
      return profile;
    },
    find: (id) => profiles.get(id),
    has: (id) => profiles.has(id),
    list: () => [...profiles.values()],
    clear: () => profiles.clear(),
  };
}

export type { ProfileRegistry };
export { createProfileRegistry, defineProfile, structuredReplySchemas };
