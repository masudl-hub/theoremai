import { type TranscriptTurnGroup, type TurnClock, TurnClockKeeper } from '@theoremjs/web/client';
import { useState } from 'react';

/** The turn clock over a grouped transcript, kept as long as the component that calls this. */
export function useTurnClock(
  groups: readonly TranscriptTurnGroup[],
  streaming: boolean,
): TurnClock {
  const [keeper] = useState(() => new TurnClockKeeper());
  return keeper.see(groups, streaming);
}
