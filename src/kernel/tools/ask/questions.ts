import { z } from 'zod';
import { labelText } from '../../../guardrails/labels.ts';
import type { Equals } from '../../util/exact-type.ts';

/** Every kind of question `ask_user_question` can put to the user. */
export const ASK_QUESTION_KINDS = [
  'text',
  'textarea',
  'confirm',
  'single_select',
  'multi_select',
  'entity_picker',
  'scale',
  'number',
  'date',
  'ranking',
  'allocation',
  'constraint_list',
  'image_upload',
] as const;
/** One of {@linkcode ASK_QUESTION_KINDS}. */
export type AskQuestionKind = (typeof ASK_QUESTION_KINDS)[number];

/** The kinds whose answer the user may give, or add to, in their own words ("Something else"). */
export const ASK_SOMETHING_ELSE_KINDS = [
  'confirm',
  'single_select',
  'multi_select',
  'entity_picker',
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
/** The most images one `image_upload` question can take. */
const ASK_MAX_IMAGES = 12;
/** The fewest and most boxes an `allocation` question draws: `total / step`. */
const ASK_ALLOCATION_BOXES = { min: 4, max: 16 } as const;
/** The stops on a `scale` question: 1 to 5. */
export const ASK_SCALE_STOPS = 5;

const text = z.string().trim().min(1);
/**
 * Words the model may leave out. Blank is left out too.
 * probed 2026-12-17: a model wrote `"description": ""` for a question it gave no line, and the
 * card was refused for it.
 */
export const askOptionalText = z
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
    id: askIdSchema,
    label: text,
    description: askOptionalText,
  })
  .describe(labelText('ask.written_option'));
true satisfies Equals<z.infer<typeof askWrittenOption>, AskWrittenOption>;
/** The schema an option written in words parses against. */
export const askWrittenOptionSchema: z.ZodType<AskWrittenOption> = askWrittenOption;

/** The schema of a written option that must say a line about itself (`entity_picker`). */
export const askDescribedOptionSchema: z.ZodType<AskWrittenOption> = askWrittenOption
  .extend({ description: text })
  .describe(labelText('ask.written_option'));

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
  | (AskQuestionBase & { kind: 'text'; placeholder?: string })
  | (AskQuestionBase & { kind: 'textarea'; placeholder?: string })
  | (AskQuestionBase & {
      kind: 'confirm';
      /** Exactly two: the user's two answers, in your words. */
      options: O[];
    })
  | (AskQuestionBase & { kind: 'single_select'; options: O[] })
  | (AskQuestionBase & { kind: 'multi_select'; options: O[] })
  | (AskQuestionBase & { kind: 'entity_picker'; options: O[] })
  | (AskQuestionBase & { kind: 'scale'; minLabel: string; maxLabel: string })
  | (AskQuestionBase & {
      kind: 'number';
      min: number;
      max: number;
      step: number;
      /** The number the empty field shows, a likely answer; from min to max, on a step. */
      placeholder?: number;
    })
  | (AskQuestionBase & { kind: 'date'; min?: string; max?: string })
  | (AskQuestionBase & { kind: 'ranking'; options: O[] })
  | (AskQuestionBase & { kind: 'allocation'; options: O[]; total: number; step: number })
  | (AskQuestionBase & { kind: 'constraint_list'; options: O[] })
  | (AskQuestionBase & {
      kind: 'image_upload';
      min: number;
      max: number;
      /** Named places to put pictures, such as one per plant. Without slots, one place takes them all. */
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
  imageRange: 'min must not be above max', // labels-exempt: model-facing schema issue, read with the tool's input error
  uniqueQuestions: 'Each question needs its own id', // labels-exempt: model-facing schema issue, read with the tool's input error
} as const;

/** What makes two options the same option: its id, or for a reference, `kind:id` (a resolved option's id). */
function askOptionKey(option: AskOptionInput | AskOption): string {
  return 'label' in option ? option.id : `${option.ref.kind}:${option.ref.id}`;
}

function uniqueOptions<O extends AskOptionInput | AskOption>(options: readonly O[]): boolean {
  return new Set(options.map(askOptionKey)).size === options.length;
}

/** What the model reads on a question of `kind`: what it is for, its fields' rules, and its answer. */
function kindWords(kind: AskQuestionKind): string {
  return labelText(`ask.kind_${kind}`);
}

/**
 * The zod schema for each question kind, built over one option schema. The tool builds its input
 * from these with the model's option schema, and the card from them with the shown option's schema.
 * `pickerOption` is the option an `entity_picker` takes, where it asks more than `option` does.
 */
export function askQuestionSchemas<O extends AskOptionInput | AskOption>(
  option: z.ZodType<O>,
  pickerOption: z.ZodType<O> = option,
) {
  const base = { id: askIdSchema, label: text, description: askOptionalText };
  const optionsOf = (one: z.ZodType<O>, min: number, max: number) =>
    z.array(one).min(min).max(max).refine(uniqueOptions, { message: RULE.uniqueOptions });
  const options = optionsOf(option, 2, ASK_MAX_OPTIONS);
  return {
    text: z
      .strictObject({ ...base, kind: z.literal('text'), placeholder: askOptionalText })
      .describe(kindWords('text')),
    textarea: z
      .strictObject({ ...base, kind: z.literal('textarea'), placeholder: askOptionalText })
      .describe(kindWords('textarea')),
    confirm: z
      .strictObject({ ...base, kind: z.literal('confirm'), options: optionsOf(option, 2, 2) })
      .describe(kindWords('confirm')),
    single_select: z
      .strictObject({ ...base, kind: z.literal('single_select'), options })
      .describe(kindWords('single_select')),
    multi_select: z
      .strictObject({ ...base, kind: z.literal('multi_select'), options })
      .describe(kindWords('multi_select')),
    entity_picker: z
      .strictObject({
        ...base,
        kind: z.literal('entity_picker'),
        options: optionsOf(pickerOption, 2, ASK_MAX_OPTIONS),
      })
      .describe(kindWords('entity_picker')),
    scale: z
      .strictObject({
        ...base,
        kind: z.literal('scale'),
        minLabel: text,
        maxLabel: text,
      })
      .describe(kindWords('scale')),
    number: z
      .strictObject({
        ...base,
        kind: z.literal('number'),
        min: z.number().finite(),
        max: z.number().finite(),
        step: z.number().finite().positive(),
        placeholder: z.number().finite().optional(),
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
        min: isoDate.optional(),
        max: isoDate.optional(),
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
        total: z.number().int().positive(),
        step: z.number().int().positive(),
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
    image_upload: z
      .strictObject({
        ...base,
        kind: z.literal('image_upload'),
        min: z.number().int().min(0).max(ASK_MAX_IMAGES),
        max: z.number().int().min(1).max(ASK_MAX_IMAGES),
        slots: options.optional(),
      })
      .refine((q) => q.min <= q.max, { message: RULE.imageRange })
      .describe(kindWords('image_upload')),
  } satisfies Record<AskQuestionKind, z.ZodType>;
}

const shown = askQuestionSchemas(askOption);
const askQuestion = z.discriminatedUnion('kind', [
  shown.text,
  shown.textarea,
  shown.confirm,
  shown.single_select,
  shown.multi_select,
  shown.entity_picker,
  shown.scale,
  shown.number,
  shown.date,
  shown.ranking,
  shown.allocation,
  shown.constraint_list,
  shown.image_upload,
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
  /** A few words naming what the questions are for. */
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

/** The options of a question, or its slots for `image_upload`: what an answer may name. */
export function askChoicesOf(question: AskQuestion): readonly AskOption[] {
  if (question.kind === 'image_upload') return question.slots ?? [];
  return 'options' in question ? question.options : [];
}

/** `question` with each option (and each slot of an `image_upload`) turned by `map`. */
export function askMapOptions<A, B>(
  question: AskQuestionOf<A>,
  map: (option: A) => B,
): AskQuestionOf<B> {
  switch (question.kind) {
    case 'text':
    case 'textarea':
    case 'scale':
    case 'number':
    case 'date':
      return question;
    case 'confirm':
    case 'single_select':
    case 'multi_select':
    case 'entity_picker':
    case 'ranking':
    case 'allocation':
    case 'constraint_list':
      return { ...question, options: question.options.map(map) };
    case 'image_upload': {
      const { slots, ...rest } = question;
      return slots ? { ...rest, slots: slots.map(map) } : rest;
    }
  }
}
