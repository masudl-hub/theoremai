import {
  type ChatController,
  type ChatDraft,
  type ChatOptionPicks,
  type ChatOptions,
  type ChatViewState,
  createChatController,
  createChatView,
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
  const [view] = useState(() => createChatView(chat));
  const state = useSyncExternalStore(view.subscribe, view.getState, view.getState);
  const optionChoices = useMemo(
    () => (state.options ? { ...state.options, onChange: chat.pickOption } : undefined),
    [chat, state.options],
  );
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

/** What `useTheoremChat` returns: the chat's state, but for its draft, and its actions. */
export type TheoremChatState = ChatViewState & {
  /** The profile's options with their values, and the setter; `undefined` when it declares none. */
  optionChoices: (ChatOptionPicks & { onChange: ChatController['pickOption'] }) | undefined;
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
