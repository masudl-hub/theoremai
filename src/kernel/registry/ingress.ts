import { stripUserFences, wrapContext, wrapUserData } from '../../guardrails/canary.ts';
import { TheoremError } from '../../guardrails/error.ts';
import { labelText } from '../../guardrails/labels.ts';
import { contextText } from '../../guardrails/sanitize.ts';
import { type ItemFixForm, synthesizeRepairPrompt } from '../engine/repair.ts';
import { CONTINUE_INSTRUCTION_TYPES } from '../stop.ts';
import type {
  ImageResponseFormat,
  InteractionPart,
  MediaInputKind,
  Profile,
  ProfileSpeechSpec,
  TurnBlob,
  TurnContext,
  TurnMediaRef,
  TurnRequest,
  TurnSpeech,
} from '../types.ts';
import { CONTEXT_SENDERS } from '../vocabulary.ts';
import { isTurnMediaRef } from './attachments.ts';
import { mediaKindForMime, mimeEssence, profileInputs } from './catalog.ts';

type PrimaryOutputMode = 'structured' | 'image' | 'speech';

function activePrimaryOutputModes(
  profile: Profile,
  structuredId: string | null,
): PrimaryOutputMode[] {
  const modes: PrimaryOutputMode[] = [];
  if (structuredId) {
    modes.push('structured');
  }
  if (profile.type === 'image') {
    modes.push('image');
  }
  if (profile.type === 'speech') {
    modes.push('speech');
  }
  return modes;
}

/** Typed profiles already make mixed wire formats unrepresentable; this is a safety net. */
function assertOutputMode(profile: Profile, structuredId: string | null): void {
  const active = activePrimaryOutputModes(profile, structuredId);
  if (active.length <= 1) {
    return;
  }
  throw new TheoremError(
    'config',
    `Profile ${profile.id} declares multiple output wire formats (${active.join(', ')}). ` + // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
      'Only one of a structured JSON schema (outputs.structured), image, or speech may be active.', // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  );
}

function assertSpeechRole(profile: Profile, req: TurnRequest): void {
  if (profile.type !== 'speech') {
    if (req.speech) {
      throw new TheoremError(
        'request',
        `Profile ${profile.id} (${profile.type}) takes no speech settings — only a speech profile speaks`, // labels-exempt: developer contract error
      );
    }
    return;
  }
  if (req.system) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id} (speech) takes no system prompt — the input text is the transcript`, // labels-exempt: developer contract error
    );
  }
}

/** A transcription turn has one job: a clip goes in. No system prompt reaches a model that follows none. */
function assertTranscriptionRole(profile: Profile, req: TurnRequest): void {
  if (profile.type !== 'transcription') return;
  if (req.system) {
    throw new TheoremError(
      'config',
      `Profile ${profile.id} (transcription) takes no system prompt — the input is the clip`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
  if (!req.input?.voice?.length) {
    throw new TheoremError(
      'request',
      `Profile ${profile.id} (transcription) requires a voice clip`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}

/** The profile's speech settings with this turn's laid over them. */
function resolveSpeech(profile: Profile, req: TurnRequest): ProfileSpeechSpec | undefined {
  return profile.type === 'speech'
    ? { ...profile.speech, ...definedFields(req.speech) }
    : undefined;
}

function definedFields(speech: TurnSpeech | undefined): TurnSpeech {
  return Object.fromEntries(
    Object.entries(speech ?? {}).filter(([, value]) => value !== undefined),
  );
}

function resolveImageFormat(profile: Profile): ImageResponseFormat | null {
  if (profile.type !== 'image') {
    return null;
  }
  const pins = profile.image;
  return {
    type: 'image',
    mimeType: pins.mimeType,
    aspectRatio: pins.aspectRatio,
    resolution: pins.resolution,
    quality: pins.quality,
    background: pins.background,
    n: pins.n,
    seed: pins.seed,
    outputCompression: pins.outputCompression,
    includeText: pins.includeText === true,
  };
}

function assertMediaMime(mime: string): MediaInputKind {
  const kind = mediaKindForMime(mime);
  if (!kind) {
    throw new TheoremError('input', `'${mime}' is not a MIME type`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  return kind;
}

/** Runs after `assertTurnAttachments`. A reference's uri passes untouched: the host owns the upload. */
function mediaParts(blobs: Array<TurnBlob | TurnMediaRef>): InteractionPart[] {
  return blobs.map((blob) => {
    const kind = assertMediaMime(blob.mimeType);
    const essence = mimeEssence(blob.mimeType);
    const mimeType = essence === 'image/jpg' ? 'image/jpeg' : essence;
    if (isTurnMediaRef(blob)) {
      return { type: kind, mimeType, uri: blob.uri };
    }
    return { type: kind, mimeType, data: blob.data };
  });
}

function extractTextPart(
  profile: Profile,
  req: TurnRequest,
  form?: ItemFixForm,
): InteractionPart | null {
  const { text, repair, history } = req.input ?? {};
  if (profile.type === 'speech' && !text?.trim()) {
    throw new TheoremError('request', `Profile ${profile.id} (speech) requires text input`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  if (profileInputs(profile)?.text === false && text) {
    throw new TheoremError('request', `Profile ${profile.id} does not accept text input`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  // why: A repair is the kernel's, not the user's, so it applies even when the profile takes no user text.
  const promptText = repair
    ? synthesizeRepairPrompt({ profile, repair, history, form })
    : (continueText(profile, req) ?? text);
  // why: A speech model reads its input aloud, fence and all; it follows no instruction, so none needs fencing.
  if (profile.type === 'speech') {
    return promptText ? { type: 'text', text: promptText } : null;
  }
  // why: The kernel's request for refused items is the runtime's, not the person's: fenced as user data, the model read it as data and answered in text.
  const message =
    repair && form?.kind === 'items'
      ? stripUserFences(promptText ?? '')
      : promptText && wrapUserData(promptText, req.input?.messageId);
  const blocks = [...contextBlocks(req), ...(message ? [message] : [])];
  return blocks.length > 0 ? { type: 'text', text: blocks.join('\n\n') } : null;
}

/** Each sender's context in its own fence, the host's first: the model reads it before the user's message. */
function contextBlocks(req: TurnRequest): string[] {
  const context = req.input?.context ?? {};
  return [...CONTEXT_SENDERS]
    .reverse()
    .filter((sender) => context[sender] !== undefined)
    .map((sender) => wrapContext(sender, contextText(context[sender])));
}

/** Image and speech get none: their continue re-sends the host's request unchanged. */
function continueText(profile: Profile, req: TurnRequest): string | undefined {
  if (!req.continueFrom || !CONTINUE_INSTRUCTION_TYPES.includes(profile.type)) {
    return undefined;
  }
  if (req.input?.text) {
    throw new TheoremError(
      'request',
      `Profile ${profile.id}: a continueFrom turn takes no input.text — its user message is the continue instruction`, // labels-exempt: developer contract error
    );
  }
  return labelText('continue.instruction', {}, profile.labels);
}

function pinnedReferenceParts(profile: Profile): InteractionPart[] {
  return profile.type === 'image' && profile.image.references
    ? mediaParts(profile.image.references)
    : [];
}

/** `sanitizeTurnRequest` has already checked the blobs against the profile's limits and accept lists. */
function extractMediaParts(profile: Profile, req: TurnRequest): InteractionPart[] {
  const files = req.input?.attachments ?? [];
  const clips = req.input?.voice ?? [];
  return [...pinnedReferenceParts(profile), ...mediaParts(files), ...mediaParts(clips)];
}

function resolveInputParts(
  profile: Profile,
  req: TurnRequest,
  form?: ItemFixForm,
): InteractionPart[] {
  const parts: InteractionPart[] = [];
  const textPart = extractTextPart(profile, req, form);
  if (textPart) {
    parts.push(textPart);
  }
  parts.push(...extractMediaParts(profile, req));
  return parts;
}

/** Why the profile's `inputs.context` does not take `context`: a sender it does not list, or a package over its `maxChars`. */
function turnContextProblem(profile: Profile, context: TurnContext): string | undefined {
  const spec = profileInputs(profile)?.context;
  for (const [sender, value] of Object.entries(context)) {
    if (value === undefined) continue;
    const allowed = (CONTEXT_SENDERS as readonly string[]).includes(sender);
    if (!allowed || !spec?.from.some((from) => from === sender)) {
      return `Profile ${profile.id} takes no context from '${sender}'`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
    if (contextText(value).length > spec.maxChars) {
      return `Profile ${profile.id}: context from '${sender}' is over inputs.context.maxChars (${String(spec.maxChars)})`; // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    }
  }
  return undefined;
}

/**
 * Whether the profile's `inputs.context` takes the host's context, so the host may mark a history
 * message or an inject `from: 'server'`. `maxChars` caps the package a turn opens with, not these:
 * history the host holds has its own budget.
 */
function profileTakesHostContext(profile: Profile): boolean {
  return profileInputs(profile)?.context?.from.includes('server') === true;
}

/**
 * Refuses context from a sender the profile's `inputs.context` does not list, a package over its
 * `maxChars`, and a history message marked the host's context when the profile takes none.
 */
function assertTurnContext(profile: Profile, req: TurnRequest): void {
  const context = req.input?.context;
  const problem = context ? turnContextProblem(profile, context) : undefined;
  if (problem) throw new TheoremError('request', problem);
  if (req.input?.history?.some((m) => m.from !== undefined) && !profileTakesHostContext(profile)) {
    throw new TheoremError('request', `Profile ${profile.id} takes no context from 'server'`); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
}

export {
  assertOutputMode,
  assertSpeechRole,
  assertTranscriptionRole,
  assertTurnContext,
  profileTakesHostContext,
  resolveImageFormat,
  resolveInputParts,
  resolveSpeech,
  turnContextProblem,
};
