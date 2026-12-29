import { createReorderable, type ISODateString } from '@astryxdesign/core';
import { Button } from '@astryxdesign/core/Button';
import { Calendar } from '@astryxdesign/core/Calendar';
import { CheckboxListItem } from '@astryxdesign/core/CheckboxList';
import { FileInput } from '@astryxdesign/core/FileInput';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { useAnimatedLayout } from '@astryxdesign/core/hooks';
import { IconButton } from '@astryxdesign/core/IconButton';
import { List, ListItem } from '@astryxdesign/core/List';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { VStack } from '@astryxdesign/core/VStack';
import type { StyleXStyles } from '@stylexjs/stylex';
import {
  ASK_SCALE_STOPS,
  type AskAnswer,
  type AskAnswerOf,
  type AskDates,
  type AskIssue,
  type AskOption,
  type AskQuestion,
  type AskQuestionKind,
  type AskSomethingElseKind,
  type AskUpload,
  askNumberStart,
  askTakesSomethingElse,
} from '@theoremjs/agents';
import type { AwaitingToolContext } from '@theoremjs/agents/interface';
import {
  type AskDraft,
  type AskDraftAction,
  type AskSend,
  askDraftAction,
  askDraftAnswer,
  askDraftClear,
  askDraftDecide,
  askDraftGo,
  askDraftIssues,
  askDraftQuestion,
  askDraftSend,
  askDraftStart,
  askDraftUpload,
  askOwnWords,
  askSkipped,
  askWithOwnWords,
} from '@theoremjs/web/client';
import {
  type ComponentType,
  type Dispatch,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
  type SetStateAction,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import { Icons } from './icons.ts';
import { useLabels } from './labels-provider.tsx';
import { videoPoster } from './video-poster.ts';

/** The parts of the question card a host can style, each by its Astryx component's `xstyle`. */
export type AskPart =
  | 'header'
  | 'heading'
  | 'description'
  | 'progress'
  | 'field'
  | 'option'
  | 'somethingElse'
  | 'skip'
  | 'back'
  | 'primary';

/** StyleX styles for the card's parts, by part. */
export type AskXStyles = Partial<Record<AskPart, StyleXStyles>>;

/** What a question's field is given. `K` is the question's kind. */
export type AskFieldProps<K extends AskQuestionKind = AskQuestionKind> = {
  question: Extract<AskQuestion, { kind: K }>;
  /** Its answer so far, or `undefined`. */
  answer: AskAnswerOf<K> | undefined;
  /** Gives the question its answer; `null` takes it away. */
  onAnswer: (answer: AskAnswer | null) => void;
  /**
   * Whether the person tried to go on while the answer did not fit. With no answer at all the card
   * says so; with one that does not fit, the field shows why, as Theorem's count what is left.
   */
  invalid: boolean;
  /** Every photo and video picked on the card, which an upload answer names by place. */
  files: readonly File[];
  /** Keeps `files` picked for the question, in `slotId` when it has slots, and names them in its answer. */
  onUpload: (files: File[], slotId?: string) => void;
  /** The photo and video types the message may carry, from the profile: none, and nothing can be added. */
  accept: readonly string[];
  xstyle: AskXStyles;
};

/** A field for each kind of question; one left out is drawn as Theorem draws it. */
export type AskFields = { [K in AskQuestionKind]?: ComponentType<AskFieldProps<K>> };

/** What each of the card's slots is given: where the card stands, and how to move it. */
export type AskSlotProps = {
  asked: AwaitingToolContext;
  question: AskQuestion;
  /** The question on screen, counted from 0, and how many the card has. */
  step: number;
  count: number;
  /** What the main button does now. */
  action: AskDraftAction;
  /** The person's own words for the question on screen. */
  ownWords: string;
  /** Whether the "Something else" field shows its label as well as its placeholder. */
  ownWordsLabel: boolean;
  onOwnWords: (text: string) => void;
  onSkip: () => void;
  onBack: () => void;
  onPrimary: () => void;
  xstyle: AskXStyles;
};

/** Draws one part of the card in place of Theorem's. */
export type AskSlot = (props: AskSlotProps) => ReactNode;

/** The card's parts a host can draw itself; each defaults to the component of the same name. */
export type AskSlots = {
  heading?: AskSlot;
  progress?: AskSlot;
  skip?: AskSlot;
  somethingElse?: AskSlot;
  back?: AskSlot;
  primary?: AskSlot;
};

/** What a host sets of the card, beside what the chat gives it. */
export type AskComposerOptions = {
  /** Show "Something else" above its field. Default: the placeholder alone. */
  somethingElseLabel?: boolean;
  /** Draw a kind of question your own way. */
  fields?: AskFields;
  /** Draw a part of the card your own way. */
  slots?: AskSlots;
  /** StyleX styles for the card's parts. */
  xstyle?: AskXStyles;
  /** The draft the card opens on, such as one kept from before a reload. Default: no answers, first question. */
  defaultDraft?: AskDraft;
  /** Told each time the draft changes, to keep it. */
  onDraftChange?: (draft: AskDraft) => void;
};

/** The composer's question state: the card the conversation waits on, and where answers go. */
export type ComposerAsk = AskComposerOptions & {
  /** The card the conversation waits on: `chat.asked`. */
  asked: AwaitingToolContext;
  /**
   * Sends the person's response, their answers or that they skipped, with the files its uploads
   * name. Give back the issues when it was refused: the card goes to the first question they name.
   */
  onAnswer: ((sent: AskSend) => void) | ((sent: AskSend) => Promise<readonly AskIssue[]>);
};

/** A choice's number, in the plain filled square a single choice's rows carry: its digit key. */
function Place({ n }: { n: number }) {
  return (
    <span data-ask-place="">
      <Text type="supporting" hasTabularNumbers>
        {n}
      </Text>
    </span>
  );
}

/** A field's quiet count or range, or, once the person tried to go on, why the answer does not fit. */
function Note({ isWrong, children }: { isWrong: boolean; children: ReactNode }) {
  const note = (
    <Text type="supporting" color={isWrong ? 'inherit' : 'secondary'} hasTabularNumbers>
      {children}
    </Text>
  );
  return isWrong ? <span data-ask-why="">{note}</span> : note;
}

/**
 * An option's name and, when it has one, its line, where the option is not a list row (a row
 * draws its own): a budget's share, a requirement, a place for photos.
 */
function OptionWords({ label, description }: { label: string; description?: string }) {
  return (
    <VStack gap={0}>
      <Text>{label}</Text>
      {description ? (
        <Text type="supporting" color="secondary">
          {description}
        </Text>
      ) : null}
    </VStack>
  );
}

/** A ranked option's place in the ranking: its number, plain. */
function Rank({ n }: { n: number }) {
  return (
    <span data-ask-rank="">
      <Text type="supporting" color="secondary" hasTabularNumbers>
        {n}
      </Text>
    </span>
  );
}

export function AskHeading({ question, xstyle }: AskSlotProps) {
  return (
    <VStack gap={0}>
      <Text data-ask-heading="" weight="medium" xstyle={xstyle.heading}>
        {question.label}
      </Text>
      {question.description ? (
        <Text data-ask-description="" color="secondary" xstyle={xstyle.description}>
          {question.description}
        </Text>
      ) : null}
    </VStack>
  );
}

export function AskProgress({ step, count, xstyle }: AskSlotProps) {
  const t = useLabels();
  if (count < 2) return null;
  return (
    <Text data-ask-progress="" color="secondary" hasTabularNumbers xstyle={xstyle.progress}>
      {t('@theorem.ask.progress', { step: step + 1, count })}
    </Text>
  );
}

export function AskSkip({ asked, onSkip, xstyle }: AskSlotProps) {
  const t = useLabels();
  if (!asked.allows.skip) return null;
  return (
    <IconButton
      icon={<Icons.close />}
      label={t('@theorem.ask.skip')}
      tooltip={t('@theorem.ask.skip')}
      variant="ghost"
      size="sm"
      data-ask-close=""
      onClick={onSkip}
      xstyle={xstyle.skip}
    />
  );
}

/**
 * Where "Something else" starts its words under each kind's field: where the rows' words start
 * (`row`), after a single choice's numbers (`place`), or at the field's edge (`edge`). A select
 * that takes `multiple` draws check rows, so its words start where the rows' words do.
 */
const SOMETHING_ELSE_INSET: Record<AskSomethingElseKind, 'row' | 'place' | 'edge'> = {
  select: 'place',
  scale: 'edge',
  number: 'edge',
  date: 'row',
  ranking: 'row',
  allocation: 'edge',
  constraint_list: 'edge',
};

export function AskSomethingElse(props: AskSlotProps) {
  const t = useLabels();
  const { question } = props;
  if (!props.asked.allows.somethingElse || !askTakesSomethingElse(question.kind)) return null;
  const inset =
    question.kind === 'select' && question.multiple ? 'row' : SOMETHING_ELSE_INSET[question.kind];
  return (
    <VStack data-ask-bare={inset} xstyle={props.xstyle.somethingElse}>
      <TextInput
        label={t('@theorem.ask.something_else')}
        isLabelHidden={!props.ownWordsLabel}
        placeholder={t('@theorem.ask.something_else_placeholder')}
        value={props.ownWords}
        onChange={props.onOwnWords}
      />
    </VStack>
  );
}

/** Back to the question before; the first question has none, so it draws nothing. */
export function AskBack({ step, onBack, xstyle }: AskSlotProps) {
  const t = useLabels();
  if (step === 0) return null;
  return (
    <Button
      label={t('@theorem.ask.back')}
      variant="ghost"
      data-ask-back=""
      onClick={onBack}
      xstyle={xstyle.back}
    />
  );
}

export function AskPrimary({ asked, action, onPrimary, xstyle }: AskSlotProps) {
  const t = useLabels();
  const label =
    action === 'agent_decides'
      ? t('@theorem.ask.agent_decides')
      : action === 'next'
        ? t('@theorem.ask.next')
        : (asked.card.submitLabel ?? t('@theorem.ask.submit'));
  return (
    <Button
      label={label}
      variant="primary"
      data-ask-primary=""
      onClick={onPrimary}
      xstyle={xstyle.primary}
    />
  );
}

/** Whether a key press came from a field the person types in, where a digit is a digit. */
function typedInField(event: KeyboardEvent): boolean {
  const target = event.target;
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/** Calls `pick` with the option a digit key names, while the card is on screen. */
function useNumberKeys(options: readonly AskOption[], pick: (id: string) => void) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || typedInField(event)) return;
      const option = options[Number(event.key) - 1];
      if (!option || !/^[1-9]$/.test(event.key)) return;
      event.preventDefault();
      pick(option.id);
    };
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, [options, pick]);
}

/** A select's field: numbered rows to pick one, or check rows when it takes `multiple`. */
function SelectField(props: AskFieldProps<'select'>) {
  return props.question.multiple ? <MultiField {...props} /> : <PickField {...props} />;
}

/** A single choice's rows, filled and numbered by their digit key. */
function PickField({ question, answer, onAnswer, xstyle }: AskFieldProps<'select'>) {
  const picked = answer?.mode === 'answered' ? answer.value[0] : undefined;
  const pick = (id: string) =>
    onAnswer({ questionId: question.id, kind: 'select', mode: 'answered', value: [id] });
  useNumberKeys(question.options, pick);
  return (
    <List density="compact" xstyle={xstyle.field}>
      {question.options.map((option, at) => {
        const isPicked = option.id === picked;
        return (
          <ListItem
            key={option.id}
            data-ask-fill={isPicked ? 'picked' : 'filled'}
            label={option.label}
            description={option.description}
            startContent={at < 9 ? <Place n={at + 1} /> : null}
            isSelected={isPicked}
            onClick={() => pick(option.id)}
            xstyle={xstyle.option}
          />
        );
      })}
    </List>
  );
}

/** A select that takes `multiple`: check rows, each toggled by its digit key. */
function MultiField({ question, answer, onAnswer, xstyle }: AskFieldProps<'select'>) {
  const picked = answer?.mode === 'answered' ? answer.value : [];
  // why: The answer reads in the card's order, whichever option the person picked first.
  const toggle = (id: string) => {
    const value = question.options
      .map((option) => option.id)
      .filter((option) => picked.includes(option) !== (option === id));
    onAnswer(
      value.length ? { questionId: question.id, kind: 'select', mode: 'answered', value } : null,
    );
  };
  useNumberKeys(question.options, toggle);
  return (
    <List density="compact" xstyle={xstyle.field}>
      {question.options.map((option) => (
        <CheckboxListItem
          key={option.id}
          data-ask-fill={picked.includes(option.id) ? 'filled' : 'plain'}
          label={option.label}
          description={option.description}
          isChecked={picked.includes(option.id)}
          onCheck={() => toggle(option.id)}
          xstyle={xstyle.option}
        />
      ))}
    </List>
  );
}

function WordsField({ question, answer, onAnswer, invalid }: AskFieldProps<'textarea'>) {
  const t = useLabels();
  const [typed, setTyped] = useState(answer?.mode === 'answered' ? answer.value : '');
  const onChange = (value: string) => {
    setTyped(value);
    onAnswer(
      value.trim() ? { questionId: question.id, kind: 'textarea', mode: 'answered', value } : null,
    );
  };
  return (
    <TextArea
      label={question.label}
      isLabelHidden
      placeholder={question.placeholder ?? t('@theorem.ask.answer')}
      value={typed}
      onChange={onChange}
      {...(invalid ? { status: { type: 'error' as const } } : {})}
      rows={4}
      hasAutoFocus
    />
  );
}

function ScaleField({ question, answer, onAnswer, xstyle }: AskFieldProps<'scale'>) {
  const value = answer?.mode === 'answered' ? answer.value : undefined;
  const stops = Array.from({ length: ASK_SCALE_STOPS }, (_, at) => at + 1);
  const ends = new Map([
    [1, question.minLabel],
    [ASK_SCALE_STOPS, question.maxLabel],
  ]);
  return (
    <VStack gap={2} xstyle={xstyle.field}>
      <HStack justify="between" gap={4}>
        <Text type="supporting" size="2xs" color="secondary">
          {question.minLabel}
        </Text>
        <Text type="supporting" size="2xs" color="secondary">
          {question.maxLabel}
        </Text>
      </HStack>
      <Grid columns={ASK_SCALE_STOPS} gap={1} data-ask-stops="">
        {stops.map((stop) => (
          <Button
            key={stop}
            label={[stop, ends.get(stop)].filter(Boolean).join(', ')}
            aria-pressed={stop === value}
            variant={stop === value ? 'primary' : 'secondary'}
            width="100%"
            onClick={() =>
              onAnswer({ questionId: question.id, kind: 'scale', mode: 'answered', value: stop })
            }
            xstyle={xstyle.option}
          >
            {String(stop)}
          </Button>
        ))}
      </Grid>
    </VStack>
  );
}

/** A − and + pair around `children`, moving a value by `step` inside `min` and `max`. */
function Stepper(props: {
  value: number;
  step: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
  size: 'sm' | 'md';
  children: ReactNode;
}) {
  const t = useLabels();
  const { value, step, min, max } = props;
  return (
    <HStack gap={props.size === 'md' ? 6 : 2} align="center">
      <IconButton
        icon={<Icons.askLess />}
        label={t('@theorem.ask.less')}
        variant="secondary"
        size={props.size}
        data-ask-step={props.size}
        isDisabled={value - step < min}
        onClick={() => props.onChange(value - step)}
      />
      {props.children}
      <IconButton
        icon={<Icons.askMore />}
        label={t('@theorem.ask.more')}
        variant="secondary"
        size={props.size}
        data-ask-step={props.size}
        isDisabled={value + step > max}
        onClick={() => props.onChange(value + step)}
      />
    </HStack>
  );
}

function NumberField({ question, answer, onAnswer, invalid, xstyle }: AskFieldProps<'number'>) {
  const t = useLabels();
  const value = answer?.mode === 'answered' ? answer.value : undefined;
  const start = askNumberStart(question);
  const set = (next: number) =>
    onAnswer({ questionId: question.id, kind: 'number', mode: 'answered', value: next });
  return (
    <VStack gap={2} align="center" xstyle={xstyle.field}>
      {/* why: With no answer yet, − and + count from the number the empty field shows. */}
      <Stepper
        value={value ?? start}
        step={question.step}
        min={question.min}
        max={question.max}
        onChange={set}
        size="md"
      >
        <VStack data-ask-figure="">
          <NumberInput
            label={question.label}
            isLabelHidden
            value={value ?? null}
            placeholder={String(start)}
            min={question.min}
            max={question.max}
            step={question.step}
            hasNumberSteppers={false}
            onChange={set}
          />
        </VStack>
      </Stepper>
      <Note isWrong={invalid}>
        {t('@theorem.ask.range', { min: question.min, max: question.max })}
      </Note>
    </VStack>
  );
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value: string | undefined): value is ISODateString {
  return value !== undefined && ISO_DATE.test(value);
}

/**
 * A date question's field: a month the user picks a day on, or a start and an end when it takes
 * `range`. A pick replaces the last, as a picked option does.
 */
function DateField({ question, answer, onAnswer, xstyle }: AskFieldProps<'date'>) {
  const picked = answer?.mode === 'answered' ? answer.value : undefined;
  const { start, end } = picked ?? {};
  const pick = (value: AskDates) =>
    onAnswer({ questionId: question.id, kind: 'date', mode: 'answered', value });
  const bounds = {
    ...(isIsoDate(question.min) ? { min: question.min } : {}),
    ...(isIsoDate(question.max) ? { max: question.max } : {}),
  };
  return question.range ? (
    <Calendar
      mode="range"
      aria-label={question.label}
      value={isIsoDate(start) && isIsoDate(end) ? { start, end } : null}
      {...bounds}
      onChange={pick}
      xstyle={xstyle.field}
    />
  ) : (
    <Calendar
      mode="single"
      aria-label={question.label}
      value={isIsoDate(start) ? start : null}
      {...bounds}
      onChange={(day) => pick({ start: day, end: day })}
      xstyle={xstyle.field}
    />
  );
}

/**
 * The line between the ranked options and the rest. Its key is a number, so no option id (a
 * string) can be it.
 */
const NOT_RANKED_LINE = 0;

/**
 * The ranked options in their order, under a filled row each, then the line "Not ranked yet", then
 * the rest, each dashed. One list, each row its option's own, so a row that is ranked, moved or
 * let go glides to its new place on the theme's move curve, and the rows it passes glide the other
 * way. While both sides hold options, every option drags, and the rows above the line are the
 * ranking: dragging one across the line ranks it or lets it go. A row keeps its words and its
 * height either side, so ranking one moves rows and nothing else.
 */
function RankingField({ question, answer, onAnswer, xstyle }: AskFieldProps<'ranking'>) {
  const t = useLabels();
  const areaRef = useRef<HTMLElement | null>(null);
  const animatedLayout = useAnimatedLayout({ containerRef: areaRef });
  const ranked = answer?.mode === 'answered' ? answer.value : [];
  const byId = new Map(question.options.map((option) => [option.id, option]));
  const rest = question.options.filter((option) => !ranked.includes(option.id)).map((o) => o.id);
  const lined = ranked.length > 0 && rest.length > 0;
  const order: (string | number)[] = [...ranked, ...(lined ? [NOT_RANKED_LINE] : []), ...rest];
  const rank = (value: string[]) =>
    onAnswer(
      value.length ? { questionId: question.id, kind: 'ranking', mode: 'answered', value } : null,
    );
  const reorderable = createReorderable<string | number>({
    isReorderable: (key) => key !== NOT_RANKED_LINE && (lined || ranked.includes(String(key))),
    onReorder: ({ key, to }) => {
      const moved = order.filter((k) => k !== key);
      moved.splice(to, 0, key);
      const line = moved.indexOf(NOT_RANKED_LINE);
      rank((line < 0 ? moved : moved.slice(0, line)).map(String));
    },
  });
  const row = (id: string) => {
    const option = byId.get(id);
    const at = ranked.indexOf(id);
    const shared = {
      itemKey: id,
      label: option?.label ?? id,
      description: option?.description,
      xstyle: xstyle.option,
    };
    return at >= 0 ? (
      <ListItem
        key={id}
        {...shared}
        data-ask-fill="filled"
        startContent={<Rank n={at + 1} />}
        endContent={
          <IconButton
            icon={<Icons.remove />}
            label={t('@theorem.ask.remove')}
            variant="ghost"
            size="sm"
            data-ask-remove=""
            onClick={() => rank(ranked.filter((r) => r !== id))}
          />
        }
      />
    ) : (
      <ListItem key={id} {...shared} data-ask-fill="open" onClick={() => rank([...ranked, id])} />
    );
  };
  return (
    <VStack ref={areaRef} xstyle={xstyle.field}>
      <List density="compact" reorderable={reorderable} animatedLayout={animatedLayout}>
        {/* invariant: One array, so a row keeps its element as it is ranked or let go. */}
        {order.map((key) =>
          key === NOT_RANKED_LINE ? (
            <ListItem
              key="not-ranked"
              itemKey={NOT_RANKED_LINE}
              data-ask-line=""
              label={
                <Text type="supporting" size="2xs" color="secondary">
                  {t('@theorem.ask.not_ranked')}
                </Text>
              }
            />
          ) : (
            row(String(key))
          ),
        )}
      </List>
    </VStack>
  );
}

function AllocationField({
  question,
  answer,
  onAnswer,
  invalid,
  xstyle,
}: AskFieldProps<'allocation'>) {
  const t = useLabels();
  const given = answer?.mode === 'answered' ? answer.value : {};
  const placed = Object.values(given).reduce((sum, amount) => sum + amount, 0);
  const boxes = question.total / question.step;
  const set = (id: string, amount: number) => {
    const value = Object.fromEntries(
      question.options.map((o) => [o.id, o.id === id ? amount : (given[o.id] ?? 0)]),
    );
    onAnswer({ questionId: question.id, kind: 'allocation', mode: 'answered', value });
  };
  return (
    <VStack gap={3} xstyle={xstyle.field}>
      <HStack justify="between">
        <Note isWrong={invalid}>
          {invalid
            ? t('@theorem.ask.left', { left: question.total - placed })
            : t('@theorem.ask.placed')}
        </Note>
        <Text type="supporting" hasTabularNumbers>
          {t('@theorem.ask.placed_of', { placed, total: question.total })}
        </Text>
      </HStack>
      {question.options.map((option) => {
        const amount = given[option.id] ?? 0;
        const on = amount / question.step;
        return (
          <VStack key={option.id} gap={2} xstyle={xstyle.option}>
            <HStack justify="between" align="center" gap={3}>
              <OptionWords label={option.label} description={option.description} />
              <Stepper
                value={amount}
                step={question.step}
                min={0}
                max={amount + question.total - placed}
                onChange={(next) => set(option.id, next)}
                size="sm"
              >
                <Text type="supporting" hasTabularNumbers>
                  {amount}
                </Text>
              </Stepper>
            </HStack>
            <HStack gap={1} aria-hidden="true">
              {Array.from({ length: boxes }, (_, at) => ({
                id: `${option.id}:${at}`,
                on: at < on,
              })).map((box) => (
                <StackItem key={box.id} size="fill">
                  <span data-ask-box={box.on ? 'on' : 'off'} />
                </StackItem>
              ))}
            </HStack>
          </VStack>
        );
      })}
    </VStack>
  );
}

type Strength = 'hard' | 'soft';

function ConstraintField({ question, answer, onAnswer, xstyle }: AskFieldProps<'constraint_list'>) {
  const t = useLabels();
  const marked = answer?.mode === 'answered' ? answer.value : { hard: [], soft: [] };
  const strength = (id: string): Strength | undefined =>
    marked.hard.includes(id) ? 'hard' : marked.soft.includes(id) ? 'soft' : undefined;
  const mark = (id: string, to: Strength) => {
    const now = strength(id);
    const hard = marked.hard.filter((h) => h !== id);
    const soft = marked.soft.filter((s) => s !== id);
    if (now !== to) (to === 'hard' ? hard : soft).push(id);
    onAnswer(
      hard.length + soft.length
        ? {
            questionId: question.id,
            kind: 'constraint_list',
            mode: 'answered',
            value: { hard, soft },
          }
        : null,
    );
  };
  const choice = (id: string, to: Strength) => (
    <Button
      label={t(to === 'hard' ? '@theorem.ask.hard' : '@theorem.ask.soft')}
      variant={strength(id) === to ? 'primary' : 'ghost'}
      size="sm"
      onClick={() => mark(id, to)}
    />
  );
  return (
    <VStack gap={2} xstyle={xstyle.field}>
      {question.options.map((option) => (
        <HStack key={option.id} justify="between" align="center" gap={3} xstyle={xstyle.option}>
          <OptionWords label={option.label} description={option.description} />
          <HStack gap={1} data-ask-fill="filled" data-ask-pair="">
            {choice(option.id, 'soft')}
            {choice(option.id, 'hard')}
          </HStack>
        </HStack>
      ))}
    </VStack>
  );
}

/** A preview of each picked photo, and of each video by its first frame, made once per file and let go with it. */
function useFilePreviews(files: readonly File[]): ReadonlyMap<File, string> {
  const [previews, setPreviews] = useState<ReadonlyMap<File, string>>(new Map());
  useEffect(() => {
    const made = new Map<File, string>();
    let isOver = false;
    for (const file of files) {
      if (file.type.startsWith('image/')) made.set(file, URL.createObjectURL(file));
      if (!file.type.startsWith('video/')) continue;
      void videoPoster(file).then((poster) => {
        if (poster === null) return;
        if (isOver) return URL.revokeObjectURL(poster);
        made.set(file, poster);
        setPreviews(new Map(made));
      });
    }
    setPreviews(new Map(made));
    return () => {
      isOver = true;
      for (const url of made.values()) URL.revokeObjectURL(url);
    };
  }, [files]);
  return previews;
}

function MediaField({
  question,
  answer,
  onAnswer,
  files,
  onUpload,
  accept,
  invalid,
  xstyle,
}: AskFieldProps<'media_upload'>) {
  const t = useLabels();
  const previews = useFilePreviews(files);
  const places = question.slots ?? [{ id: '', label: question.label }];
  const uploads = answer?.mode === 'answered' ? answer.value : [];
  const canAdd = accept.length > 0;
  const keep = (value: AskUpload[]) =>
    onAnswer(
      value.length
        ? { questionId: question.id, kind: 'media_upload', mode: 'answered', value }
        : null,
    );
  return (
    <VStack gap={3} xstyle={xstyle.field}>
      <HStack justify="between">
        <Text type="supporting" color="secondary" hasTabularNumbers>
          {t('@theorem.ask.files_count', { count: uploads.length, max: question.max })}
        </Text>
        {question.min > 0 ? (
          <Note isWrong={invalid}>{t('@theorem.ask.files_required', { min: question.min })}</Note>
        ) : null}
      </HStack>
      {places.map((place) => {
        const here = uploads.filter((upload) => (upload.slotId ?? '') === place.id);
        return (
          <VStack key={place.id} gap={2} xstyle={xstyle.option}>
            {question.slots ? (
              <HStack gap={2} align="start">
                <OptionWords label={place.label} description={place.description} />
                <Text type="supporting" color="secondary" hasTabularNumbers>
                  {here.length}
                </Text>
              </HStack>
            ) : null}
            {here.length ? (
              <HStack gap={2}>
                {here.map((upload) => {
                  const file = files[upload.attachment];
                  const src = file && previews.get(file);
                  return (
                    <Thumbnail
                      key={upload.attachment}
                      {...(src ? { src } : {})}
                      alt={file?.name ?? place.label}
                      label={file?.name ?? place.label}
                      onRemove={() => keep(uploads.filter((u) => u !== upload))}
                    />
                  );
                })}
              </HStack>
            ) : null}
            <VStack data-ask-drop="">
              <FileInput
                label={place.label}
                isLabelHidden
                mode="dropzone"
                placeholder={t(canAdd ? '@theorem.ask.drop_files' : '@theorem.ask.no_files')}
                accept={accept.join(',')}
                isMultiple
                maxFiles={Math.max(question.max - uploads.length, 1)}
                value={null}
                onChange={(picked) => {
                  const list = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
                  if (list.length) onUpload(list, place.id || undefined);
                }}
                isDisabled={!canAdd || uploads.length >= question.max}
              />
            </VStack>
          </VStack>
        );
      })}
    </VStack>
  );
}

/** The field Theorem draws for each kind of question. */
export const ASK_FIELDS: { [K in AskQuestionKind]: ComponentType<AskFieldProps<K>> } = {
  textarea: WordsField,
  select: SelectField,
  scale: ScaleField,
  number: NumberField,
  date: DateField,
  ranking: RankingField,
  allocation: AllocationField,
  constraint_list: ConstraintField,
  media_upload: MediaField,
};

/** The field of the question on screen: the host's for its kind, or Theorem's. */
function QuestionField(props: AskFieldProps & { fields: AskFields | undefined }): ReactNode {
  const { fields, ...field } = props;
  // invariant: `fields` and ASK_FIELDS are keyed by kind, and `field.question.kind` is that key,
  // so the component takes this question's props; TypeScript cannot follow the key through.
  const Field = (fields?.[field.question.kind] ??
    ASK_FIELDS[field.question.kind]) as ComponentType<AskFieldProps>;
  return <Field key={field.question.id} {...field} />;
}

/** The card's draft, and the questions the person tried to leave unanswered, for one card. */
type AskCardState = { callId: string; draft: AskDraft; invalid: ReadonlySet<string> };

function without(ids: ReadonlySet<string>, id: string): ReadonlySet<string> {
  return new Set([...ids].filter((one) => one !== id));
}

function askCardStart(ask: ComposerAsk): AskCardState {
  return {
    callId: ask.asked.callId,
    draft: ask.defaultDraft ?? askDraftStart(),
    invalid: new Set(),
  };
}

/** The card's parts, which the composer draws in its own surface. */
export type AskCardParts = {
  /** The question's row, its field and the person's own words, where the text field stands. */
  body: ReactNode;
  /** Back, where the composer's controls stand. */
  back: ReactNode;
  /** The main button, where send stands. */
  primary: ReactNode;
  /** Why the question on screen cannot go on, as the composer's status. */
  status: { type: 'error'; message: string } | undefined;
  /** What the main button does, for Enter. */
  onPrimary: () => void;
  /** The card and the question on screen: the composer eases between them. */
  step: string;
};

/**
 * The composer's question state: the card of questions the conversation waits on, one question
 * at a time, with its count and close in its own row, its field, the person's own words, Back, and
 * a main button that leaves the question to the agent, goes on, or sends. `null` without a card.
 * Every part is a slot, a style and a label. The draft starts again for each card.
 */
/**
 * The card's parts while `ask` holds one. `accept` is the photo and video types the profile's
 * messages take (`inputs.attachments.accept`), which an upload question takes.
 */
export function useAskCard(
  ask: ComposerAsk | undefined,
  accept: readonly string[],
): AskCardParts | null {
  const t = useLabels();
  const [held, setHeld] = useState<AskCardState | null>(null);
  const goesOn = useRef<(() => void) | null>(null);
  // invariant: State kept for another card is that card's; this one starts from its own.
  const card = ask && held?.callId === ask.asked.callId ? held : ask ? askCardStart(ask) : null;
  const report = ask?.onDraftChange;
  const kept = held?.draft;
  useEffect(() => {
    if (kept) report?.(kept);
  }, [kept, report]);
  /**
   * Enter in one of the card's lines does what the main button does. why: A field commits what it
   * holds at Enter (a typed number does, in Astryx), so the card goes on once that has drawn, with
   * the answer the person just typed.
   */
  const onKeyDown = (event: ReactKeyboardEvent<HTMLElement>) => {
    const line = event.target instanceof Element && event.target.tagName === 'INPUT';
    if (event.key !== 'Enter' || event.shiftKey || event.nativeEvent.isComposing || !line) return;
    event.preventDefault();
    setTimeout(() => goesOn.current?.(), 0);
  };
  const parts = ask && card ? askCardParts({ t, ask, accept, card, setHeld, onKeyDown }) : null;
  useLayoutEffect(() => {
    goesOn.current = parts?.onPrimary ?? null;
  });
  return parts;
}

/** The card's parts for the draft it holds now. */
function askCardParts({
  t,
  ask,
  accept,
  card,
  setHeld,
  onKeyDown,
}: {
  t: ReturnType<typeof useLabels>;
  ask: ComposerAsk;
  accept: readonly string[];
  card: AskCardState;
  setHeld: Dispatch<SetStateAction<AskCardState | null>>;
  onKeyDown: (event: ReactKeyboardEvent<HTMLElement>) => void;
}): AskCardParts {
  const { asked, onAnswer, xstyle = {}, slots = {} } = ask;
  const { draft, invalid } = card;
  const update = (change: (now: AskCardState) => Partial<AskCardState>) =>
    setHeld((now) => {
      const from = now?.callId === asked.callId ? now : askCardStart(ask);
      return { ...from, ...change(from) };
    });
  const question = askDraftQuestion(asked, draft);
  const answer = draft.answers[question.id];
  const action = askDraftAction(asked, draft);
  const answerWith = (next: AskAnswer | null) =>
    update((now) => ({
      draft: next ? askDraftAnswer(now.draft, next) : askDraftClear(now.draft, question.id),
      invalid: without(now.invalid, question.id),
    }));
  /** Goes to the first question with an issue, and marks each; `false` when no question has one. */
  const showIssues = (issues: readonly AskIssue[]): boolean => {
    const wrong = new Set(issues.flatMap((issue) => issue.questionId ?? []));
    const first = asked.card.questions.findIndex((q) => wrong.has(q.id));
    if (first < 0) return false;
    update((now) => ({ draft: askDraftGo(asked, now.draft, first), invalid: wrong }));
    return true;
  };
  const send = async (sent: AskSend) => {
    showIssues((await onAnswer(sent)) ?? []);
  };
  const onPrimary = () => {
    if (action === 'agent_decides')
      return update((now) => ({ draft: askDraftDecide(asked, now.draft) }));
    if (action === 'next') {
      if (askDraftIssues(asked, draft, question.id).length) {
        return update(() => ({ invalid: new Set([question.id]) }));
      }
      return update((now) => ({ draft: askDraftGo(asked, now.draft, now.draft.step + 1) }));
    }
    if (!showIssues(askDraftIssues(asked, draft))) void send(askDraftSend(asked, draft));
  };
  const slot: AskSlotProps = {
    asked,
    question,
    step: draft.step,
    count: asked.card.questions.length,
    action,
    ownWords: askOwnWords(answer),
    ownWordsLabel: ask.somethingElseLabel ?? false,
    onOwnWords: (text) => answerWith(askWithOwnWords(question, answer, text)),
    onSkip: () => void send(askSkipped(asked)),
    onBack: () => update((now) => ({ draft: askDraftGo(asked, now.draft, now.draft.step - 1) })),
    onPrimary,
    xstyle,
  };
  const draw = (name: keyof AskSlots, fallback: AskSlot) => (slots[name] ?? fallback)(slot);
  return {
    body: (
      <VStack gap={4} data-ask-body="" onKeyDown={onKeyDown}>
        <HStack justify="between" align="start" gap={4} xstyle={xstyle.header}>
          <StackItem size="fill">{draw('heading', AskHeading)}</StackItem>
          <HStack gap={2} align="center" data-ask-meta="">
            {draw('progress', AskProgress)}
            {draw('skip', AskSkip)}
          </HStack>
        </HStack>
        <VStack gap={1}>
          <QuestionField
            fields={ask.fields}
            question={question}
            answer={answer?.mode === 'something_else' ? undefined : answer}
            onAnswer={(next) =>
              answerWith(askWithOwnWords(question, next ?? undefined, slot.ownWords))
            }
            invalid={invalid.has(question.id)}
            files={draft.files}
            onUpload={(picked, slotId) =>
              question.kind === 'media_upload' &&
              update((now) => ({
                draft: askDraftUpload(now.draft, question, picked, slotId),
                invalid: without(now.invalid, question.id),
              }))
            }
            accept={accept}
            xstyle={xstyle}
          />
          {draw('somethingElse', AskSomethingElse)}
        </VStack>
      </VStack>
    ),
    back: draw('back', AskBack),
    primary: draw('primary', AskPrimary),
    // why: With no answer the card asks for one; an answer that does not fit, its field shows why.
    status:
      invalid.has(question.id) && answer === undefined
        ? { type: 'error', message: t('@theorem.ask.invalid') }
        : undefined,
    onPrimary,
    step: `${asked.callId}:${draft.step}`,
  };
}
