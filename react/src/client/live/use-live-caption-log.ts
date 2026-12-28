import { createLiveCaptionLog } from '@theoremjs/web/client';
import { useState, useSyncExternalStore } from 'react';

/**
 * The captions a live call shows: this call's lines, and earlier calls kept
 * when it is started again. Speech arrives through `applyTranscript`, and the
 * call's turn events (thoughts, tool calls, the reply's end) through
 * `applyTurnEvent`. A typed send is `noteSentText`, which always starts its own line.
 */
export function useLiveCaptionLog() {
  const [{ getState, subscribe, ...actions }] = useState(createLiveCaptionLog);
  return { ...useSyncExternalStore(subscribe, getState, getState), ...actions };
}
