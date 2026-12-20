import { z } from 'zod';
import { labelText } from '../../../guardrails/labels.ts';
import type { Equals } from '../../util/exact-type.ts';

/** Every kind of question `ask_user_question` can put to the user. */
export const ASK_QUESTION_KINDS = [
  'textarea',
  'select',
  'scale',
  'number',
  'date',
  'ranking',
  'allocation',
  'constraint_list',
  'media_upload',
] as const;
/** One of {@linkcode ASK_QUESTION_KINDS}. */
export type AskQuestionKind = (typeof ASK_QUESTION_KINDS)[number];

/** The kinds whose answer the user may give, or add to, in their own words ("Something else"). */
export const ASK_SOMETHING_ELSE_KINDS = [
  'select',
  'scale',
  'number',
  'date',
  'ranking',
  'allocation',
  'constraint_list',
] as const satisfies readonly AskQuestionKind[];
/** One of {@linkcode ASK_SOMETHING_ELSE_KINDS}. */
export type AskSomethingElseKind = (typeof ASK_SOMETHING_ELSE_KINDS)[number];

/** The most questions one call can ask. */
export const ASK_MAX_QUESTIONS = 12;
/** The most options one question can offer. */
const ASK_MAX_OPTIONS = 12;
/** The most photos and videos one `media_upload` question can take. */
const ASK_MAX_UPLOADS = 12;
/** The fewest and most boxes an `allocation` question draws: `total / step`. */
const ASK_ALLOCATION_BOXES = { min: 4, max: 20 } as const;
/** The stops on a `scale` question: 1 to 5. */
export const ASK_SCALE_STOPS = 5;

const text: z.ZodString = z.string().trim().min(1);
/**
 * Words the model may leave out. Blank is left out too.
 * probed 2026-12-17: a model wrote `"description": ""` for a question it gave no line, and the
 * card was refused for it.
 */
export const askOptionalText: z.ZodOptional<
  z.ZodPipe<
    z.ZodPipe<z.ZodString, z.ZodTransform<string | undefined, string>>,
    z.ZodOptional<z.ZodString>
  >
> = z
  .string()
  .trim()
  .transform((words) => words || undefined)
  .pipe(text.optional())
  .optional();
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
/** A question or option id: short, and safe to write in a key. */
export const askIdSchema: z.ZodType<string> = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

/** An option the model writes in words. */
export interface AskWrittenOption {
  id: string;
  label: string;
  description?: string;
}
const askWrittenOption = z
  .strictObject({
    id: askIdSchema.describe(labelText('ask.field_option_id')),
    label: text.describe(labelText('ask.field_option_label')),
    description: askOptionalText.describe(labelText('ask.field_option_description')),
  })
  .describe(labelText('ask.written_option'));
true satisfies Equals<z.infer<typeof askWrittenOption>, AskWrittenOption>;
/** The schema an option written in words parses against. */
export const askWrittenOptionSchema: z.ZodType<AskWrittenOption> = askWrittenOption;

/**
 * An option the model names by one of the host's objects. The host's resolver for `kind` gives
 * the words and picture the user sees; the model cannot.
 */
export interface AskRefOption {
  ref: { kind: string; id: string };
}

/** An option as the model writes it: in words, or by reference. */
export type AskOptionInput = AskWrittenOption | AskRefOption;

/** A picture beside an option, by reference: the host's own address for it. */
export interface AskOptionImage {
  uri: string;
  mimeType: string;
  alt?: string;
}
const askOptionImage = z.strictObject({
  uri: text,
  mimeType: text,
  alt: askOptionalText,
});
true satisfies Equals<z.infer<typeof askOptionImage>, AskOptionImage>;

/**
 * An option as the user sees it. A resolved option keeps the reference it came from; its `id`
 * is the reference's `kind:id`.
 */
export interface AskOption {
  id: string;
  label: string;
  description?: string;
  image?: AskOptionImage;
  ref?: { kind: string; id: string };
}
const askOption = z.strictObject({
  id: z.string().min(1),
  label: text,
  description: askOptionalText,
  image: askOptionImage.optional(),
  ref: z.strictObject({ kind: askIdSchema, id: z.string().min(1) }).optional(),
});
true satisfies Equals<z.infer<typeof askOption>, AskOption>;

/** Fields every question carries. */
export interface AskQuestionBase {
  id: string;
  /** The question, as the user reads it. */
  label: string;
  /** One line under the question. */
  description?: string;
}

/** The questions, by kind, with options of type `O`. */
export type AskQuestionOf<O> =
  | (AskQuestionBase & { kind: 'textarea'; placeholder?: string })
  | (AskQuestionBase & {
      kind: 'select';
      options: O[];
      /** The user may pick more than one option. Without it, they pick one. */
      multiple?: boolean;
    })
  | (AskQuestionBase & { kind: 'scale'; minLabel: string; maxLabel: string })
  | (AskQuestionBase & {
      kind: 'number';
      min: number;
      max: number;
      step: number;
      /** The number the empty field shows, a likely answer; from min to max, on a step. */
      placeholder?: number;
    })
  | (AskQuestionBase & {
      kind: 'date';
      min?: string;
      max?: string;
      /** The user picks a start and an end date. Without it, they pick one date. */
      range?: boolean;
    })
  | (AskQuestionBase & { kind: 'ranking'; options: O[] })
  | (AskQuestionBase & { kind: 'allocation'; options: O[]; total: number; step: number })
  | (AskQuestionBase & { kind: 'constraint_list'; options: O[] })
  | (AskQuestionBase & {
      kind: 'media_upload';
      min: number;
      max: number;
      /** Named places to put photos and videos, such as one per plant. Without slots, one place takes them all. */
      slots?: O[];
    });

/** A question as the user sees it: every option resolved. */
export type AskQuestion = AskQuestionOf<AskOption>;
/** A question as the model writes it. */
export type AskQuestionInput = AskQuestionOf<AskOptionInput>;

/** The issue's message for each rule a question can break. */
const RULE = {
  uniqueOptions: 'Each option of a question needs its own id', // labels-exempt: model-facing schema issue, read with the tool's input error
  numberRange: 'min must be below max, and step must fit between them', // labels-exempt: model-facing schema issue, read with the tool's input error
  numberPlaceholder: 'placeholder must be from min to max, on a step from min', // labels-exempt: model-facing schema issue, read with the tool's input error
  dateRange: 'min must not be after max', // labels-exempt: model-facing schema issue, read with the tool's input error
  allocationStep: `step must divide total into ${ASK_ALLOCATION_BOXES.min} to ${ASK_ALLOCATION_BOXES.max} boxes`, // labels-exempt: model-facing schema issue, read with the tool's input error
  uploadRange: 'min must not be above max', // labels-exempt: model-facing schema issue, read with the tool's input error
  uniqueQuestions: 'Each question needs its own id', // labels-exempt: model-facing schema issue, read with the tool's input error
} as const;

/** What makes two options the same option: its id, or for a reference, `kind:id` (a resolved option's id). */
function askOptionKey(option: AskOptionInput | AskOption): string {
  return 'label' in option ? option.id : `${option.ref.kind}:${option.ref.id}`;
}

function uniqueOptions<O extends AskOptionInput | AskOption>(options: readonly O[]): boolean {
  return new Set(options.map(askOptionKey)).size === options.length;
}

/** What the model reads on a question of `kind`: what it asks for, and its answer. Each field says its own rules. */
function kindWords(kind: AskQuestionKind): string {
  return labelText(`ask.kind_${kind}`);
}

/**
 * The zod schema for each question kind, built over one option schema. The tool builds its input
 * from these with the model's option schema, and the card from them with the shown option's schema.
 */
export function askQuestionSchemas<O extends AskOptionInput | AskOption>(option: z.ZodType<O>) {
  const base = {
    id: askIdSchema.describe(labelText('ask.field_question_id')),
    label: text.describe(labelText('ask.field_question_label')),
    description: askOptionalText.describe(labelText('ask.field_question_description')),
  };
  const optionsOf = (one: z.ZodType<O>, min: number, max: number) =>
    z.array(one).min(min).max(max).refine(uniqueOptions, { message: RULE.uniqueOptions });
  const options = optionsOf(option, 2, ASK_MAX_OPTIONS).describe(labelText('ask.field_options'));
  const slots = optionsOf(option, 2, ASK_MAX_OPTIONS).describe(labelText('ask.field_slots'));
  return {
    textarea: z
      .strictObject({
        ...base,
        kind: z.literal('textarea'),
        placeholder: askOptionalText.describe(labelText('ask.field_textarea_placeholder')),
      })
      .describe(kindWords('textarea')),
    select: z
      .strictObject({
        ...base,
        kind: z.literal('select'),
        options,
        multiple: z.boolean().optional().describe(labelText('ask.field_multiple')),
      })
      .describe(kindWords('select')),
    scale: z
      .strictObject({
        ...base,
        kind: z.literal('scale'),
        minLabel: text.describe(labelText('ask.field_min_label')),
        maxLabel: text.describe(labelText('ask.field_max_label')),
      })
      .describe(kindWords('scale')),
    number: z
      .strictObject({
        ...base,
        kind: z.literal('number'),
        min: z.number().finite().describe(labelText('ask.field_number_min')),
        max: z.number().finite().describe(labelText('ask.field_number_max')),
        step: z.number().finite().positive().describe(labelText('ask.field_number_step')),
        placeholder: z
          .number()
          .finite()
          .optional()
          .describe(labelText('ask.field_number_placeholder')),
      })
      .refine((q) => q.min < q.max && q.step <= q.max - q.min, { message: RULE.numberRange })
      .refine((q) => q.placeholder === undefined || askNumberFits(q, q.placeholder), {
        message: RULE.numberPlaceholder,
      })
      .describe(kindWords('number')),
    date: z
      .strictObject({
        ...base,
        kind: z.literal('date'),
        min: isoDate.optional().describe(labelText('ask.field_date_min')),
        max: isoDate.optional().describe(labelText('ask.field_date_max')),
        range: z.boolean().optional().describe(labelText('ask.field_range')),
      })
      .refine((q) => !q.min || !q.max || q.min <= q.max, { message: RULE.dateRange })
      .describe(kindWords('date')),
    ranking: z
      .strictObject({ ...base, kind: z.literal('ranking'), options })
      .describe(kindWords('ranking')),
    allocation: z
      .strictObject({
        ...base,
        kind: z.literal('allocation'),
        options,
        total: z.number().int().positive().describe(labelText('ask.field_total')),
        step: z.number().int().positive().describe(labelText('ask.field_allocation_step')),
      })
      .refine(
        (q) =>
          q.total % q.step === 0 &&
          q.total / q.step >= ASK_ALLOCATION_BOXES.min &&
          q.total / q.step <= ASK_ALLOCATION_BOXES.max,
        { message: RULE.allocationStep },
      )
      .describe(kindWords('allocation')),
    constraint_list: z
      .strictObject({ ...base, kind: z.literal('constraint_list'), options })
      .describe(kindWords('constraint_list')),
    media_upload: z
      .strictObject({
        ...base,
        kind: z.literal('media_upload'),
        min: z
          .number()
          .int()
          .min(0)
          .max(ASK_MAX_UPLOADS)
          .describe(labelText('ask.field_upload_min')),
        max: z
          .number()
          .int()
          .min(1)
          .max(ASK_MAX_UPLOADS)
          .describe(labelText('ask.field_upload_max')),
        slots: slots.optional(),
      })
      .refine((q) => q.min <= q.max, { message: RULE.uploadRange })
      .describe(kindWords('media_upload')),
  } satisfies Record<AskQuestionKind, z.ZodType>;
}

const shown = askQuestionSchemas(askOption);
const askQuestion = z.discriminatedUnion('kind', [
  shown.textarea,
  shown.select,
  shown.scale,
  shown.number,
  shown.date,
  shown.ranking,
  shown.allocation,
  shown.constraint_list,
  shown.media_upload,
]);
true satisfies Equals<z.infer<typeof askQuestion>, AskQuestion>;
/** The schema a shown question parses against. */
export const askQuestionSchema: z.ZodType<AskQuestion> = askQuestion;

/** What the user may do beyond picking an answer. */
export interface AskAllows {
  /** Leave a question to the model ("You decide"). */
  agentDecides: boolean;
  /** Answer in their own words ("Something else"). */
  somethingElse: boolean;
  /** Skip the questions. */
  skip: boolean;
}
const askAllows = z.strictObject({
  agentDecides: z.boolean(),
  somethingElse: z.boolean(),
  skip: z.boolean(),
});
true satisfies Equals<z.infer<typeof askAllows>, AskAllows>;
/** The schema of what the user may do. */
export const askAllowsSchema: z.ZodType<AskAllows> = askAllows;

/** The card the user answers: the questions, with every option resolved. */
export interface AskCard {
  /** What the questions are about, in a few words that read mid-sentence after "about", such as "your repotting weekend". */
  title: string;
  /** One line before the first question. */
  prompt?: string;
  /** The words on the button that sends the answers. */
  submitLabel?: string;
  questions: AskQuestion[];
}

/** True when every question of `questions` has its own id. */
function askQuestionIdsUnique(questions: readonly { id: string }[]): boolean {
  return new Set(questions.map((q) => q.id)).size === questions.length;
}

/** The questions of one card, from `min` to `max` of them, each with its own id. */
export function askQuestionList<Q extends { id: string }>(
  question: z.ZodType<Q>,
  { min, max }: { min: number; max: number },
) {
  return z
    .array(question)
    .min(min)
    .max(max)
    .refine(askQuestionIdsUnique, { message: RULE.uniqueQuestions })
    .describe(labelText('ask.questions_field'));
}

const askCard = z.strictObject({
  title: text,
  prompt: askOptionalText,
  submitLabel: askOptionalText,
  questions: askQuestionList(askQuestion, { min: 1, max: ASK_MAX_QUESTIONS }),
});
true satisfies Equals<z.infer<typeof askCard>, AskCard>;
/** The schema a card parses against. */
export const askCardSchema: z.ZodType<AskCard> = askCard;

/** True when `value` is an answer a number question takes: from min to max, on a step from min. */
export function askNumberFits(
  question: Pick<Extract<AskQuestion, { kind: 'number' }>, 'min' | 'max' | 'step'>,
  value: number,
): boolean {
  const steps = (value - question.min) / question.step;
  const onStep = Math.abs(steps - Math.round(steps)) < 1e-9;
  return value >= question.min && value <= question.max && onStep;
}

/**
 * The number a number question's empty field shows, and − and + count from: the model's
 * placeholder, else 0 when the question takes it, else min.
 */
export function askNumberStart(
  question: Pick<Extract<AskQuestion, { kind: 'number' }>, 'min' | 'max' | 'step' | 'placeholder'>,
): number {
  if (question.placeholder !== undefined) return question.placeholder;
  return askNumberFits(question, 0) ? 0 : question.min;
}

/** True when a question of `kind` takes words of the user's own ("Something else"). */
export function askTakesSomethingElse(kind: AskQuestionKind): kind is AskSomethingElseKind {
  return (ASK_SOMETHING_ELSE_KINDS as readonly string[]).includes(kind);
}

/** The options of a question, or its slots for `media_upload`: what an answer may name. */
export function askChoicesOf(question: AskQuestion): readonly AskOption[] {
  if (question.kind === 'media_upload') return question.slots ?? [];
  return 'options' in question ? question.options : [];
}

/** `question` with each option (and each slot of a `media_upload`) turned by `map`. */
export function askMapOptions<A, B>(
  question: AskQuestionOf<A>,
  map: (option: A) => B,
): AskQuestionOf<B> {
  switch (question.kind) {
    case 'textarea':
    case 'scale':
    case 'number':
    case 'date':
      return question;
    case 'select':
    case 'ranking':
    case 'allocation':
    case 'constraint_list':
      return { ...question, options: question.options.map(map) };
    case 'media_upload': {
      const { slots, ...rest } = question;
      return slots ? { ...rest, slots: slots.map(map) } : rest;
    }
  }
}
