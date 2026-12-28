/**
 * The interfaces the scenarios name. A client gets one from its host as JSON, so they are kept as
 * JSON: Swift has no profile to make one from.
 *
 * @module
 */

import { type ComposerProfileInterface, interfaceFromProfile } from '../../src/interface/mod.ts';
import { registerTools } from '../../src/kernel/default-scope.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import { GOOGLE_BUILTIN_TOOLS } from '../../studio/cookbooks/providers.ts';
import { CHAT_MEDIA_LIMITS, HOST_BINDINGS } from '../fixtures/models.ts';
import { TAKE_OUT_INBOUND } from '../fixtures/take-out.ts';

type Text = Extract<ComposerProfileInterface, { type: 'text' }>;
type Profile = Extract<Parameters<typeof defineProfile>[0], { type: 'text' }>;

function textOf(
  id: string,
  profile: Pick<Profile, 'inputs' | 'guardrails'> & Partial<Pick<Profile, 'tools'>>,
): Text {
  const iface = interfaceFromProfile(
    defineProfile({
      id,
      type: 'text',
      identity: { handle: id, system: 'You reply.' },
      models: { fast: HOST_BINDINGS.gemini35FlashLite },
      tools: { allow: [] },
      ...profile,
    } as Profile),
    defaultKernelScope.tools,
  );
  if (iface.type !== 'text') throw new Error('expected a text interface');
  return { ...iface, allowSteering: true, providerContinuation: { history: 'stateless' } };
}

const hosted = (iface: Text): Text => ({ ...iface, providerContinuation: { history: 'host' } });

/** Each interface by the name a scenario gives it, made from its profile as it stands now. */
export function scenarioInterfaces(): Record<string, ComposerProfileInterface> {
  registerTools(GOOGLE_BUILTIN_TOOLS);
  const text = textOf('scenario_text', { inputs: { text: true, ...CHAT_MEDIA_LIMITS } });
  const photos = textOf('scenario_photos', {
    inputs: { text: true, attachments: { accept: ['image/*'] }, ...CHAT_MEDIA_LIMITS },
  });
  const voice = textOf('scenario_voice', {
    inputs: { text: true, voice: { accept: ['audio/*'] }, ...CHAT_MEDIA_LIMITS },
  });
  const redacting = (maxTextChars: number) =>
    textOf('scenario_redacting', {
      inputs: { text: true, maxTextChars },
      guardrails: { detect: TAKE_OUT_INBOUND },
    });
  const asking = textOf('scenario_asking', {
    inputs: { text: true },
    tools: { allow: ['ask_user_question'] },
  });
  const tone = { tone: { choices: [{ value: 'warm' }, { value: 'dry' }] } };
  return {
    /** The app keeps the transcript. */
    text,
    /** The host keeps the conversation. */
    hosted: hosted(text),
    limited: { ...text, inputs: { ...text.inputs, maxTextChars: 10 } },
    redacting25: redacting(25),
    redacting35: redacting(35),
    photos: hosted(photos),
    voice,
    /** The agent may ask questions with a card. */
    asking,
    askingHosted: hosted(asking),
    options: { ...text, inputs: { ...text.inputs, options: tone } },
  };
}
