import type { LabelOverrides } from '../guardrails/labels.ts';
import {
  type AskAsked,
  type AskResponse,
  type AskResponseIssue,
  askResponseIssues,
} from '../kernel/tools/ask/answers.ts';
import { askResponseText } from '../kernel/tools/ask/words.ts';
import { type AwaitingToolContext, awaitingOf } from './session.ts';
import type { ToolCall, TranscriptBlock, UserTurnDraft } from './types.ts';

const PERSON_KINDS: ReadonlySet<TranscriptBlock['kind']> = new Set([
  'user-text',
  'user-attachment',
  'user-voice',
]);

/**
 * The card the conversation is waiting on: the last call of the last reply, when it completed
 * asking the user. `null` once the person has written since, or when the reply asked nothing.
 */
export function askedIn(blocks: readonly TranscriptBlock[]): AwaitingToolContext | null {
  let last: ToolCall | undefined;
  for (let at = blocks.length - 1; at >= 0; at--) {
    const block = blocks[at];
    if (!block || PERSON_KINDS.has(block.kind)) break;
    if (block.kind === 'tool' && block.tool.state?.phase === 'complete') {
      last = block.tool;
      break;
    }
  }
  return awaitingOf(last);
}

/** A response as the person's next message, or why it does not answer the card. */
export type AnswersDraftResult =
  | { ok: true; draft: UserTurnDraft }
  | { ok: false; issues: AskResponseIssue[] };

/**
 * `response` as the person's next message: its text is the answers in words (`askResponseText`,
 * with the profile's `labels`), which the model reads, and `answers` keeps them typed. Refused with
 * its issues when it does not answer `asked`.
 */
export function answersDraft(
  asked: AskAsked,
  response: AskResponse,
  labels?: LabelOverrides,
): AnswersDraftResult {
  const issues = askResponseIssues(asked, response);
  if (issues.length) return { ok: false, issues };
  return {
    ok: true,
    draft: { text: askResponseText(asked.card, response, labels), answers: response },
  };
}
