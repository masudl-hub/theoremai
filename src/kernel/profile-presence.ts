// why: Leaf module: `schema.ts` reads it at load time. `defineProfile` enforces the requirements;
// this records them for display.
/** labels-exempt-file: authoring field-meta presence notes — not runtime user or model copy (P2) */
export interface ProfileFieldPresence {
  /** The profile must set the field: always (`true`), or only in the case named. */
  required?: true | string;
  /** What leaving the field out does, as a short phrase a blank control can show. */
  unset?: string;
  /**
   * The value leaving the field out stands for, where one value says it: a profile that writes
   * this value and one that leaves the field out are the same profile.
   */
  value?: unknown;
}
/** The most model calls a turn makes when its profile sets no `maxSteps`. */
export const DEFAULT_MAX_STEPS = 20;
/** Presence for profile paths, keyed like `PROFILE_FIELDS` (`models.*` matches every binding). */
export const PROFILE_FIELD_PRESENCE: Readonly<Record<string, ProfileFieldPresence>> = {
  'profile.id': { required: true },
  'profile.type': { required: true },
  identity: { required: true },
  'identity.handle': { required: true },
  'identity.options': { unset: 'No options the code states' },
  'identity.system': { unset: "Only the kernel's notes" },
  tools: { required: true },
  'tools.allow': { required: true },
  image: { required: true },
  speech: { required: true },
  live: { required: true },
  decision: { required: true },
  'decision.contract': { required: true },
  models: { required: true },
  'profile.defaultModel': {
    required: 'when more than one model is declared',
    unset: 'The only model',
  },
  'profile.allowModelSelect': { unset: 'Off', value: false },
  'profile.maxSteps': { unset: `${DEFAULT_MAX_STEPS} model calls`, value: DEFAULT_MAX_STEPS },
  'models.*.protocol': { required: true },
  'models.*.provider': { required: true },
  'models.*.options': { unset: "The protocol's defaults" },
  'models.*.keySlot': { unset: 'Provider primary slot' },
  'models.*.fallbackKeySlot': { unset: 'Provider fallback slot, when configured' },
  providerContinuation: { unset: 'The host keeps the history' },
  'providerContinuation.history': { unset: 'host', value: 'host' },
  'models.*.apiId': { required: true },
  'models.*.builtInTools': { unset: 'None', value: [] },
  'models.*.maxOutputTokens': { unset: 'Provider default' },
  'models.*.temperature': { unset: 'Provider default' },
  'models.*.summaries': { unset: 'Provider default' },
  'models.*.efforts': { unset: 'Provider default' },
  'models.*.defaultEffort': {
    required: 'when more than one effort is declared',
    unset: 'The only effort',
  },
  'models.*.allowEffortSelect': { unset: 'Off', value: false },
  'models.*.timeoutMs': { unset: 'No timeout' },
  'models.*.limits': { unset: 'No limits' },
  ...Object.fromEntries(
    [
      'operationTimeoutMs',
      'connectTimeoutMs',
      'liveStepTimeoutMs',
      'maxWireRecordBytes',
      'maxWireResponseBytes',
      'maxEventBytes',
      'maxStepBytes',
      'maxStepEvents',
      'maxPendingToolCalls',
    ].map((field) => [`models.*.limits.${field}`, { unset: 'No limit' }]),
  ),
  'models.*.compaction': { unset: 'Off' },
  'models.*.compaction.maxTokens': { required: true },
  'models.*.compaction.compactAt': { required: true },
  'models.*.compaction.previousExchanges': { required: true },
  'models.*.compaction.profile': { unset: 'The agent itself, on a text profile' },
  'models.*.compaction.trigger': { unset: 'compactAt of maxTokens' },
  'models.*.compaction.timing': { required: true },
  'models.*.compaction.meter': { unset: 'history', value: 'history' },
  'models.*.compaction.writer': { unset: 'compactor', value: 'compactor' },
  inputs: { required: 'on every type that takes it but live', unset: 'No options or context' },
  'inputs.text': { unset: 'Accepted', value: true },
  'inputs.maxTextChars': { unset: 'No limit' },
  'inputs.attachments.accept': { unset: 'No attachments' },
  'inputs.attachments.anotherDevice': { unset: 'This device only' },
  'inputs.voice.accept': { unset: 'No voice' },
  'inputs.maxFiles': { required: 'when attachments or voice is set' },
  'inputs.maxBytes': { required: 'when attachments or voice is set' },
  'inputs.maxTurnBytes': { required: 'when attachments or voice is set' },
  'inputs.state': { required: true },
  'inputs.maxStateBytes': { unset: 'No cap' },
  'inputs.limitsByMime': { unset: 'maxBytes for every type' },
  'inputs.options': { unset: 'No options a person picks' },
  'inputs.context': { unset: 'No context' },
  'inputs.context.from': { required: true },
  'inputs.context.maxChars': { required: true },
  'outputs.structured': { unset: 'Free text', value: null },
  'outputs.validation.maxRetries': { unset: '0', value: 0 },
  'outputs.streaming.mode': { unset: 'sse', value: 'sse' },
  'outputs.streaming.streamThoughts': { unset: 'On', value: true },
  'turnBehaviour.resumption.allowContinue': {
    unset: 'All four',
    value: ['length', 'stream_incomplete', 'provider_error', 'answer_missing'],
  },
  'turnBehaviour.resumption.autoContinue': {
    unset: 'length and stream_incomplete',
    value: ['length', 'stream_incomplete'],
  },
  'turnBehaviour.resumption.maxContinues': { unset: 'No cap' },
  'turnBehaviour.resumption.partialReply': {
    required: 'on a text profile whose autoContinue names provider_error or stream_incomplete',
    unset: 'No failed call is sent again',
  },
  'turnBehaviour.allowSteering': { unset: 'On', value: true },
  'turnBehaviour.atStepLimit': { unset: 'stop', value: 'stop' },
  'guardrails.quota': { unset: 'No limit' },
  'guardrails.detect': { unset: 'Flags what goes to the model' },
  'guardrails.detect.ungiven_images.allow.fromTools': { unset: 'On', value: true },
  'guardrails.detect.ungiven_links.allow.fromTools': { unset: 'On', value: true },
  'guardrails.blockedReply': { unset: 'One rewrite' },
  'guardrails.blockedReply.onBlock': { unset: 'retry', value: 'retry' },
  'guardrails.blockedReply.maxRetries': { unset: '1', value: 1 },
  'guardrails.speech': { unset: 'after_check', value: 'after_check' },
  'guardrails.network.allowPrivateNetworks': { unset: 'Off', value: false },
  'guardrails.network.allowedHosts': { unset: 'None', value: [] },
  'guardrails.network.allowedSchemes': {
    unset: 'https, plus http when allowPrivateNetworks is on',
  },
  'guardrails.taint.afterRemoteRead.write': { unset: 'off', value: 'off' },
  'guardrails.taint.afterRemoteRead.destructive': { unset: 'Same as write' },
  'guardrails.taint.remoteDestination': { unset: 'off', value: 'off' },
  'guardrails.disclosure': { unset: 'No check' },
  'observability.writeTo': { unset: 'No traces, unless runTurn is given a sink' },
  'observability.sampleRate': { unset: '1', value: 1 },
  'observability.include.upstreamLog': { unset: 'On', value: true },
  'observability.include.outboundWire': {
    unset: 'Off; on when the profile has no observability block',
  },
  'observability.include.evidenceRaw': {
    unset: 'Off; on when the profile has no observability block',
  },
  'observability.include.usage': { unset: 'On', value: true },
  'observability.include.guardrailDecisions': { unset: 'On', value: true },
  'observability.include.guardrailMatchPreview': { unset: 'Off', value: false },
  'observability.resource': { unset: 'None' },
  'observability.scrub.sensitive': { unset: 'On', value: true },
  'observability.scrub.injection': { unset: 'On', value: true },
  'observability.scrub.canary': { unset: 'On', value: true },
  'observability.retainForDays': { unset: '14', value: 14 },
  'observability.rotateAfterMiB': { unset: '32', value: 32 },
  'observability.onWriteError': { unset: 'Errors are dropped' },
  'image.aspectRatio': { unset: 'Provider default' },
  'image.resolution': { unset: 'Provider default' },
  'image.mimeType': { unset: 'Provider default' },
  'image.quality': { unset: 'Provider default' },
  'image.background': { unset: 'Provider default' },
  'image.n': { unset: 'Provider default' },
  'image.seed': { unset: 'Provider default' },
  'image.outputCompression': { unset: 'Provider default' },
  'image.references': { unset: 'None' },
  'image.includeText': { unset: 'Off', value: false },
  'speech.voice': { unset: "The turn's speech.voice, else the provider's own, if it has one" },
  'speech.style': { unset: "The turn's speech.style, else no direction" },
  'speech.speed': { unset: "The turn's speech.speed, else the voice's own pace" },
  'speech.format': { unset: 'Provider default' },
  'live.ingress.audio': { unset: 'On', value: true },
  'live.ingress.video': { unset: 'On', value: true },
  'live.ingress.text': { unset: 'Off', value: false },
  'live.voice': { unset: 'Provider default' },
  'live.vad.activityHandling': { unset: 'Provider default' },
  'live.vad.startSensitivity': { unset: 'Provider default' },
  'live.vad.endSensitivity': { unset: 'Provider default' },
  'live.vad.prefixPaddingMs': { unset: 'Provider default' },
  'live.vad.silenceDurationMs': { unset: 'Provider default' },
  'live.sessionResumption': { unset: 'Off', value: false },
  'live.greeting': { unset: 'The agent waits for the visitor' },
  'live.resumed': { unset: 'A resumed call is silent' },
  'live.resumed.prompt': { required: true },
  'live.resumed.afterMs': { unset: '3000' },
  'live.contextCompression': { unset: 'Off' },
  'live.contextCompression.triggerTokens': { unset: 'Provider default' },
  'live.contextCompression.slidingWindow': { required: true },
  'live.contextCompression.slidingWindow.targetTokens': { unset: 'Provider default' },
  'live.transcription.input': { unset: 'Off' },
  'live.transcription.output': {
    unset: 'Off; on with a detector at live_reply',
  },
};

/** The value leaving the field at `path` out stands for, or nothing when no one value says it. */
export function unsetValue(path: readonly string[]): unknown {
  const held = Object.entries(PROFILE_FIELD_PRESENCE).find(([known]) => {
    const keys = known.replace(/^profile\./, '').split('.');
    return keys.length === path.length && keys.every((key, at) => key === '*' || key === path[at]);
  });
  return held?.[1].value;
}
