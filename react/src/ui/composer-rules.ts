/**
 * What the composer decides before it draws: the one thing its status says, what its main button
 * is and does, what its menus offer, and what the working pill says. The SwiftUI composer calls the
 * same functions.
 *
 * @module
 */

import { attachmentIssueText, type LabelOverrides } from '@theoremjs/agents';
import type {
  AttachmentValidationIssue,
  ComposerMenuAction,
  ComposerPendingMessage,
  ComposerPrimaryAction,
  ComposerRunPhase,
} from '@theoremjs/agents/interface';
import { composerShowsEmptyAction } from '@theoremjs/web/client';
import type { LabelText } from './labels.ts';

/**
 * What the composer's status says. `from` is whose words they are: a failed send, the chat's hold,
 * the app's notice (which brings its own words), or problems with the files or the voice note.
 */
export type ComposerSaid = {
  from: 'failure' | 'hold' | 'notice' | 'problems' | 'nothing';
  message: string;
  /** Whether the composer keeps the problems itself, so that the person can clear them. */
  canDismiss: boolean;
};

/**
 * The one thing to say. What stops every message comes first: a failure, then a hold, which says
 * why nothing can send. The app's notice comes before what one send refused.
 */
export function composerSaid(
  args: {
    failure: string | null;
    /** The hold's words; `null` once the person hid them. */
    hold: string | null;
    hasNotice: boolean;
    /** What the last send refused, which is the host's to clear. */
    issues: readonly AttachmentValidationIssue[];
    /** The files the composer itself could not take. */
    ownIssues: readonly AttachmentValidationIssue[];
    /** The composer's other problems, in words: a voice note it could not take. */
    ownWords: readonly string[];
  },
  labels?: LabelOverrides,
): ComposerSaid {
  if (args.failure !== null) return { from: 'failure', message: args.failure, canDismiss: false };
  if (args.hold !== null) return { from: 'hold', message: args.hold, canDismiss: false };
  if (args.hasNotice) return { from: 'notice', message: '', canDismiss: false };
  const message = [
    ...[...args.issues, ...args.ownIssues].map((issue) => attachmentIssueText(issue, labels)),
    ...args.ownWords,
  ]
    .filter(Boolean)
    .join(' ');
  return {
    from: message ? 'problems' : 'nothing',
    message,
    canDismiss: args.ownIssues.length + args.ownWords.length > 0,
  };
}

/** What stands where send stands, and whether it is off. */
export type ComposerMainButton = {
  shows: 'empty' | 'menu' | 'stop' | 'send';
  isOff: boolean;
};

/**
 * What stands where send stands. In a row, stop is on the working pill, so the button only sends,
 * and a draft opens the send menu while a reply runs or a step waits.
 */
export function composerMainButton(args: {
  layout: 'row' | 'stacked';
  phase: ComposerRunPhase;
  primary: ComposerPrimaryAction;
  menuActions: readonly ComposerMenuAction[];
  primaryDisabled: boolean;
  hasPayload: boolean;
  /** Whether the app gave an action for a composer with nothing to send. */
  hasEmptyAction: boolean;
}): ComposerMainButton {
  const { primary, hasPayload } = args;
  const isRow = args.layout === 'row';
  const opensMenu = isRow && args.phase !== 'idle' && args.menuActions.length > 0;
  if (args.hasEmptyAction && composerShowsEmptyAction({ hasPayload, primary, opensMenu })) {
    return { shows: 'empty', isOff: false };
  }
  if (opensMenu) return { shows: 'menu', isOff: false };
  if (!isRow && primary === 'stop') return { shows: 'stop', isOff: false };
  return { shows: 'send', isOff: args.primaryDisabled || primary === 'stop' };
}

/**
 * What a press on the main button does. `held` is a press on a message the chat's hold keeps back:
 * nothing sends, and the hold says again why.
 */
export function composerPress(args: {
  primary: ComposerPrimaryAction;
  primaryDisabled: boolean;
  hasPayload: boolean;
  isHeld: boolean;
  isRecording: boolean;
}): 'send' | 'stop' | 'held' | 'nothing' {
  if (args.primaryDisabled) {
    return args.isHeld && args.hasPayload && !args.isRecording ? 'held' : 'nothing';
  }
  return args.primary === 'stop' ? 'stop' : 'send';
}

/** One value of a composer menu. */
export type PickerChoice = { value: string; description?: string };

/** A model as its menu shows it: by its id, with its label under it where that says more. */
export function modelChoice(model: { id: string; label: string }): PickerChoice {
  return { value: model.id, ...(model.label === model.id ? {} : { description: model.label }) };
}

/** An effort as its menu shows it. */
export function effortChoice(effort: { alias: string; level: string }): PickerChoice {
  return { value: effort.alias, description: effort.level };
}

/** What the menu of a profile's option is called. */
export function optionTitle(name: string, label?: string): string {
  return label?.trim() || name;
}

/** The shortest time the working pill says one thing before it says the next. */
export const WORKING_HOLD_MS = 1_000;

/** What the working pill says: what the reply does and, once it is timed, for how long. */
export function workingWords(
  said: { doing: 'thinking' | 'tool' | 'other'; duration?: string; tool: string },
  t: LabelText,
): string {
  const { doing, duration, tool } = said;
  if (doing === 'thinking') {
    return duration === undefined
      ? t('@theorem.composer.pill.thinking')
      : t('@theorem.composer.pill.thinking_for', { duration });
  }
  if (doing === 'tool') {
    return duration === undefined
      ? t('@theorem.composer.pill.tool', { tool })
      : t('@theorem.composer.pill.tool_for', { duration, tool });
  }
  return duration === undefined
    ? t('@theorem.composer.pill.working')
    : t('@theorem.composer.pill.working_for', { duration });
}

/** A way to send that the send menu offers, in words. */
export type SendMenuItem = { action: ComposerMenuAction; label: string; description: string };

/** What the send menu offers. While a step waits, queue and send now are about the step. */
export function sendMenuItems(
  t: LabelText,
  actions: readonly ComposerMenuAction[],
  phase: ComposerRunPhase,
): SendMenuItem[] {
  return actions.map((action) => ({
    action,
    label: t(`@theorem.composer.menu.${action}`),
    description:
      phase === 'gated' && (action === 'queue' || action === 'send_now')
        ? t(`@theorem.composer.menu.${action}.gated.description`)
        : t(`@theorem.composer.menu.${action}.description`),
  }));
}

/** What a button on a waiting message does. */
export type PendingPress = 'edit' | 'queue' | 'send_now' | 'move_up' | 'move_down' | 'remove';

/** A waiting message as its row shows it: what it waits as, and its buttons in order. */
export type PendingPlan = {
  state: ComposerPendingMessage['kind'] | 'saved';
  label: string;
  description: string;
  buttons: { does: PendingPress; label: string }[];
};

/** A waiting message's row. One that the host saved has no buttons: nothing here can change it. */
export function pendingPlan(
  t: LabelText,
  message: ComposerPendingMessage,
  moves: { up: boolean; down: boolean },
): PendingPlan {
  const state = message.saved ? 'saved' : message.kind;
  const does: PendingPress[] = message.saved
    ? []
    : [
        'edit',
        ...(message.kind === 'stash' ? (['queue'] as const) : []),
        'send_now',
        ...(moves.up ? (['move_up'] as const) : []),
        ...(moves.down ? (['move_down'] as const) : []),
        'remove',
      ];
  return {
    state,
    label: t(`@theorem.composer.pending.${state}`),
    description: t(`@theorem.composer.pending.${state}.description`),
    buttons: does.map((press) => ({
      does: press,
      label: t(
        press === 'queue'
          ? '@theorem.composer.pending.queue_action'
          : `@theorem.composer.pending.${press}`,
      ),
    })),
  };
}
