import type { TranscriptBlock } from '@theoremjs/agents/interface';
import {
  type ChatController,
  type ChatOptionPicks,
  type ChatOptions,
  type ChatState,
  createChatController,
  type SendTextOptions,
  type SentTurn,
  type ToolDecisionAction,
} from '@theoremjs/web/client';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from 'react';
import {
  type BackgroundJob,
  backgroundJobs,
  groupTranscriptBlocks,
  type RunningTool,
  runningTools,
} from '../client/transcript-groups.ts';
import { liveTurnStart, type TurnClock, useTurnClock } from './use-turn-clock.ts';

export type { SendTextOptions, SentTurn };

export type UseTheoremChatOptions = ChatOptions;

// why: Options reach the chat before the browser paints, and before a line can arrive; a server render runs no effects.
const useOptionsEffect = typeof window === 'undefined' ? useEffect : useLayoutEffect;

/**
 * Headless chat model: transcript, streaming, composer drafts, pending
 * queue / steer / stash, tool gates. Render it with `@theoremjs/react/ui` or
 * your own components. A React binding of `createChatController` from
 * `@theoremjs/web/client`, which works with no framework.
 */
export function useTheoremChat(options: UseTheoremChatOptions): TheoremChatState {
  const [chat] = useState(() => createChatController(options));
  useOptionsEffect(() => chat.update(options));
  const [read] = useState(() => withoutDraft(chat));
  const state = useSyncExternalStore(chat.subscribe, read, read);
  const optionChoices = useMemo(
    () => (state.options ? { ...state.options, onChange: chat.pickOption } : undefined),
    [chat, state.options],
  );
  const shownBlocks = useMemo(
    () => [...state.blocks, ...state.streamBlocks],
    [state.blocks, state.streamBlocks],
  );
  const jobs = useMemo(() => backgroundJobs(shownBlocks), [shownBlocks]);
  const tools = useMemo(
    () => (state.streaming ? runningTools(state.streamBlocks) : []),
    [state.streaming, state.streamBlocks],
  );
  const groups = useMemo(() => groupTranscriptBlocks(shownBlocks), [shownBlocks]);
  const turnClock = useTurnClock(groups, state.streaming);
  // why: The transcript draws each gate by its index; the chat answers the one gate that waits.
  const handleAuthenticated = useCallback(
    (_index: number, secret?: string) => chat.authenticate(secret),
    [chat],
  );
  const handleToolDecision = useCallback(
    (_index: number, action: ToolDecisionAction) => chat.decide(action),
    [chat],
  );
  return {
    ...state,
    optionChoices,
    shownBlocks,
    turnClock,
    workingSince:
      state.runningElsewhere?.since ?? liveTurnStart(groups, turnClock, state.streaming),
    backgroundJobs: jobs,
    runningTools: tools,
    setDraftText: chat.setDraftText,
    setDraftParts: chat.setDraftParts,
    setPendingFiles: chat.setPendingFiles,
    setPendingVoice: chat.setPendingVoice,
    setPendingMessages: chat.setPendingMessages,
    setIssues: chat.setIssues,
    handleAuthenticated,
    handleBranch: chat.branch,
    handleLoadEarlier: chat.loadEarlier,
    handleSubmit: chat.submit,
    handleStop: chat.stop,
    handleMenuAction: chat.menuAction,
    handlePendingQueue: chat.queuePending,
    handlePendingMove: chat.movePending,
    handlePendingRestore: chat.restorePending,
    handleSendNow: chat.sendNow,
    handleToolDecision,
    handleGenerationChange: chat.setGeneration,
    handleAnswer: chat.answer,
    sendText: chat.sendText,
    controller: chat,
  };
}

/** The composer's draft: its words, and its words and refs while it holds a ref. */
export type ChatDraft = Pick<ChatState, 'draftText' | 'draftParts'>;

/**
 * The chat's draft as it is typed. The component that calls this draws again on each keystroke,
 * so call it where the draft is drawn. To read the draft once, as when something is sent, use
 * `controller.getState()`.
 */
export function useChatDraft(controller: ChatController): ChatDraft {
  const text = () => controller.getState().draftText;
  const parts = () => controller.getState().draftParts;
  const draftText = useSyncExternalStore(controller.subscribe, text, text);
  const draftParts = useSyncExternalStore(controller.subscribe, parts, parts);
  return { draftText, draftParts };
}

// invariant: The same object comes back until something other than the draft changes, so typing draws nothing that reads this.
function withoutDraft(chat: ChatController): () => Omit<ChatState, keyof ChatDraft> {
  let seen: ChatState | undefined;
  let shared: Omit<ChatState, keyof ChatDraft> | undefined;
  return () => {
    const state = chat.getState();
    if (state === seen && shared) return shared;
    seen = state;
    const { draftText: _draftText, draftParts: _draftParts, ...rest } = state;
    if (!shared || !sameFields(shared, rest)) shared = rest;
    return shared;
  };
}

function sameFields<T extends object>(a: T, b: T): boolean {
  const keys = Object.keys(b) as (keyof T)[];
  return keys.length === Object.keys(a).length && keys.every((key) => Object.is(a[key], b[key]));
}

/** What `useTheoremChat` returns: the chat's state, but for its draft, and its actions. */
export type TheoremChatState = Omit<ChatState, keyof ChatDraft> & {
  /** The profile's options with their values, and the setter; `undefined` when it declares none. */
  optionChoices: (ChatOptionPicks & { onChange: ChatController['pickOption'] }) | undefined;
  /** What the transcript shows: the committed blocks, then the reply streaming in. */
  shownBlocks: TranscriptBlock[];
  /**
   * When each turn started and how long it waited on approvals. Pass it to `ChatTranscript`'s
   * `clock` so its times agree with the composer's working pill.
   */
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
  setDraftText: ChatController['setDraftText'];
  setDraftParts: ChatController['setDraftParts'];
  setPendingFiles: ChatController['setPendingFiles'];
  setPendingVoice: ChatController['setPendingVoice'];
  setPendingMessages: ChatController['setPendingMessages'];
  setIssues: ChatController['setIssues'];
  /** Answers the sign-in gate; the index is the gate's place in the transcript. */
  handleAuthenticated: (index: number, secret?: string) => Promise<void>;
  handleBranch: ChatController['branch'];
  /** Loads the page of the transcript before `blocks`; see `ChatState.earlier`. */
  handleLoadEarlier: ChatController['loadEarlier'];
  handleSubmit: ChatController['submit'];
  handleStop: ChatController['stop'];
  handleMenuAction: ChatController['menuAction'];
  handlePendingQueue: ChatController['queuePending'];
  handlePendingMove: ChatController['movePending'];
  handlePendingRestore: ChatController['restorePending'];
  handleSendNow: ChatController['sendNow'];
  /** Answers the approval gate; the index is the gate's place in the transcript. */
  handleToolDecision: (index: number, action: ToolDecisionAction) => Promise<void>;
  handleGenerationChange: ChatController['setGeneration'];
  /** Sends the person's answers to the card in `asked`. */
  handleAnswer: ChatController['answer'];
  sendText: ChatController['sendText'];
  /** The controller under it all, for a host that drives the chat from outside. */
  controller: ChatController;
};
