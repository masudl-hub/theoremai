/**
 * Provider and model cookbooks: hosted builtin tool catalogs, provider-specific
 * media/voice vocabularies, and model/protocol binding rules.
 *
 * @module
 */

import {
  type ModelBinding,
  type ProfileImageSpec,
  type ProfileLiveSpec,
  type ProfileSpeechSpec,
} from '@theoremjs/agents';

/** The Gemini API's model list, which a connection check reads with a key. */
export const GEMINI_MODELS_URL = 'https://generativelanguage.googleapis.com/v1beta/models';

/** Gemini TTS voice names for `speech.voice` and `live.voice`. */
export const GOOGLE_SPEECH_VOICES = [
  'Zephyr',
  'Puck',
  'Charon',
  'Kore',
  'Fenrir',
  'Leda',
  'Orus',
  'Aoede',
  'Callirrhoe',
  'Autonoe',
  'Enceladus',
  'Iapetus',
  'Umbriel',
  'Algieba',
  'Despina',
  'Erinome',
  'Algenib',
  'Rasalgethi',
  'Laomedeia',
  'Achernar',
  'Alnilam',
  'Schedar',
  'Gacrux',
  'Pulcherrima',
  'Achird',
  'Zubenelgenubi',
  'Vindemiatrix',
  'Sadachbia',
  'Sadaltager',
  'Sulafat',
] as const;

/** The name of a Gemini speech voice. */
export type GoogleSpeechVoice = (typeof GOOGLE_SPEECH_VOICES)[number];

/** The audio format Gemini speech returns (PCM, wrapped as WAV); OpenRouter speech also takes `mp3`. */
export const GOOGLE_SPEECH_FORMATS = ['pcm'] as const;

/** The image MIME types a Gemini profile can take as input. */
export const GOOGLE_IMAGE_INPUT_MIMES = [
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/heic',
  'image/heif',
] as const;

/** The audio MIME types a Gemini profile can take as voice input. */
export const GOOGLE_VOICE_INPUT_MIMES = [
  'audio/webm',
  'audio/wav',
  'audio/mpeg',
  'audio/mp4',
] as const;

/** The speech settings a Gemini profile may pin, with the voice narrowed to Gemini's. */
export type GoogleSpeechPins = Omit<ProfileSpeechSpec, 'voice'> & {
  voice?: GoogleSpeechVoice;
};

/** The live settings a Gemini profile may pin, with the voice narrowed to Gemini's. */
export type GoogleLivePins = Omit<ProfileLiveSpec, 'voice'> & {
  voice?: GoogleSpeechVoice;
};

/** The aspect ratios a Gemini image model can return. */
export const GOOGLE_IMAGE_ASPECT_RATIOS = [
  '1:1',
  '3:2',
  '2:3',
  '3:4',
  '4:3',
  '4:5',
  '5:4',
  '9:16',
  '16:9',
  '21:9',
] as const;

/** The resolutions a Gemini image model can return. */
export const GOOGLE_IMAGE_RESOLUTIONS = ['1K', '2K', '4K'] as const;

/** What a Gemini image model can be asked to return. */
export const GOOGLE_IMAGE_OUTPUT_MIMES = ['image/png', 'image/jpeg'] as const;

/** One of {@linkcode GOOGLE_IMAGE_INPUT_MIMES}. */
export type GoogleImageInputMime = (typeof GOOGLE_IMAGE_INPUT_MIMES)[number];
/** One of {@linkcode GOOGLE_VOICE_INPUT_MIMES}. */
export type GoogleVoiceInputMime = (typeof GOOGLE_VOICE_INPUT_MIMES)[number];
/** One of {@linkcode GOOGLE_IMAGE_ASPECT_RATIOS}. */
export type GoogleImageAspectRatio = (typeof GOOGLE_IMAGE_ASPECT_RATIOS)[number];
/** One of {@linkcode GOOGLE_IMAGE_RESOLUTIONS}. */
export type GoogleImageResolution = (typeof GOOGLE_IMAGE_RESOLUTIONS)[number];
/** One of {@linkcode GOOGLE_IMAGE_OUTPUT_MIMES}. */
export type GoogleImageOutputMime = (typeof GOOGLE_IMAGE_OUTPUT_MIMES)[number];

/** The image settings a Gemini profile may pin, narrowed to what Gemini accepts. */
export type GoogleImagePins = Omit<ProfileImageSpec, 'aspectRatio' | 'resolution' | 'mimeType'> & {
  aspectRatio?: GoogleImageAspectRatio;
  resolution?: GoogleImageResolution;
  mimeType?: GoogleImageOutputMime;
};

/** The tools Gemini runs itself, as `builtin` tool definitions. */
export const GOOGLE_BUILTIN_TOOLS = [
  {
    type: 'builtin' as const,
    name: 'googleSearch',
    description: 'Google Search grounding',
    category: 'grounding',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
  },
  {
    type: 'builtin' as const,
    name: 'googleMaps',
    description: 'Google Maps grounding',
    category: 'grounding',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
    // why: Google refuses a request that carries Maps with Search or URL context.
    conflictsWith: ['googleSearch', 'urlContext'],
  },
  {
    type: 'builtin' as const,
    name: 'urlContext',
    description: 'Fetch URL context',
    category: 'grounding',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
  },
  {
    type: 'builtin' as const,
    name: 'codeExecution',
    description: 'Google code execution',
    category: 'grounding',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
  },
];

/** `/images` takes image references only; a profile on it lists nothing wider in `inputs.attachments.accept`. */
export const OPENROUTER_IMAGES_INPUT_MIMES = ['image/*'] as const;

/**
 * What `/images` never sends the model: it reads the prompt text and the reference images
 * only. The chat path (`image.includeText`) sends the system prompt and history.
 */
export const OPENROUTER_IMAGES_IGNORED_INPUTS = ['system', 'history'] as const;

/** The tools OpenRouter runs itself, as `builtin` tool definitions. */
export const OPENROUTER_BUILTIN_TOOLS = [
  {
    type: 'builtin' as const,
    name: 'webSearch',
    description: 'OpenRouter web search',
    category: 'grounding',
    access: 'read-only' as const,
    paths: ['*'],
    loadTier: 'T0' as const,
    permission: 'auto' as const,
  },
];

/**
 * Whether an Ollama model thinks, read from the server's `POST /api/show` reply for it:
 * `capabilities` lists `thinking` (Ollama 0.34.0, 04/10/2026). The host fetches the reply.
 */
export function ollamaModelThinks(show: unknown): boolean {
  if (!show || typeof show !== 'object') return false;
  const { capabilities } = show as { capabilities?: unknown };
  return Array.isArray(capabilities) && capabilities.includes('thinking');
}

/** A local binding field its model would refuse, and what is wrong with it. */
export interface LocalBindingViolation {
  field: 'efforts';
  message: string;
}

/**
 * The first setting a local server would refuse on this binding, or `undefined`. A thinking
 * level goes to the server as `reasoning_effort`; Ollama answers HTTP 400 "does not support
 * thinking" for a model that does not think (04/10/2026).
 */
export function localBindingViolation(
  binding: Pick<ModelBinding, 'apiId' | 'efforts'>,
  model: { thinks: boolean },
): LocalBindingViolation | undefined {
  if (!model.thinks && Object.keys(binding.efforts ?? {}).length > 0) {
    return {
      field: 'efforts',
      message: `${binding.apiId.trim()} does not think; leave efforts unset.`,
    };
  }
  return undefined;
}
