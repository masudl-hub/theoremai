import { z } from 'zod';
import type { Equals } from '../../util/exact-type.ts';
import {
  ASK_QUESTION_KINDS,
  ASK_SCALE_STOPS,
  type AskAllows,
  type AskCard,
  type AskQuestion,
  type AskQuestionKind,
  type AskSomethingElseKind,
  askChoicesOf,
  askNumberFits,
  askTakesSomethingElse,
} from './questions.ts';

/**
 * A photo or video the user gave, by its place among the files of the message that answers
 * (`TurnInput.attachments`), counted from 0: never its bytes or an address of its own.
 */
export interface AskUpload {
  attachment: number;
  /** The slot it was put in: given exactly when the question has slots. */
  slotId?: string;
}
const askUpload = z.strictObject({
  attachment: z.number().int().min(0),
  slotId: z.string().min(1).optional(),
});
true satisfies Equals<z.infer<typeof askUpload>, AskUpload>;

/** The days a `date` answer picks, from `start` to `end`. */
export interface AskDates {
  start: string;
  end: string;
}

/** Which options a `constraint_list` answer marks hard (never break) and soft (prefer). */
export interface AskConstraints {
  hard: string[];
  soft: string[];
}

/** The value of an answer, by its question's kind. Option ids name the question's options. */
export interface AskAnswerValues {
  textarea: string;
  /** The ids picked: one, or one or more when the question takes `multiple`. */
  select: string[];
  /** A stop from 1 to {@linkcode ASK_SCALE_STOPS}. */
  scale: number;
  number: number;
  /** `YYYY-MM-DD` each. One date is a start and an end that are the same day. */
  date: AskDates;
  /** Option ids, most important first. */
  ranking: string[];
  /** Amount per option id; the amounts add up to the question's `total`. */
  allocation: Record<string, number>;
  constraint_list: AskConstraints;
  media_upload: AskUpload[];
}

/** An answer with a value. A kind that takes the user's own words may carry them too. */
export type AskAnswered<K extends AskQuestionKind> = K extends AskSomethingElseKind
  ? {
      questionId: string;
      kind: K;
      mode: 'answered';
      value: AskAnswerValues[K];
      somethingElse?: string;
    }
  : { questionId: string; kind: K; mode: 'answered'; value: AskAnswerValues[K] };

/** The user left the question to the model ("You decide"). */
export interface AskAgentDecides<K extends AskQuestionKind> {
  questionId: string;
  kind: K;
  mode: 'agent_decides';
}

/** The user answered only in their own words ("Something else"). */
export interface AskSomethingElse<K extends AskSomethingElseKind> {
  questionId: string;
  kind: K;
  mode: 'something_else';
  text: string;
}

/** Every answer a question of kind `K` can get. */
export type AskAnswerOf<K extends AskQuestionKind> =
  | AskAnswered<K>
  | AskAgentDecides<K>
  | (K extends AskSomethingElseKind ? AskSomethingElse<K> : never);

/** One answer, paired with its question by `questionId` and `kind`. */
export type AskAnswer = { [K in AskQuestionKind]: AskAnswerOf<K> }[AskQuestionKind];

const words = z.string().trim().min(1);
const optionId = z.string().min(1);
const optionIds = z.array(optionId).min(1);
const isoDay = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const values = {
  textarea: words,
  select: optionIds,
  scale: z.number().int().min(1).max(ASK_SCALE_STOPS),
  number: z.number().finite(),
  date: z.strictObject({ start: isoDay, end: isoDay }),
  ranking: optionIds,
  allocation: z.record(optionId, z.number().int().min(0)),
  constraint_list: z.strictObject({ hard: z.array(optionId), soft: z.array(optionId) }),
  media_upload: z.array(askUpload),
} satisfies { [K in AskQuestionKind]: z.ZodType<AskAnswerValues[K]> };

function answerSchemas(kind: AskQuestionKind): z.ZodType[] {
  const head = { questionId: z.string().min(1), kind: z.literal(kind) };
  const ownWords = askTakesSomethingElse(kind);
  return [
    z.strictObject({
      ...head,
      mode: z.literal('answered'),
      value: values[kind],
      ...(ownWords ? { somethingElse: words.optional() } : {}),
    }),
    z.strictObject({ ...head, mode: z.literal('agent_decides') }),
    ...(ownWords
      ? [z.strictObject({ ...head, mode: z.literal('something_else'), text: words })]
      : []),
  ];
}

/** The schema one answer parses against. Whether it fits its question is {@linkcode askAnswerIssues}. */
// invariant: built from `values` and the kinds' own-words rule, the same two facts `AskAnswer` is built
// from; tests/kernel/ask.test.ts parses every kind and mode, since zod cannot infer the mapped type.
export const askAnswerSchema: z.ZodType<AskAnswer> = z.union(
  ASK_QUESTION_KINDS.flatMap(answerSchemas) as [z.ZodType, z.ZodType, ...z.ZodType[]],
) as z.ZodType<AskAnswer>;

/**
 * What the user sent back for one `ask_user_question` call: their answers, or that they skipped
 * the questions. `callId` names the call that asked.
 */
export type AskResponse =
  | { callId: string; status: 'answered'; answers: AskAnswer[] }
  | { callId: string; status: 'skipped' };
/** The schema a response parses against. */
export const askResponseSchema: z.ZodType<AskResponse> = z.discriminatedUnion('status', [
  z.strictObject({
    callId: z.string().min(1),
    status: z.literal('answered'),
    answers: z.array(askAnswerSchema),
  }),
  z.strictObject({ callId: z.string().min(1), status: z.literal('skipped') }),
]);

/** Why a response does not answer its card. */
export const ASK_ISSUE_CODES = [
  /** The response answers another call than the one waiting. */
  'wrong_call',
  /** The response skips a card that may not be skipped. */
  'skip_not_allowed',
  /** The card has no question with this id. */
  'unknown_question',
  /** The answer's kind is not its question's. */
  'kind_mismatch',
  /** Two answers name the same question. */
  'duplicate',
  /** A question has no answer. */
  'missing',
  /** The answer names an option the question does not offer. */
  'unknown_option',
  /** An option is named twice, or in both lists of a constraint answer. */
  'repeated_option',
  /** More than one option picked where the question takes one. */
  'one_option',
  /** A range that ends before it starts, or two days where the question takes one date. */
  'date_span',
  /** A number or date outside the question's range, or off its step. */
  'out_of_range',
  /** Allocation amounts that are off its step or do not add up to its total. */
  'total_mismatch',
  /** A constraint answer that marks no option. */
  'empty',
  /** Fewer or more files than the question takes. */
  'upload_count',
  /** A file put in a slot the question does not have, or in none where the question has slots. */
  'upload_slot',
  /** An answer names a file the message does not have, one that is not a photo or video, or one another answer names. */
  'unknown_attachment',
  /** The message has a file no answer names. */
  'unnamed_attachment',
  /** "You decide" or "Something else" where the card does not allow it. */
  'not_allowed',
] as const;
/** One of {@linkcode ASK_ISSUE_CODES}. */
export type AskIssueCode = (typeof ASK_ISSUE_CODES)[number];

/** One way a response does not answer its card: `questionId` names the answer, when it is one. */
export interface AskIssue {
  code: AskIssueCode;
  questionId?: string;
}

function namesOptions(ids: readonly string[], known: ReadonlySet<string>): AskIssueCode | null {
  if (ids.some((id) => !known.has(id))) return 'unknown_option';
  if (new Set(ids).size !== ids.length) return 'repeated_option';
  return null;
}

function selectIssue(
  question: AskQuestion,
  value: readonly string[],
  known: ReadonlySet<string>,
): AskIssueCode | null {
  if (question.kind !== 'select') return 'kind_mismatch';
  if (!question.multiple && value.length > 1) return 'one_option';
  return namesOptions(value, known);
}

function numberIssue(question: AskQuestion, value: number): AskIssueCode | null {
  if (question.kind !== 'number') return 'kind_mismatch';
  return askNumberFits(question, value) ? null : 'out_of_range';
}

function dateIssue(question: AskQuestion, value: AskDates): AskIssueCode | null {
  if (question.kind !== 'date') return 'kind_mismatch';
  if (value.end < value.start || (!question.range && value.end !== value.start)) {
    return 'date_span';
  }
  const after = question.min !== undefined && value.start < question.min;
  const before = question.max !== undefined && value.end > question.max;
  return after || before ? 'out_of_range' : null;
}

function allocationIssue(
  question: AskQuestion,
  value: Record<string, number>,
  known: ReadonlySet<string>,
): AskIssueCode | null {
  if (question.kind !== 'allocation') return 'kind_mismatch';
  const named = namesOptions(Object.keys(value), known);
  if (named) return named;
  const amounts = Object.values(value);
  const sum = amounts.reduce((total, amount) => total + amount, 0);
  const stepped = amounts.every((amount) => amount % question.step === 0);
  return stepped && sum === question.total ? null : 'total_mismatch';
}

function constraintIssue(value: AskConstraints, known: ReadonlySet<string>): AskIssueCode | null {
  const { hard, soft } = value;
  if (hard.length + soft.length === 0) return 'empty';
  return namesOptions([...hard, ...soft], known);
}

function uploadIssue(
  question: AskQuestion,
  value: readonly AskUpload[],
  known: ReadonlySet<string>,
): AskIssueCode | null {
  if (question.kind !== 'media_upload') return 'kind_mismatch';
  // invariant: a question with slots puts each file in one of them, so its answer words each file under a slot.
  const slotted = value.every((upload) =>
    question.slots
      ? upload.slotId !== undefined && known.has(upload.slotId)
      : upload.slotId === undefined,
  );
  if (!slotted) return 'upload_slot';
  return value.length >= question.min && value.length <= question.max ? null : 'upload_count';
}

/** What is wrong with a value for `question`, or `null` when it fits. */
function valueIssue(question: AskQuestion, answer: AskAnswer): AskIssueCode | null {
  if (answer.mode !== 'answered') return null;
  const known = new Set(askChoicesOf(question).map((option) => option.id));
  switch (answer.kind) {
    case 'textarea':
    case 'scale':
      return null;
    case 'select':
      return selectIssue(question, answer.value, known);
    case 'ranking':
      return namesOptions(answer.value, known);
    case 'number':
      return numberIssue(question, answer.value);
    case 'date':
      return dateIssue(question, answer.value);
    case 'allocation':
      return allocationIssue(question, answer.value, known);
    case 'constraint_list':
      return constraintIssue(answer.value, known);
    case 'media_upload':
      return uploadIssue(question, answer.value, known);
  }
}

/**
 * Every way `answers` does not fit `card`: each question answered once, by an answer of its kind,
 * naming only its options and staying inside its range. Empty when they fit.
 */
export function askAnswerIssues(card: AskCard, answers: readonly AskAnswer[]): AskIssue[] {
  const questions = new Map(card.questions.map((question) => [question.id, question]));
  const seen = new Set<string>();
  const issues: AskIssue[] = [];
  for (const answer of answers) {
    const question = questions.get(answer.questionId);
    const issue = !question
      ? 'unknown_question'
      : seen.has(answer.questionId)
        ? 'duplicate'
        : question.kind !== answer.kind
          ? 'kind_mismatch'
          : valueIssue(question, answer);
    seen.add(answer.questionId);
    if (issue) issues.push({ questionId: answer.questionId, code: issue });
  }
  for (const question of card.questions) {
    if (!seen.has(question.id)) issues.push({ questionId: question.id, code: 'missing' });
  }
  return issues;
}

/** The card a call is waiting on: its call id, the questions, and what the user may do. */
export interface AskAsked {
  callId: string;
  card: AskCard;
  allows: AskAllows;
}

function allowedIssue(answer: AskAnswer, allows: AskAllows): AskIssue | null {
  const ownWords =
    answer.mode === 'something_else' ||
    (answer.mode === 'answered' && 'somethingElse' in answer && answer.somethingElse !== undefined);
  const refused =
    (answer.mode === 'agent_decides' && !allows.agentDecides) ||
    (ownWords && !allows.somethingElse);
  return refused ? { questionId: answer.questionId, code: 'not_allowed' } : null;
}

/** A file of the message that answers: what kind of file it is. */
export interface AskSentFile {
  mimeType: string;
}

/** Whether an upload takes a file of `mimeType`: a photo or a video. */
export function askUploadTakes(mimeType: string): boolean {
  return /^(image|video)\//.test(mimeType);
}

/**
 * How the answers' uploads fit the message's `files`: each names a photo or video of the message
 * that no other names, and every file of the message is named. A skip names none.
 */
function attachmentIssues(response: AskResponse, files: readonly AskSentFile[]): AskIssue[] {
  const named = new Set<number>();
  const issues: AskIssue[] = [];
  for (const answer of response.status === 'answered' ? response.answers : []) {
    if (answer.kind !== 'media_upload' || answer.mode !== 'answered') continue;
    for (const { attachment } of answer.value) {
      const file = files[attachment];
      if (named.has(attachment) || !file || !askUploadTakes(file.mimeType)) {
        issues.push({ questionId: answer.questionId, code: 'unknown_attachment' });
      }
      named.add(attachment);
    }
  }
  const unnamed = files.some((_, at) => !named.has(at));
  return unnamed ? [...issues, { code: 'unnamed_attachment' }] : issues;
}

/**
 * Every way `response`, sent with `files`, does not answer `asked`: the call it names, a skip the
 * card does not allow, an answer mode it does not allow, each answer that does not fit
 * (`askAnswerIssues`), and uploads that do not pair with the message's files. Empty when it answers.
 */
export function askResponseIssues(
  asked: AskAsked,
  response: AskResponse,
  files: readonly AskSentFile[],
): AskIssue[] {
  if (response.callId !== asked.callId) return [{ code: 'wrong_call' }];
  if (response.status === 'skipped') {
    const skip = asked.allows.skip ? [] : [{ code: 'skip_not_allowed' as const }];
    return [...skip, ...attachmentIssues(response, files)];
  }
  const refused = response.answers.flatMap((answer) => allowedIssue(answer, asked.allows) ?? []);
  return [
    ...refused,
    ...askAnswerIssues(asked.card, response.answers),
    ...attachmentIssues(response, files),
  ];
}
