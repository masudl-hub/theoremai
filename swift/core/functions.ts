/**
 * Functions of the client whose own form takes something a Swift app cannot send, such as a
 * function: each takes plain data here. `scripts/gen-swift-client.ts` writes Swift for these
 * first, and then for what the client exports.
 *
 * @module
 */

import type { DecisionAsset, DecisionJson } from '@theoremjs/agents';
import {
  type DecisionImages,
  droppedImages as dropped,
} from '../../react/src/client/decision-images.ts';
import type { VoiceRecorderFailureCode } from '../../react/src/client/voice-recorder.ts';
import { type LabelText, resultMetaLine as metaLine } from '../../react/src/ui/labels.ts';
import { type LabelOverrides, labelText } from '../../src/guardrails/labels.ts';
import type { AskAnswer } from '../../src/kernel/tools/ask/answers.ts';
import {
  type AskQuestion,
  askNumberStart as numberStart,
} from '../../src/kernel/tools/ask/questions.ts';
import { askAnswerText as answerText } from '../../src/kernel/tools/ask/words.ts';
import { textOfParts as plainText, type UserPart } from '../../src/kernel/user-parts.ts';
import {
  type EmbeddingMatch,
  type HostToolView,
  rankMatches as ranked,
  type TheoremHostCall,
  timeFormats,
  hostConsoleView as viewOf,
} from '../../web/src/client/index.ts';

/** The line under a decision's or an embedding's result. `tokens` is its words for the tokens used. */
export function resultMeta(
  t: LabelText,
  usd: Intl.NumberFormat,
  result: {
    model: string;
    usage?: { inputTokens?: number; costUsd?: number };
    elapsedMs?: number | null;
    tokens: string;
  },
): string {
  return metaLine(t, usd, { ...result, tokens: () => result.tokens });
}

/** How each date of a time chart reads: on its axis, and in full. */
export function chartDates(dates: readonly string[], locale: string): ChartDate[] {
  const options = timeFormats(dates);
  const tick = new Intl.DateTimeFormat(locale, options.tick);
  const when = new Intl.DateTimeFormat(locale, options.when);
  return dates.map((text) => {
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return { tick: text, when: text };
    return { tick: tick.format(date), when: when.format(date) };
  });
}
export type ChartDate = { tick: string; when: string };

/** What a host's console shows: the picked tool, its request, its call on show, and the calls before it. */
export function hostConsoleView(args: {
  tools: readonly HostToolView[];
  picked?: string;
  drafts: Readonly<Record<string, string>>;
  calls: readonly TheoremHostCall[];
  shownId: string | null;
}): HostConsole {
  return viewOf({ ...args, picked: args.picked });
}
export type HostConsole = {
  tool: HostToolView | undefined;
  text: string;
  shown: TheoremHostCall | null;
  earlier: TheoremHostCall[];
};

/** The images and state after files are dropped, each file with the image read from it. */
export function droppedImages(
  files: readonly { file: File; image: DecisionAsset }[],
  held: { images: DecisionImages; host?: DecisionImages; state: Record<string, DecisionJson> },
): { images: DecisionImages; state: Record<string, DecisionJson> } {
  return dropped(
    files.map(({ file, image }) => [file, image] as const),
    held,
  );
}

/** Where a number question starts: what it suggests, else 0 where that fits, else its lowest. */
export function askNumberStart(question: {
  min: number;
  max: number;
  step: number;
  placeholder?: number;
}): number {
  return numberStart(question);
}

/**
 * One answer in words, as the model reads it. A Swift app sends a split of points with no order,
 * so its parts come in the order of the question's options.
 */
export function askAnswerText(
  question: AskQuestion,
  answer: AskAnswer,
  labels?: LabelOverrides,
): string {
  if (
    question.kind !== 'allocation' ||
    answer.mode !== 'answered' ||
    answer.kind !== 'allocation'
  ) {
    return answerText(question, answer, labels);
  }
  const place = new Map(question.options.map((option, index) => [option.id, index]));
  const value = Object.fromEntries(
    Object.entries(answer.value).sort(
      ([one], [other]) => (place.get(one) ?? place.size) - (place.get(other) ?? place.size),
    ),
  );
  return answerText(question, { ...answer, value }, labels);
}

/**
 * The documents, most alike to the query first; a vector of another width is left out. A long
 * index takes long to send over, so it is ranked off the main thread.
 */
export function rankMatches(
  query: readonly number[],
  documents: readonly (readonly number[])[],
): Promise<EmbeddingMatch[]> {
  return Promise.resolve(ranked(query, documents));
}

/** A message's plain text: its words, with each ref as `refs` has it by id, else as its id. */
export function textOfParts(
  parts: readonly UserPart[],
  refs: Readonly<Record<string, string>>,
): string {
  return plainText(parts, (ref) => refs[ref.id] ?? ref.id);
}

/** The words a profile may replace for the composer's pickers and for voice input that failed. */
export type ComposerLabel =
  | 'composer.model'
  | 'composer.effort'
  | `voice.${VoiceRecorderFailureCode}`;

/** What the composer calls a picker, or says of voice input that failed. */
export function composerLabel(key: ComposerLabel, labels?: LabelOverrides): string {
  return labelText(key, {}, labels);
}

export {
  composerPendingMoves,
  composerPendingPreview,
} from '../../src/interface/mod.ts';
export { interfaceShowsToolData } from '../../src/interface/tool-data.ts';
export { attachmentIssueText } from '../../src/kernel/registry/attachments.ts';
export { askUploadTakes } from '../../src/kernel/tools/ask/answers.ts';
export { ASK_SCALE_STOPS, askTakesSomethingElse } from '../../src/kernel/tools/ask/questions.ts';
export { hasRef, messageParts } from '../../src/kernel/user-parts.ts';
export {
  traceFile,
  traceGuardrailReading,
  traceMatches,
  traceReading,
  traceSpanReading,
} from './trace.ts';
