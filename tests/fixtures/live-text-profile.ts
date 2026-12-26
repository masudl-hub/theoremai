import { defaultKernelScope, type LiveProfile } from '../../mod.ts';
import { clientProfileInterface } from '../../src/interface/mod.ts';

/** The browser's interface for a live profile that takes text only, on a stub model. */
export function liveTextInterface(id: string) {
  const profile: LiveProfile = {
    type: 'live',
    id,
    identity: { handle: 'helper' },
    models: { stub: { protocol: 'geminiLive', provider: 'gemini', apiId: 'stub' } },
    defaultModel: 'stub',
    live: { voice: 'Aoede', ingress: { text: true, audio: false, video: false } },
    tools: { allow: [] },
  };
  return clientProfileInterface(profile, defaultKernelScope.tools);
}
