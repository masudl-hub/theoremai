import { Button } from '@astryxdesign/core/Button';
import {
  ChatComposer,
  ChatComposerDrawer,
  ChatComposerInput,
  type ChatComposerInputHandle,
  type ChatComposerStatus,
  type ChatComposerTrigger,
  ChatSendButton,
} from '@astryxdesign/core/Chat';
import { DropdownMenu } from '@astryxdesign/core/DropdownMenu';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Kbd } from '@astryxdesign/core/Kbd';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { Token } from '@astryxdesign/core/Token';
import { Tooltip as HoverTip } from '@astryxdesign/core/Tooltip';
import { isImeKeyEvent } from '@astryxdesign/core/utils';
import { VStack } from '@astryxdesign/core/VStack';
import {
  askUploadTakes,
  attachmentIssueText,
  type LabelOverrides,
  labelText,
} from '@theoremjs/agents';
import type { RefText, UserPart, UserRef } from '@theoremjs/agents/interface';
import {
  type AttachmentValidationIssue,
  type ComposerMenuAction,
  type ComposerPendingMessage,
  type ComposerProfileInterface,
  type ComposerRunPhase,
  composerPendingMoves,
  composerPendingPreview,
  effortSelectEnabled,
  interfaceEffortOptions,
  interfaceModelOptions,
  type LiveProfileInterface,
  modelSelectEnabled,
} from '@theoremjs/agents/interface';
import type { ChatHold, ClientFailure } from '@theoremjs/web/client';
import {
  COMPOSER_SHORTCUTS,
  type ComposerHint as ComposerHintData,
  composerActionState,
  composerDrawerSummary,
  composerHasPayload,
  composerShortcut,
  composerShowsEmptyAction,
  isEditable,
  resolveComposerHint,
} from '@theoremjs/web/client';
import {
  type ChangeEvent,
  type ComponentProps,
  type ComponentType,
  Fragment,
  type ReactNode,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { stageComposerFiles } from '../client/composer-attachments.ts';
import type { BackgroundJob, RunningTool } from '../client/transcript-groups.ts';
import type { InkWaveLevels } from '../components/InkWaveform.tsx';
import { useComposerVoice, type VoiceFailure } from '../components/use-composer-voice.ts';
import { useEditorSelection } from '../components/use-editor-selection.ts';
import {
  AnotherDeviceCaptureDialog,
  type AnotherDeviceCaptureOptions,
  isAnotherDeviceConnected,
  useAnotherDeviceCapture,
} from './AnotherDeviceCaptureDialog.tsx';
import { type ComposerAsk, useAskCard } from './AskComposer.tsx';
import {
  ChatComposerRow,
  type ComposerPill,
  type ComposerPillWords,
  type ComposerTray,
  type ComposerTrayChevron,
  FOOTNOTE_LINE,
  FOOTNOTE_STACK,
} from './ChatComposerRow.tsx';
import { ComposerControls, ComposerSelector } from './ComposerControls.tsx';
import { ComposerMorph } from './ComposerMorph.tsx';
import { useEditorRefs } from './composer-refs.tsx';
import { Icons, type TheoremIconGlyph } from './icons.ts';
import { composerDrawerLabel, type LabelText, type ToolLabelCase } from './labels.ts';
import { TheoremLabelsProvider, useLabels } from './labels-provider.tsx';
import { VoiceNote } from './VoiceNote.tsx';
import { videoPoster } from './video-poster.ts';

const NO_FOCUS_RING = { '--focus-outline-width': '0px' } as React.CSSProperties;
/** why: A hint stays one line; the pill row scrolls its pills instead. */
const NO_WRAP: React.CSSProperties = { whiteSpace: 'nowrap', flexShrink: 0 };

/** An option the profile declares: its allowed values, the one chosen, and how to choose another. */
export type OptionChoiceView = {
  value: string;
  description?: string;
};

export type OptionDeclView = {
  label?: string;
  choices: readonly OptionChoiceView[];
};

export type OptionChoices = {
  declared: Readonly<Record<string, OptionDeclView>>;
  values: Readonly<Record<string, string>>;
  onChange: (name: string, value: string) => void;
};

/** The composer's voice note, as `renderVoice` is given it: one being recorded, or one that waits to send. */
export type ComposerVoice =
  | {
      state: 'recording';
      /** When the recording started (`Date.now()`). */
      since: number;
      /** The microphone's level in `input`, 0 to 1, read each frame; `output` stays 0. */
      levelsRef: React.RefObject<InkWaveLevels>;
      /** Ends the recording; the note then waits to send. */
      onStop: () => void;
    }
  | {
      state: 'waiting';
      /** The address it plays from, until it is sent or removed. */
      src: string;
      /** The recording's type, such as `audio/webm`; left out when the file has none. */
      mimeType?: string;
      /** Takes the note out of the composer. */
      onRemove: () => void;
    };

/**
 * How the composer is laid out. `stacked` (default): Astryx's composer, the field above a row of
 * controls, with stop on the send button. `row`: the field and its buttons on one line, which
 * stacks once the text wraps; a pill row above it shows the reply in progress, with stop on its
 * pill, and the background jobs; while a reply runs the one button opens the send menu.
 */
export type ComposerLayout = 'stacked' | 'row';

/** A text field that takes what Astryx's `ChatComposerInput` takes. */
export type ComposerInputComponent = ComponentType<ComponentProps<typeof ChatComposerInput>>;

export type ChatComposerBarProps = {
  iface: ComposerProfileInterface;
  /**
   * The card of questions the conversation waits on. While there is one, the composer is the
   * card: the same surface, grown to it (`useAskCard`). The reply may still run beside it.
   */
  ask?: ComposerAsk;
  /** How a background pill's tool label is cased; see `ChatTranscriptProps.toolLabelCase`. */
  toolLabelCase?: ToolLabelCase;
  /** Default `stacked`. */
  layout?: ComposerLayout;
  /** The tool calls running in the background; the `row` layout shows each as a pill. */
  backgroundJobs?: readonly BackgroundJob[];
  /** The app's own pills; the `row` layout shows them after the background jobs. */
  pills?: readonly ComposerPill[];
  /**
   * Taking photos and videos on another device, such as a phone, for a profile that turns it on
   * (`inputs.attachments.anotherDevice`). Attach then offers it beside this device's files, and
   * each shot is staged as a picked file.
   */
  anotherDevice?: AnotherDeviceCaptureOptions;
  /**
   * How the `row` layout's tray chevron shows the tray open: `swap` (default) trades the
   * `trayClosed` icon for `trayOpen` at once; `turn` turns `trayClosed` half round as the tray
   * folds, on the fold's `--duration-medium` and `--ease-standard`.
   */
  trayChevron?: ComposerTrayChevron;
  /** When the reply in progress started, its approval waits skipped; the `row` layout's working pill counts from it. */
  workingSince?: number;
  /** The model is thinking right now; the `row` layout's working pill says so. */
  thinking?: boolean;
  /** The tool calls the reply waits on, oldest first; the `row` layout's working pill says one runs. */
  runningTools?: readonly RunningTool[];
  draftText: string;
  pendingFiles: readonly File[];
  pendingVoice: readonly File[];
  pendingMessages: readonly ComposerPendingMessage[];
  /** Files the last send refused, one per reason; worded with the profile's labels. */
  issues: readonly AttachmentValidationIssue[];
  phase: ComposerRunPhase;
  /**
   * The host's hold on sends (`ChatState.held`): send and Enter send nothing, the send menu only
   * stashes, the draft and files stay, and the hold's words show as the composer's status.
   */
  held?: ChatHold | null;
  /**
   * The `held` object whose words the person hid. While it is the one in `held`, the hold stays on
   * and says nothing, so the next problem shows: your `notice`, or files and a voice note the
   * composer could not take, with their `dismiss`. A new `held` object shows its words again.
   * Omit or `null` when none is hidden.
   */
  hiddenHold?: ChatHold | null;
  /**
   * Called when the person tries to send while `held` is set and there is something to send, with
   * Enter or the send button, which stays disabled. Omit to do nothing.
   */
  onHeldSubmit?: () => void;
  /**
   * The host's own status, such as a plan's limit about to be reached: shown as the composer's
   * status, and sends go on as before. A failure and a hold show ahead of it; files and a voice
   * note the composer could not take wait behind it, so clear it to show them. An `error` is drawn
   * as an alert, a `warning` as a status. Omit or `null` for none.
   */
  notice?: ChatComposerStatus | null;
  failure: ClientFailure | null;
  selectedModel?: string;
  selectedEffort?: string;
  placeholder?: string;
  /** Imperative handle for the editor (focus, insert). */
  inputRef?: React.Ref<ChatComposerInputHandle>;
  /** The text field; Astryx's `ChatComposerInput` when absent. */
  inputComponent?: ComposerInputComponent;
  /** The field's triggers, such as a list opened by a typed character. */
  triggers?: ChatComposerTrigger[];
  /** The draft's words and refs, while it holds a ref (`ChatState.draftParts`). */
  draftParts?: readonly UserPart[];
  /** Called after `onDraftTextChange` with the refs the field holds. Without it, none are kept. */
  onDraftPartsChange?: (parts: UserPart[] | undefined) => void;
  /** Writes a ref into the message's text; the ref's id when absent. */
  refText?: RefText;
  /** Draws a ref's chip; a badge of its text when absent. */
  renderRef?: (ref: UserRef) => ReactNode;
  onDraftTextChange: (text: string) => void;
  onFilesSelected: (files: File[]) => void;
  onAttachmentRemove: (index: number) => void;
  onVoiceStaged: (file: File) => void;
  onVoiceClear: () => void;
  onSubmit: () => void;
  onStop: () => void;
  onMenuAction: (action: ComposerMenuAction) => void;
  onGenerationChange?: (next: { modelId: string; effort?: string }) => void;
  /** Stands in for the model and effort selectors, for a bar whose choices are not one chat's. */
  generationSelect?: ReactNode;
  /** The profile's `inputs.options` with the value chosen for each; one selector per option, beside the model's. */
  optionChoices?: OptionChoices;
  onPendingMove: (id: string, direction: 'up' | 'down') => void;
  onPendingRemove: (id: string) => void;
  onPendingQueue: (id: string) => void;
  onPendingRestore: (id: string) => void;
  onPendingSendNow: (id: string) => void;
  /**
   * Stands in for the send button while the composer holds nothing to send, such as a button that
   * starts a call. Never replaces stop or the send menu. Omit to keep the send button.
   */
  emptyAction?: ReactNode;
  /**
   * Draws the composer's status: a send that failed (`error`), the host's hold or `notice`, or
   * files and a voice note it could not take (`warning`). Give the node its own `role`: `alert`
   * for an error, `status` for a warning. `dismiss` clears the files and the voice note the
   * composer could not take; the same problem shows again when it happens again. It is undefined
   * for a failure, a hold, your `notice`, and `issues`, which are yours to clear. Omit to keep
   * Theorem's: in `row`, a card over the surface; in `stacked`, Astryx's.
   */
  renderStatus?: (status: ChatComposerStatus, dismiss: (() => void) | undefined) => ReactNode;
  /**
   * Draws the words of the working pill and of each background job's, in the `row` layout. The
   * working pill also gives what the reply is doing, how long it has run, and each tool that runs
   * with its label, so the pill can show any of them. The pill keeps its words for screen
   * readers. Omit to keep Theorem's.
   */
  renderPillWords?: (said: ComposerPillWords) => ReactNode;
  /**
   * Draws the composer's voice note. While the person records, what it draws takes the composer's
   * place: in `row` the whole surface, in `stacked` the field and the record button. It must hold
   * the control that calls `onStop`: Theorem draws none beside it, and puts the focus on its first
   * button. A note that waits to send is drawn in the tray, with the control that calls `onRemove`.
   * Omit to keep Theorem's: the record button turns to stop, and a small waveform waits.
   */
  renderVoice?: (voice: ComposerVoice) => ReactNode;
  /**
   * The line under the composer, the app's own: a notice such as `@theorem.composer.ai_notice`,
   * a count, or both side by side. It is one line, at the composer's start, always the same height
   * (`--theorem-composer-footnote-height`), so what it holds never moves the composer; give text
   * `maxLines={1}` so a narrow composer cuts it. Omit for no line.
   */
  footnote?: ReactNode;
};

/** A Live call's text line: it is sent as typed, so there is nothing to attach, queue, or stop. */
export type LiveComposerBarProps = Omit<
  Pick<
    ChatComposerBarProps,
    | 'draftText'
    | 'placeholder'
    | 'inputRef'
    | 'inputComponent'
    | 'triggers'
    | 'draftParts'
    | 'onDraftPartsChange'
    | 'refText'
    | 'renderRef'
    | 'onDraftTextChange'
    | 'onSubmit'
    | 'emptyAction'
    | 'footnote'
  >,
  'onSubmit'
> & {
  /** The typed line. The button reads the field, so this is the text, not the click. */
  onSubmit: (text: string) => void;
  /** The live profile, when the host has one. The placeholder uses its handle. */
  iface?: LiveProfileInterface;
  /** Profile handle, when the host has no interface object. Wins over `iface`. */
  handle?: string;
  /** Off while no call is connected. */
  isDisabled: boolean;
};

const isImage = (file: File) => file.type.startsWith('image/');
const isVideo = (file: File) => file.type.startsWith('video/');
/** A picture or a video: drawn as a tile with its picture, a video's its first frame. */
const isTile = (file: File) => isImage(file) || isVideo(file);
const anyFile = () => true;

/**
 * Object URLs for the files `keep` (a module-level predicate) accepts, revoked when the files change.
 * why: Each URL is made in the effect that revokes it, so a remount (strict mode, a moved subtree)
 * makes fresh ones instead of keeping revoked ones; until the effect runs the files have none.
 */
function useObjectUrls(
  files: readonly File[],
  keep: (file: File) => boolean,
): (string | undefined)[] {
  const [made, setMade] = useState<{ files: readonly File[]; urls: (string | undefined)[] }>();
  useEffect(() => {
    const urls = files.map((file) => (keep(file) ? URL.createObjectURL(file) : undefined));
    setMade({ files, urls });
    return () => {
      for (const url of urls) if (url) URL.revokeObjectURL(url);
    };
  }, [files, keep]);
  return made?.files === files ? made.urls : [];
}

/**
 * Each video's first frame (`videoPoster`), read once the files change, revoked when they change
 * again; undefined for a file that is not a video, until its frame is read, or when it cannot be.
 */
function useVideoPosters(files: readonly File[]): (string | undefined)[] {
  const [made, setMade] = useState<{ files: readonly File[]; urls: (string | undefined)[] }>();
  useEffect(() => {
    // why: With no video there is no frame to read, so the composer draws once, not again later.
    if (!files.some(isVideo)) return;
    let isCurrent = true;
    const urls: (string | undefined)[] = files.map(() => undefined);
    void Promise.all(
      files.map(async (file, index) => {
        if (!isVideo(file)) return;
        const poster = await videoPoster(file);
        if (poster === null) return;
        if (!isCurrent) return URL.revokeObjectURL(poster);
        urls[index] = poster;
      }),
    ).then(() => {
      if (isCurrent) setMade({ files, urls });
    });
    return () => {
      isCurrent = false;
      for (const url of urls) if (url) URL.revokeObjectURL(url);
    };
  }, [files]);
  return made?.files === files ? made.urls : [];
}

/** Each way to send, by the same icon in the send menu and on a waiting message. */
const SEND_ICON: Record<ComposerMenuAction, TheoremIconGlyph> = {
  queue: Icons.queue,
  steer: Icons.steer,
  send_now: Icons.sendNow,
  stash: Icons.stash,
};

type PendingRowProps = {
  message: ComposerPendingMessage;
  moves: { up: boolean; down: boolean };
  onMove: ChatComposerBarProps['onPendingMove'];
  onRemove: ChatComposerBarProps['onPendingRemove'];
  onQueue: ChatComposerBarProps['onPendingQueue'];
  onRestore: ChatComposerBarProps['onPendingRestore'];
  onSendNow: ChatComposerBarProps['onPendingSendNow'];
};

function PendingRow(props: PendingRowProps) {
  const { message } = props;
  const t = useLabels();
  // why: The host saved the message, so the page has no action left on it.
  const state = message.saved ? 'saved' : message.kind;
  const Kind = message.saved ? Icons.send : SEND_ICON[message.kind];
  return (
    <HStack gap={1} align="center" width="100%">
      <HoverTip content={t(`@theorem.composer.pending.${state}.description`)}>
        <Token
          label={t(`@theorem.composer.pending.${state}`)}
          isLabelHidden
          color={message.kind === 'steer' ? 'blue' : 'default'}
          icon={<Kind size={14} />}
        />
      </HoverTip>
      {/* why: A zero basis keeps the text out of the row's width, so it truncates before the actions instead of widening the drawer. */}
      <StackItem size="fill" style={{ width: 0 }}>
        <Text size="sm" maxLines={1} hasTruncateTooltip>
          {composerPendingPreview(message)}
        </Text>
      </StackItem>
      {message.saved ? null : <PendingActions {...props} />}
    </HStack>
  );
}

/** A waiting message's actions. A message the host saved has none. */
function PendingActions(props: PendingRowProps) {
  const { message } = props;
  const t = useLabels();
  const icon = (Glyph: TheoremIconGlyph) => <Glyph size={14} />;
  const edit = t('@theorem.composer.pending.edit');
  const queue = t('@theorem.composer.pending.queue_action');
  const sendNow = t('@theorem.composer.pending.send_now');
  const moveUp = t('@theorem.composer.pending.move_up');
  const moveDown = t('@theorem.composer.pending.move_down');
  const remove = t('@theorem.composer.pending.remove');
  return (
    <HStack gap={0.5}>
      <IconButton
        label={edit}
        tooltip={edit}
        size="sm"
        variant="ghost"
        icon={icon(Icons.edit)}
        onClick={() => props.onRestore(message.id)}
      />
      {message.kind === 'stash' ? (
        <IconButton
          label={queue}
          tooltip={queue}
          size="sm"
          variant="ghost"
          icon={icon(Icons.queueStashed)}
          onClick={() => props.onQueue(message.id)}
        />
      ) : null}
      <IconButton
        label={sendNow}
        tooltip={sendNow}
        size="sm"
        variant="ghost"
        icon={icon(Icons.send)}
        onClick={() => props.onSendNow(message.id)}
      />
      {props.moves.up ? (
        <IconButton
          label={moveUp}
          tooltip={moveUp}
          size="sm"
          variant="ghost"
          icon={icon(Icons.moveUp)}
          onClick={() => props.onMove(message.id, 'up')}
        />
      ) : null}
      {props.moves.down ? (
        <IconButton
          label={moveDown}
          tooltip={moveDown}
          size="sm"
          variant="ghost"
          icon={icon(Icons.moveDown)}
          onClick={() => props.onMove(message.id, 'down')}
        />
      ) : null}
      <IconButton
        label={remove}
        tooltip={remove}
        size="sm"
        variant="ghost"
        icon={icon(Icons.remove)}
        onClick={() => props.onRemove(message.id)}
      />
    </HStack>
  );
}

type ModelOption = ReturnType<typeof interfaceModelOptions>[number];
type EffortOption = ReturnType<typeof interfaceEffortOptions>[number];

/** The model and effort choices this profile offers; efforts only for a chosen model. */
export function generationOptions(iface: ComposerProfileInterface, selectedModel?: string) {
  const models = modelSelectEnabled(iface) ? interfaceModelOptions(iface) : [];
  const efforts =
    selectedModel && effortSelectEnabled(iface, selectedModel)
      ? interfaceEffortOptions(iface, selectedModel)
      : [];
  return { models, efforts };
}

function ModelSelector(props: {
  label: string;
  models: readonly ModelOption[];
  value?: string;
  isDisabled: boolean;
  onChange: (modelId: string) => void;
}) {
  if (props.models.length === 0) return null;
  return (
    <ComposerSelector
      label={props.label}
      isLabelHidden
      size="sm"
      variant="ghost"
      startIcon={<Icons.model size={14} />}
      placement="above"
      isDisabled={props.isDisabled}
      value={props.value ?? ''}
      options={props.models.map((m) => ({
        value: m.id,
        label: m.id,
        description: m.label !== m.id ? m.label : undefined,
      }))}
      onChange={props.onChange}
    />
  );
}

function EffortSelector(props: {
  label: string;
  efforts: readonly EffortOption[];
  value?: string;
  isDisabled: boolean;
  onChange: (effort: string) => void;
}) {
  if (props.efforts.length === 0) return null;
  return (
    <ComposerSelector
      label={props.label}
      isLabelHidden
      size="sm"
      variant="ghost"
      startIcon={<Icons.effort size={14} />}
      placement="above"
      isDisabled={props.isDisabled}
      value={props.value ?? ''}
      options={props.efforts.map((e) => ({ value: e.alias, label: e.alias, description: e.level }))}
      onChange={props.onChange}
    />
  );
}

function OptionSelectors(props: { choices?: OptionChoices; isDisabled: boolean }) {
  if (!props.choices) return null;
  const { declared, values, onChange } = props.choices;
  return Object.entries(declared).map(([name, decl]) => {
    // why: Group title belongs in the open menu (section heading), not beside the
    // closed trigger — same chrome as Model/Effort. Descriptions stay Astryx
    // secondary + one-line ellipsis; wrap would blow the composer dropdown open.
    const title = decl.label?.trim() || name;
    const choices = decl.choices.map((choice) => ({
      value: choice.value,
      label: choice.value,
      description: choice.description,
    }));
    return (
      <ComposerSelector
        key={name}
        label={title}
        isLabelHidden
        size="sm"
        variant="ghost"
        startIcon={<Icons.options size={14} />}
        placement="above"
        isDisabled={props.isDisabled}
        value={values[name] ?? ''}
        options={[{ type: 'section', title, options: choices }]}
        onChange={(value) => onChange(name, value)}
      />
    );
  });
}

function GenerationSelect(props: {
  iface: ComposerProfileInterface;
  optionChoices?: OptionChoices;
  selectedModel?: string;
  selectedEffort?: string;
  isDisabled: boolean;
  onChange: ChatComposerBarProps['onGenerationChange'];
  control?: ReactNode;
}) {
  const { models, efforts } = generationOptions(props.iface, props.selectedModel);
  const optionCount = Object.keys(props.optionChoices?.declared ?? {}).length;
  // invariant: What the controls show; when it changes they unfold and measure again.
  const fit = JSON.stringify([
    props.control
      ? null
      : [models.length, efforts.length, props.selectedModel, props.selectedEffort],
    props.optionChoices?.values,
    optionCount,
  ]);
  if (props.control)
    return (
      <ComposerControls fit={fit}>
        {props.control}
        <OptionSelectors choices={props.optionChoices} isDisabled={props.isDisabled} />
      </ComposerControls>
    );
  if (models.length + efforts.length + optionCount === 0) return null;
  return (
    <ComposerControls fit={fit}>
      <ModelSelector
        label={labelText('composer.model', {}, props.iface.labels)}
        models={models}
        value={props.selectedModel}
        isDisabled={props.isDisabled}
        onChange={(modelId) => props.onChange?.({ modelId })}
      />
      <EffortSelector
        label={labelText('composer.effort', {}, props.iface.labels)}
        efforts={efforts}
        value={props.selectedEffort}
        isDisabled={props.isDisabled}
        onChange={(effort) => {
          if (props.selectedModel) props.onChange?.({ modelId: props.selectedModel, effort });
        }}
      />
      <OptionSelectors choices={props.optionChoices} isDisabled={props.isDisabled} />
    </ComposerControls>
  );
}

function composerStatus(args: {
  failure: ClientFailure | null;
  held: ChatHold | null;
  notice: ChatComposerStatus | null;
  issues: readonly AttachmentValidationIssue[];
  voiceFailure: VoiceFailure | null;
  labels: LabelOverrides;
}): ChatComposerStatus | undefined {
  if (args.failure) return { type: 'error', message: args.failure.error };
  // why: A hold says why nothing can send, so it shows before what a send would have refused.
  if (args.held) return { type: 'warning', message: args.held.message };
  // why: The host's notice is its own to clear; it sits behind a failure and a hold, which stop
  // sends, and ahead of what one send refused.
  if (args.notice) return args.notice;
  const warning = [
    ...args.issues.map((issue) => attachmentIssueText(issue, args.labels)),
    args.voiceFailure?.error,
  ]
    .filter(Boolean)
    .join(' ');
  return warning ? { type: 'warning', message: warning } : undefined;
}

type StagedFile = { file: File; index: number; preview?: string };

/** Pending messages, then two uniform rows: 64px tiles (images, videos, voice notes), then file tokens. */
function PendingDrawerContent(props: {
  messages: readonly ComposerPendingMessage[];
  tileFiles: readonly StagedFile[];
  otherFiles: readonly StagedFile[];
  voiceFiles: readonly File[];
  voiceUrls: readonly (string | undefined)[];
  pendingActions: Omit<Parameters<typeof PendingRow>[0], 'message' | 'moves'>;
  onAttachmentRemove: (index: number) => void;
  onVoiceRemove: () => void;
  renderVoice: ChatComposerBarProps['renderVoice'];
}) {
  return (
    <VStack gap={2} width="100%">
      {props.messages.map((message) => (
        <PendingRow
          key={message.id}
          message={message}
          moves={composerPendingMoves(props.messages, message.id)}
          {...props.pendingActions}
        />
      ))}
      {props.tileFiles.length + props.voiceFiles.length > 0 ? (
        <HStack gap={2} wrap="wrap" vAlign="center">
          {props.tileFiles.map(({ file, index, preview }) => (
            <Thumbnail
              key={`${file.name}:${String(index)}`}
              src={preview}
              alt={file.name}
              label={file.name}
              onRemove={() => props.onAttachmentRemove(index)}
            />
          ))}
          {props.voiceFiles.map((file, index) => {
            const src = props.voiceUrls[index];
            // why: An empty src makes the browser fetch the page again; a note draws once it has its URL.
            if (src === undefined) return null;
            const note = {
              src,
              mimeType: file.type || undefined,
              onRemove: props.onVoiceRemove,
            };
            const key = `voice:${file.name}`;
            return props.renderVoice ? (
              <Fragment key={key}>{props.renderVoice({ state: 'waiting', ...note })}</Fragment>
            ) : (
              <VoiceNote key={key} {...note} />
            );
          })}
        </HStack>
      ) : null}
      {props.otherFiles.length > 0 ? (
        <HStack gap={2} wrap="wrap">
          {props.otherFiles.map(({ file, index }) => (
            <Token
              key={`${file.name}:${String(index)}`}
              label={file.name}
              onRemove={() => props.onAttachmentRemove(index)}
            />
          ))}
        </HStack>
      ) : null}
    </VStack>
  );
}

/**
 * A hidden file input behind the paperclip button. With `anotherDevice`, the paperclip opens a
 * menu: this device's files, or another device's camera.
 */
function AttachFilesButton({
  accept,
  size,
  onFiles,
  anotherDevice,
}: {
  accept?: string;
  /** `md` in the row, where attach sits beside send and the mic. */
  size: 'sm' | 'md';
  onFiles: (files: File[]) => void;
  /** The menu item for another device: its words, and what choosing it does. */
  anotherDevice?: { label: string; onSelect: () => void };
}) {
  const t = useLabels();
  const label = t('@theorem.composer.attach');
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  function handleChange(event: ChangeEvent<HTMLInputElement>) {
    const input = event.currentTarget;
    const incoming = input.files ? [...input.files] : [];
    input.value = '';
    if (incoming.length > 0) onFiles(incoming);
  }
  const pick = () => fileInputRef.current?.click();
  const paperclip = <Icons.attach size={16} />;
  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        multiple
        hidden
        accept={accept}
        onChange={handleChange}
      />
      {anotherDevice ? (
        <DropdownMenu
          renderTrigger={(trigger) => (
            <IconButton {...trigger} label={label} size={size} variant="ghost" icon={paperclip} />
          )}
          placement="above"
          alignment="start"
          items={[
            {
              id: 'this_device',
              label: t('@theorem.composer.attach.this_device'),
              icon: <Icons.attachThisDevice size={16} />,
              onClick: pick,
            },
            {
              id: 'another_device',
              label: anotherDevice.label,
              icon: <Icons.anotherDevice size={16} />,
              onClick: anotherDevice.onSelect,
            },
          ]}
        />
      ) : (
        <IconButton
          label={label}
          tooltip={label}
          size={size}
          variant="ghost"
          icon={paperclip}
          onClick={pick}
        />
      )}
    </>
  );
}

/**
 * The composer's session with another device: the attach menu's item, the dialog, and the pill
 * that names a connected device. Absent unless the profile turns it on and the page carries it.
 */
function useAnotherDeviceParts(props: ChatComposerBarProps, stageFiles: (files: File[]) => void) {
  const t = useLabels();
  const options = props.iface.inputs.attachments?.anotherDevice ? props.anotherDevice : undefined;
  const capture = useAnotherDeviceCapture(options?.host, (file) => stageFiles([file]));
  const [isOpen, setIsOpen] = useState(false);
  if (!options) return { item: undefined, dialog: null, pills: [] };
  const view = capture.view;
  const open = () => {
    // why: A session still running, or one connected, is shown as it stands; else a new code.
    if (view === null || view.phase === 'ended' || view.phase === 'failed') capture.start();
    setIsOpen(true);
  };
  const connected = isAnotherDeviceConnected(view)
    ? t('@theorem.composer.attach.another_device.connected', { device: view.device })
    : null;
  const pill: ComposerPill | null = connected
    ? {
        id: 'another-device',
        label: connected,
        icon: <Icons.anotherDevice size={14} />,
        onSelect: open,
      }
    : null;
  return {
    item: { label: connected ?? t('@theorem.composer.attach.another_device'), onSelect: open },
    dialog: (
      <AnotherDeviceCaptureDialog
        isOpen={isOpen}
        onClose={() => setIsOpen(false)}
        capture={capture}
        options={options}
      />
    ),
    pills: pill ? [pill] : [],
  };
}

/** What a send-menu item says it does; while a step waits, queue and send now are about the step. */
function menuDescriptionKey(action: ComposerMenuAction, phase: ComposerRunPhase) {
  if (phase === 'gated' && (action === 'queue' || action === 'send_now'))
    return `@theorem.composer.menu.${action}.gated.description` as const;
  return `@theorem.composer.menu.${action}.description` as const;
}

function SendMenu({
  actions,
  phase,
  onAction,
  trigger = 'more',
}: {
  actions: readonly ComposerMenuAction[];
  phase: ComposerRunPhase;
  onAction: (action: ComposerMenuAction) => void;
  /** `more`: a quiet button beside send. `send`: the composer's one button, in send's place. */
  trigger?: 'more' | 'send';
}) {
  const t = useLabels();
  if (actions.length === 0) return null;
  return (
    <DropdownMenu
      button={
        trigger === 'send'
          ? {
              label: t('@theorem.composer.send_menu'),
              isIconOnly: true,
              icon: <Icons.queue size={16} />,
              variant: 'primary',
            }
          : {
              label: t('@theorem.composer.send_options'),
              isIconOnly: true,
              icon: <Icons.sendOptions size={16} />,
              variant: 'ghost',
            }
      }
      hasChevron={false}
      placement="above"
      alignment="end"
      items={actions.map((action) => {
        const Glyph = SEND_ICON[action];
        return {
          id: action,
          label: t(`@theorem.composer.menu.${action}`),
          description: t(menuDescriptionKey(action, phase)),
          icon: <Glyph size={16} />,
          endContent: <ShortcutKeys keys={COMPOSER_SHORTCUTS[action]} />,
          onClick: () => onAction(action),
        };
      })}
    />
  );
}

function RecordButton({
  recording,
  onToggle,
  buttonRef,
}: {
  recording: boolean;
  onToggle: () => void;
  buttonRef: React.Ref<HTMLButtonElement>;
}) {
  const t = useLabels();
  const label = t(recording ? '@theorem.composer.stop_recording' : '@theorem.composer.record');
  return (
    <IconButton
      ref={buttonRef}
      label={label}
      tooltip={label}
      size="md"
      variant={recording ? 'destructive' : 'ghost'}
      icon={recording ? <Icons.recording size={16} /> : <Icons.record size={16} />}
      onClick={onToggle}
    />
  );
}

/**
 * A shortcut, worded and named as Astryx's Kbd does it, drawn with the ghost look: no key fill
 * and no key edge, in secondary text.
 * why: Kbd paints its keys from these tokens, so setting them here restyles only these keys.
 */
const GHOST_KEYS: React.CSSProperties = {
  '--color-neutral': 'transparent',
  '--color-border-emphasized': 'transparent',
  '--color-text-primary': 'var(--color-text-secondary)',
} as React.CSSProperties;

function ShortcutKeys({ keys }: { keys: string }) {
  return <Kbd keys={keys} className="theorem-composer-shortcut" style={GHOST_KEYS} />;
}

/** Astryx's slot for contextual info (header, right side). */
function ComposerHint({ hint, onAction }: { hint: ComposerHintData; onAction: () => void }) {
  const t = useLabels();
  return (
    <HStack gap={2} vAlign="center" style={NO_WRAP}>
      <Text size="sm" color="secondary">
        {t(`@theorem.composer.hint.${hint.id}.message`)}
      </Text>
      <Button
        label={t(`@theorem.composer.hint.${hint.id}.action`)}
        size="sm"
        variant="ghost"
        onClick={onAction}
      />
      <ShortcutKeys keys={hint.shortcut} />
    </HStack>
  );
}

/**
 * Staged files split into tiles (pictures, and videos by their first frame) and file tokens, with
 * object URLs for previews and voice notes.
 */
function useStagedFiles(pendingFiles: readonly File[], pendingVoice: readonly File[]) {
  const previews = useObjectUrls(pendingFiles, isImage);
  const posters = useVideoPosters(pendingFiles);
  const voiceUrls = useObjectUrls(pendingVoice, anyFile);
  const staged: StagedFile[] = pendingFiles.map((file, index) => ({
    file,
    index,
    preview: previews[index] ?? posters[index],
  }));
  return {
    tileFiles: staged.filter((entry) => isTile(entry.file)),
    otherFiles: staged.filter((entry) => !isTile(entry.file)),
    voiceUrls,
  };
}

/** Stages picked files beside the ones already waiting, and keeps what could not be staged. */
function useFileStaging(
  pendingFiles: readonly File[],
  inputs: ComposerProfileInterface['inputs'],
  props: Pick<ChatComposerBarProps, 'pendingVoice' | 'onFilesSelected'>,
) {
  const [stagingIssues, setStagingIssues] = useState<AttachmentValidationIssue[]>([]);
  function stageFiles(incoming: File[]) {
    // invariant: A file the profile can't take never joins the composer; it is named as it is attached.
    const staged = stageComposerFiles({
      existing: pendingFiles,
      incoming,
      maxFiles: inputs.maxFiles,
      voiceCount: props.pendingVoice.length,
      check: { inputs, voice: props.pendingVoice },
    });
    const added = staged.files.slice(pendingFiles.length);
    if (added.length > 0) props.onFilesSelected(added);
    setStagingIssues(staged.issues);
  }
  return { stageFiles, stagingIssues, clearStagingIssues: () => setStagingIssues([]) };
}

/** The record button, when the profile takes voice. */
function ComposerRecordButton({
  hasVoice,
  recording,
  voice,
  buttonRef,
}: {
  hasVoice: boolean;
  recording: boolean;
  voice: ReturnType<typeof useComposerVoice>;
  buttonRef: React.Ref<HTMLButtonElement>;
}) {
  if (!hasVoice) return null;
  return (
    <RecordButton
      recording={recording}
      onToggle={() => void voice.toggleRecording()}
      buttonRef={buttonRef}
    />
  );
}

/** why: The recorder fills the surface as it changes height (`ComposerMorph`). */
const RECORDER_FILL: React.CSSProperties = { display: 'grid' };

/**
 * What the app draws while the person records, and the record button it takes the place of.
 * why: The app's recorder covers the record button, so the focus would fall to the page as it comes
 * and as it goes; it moves to the recorder's stop, then back to the button.
 */
function useHostRecorder(
  voice: ReturnType<typeof useComposerVoice>,
  renderVoice: ChatComposerBarProps['renderVoice'],
) {
  const recordRef = useRef<HTMLButtonElement | null>(null);
  const recorderRef = useRef<HTMLDivElement | null>(null);
  const isShown = voice.recordingSince !== null && renderVoice !== undefined;
  const wasShown = useRef(false);
  useEffect(() => {
    if (isShown === wasShown.current) return;
    wasShown.current = isShown;
    const next = isShown ? recorderRef.current?.querySelector('button') : recordRef.current;
    next?.focus();
  }, [isShown]);
  const recorder =
    voice.recordingSince !== null && renderVoice ? (
      <div ref={recorderRef} style={RECORDER_FILL}>
        {renderVoice({
          state: 'recording',
          since: voice.recordingSince,
          levelsRef: voice.levelsRef,
          onStop: () => void voice.toggleRecording(),
        })}
      </div>
    ) : undefined;
  return { recorder, recordRef };
}

/** The tray of messages and files waiting to send; absent while nothing waits. */
function composerTray(
  t: LabelText,
  props: ChatComposerBarProps,
  stagedFiles: ReturnType<typeof useStagedFiles>,
  onVoiceRemove: () => void,
): ComposerTray | undefined {
  // why: A card's answers on their way show under the call that asked, not with the messages.
  const pendingMessages = props.pendingMessages.filter(isEditable);
  const summary = composerDrawerSummary({
    pendingMessages,
    attachmentCount: props.pendingFiles.length + props.pendingVoice.length,
  });
  if (!summary) return undefined;
  const content = (
    <PendingDrawerContent
      messages={pendingMessages}
      {...stagedFiles}
      voiceFiles={props.pendingVoice}
      pendingActions={{
        onMove: props.onPendingMove,
        onRemove: props.onPendingRemove,
        onQueue: props.onPendingQueue,
        onRestore: props.onPendingRestore,
        onSendNow: props.onPendingSendNow,
      }}
      onAttachmentRemove={props.onAttachmentRemove}
      onVoiceRemove={onVoiceRemove}
      renderVoice={props.renderVoice}
    />
  );
  return { count: summary.count, label: composerDrawerLabel(t, summary), content };
}

/**
 * The text field, with the send menu's shortcuts while it has focus: each acts only when the
 * menu offers it. `field` wires it up when it stands outside Astryx's composer (the row layout).
 */
function ComposerTextInput({
  input: Input = ChatComposerInput,
  triggers,
  editorRef,
  handleRef,
  menuActions,
  onMenuAction,
  onPrimary,
  onFiles,
  field,
}: {
  input: ComposerInputComponent | undefined;
  triggers: ChatComposerTrigger[] | undefined;
  editorRef: React.Ref<HTMLDivElement>;
  handleRef: ChatComposerBarProps['inputRef'];
  menuActions: readonly ComposerMenuAction[];
  onMenuAction: (action: ComposerMenuAction) => void;
  /** What Enter does: the primary button's action. */
  onPrimary: () => void;
  /** Files pasted or dropped on the field, when the profile takes attachments. */
  onFiles: ((files: File[]) => void) | undefined;
  field?: {
    value: string;
    onChange: (text: string) => void;
    onSubmit: () => void;
    placeholder: string;
  };
}) {
  return (
    <Input
      ref={editorRef}
      handleRef={handleRef}
      onFiles={onFiles}
      {...(triggers ? { triggers } : {})}
      {...(field
        ? {
            value: field.value,
            onChange: field.onChange,
            onSubmit: field.onSubmit,
            placeholder: field.placeholder,
          }
        : {})}
      // why: Theorem's recall steps through sent messages (composer-refs); the input's own comes with an Enter that empties the field.
      hasHistory={false}
      onKeyDown={(event) => {
        const action = composerShortcut(event);
        if (action && menuActions.includes(action)) {
          event.preventDefault();
          onMenuAction(action);
          return;
        }
        // invariant: Enter never empties the field. Astryx's clears it as it submits; the chat
        // empties it as the message leaves, so one the profile refuses stays to change.
        if (event.key !== 'Enter' || event.shiftKey || isImeKeyEvent(event.nativeEvent)) return;
        event.preventDefault();
        onPrimary();
      }}
    />
  );
}

function isLiveComposer(
  props: ChatComposerBarProps | LiveComposerBarProps,
): props is LiveComposerBarProps {
  return 'isDisabled' in props;
}

/**
 * Astryx composer wired to Theorem's send / stop / queue / steer / stash matrix.
 * For a Live profile it is the text field and send button alone.
 */
export function ChatComposerBar(props: ChatComposerBarProps | LiveComposerBarProps) {
  return (
    <TheoremLabelsProvider
      toolLabelCase={'toolLabelCase' in props ? props.toolLabelCase : undefined}
    >
      {/* why: The same box with a footnote or without, so giving one never remounts the field. */}
      <VStack gap={0} width="100%" style={FOOTNOTE_STACK}>
        {isLiveComposer(props) ? (
          <LiveComposerBarBody {...props} />
        ) : (
          <ChatComposerBarBody {...props} />
        )}
        {props.footnote ? <ComposerFootnote>{props.footnote}</ComposerFootnote> : null}
      </VStack>
    </TheoremLabelsProvider>
  );
}

/** The app's line under the composer (`footnote`), at its start: a count beside the notice follows it. */
function ComposerFootnote({ children }: { children: ReactNode }) {
  return (
    <HStack
      gap={2}
      hAlign="start"
      vAlign="center"
      className="theorem-composer-footnote"
      style={FOOTNOTE_LINE}
    >
      {children}
    </HStack>
  );
}

function LiveComposerBarBody(props: LiveComposerBarProps) {
  const t = useLabels();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const Input = props.inputComponent ?? ChatComposerInput;
  const refs = useEditorRefs({
    rootRef,
    inputRef: props.inputRef,
    drawn: Input,
    value: props.draftText,
    parts: props.draftParts,
    onChange: props.onDraftTextChange,
    onParts: props.onDraftPartsChange,
    refText: props.refText,
    renderRef: props.renderRef,
  });
  // why: The button used to send only the React draft. Typing lives in the field first, so an
  // empty draft left the button dead. Read the field.
  const submitTyped = () => {
    const text = (refs.handle.current?.getValue() ?? props.draftText).trim();
    if (!text || props.isDisabled) return;
    props.onSubmit(text);
    props.onDraftTextChange('');
  };
  return (
    <ChatComposer
      style={NO_FOCUS_RING}
      value={props.draftText}
      onChange={refs.onChange}
      onSubmit={props.onSubmit}
      isDisabled={props.isDisabled}
      placeholder={
        props.placeholder ??
        t('@theorem.composer.placeholder', {
          handle: props.handle ?? props.iface?.identity.handle ?? '',
        })
      }
      input={refs.provide(
        <Input
          ref={rootRef}
          handleRef={refs.handleRef}
          {...(props.triggers ? { triggers: props.triggers } : {})}
        />,
      )}
      sendButton={
        props.emptyAction !== undefined &&
        composerShowsEmptyAction({
          hasPayload: composerHasPayload(props.draftText, [], []),
          primary: 'send',
          opensMenu: false,
        }) ? (
          props.emptyAction
        ) : (
          <ChatSendButton isDisabled={props.isDisabled} onSend={submitTyped} />
        )
      }
    />
  );
}

function ChatComposerBarBody(props: ChatComposerBarProps) {
  const parts = useComposerParts(props);
  const askCard = useAskCard(
    props.ask,
    (props.iface.inputs.attachments?.accept ?? []).filter(askUploadTakes),
  );
  // why: A card that opens mid-recording would take the app's stop control with it, and leave the
  // microphone on; it opens once the recording ends.
  const card = parts.recorder ? null : askCard;
  return props.layout === 'row' ? (
    <RowComposerBar props={props} parts={parts} card={card} />
  ) : (
    <StackedComposerBar props={props} parts={parts} card={card} />
  );
}

type AskCard = ReturnType<typeof useAskCard>;

/**
 * What Astryx's composer holds above its controls: the text field, the card's question, or the
 * app's recorder, eased between them. Its controls line stays in both. A profile that takes no text has no field, so its
 * card opens without the ease.
 */
function stackedContent(parts: ComposerBarParts, card: AskCard): ReactNode {
  if (!card && !parts.recorder && !parts.input) return parts.input;
  return (
    <ComposerMorph state={card ? card.step : 'compose'} cover={parts.recorder}>
      {card ? card.body : parts.input}
    </ComposerMorph>
  );
}

/** What the field shows: listening while it records, else the builder's text or the default. */
function useComposerPlaceholder(props: ChatComposerBarProps, recording: boolean): string {
  const t = useLabels();
  if (recording) return t('@theorem.composer.listening');
  return (
    props.placeholder ?? t('@theorem.composer.placeholder', { handle: props.iface.identity.handle })
  );
}

/** Everything both layouts draw, worked out once so the two cannot drift. */
function useComposerParts(props: ChatComposerBarProps) {
  const t = useLabels();
  const { iface, phase } = props;
  const inputs = iface.inputs;
  const pendingFiles = useMemo(() => [...props.pendingFiles], [props.pendingFiles]);
  const voice = useComposerVoice({
    inputs,
    labels: iface.labels,
    pendingFiles,
    onVoiceStaged: props.onVoiceStaged,
    onVoiceClear: props.onVoiceClear,
  });
  const stagedFiles = useStagedFiles(props.pendingFiles, props.pendingVoice);

  useEffect(() => () => voice.disposeRecorder(), [voice.disposeRecorder]);

  const actions = composerActionState({
    iface,
    phase,
    draftText: props.draftText,
    pendingFiles: props.pendingFiles,
    pendingVoice: props.pendingVoice,
    recording: voice.recording,
    held: props.held != null,
  });
  const editorRef = useRef<HTMLDivElement | null>(null);
  const hint = resolveComposerHint({
    draftText: props.draftText,
    selectedText: useEditorSelection(editorRef),
    canStash: actions.menuActions.includes('stash'),
  });
  const refs = useEditorRefs({
    rootRef: editorRef,
    inputRef: props.inputRef,
    drawn: `${props.layout}`,
    value: props.draftText,
    parts: props.draftParts,
    onChange: props.onDraftTextChange,
    onParts: props.onDraftPartsChange,
    refText: props.refText,
    renderRef: props.renderRef,
  });
  const onHeldSend =
    props.held && actions.hasPayload && !voice.recording ? props.onHeldSubmit : undefined;
  const runPrimary = () => {
    if (actions.primaryDisabled) {
      onHeldSend?.();
      return;
    }
    // invariant: What is sent holds the refs the field holds now.
    refs.report();
    if (actions.primary === 'stop') {
      props.onStop();
      return;
    }
    refs.sent();
    props.onSubmit();
  };
  const { stageFiles, stagingIssues, clearStagingIssues } = useFileStaging(
    pendingFiles,
    inputs,
    props,
  );
  const anotherDevice = useAnotherDeviceParts(props, stageFiles);
  const { recorder, recordRef } = useHostRecorder(voice, props.renderVoice);
  // why: Under the app's own recorder the composer fades as it was, and says nothing of recording.
  const isRecordingHere = voice.recording && !recorder;
  const placeholder = useComposerPlaceholder(props, isRecordingHere);
  // why: A hold whose words the person hid still stops sends, but must not cover the next problem.
  const saidHold = props.held && props.held !== props.hiddenHold ? props.held : null;
  // why: A failure, a hold and the host's notice show ahead of these and are the host's to clear.
  const isOwnProblemShown =
    !(props.failure || saidHold || props.notice) &&
    (stagingIssues.length > 0 || voice.failure !== null);
  return {
    ...actions,
    runPrimary,
    onHeldSend,
    onDraftTextChange: refs.onChange,
    editorRef,
    placeholder,
    // why: A profile that takes no text has no text field (false, not null: null gets Astryx's default one).
    input:
      inputs.text &&
      refs.provide(
        <ComposerTextInput
          input={props.inputComponent}
          triggers={props.triggers}
          editorRef={editorRef}
          handleRef={refs.handleRef}
          menuActions={actions.menuActions}
          onMenuAction={props.onMenuAction}
          // why: Enter sends or queues; it never stops a reply, which only the stop button does.
          onPrimary={() => {
            if (actions.primary !== 'stop') runPrimary();
          }}
          // why: A pasted or dropped file goes through the same staging and limits as the attach button.
          onFiles={inputs.attachments ? stageFiles : undefined}
          // why: The row draws its own surface, outside Astryx's ChatComposer, so the field takes its value here.
          field={
            props.layout === 'row'
              ? {
                  value: props.draftText,
                  onChange: refs.onChange,
                  onSubmit: runPrimary,
                  placeholder,
                }
              : undefined
          }
        />,
      ),
    tray: composerTray(t, props, stagedFiles, () => voice.discardRecordingOrVoice()),
    attach: inputs.attachments ? (
      <>
        <AttachFilesButton
          accept={inputs.attachments.acceptAttr}
          size={props.layout === 'row' ? 'md' : 'sm'}
          onFiles={stageFiles}
          anotherDevice={anotherDevice.item}
        />
        {anotherDevice.dialog}
      </>
    ) : undefined,
    pills: [...(props.pills ?? []), ...anotherDevice.pills],
    hintNode: hint ? (
      <ComposerHint hint={hint} onAction={() => props.onMenuAction('stash')} />
    ) : undefined,
    controls: (
      <GenerationSelect
        iface={iface}
        optionChoices={props.optionChoices}
        selectedModel={props.selectedModel}
        selectedEffort={props.selectedEffort}
        isDisabled={phase === 'streaming'}
        onChange={props.onGenerationChange}
        control={props.generationSelect}
      />
    ),
    record: (
      <ComposerRecordButton
        hasVoice={Boolean(inputs.voice)}
        recording={isRecordingHere}
        voice={voice}
        buttonRef={recordRef}
      />
    ),
    /** What the app draws while the person records; none keeps the composer. */
    recorder,
    status: composerStatus({
      failure: props.failure,
      held: saidHold,
      notice: props.notice ?? null,
      issues: [...props.issues, ...stagingIssues],
      voiceFailure: voice.failure,
      labels: iface.labels,
    }),
    /** Clears the problems the composer keeps itself, while they are what the status says. */
    dismissStatus: isOwnProblemShown
      ? () => {
          clearStagingIssues();
          voice.setFailure(null);
        }
      : undefined,
  };
}

type ComposerBarParts = ReturnType<typeof useComposerParts>;

/** The send button. `onDisabledPress` hears a press on it while it is disabled. */
function ComposerSendButton({
  onDisabledPress,
  ...button
}: ComponentProps<typeof ChatSendButton> & { onDisabledPress: (() => void) | undefined }) {
  const ref = useRef<HTMLButtonElement>(null);
  // why: Astryx's disabled button stays focusable and swallows its presses before any handler it is
  // given, so they are heard on the element. It cancels the click a key would make, so keys are too.
  useEffect(() => {
    const element = ref.current;
    if (!element || !onDisabledPress) return;
    const key = (event: KeyboardEvent) => {
      if (!event.repeat && (event.key === 'Enter' || event.key === ' ')) onDisabledPress();
    };
    element.addEventListener('click', onDisabledPress);
    element.addEventListener('keydown', key);
    return () => {
      element.removeEventListener('click', onDisabledPress);
      element.removeEventListener('keydown', key);
    };
  }, [onDisabledPress]);
  return <ChatSendButton ref={ref} {...button} />;
}

/** The one-row layout. */
function RowComposerBar({
  props,
  parts,
  card,
}: {
  props: ChatComposerBarProps;
  parts: ComposerBarParts;
  card: AskCard;
}) {
  // why: Stop lives on the working pill, so the button only sends; while a reply runs or a
  // step waits, a draft opens the send menu instead (Enter still queues).
  const opensMenu = props.phase !== 'idle' && parts.menuActions.length > 0;
  return (
    <ChatComposerRow
      isWorking={props.phase === 'streaming'}
      workingSince={props.workingSince}
      thinking={props.thinking}
      runningTools={props.runningTools}
      backgroundJobs={props.backgroundJobs ?? []}
      pills={parts.pills}
      renderPillWords={props.renderPillWords}
      onStop={props.onStop}
      hint={card ? undefined : parts.hintNode}
      tray={parts.tray}
      trayChevron={props.trayChevron}
      attach={parts.attach}
      input={card ? card.body : parts.input}
      card={card && { back: card.back, primary: card.primary, step: card.step }}
      editorRef={parts.editorRef}
      draftText={props.draftText}
      controls={parts.controls}
      record={parts.record}
      recorder={parts.recorder}
      action={
        props.emptyAction !== undefined &&
        composerShowsEmptyAction({
          hasPayload: parts.hasPayload,
          primary: parts.primary,
          opensMenu,
        }) ? (
          props.emptyAction
        ) : opensMenu ? (
          <SendMenu
            actions={parts.menuActions}
            phase={props.phase}
            onAction={props.onMenuAction}
            trigger="send"
          />
        ) : (
          <ComposerSendButton
            isDisabled={parts.primaryDisabled || parts.primary === 'stop'}
            onSend={parts.runPrimary}
            onDisabledPress={parts.onHeldSend}
          />
        )
      }
      status={card ? card.status : parts.status}
      dismissStatus={card ? undefined : parts.dismissStatus}
      renderStatus={props.renderStatus}
    />
  );
}

/** Today's layout: Astryx's ChatComposer. */
function StackedComposerBar({
  props,
  parts,
  card,
}: {
  props: ChatComposerBarProps;
  parts: ComposerBarParts;
  card: AskCard;
}) {
  const isStopShown = parts.primary === 'stop';
  const status = card ? card.status : parts.status;
  const hostStatus = status && props.renderStatus?.(status, card ? undefined : parts.dismissStatus);
  const composer = (
    <ChatComposer
      // why: No keyboard focus ring on the composer (product choice): zero Astryx's
      // focus-outline token for this subtree. The editor still shows its caret.
      style={NO_FOCUS_RING}
      // why: The theme lays the card out on the composer's own surface by this mark.
      {...(card ? { 'data-theorem-ask': '' } : {})}
      value={props.draftText}
      onChange={parts.onDraftTextChange}
      onSubmit={card ? card.onPrimary : parts.runPrimary}
      onStop={props.onStop}
      isStopShown={!card && isStopShown}
      placeholder={parts.placeholder}
      input={stackedContent(parts, card)}
      drawer={
        parts.tray && (
          <ChatComposerDrawer count={parts.tray.count} label={parts.tray.label}>
            {parts.tray.content}
          </ChatComposerDrawer>
        )
      }
      headerActions={card ? undefined : parts.attach}
      headerContext={card ? undefined : parts.hintNode}
      footerActions={card ? card.back : parts.controls}
      // why: Astryx: sendActions render to the left of the send button, at size="md". While the
      // card shows, the reply may still run, so its stop stands beside the main button.
      sendActions={
        card ? (
          isStopShown && <ChatSendButton isStopShown onStop={props.onStop} />
        ) : (
          <>
            <SendMenu
              actions={parts.menuActions}
              phase={props.phase}
              onAction={props.onMenuAction}
            />
            {parts.recorder ? null : parts.record}
          </>
        )
      }
      sendButton={
        card ? (
          card.primary
        ) : props.emptyAction !== undefined &&
          composerShowsEmptyAction({
            hasPayload: parts.hasPayload,
            primary: parts.primary,
            opensMenu: false,
          }) ? (
          props.emptyAction
        ) : (
          <ComposerSendButton
            isStopShown={isStopShown}
            isDisabled={parts.primaryDisabled}
            onSend={parts.runPrimary}
            onStop={props.onStop}
            onDisabledPress={parts.onHeldSend}
          />
        )
      }
      status={props.renderStatus ? undefined : status}
    />
  );
  // why: Astryx's composer draws only its own status, so the host's goes under it, where Astryx's
  // sits. The same box holds the composer with a status or without, so one never remounts it.
  return (
    <VStack gap={2} width="100%">
      {composer}
      {hostStatus || null}
    </VStack>
  );
}
