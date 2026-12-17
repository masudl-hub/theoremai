import { z } from 'zod';
import { labelText } from '../../guardrails/labels.ts';
import { TheoremError } from '../../guardrails/theorem-error.ts';
import { registerTool } from '../default-scope.ts';
import type { Equals } from '../util/exact-type.ts';
import { AWAITING_USER_INPUT_STATUS } from '../vocabulary.ts';
import {
  ASK_MAX_QUESTIONS,
  ASK_QUESTION_KINDS,
  type AskAllows,
  type AskCard,
  type AskOption,
  type AskOptionImage,
  type AskOptionInput,
  type AskQuestionInput,
  type AskQuestionKind,
  type AskWrittenOption,
  askAllowsSchema,
  askCardSchema,
  askDescribedOptionSchema,
  askIdSchema,
  askMapOptions,
  askQuestionList,
  askQuestionSchemas,
  askWrittenOptionSchema,
} from './ask/questions.ts';
import type { FunctionToolInput, ToolContext } from './types.ts';

/** What a host's resolver gives for one id: what the user sees for it. */
export interface AskResolvedOption {
  /** The id the model named. */
  id: string;
  label: string;
  description?: string;
  image?: AskOptionImage;
}
const askResolvedOption = z.strictObject({
  id: z.string().min(1),
  label: z.string().trim().min(1),
  description: z.string().trim().min(1).optional(),
  image: z
    .strictObject({
      uri: z.string().min(1),
      mimeType: z.string().min(1),
      alt: z.string().optional(),
    })
    .optional(),
});

/** A field of a resolved option the model may read back. Its id it always reads. */
export type AskResolvedField = 'label' | 'description';

/**
 * Turns ids the model named into what the user sees. It gets the call's context, and gives an
 * entry for every id the user may see; an id it leaves out refuses the call.
 */
export interface AskOptionResolver {
  resolve: (
    ids: readonly string[],
    ctx: ToolContext,
  ) => readonly AskResolvedOption[] | Promise<readonly AskResolvedOption[]>;
  /** What the model reads back of a resolved option. Default: its id only. */
  returns?: readonly AskResolvedField[];
}

/** How a host shapes `ask_user_question`. Everything is optional; leave it out to keep the default. */
export interface AskUserQuestionConfig {
  /** The tool's name. Default: `ask_user_question`. */
  name?: string;
  /** What the model reads about the tool, in place of the default. */
  description?: string;
  /** Kinds to offer: `false` takes one away. Every kind is on by default. */
  kinds?: Partial<Record<AskQuestionKind, boolean>>;
  /** How many questions one call may ask. Default: 1 to 12. */
  questions?: { min?: number; max?: number };
  /** One resolver per kind of id the model may name an option by. Without any, options are written. */
  resolve?: Readonly<Record<string, AskOptionResolver>>;
  /** Whether the user may leave a question to the model ("You decide"). Default: true. */
  agentDecides?: boolean;
  /** Whether the user may answer in their own words ("Something else"). Default: true. */
  somethingElse?: boolean;
  /** Whether the user may skip the questions. Default: true. */
  skip?: boolean;
}

/** The card as the model wrote it. */
export interface AskCardInput {
  title: string;
  prompt?: string;
  submitLabel?: string;
  questions: AskQuestionInput[];
}

/** What a call to `ask_user_question` returns: the card to show, and what the user may do. */
export interface AskUserQuestionOutput {
  status: typeof AWAITING_USER_INPUT_STATUS;
  kind: 'questions';
  prompt: string;
  /** The card the user answers, every option resolved. The model does not read it. */
  card: AskCard;
  allows: AskAllows;
  /** What the model reads of each option it named by id: the fields its resolver `returns`. */
  resolved: AskResolvedReadBack[];
}

/** One option the model named by id, as it reads it back. */
export interface AskResolvedReadBack {
  ref: { kind: string; id: string };
  label?: string;
  description?: string;
}

const askUserQuestionOutput = z.strictObject({
  status: z.literal(AWAITING_USER_INPUT_STATUS),
  kind: z.literal('questions'),
  prompt: z.string().min(1),
  card: askCardSchema.meta({ exposeToModel: false }),
  allows: askAllowsSchema,
  resolved: z.array(
    z.strictObject({
      ref: z.strictObject({ kind: z.string(), id: z.string() }),
      label: z.string().optional(),
      description: z.string().optional(),
    }),
  ),
});
true satisfies Equals<z.infer<typeof askUserQuestionOutput>, AskUserQuestionOutput>;
/** The schema a call's output parses against. */
export const askUserQuestionOutputSchema: z.ZodType<AskUserQuestionOutput> = askUserQuestionOutput;

/** The default description, saying only what this card lets the user do. */
function describeTool(allows: AskAllows): string {
  const added = [
    // labels-exempt: tool description the model reads; the host replaces it with `description`
    ...(allows.somethingElse ? ['a "Something else" line for the user\'s own words'] : []),
    // labels-exempt: tool description the model reads; the host replaces it with `description`
    ...(allows.agentDecides ? ['a "You decide" choice'] : []),
  ];
  return [
    // labels-exempt: tool description the model reads; the host replaces it with `description`
    'Ask the user a few questions in one card, when their answers would change what you do next. The card stands where the user types; their answers arrive as their next message.',
    ...(added.length > 0
      ? // labels-exempt: tool description the model reads; the host replaces it with `description`
        [`The card adds ${added.join(' and ')} by itself, so do not add options for those.`]
      : []),
    // labels-exempt: tool description the model reads; the host replaces it with `description`
    'Keep to the questions you need.',
  ].join(' ');
}

function enabledKinds(config: AskUserQuestionConfig): AskQuestionKind[] {
  const kinds = ASK_QUESTION_KINDS.filter((kind) => config.kinds?.[kind] !== false);
  if (kinds.length === 0) {
    throw new TheoremError('config', 'ask_user_question needs at least one kind'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  return kinds;
}

function questionBounds(config: AskUserQuestionConfig): { min: number; max: number } {
  const min = config.questions?.min ?? 1;
  const max = config.questions?.max ?? ASK_MAX_QUESTIONS;
  if (
    !Number.isInteger(min) ||
    !Number.isInteger(max) ||
    min < 1 ||
    max > ASK_MAX_QUESTIONS ||
    min > max
  ) {
    const message = `ask_user_question's questions must be from 1 to ${ASK_MAX_QUESTIONS}`; // labels-exempt: builder diagnostic
    throw new TheoremError('config', message);
  }
  return { min, max };
}

/** An option as the model may write it: `written`, or by one of the host's id kinds. */
function optionInputSchema(
  refKinds: readonly string[],
  written: z.ZodType<AskWrittenOption>,
): z.ZodType<AskOptionInput> {
  if (refKinds.length === 0) return written;
  for (const kind of refKinds) askIdSchema.parse(kind);
  const ref = z
    .strictObject({
      ref: z.strictObject({
        kind: z.enum(refKinds as [string, ...string[]]),
        id: z.string().min(1),
      }),
    })
    .describe(labelText('ask.ref_option'));
  return z.union([written, ref]);
}

/** The schema of the card the model writes, with only the kinds and id kinds the host offers. */
export function askCardInputSchema(config: AskUserQuestionConfig = {}): z.ZodType<AskCardInput> {
  const refKinds = Object.keys(config.resolve ?? {});
  const schemas = askQuestionSchemas(
    optionInputSchema(refKinds, askWrittenOptionSchema),
    optionInputSchema(refKinds, askDescribedOptionSchema),
  );
  const [first, ...rest] = enabledKinds(config).map((kind) => schemas[kind]);
  // why: one kind needs no union; more go by `kind`, so a bad question is blamed on its own kind.
  const question = rest.length === 0 ? first : z.discriminatedUnion('kind', [first, ...rest]);
  return z.strictObject({
    title: z.string().trim().min(1),
    prompt: z.string().trim().min(1).optional(),
    submitLabel: z.string().trim().min(1).optional(),
    questions: askQuestionList(question as z.ZodType<AskQuestionInput>, questionBounds(config)),
  });
}

function optionsOf(question: AskQuestionInput): readonly AskOptionInput[] {
  if (question.kind === 'image_upload') return question.slots ?? [];
  return 'options' in question ? question.options : [];
}

type Resolved = Map<string, Map<string, AskResolvedOption>>;

async function resolveRefs(
  questions: readonly AskQuestionInput[],
  resolvers: Readonly<Record<string, AskOptionResolver>>,
  ctx: ToolContext,
): Promise<Resolved> {
  const wanted = new Map<string, Set<string>>();
  for (const question of questions) {
    for (const option of optionsOf(question)) {
      if ('label' in option) continue;
      const ids = wanted.get(option.ref.kind) ?? new Set<string>();
      ids.add(option.ref.id);
      wanted.set(option.ref.kind, ids);
    }
  }
  const resolved: Resolved = new Map();
  for (const [kind, ids] of wanted) {
    const resolver = resolvers[kind];
    const list = [...ids];
    const given = resolver ? await resolver.resolve(list, ctx) : [];
    const byId = new Map(given.map((entry) => [entry.id, askResolvedOption.parse(entry)]));
    const unknown = list.find((id) => !byId.has(id));
    if (unknown !== undefined) {
      throw new TheoremError(
        'not_found',
        labelText('ask.unknown_ref', { kind, id: unknown }, ctx.profile.labels),
      );
    }
    resolved.set(kind, byId);
  }
  return resolved;
}

function shown(option: AskOptionInput, resolved: Resolved): AskOption {
  if ('label' in option) return option;
  const entry = resolved.get(option.ref.kind)?.get(option.ref.id);
  if (!entry) {
    throw new TheoremError('internal', 'ask_user_question lost a resolved option'); // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
  }
  return {
    id: `${option.ref.kind}:${option.ref.id}`,
    label: entry.label,
    ...(entry.description ? { description: entry.description } : {}),
    ...(entry.image ? { image: entry.image } : {}),
    ref: option.ref,
  };
}

function readBack(
  resolved: Resolved,
  resolvers: Readonly<Record<string, AskOptionResolver>>,
): AskResolvedReadBack[] {
  return [...resolved].flatMap(([kind, entries]) => {
    const fields = new Set(resolvers[kind]?.returns ?? []);
    if (fields.size === 0) return [];
    return [...entries.values()].map((entry) => ({
      ref: { kind, id: entry.id },
      ...(fields.has('label') ? { label: entry.label } : {}),
      ...(entry.description && fields.has('description') ? { description: entry.description } : {}),
    }));
  });
}

/** The `ask_user_question` tool as {@linkcode askUserQuestionTool} makes it, ready for `registerTool`. */
export type AskUserQuestionToolDef = FunctionToolInput<AskCardInput, AskUserQuestionOutput> & {
  handler: (card: AskCardInput, ctx: ToolContext) => Promise<AskUserQuestionOutput>;
};

/**
 * The `ask_user_question` tool, shaped by `config`: the model asks the user a card of questions,
 * the call completes as awaiting the user, and the answers arrive as the user's next turn.
 */
export function askUserQuestionTool(config: AskUserQuestionConfig = {}): AskUserQuestionToolDef {
  const resolvers = config.resolve ?? {};
  const input = askCardInputSchema(config);
  const allows: AskAllows = {
    agentDecides: config.agentDecides ?? true,
    somethingElse: config.somethingElse ?? true,
    skip: config.skip ?? true,
  };
  return {
    type: 'function',
    name: config.name ?? 'ask_user_question',
    description: config.description ?? describeTool(allows),
    category: 'conversation',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input,
    output: askUserQuestionOutputSchema,
    handler: async (card, ctx) => {
      const resolved = await resolveRefs(card.questions, resolvers, ctx);
      const questions = card.questions.map((question) =>
        askMapOptions(question, (option) => shown(option, resolved)),
      );
      return {
        status: AWAITING_USER_INPUT_STATUS,
        kind: 'questions',
        prompt: card.prompt ?? card.title,
        card: { ...card, questions },
        allows,
        resolved: readBack(resolved, resolvers),
      };
    },
  };
}

/** Registers the harness tools, currently `ask_user_question` as {@linkcode askUserQuestionTool} makes it by default, in the default registry. */
function registerHarnessTools(): void {
  registerTool(askUserQuestionTool());
}

export { registerHarnessTools };
