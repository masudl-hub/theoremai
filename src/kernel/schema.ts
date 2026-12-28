/**
 * The profile field catalog, with the closed unions of `vocabulary.ts`. No Deno APIs, so host UIs and docs can import it.
 *
 * @module
 */
/** labels-exempt-file: authoring field-meta / closed unions — not runtime user or model copy (P2) */
import { BOUNDARIES, BOUNDARY_META, recordOf } from '../guardrails/boundaries.ts';
import {
  DETECT_ACTION_META,
  DETECT_ACTIONS,
  DETECT_DEFAULTS,
  DETECTOR_BOUNDARIES,
  DETECTOR_META,
  DETECTORS,
  type Detector,
} from '../guardrails/detectors.ts';
import { LABEL_NOTES } from '../guardrails/label-notes.ts';
import type { LabelKey } from '../guardrails/labels.ts';
import {
  BLOCKED_REPLY_ON_BLOCK,
  type BlockedReplyOnBlock,
  LIVE_SPEECH_MODES,
  TAINT_GATES,
} from '../guardrails/types.ts';
import { FIELD_DOCS, OPTION_DOCS } from './field-docs.ts';
import { PROFILE_FIELD_PRESENCE } from './profile-presence.ts';
import { isProfileRootField, profileFieldScope, profileKeysOf, valuesAt } from './profile-scope.ts';
import type { ToolBackground } from './tools/background.ts';
import { LIVE_TOOL_BEHAVIORS, LIVE_TOOL_SCHEDULINGS } from './tools/live.ts';
import type { DecisionQuestion } from './types.ts';
import {
  ATTACHMENT_ACCEPT_MIMES,
  AUTH_UNAUTHENTICATED_POLICIES,
  COMPACTION_METERS,
  COMPACTION_TIMINGS,
  COMPACTION_WRITERS,
  CONTEXT_SENDERS,
  CONTINUE_STOP_KINDS,
  HTTP_METHODS,
  ITEM_FAIL_ACTIONS,
  LIVE_ACTIVITY_HANDLINGS,
  LIVE_END_SENSITIVITIES,
  LIVE_START_SENSITIVITIES,
  PARTIAL_REPLY_MODES,
  PROFILE_TYPES,
  type ProfileType,
  SPEECH_AUDIO_FORMATS,
  STEP_LIMIT_MODES,
  STREAM_MODES,
  STUDIO_AUTH_TYPES,
  THINKING_LEVELS,
  TOOL_ACCESS,
  TOOL_AUTH_TYPES,
  TOOL_LOAD_TIERS,
  TOOL_PERMISSION,
  TOOL_TYPES,
  TURN_STOP_KINDS,
  VOICE_ACCEPT_MIMES,
} from './vocabulary.ts';

/** The host-filled keys by slot name; a slot with no key is `undefined`. */
export type { KeyVault } from './registry/vault.ts';
export * from './vocabulary.ts';
export { BLOCKED_REPLY_ON_BLOCK, type BlockedReplyOnBlock };

/** When the model gets a tool's reply, as `registerTool.background` sets it. */
const TOOL_BACKGROUND_MODES = [
  /** The model gets its reply when the body ends. */
  'never',
  /** The model chooses, call by call, whether to go on without the result. */
  'ask',
  /** The model gets its reply at once, and the body goes on after the turn. */
  'always',
  /** The model gets its reply once the body has run past this time. */
  'afterMs',
] as const satisfies readonly (
  | Extract<ToolBackground, string>
  | keyof Extract<ToolBackground, object>
)[];
/** The kinds of question a decision asks, as `decision.questions.type` sets them. */
const DECISION_QUESTION_TYPES = [
  /** One of the named options, with a confidence and a probability for each option. */
  'choice',
  /** A level on an ordered scale, with a confidence. */
  'score',
  /** One number, which may weigh named criteria. */
  'noul',
  /** Where something is in an image: its top, bottom, left and right edges, with a confidence. */
  'box',
] as const satisfies readonly DecisionQuestion['type'][];
function unionType(values: readonly string[]): string {
  return values.map((value) => `'${value}'`).join(' | ');
}
/** What the catalog records about one profile field: its type, description, options, and when it applies. */
export type FieldMeta = {
  type: string;
  doc: string;
  options?: readonly string[];
  optionDescriptions?: Record<string, string>;
  optionNote?: string;
  /** Types the field may be set on, when not every type; `defineProfile` rejects it elsewhere. */
  profileTypes?: readonly ProfileType[];
  /** Why the other types can't take it. */
  profileTypesReason?: string;
  /** The profile must set the field: always (`true`), or only in the case named. */
  required?: true | string;
  /** What leaving the field out does, as a short phrase a blank control can show. */
  unset?: string;
};
/** A field a kernel type declares: its doc is the JSDoc there, through `FIELD_DOCS`. */
function field(
  type: string,
  options?: readonly string[],
  optionDescriptionsOrNote?: Record<string, string> | string,
  optionNote?: string,
): FieldMeta {
  return metaField(type, '', options, optionDescriptionsOrNote, optionNote);
}
/**
 * A detector or boundary row: its doc is `DETECTOR_META`'s or `BOUNDARY_META`'s, since a member
 * of a string union has no JSDoc.
 */
function metaField(
  type: string,
  doc: string,
  options?: readonly string[],
  optionDescriptionsOrNote?: Record<string, string> | string,
  optionNote?: string,
): FieldMeta {
  if (options) {
    if (typeof optionDescriptionsOrNote === 'object') {
      sourcedOptionDocs(options, optionDescriptionsOrNote);
      return optionNote
        ? { type, doc, options, optionDescriptions: optionDescriptionsOrNote, optionNote }
        : { type, doc, options, optionDescriptions: optionDescriptionsOrNote };
    }
    if (typeof optionDescriptionsOrNote === 'string') {
      return { type, doc, options, optionNote: optionDescriptionsOrNote };
    }
    return { type, doc, options };
  }
  return { type, doc };
}
/**
 * Throws unless the docs are a list's `OPTION_DOCS` entry, or `DETECT_ACTION_META`'s, and name
 * exactly these options, so a value's doc has one source.
 */
function sourcedOptionDocs(options: readonly string[], docs: Record<string, string>): void {
  const sourced =
    Object.values(OPTION_DOCS).includes(docs) ||
    DETECT_ACTIONS.every((action) => docs[action] === DETECT_ACTION_META[action].doc);
  if (!sourced) throw new Error(`option docs for ${options.join(', ')} are not a list's JSDoc`);
}
/**
 * Parents whose next key is a host-owned map key (model id, slot name, …).
 * The annotator substitutes `*` so `models.flash.apiId` → `models.*.apiId`.
 */
export const DYNAMIC_FIELD_PARENTS: ReadonlySet<string> = new Set([
  'models',
  'models.*.efforts',
  'labels',
  'inputs.options',
  'identity.options',
  'inputs.limitsByMime',
  'outputs.validation.fields',
  'outputs.validation.items',
]);
/** Turns a key path into its catalog path, replacing host-chosen map keys with `*`. */
export function catalogPathFor(keys: readonly string[]): string {
  const [first] = keys;
  if (keys.length === 1 && first !== undefined && isProfileRootField(first))
    return `profile.${first}`;
  const resolved: string[] = [];
  for (const key of keys) {
    const prefix = resolved.join('.');
    if (DYNAMIC_FIELD_PARENTS.has(prefix)) {
      resolved.push('*');
    } else {
      resolved.push(key);
    }
  }
  return resolved.join('.');
}
const DETECT_ACTION_DOCS = recordOf(DETECT_ACTIONS, (action) => DETECT_ACTION_META[action].doc);
/** The `allow` rows of a detector: the URLs it lets through, or for `tool_leak` the names. */
function allowFields(path: string, detector: Detector): [string, FieldMeta][] {
  if (DETECTOR_META[detector].allow === 'names') {
    return [
      [`${path}.allow`, field('NameAllow')],
      [
        `${path}.allow.names`,
        {
          ...field('string[]'),
          unset: 'None',
        },
      ],
    ];
  }
  return [
    [`${path}.allow`, field('UrlAllow')],
    [`${path}.allow.hosts`, { ...field('string[]'), unset: 'None' }],
    [
      `${path}.allow.fromTools`,
      {
        ...field('boolean'),
        unset: 'On',
      },
    ],
  ];
}
/** The rows of one pattern in a detector's `patterns`. */
function patternRows(path: string): [string, FieldMeta][] {
  const each = `${path}.patterns.*`;
  return [
    [`${each}.name`, field('string')],
    [`${each}.pattern`, field('string')],
    [
      `${each}.flags`,
      {
        ...field('string'),
        unset: 'None',
      },
    ],
    [`${each}.words`, field('string[]')],
  ];
}
/** The rows of a detector of the host's own, under a key with a dot. */
function hostDetectorFields(path: string): [string, FieldMeta][] {
  const action = (doc?: string) =>
    doc
      ? metaField('DetectAction', doc, DETECT_ACTIONS, DETECT_ACTION_DOCS)
      : field('DetectAction', DETECT_ACTIONS, DETECT_ACTION_DOCS);
  return [
    [path, field('HostDetectorConfig')],
    [`${path}.label`, field('string')],
    [
      `${path}.action`,
      {
        ...action(),
        unset: 'Only the boundaries at names are read',
      },
    ],
    [`${path}.at`, field('{ [boundary]: DetectAction }')],
    ...BOUNDARIES.map((boundary): [string, FieldMeta] => [
      `${path}.at.${boundary}`,
      { ...action(BOUNDARY_META[boundary].doc), unset: DETECT_ACTION_META.ignore.label },
    ]),
    ...patternTail(path, 'The labels’s detect.hint.own, which names the label'),
    [`${path}.find`, field('HostFind')],
    [`${path}.contentOf`, { ...field('ContentOf'), unset: 'It reads everything' }],
  ];
}
/** The rows of a detector that reads with patterns: whose it reads with. */
function patternFields(path: string): [string, FieldMeta][] {
  return [
    [
      `${path}.theorem`,
      {
        ...field('boolean'),
        unset: 'On',
      },
    ],
    ...patternTail(path, 'The labels’s detect.hint line for this detector'),
  ];
}

/** The patterns, compiled patterns and hint rows a detector that reads with patterns shares. */
function patternTail(path: string, hintUnset: string): [string, FieldMeta][] {
  return [
    [`${path}.patterns`, { ...field('HostPattern[]'), unset: 'None' }],
    ...patternRows(path),
    [`${path}.compiled`, field('CompiledPatterns')],
    [`${path}.hint`, { ...field('string'), unset: hintUnset }],
  ];
}
/** The settings a detector's full form takes, as a sentence lists them. */
function settingsOf(detector: Detector): string {
  const { allow, patterns } = DETECTOR_META[detector];
  if (allow && patterns) return 'action, at, allow, theorem, patterns, and hint';
  if (allow) return 'action, at, and allow';
  return patterns ? 'action, at, theorem, patterns, and hint' : 'action and at';
}
/** The `guardrails.detect` rows: one for the setting, one per detector, and one per detector and boundary. */
function detectFields(): Record<string, FieldMeta> {
  const action = (type: string, doc?: string) =>
    doc
      ? metaField(type, doc, DETECT_ACTIONS, DETECT_ACTION_DOCS)
      : field(type, DETECT_ACTIONS, DETECT_ACTION_DOCS);
  const rows: [string, FieldMeta][] = [
    ['guardrails.detect', action('DetectAction | { [detector]: DetectorRule }')],
  ];
  for (const detector of DETECTORS) {
    const path = `guardrails.detect.${detector}`;
    rows.push([
      path,
      action(
        'DetectAction | DetectorConfig',
        `${DETECTOR_META[detector].doc} Set one action, or ${settingsOf(detector)}.`,
      ),
    ]);
    if (DETECTOR_META[detector].allow) rows.push(...allowFields(path, detector));
    if (DETECTOR_META[detector].patterns) rows.push(...patternFields(path));
    rows.push([
      `${path}.action`,
      {
        ...action('DetectAction'),
        unset: 'Each boundary keeps its default',
      },
    ]);
    rows.push([`${path}.at`, field('{ [boundary]: DetectAction }')]);
    for (const boundary of DETECTOR_BOUNDARIES[detector]) {
      const unset = DETECT_ACTION_META[DETECT_DEFAULTS[detector][boundary]].label;
      const meta = action('DetectAction', BOUNDARY_META[boundary].doc);
      rows.push([`${path}.at.${boundary}`, { ...meta, unset }]);
    }
  }
  rows.push(...hostDetectorFields('guardrails.detect.*'));
  return Object.fromEntries(rows);
}
/** Gives each field its doc from `FIELD_DOCS`; a field that also writes one here throws, so one text has one source. */
function withFieldDocs(fields: Record<string, FieldMeta>): Record<string, FieldMeta> {
  return Object.fromEntries(
    Object.entries(fields).map(([path, meta]) => {
      const declared = FIELD_DOCS[path];
      if (declared === undefined) return [path, meta];
      if (meta.doc) {
        throw new Error(
          `${path}: a kernel type declares it, so its doc is that JSDoc; use field()`,
        );
      }
      return [path, { ...meta, doc: declared }];
    }),
  );
}
function withScopeAndPresence(fields: Record<string, FieldMeta>): Record<string, FieldMeta> {
  return Object.fromEntries(
    Object.entries(withFieldDocs(fields)).map(([path, meta]) => {
      const scope = profileFieldScope(path);
      return [
        path,
        {
          ...meta,
          ...(scope ? { profileTypes: scope.profileTypes, profileTypesReason: scope.reason } : {}),
          ...PROFILE_FIELD_PRESENCE[path],
        },
      ];
    }),
  );
}
/**
 * Adding a profile field? Write its doc as JSDoc on the type, run `deno task field-docs`, and add
 * it here with `field()`; scope it in `PROFILE_FIELD_SCOPE` if only some types take it, and record
 * it in `PROFILE_FIELD_PRESENCE` if it is required or its absence matters. A map's entries
 * (`models.*`) take their doc from a `@catalog <path> <text>` tag on the map's property.
 */
export const PROFILE_FIELDS: Record<string, FieldMeta> = withScopeAndPresence({
  'profile.id': field('string'),
  'profile.type': field(
    "'text' | 'image' | 'speech' | 'transcription' | 'live' | 'decision' | 'embedding' | 'host'",
    PROFILE_TYPES,
    OPTION_DOCS.PROFILE_TYPES,
  ),
  identity: field('{ handle, options?, system? }'),
  'identity.handle': field('string'),
  'identity.options': field('Record<string, OptionDecl>'),
  'identity.options.*': field('OptionDecl'),
  'identity.options.*.label': field('string'),
  'identity.options.*.choices': field('OptionChoice[]'),
  'identity.options.*.choices.*.value': field('string'),
  'identity.options.*.choices.*.description': field('string'),
  'identity.system': field('string | Array<string | Array<string | { private: string }>>'),
  models: field('Record<ModelId, ModelBinding | DecisionModelBinding>'),
  'models.*': field('ModelBinding | DecisionModelBinding'),
  'models.*.protocol': field('string'),
  'models.*.provider': field('string'),
  'models.*.keySlot': field('KeySlot'),
  'models.*.fallbackKeySlot': field('KeySlot'),
  'models.*.options': field('JsonObject'),
  providerContinuation: field('ProviderContinuationPolicy'),
  'providerContinuation.history': field("'host' | 'stateless' | 'provider'", [
    'host',
    'stateless',
    'provider',
  ]),
  'models.*.apiId': field('string'),
  'models.*.timeoutMs': field('number'),
  'models.*.limits': field('ProviderLimits'),
  'models.*.limits.operationTimeoutMs': field('number'),
  'models.*.limits.connectTimeoutMs': field('number'),
  'models.*.limits.liveStepTimeoutMs': field('number'),
  'models.*.limits.maxWireRecordBytes': field('number'),
  'models.*.limits.maxWireResponseBytes': field('number'),
  'models.*.limits.maxEventBytes': field('number'),
  'models.*.limits.maxStepBytes': field('number'),
  'models.*.limits.maxStepEvents': field('number'),
  'models.*.limits.maxPendingToolCalls': field('number'),
  decision: field('{ contract: DecisionContractId }'),
  'decision.contract': field('string'),
  'models.*.efforts': field('Record<string, ThinkingLevel>'),
  'models.*.efforts.*': field(
    unionType(THINKING_LEVELS),
    THINKING_LEVELS,
    OPTION_DOCS.THINKING_LEVELS,
  ),
  'models.*.defaultEffort': field('string'),
  'models.*.allowEffortSelect': field('boolean'),
  'models.*.summaries': field('boolean'),
  'models.*.maxOutputTokens': field('number'),
  'models.*.temperature': field('number'),
  'models.*.builtInTools': field('BuiltinToolId[]'),
  'models.*.compaction': field('CompactionSpec'),
  'models.*.compaction.maxTokens': field('number'),
  'models.*.compaction.trigger': field(
    '(ctx: CompactionTriggerContext) => boolean | Promise<boolean>',
  ),
  'models.*.compaction.compactAt': field('number'),
  'models.*.compaction.previousExchanges': field('number'),
  'models.*.compaction.profile': {
    ...field('ProfileId'),
    unset: 'The agent itself',
  },
  'models.*.compaction.timing': field(
    unionType(COMPACTION_TIMINGS),
    COMPACTION_TIMINGS,
    OPTION_DOCS.COMPACTION_TIMINGS,
  ),
  'models.*.compaction.meter': field(
    unionType(COMPACTION_METERS),
    COMPACTION_METERS,
    OPTION_DOCS.COMPACTION_METERS,
  ),
  'models.*.compaction.writer': field(
    unionType(COMPACTION_WRITERS),
    COMPACTION_WRITERS,
    OPTION_DOCS.COMPACTION_WRITERS,
  ),
  'profile.defaultModel': field('ModelId'),
  'profile.allowModelSelect': field('boolean'),
  'profile.maxSteps': field('number'),
  tools: field('{ allow: ToolId[]; t1Policy?; t2Loader?; parallel?; showData?; loopGuard? }'),
  'tools.allow': field('ToolId[]'),
  'tools.t1Policy': field('(ctx) => ToolId[] | Promise<ToolId[]>'),
  'tools.t2Loader': field('ToolId'),
  'tools.parallel': field('boolean'),
  'tools.showData': field('boolean'),
  'tools.loopGuard': field('{ sameCall?: boolean; toolFailures?: number }'),
  'tools.loopGuard.sameCall': field('boolean'),
  'tools.loopGuard.toolFailures': field('number'),
  inputs: field('ProfileInputsSpec | DecisionInputsSpec'),
  'inputs.state': field("'json'", ['json']),
  'inputs.maxStateBytes': field('number'),
  'inputs.text': field('boolean'),
  'inputs.attachments': field('{ accept: string[]; anotherDevice?: boolean }'),
  'inputs.attachments.anotherDevice': field('boolean'),
  'inputs.attachments.accept': field(
    'string[]',
    ATTACHMENT_ACCEPT_MIMES,
    'Common types; any MIME type can be listed.',
  ),
  'inputs.voice': field('{ accept: string[] }'),
  'inputs.voice.accept': field(
    'string[]',
    VOICE_ACCEPT_MIMES,
    'Common audio types; any MIME type can be listed.',
  ),
  'inputs.maxTextChars': field('number'),
  'inputs.maxFiles': field('number'),
  'inputs.maxBytes': field('number'),
  'inputs.maxTurnBytes': field('number'),
  'inputs.limitsByMime': field('Record<string, number>'),
  'inputs.limitsByMime.*': field('number'),
  'inputs.options': field('Record<string, OptionDecl>'),
  'inputs.options.*': field('OptionDecl'),
  'inputs.options.*.label': field('string'),
  'inputs.options.*.choices': field('OptionChoice[]'),
  'inputs.options.*.choices.*.value': field('string'),
  'inputs.options.*.choices.*.description': field('string'),
  'inputs.context': field('{ from: ContextSender[]; maxChars: number }'),
  'inputs.context.from': field(
    "Array<'client' | 'server'>",
    CONTEXT_SENDERS,
    OPTION_DOCS.CONTEXT_SENDERS,
  ),
  'inputs.context.maxChars': field('number'),
  outputs: field('ProfileOutputsSpec'),
  'outputs.structured': field('StructuredSchemaId | StructuredByOption | null'),
  image: field('ProfileImageSpec'),
  'image.aspectRatio': field('string'),
  'image.resolution': field('string'),
  'image.mimeType': field('string'),
  'image.quality': field('string'),
  'image.background': field('string'),
  'image.n': field('number'),
  'image.seed': field('number'),
  'image.outputCompression': field('number'),
  'image.references': field('Array<TurnBlob | TurnMediaRef>'),
  'image.includeText': field('boolean'),
  speech: field('ProfileSpeechSpec'),
  'speech.voice': field('string'),
  'speech.style': field('string'),
  'speech.speed': field('number'),
  'speech.format': field(
    unionType(SPEECH_AUDIO_FORMATS),
    SPEECH_AUDIO_FORMATS,
    OPTION_DOCS.SPEECH_AUDIO_FORMATS,
  ),
  live: field('ProfileLiveSpec'),
  'live.ingress': field('LiveIngressSpec'),
  'live.ingress.audio': field('boolean'),
  'live.ingress.video': field('boolean'),
  'live.ingress.text': field('boolean'),
  'live.voice': field('string'),
  'live.vad': field('LiveVadSpec'),
  'live.vad.activityHandling': field(
    unionType(LIVE_ACTIVITY_HANDLINGS),
    LIVE_ACTIVITY_HANDLINGS,
    OPTION_DOCS.LIVE_ACTIVITY_HANDLINGS,
  ),
  'live.vad.startSensitivity': field(
    unionType(LIVE_START_SENSITIVITIES),
    LIVE_START_SENSITIVITIES,
    OPTION_DOCS.LIVE_START_SENSITIVITIES,
  ),
  'live.vad.endSensitivity': field(
    unionType(LIVE_END_SENSITIVITIES),
    LIVE_END_SENSITIVITIES,
    OPTION_DOCS.LIVE_END_SENSITIVITIES,
  ),
  'live.vad.prefixPaddingMs': field('number'),
  'live.vad.silenceDurationMs': field('number'),
  'live.sessionResumption': field('boolean'),
  'live.greeting': field('string'),
  'live.resumed': field('{ prompt: string; afterMs?: number }'),
  'live.resumed.prompt': field('string'),
  'live.resumed.afterMs': field('number'),
  'live.contextCompression': field('LiveContextCompressionSpec'),
  'live.contextCompression.triggerTokens': field('number'),
  'live.contextCompression.slidingWindow': field('LiveSlidingWindowSpec'),
  'live.contextCompression.slidingWindow.targetTokens': field('number'),
  'live.transcription': field('LiveTranscriptionSpec'),
  'live.transcription.input': field('boolean'),
  'live.transcription.output': field('boolean'),
  'outputs.validation': field('ProfileValidationSpec'),
  'outputs.validation.fields': field('Record<string, ProfileValidator>'),
  'outputs.validation.fields.*': field(
    '(candidate: unknown, options?: Record<string, string>) => ValidationResult | Promise<ValidationResult>',
  ),
  'outputs.validation.items': field('Record<string, ProfileItemRule>'),
  'outputs.validation.items.*': field('ProfileItemRule'),
  'outputs.validation.items.*.check': field(
    '(item: unknown, turn: ItemCheckTurn) => ValidationResult | Promise<ValidationResult>',
  ),
  'outputs.validation.items.*.onFail': field("'drop' | 'fix'", ITEM_FAIL_ACTIONS),
  'outputs.validation.items.*.key': field('(item: unknown) => string | number'),
  'outputs.validation.maxRetries': field('number'),
  'outputs.streaming': field('ProfileStreamingSpec'),
  'outputs.streaming.mode': field(unionType(STREAM_MODES), STREAM_MODES, OPTION_DOCS.STREAM_MODES),
  'outputs.streaming.streamThoughts': field('boolean'),
  turnBehaviour: field('ProfileTurnBehaviourSpec'),
  'turnBehaviour.resumption': field('ProfileTurnResumptionSpec'),
  'turnBehaviour.resumption.allowContinue': field(
    'ContinueStopKind[]',
    CONTINUE_STOP_KINDS,
    OPTION_DOCS.CONTINUE_STOP_KINDS,
  ),
  'turnBehaviour.resumption.autoContinue': field(
    'ContinueStopKind[]',
    CONTINUE_STOP_KINDS,
    OPTION_DOCS.CONTINUE_STOP_KINDS,
  ),
  'turnBehaviour.resumption.maxContinues': field('number'),
  'turnBehaviour.resumption.partialReply': field(
    "'retract' | 'continue'",
    PARTIAL_REPLY_MODES,
    OPTION_DOCS.PARTIAL_REPLY_MODES,
  ),
  'turnBehaviour.allowSteering': field('boolean'),
  'turnBehaviour.atStepLimit': field(
    "'stop' | 'answer'",
    STEP_LIMIT_MODES,
    OPTION_DOCS.STEP_LIMIT_MODES,
  ),
  guardrails: field('ProfileGuardrailsSpec'),
  'guardrails.quota': field('QuotaGuardrailSpec'),
  'guardrails.quota.perDay': field('number'),
  ...detectFields(),
  'guardrails.blockedReply': field('BlockedReplySpec'),
  'guardrails.blockedReply.onBlock': field(
    unionType(BLOCKED_REPLY_ON_BLOCK),
    BLOCKED_REPLY_ON_BLOCK,
    OPTION_DOCS.BLOCKED_REPLY_ON_BLOCK,
  ),
  'guardrails.blockedReply.maxRetries': field('number'),
  'guardrails.speech': field(
    unionType(LIVE_SPEECH_MODES),
    LIVE_SPEECH_MODES,
    OPTION_DOCS.LIVE_SPEECH_MODES,
  ),
  'guardrails.network': field('NetworkGuardrailSpec'),
  'guardrails.network.allowPrivateNetworks': field('boolean'),
  'guardrails.network.allowedHosts': field('string[]'),
  'guardrails.network.allowedSchemes': field('string[]'),
  'guardrails.taint': field('TaintGuardrailSpec'),
  'guardrails.taint.afterRemoteRead': field('TaintAccessGates'),
  'guardrails.taint.afterRemoteRead.write': field(
    unionType(TAINT_GATES),
    TAINT_GATES,
    OPTION_DOCS.TAINT_GATES,
  ),
  'guardrails.taint.afterRemoteRead.destructive': field(
    unionType(TAINT_GATES),
    TAINT_GATES,
    OPTION_DOCS.TAINT_GATES,
  ),
  'guardrails.taint.remoteDestination': field(
    unionType(TAINT_GATES),
    TAINT_GATES,
    OPTION_DOCS.TAINT_GATES,
  ),
  'guardrails.disclosure': field('{ enforce: DecisionDisclosureEnforcer }'),
  'guardrails.disclosure.enforce': field(
    '(state, context) => DecisionDisclosureVerdict | Promise<DecisionDisclosureVerdict>',
  ),
  labels: field('LabelOverrides'),
  'labels.*': field('string'),
  observability: field('ProfileObservabilitySpec'),
  'observability.writeTo': field('false | string | TraceSink'),
  'observability.sampleRate': field('number'),
  'observability.include': field('TraceIncludeSpec'),
  'observability.include.upstreamLog': field('boolean'),
  'observability.include.outboundWire': field('boolean'),
  'observability.include.evidenceRaw': field('boolean'),
  'observability.include.usage': field('boolean'),
  'observability.include.guardrailDecisions': field('boolean'),
  'observability.include.guardrailMatchPreview': field('boolean'),
  'observability.resource': field('Record<string, TraceAttributeValue>'),
  'observability.scrub': field('TraceScrubSpec'),
  'observability.scrub.sensitive': field('ScrubSwitch'),
  'observability.scrub.injection': field('ScrubSwitch'),
  'observability.scrub.canary': field('ScrubSwitch'),
  'observability.retainForDays': field('number'),
  'observability.rotateAfterMiB': field('number'),
  'observability.onWriteError': field('(err: unknown) => void'),
});
const TOOL_TYPE_FIELD = field(unionType(TOOL_TYPES), TOOL_TYPES, OPTION_DOCS.TOOL_TYPES);
/**
 * The catalog of the fields `registerTool` takes, keyed `registerTool.<field>`. The `studio.` and
 * `local.` rows are the studio's own; a builder never sets them.
 */
export const EXTRA_FIELDS: Record<string, FieldMeta> = withFieldDocs({
  'done.stop.kind': field('TurnStopKind', TURN_STOP_KINDS, OPTION_DOCS.TURN_STOP_KINDS),
  'registerTool.type': TOOL_TYPE_FIELD,
  /** Studio-only rows: the editor's local-model connection, and a decision's questions and images. */
  'local.baseUrl': field('string'),
  'studio.remoteTools': {
    ...field('boolean'),
    unset: 'Off',
  },
  'decision.questions.id': field('string'),
  'decision.questions.type': field(
    unionType(DECISION_QUESTION_TYPES),
    DECISION_QUESTION_TYPES,
    OPTION_DOCS.DECISION_QUESTION_TYPES,
  ),
  'decision.questions.instructions': field('DecisionEntry'),
  'decision.questions.image': {
    ...field('string'),
    unset: 'The image the instructions name',
  },
  'decision.images': field('Record<string, DecisionAsset>'),
  'decision.images.name': field('string'),
  'registerTool.name': field('string'),
  'registerTool.description': field('string'),
  'registerTool.input': field('ZodSchema'),
  'registerTool.output': field('ZodSchema'),
  'registerTool.handler': field('ToolHandler'),
  'registerTool.endpoint': field('string'),
  'registerTool.method': field(unionType(HTTP_METHODS), HTTP_METHODS),
  'registerTool.headers': field('Record<string, string>'),
  'registerTool.mapping': field('{ pathParams?, queryParams?, bodyParam? }'),
  'registerTool.mapping.pathParams': field('string[]'),
  'registerTool.mapping.queryParams': field('string[]'),
  'registerTool.mapping.bodyParam': field('string'),
  'registerTool.serverUrl': field('string'),
  'registerTool.mcpToolName': field('string'),
  'registerTool.profile': field('ProfileId'),
  'registerTool.answeredBy': {
    ...field("'page'", ['page']),
    unset: 'Its handler',
  },
  'registerTool.clientRenderable': {
    ...field('{ input: string[] } | { output: string[] }'),
    unset: 'Nothing is made for the person',
  },
  'registerTool.steps': {
    ...field('Record<string, ToolStepDef>'),
    unset: 'No steps',
  },
  'registerTool.maxResponseBytes': {
    ...field('number'),
    unset: 'No limit',
  },
  'registerTool.session': {
    ...field('McpSessionLimits'),
    unset: 'No limits',
  },
  'registerTool.session.idleMs': {
    ...field('number'),
    unset: 'No limit',
  },
  'registerTool.session.max': {
    ...field('number'),
    unset: 'No limit',
  },
  'registerTool.maxCallsPerTurn': {
    ...field('number'),
    unset: 'As many as its steps allow',
  },
  'registerTool.fieldText': {
    ...field('Partial<Record<keyof AgentToolInput, string>>'),
    unset: 'The fields carry no text',
  },
  'registerTool.hostFields': {
    ...field('Record<string, ZodType>'),
    unset: 'The input is only what the profile takes',
  },
  'registerTool.hostOnly': {
    ...field("Array<'attachments' | 'voice' | 'options' | 'speech'>"),
    unset: 'The model can fill every channel the profile takes',
  },
  'registerTool.auth': {
    ...field('ToolAuthConfig | ToolAuthFor'),
    unset: 'No credential',
  },
  'registerTool.auth.type': field(
    unionType(TOOL_AUTH_TYPES),
    TOOL_AUTH_TYPES,
    OPTION_DOCS.TOOL_AUTH_TYPES,
  ),
  'registerTool.auth.slot': field('string'),
  'registerTool.auth.service': field('string'),
  'registerTool.auth.headerName': {
    ...field('string'),
    unset: 'Authorization',
  },
  'registerTool.auth.headerPrefix': {
    ...field('string'),
    unset: '"Bearer " for tokens, nothing for API keys',
  },
  'registerTool.auth.queryParam': {
    ...field('string'),
    unset: 'The key goes in a header',
  },
  'registerTool.auth.onUnauthenticated': {
    ...field(
      unionType(AUTH_UNAUTHENTICATED_POLICIES),
      AUTH_UNAUTHENTICATED_POLICIES,
      OPTION_DOCS.AUTH_UNAUTHENTICATED_POLICIES,
    ),
    unset: 'gate',
  },
  'registerTool.auth.preResolved': field('Partial<OAuthEndpoints & { resource: string }>'),
  'registerTool.auth.scopes': field('string[]'),
  'registerTool.auth.clientId': field('string'),
  'registerTool.auth.redirectUri': field('string'),
  'studio.authType': field(
    unionType(STUDIO_AUTH_TYPES),
    STUDIO_AUTH_TYPES,
    OPTION_DOCS.STUDIO_AUTH_TYPES,
  ),
  'studio.optionShown': field('boolean'),
  'studio.modelId': { ...field('string'), required: true },
  'studio.effortAlias': { ...field('string'), required: true },
  'studio.contextPreview': { ...field('JSON'), unset: 'No context is sent' },
  'studio.imageReference': field('{ data, mimeType } | { uri }'),
  'studio.schemaId': { ...field('string'), required: 'when the reply is structured' },
  'studio.continueAfter': { ...field('ContinueStopKind[]'), unset: 'Never' },
  'studio.patternKind': field("'words' | 'pattern'", ['words', 'pattern']),
  'studio.detectorKey': { ...field('string'), required: true },
  'studio.contentTools': { ...field('string[]'), required: 'with Only or Except' },
  'studio.provider.id': { ...field('string'), required: true },
  'studio.provider.definition': { ...field('string'), required: true },
  'studio.provider.keySlot': { ...field('KeySlot'), unset: 'Each model names its own' },
  'studio.provider.fallbackKeySlot': { ...field('KeySlot'), unset: 'No second try' },
  'studio.testCredential': field('string'),
  'studio.stubOutput': {
    ...field('Record<string, unknown>'),
    unset: 'A stand-in built from the output schema',
  },
  'studio.sampleInput': field('Record<string, unknown>'),
  'registerTool.inputSchema': field('Record<string, unknown>'),
  'registerTool.outputSchema': field('Record<string, unknown>'),
  'registerStructured.jsonSchema': field('Record<string, unknown>'),
  'registerTool.access': field(
    'ToolAccess | ToolAccessByInput',
    TOOL_ACCESS,
    OPTION_DOCS.TOOL_ACCESS,
  ),
  'registerTool.access.values': field('ToolAccess[]'),
  'registerTool.access.of': field('(input) => ToolAccess'),
  'registerTool.loadTier': field(
    unionType(TOOL_LOAD_TIERS),
    TOOL_LOAD_TIERS,
    OPTION_DOCS.TOOL_LOAD_TIERS,
  ),
  'registerTool.permission': field(
    unionType(TOOL_PERMISSION),
    TOOL_PERMISSION,
    OPTION_DOCS.TOOL_PERMISSION,
  ),
  'registerTool.preTool': field('(input, ctx) => StageResult | undefined'),
  'registerTool.exposeToModel': {
    ...field('boolean'),
    unset: 'The model can',
  },
  'registerTool.keepsMedia': {
    ...field('boolean'),
    unset: 'The saved outcome keeps the bytes',
  },
  'registerTool.sources': field('(output) => Source[]'),
  'registerTool.cost': field('(output) => ToolCallCost'),
  'registerTool.media': field('(output) => ToolMediaEntry[]'),
  'registerTool.imageLimits': {
    ...field('ToolImageLimits'),
    unset: 'No limit',
  },
  'registerTool.askInputSchema': field('Record<string, unknown>'),
  'registerTool.conflictsWith': field('string[]'),
  'registerTool.limit': {
    ...field('HttpToolLimit'),
    unset: 'No limit',
  },
  'registerTool.timeoutMs': {
    ...field('number'),
    unset: "As long as the caller's signal lets it",
  },
  'registerTool.after': {
    ...field('boolean'),
    unset: 'The model sets no order',
  },
  'registerTool.background': {
    ...field(
      "'always' | { afterMs: number } | 'ask' | 'never'",
      TOOL_BACKGROUND_MODES,
      OPTION_DOCS.TOOL_BACKGROUND_MODES,
    ),
    unset: "'never': the model gets its reply when the body ends",
  },
  'registerTool.background.afterMs': field('number'),
  'registerTool.live': {
    ...field('ToolLive'),
    unset: 'NON_BLOCKING, and the model takes each result as it does by default',
  },
  'registerTool.live.behavior': {
    ...field(unionType(LIVE_TOOL_BEHAVIORS), LIVE_TOOL_BEHAVIORS, OPTION_DOCS.LIVE_TOOL_BEHAVIORS),
    unset: "'NON_BLOCKING': the model goes on talking while the call runs",
  },
  'registerTool.live.scheduling': {
    ...field(
      unionType(LIVE_TOOL_SCHEDULINGS),
      LIVE_TOOL_SCHEDULINGS,
      OPTION_DOCS.LIVE_TOOL_SCHEDULINGS,
    ),
    unset: 'None is sent, and the model takes the result as it does by default',
  },
  'registerTool.category': field('string'),
  'registerTool.labels': field('ToolLabels'),
  'registerTool.labels.activity': {
    ...field('string | string[]'),
    unset: 'The tool name, in words',
  },
  'registerTool.labels.activityPast': {
    ...field('string | string[]'),
    unset: 'The tool name, in words',
  },
  'registerTool.labels.activityFailed': {
    ...field('string | string[]'),
    unset: "Couldn't complete, then the tool name in words",
  },
  'registerTool.labels.request': {
    ...field('string | string[]'),
    unset: 'The tool name, in words',
  },
  'registerTool.paths': {
    ...field('string[]'),
    unset: 'Every path',
  },
});
/** `labels.<key>` resolves to `labels.*` with that key's own note. */
export function fieldMeta(path: string): FieldMeta | undefined {
  const meta = PROFILE_FIELDS[path] ?? EXTRA_FIELDS[path];
  if (meta || !path.startsWith('labels.')) return meta;
  const key = path.slice('labels.'.length);
  const wildcard = PROFILE_FIELDS['labels.*'];
  if (!wildcard || !Object.hasOwn(LABEL_NOTES, key)) return undefined;
  return { ...wildcard, doc: LABEL_NOTES[key as LabelKey] };
}
/** A setting the catalog cannot hold: where it is written, and why. */
export interface FieldProblem {
  path: string;
  message: string;
}

const isText = (value: unknown) => typeof value === 'string';
const isTextList = (value: unknown) => Array.isArray(value) && value.every(isText);

const PLAIN_KINDS: Readonly<Record<string, (value: unknown) => boolean>> = {
  string: isText,
  ModelId: isText,
  ProfileId: isText,
  ToolId: isText,
  KeySlot: isText,
  number: (value) => typeof value === 'number',
  boolean: (value) => typeof value === 'boolean',
  'string[]': isTextList,
  'ToolId[]': isTextList,
  'BuiltinToolId[]': isTextList,
};

/** Why `value` cannot be `meta`'s field. A range or a shape stays with the check that owns it. */
function valueProblem(meta: FieldMeta, value: unknown): string | undefined {
  const { options, type } = meta;
  if (value === null) return undefined;
  if (options && (typeof value === 'string' || /^'[^{]*$/.test(type))) {
    if (options.includes(value as string)) return undefined;
    return `${JSON.stringify(value)} is not one of ${options.map((option) => `'${option}'`).join(', ')}.`;
  }
  const isKind = PLAIN_KINDS[type];
  return !isKind || isKind(value) ? undefined : `has to be a ${type}.`;
}

/** Each object path of the catalog, with the keys it takes. */
function keysByParent(fields: Record<string, FieldMeta>): Map<string, Set<string>> {
  const children = new Map<string, Set<string>>([['', new Set()]]);
  for (const path of Object.keys(fields)) {
    const parent = path.includes('.') ? path.slice(0, path.lastIndexOf('.')) : '';
    children.set(
      parent,
      (children.get(parent) ?? new Set()).add(path.slice(parent.length && parent.length + 1)),
    );
  }
  return children;
}

/** What is wrong with the value at `at`, as the object `parent` of the catalog: its form or its keys. */
function shapeProblems(
  at: string,
  value: unknown,
  parent: string,
  keys: Set<string>,
  meta: FieldMeta | undefined,
): FieldProblem[] {
  if (value === null) return [];
  if (typeof value !== 'object' || Array.isArray(value)) {
    if (!parent || /\||\[\]/.test(meta?.type ?? '')) return [];
    return [{ path: at, message: `has to be an object of ${[...keys].join(', ')}.` }];
  }
  return Object.keys(value)
    .filter((key) => !keys.has(key))
    .map((key) => ({
      path: at ? `${at}.${key}` : key,
      message: `is not a setting; ${at || 'this'} takes ${[...keys].join(', ')}.`,
    }));
}

/** The problems of `root` against `fields`, each keyed by the path of keys it names. */
function fieldProblems(root: unknown, fields: Record<string, FieldMeta>): FieldProblem[] {
  const problems: FieldProblem[] = [];
  for (const [parent, keys] of keysByParent(fields)) {
    // why: A detector's own settings are `detectProblem`'s: which it takes depends on the detector.
    if (keys.has('*') || parent.startsWith('guardrails.detect')) continue;
    for (const [at, value] of parent ? valuesAt(root, parent.split('.')) : [['', root] as const]) {
      problems.push(...shapeProblems(at, value, parent, keys, fields[parent]));
    }
  }
  for (const [path, meta] of Object.entries(fields)) {
    for (const [at, value] of valuesAt(root, path.split('.'))) {
      const message = valueProblem(meta, value);
      if (message) problems.push({ path: at, message });
    }
  }
  return problems;
}

const PROFILE_CATALOG = Object.fromEntries(
  Object.entries(PROFILE_FIELDS).map(([path, meta]) => [profileKeysOf(path).join('.'), meta]),
);

/** Every setting in a profile definition that the catalog cannot hold. Nothing here needs a complete profile. */
export function profileFieldProblems(profile: unknown): FieldProblem[] {
  return fieldProblems(profile, PROFILE_CATALOG);
}

const TOOL_CATALOG = Object.fromEntries(
  Object.entries(EXTRA_FIELDS)
    .filter(([path]) => path.startsWith('registerTool.'))
    .map(([path, meta]) => [path.slice('registerTool.'.length), meta]),
);

/** Every setting in a tool definition that the catalog cannot hold. Nothing here needs a complete tool. */
export function toolFieldProblems(tool: unknown): FieldProblem[] {
  return fieldProblems(tool, TOOL_CATALOG);
}

export { API_EXPORTS, type ApiExportMeta, REQUEST_FIELDS } from './api-catalog.ts';
export type {
  ProfileGraphEditor,
  ProfileGraphFacet,
  ProfileGraphFacetId,
  ProfileGraphRole,
} from './profile-graph.ts';
export { PROFILE_GRAPH, profileGraphFacet, spineFacetsForProfileType } from './profile-graph.ts';
