/**
 * What the decision, host and embedding consoles decide before they draw: whether a request can
 * be sent and what it lacks, how a call stands, and how an answer reads. The SwiftUI consoles
 * call the same functions.
 *
 * @module
 */

import { attachmentIssueText } from '@theoremjs/agents';
import {
  type EmbeddingInputCheck,
  type HostCallState,
  type HostCallStatus,
  hostCallFailure,
  hostCallStatus,
  toolCallLabel,
} from '@theoremjs/web/client';
import {
  type LabelText,
  type ToolLabelCase,
  toolLabelText,
  toolNameLabel,
  workDuration,
} from './labels.ts';

const SIZES = new Map<string, { b: Intl.NumberFormat; kb: Intl.NumberFormat }>();

function sizesOf(locale: string) {
  const held = SIZES.get(locale);
  if (held) return held;
  const made = {
    b: new Intl.NumberFormat(locale, { style: 'unit', unit: 'byte', unitDisplay: 'narrow' }),
    kb: new Intl.NumberFormat(locale, {
      style: 'unit',
      unit: 'kilobyte',
      unitDisplay: 'narrow',
      maximumFractionDigits: 1,
    }),
  };
  SIZES.set(locale, made);
  return made;
}

/** A size in bytes as the reader's locale writes it: bytes under a kilobyte, else kilobytes. */
export function bytesText(locale: string, bytes: number): string {
  const { b, kb } = sizesOf(locale);
  return bytes < 1024 ? b.format(bytes) : kb.format(bytes / 1024);
}

/** Whether a request can be sent, and the line under it: what it lacks, or its size. */
export type RequestStanding = { isReady: boolean; note?: string };

/** What the state's text holds: JSON or not, and that JSON's size on one line. */
export type DecisionStateRead = { kind: 'invalid' | 'null' | 'value'; bytes: number };

/** Reads a state's text, and measures it as the kernel does. */
export function readDecisionState(text: string): DecisionStateRead {
  let state: unknown;
  try {
    state = JSON.parse(text);
  } catch {
    return { kind: 'invalid', bytes: 0 };
  }
  const { byteLength } = new TextEncoder().encode(JSON.stringify(state));
  return { kind: state === null ? 'null' : 'value', bytes: byteLength };
}

/** Whether a decision can be asked, and whether the state itself is what stops it. */
export type DecisionStanding = { isReady: boolean; isInvalid: boolean; note?: string };

/** Whether a decision can be asked, from its state and the builder's fields that are still empty. */
export function decisionStanding(
  t: LabelText,
  locale: string,
  state: DecisionStateRead,
  missing: readonly string[],
  maxBytes?: number,
): DecisionStanding {
  const isTooLarge = state.kind === 'value' && maxBytes !== undefined && state.bytes > maxBytes;
  const isInvalid = state.kind !== 'value' || isTooLarge;
  const stands = { isReady: !isInvalid && missing.length === 0, isInvalid };
  if (missing.length > 0)
    return { ...stands, note: t('@theorem.host.missing', { fields: missing.join(', ') }) };
  if (state.kind === 'invalid') return { ...stands, note: t('@theorem.decision.invalid_json') };
  if (state.kind === 'null') return { ...stands, note: t('@theorem.decision.null_state') };
  if (maxBytes === undefined) return stands;
  const limit = bytesText(locale, maxBytes);
  return {
    ...stands,
    note: isTooLarge
      ? t('@theorem.decision.too_large', { limit })
      : t('@theorem.decision.state_size', { size: bytesText(locale, state.bytes), limit }),
  };
}

/** Whether a tool can be called, from whether its request is a JSON object and what that lacks. */
export function hostRequestStanding(
  t: LabelText,
  isObject: boolean,
  missing: readonly string[],
): RequestStanding {
  if (!isObject) return { isReady: false, note: t('@theorem.decision.invalid_json') };
  if (missing.length === 0) return { isReady: true };
  return { isReady: false, note: t('@theorem.host.missing', { fields: missing.join(', ') }) };
}

/** The colour of a call's dot, by what it means. */
export type HostCallTone = 'accent' | 'warning' | 'success' | 'error' | 'neutral';

const TONES: Readonly<Record<HostCallStatus, HostCallTone>> = {
  running: 'accent',
  background: 'accent',
  gate: 'warning',
  complete: 'success',
  error: 'error',
  cancel: 'neutral',
};

/** How a host call stands, for its card and for its row among the earlier calls. */
export type HostCallStanding = {
  status: HostCallStatus;
  label: string;
  tone: HostCallTone;
  /** It failed, completed, or stopped running. */
  isSettled: boolean;
  /** There is nothing to show yet but how long it has run. */
  isWaiting: boolean;
};

export function hostCallStanding(t: LabelText, call: HostCallState): HostCallStanding {
  const status = hostCallStatus(call);
  const phase = call.call?.state?.phase;
  const isSettled = hostCallFailure(call) !== null || phase === 'complete' || !call.isRunning;
  return {
    status,
    label: t(`@theorem.host.status.${status}`),
    tone: TONES[status],
    isSettled,
    isWaiting: !isSettled && phase !== 'gate',
  };
}

/** The tool's activity while it runs and its past activity once it ended, else its name. */
export function hostCallActivity(
  t: LabelText,
  name: string,
  tool: HostCallState['call'],
  labelCase: ToolLabelCase,
): string {
  if (!tool) return toolNameLabel(t, name, name);
  return toolCallLabel(
    tool,
    (each) => toolNameLabel(t, each),
    (activity) => toolLabelText(activity, labelCase),
  );
}

/** The line under a call that stopped: its activity, and how long it ran where that is known. */
export function hostFinishedLine(t: LabelText, activity: string, elapsedMs?: number): string {
  if (elapsedMs === undefined) return activity;
  return t('@theorem.host.finished', { activity, duration: workDuration(t, elapsedMs) });
}

/** One option of a choice, and how likely it was. */
export type ChoiceShare = { label: string; share: number };

/**
 * A choice's options, the likeliest first. Options that are as likely keep the question's order,
 * and those the question does not name come after them, by name.
 */
export function choiceShares(
  probabilities: Readonly<Record<string, number>>,
  labels: readonly string[],
): ChoiceShare[] {
  const placeOf = (label: string) => {
    const at = labels.indexOf(label);
    return at === -1 ? labels.length : at;
  };
  const byName = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);
  return Object.entries(probabilities)
    .map(([label, share]) => ({ label, share }))
    .sort(
      (a, b) =>
        b.share - a.share || placeOf(a.label) - placeOf(b.label) || byName(a.label, b.label),
    );
}

/** A level's short name: the words before its colon or dash ("Low: reversible…" → "Low"), when there are few. */
function levelName(label: string): string {
  const head = label.split(/[:—–]\s/)[0]?.trim() ?? '';
  return head && head.length <= 32 && head !== label ? head : label;
}

/** One level of a score: its whole name, its short one, and how likely it was. */
export type ScoreLevel = { label: string; name: string; share: number };

/** A score's levels, the one it is nearest to, and where between them it falls, from 0 to 1. */
export type ScoreReading = { levels: ScoreLevel[]; nearest: number; place: number };

export function scoreReading(
  score: number,
  probabilities: Readonly<Record<string, number>>,
  labels: readonly string[],
): ScoreReading {
  const last = Math.max(labels.length - 1, 0);
  return {
    levels: labels.map((label, level) => ({
      label,
      name: levelName(label),
      share: probabilities[String(level)] ?? 0,
    })),
    nearest: Math.min(last, Math.max(0, Math.round(score))),
    place: labels.length === 0 ? 0 : Math.min(1, Math.max(0, (score + 0.5) / labels.length)),
  };
}

const REASON_LABELS = {
  invalid_json: '@theorem.embedding.empty',
  no_inputs: '@theorem.embedding.empty',
  empty_input: '@theorem.embedding.empty',
  text_off: '@theorem.embedding.text_off',
} as const;

/** What the check says is wrong, about the input it names. */
export function inputIssue(t: LabelText, check: EmbeddingInputCheck, name: string): string | null {
  if (check.ok) return null;
  if (check.reason === 'attachments')
    return `${name}: ${check.issues.map((issue) => attachmentIssueText(issue)).join(' ')}`;
  if (check.reason === 'too_many_inputs')
    return t('@theorem.embedding.too_many', { max: check.max });
  return t(REASON_LABELS[check.reason], { name });
}

/** Where the embedded documents stand for a search: as embedded, changed since, or embedded by another model. */
export type IndexState = 'fresh' | 'stale' | 'model';

export function indexStanding(
  isSame: boolean,
  indexedModel?: string,
  queriedModel?: string,
): IndexState {
  if (indexedModel === undefined) return 'fresh';
  // why: A query from another model than the index's is in another space; no score between them means anything.
  if (queriedModel !== undefined && queriedModel !== indexedModel) return 'model';
  return isSame ? 'fresh' : 'stale';
}

/** What stands between a query and a search: what is wrong with it, else with the index. */
export function searchStanding(t: LabelText, index: IndexState, issue?: string): RequestStanding {
  if (issue !== undefined) return { isReady: false, note: issue };
  if (index === 'stale') return { isReady: false, note: t('@theorem.embedding.stale') };
  if (index === 'model') return { isReady: false, note: t('@theorem.embedding.remodelled') };
  return { isReady: true };
}

/** The line while documents are embedded: which one it is on, once that is known. */
export function indexingLine(t: LabelText, progress?: { done: number; total: number }): string {
  if (!progress) return t('@theorem.embedding.indexing');
  return t('@theorem.embedding.indexing_progress', {
    done: Math.min(progress.done + 1, progress.total),
    total: progress.total,
  });
}

/** The file types the documents take: the profile's attachments, and text files where it takes text. */
export function documentFileTypes(takesText: boolean, attachments?: readonly string[]): string[] {
  return [...(attachments ?? []), ...(takesText ? ['text/*', '.md', '.csv', '.json'] : [])];
}

/** What the documents card holds: whether its JSON reads, and how many documents and requests it makes. */
export type DocumentsRead = { isInvalid: boolean; count: number; requests: number; issue?: string };

/** Whether the documents can be embedded, and what they lack or how many requests they make. */
export function documentsStanding(
  t: LabelText,
  documents: DocumentsRead,
): Required<RequestStanding> {
  if (documents.isInvalid) return { isReady: false, note: t('@theorem.embedding.invalid_json') };
  if (documents.count === 0) return { isReady: false, note: t('@theorem.embedding.no_documents') };
  if (documents.issue !== undefined) return { isReady: false, note: documents.issue };
  const { count, requests } = documents;
  return { isReady: true, note: t('@theorem.embedding.ready', { count, requests }) };
}

/** A document as a list names it. */
export type NamedDocument = { words: string; hasFile: boolean; from?: string };

/** What a list calls a document: its words, else its file's name, else its number. */
export function documentName(t: LabelText, document: NamedDocument, number: number): string {
  if (!document.hasFile || document.words) return document.words;
  return document.from || t('@theorem.embedding.document', { number });
}

/** A file's type and size. One the provider holds has no size here. */
export function inputFileDetail(
  t: LabelText,
  locale: string,
  mimeType: string,
  byteLength?: number,
): string {
  const size =
    byteLength === undefined ? t('@theorem.embedding.held_file') : bytesText(locale, byteLength);
  return `${mimeType} · ${size}`;
}

/** How many of a source's pieces its group shows. */
const PREVIEWED = 3;

/** An added document that is words: its place among the documents, and the file it came from. */
export type AddedWords = { index: number; from?: string };

/** The added documents that came from one file, or from the JSON. */
export type DocumentGroup = {
  source: string;
  label: string;
  documents: AddedWords[];
  /** The few it shows. */
  shown: AddedWords[];
  /** How many more there are, in words. */
  more?: string;
};

/** Documents that are words, by the file each came from, in the order each file first appears. */
export function documentGroups(t: LabelText, added: readonly AddedWords[]): DocumentGroup[] {
  const groups = new Map<string, AddedWords[]>();
  for (const document of added) {
    const source = document.from
      ? t('@theorem.embedding.from_file', { name: document.from })
      : t('@theorem.embedding.from_json');
    const held = groups.get(source);
    if (held) held.push(document);
    else groups.set(source, [document]);
  }
  return [...groups].map(([source, documents]) => {
    const count = documents.length;
    return {
      source,
      label: t('@theorem.embedding.group', { source, count }),
      documents,
      shown: documents.slice(0, PREVIEWED),
      ...(count > PREVIEWED
        ? { more: t('@theorem.embedding.more', { count: count - PREVIEWED }) }
        : {}),
    };
  });
}

/**
 * How long a wait stays blank before it says so, in milliseconds. Most waits (a profile describing
 * itself, a switch to another agent) end sooner, and the place changes straight to what it waited
 * for.
 */
export const QUIET_WAIT_MS = 300;
