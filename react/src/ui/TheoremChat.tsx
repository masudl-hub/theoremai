import { Banner } from '@astryxdesign/core/Banner';
import { Center } from '@astryxdesign/core/Center';
import {
  type ChatComposerInputHandle,
  type ChatComposerStatus,
  type ChatComposerTrigger,
  ChatLayout,
} from '@astryxdesign/core/Chat';
import { Layout, LayoutContent } from '@astryxdesign/core/Layout';
import { Text } from '@astryxdesign/core/Text';
import type { DefinedTheme } from '@astryxdesign/core/theme';
import { VStack } from '@astryxdesign/core/VStack';
import type { RefText, UserRef } from '@theoremjs/agents/interface';
import {
  type ComposerPendingMessage,
  type ComposerProfileInterface,
  interfaceShowsToolData,
  removeComposerPendingMessage,
} from '@theoremjs/agents/interface';
import type { JsonObject } from '@theoremjs/agents/kernel';
import type { ChatController, NotSentMessage, PageTools, StatedTurn } from '@theoremjs/web/client';
import {
  type ConversationView,
  createHttpTransport,
  type HttpTransportOptions,
  type TheoremTransport,
} from '@theoremjs/web/client';
import {
  type ReactNode,
  type Ref,
  type RefObject,
  useImperativeHandle,
  useMemo,
  useRef,
} from 'react';
import { parseAspectRatio } from '../client/image-output.ts';
import {
  type SendTextOptions,
  type SentTurn,
  type TheoremChatState,
  type UseTheoremChatOptions,
  useChatDraft,
  useTheoremChat,
} from '../hooks/use-theorem-chat.ts';
import { useTheoremInterface } from '../hooks/use-theorem-interface.ts';
import type { AnotherDeviceCaptureOptions } from './AnotherDeviceCaptureDialog.tsx';
import type { AskComposerOptions } from './AskComposer.tsx';
import type {
  ChatComposerBarProps,
  ComposerInputComponent,
  ComposerVoice,
} from './ChatComposerBar.tsx';
import { ChatComposerBar, type ComposerLayout } from './ChatComposerBar.tsx';
import type { ComposerPill, ComposerPillWords, ComposerTrayChevron } from './ChatComposerRow.tsx';
import { ChatTranscript, type ChatTranscriptProps } from './ChatTranscript.tsx';
import { useGlide } from './glide.ts';
import type { TheoremLabels, ToolLabelCase } from './labels.ts';
import { useLabels } from './labels-provider.tsx';
import type { MediaViewer } from './media-viewer.tsx';
import { PaneFailure, PaneLoading } from './PaneState.tsx';
import { SidePanelHeader } from './SidePanel.tsx';
import { TheoremSurface } from './TheoremSurface.tsx';
import { useTraceInspector, WithTrace } from './TraceInspectorPanel.tsx';
import type { ResolveMedia, ToolMediaShown } from './tool-media.tsx';

export type TheoremChatProps<Host extends JsonObject = JsonObject> = {
  /** Where `createTheoremHandler` is mounted. Default `/api/theorem`. Ignored when `transport` is set. */
  endpoint?: string;
  /** Extra fetch options for the default HTTP transport (auth headers, custom fetch). */
  http?: Omit<HttpTransportOptions, 'endpoint'>;
  /** Bring your own transport (tests, studios, non-HTTP hosts). */
  transport?: TheoremTransport;
  /** Astryx theme. Omit to inherit the host's `<Theme>` or use `theoremTheme`. */
  theme?: DefinedTheme;
  mode?: 'system' | 'light' | 'dark';
  /**
   * Replacement lines by locale, for any `@theorem.*` key in
   * `THEOREM_UI_CATALOG` or any of Astryx's `@astryx.*` keys. The locale is
   * the host's Astryx `InternationalizationProvider` locale (default `en`).
   */
  labels?: TheoremLabels;
  /**
   * How a tool's activity label is cased where it stands alone: a call's row, a background
   * pill, a live call's status. Default `'as-written'`: the label as the profile wrote it.
   * `'sentence'` raises its first character ("Worked for 3.2s" begins the same way). The stored
   * label never changes.
   */
  toolLabelCase?: ToolLabelCase;
  /**
   * Colour code the reply left untagged: a fence with no language is read and, when it is plainly
   * one of JavaScript, TypeScript, Python, shell, JSON, CSS, HTML, XML, YAML, or Markdown, shown as it.
   * A fence with a language is never changed. Off by default.
   */
  detectCodeLanguage?: boolean;
  /**
   * The media a tool returned that the transcript shows: `sent` (default), only what the tool sent
   * to the person; `all`, every piece the model read as well, for an evaluation view. Media a model
   * generated and files a person attached always show. Hiding is not withholding: the page still
   * receives every piece.
   */
  media?: ToolMediaShown;
  /**
   * Turns a reference a tool sent (`{ type, mimeType, uri }`) into an address the page may load,
   * under the viewer's own sign-in, or `null`. Without it, or on `null`, the reference shows as a
   * named file. The model never reads a reference.
   */
  resolveMedia?: ResolveMedia;
  /**
   * The viewer every picture and video opens in: the transcript's, a tool's, a decision's and a
   * form field's. It is given the items, which one shows, and whether it is open; each item names
   * the saved file it came from, when there is one. Default: Astryx's Lightbox, with zoom.
   */
  mediaViewer?: MediaViewer;
  /**
   * The value chosen for each of the profile's `inputs.options`, sent with every turn. An option you
   * name is fixed to that value; one you leave out gets a selector in the composer bar, beside
   * the model's, starting at its first allowed value.
   */
  options?: Record<string, string>;
  /** Told each time the visitor chooses an option in the composer, with every option's value. */
  onOptionsChange?: (options: Record<string, string>) => void;
  /** Which prompt lines each turn gets, for a host that lets its page choose (`pageStatesTurn`). */
  stated?: StatedTurn;
  /**
   * What the page wants the agent to know: any JSON. The latest value goes with every
   * turn, and the profile's `inputs.context.from` must list `client`.
   */
  context?: unknown;
  /**
   * The page's tools, by name: each answers a tool the profile declares with
   * `answeredBy: 'page'`. The reply waits while the page answers; no one is asked.
   */
  pageTools?: PageTools;
  /** Every event of every turn, as it arrives: also the ones the chat shows nothing for. */
  onTurnEvent?: UseTheoremChatOptions['onTurnEvent'];
  placeholder?: string;
  /** Shown above the centred composer before the first message. Default: the agent's handle and a prompt; `null` shows nothing. */
  emptyState?: ReactNode;
  density?: 'compact' | 'balanced' | 'spacious';
  /**
   * Widest the transcript and composer may grow, as a CSS length. Default
   * {@link DEFAULT_CHAT_MAX_WIDTH}: 50% of the chat, or full width on narrow screens.
   */
  maxWidth?: string;
  /** Page scroller when the chat is not its own scroll container (e.g. `document.documentElement`). */
  scrollRef?: React.RefObject<HTMLElement | null>;
  /**
   * Drive the trace from the host's own control. The built-in toggle hides.
   * The open trace takes the chat's place, unless this page is inside
   * `TracePlacement value="panel"`, where it docks. Omit to keep the toggle.
   * Needs a profile that records traces.
   */
  trace?: boolean;
  /**
   * Show what was used, as tokens and cost: each reply's total under it, and
   * on an agent tool's call row what the agent it ran used. Off by default.
   */
  usage?: boolean;
  className?: string;
  style?: React.CSSProperties;
  /**
   * The ref of a conversation to resume, as `onConversationChange` reported it. Read once, when
   * the chat mounts: the chat draws the conversation as the host keeps it.
   */
  conversation?: string;
  /**
   * The conversation under `conversation` as the host showed it with the ref, as
   * `startConversation` returns it. Read once, when the chat mounts: the chat draws it at once,
   * and does not read it from the host again.
   */
  conversationView?: ConversationView;
  /** The text the composer starts with, for the user to send or change. Read once, when the chat mounts. */
  initialText?: string;
  /** The files the composer starts with, staged to send. Read once, when the chat mounts. */
  initialFiles?: readonly File[];
  /** The voice notes the composer starts with, staged to send. Read once, when the chat mounts. */
  initialVoice?: readonly File[];
  /**
   * The messages the composer starts with set aside: queued, stashed or steering, as
   * `createComposerPendingMessage` makes them, or `keptPending` kept them before a reload. A queued
   * one sends once the chat has read the conversation and is idle. Read once, when the chat mounts.
   */
  initialPending?: readonly ComposerPendingMessage[];
  /**
   * The messages the transcript starts with Not sent, as `ChatState.outgoing` held them before a
   * reload. Read once, when the chat mounts.
   */
  initialNotSent?: readonly NotSentMessage[];
  /**
   * The id a message the host saved was sent under, read from the `host` of its blocks. A message
   * on its way, or Not sent, leaves the transcript once the host shows its own copy.
   */
  sentIdOf?: (host: JsonObject) => string | undefined;
  /**
   * Called with each new ref the host issues for the conversation: once the message posts, and
   * again as the reply's runs are saved. Keep the latest to resume the chat later. `undefined`
   * when the host can no longer open the ref the chat resumed: the chat starts a new one, so
   * forget it.
   */
  onConversationChange?: (ref: string | undefined) => void;
  /** Lets the host send a message as the composer would, stop a reply, or focus the composer; see {@link TheoremChatHandle}. */
  chatRef?: Ref<TheoremChatHandle>;
  /**
   * `false` leaves the composer out: the chat is the transcript alone, and your own control sends
   * through `chatRef`. Gates are still answered in the transcript. Default `true`.
   */
  composer?: boolean;
  /**
   * The card of questions the composer grows into once the reply asks the person
   * (`ask_user_question`), while the reply may go on: its fields, slots, styles and picture
   * upload. `false` keeps the composer, and the person answers in words.
   */
  ask?: false | AskComposerOptions;
  /**
   * How the composer is laid out: `stacked` (default), Astryx's composer with the field above its
   * controls; or `row`, the field and its buttons on one line, with a pill row above it for the
   * reply in progress and the background jobs. See {@link ComposerLayout}.
   */
  composerLayout?: ComposerLayout;
  /** How the `row` composer's tray chevron shows the tray open; see `ChatComposerBarProps.trayChevron`. */
  composerTrayChevron?: ComposerTrayChevron;
  /** The composer's text field; Astryx's `ChatComposerInput` when absent. */
  composerInput?: ComposerInputComponent;
  /** The composer field's triggers, such as a list opened by a typed character. */
  composerTriggers?: ChatComposerTrigger[];
  /** Writes a ref into the message's text; the ref's id when absent. Give the server the same one. */
  refText?: RefText;
  /** Draws a ref, as a chip in the composer and in the person's message. */
  renderRef?: (ref: UserRef) => ReactNode;
  /** Stands in for the send button while the composer is empty; see `ChatComposerBarProps.emptyAction`. */
  composerEmptyAction?: ReactNode;
  /** Draws the composer's status in place of Theorem's; see `ChatComposerBarProps.renderStatus`. */
  renderComposerStatus?: ChatComposerBarProps['renderStatus'];
  /** Draws the words of the composer's pills; see `ChatComposerBarProps.renderPillWords`. */
  renderComposerPillWords?: (said: ComposerPillWords) => ReactNode;
  /** Draws the composer's voice note, recording and waiting; see `ChatComposerBarProps.renderVoice`. */
  renderComposerVoice?: (voice: ComposerVoice) => ReactNode;
  /** The line under the composer; see `ChatComposerBarProps.footnote`. */
  composerFootnote?: ReactNode;
  /** The host's own status over the composer, which holds no send; see `ChatComposerBarProps.notice`. */
  composerNotice?: ChatComposerStatus | null;
  /** Photos and videos taken on another device; see `ChatComposerBarProps.anotherDevice`. */
  anotherDevice?: AnotherDeviceCaptureOptions;
  /**
   * The transcript's own options, given to {@link TheoremChatTranscript} as they are: its `slots`,
   * such as the `reply` slot, its `turnKeyOf`, and how it lays out a reply. `Host` is the type of
   * the values your server sets on blocks in `beforeSave`.
   */
  transcript?: TheoremChatTranscriptOptions<Host>;
};

/**
 * What {@link TheoremChat} gives its transcript from the `transcript` prop: every option of
 * {@link TheoremChatTranscript} that the chat does not set itself.
 */
export type TheoremChatTranscriptOptions<Host extends JsonObject = JsonObject> = Omit<
  TheoremChatTranscriptProps<Host>,
  'chat' | 'iface' | 'handle' | 'usage' | 'renderRef' | 'emptyState'
>;

/** What a host can do to a mounted {@link TheoremChat}. */
export type TheoremChatHandle = {
  /**
   * Sends `text`, and what `options` adds, as the user, and resolves with the blocks the turn added once the reply is done;
   * `null` when the chat can't take a message now (a reply is streaming, or waits on a gate).
   */
  send: (text: string, options?: SendTextOptions) => Promise<SentTurn | null>;
  /** Stops the reply that is streaming, as the composer's stop button does. */
  stop: () => void;
  /** Puts the keyboard in the composer. */
  focus: () => void;
  /**
   * The chat's controller, for a host that drives it from outside, as a composer shared by
   * several chats does. See `createChatController` in `@theoremjs/web/client`.
   */
  controller: ChatController;
};

/**
 * 50% of the chat's width, but never narrower than 640px (or the full width,
 * whichever is smaller) — so phones and narrow panes get 100%.
 */
export const DEFAULT_CHAT_MAX_WIDTH = 'max(50%, min(100%, 640px))';

/** Centres content in a column no wider than `maxWidth`, using Astryx layout props. */
function ChatColumn({
  maxWidth,
  ref,
  children,
}: {
  maxWidth: string;
  ref?: Ref<HTMLElement>;
  children: ReactNode;
}) {
  return (
    <Center axis="horizontal" width="100%">
      <VStack ref={ref} width="100%" maxWidth={maxWidth}>
        {children}
      </VStack>
    </Center>
  );
}

type ChatBodyProps<Host extends JsonObject = JsonObject> = Omit<
  TheoremChatProps<Host>,
  | 'endpoint'
  | 'http'
  | 'transport'
  | 'theme'
  | 'mode'
  | 'labels'
  | 'detectCodeLanguage'
  | 'toolLabelCase'
> & {
  transport: TheoremTransport;
  iface: ComposerProfileInterface;
};

export type TheoremChatComposerProps = {
  /** The chat it writes to (`useTheoremChat`). */
  chat: TheoremChatState;
  /** The profile's interface (`useTheoremInterface`). */
  iface: ComposerProfileInterface;
  placeholder?: string;
  /** Focus the field from outside. */
  inputRef?: Ref<ChatComposerInputHandle>;
  layout?: ComposerLayout;
  /** The text field; Astryx's `ChatComposerInput` when absent. */
  inputComponent?: ComposerInputComponent;
  /** The field's triggers. */
  triggers?: ChatComposerTrigger[];
  /** Writes a ref into the message's text; give the chat's own (`useTheoremChat`). */
  refText?: RefText;
  /** Draws a ref's chip. */
  renderRef?: (ref: UserRef) => ReactNode;
  /** The app's own pills, in the `row` layout's pill row after the background jobs. */
  pills?: readonly ComposerPill[];
  /** How the tray chevron shows the tray open; see `ChatComposerBarProps.trayChevron`. */
  trayChevron?: ComposerTrayChevron;
  /** Stands in for the send button while the composer is empty; see `ChatComposerBarProps.emptyAction`. */
  emptyAction?: ReactNode;
  /** Draws the composer's status in place of Theorem's; see `ChatComposerBarProps.renderStatus`. */
  renderStatus?: ChatComposerBarProps['renderStatus'];
  /** Draws the words of the composer's pills; see `ChatComposerBarProps.renderPillWords`. */
  renderPillWords?: (said: ComposerPillWords) => ReactNode;
  /** Draws the composer's voice note, recording and waiting; see `ChatComposerBarProps.renderVoice`. */
  renderVoice?: (voice: ComposerVoice) => ReactNode;
  /** The line under the composer; see `ChatComposerBarProps.footnote`. */
  footnote?: ReactNode;
  /** The host's own status, which holds no send; see `ChatComposerBarProps.notice`. */
  notice?: ChatComposerStatus | null;
  /** The `chat.held` object whose words the person hid; see `ChatComposerBarProps.hiddenHold`. */
  hiddenHold?: ChatComposerBarProps['hiddenHold'];
  /** Photos and videos taken on another device; see `ChatComposerBarProps.anotherDevice`. */
  anotherDevice?: AnotherDeviceCaptureOptions;
  /** How a background pill's tool label is cased; see `TheoremChatProps.toolLabelCase`. */
  toolLabelCase?: ToolLabelCase;
  /**
   * The card of questions, when the conversation waits on one (`chat.asked`): the composer grows
   * into it and back. `false` keeps the composer, and the person answers in words.
   */
  ask?: AskComposerOptions | false;
};

/**
 * The composer bound to a chat: drafts, files, voice, the pending queue, send and stop, and the
 * working pill on the chat's turn clock, and the card of questions it grows into. Place it
 * anywhere; `TheoremChat` is built from it and `TheoremChatTranscript`.
 */
export function TheoremChatComposer({
  chat,
  iface,
  placeholder,
  inputRef,
  layout,
  pills,
  trayChevron,
  inputComponent,
  triggers,
  refText,
  renderRef,
  emptyAction,
  renderStatus,
  renderPillWords,
  renderVoice,
  footnote,
  notice,
  hiddenHold,
  toolLabelCase,
  anotherDevice,
  ask,
}: TheoremChatComposerProps) {
  const { draftText, draftParts } = useChatDraft(chat.controller);
  const { asked, handleAnswer } = chat;
  return (
    <ChatComposerBar
      ask={
        ask !== false && asked
          ? {
              ...ask,
              asked,
              onAnswer: ({ response, files }) => {
                void handleAnswer(response, files);
              },
            }
          : undefined
      }
      emptyAction={emptyAction}
      renderStatus={renderStatus}
      renderPillWords={renderPillWords}
      renderVoice={renderVoice}
      footnote={footnote}
      notice={notice}
      hiddenHold={hiddenHold}
      anotherDevice={anotherDevice}
      toolLabelCase={toolLabelCase}
      iface={iface}
      layout={layout}
      pills={pills}
      trayChevron={trayChevron}
      workingSince={chat.workingSince}
      thinking={chat.thinking}
      runningTools={chat.runningTools}
      backgroundJobs={chat.backgroundJobs}
      draftText={draftText}
      pendingFiles={chat.pendingFiles}
      pendingVoice={chat.pendingVoice}
      pendingMessages={chat.pendingMessages}
      issues={chat.issues}
      phase={chat.phase}
      held={chat.held}
      // why: The chat keeps the message back, and says its hold again.
      onHeldSubmit={() => {
        void chat.handleSubmit();
      }}
      failure={chat.failure}
      selectedModel={chat.session.selectedModel}
      selectedEffort={chat.session.selectedEffort}
      placeholder={placeholder}
      inputRef={inputRef}
      inputComponent={inputComponent}
      triggers={triggers}
      refText={refText}
      renderRef={renderRef}
      draftParts={draftParts}
      onDraftPartsChange={chat.setDraftParts}
      onDraftTextChange={chat.setDraftText}
      onFilesSelected={(files) => {
        chat.setPendingFiles((prev) => [...prev, ...files]);
        chat.setIssues([]);
      }}
      onAttachmentRemove={(index) => {
        chat.setPendingFiles((prev) => prev.filter((_, i) => i !== index));
      }}
      onVoiceStaged={(file) => {
        chat.setPendingVoice([file]);
        chat.setIssues([]);
      }}
      onVoiceClear={() => chat.setPendingVoice([])}
      onSubmit={() => {
        void chat.handleSubmit();
      }}
      onStop={chat.handleStop}
      onMenuAction={chat.handleMenuAction}
      onGenerationChange={chat.handleGenerationChange}
      optionChoices={chat.optionChoices}
      onPendingMove={chat.handlePendingMove}
      onPendingRemove={(id) => {
        chat.setPendingMessages((prev) => removeComposerPendingMessage(prev, id));
      }}
      onPendingQueue={chat.handlePendingQueue}
      onPendingRestore={(id) => {
        void chat.handlePendingRestore(id);
      }}
      onPendingSendNow={(id) => {
        const message = chat.pendingMessages.find((m) => m.id === id);
        if (message) void chat.handleSendNow(message);
      }}
    />
  );
}

/** The handle `chatRef` gets: send, stop, focus and the controller. */
function useChatHandle(chatRef: ChatBodyProps['chatRef'], chat: TheoremChatState) {
  const { sendText, handleStop, controller } = chat;
  const inputRef = useRef<ChatComposerInputHandle | null>(null);
  useImperativeHandle(
    chatRef,
    () => ({
      send: sendText,
      stop: handleStop,
      focus: () => {
        inputRef.current?.focus();
      },
      controller,
    }),
    [sendText, handleStop, controller],
  );
  return inputRef;
}

/** The composer, or, with none, the failed turn's error where the composer was. */
function ChatBodyComposer({
  body,
  chat,
  inputRef,
}: {
  body: Omit<ChatBodyProps, 'transcript'>;
  chat: TheoremChatState;
  inputRef: Ref<ChatComposerInputHandle>;
}) {
  if (body.composer ?? true)
    return (
      <TheoremChatComposer
        chat={chat}
        ask={body.ask}
        iface={body.iface}
        placeholder={body.placeholder}
        inputRef={inputRef}
        layout={body.composerLayout}
        trayChevron={body.composerTrayChevron}
        inputComponent={body.composerInput}
        triggers={body.composerTriggers}
        refText={body.refText}
        renderRef={body.renderRef}
        emptyAction={body.composerEmptyAction}
        renderStatus={body.renderComposerStatus}
        renderPillWords={body.renderComposerPillWords}
        renderVoice={body.renderComposerVoice}
        footnote={body.composerFootnote}
        notice={body.composerNotice}
        anotherDevice={body.anotherDevice}
      />
    );
  const failure = chat.failure;
  return failure ? <Banner status="error" role="alert" title={failure.error} /> : null;
}

function ChatBody<Host extends JsonObject>(props: ChatBodyProps<Host>) {
  const {
    transport,
    iface,
    emptyState,
    density,
    maxWidth = DEFAULT_CHAT_MAX_WIDTH,
    scrollRef,
    trace,
    usage,
    className,
    style,
    conversation,
    conversationView,
    initialText,
    initialFiles,
    initialVoice,
    initialPending,
    initialNotSent,
    sentIdOf,
    onConversationChange,
    chatRef,
    refText,
    renderRef,
    options,
    onOptionsChange,
    stated,
    context,
    pageTools,
    onTurnEvent,
    transcript,
  } = props;
  const t = useLabels();
  const chat = useTheoremChat({
    transport,
    iface,
    conversation,
    conversationView,
    initialText,
    initialFiles,
    initialVoice,
    initialPending,
    initialNotSent,
    sentIdOf,
    onConversationChange,
    options,
    onOptionsChange,
    stated,
    context,
    pageTools,
    onTurnEvent,
    refText,
  });
  const handle = t('@theorem.agent.handle', { handle: iface.identity.handle });
  const landing = chat.shownBlocks.length === 0;
  const inputRef = useChatHandle(chatRef, chat);
  const composerRef = useGlide<HTMLElement>(landing, () => inputRef.current?.focus());
  const inspector = useTraceInspector(iface, transport.traces, trace);
  const header = <SidePanelHeader floating>{inspector.toggle}</SidePanelHeader>;

  const composer = <ChatBodyComposer body={props} chat={chat} inputRef={inputRef} />;

  const docked = { composer, composerRef, maxWidth };
  return (
    <WithTrace inspector={inspector}>
      <Layout
        height="fill"
        className={className}
        style={{ position: 'relative', ...style }}
        header={header}
        content={
          // why: Once there are messages ChatLayout is the scroller; a second one around it moved the docked composer.
          <LayoutContent padding={0} isScrollable={landing}>
            {landing ? (
              <ChatLanding {...docked} handle={handle} emptyState={emptyState} />
            ) : (
              <ChatThread
                {...docked}
                chat={chat}
                iface={iface}
                handle={handle}
                density={density}
                scrollRef={scrollRef}
                usage={usage}
                renderRef={renderRef}
                transcript={transcript}
              />
            )}
          </LayoutContent>
        }
      />
    </WithTrace>
  );
}

const CHAT_SCROLL = { overscrollBehavior: 'none' } as const;

/** Where the composer sits, and how wide the chat's column is. */
type DockedComposer = {
  composer: ReactNode;
  composerRef: RefObject<HTMLElement | null>;
  maxWidth: string;
};

/**
 * The chat before its first message: the greeting, and the composer under it.
 * why: paddingInline={3} matches the dock's inset so the composer keeps its width when it moves.
 */
function ChatLanding({
  composer,
  composerRef,
  maxWidth,
  handle,
  emptyState,
}: DockedComposer & { handle: string; emptyState: ChatBodyProps['emptyState'] }) {
  const t = useLabels();
  return (
    <VStack minHeight="100%" vAlign="center" gap={8} paddingInline={3}>
      <ChatColumn maxWidth={maxWidth}>
        {emptyState === undefined ? (
          <VStack gap={1}>
            <Text type="supporting" as="h2">
              {handle}
            </Text>
            <Text type="display-2" as="h1">
              {t('@theorem.chat.greeting')}
            </Text>
          </VStack>
        ) : (
          emptyState
        )}
      </ChatColumn>
      {composer && (
        <ChatColumn ref={composerRef} maxWidth={maxWidth}>
          {composer}
        </ChatColumn>
      )}
    </VStack>
  );
}

/**
 * The chat once it has messages: the transcript, with the composer in ChatLayout's own dock.
 * why: the dock leaves 12px under the composer; paddingBlockEnd={3} adds 12px more for a 24px
 * bottom margin.
 */
function ChatThread<Host extends JsonObject>({
  composer,
  composerRef,
  maxWidth,
  chat,
  iface,
  handle,
  density,
  scrollRef,
  usage,
  renderRef,
  transcript,
}: DockedComposer &
  Pick<ChatBodyProps<Host>, 'density' | 'scrollRef' | 'usage' | 'renderRef' | 'transcript'> & {
    chat: TheoremChatState;
    iface: ComposerProfileInterface;
    handle: string;
  }) {
  return (
    <VStack height="100%">
      {/* why: ChatLayout's dock frosts the transcript above the composer, and offers no way to turn it off. */}
      <style href="theorem-chat-thread" precedence="default">
        {'.theorem-chat-thread > :last-child > div:empty { display: none; }'}
      </style>
      <ChatLayout
        className="theorem-chat-thread"
        density={density}
        scrollRef={scrollRef}
        // why: Scrolling past either end does not bounce the transcript and its docked composer.
        style={CHAT_SCROLL}
        composer={
          composer && (
            <VStack paddingBlockEnd={3}>
              <ChatColumn ref={composerRef} maxWidth={maxWidth}>
                {composer}
              </ChatColumn>
            </VStack>
          )
        }
      >
        <ChatColumn maxWidth={maxWidth}>
          <TheoremChatTranscript<Host>
            {...transcript}
            chat={chat}
            iface={iface}
            handle={handle}
            usage={usage}
            renderRef={renderRef}
          />
        </ChatColumn>
      </ChatLayout>
    </VStack>
  );
}

export type TheoremChatTranscriptProps<Host extends JsonObject = JsonObject> = Omit<
  ChatTranscriptProps<Host>,
  | 'blocks'
  | 'handle'
  | 'streaming'
  | 'delivery'
  | 'outgoing'
  | 'pendingMessages'
  | 'onRetry'
  | 'onEdit'
  | 'answering'
  | 'clock'
  | 'onToolDecision'
  | 'onAuthenticated'
  | 'imageOutput'
  | 'labels'
  | 'showToolData'
  | 'earlier'
  | 'onLoadEarlier'
> & {
  /** The chat it shows (`useTheoremChat`). */
  chat: TheoremChatState;
  /** The profile's interface (`useTheoremInterface`). */
  iface: ComposerProfileInterface;
  /** The name over each reply. Default: the profile's handle. */
  handle?: string;
  /**
   * Places blocks of your own among the chat's, such as a live call's lines your store does not
   * hold yet: called with the chat's blocks, it answers the blocks to draw. The chat never holds,
   * sends, or saves yours. Keep it stable (`useCallback`) so the transcript draws again only when
   * the chat or your blocks change. Default: the chat's blocks as they are.
   */
  placeBlocks?: (
    blocks: ChatTranscriptProps<Host>['blocks'],
  ) => ChatTranscriptProps<Host>['blocks'];
};

/**
 * The transcript bound to a chat: its blocks as they stream, its gates answered through the chat,
 * and its times on the chat's turn clock, so they agree with `TheoremChatComposer` wherever each
 * is placed.
 */
export function TheoremChatTranscript<Host extends JsonObject = JsonObject>({
  chat,
  iface,
  handle,
  placeBlocks,
  ...props
}: TheoremChatTranscriptProps<Host>) {
  const t = useLabels();
  const blocks = useMemo(
    () => (placeBlocks === undefined ? chat.shownBlocks : placeBlocks(chat.shownBlocks)),
    [chat.shownBlocks, placeBlocks],
  );
  return (
    <ChatTranscript<Host>
      {...props}
      handle={handle ?? t('@theorem.agent.handle', { handle: iface.identity.handle })}
      blocks={blocks}
      streaming={chat.streaming}
      delivery={chat.delivery}
      outgoing={chat.outgoing}
      pendingMessages={chat.pendingMessages}
      // why: While the host holds sends, a Not sent message waits with Retry off; Edit still works.
      onRetry={chat.held ? undefined : (id) => void chat.controller.retry(id)}
      onEdit={(id) => void chat.controller.edit(id)}
      answering={chat.answering}
      clock={chat.turnClock}
      earlier={chat.earlier}
      onLoadEarlier={chat.handleLoadEarlier}
      labels={iface.labels}
      showToolData={interfaceShowsToolData(iface)}
      imageOutput={
        iface.type === 'image' ? { ratio: parseAspectRatio(iface.image.aspectRatio) } : undefined
      }
      onToolDecision={(index, action) => {
        void chat.handleToolDecision(index, action);
      }}
      onAuthenticated={(index, secret) => {
        void chat.handleAuthenticated(index, secret);
      }}
    />
  );
}

function ChatForTransport<Host extends JsonObject>(
  props: Omit<
    TheoremChatProps<Host>,
    'endpoint' | 'http' | 'theme' | 'mode' | 'labels' | 'detectCodeLanguage' | 'toolLabelCase'
  > & {
    transport: TheoremTransport;
  },
) {
  const t = useLabels();
  const described = useTheoremInterface(props.transport);
  if (described.status === 'loading') return <PaneLoading label={t('@theorem.chat.loading')} />;
  if (described.status === 'error') return <PaneFailure title={described.failure.error} />;
  if (described.iface.type === 'live') {
    return (
      <PaneFailure
        title={t('@theorem.chat.live_unsupported.title')}
        description={t('@theorem.chat.live_unsupported.description')}
      />
    );
  }
  return <ChatBody {...props} transport={props.transport} iface={described.iface} />;
}

/**
 * Drop-in chat for a profile served by `createTheoremHandler`:
 *
 * ```tsx
 * <TheoremChat endpoint="/api/theorem" />
 * ```
 */
export function TheoremChat<Host extends JsonObject = JsonObject>({
  endpoint,
  http,
  transport,
  theme,
  mode,
  labels,
  toolLabelCase,
  detectCodeLanguage,
  media,
  resolveMedia,
  mediaViewer,
  ...rest
}: TheoremChatProps<Host>) {
  const httpRef = useRef(http);
  httpRef.current = http;
  const resolved = useMemo(
    () => transport ?? createHttpTransport({ ...httpRef.current, endpoint }),
    [transport, endpoint],
  );
  return (
    <TheoremSurface
      theme={theme}
      mode={mode}
      labels={labels}
      toolLabelCase={toolLabelCase}
      detectCodeLanguage={detectCodeLanguage}
      media={media}
      resolveMedia={resolveMedia}
      mediaViewer={mediaViewer}
    >
      <ChatForTransport<Host> {...rest} transport={resolved} />
    </TheoremSurface>
  );
}
