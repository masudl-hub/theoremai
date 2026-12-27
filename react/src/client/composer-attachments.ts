/**
 * Stage file picks against the profile's inputs: a file the profile can't take (its type, its
 * size, the message's total) is refused as it is attached, and files past `maxFiles` (shared with
 * voice) are dropped. Each refusal is an issue the caller words (`attachmentIssueText`).
 */

import {
  type AttachmentValidationIssue,
  type ProfileInputsInterface,
  validateProfileInputs,
} from '@theoremjs/agents/interface';
import { filesToPending } from '@theoremjs/web/client';

export type StageComposerFilesArgs = {
  existing: readonly File[];
  incoming: readonly File[];
  /** Profile `inputs.maxFiles`. When omitted, no cap. */
  maxFiles?: number;
  /** Staged voice notes that share the same maxFiles budget. */
  voiceCount?: number;
  /**
   * The profile's inputs, with the voice notes staged: each incoming file is checked with the
   * profile's one input check (`validateProfileInputs`), and one that adds an issue is refused.
   * Without them, only `maxFiles` applies.
   */
  check?: { inputs: ProfileInputsInterface; voice: readonly File[] };
};

export type StageComposerFilesResult = {
  files: File[];
  dropped: number;
  /** Why each refused file was refused, then `too_many_files` when the cap dropped a file. */
  issues: AttachmentValidationIssue[];
};

/**
 * Append `incoming` to `existing`: a file the profile's check refuses never joins, and overflow
 * past maxFiles − voice is dropped.
 */
export function stageComposerFiles(args: StageComposerFilesArgs): StageComposerFilesResult {
  const { existing, maxFiles } = args;
  const { fits: incoming, refused } = args.check
    ? refuseUnfit(existing, args.incoming, args.check)
    : { fits: args.incoming, refused: [] };
  const capped = stageWithinCap(existing, incoming, maxFiles, args.voiceCount);
  return {
    ...capped,
    dropped: capped.dropped + args.incoming.length - incoming.length,
    issues: [...refused, ...capped.issues],
  };
}

/** The incoming files the profile takes, and the issues of those it refuses. */
function refuseUnfit(
  existing: readonly File[],
  incoming: readonly File[],
  { inputs, voice }: NonNullable<StageComposerFilesArgs['check']>,
): { fits: File[]; refused: AttachmentValidationIssue[] } {
  const voiceNotes = filesToPending(voice);
  // why: Too many files is the cap's to drop, not a reason to refuse a file.
  const issuesWith = (files: readonly File[]) =>
    validateProfileInputs(inputs, { attachments: filesToPending(files), voice: voiceNotes })
      .issues.filter((issue) => issue.code !== 'too_many_files')
      .map((issue) => JSON.stringify(issue));
  const fits: File[] = [];
  const refused = new Set<string>();
  for (const file of incoming) {
    const before = new Set(issuesWith([...existing, ...fits]));
    const added = issuesWith([...existing, ...fits, file]).filter((key) => !before.has(key));
    if (added.length === 0) fits.push(file);
    for (const key of added) refused.add(key);
  }
  return {
    fits,
    refused: [...refused].map((key) => JSON.parse(key) as AttachmentValidationIssue),
  };
}

function stageWithinCap(
  existing: readonly File[],
  incoming: readonly File[],
  maxFiles: number | undefined,
  voiceCountGiven: number | undefined,
): StageComposerFilesResult {
  const voiceCount = Math.max(0, voiceCountGiven ?? 0);
  if (maxFiles === undefined || !Number.isFinite(maxFiles) || maxFiles < 0) {
    return { files: [...existing, ...incoming], dropped: 0, issues: [] };
  }

  const room = Math.max(0, maxFiles - voiceCount - existing.length);
  if (incoming.length <= room) {
    return { files: [...existing, ...incoming], dropped: 0, issues: [] };
  }

  const kept = room === 0 ? [] : incoming.slice(0, room);
  return {
    files: [...existing, ...kept],
    dropped: incoming.length - kept.length,
    issues: [{ code: 'too_many_files', params: { maxFiles } }],
  };
}

/**
 * Whether a new voice note fits under maxFiles.
 * Recording clears any prior staged voice first, so only `fileCount` matters.
 */
export function canStageVoice(args: { fileCount: number; maxFiles?: number }): boolean {
  const maxFiles = args.maxFiles;
  if (maxFiles === undefined || !Number.isFinite(maxFiles)) return true;
  return args.fileCount < maxFiles;
}
