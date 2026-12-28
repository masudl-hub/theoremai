import type { Profile, ProfileOutputsSpec } from '../types.ts';

function profileTurnOutputs(profile: Profile): ProfileOutputsSpec | undefined {
  if (
    profile.type === 'transcription' ||
    profile.type === 'live' ||
    profile.type === 'host' ||
    profile.type === 'decision' ||
    profile.type === 'embedding'
  ) {
    return undefined;
  }
  return profile.outputs;
}

/** Whether the profile keeps its model's thoughts from the host (`streamThoughts: false`). */
function profileKeepsThoughts(profile: Profile): boolean {
  return profileTurnOutputs(profile)?.streaming?.streamThoughts === false;
}

export { profileKeepsThoughts, profileTurnOutputs };
