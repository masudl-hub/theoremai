import { Badge } from '@astryxdesign/core/Badge';
import { Card } from '@astryxdesign/core/Card';
import type { ChatComposerStatus } from '@astryxdesign/core/Chat';
import { useCollapsible } from '@astryxdesign/core/Collapsible';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { IconButton } from '@astryxdesign/core/IconButton';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useId,
  useLayoutEffect,
  useState,
} from 'react';
import type { BackgroundJob, RunningTool } from '../client/transcript-groups.ts';
import { useSecondTicker } from '../hooks/use-second-ticker.ts';
import { ComposerFold, ComposerMorph } from './ComposerMorph.tsx';
import { Icons, noIcon, useTheoremIcons } from './icons.ts';
import { liveDuration, toolLabelText, toolNameLabel } from './labels.ts';
import { useLabels, useToolLabelCase } from './labels-provider.tsx';

/** The words of one of Theorem's pills, as `renderPillWords` is given them. */
export type ComposerPillWords =
  | {
      pill: 'working';
      words: string;
      /** What the reply is doing: the model thinks, a tool runs, or neither. A tool comes first. */
      doing: 'thinking' | 'tool' | 'other';
      /** How long the reply has run, in ms and in words; absent before its start is known. */
      elapsedMs?: number;
      duration?: string;
      /** The calls that run, oldest first: each tool's name, and its label as a chat row says it. */
      tools: readonly { callId: string; tool: string; label: string }[];
    }
  | {
      pill: 'background';
      words: string;
      /** The name of the tool the background call runs, as `BackgroundJob.tool` gives it. */
      tool: string;
    };

/** The words of a pill the app draws, and the pill's own label for screen readers. */
function pillWords(
  said: ComposerPillWords,
  render: ((said: ComposerPillWords) => ReactNode) | undefined,
) {
  if (!render) return { label: said.words };
  return {
    label: said.words,
    isLabelHidden: true,
    endContent: <span aria-hidden="true">{render(said)}</span>,
  };
}

/**
 * A pill the app puts in the pill row after Theorem's own, drawn as they are: its icon, its words,
 * and what a click does. One without `icon` has words only; one without `onSelect` only shows.
 */
export type ComposerPill = {
  id: string;
  label: string;
  icon?: ReactNode;
  onSelect?: () => void;
};

/** What waits to send: the count and label for the tray's header, and the content it folds. */
export type ComposerTray = { count: number; label: string; content: ReactNode };

/**
 * How the tray's chevron shows it open. `swap`: the `trayClosed` icon gives way to `trayOpen` at
 * once. `turn`: the `trayClosed` icon turns half round as the tray folds, on the fold's timing.
 */
export type ComposerTrayChevron = 'swap' | 'turn';

/** What the row composer draws; the bar works each piece out, so both layouts share it. */
export type ComposerRowParts = {
  /** The pill row: the working pill while a reply runs, then the background jobs, then `pills`. */
  isWorking: boolean;
  /** When the reply in progress started; the working pill counts from it. */
  workingSince?: number;
  /** The model is thinking right now. */
  thinking?: boolean;
  /** The tool calls the reply waits on, oldest first. */
  runningTools?: readonly RunningTool[];
  backgroundJobs: readonly BackgroundJob[];
  /** The app's own pills, after the background jobs. */
  pills?: readonly ComposerPill[];
  /** Draws the words of the working pill and of each background job's. */
  renderPillWords?: (said: ComposerPillWords) => ReactNode;
  onStop: () => void;
  /** Contextual hint, at the end of the pill row. */
  hint?: ReactNode;
  /** What waits to send, in the tray above the surface. */
  tray?: ComposerTray;
  /** How the tray's chevron shows it open; see `ChatComposerBarProps.trayChevron`. */
  trayChevron?: ComposerTrayChevron;
  attach?: ReactNode;
  /** The text field; `false` when the profile takes no text. */
  input: ReactNode;
  /** The field's root, measured to know when the text wraps. */
  editorRef: RefObject<HTMLDivElement | null>;
  /** The draft; when it empties the row comes back from the stacked layout. */
  draftText: string;
  controls?: ReactNode;
  record?: ReactNode;
  /** The send button, or the send menu while a reply runs. */
  action: ReactNode;
  /**
   * The card of questions the composer is while one waits: the question stands in `input`, on a
   * line of its own, with Back and the main button under it in place of the controls.
   */
  card?: { back: ReactNode; primary: ReactNode; step: string } | null;
  /** What the app draws while the person records (`renderVoice`): it fills the whole surface. */
  recorder?: ReactNode;
  status?: ChatComposerStatus;
  /** Clears the status, when it is the composer's own to clear. */
  dismissStatus?: () => void;
  /** Draws the status in place of Theorem's card. */
  renderStatus?: (status: ChatComposerStatus, dismiss: (() => void) | undefined) => ReactNode;
};

/**
 * A `--theorem-composer-*` property, or Theorem's value when the page sets none.
 * why: Inline styles beat Astryx's own, so every look the row has goes through one of these and
 * a builder sets it in CSS, on any element above the composer, or in their Astryx theme's
 * `localTokens`.
 */
const knob = (name: string, fallback: string) => `var(--theorem-composer-${name}, ${fallback})`;

const RADIUS = knob('radius', 'var(--radius-chat)');
const FILL = knob('fill', 'var(--color-background-popover)');
const SHADOW = knob('shadow', 'var(--shadow-low)');
const PADDING = knob('padding', 'var(--spacing-3)');
const GAP = knob('gap', 'var(--spacing-2)');
const INSET = knob('inset', '0px');

/** The room between the composer and the app's line under it (`footnote`). */
export const FOOTNOTE_STACK: CSSProperties = { gap: knob('footnote-gap', GAP) };

/**
 * One line of small text's height, whatever it holds.
 * why: The line never grows, so a count that arrives after the notice moves nothing; clip keeps a
 * focus ring's room, which hidden would cut. The room is the spacing step past a ring's reach (its
 * 2px width past its 3px offset), so a focused part on the line shows its whole ring; Chromium
 * drops a calc() here, so the room is a step and not the two tokens summed.
 */
export const FOOTNOTE_LINE: CSSProperties = {
  blockSize: knob('footnote-height', 'var(--spacing-5)'),
  minInlineSize: 0,
  overflow: 'clip',
  overflowClipMargin: 'var(--spacing-2)',
  whiteSpace: 'nowrap',
};
const TRAY_RADIUS = knob('tray-radius', RADIUS);
const TRAY_PADDING = knob('tray-padding', 'var(--spacing-3)');
const STATUS_FILL = knob('status-fill', FILL);
const STATUS_RADIUS = knob('status-radius', TRAY_RADIUS);
const STATUS_PADDING = knob('status-padding', TRAY_PADDING);
const TRAY_HEADER_HEIGHT = 'var(--size-element-sm)';
/** why: Half the folded height, so the folded tray is round at both ends. */
const TRAY_FOLDED_RADIUS = knob(
  'tray-folded-radius',
  `calc(${TRAY_PADDING} + ${TRAY_HEADER_HEIGHT} / 2)`,
);
const PILL_HEIGHT = knob('pill-height', 'var(--size-element-lg)');
const PILL_RADIUS = knob('pill-radius', 'var(--radius-full)');
const PILL_FILL = knob('pill-fill', FILL);
const PILL_SHADOW = knob('pill-shadow', SHADOW);
const PILL_ALIGN = knob('pill-align', 'center');
const PILL_SHADOW_ROOM = knob('pill-shadow-room', 'var(--spacing-3)');

/** The pill shape, kept whole when the row scrolls. */
const PILL: CSSProperties = {
  height: PILL_HEIGHT,
  flexShrink: 0,
  border: 'none',
  borderRadius: PILL_RADIUS,
  background: PILL_FILL,
  boxShadow: PILL_SHADOW,
  pointerEvents: 'auto',
  '--_button-radius': PILL_RADIUS,
} as CSSProperties;
/** why: The stop button sits in the pill's end with the same ring of space all round it. */
const WORKING_PILL: CSSProperties = {
  ...PILL,
  paddingInlineEnd: knob('pill-end-padding', `calc((${PILL_HEIGHT} - var(--size-element-sm)) / 2)`),
};
/**
 * why: The words keep one width whatever they say, once the page sets it, and every digit is as
 * wide as the next, so a second that passes or a tool that starts moves nothing beside them.
 */
const WORKING_WORDS: CSSProperties = {
  inlineSize: knob('pill-working-width', 'auto'),
  minInlineSize: 0,
  marginInlineEnd: knob('pill-stop-gap', 'var(--spacing-2)'),
  overflow: 'hidden',
  textOverflow: 'ellipsis',
  whiteSpace: 'nowrap',
  fontVariantNumeric: 'tabular-nums',
};
/** invariant: The pill row keeps one pill's height whatever it holds, so the composer never moves. */
const PILL_ROW: CSSProperties = { paddingInline: INSET, minHeight: PILL_HEIGHT };
/**
 * why: The pills sit where `pill-align` puts them, however many there are; once they outgrow the
 * row they scroll sideways from its start (`safe`), so none is out of reach.
 * why: A scroller clips what its children paint outside it, so it reaches past the row by the pill
 * shadow's room, above, below and at its start, and pads it back: the pills stay where they were and
 * their shadows round off whole. The end needs none: the mask fades it.
 * why: That room is not the row's, so it takes no clicks: only the pills do, and a wheel over them
 * still scrolls it.
 */
const PILLS: CSSProperties = {
  display: 'flex',
  justifyContent: `safe ${PILL_ALIGN}`,
  overflowX: 'auto',
  scrollbarWidth: 'none',
  pointerEvents: 'none',
  paddingBlock: PILL_SHADOW_ROOM,
  marginBlock: `calc(-1 * ${PILL_SHADOW_ROOM})`,
  paddingInlineStart: PILL_SHADOW_ROOM,
  marginInlineStart: `calc(-1 * ${PILL_SHADOW_ROOM})`,
  // why: Pills that scroll fade out at the end instead of being cut against the hint.
  maskImage: 'linear-gradient(to right, black calc(100% - var(--spacing-6)), transparent)',
};
/** The tray: a card of its own over the surface, a gap between them. */
/** why: The radius moves with the height, so the tray's ends stay round as it folds. */
const trayStyle = (open: boolean): CSSProperties => ({
  marginInline: INSET,
  border: 'none',
  borderRadius: open ? TRAY_RADIUS : TRAY_FOLDED_RADIUS,
  background: FILL,
  boxShadow: SHADOW,
  padding: TRAY_PADDING,
  transition: 'border-radius var(--duration-medium) var(--ease-standard)',
});
const TRAY_HEADER: CSSProperties = { cursor: 'pointer', minHeight: TRAY_HEADER_HEIGHT };
/** why: Folding animates the row's height to zero, so the tray closes in place. */
const trayBody = (open: boolean): CSSProperties => ({
  display: 'grid',
  gridTemplateRows: open ? '1fr' : '0fr',
  transition: 'grid-template-rows var(--duration-medium) var(--ease-standard)',
});
/**
 * why: The chevron turns on the fold's duration and ease, so a page that retimes the fold retimes
 * the turn with it.
 */
const trayChevronTurn = (open: boolean): CSSProperties => ({
  display: 'inline-flex',
  transform: open ? 'rotate(180deg)' : 'none',
  transition: 'transform var(--duration-medium) var(--ease-standard)',
});
const TRAY_BODY_INNER: CSSProperties = { overflow: 'hidden', minHeight: 0 };
const TRAY_CONTENT: CSSProperties = {
  paddingBlockStart: knob('tray-content-gap', 'var(--spacing-3)'),
};

/** A running tool's label as a chat row says it: its activity, else its name in the app's words. */
function useToolWords(): (tool: RunningTool) => string {
  const t = useLabels();
  const labelCase = useToolLabelCase();
  return (tool) =>
    tool.unlabelledTool === undefined
      ? toolLabelText(tool.label, labelCase)
      : toolNameLabel(t, tool.unlabelledTool, tool.label);
}

type WorkingPillWords = Extract<ComposerPillWords, { pill: 'working' }>;

/** Theorem's words for the working pill; `duration` is absent before the reply's start is known. */
function workingWords(
  t: ReturnType<typeof useLabels>,
  { doing, duration, tools }: Omit<WorkingPillWords, 'words'>,
): string {
  if (doing === 'thinking') {
    return duration === undefined
      ? t('@theorem.composer.pill.thinking')
      : t('@theorem.composer.pill.thinking_for', { duration });
  }
  if (doing === 'tool') {
    const tool = tools.at(-1)?.label ?? '';
    return duration === undefined
      ? t('@theorem.composer.pill.tool', { tool })
      : t('@theorem.composer.pill.tool_for', { duration, tool });
  }
  return duration === undefined
    ? t('@theorem.composer.pill.working')
    : t('@theorem.composer.pill.working_for', { duration });
}

/** What the working pill says now, and all an app needs to say it another way. */
function useWorkingWords({
  since,
  thinking,
  runningTools = [],
}: {
  since?: number;
  thinking?: boolean;
  runningTools?: readonly RunningTool[];
}): WorkingPillWords {
  const t = useLabels();
  const toolWords = useToolWords();
  const now = useSecondTicker(since !== undefined);
  const tools = runningTools.map((tool) => ({
    callId: tool.callId,
    tool: tool.tool,
    label: toolWords(tool),
  }));
  const idle = thinking ? 'thinking' : 'other';
  const doing = tools.length > 0 ? 'tool' : idle;
  const elapsedMs = since === undefined ? undefined : Math.max(0, now - since);
  const timing = elapsedMs === undefined ? {} : { elapsedMs, duration: liveDuration(t, elapsedMs) };
  const said = { pill: 'working', doing, tools, ...timing } as const;
  return { ...said, words: workingWords(t, said) };
}

/**
 * The working pill: what runs and for how long, and its stop button.
 * why: It counts from the chat's turn clock, the one the transcript's status line reads, so the
 * two agree and a wait on approval does not count.
 */
function WorkingPill({
  since,
  thinking,
  runningTools,
  renderPillWords,
  onStop,
}: {
  since?: number;
  thinking?: boolean;
  runningTools?: readonly RunningTool[];
  renderPillWords?: ComposerRowParts['renderPillWords'];
  onStop: () => void;
}) {
  const t = useLabels();
  const Working = useTheoremIcons().composerWorking;
  const said = useWorkingWords({ since, thinking, runningTools });
  const stop = t('@theorem.composer.pill.stop');
  return (
    <Token
      size="lg"
      className="theorem-composer-pill"
      data-pill="working"
      data-doing={said.doing}
      style={WORKING_PILL}
      label={said.words}
      isLabelHidden
      endContent={
        <>
          <span aria-hidden="true" className="theorem-composer-pill-words" style={WORKING_WORDS}>
            {renderPillWords ? renderPillWords(said) : said.words}
          </span>
          <IconButton
            label={stop}
            tooltip={stop}
            size="sm"
            variant="secondary"
            icon={<Icons.composerStop size={12} />}
            onClick={onStop}
          />
        </>
      }
      icon={Working === noIcon ? undefined : <Working aria-label={said.words} />}
    />
  );
}

/**
 * The pill row. The pills sit centred over the composer (see `pill-align`): the working pill leads
 * and the rest follow it, scrolling sideways once they outgrow the row.
 */
function PillRow(
  props: Pick<
    ComposerRowParts,
    | 'isWorking'
    | 'workingSince'
    | 'thinking'
    | 'runningTools'
    | 'backgroundJobs'
    | 'pills'
    | 'renderPillWords'
    | 'onStop'
    | 'hint'
  >,
) {
  const t = useLabels();
  const toolWords = useToolWords();
  const BackgroundJobGlyph = useTheoremIcons().composerBackgroundJob;
  const pills = [
    props.isWorking ? (
      <WorkingPill
        key="working"
        since={props.workingSince}
        thinking={props.thinking}
        runningTools={props.runningTools}
        renderPillWords={props.renderPillWords}
        onStop={props.onStop}
      />
    ) : null,
    ...props.backgroundJobs.map((job) => (
      <Token
        key={job.callId}
        size="lg"
        className="theorem-composer-pill"
        data-pill="background"
        data-tool={job.tool}
        style={PILL}
        {...pillWords(
          {
            pill: 'background',
            tool: job.tool,
            words: toolWords(job),
          },
          props.renderPillWords,
        )}
        description={t('@theorem.composer.pill.background')}
        icon={
          BackgroundJobGlyph === noIcon ? undefined : (
            <BackgroundJobGlyph aria-label={t('@theorem.composer.pill.background')} />
          )
        }
      />
    )),
    ...(props.pills ?? []).map((pill) => (
      <Token
        key={pill.id}
        size="lg"
        className="theorem-composer-pill"
        data-pill="app"
        style={PILL}
        label={pill.label}
        icon={pill.icon}
        onClick={pill.onSelect}
      />
    )),
  ].filter(Boolean);
  if (pills.length === 0 && !props.hint) return null;
  return (
    <HStack gap={2} vAlign="center" className="theorem-composer-pills" style={PILL_ROW}>
      <StackItem size="fill" style={PILLS}>
        <HStack gap={1} vAlign="center">
          {pills}
        </HStack>
      </StackItem>
      {props.hint}
    </HStack>
  );
}

/**
 * What waits to send, on a card of its own above the surface: a header with the count, then the
 * content, which folds away under the header.
 */
function RowTray({ tray, chevron }: { tray: ComposerTray; chevron: ComposerTrayChevron }) {
  const t = useLabels();
  const { isOpen, toggle } = useCollapsible({ isCollapsible: true });
  const contentId = useId();
  return (
    <Card
      elevation="none"
      className="theorem-composer-tray"
      data-open={isOpen}
      style={trayStyle(isOpen)}
    >
      <HStack
        gap={2}
        vAlign="center"
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        aria-controls={contentId}
        aria-label={t(
          isOpen ? '@theorem.composer.tray.collapse' : '@theorem.composer.tray.expand',
          {
            label: tray.label,
          },
        )}
        style={TRAY_HEADER}
        onClick={toggle}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== ' ') return;
          event.preventDefault();
          toggle();
        }}
      >
        <Badge variant="neutral" label={tray.count} />
        <StackItem size="fill">
          <Text size="sm" color="secondary">
            {tray.label}
          </Text>
        </StackItem>
        <TrayChevron isOpen={isOpen} chevron={chevron} />
      </HStack>
      <div id={contentId} style={trayBody(isOpen)} inert={!isOpen}>
        <div style={TRAY_BODY_INNER}>
          <div style={TRAY_CONTENT}>{tray.content}</div>
        </div>
      </div>
    </Card>
  );
}

/** The tray header's chevron: up while folded, down while open. */
function TrayChevron({ isOpen, chevron }: { isOpen: boolean; chevron: ComposerTrayChevron }) {
  if (chevron === 'swap') {
    const Chevron = isOpen ? Icons.trayOpen : Icons.trayClosed;
    return <Chevron size={16} aria-hidden />;
  }
  return (
    <span className="theorem-composer-tray-chevron" style={trayChevronTurn(isOpen)} aria-hidden>
      <Icons.trayClosed size={16} aria-hidden />
    </span>
  );
}

/**
 * Whether the field's text has wrapped past one line. Once it has, the row stays stacked until
 * the draft empties.
 * why: In the stacked layout the field is wider, so the same text may fit one line again; going
 * back then would flip the layout on every keystroke.
 */
function useWrapped(editorRef: RefObject<HTMLDivElement | null>, draftText: string): boolean {
  const [wrapped, setWrapped] = useState(false);
  const empty = draftText.trim() === '' && !draftText.includes('\n');
  if (empty && wrapped) setWrapped(false);
  useLayoutEffect(() => {
    const root = editorRef.current;
    if (!root || wrapped) return;
    const field = root.querySelector<HTMLElement>('[contenteditable]') ?? root;
    const measure = () => {
      const line = Number.parseFloat(getComputedStyle(field).lineHeight);
      if (Number.isFinite(line) && field.scrollHeight > line * 1.5) setWrapped(true);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(field);
    return () => observer.disconnect();
  }, [editorRef, wrapped]);
  return wrapped && !empty;
}

/** The field's slot: it shares the row, or takes a line of its own once the text wraps. */
function RowField({ input, stacked }: { input: ReactNode; stacked: boolean }) {
  if (!input) return null;
  return (
    <StackItem
      size="fill"
      crossAlignSelf="center"
      style={stacked ? { flexBasis: '100%' } : { width: 0 }}
    >
      {input}
    </StackItem>
  );
}

/** The surface: Astryx's composer body, its look from the knobs above. */
const ROW_SURFACE: CSSProperties = {
  border: 'none',
  borderRadius: RADIUS,
  background: FILL,
  boxShadow: SHADOW,
  // why: The padding is the content's, so the app's recorder reaches the surface's edges.
  padding: 0,
  // why: As in ChatComposer: buttons follow the shell's curve, so send and the send menu are round.
  '--_button-radius': `max(var(--radius-element), calc(${RADIUS} - ${PADDING}))`,
} as CSSProperties;
const ROW_CONTENT: CSSProperties = { padding: PADDING };

/**
 * The surface: attach, the field, then the controls, the mic, and send. As the card of
 * questions, the question takes the field's line and Back and the main button the controls'. While
 * the person records with the app's own recorder, that covers it all.
 */
function RowSurface(
  props: Pick<
    ComposerRowParts,
    'attach' | 'input' | 'controls' | 'record' | 'action' | 'card' | 'recorder'
  > & { stacked: boolean },
) {
  const { card } = props;
  const attach =
    props.attach && !card ? (
      <StackItem className="theorem-composer-attach">{props.attach}</StackItem>
    ) : null;
  return (
    <Card
      elevation="none"
      className="theorem-composer-surface"
      style={ROW_SURFACE}
      // why: The theme lays the card out on the composer's own surface by this mark.
      {...(card ? { 'data-theorem-ask': '' } : {})}
    >
      {/* invariant: One flex row that wraps; stacking only changes the field's width, so the layout reshapes in place. */}
      {/* why: The whole line eases as the composer grows into the card or the recorder, its buttons too. */}
      <ComposerMorph
        state={card ? card.step : 'compose'}
        cover={props.recorder}
        contentStyle={ROW_CONTENT}
      >
        {/* why: As the card, the question's line and the buttons' are two groups a theme spaces by `data-ask-lines`. */}
        <HStack gap={1} wrap="wrap" vAlign="end" {...(card ? { 'data-ask-lines': '' } : {})}>
          {props.stacked ? null : attach}
          <RowField input={props.input} stacked={props.stacked} />
          {props.stacked ? attach : null}
          <StackItem size={props.stacked ? 'fill' : 'static'}>
            {card ? (
              <HStack gap={1} vAlign="center" hAlign={card.back ? 'between' : 'end'}>
                {card.back}
                {card.primary}
              </HStack>
            ) : (
              <HStack gap={1} vAlign="center" hAlign="end">
                {props.controls}
                {props.record}
                {props.action}
              </HStack>
            )}
          </StackItem>
        </HStack>
      </ComposerMorph>
    </Card>
  );
}

/** A problem: a card over the surface, as the tray is, its glyph and words saying what kind. */
const STATUS: CSSProperties = {
  marginInline: INSET,
  border: 'none',
  borderRadius: STATUS_RADIUS,
  background: STATUS_FILL,
  boxShadow: SHADOW,
  padding: STATUS_PADDING,
};
const STATUS_ROLE = { error: 'alert', warning: 'status' } as const;

/**
 * The composer's problem, over the surface so the field stays where it is.
 * why: It sits in the stack above the surface as the tray does, and grows upward.
 */
function RowStatus({
  status,
  dismissStatus,
  renderStatus,
}: Pick<ComposerRowParts, 'status' | 'dismissStatus' | 'renderStatus'>) {
  if (!status) return null;
  if (renderStatus) return renderStatus(status, dismissStatus);
  const kind = status.type;
  return (
    <Card
      elevation="none"
      className="theorem-composer-status"
      data-status={kind}
      role={STATUS_ROLE[kind]}
      style={STATUS}
    >
      <HStack gap={2} vAlign="start">
        <Icon icon={kind} size="sm" color="inherit" />
        <StackItem size="fill">
          <Text size="sm">{status.message}</Text>
        </StackItem>
      </HStack>
    </Card>
  );
}

/**
 * Theorem's one-row composer: the field, then the controls, the mic, and send, on one line.
 * Text that wraps moves the field onto its own line above them, the stacked layout. Above
 * it, the pill row: the reply in progress (stop is on its pill), the background jobs, and the
 * app's own pills; then the tray, then the composer's problem.
 */
export function ChatComposerRow(props: ComposerRowParts) {
  const wrapped = useWrapped(props.editorRef, props.draftText);
  const stacked = wrapped || Boolean(props.card);
  return (
    <VStack gap={0} width="100%" className="theorem-composer-row" style={{ gap: GAP }}>
      <PillRow
        isWorking={props.isWorking}
        workingSince={props.workingSince}
        thinking={props.thinking}
        runningTools={props.runningTools}
        backgroundJobs={props.backgroundJobs}
        pills={props.pills}
        renderPillWords={props.renderPillWords}
        onStop={props.onStop}
        hint={props.hint}
      />
      <ComposerFold item={props.tray} gap={GAP} radius={TRAY_RADIUS}>
        {(tray) => <RowTray tray={tray} chevron={props.trayChevron ?? 'swap'} />}
      </ComposerFold>
      <RowStatus
        status={props.status}
        dismissStatus={props.dismissStatus}
        renderStatus={props.renderStatus}
      />
      <RowSurface
        stacked={stacked}
        card={props.card}
        recorder={props.recorder}
        attach={props.attach}
        input={props.input}
        controls={props.controls}
        record={props.record}
        action={props.action}
      />
    </VStack>
  );
}
