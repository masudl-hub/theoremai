/**
 * The page's own reading of a message before it sends: redacted at the `user` boundary with
 * Theorem's patterns, as the kernel will, then checked against the profile's limits. It carries
 * the detection patterns, so the page loads it when it sends, not when it opens.
 *
 * @module
 */

import {
  type AttachmentValidationIssue,
  type ComposerProfileInterface,
  prepareUserTurn,
  type RefText,
  type TranscriptBlock,
  type UserPart,
  type UserTurnDraft,
} from '@theoremjs/agents/interface';
import { filesToPending } from './encode-files.ts';

export function projectUserTurn(
  iface: ComposerProfileInterface,
  draft: UserTurnDraft,
  refText?: RefText,
):
  | { ok: true; blocks: TranscriptBlock[]; draft: UserTurnDraft }
  | { ok: false; issues: AttachmentValidationIssue[] } {
  return prepareUserTurn(iface.inputs, draft, iface.guardrails, refText);
}

export function prepareComposerTurn(
  iface: ComposerProfileInterface,
  text: string,
  pendingFiles: readonly File[],
  pendingVoice: readonly File[] = [],
  message: { parts?: UserPart[]; refText?: RefText } = {},
): ReturnType<typeof projectUserTurn> {
  const draft: UserTurnDraft = {
    ...(text.trim() ? { text } : {}),
    ...(message.parts ? { parts: message.parts } : {}),
    ...(pendingFiles.length ? { attachments: filesToPending(pendingFiles) } : {}),
    ...(pendingVoice.length ? { voice: filesToPending(pendingVoice) } : {}),
  };
  return projectUserTurn(iface, draft, message.refText);
}
