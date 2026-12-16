import {
  type ComposerMenuAction,
  type ComposerPrimaryAction,
  type ComposerProfileInterface,
  type ComposerRunPhase,
  resolveComposerMenuActions,
  resolveComposerPrimary,
  userDraftHasPayload,
} from '@theoremjs/agents/interface';

function fileSpecs(files: readonly File[]) {
  return files.map((file) => ({
    name: file.name,
    mimeType: file.type || 'application/octet-stream',
    sizeBytes: file.size,
  }));
}

/** Whether the composer holds something to send: text that isn't blank, a file, or a voice note. */
export function composerHasPayload(
  draftText: string,
  pendingFiles: readonly File[],
  pendingVoice: readonly File[],
): boolean {
  return userDraftHasPayload({
    ...(draftText.trim() ? { text: draftText } : {}),
    ...(pendingFiles.length ? { attachments: fileSpecs(pendingFiles) } : {}),
    ...(pendingVoice.length ? { voice: fileSpecs(pendingVoice) } : {}),
  });
}

export type ComposerActionState = {
  primary: ComposerPrimaryAction;
  menuActions: ComposerMenuAction[];
  /** Send is off while recording, while the composer's message is on its way, while the host holds sends, with nothing to act on, or with an empty draft to send or queue. */
  primaryDisabled: boolean;
  /** Whether the composer holds something to send; see {@link composerHasPayload}. */
  hasPayload: boolean;
};

/** The composer's primary button and send menu for the current draft and run phase. */
export function composerActionState(args: {
  iface: ComposerProfileInterface;
  phase: ComposerRunPhase;
  draftText: string;
  pendingFiles: readonly File[];
  pendingVoice: readonly File[];
  recording: boolean;
  /** The composer's message is on its way; see `ChatState.awaitingSave`. */
  awaitingSave?: boolean;
  /** The host holds the chat's sends; see `ChatState.held`. */
  held?: boolean;
}): ComposerActionState {
  const allowSteering = 'allowSteering' in args.iface && Boolean(args.iface.allowSteering);
  const hasPayload = composerHasPayload(args.draftText, args.pendingFiles, args.pendingVoice);
  const context = {
    phase: args.phase,
    hasPayload,
    allowSteering,
    awaitingSave: args.awaitingSave === true,
    held: args.held === true,
  };
  const primary = resolveComposerPrimary(context);
  const needsPayload = primary === 'send' || primary === 'queue';
  return {
    primary,
    menuActions: resolveComposerMenuActions(context),
    primaryDisabled: args.recording || primary === 'none' || (needsPayload && !hasPayload),
    hasPayload,
  };
}

/**
 * Whether the host's empty-state action stands in for the send button: only while the composer
 * holds nothing to send, and never in place of stop or the send menu.
 */
export function composerShowsEmptyAction(args: {
  hasPayload: boolean;
  primary: ComposerPrimaryAction;
  opensMenu: boolean;
}): boolean {
  return !args.hasPayload && args.primary !== 'stop' && !args.opensMenu;
}
