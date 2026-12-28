import { z } from 'zod';
import { BOUNDARIES, recordOf } from '../guardrails/boundaries.ts';
import { DETECT_ACTIONS, DETECTORS } from '../guardrails/detectors.ts';
import { LABEL_KEYS } from '../guardrails/labels.ts';
import { BLOCKED_REPLY_ON_BLOCK } from '../guardrails/types.ts';
import type { Equals } from '../kernel/util/exact-type.ts';
import {
  COMPACTION_METERS,
  COMPACTION_TIMINGS,
  COMPACTION_WRITERS,
  CONTEXT_SENDERS,
  CONTINUE_STOP_KINDS,
  LIVE_ACTIVITY_HANDLINGS,
  LIVE_END_SENSITIVITIES,
  LIVE_START_SENSITIVITIES,
  PARTIAL_REPLY_MODES,
  SPEECH_AUDIO_FORMATS,
  STEP_LIMIT_MODES,
  STREAM_MODES,
  THINKING_LEVELS,
} from '../kernel/vocabulary.ts';
import { traceAttributesSchema } from '../observability/trace-schema.ts';
import type { ProfileInterface } from './types.ts';

const modelBinding = z.object({
  protocol: z.string(),
  provider: z.string(),
  apiId: z.string(),
  options: z.record(z.string(), z.json()).optional(),
  keySlot: z.string().optional(),
  fallbackKeySlot: z.string().optional(),
  efforts: z.record(z.string(), z.enum(THINKING_LEVELS)).optional(),
  defaultEffort: z.string().optional(),
  allowEffortSelect: z.boolean().optional(),
  summaries: z.boolean().optional(),
  maxOutputTokens: z.number().optional(),
  temperature: z.number().optional(),
  builtInTools: z.array(z.string()).optional(),
  compaction: z
    .object({
      maxTokens: z.number(),
      compactAt: z.number(),
      previousExchanges: z.number(),
      profile: z.string().optional(),
      timing: z.enum(COMPACTION_TIMINGS),
      meter: z.enum(COMPACTION_METERS).optional(),
      writer: z.enum(COMPACTION_WRITERS).optional(),
    })
    .optional(),
  limits: z
    .object({
      operationTimeoutMs: z.number().optional(),
      connectTimeoutMs: z.number().optional(),
      liveStepTimeoutMs: z.number().optional(),
      maxWireRecordBytes: z.number().optional(),
      maxWireResponseBytes: z.number().optional(),
      maxEventBytes: z.number().optional(),
      maxStepBytes: z.number().optional(),
      maxStepEvents: z.number().optional(),
      maxPendingToolCalls: z.number().optional(),
    })
    .optional(),
});

const outputs = z.object({
  structured: z
    .union([
      z.string(),
      z.object({ by: z.string(), map: z.record(z.string(), z.string()), fallback: z.string() }),
      z.null(),
    ])
    .optional(),
  streaming: z
    .object({
      mode: z.enum(STREAM_MODES).optional(),
      streamThoughts: z.boolean().optional(),
    })
    .optional(),
});

const actions = z.object(recordOf(BOUNDARIES, () => z.enum(DETECT_ACTIONS)));

const detect = z.object(recordOf(DETECTORS, () => actions));

const hostDetector = z.object({
  id: z.string(),
  label: z.string(),
  actions,
  names: z.array(z.string()),
  find: z.boolean(),
  contentOf: z
    .union([z.object({ only: z.array(z.string()) }), z.object({ except: z.array(z.string()) })])
    .optional(),
});

const urlAllow = z.object({ hosts: z.array(z.string()), fromTools: z.boolean() });

const guardrails = z.object({
  quota: z.object({ perDay: z.number() }).optional(),
  detect,
  patterns: z
    .partialRecord(
      z.enum(DETECTORS),
      z.object({ theorem: z.boolean(), names: z.array(z.string()) }),
    )
    .optional(),
  host: z.array(hostDetector).optional(),
  allow: z.object({ ungiven_images: urlAllow, ungiven_links: urlAllow }),
  blockedReply: z.object({ onBlock: z.enum(BLOCKED_REPLY_ON_BLOCK), maxRetries: z.number() }),
});

const scrubSwitch = z.union([z.boolean(), z.object({ theorem: z.boolean(), host: z.boolean() })]);

const observability = z.object({
  record: z.boolean(),
  writeTo: z.union([z.literal(false), z.string()]).optional(),
  sampleRate: z.number(),
  include: z.object({
    upstreamLog: z.boolean(),
    outboundWire: z.boolean(),
    evidenceRaw: z.boolean(),
    usage: z.boolean(),
    guardrailDecisions: z.boolean(),
    guardrailMatchPreview: z.boolean(),
  }),
  scrub: z.object({ sensitive: scrubSwitch, injection: scrubSwitch, canary: scrubSwitch }),
  resource: traceAttributesSchema,
  retainForDays: z.number(),
  rotateAfterMiB: z.number(),
  hasOnWriteError: z.boolean(),
});

const profileOptions = z.record(
  z.string(),
  z.object({
    label: z.string().optional(),
    choices: z.array(
      z.object({
        value: z.string(),
        description: z.string().optional(),
      }),
    ),
  }),
);

/** The file limits of an interface's inputs, which every interface type sends the same way. */
export const inputLimitsShape: {
  maxFiles: z.ZodOptional<z.ZodNumber>;
  maxBytes: z.ZodOptional<z.ZodNumber>;
  maxTurnBytes: z.ZodOptional<z.ZodNumber>;
  limitsByMime: z.ZodOptional<z.ZodRecord<z.ZodString, z.ZodNumber>>;
} = {
  maxFiles: z.number().optional(),
  maxBytes: z.number().optional(),
  maxTurnBytes: z.number().optional(),
  limitsByMime: z.record(z.string(), z.number()).optional(),
};

const inputs = z.object({
  text: z.boolean(),
  maxTextChars: z.number().optional(),
  attachments: z
    .object({ accept: z.array(z.string()), acceptAttr: z.string(), anotherDevice: z.boolean() })
    .nullable(),
  voice: z.object({ accept: z.array(z.string()) }).nullable(),
  ...inputLimitsShape,
  options: profileOptions.optional(),
  context: z.object({ from: z.array(z.enum(CONTEXT_SENDERS)), maxChars: z.number() }).optional(),
});

const resumption = z.object({
  allowContinue: z.array(z.enum(CONTINUE_STOP_KINDS)).optional(),
  autoContinue: z.array(z.enum(CONTINUE_STOP_KINDS)).optional(),
  maxContinues: z.number().optional(),
  partialReply: z.enum(PARTIAL_REPLY_MODES).optional(),
});

const mediaTurnBehaviour = z.object({ resumption: resumption.optional() });

const tools = z.object({
  allow: z.array(z.string()),
  page: z.array(z.string()),
  t2Loader: z.string().optional(),
  parallel: z.boolean().optional(),
  showData: z.boolean().optional(),
});

const common = {
  providerContinuation: z
    .object({
      history: z.enum(['host', 'stateless', 'provider']).optional(),
    })
    .optional(),
  id: z.string(),
  models: z.record(z.string(), modelBinding),
  defaultModel: z.string(),
  allowModelSelect: z.boolean().optional(),
  maxSteps: z.number().optional(),
  labels: z.partialRecord(z.enum(LABEL_KEYS), z.string()),
  guardrails: guardrails.optional(),
  observability: observability.optional(),
};

const systemPart = z.union([z.string(), z.strictObject({ private: z.string().min(1) })]);

const profileSystem = z.union([
  z.string(),
  z
    .array(z.union([z.string(), z.array(systemPart).readonly()]))
    .min(1)
    .readonly(),
]);

const identity = z.object({
  handle: z.string(),
  options: profileOptions.optional(),
  system: profileSystem.optional(),
});

const profileInterface = z.discriminatedUnion('type', [
  z.object({
    ...common,
    type: z.literal('text'),
    identity,
    outputs: outputs.optional(),
    inputs,
    tools,
    turnBehaviour: z
      .object({
        resumption: resumption.optional(),
        allowSteering: z.boolean().optional(),
        atStepLimit: z.enum(STEP_LIMIT_MODES).optional(),
      })
      .optional(),
    canStop: z.literal(true),
    allowSteering: z.boolean(),
  }),
  z.object({
    ...common,
    type: z.literal('image'),
    identity,
    outputs: outputs.optional(),
    image: z.object({
      aspectRatio: z.string().optional(),
      resolution: z.string().optional(),
      mimeType: z.string().optional(),
      quality: z.string().optional(),
      background: z.string().optional(),
      n: z.number().int().min(1).optional(),
      seed: z.number().int().optional(),
      outputCompression: z.number().int().min(0).max(100).optional(),
      references: z
        .array(
          z.union([
            z.object({ mimeType: z.string(), data: z.string(), name: z.string().optional() }),
            z.object({ mimeType: z.string(), uri: z.string(), name: z.string().optional() }),
          ]),
        )
        .optional(),
      includeText: z.boolean().optional(),
    }),
    inputs,
    tools,
    turnBehaviour: mediaTurnBehaviour.optional(),
    canStop: z.literal(true),
  }),
  z.object({
    ...common,
    type: z.literal('transcription'),
    identity: z.object({ handle: z.string() }),
    maxSteps: z.never().optional(),
    outputs: outputs.optional(),
    inputs,
    canStop: z.literal(true),
  }),
  z.object({
    ...common,
    type: z.literal('speech'),
    identity: z.object({ handle: z.string() }),
    outputs: outputs.optional(),
    speech: z.object({
      voice: z.string().optional(),
      style: z.string().optional(),
      speed: z.number().optional(),
      format: z.enum(SPEECH_AUDIO_FORMATS).optional(),
    }),
    inputs,
    turnBehaviour: mediaTurnBehaviour.optional(),
    canStop: z.literal(true),
  }),
  z.object({
    ...common,
    type: z.literal('live'),
    identity,
    inputs: inputs.pick({ options: true, context: true }).optional(),
    live: z.object({
      ingress: z
        .object({
          audio: z.boolean().optional(),
          video: z.boolean().optional(),
          text: z.boolean().optional(),
        })
        .optional(),
      voice: z.string().optional(),
      vad: z
        .object({
          activityHandling: z.enum(LIVE_ACTIVITY_HANDLINGS).optional(),
          startSensitivity: z.enum(LIVE_START_SENSITIVITIES).optional(),
          endSensitivity: z.enum(LIVE_END_SENSITIVITIES).optional(),
          prefixPaddingMs: z.number().optional(),
          silenceDurationMs: z.number().optional(),
        })
        .optional(),
      sessionResumption: z.boolean().optional(),
      contextCompression: z
        .object({
          triggerTokens: z.number().optional(),
          slidingWindow: z.object({ targetTokens: z.number().optional() }),
        })
        .optional(),
      transcription: z
        .object({ input: z.boolean().optional(), output: z.boolean().optional() })
        .optional(),
    }),
    tools: tools.pick({ allow: true, page: true }),
    turnBehaviour: z.object({ allowSteering: z.boolean().optional() }).optional(),
  }),
]);
true satisfies Equals<z.infer<typeof profileInterface>, ProfileInterface>;
/** `ProfileInterface`, checked: unnamed fields are dropped, a malformed one fails. */
export const profileInterfaceSchema: z.ZodType<ProfileInterface> = profileInterface;
