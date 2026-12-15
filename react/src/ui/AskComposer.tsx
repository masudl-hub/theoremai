import { createReorderable, type ISODateString } from '@astryxdesign/core';
import { Button } from '@astryxdesign/core/Button';
import { ChatComposer } from '@astryxdesign/core/Chat';
import { DateInput } from '@astryxdesign/core/DateInput';
import { FileInput } from '@astryxdesign/core/FileInput';
import { HStack } from '@astryxdesign/core/HStack';
import { IconButton } from '@astryxdesign/core/IconButton';
import { Kbd } from '@astryxdesign/core/Kbd';
import { List, ListItem } from '@astryxdesign/core/List';
import { NumberInput } from '@astryxdesign/core/NumberInput';
import { SegmentedControl, SegmentedControlItem } from '@astryxdesign/core/SegmentedControl';
import { Text } from '@astryxdesign/core/Text';
import { TextArea } from '@astryxdesign/core/TextArea';
import { TextInput } from '@astryxdesign/core/TextInput';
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

export function AskHeading({ question, xstyle }: AskSlotProps) {
  return (
    <VStack gap={1}>
      <Text type="large" weight="semibold" xstyle={xstyle.heading}>
        {question.label}
      </Text>
      {question.description ? (
        <Text type="supporting" color="secondary" xstyle={xstyle.description}>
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
    <Text type="supporting" color="secondary" hasTabularNumbers xstyle={xstyle.progress}>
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
    <VStack xstyle={props.xstyle.somethingElse}>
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
  if (step === 0) return null;
  return (
    <Button
      label={t('@theorem.ask.back')}
      variant="ghost"
      isDisabled={sending}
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
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [options, pick, off]);
}

/** Options as filled rows, each with the digit that picks it. */
function OptionRows(props: {
  options: readonly AskOption[];
  isSelected: (id: string) => boolean;
  onPick: (id: string) => void;
  isDisabled: boolean;
  xstyle: AskXStyles;
}) {
  useNumberKeys(props.options, props.onPick, props.isDisabled);
  return (
    <List density="compact" xstyle={props.xstyle.field}>
      {props.options.map((option, at) => (
        <ListItem
          key={option.id}
          label={option.label}
          description={option.description}
          startContent={at < 9 ? <Kbd keys={String(at + 1)} /> : null}
          isSelected={props.isSelected(option.id)}
          isDisabled={props.isDisabled}
          onClick={() => props.onPick(option.id)}
          xstyle={props.xstyle.option}
        />
      ))}
    </List>
  );
}

type PickKind = 'confirm' | 'single_select' | 'entity_picker';

function PickField({ question, answer, onAnswer, isDisabled, xstyle }: AskFieldProps<PickKind>) {
  const picked = answer?.mode === 'answered' ? answer.value : undefined;
  return (
    <OptionRows
      options={question.options}
      isSelected={(id) => id === picked}
      onPick={(id) => {
        const { kind, id: questionId } = question;
        onAnswer({ questionId, kind, mode: 'answered', value: id });
      }}
      isDisabled={isDisabled}
      xstyle={xstyle}
    />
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
  return (
    <OptionRows
      options={question.options}
      isSelected={(id) => picked.includes(id)}
      onPick={(id) => {
        const value = picked.includes(id) ? picked.filter((p) => p !== id) : [...picked, id];
        onAnswer(
          value.length
            ? { questionId: question.id, kind: 'multi_select', mode: 'answered', value }
            : null,
        );
      }}
      isDisabled={isDisabled}
      xstyle={xstyle}
    />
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
    <TextInput {...shared} hasAutoFocus />
  );
}

function ScaleField({ question, answer, onAnswer, isDisabled, xstyle }: AskFieldProps<'scale'>) {
  const value = answer?.mode === 'answered' ? String(answer.value) : '';
  const stops = Array.from({ length: ASK_SCALE_STOPS }, (_, at) => String(at + 1));
  return (
    <VStack gap={1}>
      <SegmentedControl
        label={question.label}
        layout="fill"
        value={value}
        onChange={(stop) =>
          onAnswer({
            questionId: question.id,
            kind: 'scale',
            mode: 'answered',
            value: Number(stop),
          })
        }
        isDisabled={isDisabled}
        xstyle={xstyle.field}
      >
        {stops.map((stop) => (
          <SegmentedControlItem key={stop} value={stop} label={stop} />
        ))}
      </SegmentedControl>
      <HStack justify="between">
        <Text type="supporting" color="secondary">
          {question.minLabel}
        </Text>
        <Text type="supporting" color="secondary">
          {question.maxLabel}
        </Text>
      </HStack>
    </VStack>
  );
}

function NumberField({ question, answer, onAnswer, isDisabled, invalid }: AskFieldProps<'number'>) {
  return (
    <NumberInput
      label={question.label}
      isLabelHidden
      value={answer?.mode === 'answered' ? answer.value : null}
      min={question.min}
      max={question.max}
      step={question.step}
      placeholder={question.placeholder}
      onChange={(value) =>
        onAnswer({ questionId: question.id, kind: 'number', mode: 'answered', value })
      }
      isDisabled={isDisabled}
      {...(invalid ? { status: { type: 'error' as const } } : {})}
    />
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
  const order = answer?.mode === 'answered' ? answer.value : question.options.map((o) => o.id);
  const byId = new Map(question.options.map((option) => [option.id, option]));
  const answerWith = (value: string[]) =>
    onAnswer({ questionId: question.id, kind: 'ranking', mode: 'answered', value });
  const reorderable = createReorderable<string>({
    onReorder: ({ key, to }) => {
      const rest = order.filter((id) => id !== key);
      answerWith([...rest.slice(0, to), key, ...rest.slice(to)]);
    },
  });
  return (
    <VStack gap={2}>
      <List
        density="compact"
        listStyle="decimal"
        reorderable={isDisabled ? undefined : reorderable}
        xstyle={xstyle.field}
      >
        {order.map((id) => (
          <ListItem
            key={id}
            itemKey={id}
            label={byId.get(id)?.label ?? id}
            xstyle={xstyle.option}
          />
        ))}
      </List>
      {answer ? null : (
        <HStack>
          <Button
            label={t('@theorem.ask.keep_order')}
            variant="ghost"
            size="sm"
            isDisabled={isDisabled}
            onClick={() => answerWith(order)}
          />
        </HStack>
      )}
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
  const left = question.total - Object.values(given).reduce((sum, amount) => sum + amount, 0);
  return (
    <VStack gap={2}>
      <List density="compact" xstyle={xstyle.field}>
        {question.options.map((option) => (
          <ListItem
            key={option.id}
            label={option.label}
            description={option.description}
            xstyle={xstyle.option}
            endContent={
              <NumberInput
                label={option.label}
                isLabelHidden
                value={given[option.id] ?? 0}
                min={0}
                max={question.total}
                step={question.step}
                hasNumberSteppers
                isIntegerOnly
                width={120}
                isDisabled={isDisabled}
                onChange={(amount) => {
                  const value = Object.fromEntries(
                    question.options.map((o) => [
                      o.id,
                      o.id === option.id ? amount : (given[o.id] ?? 0),
                    ]),
                  );
                  onAnswer({
                    questionId: question.id,
                    kind: 'allocation',
                    mode: 'answered',
                    value,
                  });
                }}
              />
            }
          />
        ))}
      </List>
      <Text type="supporting" color="secondary" hasTabularNumbers>
        {t('@theorem.ask.left', { left })}
      </Text>
    </VStack>
  );
}

const STRENGTHS = ['hard', 'soft', 'off'] as const;
type Strength = (typeof STRENGTHS)[number];

function ConstraintField({
  question,
  answer,
  onAnswer,
  isDisabled,
  xstyle,
}: AskFieldProps<'constraint_list'>) {
  const t = useLabels();
  const marked = answer?.mode === 'answered' ? answer.value : { hard: [], soft: [] };
  const strength = (id: string): Strength =>
    marked.hard.includes(id) ? 'hard' : marked.soft.includes(id) ? 'soft' : 'off';
  const mark = (id: string, to: Strength) => {
    const hard = marked.hard.filter((h) => h !== id);
    const soft = marked.soft.filter((s) => s !== id);
    if (to === 'hard') hard.push(id);
    if (to === 'soft') soft.push(id);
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
  return (
    <List density="compact" xstyle={xstyle.field}>
      {question.options.map((option) => (
        <ListItem
          key={option.id}
          label={option.label}
          description={option.description}
          xstyle={xstyle.option}
          endContent={
            <SegmentedControl
              label={option.label}
              size="sm"
              value={strength(option.id)}
              onChange={(to) => mark(option.id, STRENGTHS.find((s) => s === to) ?? 'off')}
              isDisabled={isDisabled}
            >
              <SegmentedControlItem value="hard" label={t('@theorem.ask.hard')} />
              <SegmentedControlItem value="soft" label={t('@theorem.ask.soft')} />
              <SegmentedControlItem value="off" label={t('@theorem.ask.off')} />
            </SegmentedControl>
          }
        />
      ))}
    </List>
  );
}

function ImageField({
  question,
  answer,
  onAnswer,
  isDisabled,
  uploadImage,
}: AskFieldProps<'image_upload'>) {
  const t = useLabels();
  const [files, setFiles] = useState<Readonly<Record<string, File[]>>>({});
  const [loading, setLoading] = useState(false);
  const places = question.slots ?? [{ id: '', label: t('@theorem.ask.add_images') }];
  const images = answer?.mode === 'answered' ? answer.value : [];
  const put = async (slot: string, picked: File[]) => {
    if (!uploadImage) return;
    setFiles((now) => ({ ...now, [slot]: picked }));
    setLoading(true);
    try {
      const added = await Promise.all(
        picked.map(
          async (file): Promise<AskImage> => ({
            ...(await uploadImage(file)),
            name: file.name,
            ...(slot ? { slotId: slot } : {}),
          }),
        ),
      );
      const value = [...images.filter((image) => (image.slotId ?? '') !== slot), ...added];
      onAnswer(
        value.length
          ? { questionId: question.id, kind: 'image_upload', mode: 'answered', value }
          : null,
      );
    } finally {
      setLoading(false);
    }
  };
  return (
    <VStack gap={2}>
      {places.map((place) => (
        <FileInput
          key={place.id}
          label={place.label}
          accept="image/*"
          isMultiple
          maxFiles={question.max}
          value={files[place.id] ?? []}
          onChange={(picked) => {
            const list = picked === null ? [] : Array.isArray(picked) ? picked : [picked];
            void put(place.id, list);
          }}
          isLoading={loading}
          isDisabled={isDisabled || !uploadImage}
        />
      ))}
    </VStack>
  );
}

/** The field Theorem draws for each kind of question. */
export const ASK_FIELDS: { [K in AskQuestionKind]: ComponentType<AskFieldProps<K>> } = {
  text: (props) => <WordsField {...props} />,
  textarea: (props) => <WordsField {...props} />,
  confirm: (props) => <PickField {...props} />,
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
 * question at a time, its field, the person's own words, and a main button that leaves the
 * question to the agent, goes on, or sends. Every part is a slot, a style and a label.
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
      if (askDraftIssues(asked, draft, question.id).length)
        return setInvalid(new Set([question.id]));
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
      headerContext={
        <HStack gap={2} align="center">
          {draw('progress', AskProgress)}
          {draw('skip', AskSkip)}
        </HStack>
      }
      input={
        <VStack gap={3}>
          {draw('heading', AskHeading)}
          <VStack xstyle={xstyle.field}>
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
          </VStack>
          {draw('somethingElse', AskSomethingElse)}
        </VStack>
      }
      footerActions={draw('back', AskBack)}
      sendButton={draw('primary', AskPrimary)}
    />
  );
}
