import type { TurnEvent } from '@theoremjs/agents';
import {
  applyLiveTranscript,
  applyLiveTurnEvent,
  emptyLiveCaptionState,
  type LiveCaptionState,
  type LiveCaptionTurn,
  stashLiveCaptionCall,
} from './live/live-captions.ts';
import { Store } from './store.ts';

/** The lines of the call that is on, and of the calls before it. */
export type LiveCaptionLogState = {
  captions: LiveCaptionState;
  pastCalls: LiveCaptionTurn[][];
};

/**
 * The captions a live call shows: this call's lines, and earlier calls kept when it is started
 * again. Each method is bound.
 */
export interface LiveCaptionLog {
  getState(): LiveCaptionLogState;
  /** Called after each change. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Words heard from either side; `interim` words are still being heard. */
  applyTranscript(text: string, isUser: boolean, interim?: boolean): void;
  /** The call's own events: thoughts, tool calls, the reply's end. */
  applyTurnEvent(event: TurnEvent): void;
  /** A typed message, which always starts its own line. */
  noteSentText(text: string): void;
  /** Keeps this call's lines above the next call's. */
  beginNextCall(): void;
  clear(): void;
}

/** The captions of a call the host runs on a session of its own. */
export function createLiveCaptionLog(): LiveCaptionLog {
  const store = new Store<LiveCaptionLogState>({
    captions: emptyLiveCaptionState(),
    pastCalls: [],
  });
  const change = (next: (captions: LiveCaptionState) => LiveCaptionState) =>
    store.set({ captions: next(store.get().captions) });
  return {
    getState: store.get,
    subscribe: store.subscribe,
    applyTranscript: (text, isUser, interim) =>
      change((captions) => applyLiveTranscript(captions, text, isUser, interim)),
    applyTurnEvent: (event) => change((captions) => applyLiveTurnEvent(captions, event)),
    noteSentText: (text) =>
      change((captions) => applyLiveTranscript(captions, text, true, false, { forceNew: true })),
    beginNextCall: () => {
      const { captions, pastCalls } = store.get();
      store.set({
        captions: emptyLiveCaptionState(),
        pastCalls: stashLiveCaptionCall(pastCalls, captions.turns),
      });
    },
    clear: () => store.set({ captions: emptyLiveCaptionState(), pastCalls: [] }),
  };
}
