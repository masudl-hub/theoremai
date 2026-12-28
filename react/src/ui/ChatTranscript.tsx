import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import {
  ChatMessage,
  ChatMessageBubble,
  ChatMessageList,
  ChatMessageMetadata,
  type ChatMessageStatus,
  ChatSystemMessage,
  ChatToolCalls,
} from '@astryxdesign/core/Chat';
import { Citation } from '@astryxdesign/core/Citation';
import { Collapsible } from '@astryxdesign/core/Collapsible';
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { useLocale } from '@astryxdesign/core/i18n';
import { Link } from '@astryxdesign/core/Link';
import { Markdown, type MarkdownComponents } from '@astryxdesign/core/Markdown';
import { OverflowList } from '@astryxdesign/core/OverflowList';
import { Skeleton } from '@astryxdesign/core/Skeleton';
import { Text } from '@astryxdesign/core/Text';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { Timestamp } from '@astryxdesign/core/Timestamp';
import { Token } from '@astryxdesign/core/Token';
import { Tooltip as HoverTip } from '@astryxdesign/core/Tooltip';
import { VStack } from '@astryxdesign/core/VStack';
import type { ErrorKind, LabelOverrides, ToolFailure } from '@theoremjs/agents';
import type {
  AwaitingToolContext,
  ClientRenderableBlock,
  ComposerPendingMessage,
  ToolBlock,
  UserPart,
  UserRef,
} from '@theoremjs/agents/interface';
import { askedCalls, askedIn, stopText, type TranscriptBlock } from '@theoremjs/agents/interface';
import type { JsonObject } from '@theoremjs/agents/kernel';
import {
  type AnsweringGate,
  type ChatState,
  citationsFromBlock,
  isEditable,
  type OutgoingMessage,
  type SourceCitation,
} from '@theoremjs/web/client';
import {
  type CSSProperties,
  createContext,
  type FocusEvent,
  Fragment,
  type MouseEvent,
  memo,
  type PointerEvent,
  type ReactElement,
  type ReactNode,
  type RefObject,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  assistantTurnCopyText,
  assistantTurnTiming,
  type ComposeAssistantTurnOptions,
  composeAssistantTurn,
  endedOperations,
  groupTranscriptBlocks,
  hostTimes,
  pendingPromptOf,
  promptReplyKey,
  promptTime,
  type StepLayout,
  type TraceItem,
  type TranscriptTurnGroup,
  type TurnUsage,
  takenAnswers,
  toolCallLabel,
  withOneCallPerItem,
  workStatus,
} from '../client/transcript-groups.ts';
import { useSecondTicker } from '../hooks/use-second-ticker.ts';
import { type TurnClock, useTurnClock } from '../hooks/use-turn-clock.ts';
import { AskAnswersList, type AskSent, answersOf, askSentByCall } from './AskAnswers.tsx';
import { ChatPicture, ChatPictures } from './ChatPicture.tsx';
import { useDisclosureMotion } from './disclosure-motion.ts';
import { useEarlierPages } from './earlier-pages.ts';
import { type FarRows, useFarRows } from './far-rows.ts';
import { Icons, useCitationIcons } from './icons.ts';
import {
  type LabelText,
  type ToolLabelCase,
  toolLabelText,
  toolNameLabel,
  usageLine,
  workDuration,
  workStatusLabel,
} from './labels.ts';
import { TheoremLabelsProvider, useLabels, useToolLabelCase } from './labels-provider.tsx';
import { useMarkdownPlugins } from './markdown-plugins.tsx';
import { type MediaViewerItem, useMediaViewer } from './media-viewer.tsx';
import type {
  ChatAskAnswers,
  ChatAskAnswersSlot,
  ChatAskDateSlot,
  ChatMessageDetails,
  ChatReply,
  ChatSignIn,
  ChatToolCallRow,
  ChatTranscriptSlots,
} from './reply-slot.ts';
import { keyedByContent } from './row-keys.ts';
import { ShapedData } from './ShapedData.tsx';
import { type ChatFile, dataUrl, sentReference, useSentFileSrcs } from './sent-files.ts';
import { sameShape, useStable } from './stable.ts';
import { ApprovalCard, SignedInLine, SignInAsk, type ToolDecision } from './ToolGateCard.tsx';
import {
  MediaFileToken,
  type MediaReference,
  type ToolMediaShown,
  toolMediaShows,
  useResolvedMedia,
  useToolMedia,
} from './tool-media.tsx';
import { transcriptBlockCopyText } from './transcript-copy-text.ts';
import { VoicePart, VoiceSlot } from './VoicePart.tsx';

/** A block that is a call's row: the call, or the end of one that went on in the background. */
type ToolRowBlock = Extract<TranscriptBlock, { kind: 'tool' | 'tool-end' }>;

export type ChatTranscriptProps<Host extends JsonObject = JsonObject> = {
  /** What the app draws in the transcript; see {@link ChatTranscriptSlots}. Default: nothing. */
  slots?: ChatTranscriptSlots<Host>;
  /** Draws a ref in the person's message; without it the message shows as its plain text. */
  renderRef?: (ref: UserRef) => ReactNode;
  blocks: readonly TranscriptBlock[];
  /** Assistant display name (profile handle). */
  handle: string;
  streaming?: boolean;
  /** How far the latest message has got; shown on it unless its turn failed. */
  delivery?: Exclude<ChatMessageStatus, 'error'> | null;
  /**
   * The messages sent that the host does not have yet (`useTheoremChat().outgoing`), each drawn
   * where it was sent, by its time among the messages' times (`turnTimeOf`, else `clock`):
   * sending, or Not sent with why, Retry and Edit.
   */
  outgoing?: readonly OutgoingMessage[];
  /**
   * The messages waiting to send (`useTheoremChat().pendingMessages`). A card's answers among them
   * show under the call that asked, sending; the composer shows the others.
   */
  pendingMessages?: readonly ComposerPendingMessage[];
  /** Retry on a Not sent message: send it again (`useTheoremChat().controller.retry`); Retry is off without it. */
  onRetry?: (id: string) => void;
  /** Edit on a Not sent message: back to the composer (`useTheoremChat().controller.edit`). */
  onEdit?: (id: string) => void;
  onToolDecision?: (index: number, action: ToolDecision) => void;
  /** The answer on its way to a gate (`useTheoremChat().answering`). */
  answering?: AnsweringGate | null;
  /** Signed in at a gate: `secret` is a key the user typed; after an OAuth callback there is none. */
  onAuthenticated?: (index: number, secret?: string) => void;
  emptyState?: ReactNode;
  /**
   * Labelled dividers, keyed by block id: each is drawn above the turn that
   * starts at its block, and that block always starts a turn of its own.
   */
  dividers?: Readonly<Record<string, string>>;
  /**
   * The chat's turn clock (`useTheoremChat().turnClock`), so the times here agree with the
   * composer's working pill. Without it the transcript keeps its own.
   */
  clock?: TurnClock;
  /**
   * Set for image profiles: generated images show large, framed to their own
   * aspect ratio, with a matching skeleton while one generates.
   */
  imageOutput?: ImageOutput;
  /**
   * Show what was used, as tokens and cost: each reply's total under it, and
   * on an agent tool's call row what the agent it ran used. Off by default.
   */
  usage?: boolean;
  /**
   * The profile's `tools.showData` (`iface.tools.showData`): whether a tool call's row opens on its
   * detail, what it ran with, the calls its agent made, and what came back. On by default. Off, each
   * call is its labelled row only, and an approval shows no input: the server sent none. A call's
   * steps still reach the `toolCalls` slot as rows (`ChatToolCallRow.steps`), without their data.
   */
  showToolData?: boolean;
  /**
   * Where body kinds sit in a reply. Default puts `citation` last (Sources under
   * the prose). Pass `{}` to keep stream order for inline citations.
   */
  bodyKindPlacement?: ComposeAssistantTurnOptions['bodyKindPlacement'];
  /**
   * Where a reply's thoughts and tool calls sit. `trace` (default) folds them, with the words
   * written between them, under the work status. `inline` shows each where it came: every word in
   * the open, calls side by side as one row that opens from its count, and each thought a folded
   * line. The work status is then a line of its own.
   */
  stepLayout?: StepLayout;
  /** Whether a finished tool call's row shows how long it ran. Default: true. */
  showToolDurations?: boolean;
  /**
   * How a tool call's activity label is cased as its row's name. Default `'as-written'`: the label
   * as the profile wrote it. `'sentence'` raises its first character. The stored label never
   * changes.
   */
  toolLabelCase?: ToolLabelCase;
  /**
   * The failure kinds whose failed tool call row says why, after the call's failed label. Default:
   * every kind. Leave a kind out when the label says enough and the person has nothing to do.
   */
  toolFailureReasonKinds?: readonly ErrorKind[];
  /**
   * Whether a reply shows its work status ("Working for 12s", "Worked for 3.5s"). Default: true.
   * With `false`, a reply whose steps fold under the status keeps it as the fold's trigger, without
   * the time ("Worked"); any other reply shows none.
   */
  showWorkStatus?: boolean;
  /**
   * Whether a reply whose model call failed part-way, and went on from the words it had shown,
   * shows the profile's notice in its status row, beside its time ("This reply was interrupted and
   * picked up where it left off."). Default: true.
   */
  showResumedNotice?: boolean;
  /** When a reply shows its name. Default: `'at-start'`. */
  nameAppears?: NameAppears;
  /** The profile's labels (`iface.labels`): a stopped turn says why in its words. */
  labels?: LabelOverrides;
  /**
   * Whether the chat holds blocks older than `blocks` (`useTheoremChat().earlier`). `more`: the
   * transcript loads them with `onLoadEarlier` as the person nears its top, and keeps what they
   * read still while each page lands above it. `loading`: a page is on its way, and the top shows
   * `slots.loadingEarlier`. Default `none`: `blocks` start the conversation.
   */
  earlier?: ChatState['earlier'];
  /** Loads the page before `blocks` (`useTheoremChat().handleLoadEarlier`). */
  onLoadEarlier?: () => void;
  /**
   * How near its top, in heights of the view that scrolls the transcript, the page before
   * `blocks` loads. Default `0`: once the first message comes into view.
   */
  loadEarlierWithin?: number;
  /**
   * How far from the view, in heights of the view that scrolls the transcript, messages are drawn,
   * above it and below it. A message farther away is not mounted: empty room of the height it last
   * had holds its place, and it is drawn again from `blocks` as it comes back within reach. The
   * first and last messages, a message that holds the focus, and a message not yet drawn are always
   * drawn. Default: every message is drawn. Tested in Chromium; in Playwright's WebKit, scrolling
   * up with the wheel snaps back while messages give way and come back, and real Safari is not
   * checked.
   */
  drawWithin?: number;
  /**
   * Keeps neighbouring messages apart by the app's own values: given a block's `host`, return a key.
   * Neighbouring blocks from one side share a message only when their keys are equal, and a block
   * with no `host` has no key, so it shares a message only with another that has none. Theorem
   * never reads what a key means. Without it, neighbours from one side share a message.
   */
  turnKeyOf?: (host: Host) => string;
  /**
   * Dates messages by the app's own record: given a block's `host`, return when the block was
   * written, in milliseconds since the epoch, or `undefined` when the value holds no time. The
   * person's message takes the first time its blocks give, a reply the last. A message with no
   * time from the app keeps Theorem's: from the reply's end, or from when the page first showed it.
   */
  turnTimeOf?: (host: Host) => number | undefined;
};

/**
 * `'at-start'`: as soon as the reply starts. `'with-content'`: once the reply has something to
 * show: its work status, a call, a gate, words, media, or an image's placeholder.
 */
export type NameAppears = 'at-start' | 'with-content';

/** Whether the transcript shows usage (`ChatTranscriptProps.usage`). */
const ShowUsage = createContext(false);

/** Whether a tool call's row opens on its detail (`ChatTranscriptProps.showToolData`). */
const ShowToolData = createContext(true);

/** Whether a finished tool call's row shows how long it ran (`ChatTranscriptProps.showToolDurations`). */
const ShowToolDurations = createContext(true);

/** The kinds whose failed row says why; every kind when none are named (`toolFailureReasonKinds`). */
const ToolFailureReasonKinds = createContext<readonly ErrorKind[] | undefined>(undefined);

/** Whether a reply shows its work status (`ChatTranscriptProps.showWorkStatus`). */
const ShowWorkStatus = createContext(true);

/** Whether a reply that went on after its call failed shows its notice (`ChatTranscriptProps.showResumedNotice`). */
const ShowResumedNotice = createContext(true);

/** What Retry and Edit on a Not sent message do; no `retry` while nothing can be sent. */
const NotSentActions = createContext<{ retry?: (id: string) => void; edit(id: string): void }>({
  edit: () => {},
});

/** A message the host never took: its id, and why it didn't go, worded. */
/** A Not sent message's row: its id, why, and whether Edit can put it back in the composer. */
type NotSentNotice = { id: string; reason: string; isEditable: boolean };

/** When a reply shows its name (`ChatTranscriptProps.nameAppears`). */
const NameTiming = createContext<NameAppears>('at-start');

/** The app's stand-ins for what the transcript draws (`ChatTranscriptProps.slots`). */
const AppSlots = createContext<
  Pick<
    ChatTranscriptSlots,
    | 'afterPart'
    | 'name'
    | 'toolCalls'
    | 'clientRenderable'
    | 'markdown'
    | 'status'
    | 'loadingEarlier'
    | 'signIn'
    | 'askAnswers'
    | 'askDate'
    | 'sources'
  >
>({});
/** Whether the reply being drawn is on its way. */
const ReplyStreaming = createContext(false);

/** What the app draws under each reply (`ChatTranscriptProps.slots.reply`). */
const ReplySlot = createContext<((reply: ChatReply) => ReactNode) | undefined>(undefined);

/** What the app draws in each message's details (`ChatTranscriptProps.slots.details`). */
const DetailsSlot = createContext<((message: ChatMessageDetails) => ReactNode) | undefined>(
  undefined,
);

/** The background calls whose end the transcript has: their first rows say they started. */
const EndedCalls = createContext<ReadonlySet<string>>(new Set());

/**
 * The cards the transcript asked, as their rows read them: each card's answers by the call that
 * asked, the call whose card waits, and the profile's labels the answers are worded in.
 */
const AskState = createContext<{
  sent: ReadonlyMap<string, AskSent>;
  open: string | undefined;
  labels: LabelOverrides | undefined;
}>({ sent: new Map(), open: undefined, labels: undefined });

/** What a tool call's row shows beside its label. */
type ToolRowShows = {
  usage: boolean;
  detail: boolean;
  duration: boolean;
  reasonKinds: readonly ErrorKind[] | undefined;
  /** The operation ids of the background calls whose end the transcript has. */
  ended: ReadonlySet<string>;
  /** How a call's activity label is cased as the row's name. */
  labelCase: ToolLabelCase;
};

/** What the transcript's props say a tool call's row shows. */
function useToolRowShows(): ToolRowShows {
  return {
    usage: useContext(ShowUsage),
    detail: useContext(ShowToolData),
    duration: useContext(ShowToolDurations),
    reasonKinds: useContext(ToolFailureReasonKinds),
    ended: useContext(EndedCalls),
    labelCase: useToolLabelCase(),
  };
}

/** Image-profile display: `ratio` is the profile's pinned aspect ratio, if any. */
export type ImageOutput = { ratio?: number };

/** Largest a generated image renders in the transcript. */
const GENERATED_IMAGE_MAX_WIDTH = 512;

/** What a gate's card answers with. The object stays the same for the transcript's life. */
type BlockHandlers = {
  decide: (block: TranscriptBlock, action: ToolDecision) => void;
  authenticate: (block: TranscriptBlock, secret?: string) => void;
};

/**
 * Whether the message's copy button, time and status show (`useChromeReveal`). Their tooltips,
 * the time's hover card and its live count mount only while they show: a long transcript keeps
 * none of them for the messages nobody is looking at.
 */
const ChromeShown = createContext(false);

/** Whether a mouse is over the message or a key moved focus into it, and not only a finger's tap. */
const PointedAt = createContext(false);

/** A tooltip on `anchor`, there only while its message's details show. */
function ShownTip({ anchor, content }: { anchor: RefObject<HTMLElement | null>; content: string }) {
  // why: The tooltip attaches beside its anchor, so the anchor stays the same node and keeps focus.
  return useContext(ChromeShown) ? <AnchoredTip anchor={anchor} content={content} /> : null;
}

function AnchoredTip({
  anchor,
  content,
}: {
  anchor: RefObject<HTMLElement | null>;
  content: string;
}) {
  // why: The pointer or focus that shows the message can land on the anchor in the same event, before
  // the tooltip listens; it opens as it mounts then, as it would have on that event.
  const [isOn] = useState(() => anchor.current?.matches(':hover, :focus-visible') === true);
  return <HoverTip anchorRef={anchor} content={content} isDefaultOpen={isOn} />;
}

/** Where no pointer can hover, a hidden button would take a tap the person cannot see it take. */
const NO_HOVER = '(hover: none)';

function CopyButton({ text }: { text: string }) {
  const t = useLabels();
  const shown = useContext(ChromeShown);
  const pointedAt = useContext(PointedAt);
  const [copied, setCopied] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  if (!text.trim()) return null;
  const label = t(copied ? '@theorem.transcript.copied' : '@theorem.transcript.copy');
  return (
    <>
      <IconButton
        ref={button}
        label={label}
        size="sm"
        variant="ghost"
        // why: A touch passes to the message under it, which shows the button. It stays in the page, so
        // a keyboard and a screen reader reach it as before.
        style={
          !shown && globalThis.matchMedia?.(NO_HOVER).matches
            ? { pointerEvents: 'none' }
            : undefined
        }
        icon={<Icon icon={copied ? Icons.copied : Icons.copy} size="xsm" color="secondary" />}
        onClick={() => {
          void navigator.clipboard.writeText(text).then(() => {
            setCopied(true);
            globalThis.setTimeout(() => setCopied(false), 1500);
          });
        }}
      />
      {/* why: After a tap a browser sends a mouse's move too, which would open the tooltip over the message. */}
      {pointedAt ? <ShownTip anchor={button} content={label} /> : null}
    </>
  );
}

const MINUTE_MS = 60_000;

/** How many times `shown` has turned true. */
function useShowings(shown: boolean): number {
  const [showings, setShowings] = useState(shown ? 1 : 0);
  const [wasShown, setWasShown] = useState(shown);
  if (shown !== wasShown) {
    setWasShown(shown);
    if (shown) setShowings((count) => count + 1);
  }
  return showings;
}

/**
 * Astryx's relative time, counted in minutes: "now" for the first minute, then
 * "1m ago", "5m ago", … (its own formatter shows "15s ago" in between). A hidden time runs no
 * clock: each showing draws it from the current time, and it counts on only while it shows.
 */
function MessageTime({ at }: { at: number }) {
  const t = useLabels();
  const shown = useContext(ChromeShown);
  // why: Astryx's Timestamp reads the clock as it mounts, so a new showing mounts a new one. A
  // hidden time has no hover card and takes no focus, so nothing the person holds goes with it.
  const showings = useShowings(shown);
  const [isFresh, setIsFresh] = useState(() => Date.now() - at < MINUTE_MS);
  useEffect(() => {
    if (!isFresh) return;
    const timer = globalThis.setTimeout(
      () => setIsFresh(false),
      Math.max(0, at + MINUTE_MS - Date.now()),
    );
    return () => globalThis.clearTimeout(timer);
  }, [isFresh, at]);
  if (isFresh) {
    return (
      <Text type="supporting" color="secondary">
        {t('@theorem.transcript.now')}
      </Text>
    );
  }
  return (
    <Timestamp
      key={showings}
      value={at}
      format="relative_short"
      isLive={shown}
      hasTooltip={shown}
    />
  );
}

/** What a reply or a called agent used, in the viewer's locale. */
function Usage({ tokens }: { tokens: TurnUsage }) {
  return usageLine(useLabels(), useLocale(), tokens);
}

/** That a reply went on after its model call failed part-way, drawn as a stop is. */
function Resumed({ label }: { label: string }) {
  return (
    <HStack gap={1} vAlign="center">
      <Icon icon="info" size="xsm" color="inherit" />
      <span>{label}</span>
    </HStack>
  );
}

/** Why a turn stopped short, drawn as the delivery statuses are. */
function Stopped({ label }: { label: string }) {
  return (
    <HStack gap={1} vAlign="center">
      <Icon icon="stop" size="xsm" color="inherit" />
      <span>{label}</span>
    </HStack>
  );
}

/**
 * A message the host never took: its status row in the failed state, under the message where a
 * sent one shows Sent and its time. A warning mark and Not sent, with Retry and Edit beside them,
 * then why on a line of its own; answers to a card have Retry only, since the card is open again.
 * No time or copy button: it was never sent. It shows whether or not the message is hovered, as
 * what to do next.
 */
function NotSent({ id, reason, isEditable: editable }: NotSentNotice) {
  const t = useLabels();
  const actions = useContext(NotSentActions);
  return (
    <>
      <ChatMessageMetadata
        footer={
          <HStack gap={2} vAlign="center">
            <HStack gap={1} vAlign="center">
              <Icon icon="warning" size="xsm" color="error" />
              <span style={ERROR_TEXT}>{t('@theorem.transcript.not_sent')}</span>
            </HStack>
            <Link type="supporting" isDisabled={!actions.retry} onClick={() => actions.retry?.(id)}>
              {t('@theorem.transcript.retry')}
            </Link>
            {editable ? (
              <Link type="supporting" onClick={() => actions.edit(id)}>
                {t('@theorem.transcript.edit')}
              </Link>
            ) : null}
          </HStack>
        }
      />
      <ChatMessageMetadata footer={<span>{reason}</span>} />
    </>
  );
}

// why: Astryx's Text has no error color; this is the token its error status draws in.
const ERROR_TEXT = { color: 'var(--color-error)' };

/** A failed message's status, drawn as Astryx draws its error status; the reason shows on hover. */
function Failed({ reason }: { reason: string }) {
  const label = useLabels()('@theorem.transcript.failed');
  const status = useRef<HTMLElement>(null);
  return (
    <>
      <HStack ref={status} gap={1} vAlign="center">
        <Icon icon="error" size="xsm" color="error" />
        <span style={ERROR_TEXT}>{label}</span>
      </HStack>
      <ShownTip anchor={status} content={reason} />
    </>
  );
}

/**
 * A message's copy button and time, the button on the outside: right for the person, left for the
 * agent. The app's `details` slot sits right after the time.
 */
function CopyAndTime(props: ChatMessageDetails & { at: number; copyText: string }) {
  const copy = <CopyButton text={props.copyText} />;
  const time = <MessageTime at={props.at} />;
  const details = useContext(DetailsSlot)?.({
    sender: props.sender,
    blocks: props.blocks,
    host: props.host,
  });
  return (
    <HStack gap={1} vAlign="center">
      {props.sender === 'user' ? null : copy}
      {time}
      {details}
      {props.sender === 'user' ? copy : null}
    </HStack>
  );
}

/** How long the newest message keeps its copy button, time and status in view after it lands or its status changes. */
const CHROME_FRESH_MS = 4_000;
const CHROME_FADE = 'var(--theorem-chrome-transition, opacity 160ms ease)';

/** A press on a control inside the message, which does its own thing rather than show the details. */
function isControl(target: EventTarget): boolean {
  // why: A shown time takes focus and opens its hover card (`time[tabindex]`); a press on it opens
  // the card, so it must not hide the details, and the card with them.
  return (
    target instanceof Element &&
    target.closest('a, button, input, textarea, [role="button"], time[tabindex]') !== null
  );
}

/**
 * Whether a message shows its copy button, time and status: while it is hovered, while focus is
 * inside it, after a tap or hold until the next tap, and for a few seconds when it is the newest
 * message or its status changes.
 */
function useChromeReveal(isNewest: boolean, status?: ChatMessageStatus) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [keyed, setKeyed] = useState(false);
  const [tapped, setTapped] = useState(false);
  const fresh = useFresh(isNewest, status);
  const revealed = hovered || focused || tapped || fresh;
  // why: A hold opens the context menu and may end in a pointerup; that pointerup must not hide it again.
  const held = useRef(false);
  // why: The button shows as a finger lifts, before the browser sends that tap's click, so the click
  // of a tap where it was hidden would land on it and copy.
  const showedOnTap = useRef(false);
  const handlers = {
    onPointerDown: () => {
      showedOnTap.current = false;
    },
    onPointerEnter: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') setHovered(true);
    },
    onPointerLeave: (event: PointerEvent) => {
      if (event.pointerType === 'mouse') setHovered(false);
    },
    onPointerUp: (event: PointerEvent) => {
      if (event.pointerType === 'mouse' || isControl(event.target)) return;
      if (held.current) held.current = false;
      else {
        showedOnTap.current = !revealed;
        setTapped((open) => !open);
      }
    },
    onClickCapture: (event: MouseEvent) => {
      // why: A key or a screen reader presses with no pointer (`detail` 0), and always gets through.
      if (!showedOnTap.current || event.detail === 0) return;
      showedOnTap.current = false;
      if (!isControl(event.target)) return;
      event.preventDefault();
      event.stopPropagation();
    },
    onContextMenu: () => {
      held.current = true;
      setTapped(true);
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      setFocused(true);
      setKeyed(event.target.matches(':focus-visible'));
    },
    onBlur: (event: FocusEvent<HTMLElement>) => {
      if (event.currentTarget.contains(event.relatedTarget)) return;
      setFocused(false);
      setKeyed(false);
    },
  };
  return { revealed, pointedAt: hovered || keyed, handlers };
}

/** Whether a message has just landed, or its status just changed: true for a few seconds after. */
function useFresh(isNewest: boolean, status?: ChatMessageStatus): boolean {
  // why: Only the last prompt carries a status, and it can mount with one when its reply commits.
  // why: A count, so a status that lands while the details already show starts their seconds over.
  const [fresh, setFresh] = useState(isNewest || status !== undefined ? 1 : 0);
  const [seenStatus, setSeenStatus] = useState(status);
  // why: A message that stops being the last prompt loses its status; only a new one is news.
  if (status !== seenStatus) {
    setSeenStatus(status);
    if (status !== undefined) setFresh((count) => count + 1);
  }
  useEffect(() => {
    if (fresh === 0) return;
    const timer = setTimeout(() => setFresh(0), CHROME_FRESH_MS);
    return () => clearTimeout(timer);
  }, [fresh]);
  return fresh > 0;
}

/** A message's copy button (outermost), time and status; a failure says why on hovering its status. */
function MessageChrome(props: {
  sender: 'user' | 'assistant';
  /** The message's blocks and their `host` values, for the details slot. */
  blocks: readonly TranscriptBlock[];
  host: readonly JsonObject[];
  at: number;
  copyText: string;
  status?: ChatMessageStatus;
  /** Why its turn stopped short, worded: it says so where its status goes. */
  stopped?: string;
  /** That the reply went on after its model call failed part-way, worded (the resend's notice). */
  resumed?: string;
  error?: string;
  /** The host never took the message: Not sent, with why, Retry and Edit. */
  notSent?: NotSentNotice;
  /** What the reply used, when the transcript shows usage. */
  usage?: TurnUsage;
  /** Whether the details show; a failure or a stop waits for it too, like any status. */
  revealed: boolean;
  /** Whether a mouse or a key, not only a tap, shows them (`PointedAt`). */
  pointedAt: boolean;
}) {
  if (props.notSent) return <NotSent {...props.notSent} />;
  const notice = turnNotice(props.error, props.stopped, props.resumed);
  return (
    <PointedAt.Provider value={props.pointedAt}>
      <ChromeShown.Provider value={props.revealed}>
        <ChatMessageMetadata
          style={{ opacity: props.revealed ? 1 : 0, transition: CHROME_FADE }}
          // why: The row's first slot is the one nearest the margin.
          timestamp={
            <CopyAndTime
              sender={props.sender}
              blocks={props.blocks}
              host={props.host}
              at={props.at}
              copyText={props.copyText}
            />
          }
          // why: Astryx's statuses are a closed set, so these ride the footer.
          footer={notice ?? (props.usage ? <Usage tokens={props.usage} /> : undefined)}
          status={notice === undefined ? props.status : undefined}
        />
      </ChromeShown.Provider>
    </PointedAt.Provider>
  );
}

/** Why a turn failed, stopped short, or went on after a failed call, said where its status goes. */
function turnNotice(error?: string, stopped?: string, resumed?: string): ReactNode {
  if (error !== undefined) return <Failed reason={error} />;
  if (stopped !== undefined) return <Stopped label={stopped} />;
  if (resumed !== undefined) return <Resumed label={resumed} />;
  return undefined;
}

const RenderRef = createContext<ChatTranscriptProps['renderRef']>(undefined);

/** The message's words, with each ref as the host draws it. */
function userParts(parts: readonly UserPart[], renderRef: (ref: UserRef) => ReactNode) {
  // why: A saved message's parts never change, so how many came before tells a ref apart.
  let refs = 0;
  return parts.map((part) => {
    if (part.type === 'text') return part.text;
    refs += 1;
    return <Fragment key={`ref-${refs}`}>{renderRef(part)}</Fragment>;
  });
}

type UserFileBlock = Extract<TranscriptBlock, { kind: 'user-attachment' | 'user-voice' }>;

function UserBlock({
  block,
  message,
  metadata,
}: {
  block: TranscriptBlock;
  /** The message's blocks, for the `afterPart` slot. */
  message: readonly TranscriptBlock[];
  metadata?: ReactNode;
}) {
  const renderRef = useContext(RenderRef);
  const after = useUserAfterPart(block, message);
  if (block.kind === 'user-text')
    return (
      <ChatMessageBubble metadata={metadata}>
        {/* why: The bubble stacks its children, so the words need one element of their own to run on as typed. */}
        <div style={{ whiteSpace: 'pre-wrap' }}>
          {renderRef && block.parts ? userParts(block.parts, renderRef) : block.text}
        </div>
        {after}
      </ChatMessageBubble>
    );
  if (block.kind !== 'user-attachment' && block.kind !== 'user-voice') return null;
  return (
    <>
      <UserFile block={block} />
      {after}
    </>
  );
}

/** What the app's `afterPart` slot draws after one block of a sent message. */
function useUserAfterPart(block: TranscriptBlock, message: readonly TranscriptBlock[]): ReactNode {
  return useContext(AppSlots).afterPart?.({
    sender: 'user',
    blocks: [block],
    message,
    streaming: false,
  });
}

/** The `afterPart` slot for one block of a sent message. */
function UserAfterPart(props: { block: TranscriptBlock; message: readonly TranscriptBlock[] }) {
  return useUserAfterPart(props.block, props.message);
}

type SentPictureBlock = UserFileBlock & { kind: 'user-attachment' };

/** A picture the person sent, which sits with the pictures sent with it. */
function isSentPicture(block: TranscriptBlock): block is SentPictureBlock {
  return block.kind === 'user-attachment' && block.mimeType.startsWith('image/');
}

/** How a gallery shows one file, and what stands in its place (`named`) until it can be shown. */
type GalleryFace = Pick<MediaViewerItem, 'type' | 'alt' | 'caption'> & { named: ReactNode };

/** One file of a gallery: `src` is `undefined` while it is found, `null` when there is none. */
type GalleryFile = GalleryFace & { src: string | null | undefined; saved: boolean };

/**
 * `files` shown together, bytes and saved files alike, with one viewer over all that can be shown.
 * `open` takes a file's place among `files`.
 */
function useFileGallery<File extends ChatFile>(
  files: readonly File[],
  face: (file: File, reference: MediaReference | undefined) => GalleryFace,
): { shown: GalleryFile[]; open: (index: number) => void; viewer: ReactNode } {
  const { srcs, references } = useSentFileSrcs(files);
  const shown = files.map((file, i) => ({
    ...face(file, references[i]),
    src: srcs[i],
    saved: references[i] !== undefined,
  }));
  const inViewer = shown.flatMap(({ src, type, alt, caption }, i) => {
    const reference = references[i];
    if (!src) return [];
    const item: MediaViewerItem = {
      type,
      src,
      alt,
      ...(caption === undefined ? {} : { caption }),
      ...(reference ? { reference } : {}),
    };
    return [item];
  });
  const viewer = useMediaViewer(inViewer);
  return {
    shown,
    open: (index) => viewer.open(shown.slice(0, index).filter(({ src }) => src).length),
    viewer: viewer.element,
  };
}

/**
 * Pictures the person sent together, as masonry at their side, sharing one viewer; each named file
 * holds its picture's place while it is found and read, or when it cannot be shown.
 */
function SentPictures({ blocks }: { blocks: readonly SentPictureBlock[] }) {
  const { shown, open, viewer } = useFileGallery(blocks, (block) => ({
    type: 'image',
    alt: block.name,
    caption: block.name,
    named: <Token label={block.name} description={block.mimeType} />,
  }));
  return (
    <>
      <ChatPictures
        justify="end"
        items={shown.map(({ src, alt, named }) => ({ src, alt, label: alt, named }))}
        onOpen={open}
      />
      {viewer}
    </>
  );
}

/** A voice note inline; any other file as a Token. */
function UserFile({ block }: { block: UserFileBlock }) {
  if (block.uri !== undefined) return <SavedUserFile block={block} uri={block.uri} />;
  return <UserFileView block={block} src={dataUrl(block.mimeType, block.data)} />;
}

/** The reference a file the app saved is found by. */
function savedReference(block: UserFileBlock, uri: string): MediaReference {
  return sentReference(block, uri, block.kind === 'user-voice' ? 'audio' : 'document');
}

/** A file the app saved, as its resolver shows it; the named file while it resolves, or when nothing does. */
function SavedUserFile({ block, uri }: { block: UserFileBlock; uri: string }) {
  const reference = savedReference(block, uri);
  const src = useResolvedMedia(reference);
  return <UserFileView block={block} src={src ?? undefined} />;
}

function UserFileView({ block, src }: { block: UserFileBlock; src: string | undefined }) {
  if (src && block.mimeType.startsWith('audio/')) {
    return <VoicePart from="user" src={src} mimeType={block.mimeType} />;
  }
  return <Token label={block.name} description={block.mimeType} />;
}

type MediaTranscriptBlock = Extract<TranscriptBlock, { kind: 'media' }>;

/** Whether a file of this type shows in a gallery: a picture or a video. */
export function showsInGallery(mimeType: string): boolean {
  return mimeType.startsWith('image/') || mimeType.startsWith('video/');
}

/** A picture or video of the reply that has bytes or a saved file to show: part of a gallery row. */
function isGalleryBlock(block: TranscriptBlock): block is MediaTranscriptBlock {
  return (
    block.kind === 'media' &&
    showsInGallery(block.mimeType) &&
    (block.data !== undefined || block.uri !== undefined)
  );
}

/** The reply's pictures and videos as a gallery: a saved one goes by its file name until it shows. */
function useReplyGallery(files: readonly ChatFile[]) {
  const t = useLabels();
  return useFileGallery(files, (file, reference) => {
    const isImage = file.mimeType.startsWith('image/');
    const alt = t(
      isImage ? '@theorem.transcript.generated_image' : '@theorem.transcript.generated_video',
    );
    return {
      type: isImage ? 'image' : 'video',
      alt,
      named: reference ? <MediaFileToken reference={reference} /> : <Token label={alt} />,
    };
  });
}

/** A video as a small square that opens it; its name until it can be shown. */
function GalleryVideo({ file, onOpen }: { file: GalleryFile; onOpen: () => void }) {
  if (!file.src) return file.named;
  return <Thumbnail alt={file.alt} label={file.alt} onClick={onOpen} />;
}

/**
 * Consecutive images and videos sharing one viewer, so its arrows walk them all: the images as
 * masonry at half the column each, the videos as Thumbnails under them.
 */
export function MediaGallery({ files }: { files: readonly ChatFile[] }) {
  const { shown, open, viewer } = useReplyGallery(files);
  const placed = keyedByContent(shown, ({ src }) => src ?? '');
  const pictures = placed.filter(({ item }) => item.type === 'image');
  const videos = placed.filter(({ item }) => item.type === 'video');
  return (
    <VStack gap={2}>
      {pictures.length > 0 && (
        <ChatPictures
          justify="start"
          items={pictures.map(({ item: { src, alt, named } }) => ({ src, alt, label: alt, named }))}
          onOpen={(i) => open(pictures[i]?.index ?? 0)}
        />
      )}
      {videos.length > 0 && (
        <HStack gap={2} wrap="wrap">
          {videos.map(({ item, index, key }) => (
            <GalleryVideo key={key} file={item} onOpen={() => open(index)} />
          ))}
        </HStack>
      )}
      {viewer}
    </VStack>
  );
}

/**
 * One generated image at its own shape; until its shape is read, the placeholder at the pinned
 * ratio, or a saved image's file name.
 */
function GeneratedImage(props: { file: GalleryFile; ratio?: number; onOpen: () => void }) {
  const t = useLabels();
  const { src, alt, named, saved } = props.file;
  return (
    <ChatPicture
      src={src}
      alt={alt}
      label={t('@theorem.transcript.open_generated_image')}
      width="100%"
      maxWidth={GENERATED_IMAGE_MAX_WIDTH}
      reading={
        saved ? (
          named
        ) : (
          <GeneratingImage {...(props.ratio === undefined ? {} : { ratio: props.ratio })} />
        )
      }
      unreadable={named}
      onOpen={props.onOpen}
    />
  );
}

/**
 * Image-profile gallery: images are the answer, so they show large at their
 * own ratio. Anything else (video) keeps the square Thumbnail.
 */
function GeneratedGallery({ files, ratio }: { files: readonly ChatFile[]; ratio?: number }) {
  const { shown, open, viewer } = useReplyGallery(files);
  return (
    <VStack gap={2} width="100%">
      {keyedByContent(shown, ({ src }) => src ?? '').map(({ item, index, key }) =>
        item.type === 'image' ? (
          <GeneratedImage key={key} file={item} ratio={ratio} onOpen={() => open(index)} />
        ) : (
          <GalleryVideo key={key} file={item} onOpen={() => open(index)} />
        ),
      )}
      {viewer}
    </VStack>
  );
}

/** An image takes seconds: a slow, smooth breath rather than the Skeleton's quick stepped blink. */
const GENERATING_PULSE = {
  animationDuration: '1.8s',
  animationTimingFunction: 'var(--theorem-generating-easing, ease-in-out)',
} as const;

/** Placeholder shaped like the image being generated. */
function GeneratingImage({ ratio }: { ratio?: number }) {
  const t = useLabels();
  return (
    <VStack width="100%" maxWidth={GENERATED_IMAGE_MAX_WIDTH}>
      <AspectRatio ratio={ratio ?? 1}>
        <Skeleton
          width="100%"
          height="100%"
          radius={3}
          style={GENERATING_PULSE}
          aria-label={t('@theorem.transcript.generating_image')}
        />
      </AspectRatio>
    </VStack>
  );
}

/** Media that is not a picture or video to show: a clip to play, or the file it names. */
function MediaBlock({ block }: { block: MediaTranscriptBlock }) {
  if (block.uri !== undefined) {
    return <ReferencedMedia reference={sentReference(block, block.uri, 'document')} />;
  }
  const src = dataUrl(block.mimeType, block.data);
  if (src && block.mimeType.startsWith('audio/')) {
    return <VoicePart from="assistant" src={src} mimeType={block.mimeType} />;
  }
  return <Text color="secondary">{block.mimeType}</Text>;
}

/**
 * A reference a tool sent that is not a picture or video (those stand in a `MediaGallery`): a clip
 * to play, as the app's resolver finds it, or the named file.
 */
export function ReferencedMedia({ reference }: { reference: MediaReference }) {
  const src = useResolvedMedia(reference);
  if (src && reference.mimeType.startsWith('audio/')) {
    return <VoicePart from="assistant" src={src} mimeType={reference.mimeType} />;
  }
  return <MediaFileToken reference={reference} />;
}

type BodyRow =
  | { kind: 'block'; block: TranscriptBlock }
  | { kind: 'tools'; blocks: ToolRowBlock[] }
  | { kind: 'ask'; block: ToolBlock; asked: AwaitingToolContext }
  | { kind: 'renderable'; block: ClientRenderableBlock }
  | { kind: 'gallery'; blocks: MediaTranscriptBlock[] }
  | { kind: 'sources'; citations: SourceCitation[]; blocks: TranscriptBlock[] };

/** The blocks a body row draws. */
function rowBlocks(row: BodyRow): readonly TranscriptBlock[] {
  return 'block' in row ? [row.block] : row.blocks;
}

/**
 * Runs of images/videos become one gallery row; consecutive citation blocks
 * become one sources row; calls side by side become one tools row; a call that asked the person
 * is a row of its own, with their answers; what a call made for them is a row when the app draws it
 * (`draws`); everything else is a row of its own.
 */
function bodyRows(
  body: readonly TranscriptBlock[],
  shown: ToolMediaShown,
  draws: boolean,
): BodyRow[] {
  const rows: BodyRow[] = [];
  const cards = askedCalls(body);
  for (const block of body) {
    if (block.kind === 'media' && !toolMediaShows(block, shown)) continue;
    const asked = block.kind === 'tool' ? cards.get(block.tool.callId) : undefined;
    if (isGalleryBlock(block)) addToGallery(rows, block);
    else if (block.kind === 'citation') addToSources(rows, citationsFromBlock(block), block);
    else if (block.kind === 'client-renderable') {
      // why: The card shows in the row of the call that asked it.
      if (draws && !cards.has(block.callId)) rows.push({ kind: 'renderable', block });
    } else if (block.kind === 'tool' && asked) rows.push({ kind: 'ask', block, asked });
    else if (block.kind === 'tool' || block.kind === 'tool-end') addToTools(rows, block);
    else rows.push({ kind: 'block', block });
  }
  return rows;
}

function addToGallery(rows: BodyRow[], block: MediaTranscriptBlock): void {
  const last = rows.at(-1);
  if (last?.kind === 'gallery') last.blocks.push(block);
  else rows.push({ kind: 'gallery', blocks: [block] });
}

function addToTools(rows: BodyRow[], block: ToolRowBlock): void {
  const last = rows.at(-1);
  // why: An end keeps its own row: folded under a count of calls, it would not show.
  if (last?.kind === 'tools' && last.blocks[0]?.kind === block.kind) last.blocks.push(block);
  else rows.push({ kind: 'tools', blocks: [block] });
}

function addToSources(
  rows: BodyRow[],
  citations: readonly SourceCitation[],
  block: TranscriptBlock,
): void {
  if (citations.length === 0) return;
  const last = rows.at(-1);
  if (last?.kind === 'sources') {
    last.citations.push(...citations);
    last.blocks.push(block);
  } else rows.push({ kind: 'sources', citations: [...citations], blocks: [block] });
}

/** Keeps the overflow chip looking like a Citation, not a default button. */
const SOURCES_MORE_TRIGGER: CSSProperties = {
  appearance: 'none',
  background: 'none',
  border: 'none',
  padding: 0,
  margin: 0,
  font: 'inherit',
  color: 'inherit',
  cursor: 'pointer',
  display: 'inline-flex',
  verticalAlign: 'baseline',
};

/** Favicon size matches Citation’s icon slot. */
const SOURCE_FAVICON: CSSProperties = {
  width: 16,
  height: 16,
  borderRadius: 9999,
  display: 'block',
};

/**
 * As wide as the row, and no wider — same as studio’s Add agent menu
 * (`studio/ui/studio-screen.tsx` `ROW_WIDE` / `oneLine`).
 */
const SOURCE_TITLE_WIDE: CSSProperties = { inlineSize: 0, minInlineSize: '100%' };

/** One-line source title; what does not fit shows on hover. */
function sourceTitle(title: string) {
  return (
    <Text maxLines={1} hasTruncateTooltip="end" style={SOURCE_TITLE_WIDE}>
      {title}
    </Text>
  );
}

/**
 * As many chips as fit on the row, then one more chip that closes the row and opens the rest in a
 * scrollable DropdownMenu with favicons.
 */
function Sources({ citations }: { citations: readonly SourceCitation[] }) {
  const t = useLabels();
  const iconOf = useCitationIcons(citations.flatMap(({ site }) => (site ? [site] : [])));
  const icon = (citation: SourceCitation) => (citation.site ? iconOf(citation.site) : undefined);
  if (citations.length === 0) return null;
  return (
    <OverflowList
      gap={1}
      aria-label={t('@theorem.transcript.sources')}
      overflowRenderer={(hidden) => {
        const more = hidden.flatMap(({ index }) => {
          const citation = citations[index];
          return citation ? [citation] : [];
        });
        if (more.length === 0) return null;
        const favicon = more.map(icon).find((src) => src !== undefined);
        const moreLabel = t('@theorem.transcript.sources_more', { count: more.length });
        return (
          <DropdownMenu
            hasChevron={false}
            // why: menuWidth is a floor; a fixed width is what makes titles ellipsize.
            style={{ width: 280 }}
            placement="below"
            alignment="start"
            renderTrigger={(props) => (
              <button type="button" {...props} style={SOURCES_MORE_TRIGGER} aria-label={moreLabel}>
                <Citation
                  source={{
                    title: moreLabel,
                    ...(favicon ? { src: favicon } : {}),
                  }}
                  number={citations.length - more.length + 1}
                />
              </button>
            )}
            items={more.map((citation) => {
              const src = icon(citation);
              return {
                id: citation.key,
                label: sourceTitle(citation.title),
                ...(src ? { icon: <img src={src} alt="" style={SOURCE_FAVICON} /> } : {}),
                ...(citation.href ? { href: citation.href, target: '_blank' as const } : {}),
              };
            })}
          />
        );
      }}
    >
      {citations.map((citation, i) => (
        <Citation
          key={citation.key}
          source={{ title: citation.title, url: citation.href, src: icon(citation) }}
          number={i + 1}
        />
      ))}
    </OverflowList>
  );
}

/**
 * Streamed text (the reply, or the latest thought). Astryx reveals it while
 * the stream is open, and shows it whole once it closes: the reveal never
 * holds back text that has arrived.
 */
function StreamedMarkdown({
  text,
  streaming,
  density,
  components,
}: {
  text: string;
  streaming: boolean;
  density?: 'compact';
  components?: Partial<MarkdownComponents>;
}) {
  const plugins = useMarkdownPlugins();
  const draw = useContext(AppSlots).markdown;
  const markdown = { isStreaming: streaming, density, components, plugins, children: text };
  return draw ? draw(markdown) : <Markdown {...markdown} />;
}

function BodyBlock({ block, streaming }: { block: TranscriptBlock; streaming: boolean }) {
  if (block.kind === 'text') return <StreamedMarkdown text={block.text} streaming={streaming} />;
  if (block.kind === 'thought') return <ThoughtLine text={block.text} streaming={streaming} />;
  return <ResultBlock block={block} />;
}

/**
 * Non-streaming answer rows: structured output and media. Errors, and the notice of a reply that
 * went on after its call failed, show on the message's status; citations coalesce in bodyRows.
 */
function ResultBlock({ block }: { block: TranscriptBlock }) {
  switch (block.kind) {
    case 'resumed':
    case 'error':
    case 'citation':
      return null;
    case 'structured':
      return <ShapedData value={block.value} />;
    case 'media':
      return <MediaBlock block={block} />;
    default:
      return null;
  }
}

// why: Astryx draws call names in the code font; labels are sentences, so the
// whole tool call (row and expanded detail) uses the body font instead.
const CODE_FONT_AS_BODY = { '--font-family-code': 'var(--font-family-body)' } as CSSProperties;

function ToolCalls({ calls }: { calls: ChatToolCallRow[] }) {
  const draw = useContext(AppSlots).toolCalls;
  const streaming = useContext(ReplyStreaming);
  const list = { calls, style: CODE_FONT_AS_BODY };
  if (draw) return draw({ list, streaming });
  return <ChatToolCalls {...list} />;
}

/** A call's detail: what it ran with, then what came back. */
function toolDetail(t: LabelText, tool: ToolBlock['tool'], result?: ReactNode): ReactNode {
  const input = tool.edited ? (
    <ShapedData value={tool.edited.to} title={t('@theorem.transcript.tool_input_edited')} />
  ) : (
    <ShapedData value={tool.arguments} title={t('@theorem.transcript.tool_input')} />
  );
  return (
    <VStack gap={2}>
      <Text size="sm" color="secondary">
        {tool.name}
      </Text>
      {input}
      {tool.steps?.length ? <ToolSteps steps={tool.steps} /> : null}
      {result}
    </VStack>
  );
}

/** The calls an agent tool's agent made, each a call row of its own. */
function ToolSteps({ steps }: { steps: readonly ToolBlock['tool'][] }) {
  const t = useLabels();
  const shows = useToolRowShows();
  return (
    <VStack gap={2}>
      <Text type="supporting" color="secondary">
        {t('@theorem.transcript.tool_steps')}
      </Text>
      <ToolCalls calls={steps.map((step) => toolCallItem(t, step, shows))} />
    </VStack>
  );
}

/** How long a finished call ran, when the transcript shows it and both ends were seen. */
function toolDuration(
  t: LabelText,
  tool: ToolBlock['tool'],
  shows: ToolRowShows,
): { duration?: string } {
  if (!shows.duration || tool.startedAt === undefined || tool.endedAt === undefined) return {};
  return { duration: workDuration(t, tool.endedAt - tool.startedAt) };
}

type SettledTool = Extract<
  NonNullable<ToolBlock['tool']['state']>,
  { phase: 'complete' | 'error' }
>;

/** What the agent an agent tool ran used, after the call's name. Only agent tools report it. */
function toolUsageStats(state: SettledTool, shows: ToolRowShows): { stats?: ReactNode } {
  // why: A state a host set from its records carries no usage.
  if (!shows.usage || !('tokens' in state) || !state.tokens) return {};
  return { stats: <Usage tokens={state.tokens} /> };
}

// why: The row reads the person's wording of the failure; the model's message, and the rest of the
// failure, show only in the call's detail.
function failureDetail(failure: ToolFailure): Omit<ToolFailure, 'error'> {
  return {
    code: failure.code,
    kind: failure.kind,
    message: failure.message,
    ...(failure.details === undefined ? {} : { details: failure.details }),
  };
}

/** A call's detail as its row takes it: none when the transcript shows no tool detail. */
function rowDetail(
  t: LabelText,
  tool: ToolBlock['tool'],
  shows: ToolRowShows,
  result?: ReactNode,
): { resultDetail?: ReactNode } {
  return shows.detail ? { resultDetail: toolDetail(t, tool, result) } : {};
}

/** A failed call's row: the person's wording of its failure, and the rest in its detail. */
function failedToolItem(
  t: LabelText,
  base: ReturnType<typeof rowBase>,
  tool: ToolBlock['tool'],
  state: Extract<NonNullable<ToolBlock['tool']['state']>, { phase: 'error' }>,
  shows: ToolRowShows,
): ChatToolCallRow {
  // why: The server words every failure it hands the page, in the profile's labels; the row
  // shows that wording, never the model's message.
  const said = state.failure.error;
  return {
    ...base,
    status: 'error',
    ...(shows.reasonKinds?.includes(state.failure.kind) === false
      ? {}
      : { target: said, errorMessage: said }),
    ...toolUsageStats(state, shows),
    ...rowDetail(
      t,
      tool,
      shows,
      <ShapedData
        value={failureDetail(state.failure)}
        title={t('@theorem.transcript.tool_error')}
      />,
    ),
  };
}

/** What a call's row holds whatever its phase. */
function rowBase(t: LabelText, tool: ToolBlock['tool'], labelCase: ToolLabelCase) {
  // why: Not the block id: the saved reply re-mints those, and a row would be drawn anew.
  return {
    key: tool.operationId ?? tool.callId,
    name: toolCallLabel(
      tool,
      (name) => toolNameLabel(t, name),
      (activity) => toolLabelText(activity, labelCase),
    ),
    tool,
  };
}

/** A call's row, with each of its steps as a row of its own (`ChatToolCallRow.steps`). */
function toolCallItem(t: LabelText, tool: ToolBlock['tool'], shows: ToolRowShows): ChatToolCallRow {
  const row = phaseItem(t, tool, shows);
  if (!tool.steps?.length) return row;
  return { ...row, steps: tool.steps.map((step) => toolCallItem(t, step, shows)) };
}

/** A call's row as where it stands draws it. */
function phaseItem(t: LabelText, tool: ToolBlock['tool'], shows: ToolRowShows): ChatToolCallRow {
  const base = rowBase(t, tool, shows.labelCase);
  const { state } = tool;
  switch (state?.phase) {
    case 'error':
      return failedToolItem(t, base, tool, state, shows);
    case 'complete':
      return {
        ...base,
        status: 'complete',
        ...toolDuration(t, tool, shows),
        ...toolUsageStats(state, shows),
        ...rowDetail(
          t,
          tool,
          shows,
          state.output === undefined ? undefined : (
            <ShapedData value={state.output} title={t('@theorem.transcript.tool_output')} />
          ),
        ),
      };
    case 'running':
      return { ...base, status: 'running', ...rowDetail(t, tool, shows) };
    // why: A cancelled call never ends; drawn as waiting, it would wait forever. It takes the failed
    // look, which has no spinner, with its own words.
    case 'cancel': {
      const said = t('@theorem.transcript.tool_cancelled');
      return {
        ...base,
        status: 'error',
        target: said,
        errorMessage: said,
        ...rowDetail(t, tool, shows),
      };
    }
    // why: A gate waits on the person: the row says what it waits for while it waits.
    case 'gate':
      return {
        ...base,
        status: 'pending',
        target: t('@theorem.transcript.tool_gated'),
        ...rowDetail(t, tool, shows),
      };
    // why: The reply ended and the call goes on; the row says so until the transcript has its end,
    // then that it started, since the end has a row where it happened.
    case 'background':
      if (tool.operationId && shows.ended.has(tool.operationId)) {
        return {
          ...base,
          name: t('@theorem.transcript.tool_started', { name: base.name }),
          status: 'pending',
          background: 'started',
          ...rowDetail(t, tool, shows),
        };
      }
      return {
        ...base,
        status: 'running',
        background: 'running',
        target: t('@theorem.transcript.tool_background'),
        ...rowDetail(t, tool, shows),
      };
    default:
      return { ...base, status: 'pending', ...rowDetail(t, tool, shows) };
  }
}

/** Calls side by side in a reply's body: one call's row, or several under their count. */
function ToolRun({ blocks }: { blocks: readonly ToolRowBlock[] }) {
  const t = useLabels();
  const shows = useToolRowShows();
  return <ToolCalls calls={blocks.map((block) => toolCallItem(t, block.tool, shows))} />;
}

/**
 * A call that asked the person, and their answers under it. While its card waits, the row says
 * what it asks about, from the card's title ("Asking about your repotting weekend"), and waits as
 * a gate does; once answered, what it asked about, then the answers (the `askAnswers` slot). Answers on their way show Sending, or Not sent with
 * Retry, under them: they are the person's message, drawn here instead of as a bubble.
 */
function AskRun({ block, asked }: { block: ToolBlock; asked: AwaitingToolContext }) {
  const t = useLabels();
  const shows = useToolRowShows();
  const { sent, open, labels } = useContext(AskState);
  const { askAnswers, askDate } = useContext(AppSlots);
  const { tool } = block;
  const answers = sent.get(tool.callId);
  // why: The call completes as soon as it shows the card; the row has no length of its own to say.
  const { duration: _instant, ...row } = toolCallItem(t, tool, shows);
  const waiting = answers === undefined && open === tool.callId;
  const name = toolLabelText(
    t(waiting ? '@theorem.ask.row_asking' : '@theorem.ask.row_asked', { title: asked.card.title }),
    shows.labelCase,
  );
  const shown: ChatToolCallRow = { ...row, name, ...(waiting ? { status: 'pending' } : {}) };
  return (
    <VStack gap={2} width="100%">
      <ToolCalls calls={[shown]} />
      {answers ? (
        <AskAnswers
          slot={askAnswers}
          dateText={askDate}
          shown={{
            tool,
            card: asked.card,
            response: answers.response,
            files: answers.files,
            delivery: answers.delivery,
          }}
          labels={labels}
        />
      ) : null}
      <AskDelivery answers={answers} />
    </VStack>
  );
}

/** What a call made for the person, as the app draws it (`clientRenderable`). */
function ClientRenderable({ block }: { block: ClientRenderableBlock }) {
  return useContext(AppSlots).clientRenderable?.(block);
}

/** A card's answers: the app's (`askAnswers`), or Theorem's. */
function AskAnswers({
  slot,
  dateText,
  shown,
  labels,
}: {
  slot: ChatAskAnswersSlot | undefined;
  dateText: ChatAskDateSlot | undefined;
  shown: ChatAskAnswers;
  labels: LabelOverrides | undefined;
}) {
  const standard = (
    <AskAnswersList
      card={shown.card}
      response={shown.response}
      files={shown.files}
      labels={labels}
      dateText={dateText}
    />
  );
  if (slot === undefined) return standard;
  return slot?.(shown, standard) ?? null;
}

/** Where a card's answers stand while the host does not have them, or why their turn stopped. */
function AskDelivery({ answers }: { answers: AskSent | undefined }) {
  if (answers?.delivery === 'sending') return <ChatMessageMetadata status="sending" />;
  if (answers?.delivery === 'not_sent' && answers.messageId !== undefined) {
    // why: The card opens again beside answers that did not go, so they take Retry, never Edit.
    return <NotSent id={answers.messageId} reason={answers.reason ?? ''} isEditable={false} />;
  }
  if (answers?.stopped !== undefined)
    return <ChatMessageMetadata footer={<Stopped label={answers.stopped} />} />;
  return null;
}

/**
 * Thinking reads as quieter text than the reply. Astryx has no reasoning
 * component, and Markdown draws its own Text, so restyle through its
 * documented `components` seam.
 */
const THOUGHT_MARKDOWN: Partial<MarkdownComponents> = {
  paragraph: ({ children }) => (
    <Text size="sm" color="secondary" display="block" as="p">
      {children}
    </Text>
  ),
  heading: ({ children }) => (
    <Text size="sm" color="secondary" weight="semibold" display="block" as="p">
      {children}
    </Text>
  ),
};

// why: Lists and other blocks Markdown draws itself take no `components`; the thought's tokens quiet them too.
const THOUGHT_TEXT = {
  '--text-body-size': 'var(--text-supporting-size)',
  '--color-text-primary': 'var(--color-text-secondary)',
} as CSSProperties;

/**
 * A thought where it came in a reply, folded to one line that opens on the whole of it. It starts
 * folded, streaming too: the reply's words are what is read.
 */
function ThoughtLine({ text, streaming }: { text: string; streaming: boolean }) {
  const t = useLabels();
  const trigger = (
    <Text size="sm" color="secondary" maxLines={1}>
      {t('@theorem.transcript.thought', { text: text.trim().replace(/\s+/g, ' ') })}
    </Text>
  );
  return (
    <Collapsible trigger={trigger} defaultIsOpen={false}>
      <div style={THOUGHT_TEXT}>
        <StreamedMarkdown
          text={text}
          streaming={streaming}
          density="compact"
          components={THOUGHT_MARKDOWN}
        />
      </div>
    </Collapsible>
  );
}

function TraceList({ items, streaming }: { items: readonly TraceItem[]; streaming: boolean }) {
  const t = useLabels();
  const shows = useToolRowShows();
  const rows: ReactNode[] = [];
  let tools: ChatToolCallRow[] = [];
  const flush = () => {
    if (tools.length === 0) return;
    rows.push(<ToolCalls key={tools[0]?.key} calls={tools} />);
    tools = [];
  };
  for (const [i, item] of items.entries()) {
    if (item.kind === 'tool') {
      tools.push(toolCallItem(t, item.block.tool, shows));
      continue;
    }
    flush();
    rows.push(
      <div key={item.id} style={THOUGHT_TEXT}>
        <StreamedMarkdown
          text={item.text}
          streaming={streaming && i === items.length - 1}
          density="compact"
          components={THOUGHT_MARKDOWN}
        />
      </div>,
    );
  }
  flush();
  return <VStack gap={2}>{rows}</VStack>;
}

/** The gate a person decides. The page answers a page gate, so it has none. */
function personGate(tool: ToolBlock['tool']) {
  if (tool.state?.phase !== 'gate' || tool.state.gate.kind === 'page') return null;
  return tool.state.gate;
}

/** The answer on its way for this tool's gate, if the one being sent is this tool's. */
function answerSent(answering: AnsweringGate | null, tool: ToolBlock['tool']) {
  const ours = answering?.callId === tool.callId && answering?.operationId === tool.operationId;
  return ours ? answering.action : null;
}

function GateCard({
  block,
  handle,
  handlers,
  answering,
}: {
  block: ToolBlock;
  handle: string;
  handlers: BlockHandlers;
  answering: AnsweringGate | null;
}) {
  const { tool } = block;
  const shows = useToolRowShows();
  const gate = personGate(tool);
  if (!gate) return null;
  const answer = answerSent(answering, tool);
  if (gate.kind === 'auth') {
    const signIn: ChatSignIn = {
      state: 'asking',
      tool,
      gate,
      answering: answer === 'auth' || answer === 'deny' ? answer : null,
      authenticate: (secret) => handlers.authenticate(block, secret),
      decline: () => handlers.decide(block, 'deny'),
    };
    return (
      <SignInPart signIn={signIn}>
        <SignInAsk
          gate={gate}
          answering={signIn.answering}
          onAuthenticated={signIn.authenticate}
          onDecline={signIn.decline}
        />
      </SignInPart>
    );
  }
  return (
    <ApprovalCard
      gate={gate}
      toolName={tool.name}
      agent={handle}
      // why: Under `showToolData: false` the person approves the call by its request label alone.
      {...(shows.detail ? { input: tool.arguments } : {})}
      decided={answer === 'auth' ? null : answer}
      onDecision={(action) => handlers.decide(block, action)}
    />
  );
}

/** A sign-in as the app's `signIn` slot draws it: Theorem's own when left out, nothing for `null`. */
function SignInPart({ signIn, children }: { signIn: ChatSignIn; children: ReactNode }) {
  const slot = useContext(AppSlots).signIn;
  if (slot === undefined) return <>{children}</>;
  if (slot === null) return null;
  return <>{slot(signIn, children)}</>;
}

/** One line for each of `blocks`' calls that went on after the person signed in. */
function SignedInLines({ blocks }: { blocks: readonly TranscriptBlock[] }) {
  return blocks.map((block) =>
    block.kind === 'tool' && block.tool.signedIn ? (
      <SignInPart
        key={block.id}
        signIn={{ state: 'signed-in', tool: block.tool, signedIn: block.tool.signedIn }}
      >
        <SignedInLine service={block.tool.signedIn.service} />
      </SignInPart>
    ) : null,
  );
}

/** Whether a gated call waits on a sign-in, drawn under the reply's words, not above them. */
function asksSignIn(block: ToolBlock): boolean {
  return personGate(block.tool)?.kind === 'auth';
}

/** Live elapsed time while the turn streams; its final duration once it ends. */
/** Live: counted from the start. Stopped: the work its blocks record. */
function useTurnElapsed(
  streaming: boolean,
  startedAt?: number,
  workedMs?: number,
): number | undefined {
  const now = useSecondTicker(streaming && startedAt !== undefined);
  if (!streaming) return workedMs;
  return startedAt !== undefined ? now - startedAt : undefined;
}

/**
 * The turn's work status; with a trace, a Collapsible over its thinking and
 * tool calls, open while the turn runs so they can be followed, folded away
 * when it ends. invariant: a run's end folds only what the run opened; a trace
 * the person opened before a wake continued the turn stays open.
 */
function TurnStatus(props: {
  status: string;
  trace: readonly TraceItem[];
  hasTrace: boolean;
  streaming: boolean;
}) {
  const { status, streaming } = props;
  const drawStatus = useContext(AppSlots).status;
  const [traceOpen, setTraceOpen] = useState(streaming);
  const [wasStreaming, setWasStreaming] = useState(streaming);
  const [openBefore, setOpenBefore] = useState(false);
  if (wasStreaming !== streaming) {
    setWasStreaming(streaming);
    if (streaming) setOpenBefore(traceOpen);
    setTraceOpen(streaming || (traceOpen && openBefore));
  }
  if (!status) return null;
  const label = drawStatus ? (
    drawStatus({ words: status, streaming })
  ) : (
    <Text size="sm" color="secondary">
      {status}
    </Text>
  );
  if (!props.hasTrace) return label;
  return (
    <Collapsible trigger={label} isOpen={traceOpen} onOpenChange={setTraceOpen}>
      <TraceList items={props.trace} streaming={streaming} />
    </Collapsible>
  );
}

/** A row of sources as the app's `sources` slot draws it: Theorem's own when left out, nothing for `null`. */
function SourcesPart(props: {
  row: Extract<BodyRow, { kind: 'sources' }>;
  message: readonly TranscriptBlock[];
  streaming: boolean;
}) {
  const slot = useContext(AppSlots).sources;
  const standard = <Sources citations={props.row.citations} />;
  if (slot === undefined) return standard;
  if (slot === null) return null;
  const { citations, blocks } = props.row;
  return (
    <>{slot({ citations, blocks, message: props.message, streaming: props.streaming }, standard)}</>
  );
}

function BodyRowView({
  row,
  message,
  streaming,
  imageOutput,
}: {
  row: BodyRow;
  /** The reply's blocks, for the `sources` slot. */
  message: readonly TranscriptBlock[];
  streaming: boolean;
  imageOutput?: ImageOutput;
}) {
  if (row.kind === 'block') return <BodyBlock block={row.block} streaming={streaming} />;
  if (row.kind === 'tools') return <ToolRun blocks={row.blocks} />;
  if (row.kind === 'ask') return <AskRun block={row.block} asked={row.asked} />;
  if (row.kind === 'renderable') return <ClientRenderable block={row.block} />;
  if (row.kind === 'sources')
    return <SourcesPart row={row} message={message} streaming={streaming} />;
  if (imageOutput) return <GeneratedGallery files={row.blocks} ratio={imageOutput.ratio} />;
  return <MediaGallery files={row.blocks} />;
}

/** An image profile's placeholder until the turn's first image arrives. */
function PendingImage(props: {
  imageOutput?: ImageOutput;
  streaming: boolean;
  rows: readonly BodyRow[];
}) {
  if (!props.imageOutput || !props.streaming || props.rows.some((row) => row.kind === 'gallery'))
    return null;
  return <GeneratingImage ratio={props.imageOutput.ratio} />;
}

/** Whether a body row puts anything on screen: words that are still empty do not. */
function rowDraws(row: BodyRow): boolean {
  if (row.kind !== 'block') return true;
  const { block } = row;
  return !(block.kind === 'text' || block.kind === 'thought') || block.text.trim() !== '';
}

/**
 * Whether a reply shows its name yet. A reply that has stopped always does: its notice, time,
 * or the app's part under it belongs to a named message.
 */
function useNameShown(reply: {
  streaming: boolean;
  status: string;
  gated: boolean;
  rows: readonly BodyRow[];
  imageOutput?: ImageOutput;
}): boolean {
  const appears = useContext(NameTiming);
  if (appears === 'at-start' || !reply.streaming) return true;
  return (
    reply.status !== '' ||
    reply.gated ||
    reply.imageOutput !== undefined ||
    reply.rows.some(rowDraws)
  );
}

type AssistantTurnProps = {
  /** The answer on its way to one of the reply's gates. */
  answering?: AnsweringGate | null;
  blocks: TranscriptBlock[];
  handle: string;
  streaming: boolean;
  at: number;
  /** While live: when the reply started, its approval waits skipped. */
  startedAt?: number;
  /** Once stopped: how long it worked. */
  workedMs?: number;
  handlers: BlockHandlers;
  imageOutput?: ImageOutput;
  /** Why the turn failed, if it did. */
  error?: string;
  /** Why the turn stopped short, worded. */
  stopped?: string;
  /** What the reply used; shown when the transcript shows usage. */
  usage?: TurnUsage;
  /** Whether it is the transcript's last message. */
  isNewest?: boolean;
  bodyKindPlacement?: ComposeAssistantTurnOptions['bodyKindPlacement'];
  stepLayout?: StepLayout;
  /** The `host` values of the reply's blocks, for the slots. */
  host?: readonly JsonObject[];
};

// invariant: A message draws again only when what it is given reads differently, so typing and another message's tokens leave it be.
function samePropsOfTurn(a: object, b: object): boolean {
  return sameShape(a, b, 2);
}

const AssistantTurn = memo(function AssistantTurn(props: AssistantTurnProps) {
  const t = useLabels();
  const replySlot = useContext(ReplySlot);
  const { name: drawName, afterPart, clientRenderable } = useContext(AppSlots);
  const chrome = useChromeReveal(props.isNewest === true);
  const showUsage = useContext(ShowUsage);
  const showResumed = useContext(ShowResumedNotice);
  const resumed = showResumed ? resumedNotice(props.blocks) : undefined;
  const elapsedMs = useTurnElapsed(props.streaming, props.startedAt, props.workedMs);
  // why: Where the app draws the item, its row is about the item; without the slot, each call is all there is to see.
  const worked = clientRenderable
    ? withOneCallPerItem(props.blocks, props.streaming)
    : props.blocks;
  const { trace, gatedTools, body, hasTrace, hasSteps } = composeAssistantTurn(worked, {
    ...(props.bodyKindPlacement !== undefined
      ? { bodyKindPlacement: props.bodyKindPlacement }
      : {}),
    ...(props.stepLayout !== undefined ? { stepLayout: props.stepLayout } : {}),
  });
  const { shown } = useToolMedia();
  const rows = bodyRows(body, shown, clientRenderable !== undefined);
  const statusShown = useContext(ShowWorkStatus);
  const status = workStatusLabel(
    t,
    workStatus({
      streaming: props.streaming,
      hasSteps,
      elapsedMs,
      shown: statusShown,
      folds: hasTrace,
    }),
  );
  const copyText = assistantTurnCopyText(body.length > 0 ? body : props.blocks);
  const named = useNameShown({
    streaming: props.streaming,
    status,
    gated: gatedTools.length > 0,
    rows,
    imageOutput: props.imageOutput,
  });

  return (
    <ChatMessage
      sender="assistant"
      name={
        named
          ? (drawName?.({ handle: props.handle, streaming: props.streaming }) ?? props.handle)
          : undefined
      }
      {...chrome.handlers}
      metadata={
        props.streaming ? undefined : (
          <MessageChrome
            sender="assistant"
            blocks={props.blocks}
            host={props.host ?? []}
            at={props.at}
            copyText={copyText}
            error={props.error}
            stopped={props.stopped}
            resumed={resumed}
            usage={showUsage ? props.usage : undefined}
            revealed={chrome.revealed}
            pointedAt={chrome.pointedAt}
          />
        )
      }
    >
      <ReplyStreaming.Provider value={props.streaming}>
        <VStack gap={3} width="100%">
          <TurnStatus
            status={status}
            trace={trace}
            hasTrace={hasTrace}
            streaming={props.streaming}
          />
          <SignedInLines
            blocks={trace.flatMap((item) => (item.kind === 'tool' ? [item.block] : []))}
          />
          {gatedTools
            .filter((block) => !asksSignIn(block))
            .map((block) => (
              <GateCard
                key={block.id}
                block={block}
                handle={props.handle}
                handlers={props.handlers}
                answering={props.answering ?? null}
              />
            ))}
          {keyedByContent(rows, (row) => (row.kind === 'block' ? row.block.kind : row.kind)).map(
            ({ item: row, index: i, key }) => (
              // why: Not the block id: the committed turn re-mints ids, and a
              // remount would cut the text reveal short.
              <Fragment key={key}>
                <BodyRowView
                  row={row}
                  message={props.blocks}
                  streaming={props.streaming && i === rows.length - 1}
                  imageOutput={props.imageOutput}
                />
                <SignedInLines blocks={rowBlocks(row)} />
                {afterPart?.({
                  sender: 'assistant',
                  blocks: rowBlocks(row),
                  message: props.blocks,
                  streaming: props.streaming,
                })}
              </Fragment>
            ),
          )}
          {gatedTools.filter(asksSignIn).map((block) => (
            <GateCard
              key={block.id}
              block={block}
              handle={props.handle}
              handlers={props.handlers}
              answering={props.answering ?? null}
            />
          ))}
          <PendingImage imageOutput={props.imageOutput} streaming={props.streaming} rows={rows} />
          {replySlot?.({
            blocks: props.blocks,
            host: props.host ?? [],
            streaming: props.streaming,
          })}
        </VStack>
      </ReplyStreaming.Provider>
    </ChatMessage>
  );
}, samePropsOfTurn);

/** The notice of a reply that went on after its model call failed part-way, if it did. */
function resumedNotice(blocks: readonly TranscriptBlock[]): string | undefined {
  for (const block of blocks) if (block.kind === 'resumed') return block.message;
  return undefined;
}

const UserTurn = memo(function UserTurn(props: {
  blocks: TranscriptBlock[];
  /** The `host` values of the message's blocks, for the details slot. */
  host?: readonly JsonObject[];
  at: number;
  status?: ChatMessageStatus;
  /** Why its turn stopped short before any reply, worded. */
  stopped?: string;
  /** Why the turn failed before any reply. */
  error?: string;
  /** The host never took it: Not sent, with why. */
  notSent?: NotSentNotice;
  /** Whether it is the transcript's last message. */
  isNewest?: boolean;
}) {
  const t = useLabels();
  const reveal = useChromeReveal(props.isNewest === true, props.status);
  const copyText = props.blocks
    .map((block) => transcriptBlockCopyText(t, block))
    .filter(Boolean)
    .join('\n\n');
  const chrome = (
    <MessageChrome
      sender="user"
      blocks={props.blocks}
      host={props.host ?? []}
      at={props.at}
      copyText={copyText}
      status={props.status}
      stopped={props.stopped}
      error={props.error}
      {...(props.notSent ? { notSent: props.notSent } : {})}
      revealed={reveal.revealed}
      pointedAt={reveal.pointedAt}
    />
  );
  // why: Astryx: metadata goes on the last bubble, or on the message when the last
  // content is unbubbled (an attachment or voice note).
  const last = props.blocks.at(-1);
  const lastIsBubble = last?.kind === 'user-text';
  return (
    <ChatMessage sender="user" {...reveal.handlers} metadata={lastIsBubble ? undefined : chrome}>
      {userRows(props.blocks).map((row) => {
        const [first] = row;
        if (row.every(isSentPicture) && first !== undefined)
          return (
            <Fragment key={first.id}>
              <SentPictures blocks={row} />
              {row.map((block) => (
                <UserAfterPart key={block.id} block={block} message={props.blocks} />
              ))}
            </Fragment>
          );
        return row.map((block) => (
          <UserBlock
            key={block.id}
            block={block}
            message={props.blocks}
            metadata={block === last && lastIsBubble ? chrome : undefined}
          />
        ));
      })}
    </ChatMessage>
  );
}, samePropsOfTurn);

/** A sent message's blocks in rows: each run of sent pictures is one row; any other block, its own. */
function userRows(blocks: readonly TranscriptBlock[]): TranscriptBlock[][] {
  const rows: TranscriptBlock[][] = [];
  for (const block of blocks) {
    const last = rows.at(-1);
    if (last?.[0] !== undefined && isSentPicture(last[0]) && isSentPicture(block)) last.push(block);
    else rows.push([block]);
  }
  return rows;
}

/** When the latest call's end in a turn that is only such ends happened. */
function lastCallEnd(blocks: readonly TranscriptBlock[]): number | undefined {
  const last = blocks.at(-1);
  return last?.kind === 'tool-end' ? last.tool.endedAt : undefined;
}

/** Why a turn failed: its error block's message. */
function failureOf(group: TranscriptTurnGroup | undefined): string | undefined {
  return group?.blocks.findLast((block) => block.kind === 'error')?.message;
}

/** A reply that is nothing but its failure: the turn failed before the model answered. */
function isBareFailure(group: TranscriptTurnGroup | undefined): boolean {
  return group?.kind === 'assistant' && group.blocks.every((block) => block.kind === 'error');
}

const NO_BLOCKS: TranscriptBlock[] = [];

// why: A gate is answered by its block's place at the time of the answer; the callbacks are the latest given.
function useBlockHandlers(
  blocks: readonly TranscriptBlock[],
  onToolDecision: ChatTranscriptProps['onToolDecision'],
  onAuthenticated: ChatTranscriptProps['onAuthenticated'],
): BlockHandlers {
  const latest = useRef({ blocks, onToolDecision, onAuthenticated });
  latest.current = { blocks, onToolDecision, onAuthenticated };
  const indexOf = useCallback(
    (block: TranscriptBlock) => latest.current.blocks.findIndex((entry) => entry.id === block.id),
    [],
  );
  return useMemo(
    () => ({
      decide: (block, action) => latest.current.onToolDecision?.(indexOf(block), action),
      authenticate: (block, secret) => latest.current.onAuthenticated?.(indexOf(block), secret),
    }),
    [indexOf],
  );
}

/** Theorem transcript blocks rendered as Astryx chat messages. */
export function ChatTranscript<Host extends JsonObject = JsonObject>(
  props: ChatTranscriptProps<Host>,
) {
  // invariant: What the messages read from context keeps its identity while it says the same, so a draw of the transcript alone draws no message again.
  const slots = useStable<ChatTranscriptSlots<Host>>(props.slots ?? {}, 1);
  const failureKinds = useStable(props.toolFailureReasonKinds, 1);
  const reply = slots.reply;
  // why: The values are the app's, as its beforeSave wrote them; Theorem never reads them, so their type is the app's to name.
  const replySlot = useMemo(
    () => (reply ? (shown: ChatReply) => reply(shown as ChatReply<Host>) : undefined),
    [reply],
  );
  const details = slots.details;
  const detailsSlot = useMemo(
    () =>
      details
        ? (shown: ChatMessageDetails) => details(shown as ChatMessageDetails<Host>)
        : undefined,
    [details],
  );
  const keyOf = props.turnKeyOf;
  const turnKeyOf = useMemo(() => keyOf && ((host: JsonObject) => keyOf(host as Host)), [keyOf]);
  const dateOf = props.turnTimeOf;
  const turnTimeOf = useMemo(
    () => dateOf && ((host: JsonObject) => dateOf(host as Host)),
    [dateOf],
  );
  return (
    <TheoremLabelsProvider toolLabelCase={props.toolLabelCase}>
      <AppSlots.Provider value={slots}>
        <VoiceSlot.Provider value={slots.voice}>
          <ReplySlot.Provider value={replySlot}>
            <DetailsSlot.Provider value={detailsSlot}>
              <ShowUsage.Provider value={props.usage === true}>
                <RenderRef.Provider value={props.renderRef}>
                  <ShowToolData.Provider value={props.showToolData !== false}>
                    <ShowToolDurations.Provider value={props.showToolDurations !== false}>
                      <ToolFailureReasonKinds.Provider value={failureKinds}>
                        <ShowWorkStatus.Provider value={props.showWorkStatus !== false}>
                          <ShowResumedNotice.Provider value={props.showResumedNotice !== false}>
                            <NameTiming.Provider value={props.nameAppears ?? 'at-start'}>
                              <ChatTranscriptBody
                                {...props}
                                turnKeyOf={turnKeyOf}
                                turnTimeOf={turnTimeOf}
                              />
                            </NameTiming.Provider>
                          </ShowResumedNotice.Provider>
                        </ShowWorkStatus.Provider>
                      </ToolFailureReasonKinds.Provider>
                    </ShowToolDurations.Provider>
                  </ShowToolData.Provider>
                </RenderRef.Provider>
              </ShowUsage.Provider>
            </DetailsSlot.Provider>
          </ReplySlot.Provider>
        </VoiceSlot.Provider>
      </AppSlots.Provider>
    </TheoremLabelsProvider>
  );
}

function ChatTranscriptBody(props: Omit<ChatTranscriptProps, 'slots'>) {
  const listRef = useRef<HTMLDivElement>(null);
  useDisclosureMotion(listRef);
  const { rows, ended, asks } = useTranscriptRows(props, listRef);
  const notSentActions = useNotSentActions(props.onRetry, props.onEdit);

  return (
    <EndedCalls.Provider value={ended}>
      <AskState.Provider value={asks}>
        <NotSentActions.Provider value={notSentActions}>
          {props.earlier === 'loading' ? <LoadingEarlier /> : null}
          <ChatMessageList
            ref={listRef}
            isStreaming={props.streaming ?? false}
            emptyState={props.emptyState}
          >
            {rows}
          </ChatMessageList>
        </NotSentActions.Provider>
      </AskState.Provider>
    </EndedCalls.Provider>
  );
}

/**
 * The transcript's rows as the list draws them, from its blocks and the messages on their way,
 * with what the rows read beside them: the background calls that ended, and the cards asked.
 */
function useTranscriptRows(
  {
    blocks,
    handle,
    streaming = false,
    delivery,
    outgoing,
    pendingMessages,
    onToolDecision,
    answering = null,
    onAuthenticated,
    dividers,
    imageOutput,
    bodyKindPlacement,
    stepLayout,
    labels,
    clock,
    turnKeyOf,
    turnTimeOf,
    earlier = 'none',
    onLoadEarlier,
    loadEarlierWithin = 0,
    drawWithin,
  }: Omit<ChatTranscriptProps, 'slots'>,
  listRef: RefObject<HTMLDivElement | null>,
) {
  const groups = useMemo(
    () => groupTranscriptBlocks(blocks, dividers && new Set(Object.keys(dividers)), turnKeyOf),
    [blocks, dividers, turnKeyOf],
  );
  const own = useTurnClock(groups, streaming);
  const { timeOf, replyStart } = clock ?? own;
  const pendingPrompt = streaming ? pendingPromptOf(groups) : undefined;
  const handlers = useBlockHandlers(blocks, onToolDecision, onAuthenticated);
  const turn = { handle, handlers, imageOutput, bodyKindPlacement, stepLayout };

  const ended = useMemo(() => endedOperations(blocks), [blocks]);
  const asks = useAskState(groups, blocks, { outgoing, pendingMessages, labels });
  const turns = transcriptTurns({
    groups,
    streaming,
    delivery,
    answering,
    labels,
    dividers,
    turnTimeOf,
    clock: { timeOf, replyStart },
    turn,
    pendingPrompt,
  });

  const placed = withOutgoing(turns, outgoing);
  const far = useFarRows(
    listRef,
    placed.map((row) => String(row.key)),
    drawWithin,
  );
  // why: It runs after the far rows' hold, so the row it holds is seen where that hold left it.
  useEarlierPages(listRef, `${groups[0]?.key ?? ''}:${earlier}`, {
    earlier,
    onLoadEarlier,
    within: loadEarlierWithin,
  });
  const rows = far.size === 0 ? placed : placed.map((row) => farRoom(row, far));
  return { rows, ended, asks };
}

/** What {@link transcriptTurns} draws the transcript's turns from. */
type TranscriptTurnsArgs = Pick<
  ChatTranscriptProps,
  'delivery' | 'answering' | 'labels' | 'dividers' | 'turnTimeOf'
> & {
  groups: TranscriptTurnGroup[];
  streaming: boolean;
  clock: Pick<TurnClock, 'timeOf' | 'replyStart'>;
  turn: Pick<
    AssistantTurnProps,
    'handle' | 'handlers' | 'imageOutput' | 'bodyKindPlacement' | 'stepLayout'
  >;
  pendingPrompt: ReturnType<typeof pendingPromptOf>;
};

/** A row of the transcript, and when its message was said; a divider takes its turn's time. */
type TimedRow = { row: ReactElement; at: number | undefined };

/**
 * The host's transcript as rows: each turn, a divider before the turns that have one, and the
 * reply on its way to a prompt that has none yet.
 */
function transcriptTurns({
  groups,
  streaming,
  delivery,
  answering = null,
  labels,
  dividers,
  turnTimeOf,
  clock: { timeOf, replyStart },
  turn,
  pendingPrompt,
}: TranscriptTurnsArgs): TimedRow[] {
  const lastUser = groups.findLastIndex((group) => group.kind === 'user');

  const userTurn = (
    group: Extract<TranscriptTurnGroup, { kind: 'user' }>,
    index: number,
  ): TimedRow => {
    const next = groups[index + 1];
    const error = isBareFailure(next) ? failureOf(next) : undefined;
    const status = index === lastUser ? (delivery ?? undefined) : undefined;
    const at = hostTimes(group.host, turnTimeOf)[0] ?? promptTime(groups, index, timeOf);
    const row = (
      <UserTurn
        key={group.key}
        blocks={group.blocks}
        host={group.host}
        at={at}
        status={status}
        stopped={stopText(group.stop, group.blocks, labels)}
        error={error}
        isNewest={index === groups.length - 1}
      />
    );
    return { row, at };
  };

  const turnOf = (group: TranscriptTurnGroup, index: number): TimedRow[] => {
    // why: A card's answers show under the call that asked (`AskRun`), not as the person's bubble.
    if (group.kind === 'user') return answersOf(group.blocks) ? [] : [userTurn(group, index)];
    const prompt = groups[index - 1];
    // why: A failure before any reply shows on the person's message; answers have none, so it
    // keeps a turn of its own.
    if (isBareFailure(group) && prompt?.kind === 'user' && !answersOf(prompt.blocks)) return [];
    const { key, live, endedAt, ...timing } = assistantTurnTiming({
      groups,
      index,
      streaming,
      replyStart,
    });
    // why: A reply is dated when it last stopped: a reply that just finished reads "now". A
    // call's end with no reply after it is dated when the call ended.
    const at =
      hostTimes(group.host, turnTimeOf).at(-1) ??
      endedAt ??
      lastCallEnd(group.blocks) ??
      timeOf(key);
    const row = (
      <AssistantTurn
        key={key}
        {...turn}
        {...timing}
        answering={answering}
        blocks={group.blocks}
        streaming={live}
        at={at}
        error={failureOf(group)}
        stopped={stopText(group.stop, group.blocks, labels)}
        usage={group.usage}
        host={group.host}
        isNewest={index === groups.length - 1}
      />
    );
    return [{ row, at }];
  };

  const turns = groups.flatMap((group, index) => {
    const label = dividers?.[group.key];
    const rows = turnOf(group, index);
    if (label === undefined || rows.length === 0) return rows;
    const divider = (
      <ChatSystemMessage key={`divider:${group.key}`} variant="divider">
        {label}
      </ChatSystemMessage>
    );
    return [{ row: divider, at: rows[0]?.at }, ...rows];
  });
  // why: It sits in the same keyed list as the streamed reply, so the reply stays
  // one message; a remount would read to the layout as a new message.
  // It has no time of its own: it goes with its prompt.
  if (pendingPrompt) {
    turns.push({
      row: (
        <AssistantTurn
          key={promptReplyKey(pendingPrompt)}
          {...turn}
          blocks={NO_BLOCKS}
          streaming
          at={timeOf(pendingPrompt.key)}
          startedAt={replyStart(pendingPrompt) ?? timeOf(pendingPrompt.key)}
        />
      ),
      at: undefined,
    });
  }

  return turns;
}

/**
 * The cards the transcript asked ({@link AskState}): each card's answers by the call that asked,
 * from the person's messages, the answers the running reply took, and those on their way.
 */
function useAskState(
  groups: readonly TranscriptTurnGroup[],
  blocks: readonly TranscriptBlock[],
  {
    outgoing,
    pendingMessages,
    labels,
  }: Pick<ChatTranscriptProps, 'outgoing' | 'pendingMessages' | 'labels'>,
) {
  return useMemo(
    () => ({
      sent: askSentByCall(
        groups.flatMap((group) =>
          group.kind === 'user'
            ? [{ blocks: group.blocks, stopped: stopText(group.stop, group.blocks, labels) }]
            : // why: Answers the reply took while it ran are in its turn (`groupTranscriptBlocks`).
              takenAnswers(group.blocks).map((taken) => ({ blocks: taken })),
        ),
        outgoing,
        pendingMessages,
      ),
      open: askedIn(blocks)?.callId,
      labels,
    }),
    [groups, blocks, outgoing, pendingMessages, labels],
  );
}

/** What Retry and Edit on a Not sent message call; Retry is off without `onRetry`. */
function useNotSentActions(
  onRetry: ((id: string) => void) | undefined,
  onEdit: ((id: string) => void) | undefined,
) {
  return useMemo(
    () => ({ ...(onRetry ? { retry: onRetry } : {}), edit: (id: string) => onEdit?.(id) }),
    [onRetry, onEdit],
  );
}

/**
 * The transcript's rows with the messages the host does not have yet among them, each drawn once
 * it has blocks: sending, or Not sent with why. Each stays where it was sent, as in a messaging
 * app: after every row said at or before its send time (`at`), before the first said after it. A
 * row with no time of its own goes with the row before it.
 */
function withOutgoing(
  rows: readonly TimedRow[],
  outgoing: readonly OutgoingMessage[] = [],
): ReactElement[] {
  // why: Answers on their way show under the call that asked (`AskRun`), not as a bubble.
  const waiting = outgoing
    .filter((message) => message.blocks.length > 0 && !message.draft.answers)
    .sort((a, b) => a.at - b.at);
  if (waiting.length === 0) return rows.map(({ row }) => row);
  const placed: ReactElement[] = [];
  for (const { row, at } of rows) {
    let first = waiting[0];
    while (first && at !== undefined && first.at < at) {
      placed.push(outgoingRow(first));
      waiting.shift();
      first = waiting[0];
    }
    placed.push(row);
  }
  for (const message of waiting) placed.push(outgoingRow(message));
  return placed;
}

/** A message the host does not have yet, as its row. */
function outgoingRow(message: OutgoingMessage): ReactElement {
  return (
    <UserTurn
      key={`outgoing:${message.id}`}
      blocks={message.blocks}
      at={message.at}
      {...(message.status === 'sending'
        ? { status: 'sending' as const }
        : {
            notSent: {
              id: message.id,
              reason: message.failure.error,
              isEditable: isEditable(message),
            },
          })}
      isNewest
    />
  );
}

/** The row as drawn: itself, or, far from the view, empty room as tall as it last was. */
function farRoom(row: ReactElement, far: FarRows): ReactElement {
  const height = far.get(String(row.key));
  if (height === undefined) return row;
  // why: The list is a flex column that may be shorter than its rows; empty room would shrink.
  return <div key={row.key} data-theorem-far-row="" style={{ height, flex: 'none' }} />;
}

/** The line at the transcript's top while older messages load: the app's, or Theorem's. */
function LoadingEarlier() {
  const t = useLabels();
  const { loadingEarlier } = useContext(AppSlots);
  if (loadingEarlier) return loadingEarlier();
  return <ChatSystemMessage>{t('@theorem.transcript.loading_earlier')}</ChatSystemMessage>;
}
