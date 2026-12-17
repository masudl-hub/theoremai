import { createReorderable, type ISODateString } from '@astryxdesign/core';
import { Button } from '@astryxdesign/core/Button';
import { ChatComposer } from '@astryxdesign/core/Chat';
import { CheckboxInput } from '@astryxdesign/core/CheckboxInput';
import { DateInput } from '@astryxdesign/core/DateInput';
import { FileInput } from '@astryxdesign/core/FileInput';
import { Grid } from '@astryxdesign/core/Grid';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { List, ListItem } from '@astryxdesign/core/List';
import { StackItem } from '@astryxdesign/core/Stack';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { VStack } from '@astryxdesign/core/VStack';
import type { StyleXStyles } from '@stylexjs/stylex';
import {
  ASK_SCALE_STOPS,
  ASK_SOMETHING_ELSE_KINDS,
  type AskAnswer,
  type AskAnswered,
  type AskAnswerOf,
  type AskImage,
  type AskOption,
  type AskQuestion,
  type AskQuestionKind,
  type AskResponse,
  type AskSomethingElseKind,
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
  askSkipped,
} from '@theoremjs/web/client';
import { type ComponentType, type ReactNode, useEffect, useRef, useState } from 'react';
import { Icons } from './icons.ts';
import { TheoremLabelsProvider, useLabels } from './labels-provider.tsx';

/** The parts of the question card a host can style, each by its Astryx component's `xstyle`. */
export type AskPart =
  | 'composer'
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
  /** Whether the person tried to go on while the answer did not fit. */
  invalid: boolean;
  isDisabled: boolean;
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
  /** The answers are on their way. */
  sending: boolean;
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

export type AskComposerProps = {
  /** The card the conversation waits on: `chat.asked`. */
  asked: AwaitingToolContext;
  /** Sends the person's response: their answers, or that they skipped. */
  onAnswer: (response: AskResponse) => void;
  /** The response is on its way: the card holds still. */
  sending?: boolean;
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

/** What a host sets of the card, beside what the chat gives it. */
export type AskComposerOptions = Omit<AskComposerProps, 'asked' | 'onAnswer' | 'sending'>;

function isOwnWordsKind(kind: AskQuestionKind): kind is AskSomethingElseKind {
  return (ASK_SOMETHING_ELSE_KINDS as readonly string[]).includes(kind);
}

/** The person's own words in `answer`: all of it, or what they added to their pick. */
function ownWordsOf(answer: AskAnswer | undefined): string {
  if (!answer) return '';
  if (answer.mode === 'something_else') return answer.text;
  if (answer.mode === 'answered' && 'somethingElse' in answer) return answer.somethingElse ?? '';
  return '';
}

/** `answer` with the person's own `text`: added to a pick, or the whole answer when there is none. */
function withOwnWords(
  question: AskQuestion,
  answer: AskAnswer | undefined,
  text: string,
): AskAnswer | null {
  const kind = question.kind;
  if (!isOwnWordsKind(kind)) return answer ?? null;
  const words = text.trim() ? text : undefined;
  if (answer?.mode === 'answered' && isOwnWordsKind(answer.kind)) {
    const { somethingElse: _dropped, ...pick } = answer as AskAnswered<AskSomethingElseKind>;
    return words ? { ...pick, somethingElse: words } : pick;
  }
  if (answer?.mode === 'answered') return answer;
  return words ? { questionId: question.id, kind, mode: 'something_else', text: words } : null;
}

/** A choice's place, in the plain filled square the rows and ranks carry. */
function Place({ n }: { n: number }) {
  return (
    <span data-ask-place="">
      <Text type="supporting" hasTabularNumbers>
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

export function AskSkip({ asked, sending, onSkip, xstyle }: AskSlotProps) {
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
      isDisabled={sending}
      onClick={onSkip}
      xstyle={xstyle.skip}
    />
  );
}

export function AskSomethingElse(props: AskSlotProps) {
  const t = useLabels();
  if (!props.asked.allows.somethingElse || !isOwnWordsKind(props.question.kind)) return null;
  return (
    <VStack data-ask-bare="" xstyle={props.xstyle.somethingElse}>
      <TextInput
        label={t('@theorem.ask.something_else')}
        isLabelHidden={!props.ownWordsLabel}
        placeholder={t('@theorem.ask.something_else_placeholder')}
        value={props.ownWords}
        onChange={props.onOwnWords}
        isDisabled={props.sending}
      />
    </VStack>
  );
}

export function AskBack({ step, sending, onBack, xstyle }: AskSlotProps) {
  const t = useLabels();
  return (
    <Button
      label={t('@theorem.ask.back')}
      variant="ghost"
      data-ask-back=""
      isDisabled={sending || step === 0}
      onClick={onBack}
      xstyle={xstyle.back}
    />
  );
}

export function AskPrimary({ asked, action, sending, onPrimary, xstyle }: AskSlotProps) {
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
      isLoading={sending}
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
function useNumberKeys(options: readonly AskOption[], pick: (id: string) => void, off: boolean) {
  useEffect(() => {
    if (off) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || typedInField(event)) return;
      const option = options[Number(event.key) - 1];
      if (!option || !/^[1-9]$/.test(event.key)) return;
      event.preventDefault();
      pick(option.id);
    };
    globalThis.addEventListener('keydown', onKey);
    return () => globalThis.removeEventListener('keydown', onKey);
  }, [options, pick, off]);
}

function PickField({
  question,
  answer,
  onAnswer,
  isDisabled,
  xstyle,
}: AskFieldProps<'single_select' | 'entity_picker'>) {
  const picked = answer?.mode === 'answered' ? answer.value : undefined;
  const pick = (id: string) => {
    const { kind, id: questionId } = question;
    onAnswer({ questionId, kind, mode: 'answered', value: id });
  };
  useNumberKeys(question.options, pick, isDisabled);
  return (
    <List density="compact" xstyle={xstyle.field}>
      {question.options.map((option, at) => (
        <ListItem
          key={option.id}
          data-ask-fill={option.id === picked ? 'picked' : 'filled'}
          label={option.label}
          description={option.description}
          startContent={at < 9 ? <Place n={at + 1} /> : null}
          isSelected={option.id === picked}
          isDisabled={isDisabled}
          onClick={() => pick(option.id)}
          xstyle={xstyle.option}
        />
      ))}
    </List>
  );
}

function ConfirmField({
  question,
  answer,
  onAnswer,
  isDisabled,
  xstyle,
}: AskFieldProps<'confirm'>) {
  const picked = answer?.mode === 'answered' ? answer.value : undefined;
  const pick = (id: string) =>
    onAnswer({ questionId: question.id, kind: 'confirm', mode: 'answered', value: id });
  useNumberKeys(question.options, pick, isDisabled);
  return (
    <Grid columns={2} gap={2} xstyle={xstyle.field}>
      {question.options.map((option) => (
        <ListItem
          key={option.id}
          data-ask-fill={option.id === picked ? 'picked' : 'filled'}
          label={option.label}
          description={option.description}
          isSelected={option.id === picked}
          isDisabled={isDisabled}
          onClick={() => pick(option.id)}
          xstyle={xstyle.option}
        />
      ))}
    </Grid>
  );
}

function MultiField({
  question,
  answer,
  onAnswer,
  isDisabled,
  xstyle,
}: AskFieldProps<'multi_select'>) {
  const picked = answer?.mode === 'answered' ? answer.value : [];
  const toggle = (id: string) => {
    const value = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
    onAnswer(
      value.length
        ? { questionId: question.id, kind: 'multi_select', mode: 'answered', value }
        : null,
    );
  };
  useNumberKeys(question.options, toggle, isDisabled);
  return (
    <VStack gap={1} xstyle={xstyle.field}>
      {question.options.map((option) => (
        <div
          key={option.id}
          data-ask-fill={picked.includes(option.id) ? 'filled' : 'plain'}
          data-ask-pad=""
        >
          <CheckboxInput
            label={option.label}
            description={option.description}
            value={picked.includes(option.id)}
            onChange={() => toggle(option.id)}
            isDisabled={isDisabled}
          />
        </div>
      ))}
    </VStack>
  );
}

function WordsField({
  question,
  answer,
  onAnswer,
  isDisabled,
  invalid,
}: AskFieldProps<'text' | 'textarea'>) {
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
    isDisabled,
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

function ScaleField({ question, answer, onAnswer, isDisabled, xstyle }: AskFieldProps<'scale'>) {
  const value = answer?.mode === 'answered' ? answer.value : undefined;
  const stops = Array.from({ length: ASK_SCALE_STOPS }, (_, at) => at + 1);
  return (
    <VStack gap={2} xstyle={xstyle.field}>
      <HStack justify="between" gap={4} data-ask-anchors="">
        <Text type="supporting" color="secondary">
          {question.minLabel}
        </Text>
        <Text type="supporting" color="secondary">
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
            isDisabled={isDisabled}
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
  isDisabled: boolean;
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
        isDisabled={props.isDisabled || value - step < min}
        onClick={() => props.onChange(value - step)}
      />
      {props.children}
      <IconButton
        icon={<Icons.askMore />}
        label={t('@theorem.ask.more')}
        variant="secondary"
        size={props.size}
        data-ask-step={props.size}
        isDisabled={props.isDisabled || value + step > max}
        onClick={() => props.onChange(value + step)}
      />
    </HStack>
  );
}

function NumberField({ question, answer, onAnswer, isDisabled, xstyle }: AskFieldProps<'number'>) {
  const t = useLabels();
  const value = answer?.mode === 'answered' ? answer.value : undefined;
  const set = (next: number) =>
    onAnswer({ questionId: question.id, kind: 'number', mode: 'answered', value: next });
  return (
    <VStack gap={2} align="center" xstyle={xstyle.field}>
      <Stepper
        value={value ?? question.min}
        step={value === undefined ? 0 : question.step}
        min={question.min}
        max={question.max}
        onChange={set}
        isDisabled={isDisabled}
        size="md"
      >
        <span data-ask-figure="">
          <Text
            size="3xl"
            weight="semibold"
            hasTabularNumbers
            color={value === undefined ? 'secondary' : 'primary'}
          >
            {value ?? question.placeholder ?? '–'}
          </Text>
        </span>
      </Stepper>
      <Text type="supporting" color="secondary" hasTabularNumbers>
        {t('@theorem.ask.range', { min: question.min, max: question.max })}
      </Text>
    </VStack>
  );
}

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

function isIsoDate(value: string | undefined): value is ISODateString {
  return value !== undefined && ISO_DATE.test(value);
}

function DateField({ question, answer, onAnswer, isDisabled }: AskFieldProps<'date'>) {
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
      isDisabled={isDisabled}
    />
  );
}

function RankingField({
  question,
  answer,
  onAnswer,
  isDisabled,
  xstyle,
}: AskFieldProps<'ranking'>) {
  const t = useLabels();
  const ranked = answer?.mode === 'answered' ? answer.value : [];
  const byId = new Map(question.options.map((option) => [option.id, option]));
  const rest = question.options.filter((option) => !ranked.includes(option.id));
  const rank = (value: string[]) =>
    onAnswer(
      value.length ? { questionId: question.id, kind: 'ranking', mode: 'answered', value } : null,
    );
  const reorderable = createReorderable<string>({
    onReorder: ({ key, to }) => {
      const others = ranked.filter((id) => id !== key);
      rank([...others.slice(0, to), key, ...others.slice(to)]);
    },
  });
  return (
    <VStack gap={2} xstyle={xstyle.field}>
      {ranked.length ? (
        <List density="compact" reorderable={isDisabled ? undefined : reorderable}>
          {ranked.map((id, at) => (
            <ListItem
              key={id}
              itemKey={id}
              data-ask-fill="filled"
              label={byId.get(id)?.label ?? id}
              startContent={
                <span data-ask-rank="">
                  <Text type="supporting" color="secondary" hasTabularNumbers>
                    {at + 1}
                  </Text>
                </span>
              }
              endContent={
                <IconButton
                  icon={<Icons.remove />}
                  label={t('@theorem.ask.remove')}
                  variant="ghost"
                  size="sm"
                  isDisabled={isDisabled}
                  onClick={() => rank(ranked.filter((r) => r !== id))}
                />
              }
              xstyle={xstyle.option}
            />
          ))}
        </List>
      ) : null}
      {rest.length ? (
        <VStack gap={1}>
          {ranked.length ? (
            <Text type="supporting" color="secondary" data-ask-caption="">
              {t('@theorem.ask.not_ranked')}
            </Text>
          ) : null}
          <List density="compact">
            {rest.map((option) => (
              <ListItem
                key={option.id}
                data-ask-fill="plain"
                label={option.label}
                description={option.description}
                isDisabled={isDisabled}
                onClick={() => rank([...ranked, option.id])}
                xstyle={xstyle.option}
              />
            ))}
          </List>
        </VStack>
      ) : null}
    </VStack>
  );
}

function AllocationField({
  question,
  answer,
  onAnswer,
  isDisabled,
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
        <Text type="supporting" color="secondary">
          {t('@theorem.ask.placed')}
        </Text>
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
                isDisabled={isDisabled}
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

function ConstraintField({
  question,
  answer,
  onAnswer,
  isDisabled,
  xstyle,
}: AskFieldProps<'constraint_list'>) {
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
      isDisabled={isDisabled}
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
  isDisabled,
  uploadImage,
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
          <Text type="supporting" color="secondary" hasTabularNumbers>
            {t('@theorem.ask.images_required', { min: question.min })}
          </Text>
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
                    isDisabled={isDisabled}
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
                placeholder={t('@theorem.ask.drop_images')}
                accept="image/*"
                isMultiple
                maxFiles={Math.max(question.max - images.length, 1)}
                value={null}
                onChange={(picked) => {
                  const list = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
                  void add(place.id, list);
                }}
                isLoading={loading}
                isDisabled={isDisabled || !uploadImage || images.length >= question.max}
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

/** Tells `report` of each draft after the first. */
function useDraftReport(draft: AskDraft, report: ((draft: AskDraft) => void) | undefined) {
  const opened = useRef(draft);
  useEffect(() => {
    if (draft !== opened.current) report?.(draft);
  }, [draft, report]);
}

/** The field of the question on screen: the host's for its kind, or Theorem's. */
function QuestionField(props: AskFieldProps & { fields: AskFields | undefined }): ReactNode {
  const { fields, ...field } = props;
  // invariant: `fields` and ASK_FIELDS are keyed by kind, and `field.question.kind` is that key,
  // so the component takes this question's props; TypeScript cannot follow the key through.
  const Field = (fields?.[field.question.kind] ??
    ASK_FIELDS[field.question.kind]) as ComponentType<AskFieldProps>;
  return <Field key={field.question.id} {...field} />;
}

/**
 * The card of questions the conversation waits on, standing where the composer stands: one
 * question at a time, with its count and close in its own row, its field, the person's own
 * words, Back, and a main button that leaves the question to the agent, goes on, or sends.
 * Every part is a slot, a style and a label.
 */
export function AskComposer(props: AskComposerProps) {
  return (
    <TheoremLabelsProvider>
      <AskComposerBody key={props.asked.callId} {...props} />
    </TheoremLabelsProvider>
  );
}

function AskComposerBody(props: AskComposerProps) {
  const t = useLabels();
  const { asked, onAnswer, sending = false, xstyle = {}, slots = {} } = props;
  const [draft, setDraft] = useState<AskDraft>(() => props.defaultDraft ?? askDraftStart());
  useDraftReport(draft, props.onDraftChange);
  const [invalid, setInvalid] = useState<ReadonlySet<string>>(new Set());
  const question = askDraftQuestion(asked, draft);
  const answer = draft.answers[question.id];
  const action = askDraftAction(asked, draft);
  const answerWith = (next: AskAnswer | null) => {
    setDraft((now) => (next ? askDraftAnswer(now, next) : askDraftClear(now, question.id)));
    setInvalid((now) => new Set([...now].filter((id) => id !== question.id)));
  };
  const onPrimary = () => {
    if (action === 'agent_decides') return setDraft((now) => askDraftDecide(asked, now));
    if (action === 'next') {
      if (askDraftIssues(asked, draft, question.id).length) {
        return setInvalid(new Set([question.id]));
      }
      return setDraft((now) => askDraftGo(asked, now, now.step + 1));
    }
    const wrong = askDraftIssues(asked, draft).flatMap((issue) => issue.questionId ?? []);
    if (wrong.length === 0) return onAnswer(askDraftResponse(asked, draft));
    setInvalid(new Set(wrong));
    const first = asked.card.questions.findIndex((q) => wrong.includes(q.id));
    setDraft((now) => askDraftGo(asked, now, first));
  };
  const slot: AskSlotProps = {
    asked,
    question,
    step: draft.step,
    count: asked.card.questions.length,
    action,
    sending,
    ownWords: ownWordsOf(answer),
    ownWordsLabel: props.somethingElseLabel ?? false,
    onOwnWords: (text) => answerWith(withOwnWords(question, answer, text)),
    onSkip: () => onAnswer(askSkipped(asked)),
    onBack: () => setDraft((now) => askDraftGo(asked, now, now.step - 1)),
    onPrimary,
    xstyle,
  };
  const draw = (name: keyof AskSlots, fallback: AskSlot) => (slots[name] ?? fallback)(slot);
  return (
    <ChatComposer
      onSubmit={onPrimary}
      data-theorem-ask=""
      isDisabled={sending}
      xstyle={xstyle.composer}
      {...(invalid.has(question.id)
        ? { status: { type: 'error' as const, message: t('@theorem.ask.invalid') } }
        : {})}
      input={
        <VStack gap={4}>
          <HStack justify="between" align="start" gap={4} xstyle={xstyle.header}>
            <StackItem size="fill">{draw('heading', AskHeading)}</StackItem>
            <HStack gap={2} align="center" data-ask-meta="">
              {draw('progress', AskProgress)}
              {draw('skip', AskSkip)}
            </HStack>
          </HStack>
          <VStack gap={1}>
            <QuestionField
              fields={props.fields}
              question={question}
              answer={answer?.mode === 'something_else' ? undefined : answer}
              onAnswer={(next) =>
                answerWith(withOwnWords(question, next ?? undefined, slot.ownWords))
              }
              invalid={invalid.has(question.id)}
              isDisabled={sending}
              uploadImage={props.uploadImage}
              xstyle={xstyle}
            />
            {draw('somethingElse', AskSomethingElse)}
          </VStack>
        </VStack>
      }
      footerActions={draw('back', AskBack)}
      sendButton={draw('primary', AskPrimary)}
    />
  );
}
