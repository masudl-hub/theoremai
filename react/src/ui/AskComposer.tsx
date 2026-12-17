import { createReorderable, type ISODateString } from '@astryxdesign/core';
import { Button } from '@astryxdesign/core/Button';
import { CheckboxListItem } from '@astryxdesign/core/CheckboxList';
import { DateInput } from '@astryxdesign/core/DateInput';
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
  type AskImage,
  type AskOption,
  type AskQuestion,
  type AskQuestionKind,
  type AskResponse,
  type AskSomethingElseKind,
  askNumberStart,
  askTakesSomethingElse,
} from '@theoremjs/agents';
import type { AwaitingToolContext } from '@theoremjs/agents/interface';
import {
  type AskDraft,
  type AskDraftAction,
  askDraftAction,
  askDraftAnswer,
  askDraftClear,
  askDraftDecide,
  askDraftGo,
  askDraftIssues,
  askDraftQuestion,
  askDraftResponse,
  askDraftStart,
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

/** Turns a picture the person picked into the app's own address for it. */
export type AskImageUpload = (file: File) => Promise<Pick<AskImage, 'uri' | 'mimeType'>>;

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
  uploadImage?: AskImageUpload;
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
  /** Turns a picture into the app's own address for it. Without it, an `image_upload` question cannot be answered. */
  uploadImage?: AskImageUpload;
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
  /** Sends the person's response: their answers, or that they skipped. */
  onAnswer: (response: AskResponse) => void;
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
 * (`row`), after a single choice's numbers (`place`), or at the field's edge (`edge`).
 */
const SOMETHING_ELSE_INSET: Record<AskSomethingElseKind, 'row' | 'place' | 'edge'> = {
  confirm: 'row',
  single_select: 'place',
  multi_select: 'row',
  entity_picker: 'row',
  scale: 'edge',
  number: 'edge',
  date: 'row',
  ranking: 'row',
  allocation: 'edge',
  constraint_list: 'edge',
};

export function AskSomethingElse(props: AskSlotProps) {
  const t = useLabels();
  const { kind } = props.question;
  if (!props.asked.allows.somethingElse || !askTakesSomethingElse(kind)) return null;
  return (
    <VStack data-ask-bare={SOMETHING_ELSE_INSET[kind]} xstyle={props.xstyle.somethingElse}>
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

export function AskBack({ step, onBack, xstyle }: AskSlotProps) {
  const t = useLabels();
  return (
    <Button
      label={t('@theorem.ask.back')}
      variant="ghost"
      data-ask-back=""
      isDisabled={step === 0}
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

function PickField({
  question,
  answer,
  onAnswer,
  xstyle,
}: AskFieldProps<'single_select' | 'entity_picker'>) {
  const picked = answer?.mode === 'answered' ? answer.value : undefined;
  const pick = (id: string) => {
    const { kind, id: questionId } = question;
    onAnswer({ questionId, kind, mode: 'answered', value: id });
  };
  useNumberKeys(question.options, pick);
  // why: A single choice's rows are filled and numbered by their digit key. An entity picker's are
  // plain, as a list of things is; only the picked one fills, with a check at its end.
  const numbered = question.kind === 'single_select';
  return (
    <List density="compact" xstyle={xstyle.field}>
      {question.options.map((option, at) => {
        const isPicked = option.id === picked;
        return (
          <ListItem
            key={option.id}
            data-ask-fill={isPicked ? 'picked' : numbered ? 'filled' : 'plain'}
            label={option.label}
            description={option.description}
            startContent={numbered && at < 9 ? <Place n={at + 1} /> : null}
            endContent={!numbered && isPicked ? <Icons.askPicked /> : null}
            isSelected={isPicked}
            onClick={() => pick(option.id)}
            xstyle={xstyle.option}
          />
        );
      })}
    </List>
  );
}

function ConfirmField({ question, answer, onAnswer, xstyle }: AskFieldProps<'confirm'>) {
  const picked = answer?.mode === 'answered' ? answer.value : undefined;
  const pick = (id: string) =>
    onAnswer({ questionId: question.id, kind: 'confirm', mode: 'answered', value: id });
  useNumberKeys(question.options, pick);
  return (
    <Grid columns={2} gap={2} xstyle={xstyle.field}>
      {question.options.map((option) => (
        <ListItem
          key={option.id}
          data-ask-fill={option.id === picked ? 'picked' : 'filled'}
          label={option.label}
          description={option.description}
          isSelected={option.id === picked}
          onClick={() => pick(option.id)}
          xstyle={xstyle.option}
        />
      ))}
    </Grid>
  );
}

function MultiField({ question, answer, onAnswer, xstyle }: AskFieldProps<'multi_select'>) {
  const picked = answer?.mode === 'answered' ? answer.value : [];
  const toggle = (id: string) => {
    const value = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
    onAnswer(
      value.length
        ? { questionId: question.id, kind: 'multi_select', mode: 'answered', value }
        : null,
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

function WordsField({ question, answer, onAnswer, invalid }: AskFieldProps<'text' | 'textarea'>) {
  const t = useLabels();
  const [typed, setTyped] = useState(answer?.mode === 'answered' ? answer.value : '');
  const onChange = (value: string) => {
    setTyped(value);
    const { id: questionId, kind } = question;
    onAnswer(value.trim() ? { questionId, kind, mode: 'answered', value } : null);
  };
  const shared = {
    label: question.label,
    isLabelHidden: true,
    placeholder: question.placeholder ?? t('@theorem.ask.answer'),
    value: typed,
    onChange,
    ...(invalid ? { status: { type: 'error' as const } } : {}),
  };
  return question.kind === 'textarea' ? (
    <TextArea {...shared} rows={4} hasAutoFocus />
  ) : (
    <VStack data-ask-underline="">
      <TextInput {...shared} hasAutoFocus />
    </VStack>
  );
}

function ScaleField({ question, answer, onAnswer, xstyle }: AskFieldProps<'scale'>) {
  const value = answer?.mode === 'answered' ? answer.value : undefined;
  const stops = Array.from({ length: ASK_SCALE_STOPS }, (_, at) => at + 1);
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
            label={String(stop)}
            variant={stop === value ? 'primary' : 'secondary'}
            width="100%"
            onClick={() =>
              onAnswer({ questionId: question.id, kind: 'scale', mode: 'answered', value: stop })
            }
            xstyle={xstyle.option}
          />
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

function DateField({ question, answer, onAnswer }: AskFieldProps<'date'>) {
  return (
    <DateInput
      label={question.label}
      isLabelHidden
      hasClear
      value={answer?.mode === 'answered' && isIsoDate(answer.value) ? answer.value : undefined}
      {...(isIsoDate(question.min) ? { min: question.min } : {})}
      {...(isIsoDate(question.max) ? { max: question.max } : {})}
      onChange={(value) =>
        onAnswer(value ? { questionId: question.id, kind: 'date', mode: 'answered', value } : null)
      }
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
              <Text>{option.label}</Text>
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
          <VStack gap={0}>
            <Text>{option.label}</Text>
            {option.description ? (
              <Text type="supporting" color="secondary">
                {option.description}
              </Text>
            ) : null}
          </VStack>
          <HStack gap={1} data-ask-fill="filled" data-ask-pair="">
            {choice(option.id, 'soft')}
            {choice(option.id, 'hard')}
          </HStack>
        </HStack>
      ))}
    </VStack>
  );
}

/** A picture the person picked: the address the app gave it, and a preview of it. */
type Picked = { image: AskImage; preview: string };

function ImageField({
  question,
  answer,
  onAnswer,
  uploadImage,
  invalid,
  xstyle,
}: AskFieldProps<'image_upload'>) {
  const t = useLabels();
  const [previews, setPreviews] = useState<readonly Picked[]>([]);
  const [loading, setLoading] = useState(false);
  const places = question.slots ?? [{ id: '', label: question.label }];
  const images = answer?.mode === 'answered' ? answer.value : [];
  const preview = (image: AskImage) => previews.find((p) => p.image.uri === image.uri)?.preview;
  const keep = (value: AskImage[]) =>
    onAnswer(
      value.length
        ? { questionId: question.id, kind: 'image_upload', mode: 'answered', value }
        : null,
    );
  const add = async (slot: string, picked: File[]) => {
    if (!uploadImage) return;
    setLoading(true);
    try {
      const added = await Promise.all(
        picked.map(
          async (file): Promise<Picked> => ({
            image: {
              ...(await uploadImage(file)),
              name: file.name,
              ...(slot ? { slotId: slot } : {}),
            },
            preview: URL.createObjectURL(file),
          }),
        ),
      );
      setPreviews((now) => [...now, ...added]);
      keep([...images, ...added.map((a) => a.image)].slice(0, question.max));
    } finally {
      setLoading(false);
    }
  };
  return (
    <VStack gap={3} xstyle={xstyle.field}>
      <HStack justify="between">
        <Text type="supporting" color="secondary" hasTabularNumbers>
          {t('@theorem.ask.images_count', { count: images.length, max: question.max })}
        </Text>
        {question.min > 0 ? (
          <Note isWrong={invalid}>{t('@theorem.ask.images_required', { min: question.min })}</Note>
        ) : null}
      </HStack>
      {places.map((place) => {
        const here = images.filter((image) => (image.slotId ?? '') === place.id);
        return (
          <VStack key={place.id} gap={2} xstyle={xstyle.option}>
            {question.slots ? (
              <HStack gap={2} align="center">
                <Text weight="medium">{place.label}</Text>
                <Text type="supporting" color="secondary" hasTabularNumbers>
                  {here.length}
                </Text>
              </HStack>
            ) : null}
            {here.length ? (
              <HStack gap={2}>
                {here.map((image) => (
                  <Thumbnail
                    key={image.uri}
                    src={preview(image)}
                    alt={image.name ?? place.label}
                    onRemove={() => keep(images.filter((i) => i !== image))}
                  />
                ))}
              </HStack>
            ) : null}
            <VStack data-ask-drop="">
              <FileInput
                label={place.label}
                isLabelHidden
                mode="dropzone"
                placeholder={t(uploadImage ? '@theorem.ask.drop_images' : '@theorem.ask.no_images')}
                accept="image/*"
                isMultiple
                maxFiles={Math.max(question.max - images.length, 1)}
                value={null}
                onChange={(picked) => {
                  const list = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
                  void add(place.id, list);
                }}
                isLoading={loading}
                isDisabled={!uploadImage || images.length >= question.max}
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
  text: (props) => <WordsField {...props} />,
  textarea: (props) => <WordsField {...props} />,
  confirm: ConfirmField,
  single_select: (props) => <PickField {...props} />,
  entity_picker: (props) => <PickField {...props} />,
  multi_select: MultiField,
  scale: ScaleField,
  number: NumberField,
  date: DateField,
  ranking: RankingField,
  allocation: AllocationField,
  constraint_list: ConstraintField,
  image_upload: ImageField,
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
export function useAskCard(ask: ComposerAsk | undefined): AskCardParts | null {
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
  const parts = ask && card ? askCardParts({ t, ask, card, setHeld, onKeyDown }) : null;
  useLayoutEffect(() => {
    goesOn.current = parts?.onPrimary ?? null;
  });
  return parts;
}

/** The card's parts for the draft it holds now. */
function askCardParts({
  t,
  ask,
  card,
  setHeld,
  onKeyDown,
}: {
  t: ReturnType<typeof useLabels>;
  ask: ComposerAsk;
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
      invalid: new Set([...now.invalid].filter((id) => id !== question.id)),
    }));
  const onPrimary = () => {
    if (action === 'agent_decides')
      return update((now) => ({ draft: askDraftDecide(asked, now.draft) }));
    if (action === 'next') {
      if (askDraftIssues(asked, draft, question.id).length) {
        return update(() => ({ invalid: new Set([question.id]) }));
      }
      return update((now) => ({ draft: askDraftGo(asked, now.draft, now.draft.step + 1) }));
    }
    const wrong = askDraftIssues(asked, draft).flatMap((issue) => issue.questionId ?? []);
    if (wrong.length === 0) return onAnswer(askDraftResponse(asked, draft));
    const first = asked.card.questions.findIndex((q) => wrong.includes(q.id));
    update((now) => ({ draft: askDraftGo(asked, now.draft, first), invalid: new Set(wrong) }));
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
    onSkip: () => onAnswer(askSkipped(asked)),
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
            uploadImage={ask.uploadImage}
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
