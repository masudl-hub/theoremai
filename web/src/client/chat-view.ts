import type { TranscriptBlock } from '@theoremjs/agents/interface';
import type { ChatController, ChatState } from './chat.ts';
import {
  type BackgroundJob,
  backgroundJobs,
  groupTranscriptBlocks,
  type RunningTool,
  runningTools,
} from './transcript-groups.ts';
import { liveTurnStart, type TurnClock, TurnClockKeeper } from './turn-clock.ts';

/** The composer's draft: its words, and its words and refs while it holds a ref. */
export type ChatDraft = Pick<ChatState, 'draftText' | 'draftParts'>;

/** The chat's state, but for its draft, with what a screen works out from it. */
export type ChatViewState = Omit<ChatState, keyof ChatDraft> & {
  /** What the transcript shows: the committed blocks, then the reply streaming in. */
  shownBlocks: TranscriptBlock[];
  /** When each turn started and how long it waited on approvals. */
  turnClock: TurnClock;
  /**
   * When the reply in progress started: one this page runs, its approval waits skipped, or one
   * that runs elsewhere (`runningElsewhere.since`); `undefined` when none runs.
   */
  workingSince: number | undefined;
  /** The tool calls still running in the background, oldest first, until their results land. */
  backgroundJobs: BackgroundJob[];
  /** The tool calls the reply waits on right now, oldest first; empty when no reply streams. */
  runningTools: RunningTool[];
};

/** What a screen reads of a chat. Each method is bound. */
export interface ChatView {
  /** The same object until something other than the draft changes, so typing draws nothing that reads it. */
  getState(): ChatViewState;
  /** Called after each change of the view, and not when only the draft changes. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

function sameFields<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(b) as (keyof T)[];
  return keys.length === Object.keys(a).length && keys.every((key) => Object.is(a[key], b[key]));
}

/** The view of `chat` that a screen draws: its state without the draft, and what follows from it. */
export function createChatView(chat: ChatController): ChatView {
  const clock = new TurnClockKeeper();
  let seen: ChatState | undefined;
  let shared: Omit<ChatState, keyof ChatDraft> | undefined;
  let view: ChatViewState | undefined;

  const read = (rest: Omit<ChatState, keyof ChatDraft>): ChatViewState => {
    const same =
      view !== undefined &&
      view.blocks === rest.blocks &&
      view.streamBlocks === rest.streamBlocks &&
      view.streaming === rest.streaming;
    const shownBlocks = same && view ? view.shownBlocks : [...rest.blocks, ...rest.streamBlocks];
    const groups = groupTranscriptBlocks(shownBlocks);
    const waitedOn = rest.streaming ? rest.streamBlocks : [];
    const turnClock = same && view ? view.turnClock : clock.see(groups, rest.streaming);
    return {
      ...rest,
      shownBlocks,
      turnClock,
      workingSince:
        rest.runningElsewhere?.since ?? liveTurnStart(groups, turnClock, rest.streaming),
      backgroundJobs: same && view ? view.backgroundJobs : backgroundJobs(shownBlocks),
      runningTools: same && view ? view.runningTools : runningTools(waitedOn),
    };
  };

  const getState = (): ChatViewState => {
    const state = chat.getState();
    if (state === seen && view) return view;
    seen = state;
    const { draftText: _draftText, draftParts: _draftParts, ...rest } = state;
    if (view && shared && sameFields(shared, rest)) return view;
    shared = rest;
    view = read(rest);
    return view;
  };

  return {
    getState,
    subscribe: (listener) => {
      let last = getState();
      return chat.subscribe(() => {
        const next = getState();
        if (next === last) return;
        last = next;
        listener();
      });
    },
  };
}
