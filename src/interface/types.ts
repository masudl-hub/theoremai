import type { Boundary } from '../guardrails/boundaries.ts';
import type {
  ContentOf,
  DetectAction,
  DetectMatrix,
  Detector,
  UrlDetector,
} from '../guardrails/detectors.ts';
import type { GuardrailEvent } from '../guardrails/event-schemas.ts';
import type { LabelOverrides } from '../guardrails/labels.ts';
import type { ResolvedGuardrailPolicy } from '../guardrails/types.ts';
import type { JsonObject } from '../kernel/json.ts';
import type { AskResponse } from '../kernel/tools/ask/answers.ts';
import type { ProfileToolsSpec, ToolCallEdit, ToolPhaseEvent } from '../kernel/tools/types.ts';
import type { ReasoningPart, RenderedItem, ToolFailure } from '../kernel/turn-events.ts';
import type {
  AttachmentValidationIssue,
  CompactionSpec,
  GroundingEvent,
  ImageProfile,
  LiveProfile,
  ModelBinding,
  ModelId,
  ProfileContextSpec,
  ProfileOptions,
  ProfileOutputsSpec,
  ProviderEvidence,
  Source,
  SpeechProfile,
  TextProfile,
  TranscriptionProfile,
  TurnStop,
  TurnTokens,
} from '../kernel/types.ts';
import type { UserPart } from '../kernel/user-parts.ts';
import type { MediaInputKind, ToolAccess } from '../kernel/vocabulary.ts';
import type { ResolvedObservabilityPolicy } from '../observability/types.ts';

/** What a URL detector lets through besides the given URLs, with its defaults applied. */
export interface UrlAllowView {
  hosts: string[];
  fromTools: boolean;
}

/** Whose patterns one detector reads with: the host's are named, never shown. */
export interface DetectorPatternsView {
  /** Whether Theorem's own patterns run. */
  theorem: boolean;
  /** The names of the host's patterns. */
  names: string[];
}

/** A detector of the host's own: what it is called and where it applies, never what it matches. */
export interface HostDetectorView {
  /** Its key in `guardrails.detect`, as in `acme.record`. Its rule is `detect.<id>`. */
  id: string;
  label: string;
  /** Its action at every boundary. */
  actions: Record<Boundary, DetectAction>;
  /** The names of its patterns. */
  names: string[];
  /** Whether it also reads with a function of the host's. */
  find: boolean;
  /** Which tools' content for the person it reads. Absent: it reads everything. */
  contentOf?: ContentOf;
}

/** Guardrails visible to UI — a host detector's `find` is told of, not sent. */
export type ProfileGuardrailsView = Pick<ResolvedGuardrailPolicy, 'quota' | 'blockedReply'> & {
  /** Every detector's action at every boundary. */
  detect: DetectMatrix;
  /** Whose patterns a detector reads with, for each one the profile changed it for. */
  patterns?: Partial<Record<Detector, DetectorPatternsView>>;
  /** The host's own detectors, in the order the profile lists them. The kernel reads with them. */
  host?: HostDetectorView[];
  /** What `ungiven_images` and `ungiven_links` let through. */
  allow: Record<UrlDetector, UrlAllowView>;
};

/** Observability visible to UI — TraceSink / onWriteError functions are omitted. */
export type ProfileObservabilityView = Pick<
  ResolvedObservabilityPolicy,
  'record' | 'sampleRate' | 'include' | 'scrub' | 'resource' | 'retainForDays' | 'rotateAfterMiB'
> & {
  /** false | registered id | 'custom' when writeTo is an inline TraceSink; absent when unset. */
  writeTo?: false | string;
  hasOnWriteError: boolean;
};

/** Resolved `inputs` — `ProfileInputsSpec` plus `acceptAttr` for file pickers. */
export interface ProfileInputsInterface {
  text: boolean;
  /** The longest text, in characters as JavaScript counts them, one message may send, counted as the agent receives it, after the page's redaction. */
  maxTextChars?: number;
  /** `anotherDevice`: the composer offers taking a photo or video on another device. */
  attachments: { accept: string[]; acceptAttr: string; anotherDevice: boolean } | null;
  voice: { accept: string[] } | null;
  maxFiles?: number;
  maxBytes?: number;
  maxTurnBytes?: number;
  limitsByMime?: Record<string, number>;
  /** The options a person picks. */
  options?: ProfileOptions;
  context?: ProfileContextSpec;
}

/**
 * A tool's definition (handler, schemas, endpoint, headers) stays on the host; `t1Policy` too.
 * `page` names the tools the page answers (`answeredBy: 'page'`): the page needs a function for each.
 */
export type ProfileToolsView = Pick<
  ProfileToolsSpec,
  'allow' | 't2Loader' | 'parallel' | 'showData'
> & {
  page: string[];
};

/** A model binding as the interface carries it: a compaction `trigger` is a host function. */
export type ModelBindingView = Omit<ModelBinding, 'compaction'> & {
  compaction?: Omit<CompactionSpec, 'trigger'>;
};

/** `profile.outputs` as the interface carries it: validators are host functions. */
export type ProfileOutputsView = Omit<ProfileOutputsSpec, 'validation'>;

/** What the text, image, and speech interfaces carry in place of their profile's own fields. */
export type ComposerInterfaceFields = {
  models: Record<ModelId, ModelBindingView>;
  outputs?: ProfileOutputsView;
  /** Client keys' overrides (`CLIENT_LABEL_KEYS`), resolved on the host; pass to `labelText`. */
  labels: LabelOverrides;
  inputs: ProfileInputsInterface;
  guardrails?: ProfileGuardrailsView;
  observability?: ProfileObservabilityView;
  /** Always true — composer turns cancel via `TurnRequest.signal`. */
  canStop: true;
};

/** A text profile as a client sees it, without its server-only fields. */
export type TextProfileInterface = Omit<
  TextProfile,
  'inputs' | 'tools' | 'guardrails' | 'observability' | 'labels' | 'models' | 'outputs'
> &
  ComposerInterfaceFields & {
    tools: ProfileToolsView;
    /** From `turnBehaviour.allowSteering` (default true on text). */
    allowSteering: boolean;
  };

/** An image profile as a client sees it, without its server-only fields. */
export type ImageProfileInterface = Omit<
  ImageProfile,
  'inputs' | 'tools' | 'guardrails' | 'observability' | 'labels' | 'models' | 'outputs'
> &
  ComposerInterfaceFields & { tools: ProfileToolsView };

/** A speech profile as a client sees it, without its server-only fields. */
export type SpeechProfileInterface = Omit<
  SpeechProfile,
  'guardrails' | 'observability' | 'labels' | 'models' | 'outputs'
> &
  ComposerInterfaceFields;

/** A transcription profile as a client sees it, without its server-only fields. */
export type TranscriptionProfileInterface = Omit<
  TranscriptionProfile,
  'guardrails' | 'observability' | 'labels' | 'models' | 'outputs' | 'inputs'
> &
  ComposerInterfaceFields;

/** A live profile as a client sees it, without its server-only fields. */
export type LiveProfileInterface = Omit<
  LiveProfile,
  'tools' | 'guardrails' | 'observability' | 'labels' | 'models' | 'live'
> & {
  /** Without `greeting` and `resumed`: the prompts stay on the host. */
  live: Omit<LiveProfile['live'], 'greeting' | 'resumed'>;
  models: Record<ModelId, ModelBindingView>;
  /** Client keys' overrides (`CLIENT_LABEL_KEYS`), resolved on the host; pass to `labelText`. */
  labels: LabelOverrides;
  tools: Pick<ProfileToolsView, 'allow' | 'page'>;
  guardrails?: ProfileGuardrailsView;
  observability?: ProfileObservabilityView;
};

/** Any profile as a client sees it. */
export type ProfileInterface =
  | TextProfileInterface
  | ImageProfileInterface
  | SpeechProfileInterface
  | TranscriptionProfileInterface
  | LiveProfileInterface;

/** Turn/chat composer profiles — excludes live (realtime streams, no turn inputs block). */
export type ComposerProfileInterface = Exclude<ProfileInterface, LiveProfileInterface>;

/** The kinds of block a transcript holds. */
export type TranscriptBlockKind =
  | 'user-text'
  | 'user-attachment'
  | 'user-voice'
  | 'thought'
  | 'text'
  | 'tool'
  | 'tool-end'
  | 'client-renderable'
  | 'structured'
  | 'media'
  | 'grounding'
  | 'citation'
  | 'evidence'
  | 'guardrail'
  | 'late-results'
  | 'resumed'
  | 'error'
  | 'turn-done';

export interface TranscriptBlockBase {
  id: string;
  kind: TranscriptBlockKind;
  /**
   * The app's own values for this block, such as the id of the row it is saved as. Theorem keeps
   * them with the block and never reads them, and the model never sees them.
   */
  host?: JsonObject;
}

/** A block of a message the person sent. */
export interface UserBlockBase extends TranscriptBlockBase {
  /**
   * The message the block is part of: the same on its words and on each of its files. Absent on a
   * block saved before 0.3.7 or made by a host that does not set it; a file then belongs to the
   * message before it.
   */
  messageId?: string;
}

export interface UserTextBlock extends UserBlockBase {
  kind: 'user-text';
  text: string;
  /** The message's words and refs, when it names the host's objects; `text` is their plain copy. */
  parts?: UserPart[];
  /** The person's answers to a card of questions; `text` is them in words, as the model read them. */
  answers?: AskResponse;
}

export interface UserAttachmentBlock extends UserBlockBase {
  kind: 'user-attachment' | 'user-voice';
  name: string;
  mimeType: string;
  sizeBytes: number;
  /** Optional base64 payload for inline image/audio preview in the host UI. Absent when `uri` is set. */
  data?: string;
  /**
   * A file the app saved, shown through the app's own resolver as a tool's reference is: never a
   * `src` itself. Absent when `data` is set.
   */
  uri?: string;
  /** The kind of media `uri` names. */
  type?: MediaInputKind;
  /** The app's own values for the file, passed to its resolver with `uri`; Theorem does not read them. */
  metadata?: Record<string, unknown>;
}

export interface ThoughtBlock extends TranscriptBlockBase {
  kind: 'thought';
  text: string;
}

export interface TextBlock extends TranscriptBlockBase {
  kind: 'text';
  text: string;
}

/**
 * A saved call as a host found it from its own records after its run ended; the kernel never emits
 * it. `background`: the call went on as a job, `ToolCall.operationId` names it, and the job's end
 * follows as a `tool-end` block. `complete` and `error`: the call ended where its run left it
 * running, as the host's record of it holds. `readBack`: what the model read of the call, when the
 * host holds those words; history leaves a call with none out.
 */
export type ToolCallHostState = Pick<ToolPhaseEvent, 'name' | 'callId' | 'at'> & {
  setBy: 'host';
  readBack?: string;
} & (
    | { phase: 'background' }
    | { phase: 'complete'; output: unknown; activityPast?: string }
    | { phase: 'error'; failure: ToolFailure; activityPast?: string }
  );

/** Where a call stands: the latest phase that changes its status, or what a host found of it. */
export type ToolCallState =
  | Extract<
      ToolPhaseEvent,
      { phase: 'running' | 'gate' | 'background' | 'complete' | 'error' | 'cancel' }
    >
  | ToolCallHostState;

/** invariant: An issued operation joins its request and phases; historical calls use callId. */
/** A call that went on in the background: `ToolCall.detached`. */
export interface ToolCallDetached {
  at: number;
  readBack?: string;
}

export interface ToolCall {
  operationId?: string;
  name: string;
  callId: string;
  /** What the model proposed. `{}` while the model is still writing the call (`draft`). */
  arguments: Record<string, unknown>;
  /**
   * While the model is still writing the call: its arguments' JSON text so far, from its
   * `tool_draft` events. Gone once the call arrives whole; `argumentsSoFar` reads it.
   */
  draft?: string;
  /** The call's `ToolCallRequest.reasoning`: history replays the call with it. */
  reasoning?: ReasoningPart[];
  /** The call's `ToolCallRequest.stepId`: calls sharing it replay as one assistant message. */
  stepId?: string;
  /** The call's `ToolCallRequest.renders`: the item it draws for the person. */
  renders?: RenderedItem;
  /** The user's edit on approval; `to` is what ran. */
  edited?: ToolCallEdit;
  /** What the call is doing, in the tool's words: from the call's first event, then from its last `running` phase. */
  activity?: string;
  /** What the call did, from its `complete` phase, or that it failed, from its `error` phase. */
  activityPast?: string;
  /**
   * The call's access, from its first event, then from its last `running` phase. Absent: no tool had
   * the call's name, the tool could not pick one for this input, or the call was saved without it.
   */
  access?: ToolAccess;
  /**
   * While the call runs: what the tool has written of its output so far, from its `draft` phases
   * (an agent tool's: its agent's reply). Gone once the call settles; `state` has the output.
   */
  outputDraft?: string;
  /** Absent while the call has only been made. */
  state?: ToolCallState;
  /** When it last started running (epoch ms). */
  startedAt?: number;
  /** When it last settled: complete, failed, cancelled, or gated (epoch ms). */
  endedAt?: number;
  /**
   * Set once the call went on in the background, and kept after it ends: when it detached (epoch
   * ms), and what the model read as its result then. History replays that read-back, whatever the
   * call's end, because the model read the end later, in its own message.
   */
  detached?: ToolCallDetached;
  /** An agent tool's: the calls its agent made, in order, from the call's `progress` phases. */
  steps?: ToolCall[];
  /**
   * Set once the call ran again after its sign-in gate (`auth`), and kept after it ends: the
   * service and slot the person signed in to, and when the call went on (epoch ms).
   */
  signedIn?: ToolCallSignedIn;
}

/** A sign-in the call passed: `ToolCall.signedIn`. */
export interface ToolCallSignedIn {
  service: string;
  slot: string;
  at: number;
}

/** A tool call, at its place in the transcript. */
export interface ToolBlock extends TranscriptBlockBase {
  kind: 'tool';
  tool: ToolCall;
}

/**
 * How a call that went on in the background ended, at the place in the transcript where it ended.
 * The call's own `tool` block stays as it detached; `tool.operationId` joins the two. Its place is
 * where it stands among the blocks. History skips it: the model reads the end in `late-results`.
 */
export interface ToolEndBlock extends TranscriptBlockBase {
  kind: 'tool-end';
  /** The call as it ended. */
  tool: ToolCall;
}

/**
 * What a tool's call made for the person (`clientRenderable`), for the page to draw. It is shown
 * whatever `tools.showData` says. A reply can hold several; a call that draws one again changes its
 * block in place and keeps its `id`. A host never saves the block: `withClientRenderables` builds it
 * from the saved calls.
 */
export interface ClientRenderableBlock extends TranscriptBlockBase {
  kind: 'client-renderable';
  /** The tool's name. */
  name: string;
  /** The call it shows: the one writing `draft`, else the one that made `content`. */
  callId: string;
  /** The declared fields of the last call that completed. Absent until one has. */
  content?: Record<string, unknown>;
  /**
   * The text fields a call is writing now, as far as they have come. With `content` beside it, the
   * call draws it again: `content` is what stood there before, and stays if the call fails.
   */
  draft?: Record<string, string>;
}

export interface StructuredBlock extends TranscriptBlockBase {
  kind: 'structured';
  /** The reply; while `draft` is set, what of it the model has written so far (`partialJsonObject`). */
  value: unknown;
  /**
   * The JSON the model has written so far, from `structured_draft` events. Gone once the
   * `structured` event arrives, which owns the reply.
   */
  draft?: string;
}

export interface MediaBlock extends TranscriptBlockBase {
  kind: 'media';
  mimeType: string;
  /** Base64 for media a model generated, a tool returned or a person attached. Absent when `uri` is set. */
  data?: string;
  /**
   * A reference a tool returned, `{ type, mimeType, uri }`. The model never read it, and it is
   * never a `src` itself: only what the app's own resolver makes of it is shown. Absent when `data` is set.
   */
  uri?: string;
  /** The kind of media `uri` names, as the tool gave it. */
  type?: MediaInputKind;
  /** A tool returned it, rather than a model generating it or a person attaching it. */
  fromTool?: true;
  /** The tool sent it to the person: a reference always is; media bytes when the tool said `sent: true`. */
  sent?: true;
  /** What the picture or video shows, in plain text: the name a screen reader gives it. */
  description?: string;
  /** The tool's own values for the file, as it gave them in the part's `metadata`. */
  metadata?: Record<string, unknown>;
}

export interface GroundingBlock extends TranscriptBlockBase {
  kind: 'grounding';
  grounding: GroundingEvent;
}

/** Sources a provider or a tool cited; `callId` names the tool call when a tool did. */
export interface CitationBlock extends TranscriptBlockBase {
  kind: 'citation';
  sources: Source[];
  callId?: string;
}

export interface EvidenceBlock extends TranscriptBlockBase {
  kind: 'evidence';
  evidence: ProviderEvidence;
}

/**
 * A guardrail's decision on the turn: a flag, a redaction, or a block. It names the rule and where
 * it matched (`hits[].span`), never the matched text. It comes before the text it was read from.
 * Theorem's own transcript shows nothing for it; a host reads it to show its own notice.
 */
export interface GuardrailBlock extends TranscriptBlockBase {
  kind: 'guardrail';
  guardrail: GuardrailEvent;
}

/**
 * The message `TurnRequest.lateResults` put in the conversation, as the model read it. Theorem's own
 * transcript shows nothing for it: the block keeps it in a history rebuilt from blocks.
 */
export interface LateResultsBlock extends TranscriptBlockBase {
  kind: 'late-results';
  text: string;
  /** The calls whose results the message holds. */
  operationIds: string[];
  /** They landed inside a reply; otherwise they opened one. */
  inReply: boolean;
}

/**
 * A reply whose model call failed part-way and went on from the words it had shown
 * (`resend` with reply `continued`): `message` is the profile's notice. It comes before the words it
 * marks, as a guardrail's decision does, so the words stay one block.
 */
export interface ResumedBlock extends TranscriptBlockBase {
  kind: 'resumed';
  message: string;
}

export interface ErrorBlock extends TranscriptBlockBase {
  kind: 'error';
  message: string;
}

export interface TurnDoneBlock extends TranscriptBlockBase {
  kind: 'turn-done';
  stop?: TurnStop;
  tokens?: TurnTokens;
  interactionId?: string;
  compaction?: boolean;
  /**
   * How long the reply has worked so far (ms), approval waits excluded. The host
   * client stamps it when a run ends, so the time travels with the transcript.
   */
  workedMs?: number;
  /** When the reply last stopped (epoch ms), stamped with `workedMs`. */
  endedAt?: number;
}

/** One block of a transcript: a message, an attachment, a thought, a tool call, or a notice. */
export type TranscriptBlock =
  | UserTextBlock
  | UserAttachmentBlock
  | ThoughtBlock
  | TextBlock
  | ToolBlock
  | ToolEndBlock
  | ClientRenderableBlock
  | StructuredBlock
  | MediaBlock
  | GroundingBlock
  | CitationBlock
  | EvidenceBlock
  | GuardrailBlock
  | LateResultsBlock
  | ResumedBlock
  | ErrorBlock
  | TurnDoneBlock;

/** A file the user has picked but not yet sent. */
export interface PendingAttachment {
  name: string;
  mimeType: string;
  sizeBytes: number;
  /** Optional base64 payload copied onto the transcript block for UI preview. */
  data?: string;
}

/** Whether the draft's text and pending attachments pass the profile's limits, and the issues if not. */
export interface AttachmentValidationResult {
  ok: boolean;
  issues: AttachmentValidationIssue[];
}

/** What the user has composed and not yet sent. */
export interface UserTurnDraft {
  text?: string;
  /** The message's words and refs; when given, `text` is written from them. */
  parts?: UserPart[];
  /** The person's answers to the open card (`answersDraft` writes `text` from them). */
  answers?: AskResponse;
  attachments?: PendingAttachment[];
  voice?: PendingAttachment[];
}

/** Options for folding turn events into transcript blocks. */
export interface FoldTurnEventsOptions {
  showThoughts?: boolean;
  idPrefix?: string;
}

/** True unless the profile turns thought streaming off. */
function streamThoughtsEnabled(outputs?: ProfileOutputsSpec): boolean {
  return outputs?.streaming?.streamThoughts !== false;
}

export { streamThoughtsEnabled };
