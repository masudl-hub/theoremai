import type { LabelOverrides } from '../guardrails/labels.ts';
import {
  type AskAsked,
  type AskIssue,
  type AskResponse,
  askResponseIssues,
} from '../kernel/tools/ask/answers.ts';
import { askResponseText } from '../kernel/tools/ask/words.ts';
import { type AwaitingToolContext, awaitingOf } from './session.ts';
import type { PendingAttachment, TranscriptBlock, UserTurnDraft } from './types.ts';

const PERSON_KINDS: ReadonlySet<TranscriptBlock['kind']> = new Set([
  'user-text',
  'user-attachment',
  'user-voice',
]);

/**
 * The card the conversation is waiting on: the last call since the person last wrote that
 * completed asking them. The reply may go on after it, with words or other calls, while the card
 * waits. `null` once the person has written since, or when nothing was asked.
 */
export function askedIn(blocks: readonly TranscriptBlock[]): AwaitingToolContext | null {
  for (let at = blocks.length - 1; at >= 0; at--) {
    const block = blocks[at];
    if (!block || PERSON_KINDS.has(block.kind)) break;
    if (block.kind !== 'tool' || block.tool.state?.phase !== 'complete') continue;
    const asked = awaitingOf(block.tool);
    if (asked) return asked;
  }
  return null;
}

/** A response as the person's next message, or why it does not answer the card. */
export type AnswersDraftResult =
  | { ok: true; draft: UserTurnDraft }
  | { ok: false; issues: AskIssue[] };

/**
 * `response` as the person's next message, sent with `attachments`, the photos and videos its
 * uploads name by place: its text is the answers in words (`askResponseText`, with the profile's
 * `labels`), which the model reads beside the files, and `answers` keeps them typed. Refused with
 * its issues when it does not answer `asked`, or when an upload and the files do not pair.
 */
export function answersDraft(
  asked: AskAsked,
  response: AskResponse,
  attachments: readonly PendingAttachment[],
  labels?: LabelOverrides,
): AnswersDraftResult {
  const issues = askResponseIssues(asked, response, attachments);
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    draft: {
      text: askResponseText(asked.card, response, labels),
      answers: response,
      ...(attachments.length ? { attachments: [...attachments] } : {}),
    },
  };
}
