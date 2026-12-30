import { type LabelOverrides, labelText } from '../../../guardrails/labels.ts';
import type { AskAnswer, AskResponse, AskUpload } from './answers.ts';
import { ASK_SCALE_STOPS, type AskCard, type AskQuestion, askChoicesOf } from './questions.ts';

const LIST = ', ';

function optionLabel(question: AskQuestion, id: string): string {
  return askChoicesOf(question).find((option) => option.id === id)?.label ?? id;
}

/** Which of the message's files, counted from 1 as the model reads them, `uploads` names. */
function filesText(uploads: readonly AskUpload[], labels?: LabelOverrides): string {
  const files = uploads.map((upload) => String(upload.attachment + 1)).join(LIST);
  return labelText('ask.files', { count: uploads.length, files }, labels);
}

/** An upload answer's files, under each slot's label when the question has slots. */
function uploadText(
  question: AskQuestion,
  uploads: readonly AskUpload[],
  labels?: LabelOverrides,
): string {
  if (question.kind !== 'media_upload' || !question.slots) return filesText(uploads, labels);
  return question.slots
    .flatMap((slot) => {
      const here = uploads.filter((upload) => upload.slotId === slot.id);
      return here.length ? [`${slot.label}: ${filesText(here, labels)}`] : [];
    })
    .join('; ');
}

/** A split's parts in the order of the question's options: a client may send them in any order. */
function sharesOf(question: AskQuestion, value: Readonly<Record<string, number>>) {
  const place = new Map(askChoicesOf(question).map((option, index) => [option.id, index]));
  const placeOf = (id: string) => place.get(id) ?? place.size;
  return Object.entries(value).sort(([one], [other]) => placeOf(one) - placeOf(other));
}

function valueText(question: AskQuestion, answer: AskAnswer, labels?: LabelOverrides): string {
  if (answer.mode !== 'answered') return '';
  const label = (id: string) => optionLabel(question, id);
  switch (answer.kind) {
    case 'textarea':
      return answer.value;
    case 'date':
      return answer.value.start === answer.value.end
        ? answer.value.start
        : labelText('ask.date_range', { start: answer.value.start, end: answer.value.end }, labels);
    case 'number':
      return String(answer.value);
    case 'select':
      return answer.value.map(label).join(LIST);
    case 'ranking':
      return answer.value.map((id, at) => `${at + 1}. ${label(id)}`).join(LIST);
    case 'scale':
      return question.kind === 'scale'
        ? labelText(
            'ask.scale',
            {
              value: answer.value,
              stops: ASK_SCALE_STOPS,
              minLabel: question.minLabel,
              maxLabel: question.maxLabel,
            },
            labels,
          )
        : String(answer.value);
    case 'allocation':
      return sharesOf(question, answer.value)
        .filter(([, amount]) => amount > 0)
        .map(([id, amount]) => `${label(id)} ${amount}`)
        .join(LIST);
    case 'constraint_list':
      return [
        answer.value.hard.length > 0
          ? labelText('ask.hard', { options: answer.value.hard.map(label).join(LIST) }, labels)
          : '',
        answer.value.soft.length > 0
          ? labelText('ask.soft', { options: answer.value.soft.map(label).join(LIST) }, labels)
          : '',
      ]
        .filter(Boolean)
        .join('. ');
    case 'media_upload':
      return uploadText(question, answer.value, labels);
  }
}

/** One answer in words, as the model reads it: its value, the user's own words, or "You decide". */
export function askAnswerText(
  question: AskQuestion,
  answer: AskAnswer,
  labels?: LabelOverrides,
): string {
  if (answer.mode === 'agent_decides') return labelText('ask.agent_decides', {}, labels);
  if (answer.mode === 'something_else') {
    return labelText('ask.something_else', { text: answer.text }, labels);
  }
  const value = valueText(question, answer, labels);
  const own =
    'somethingElse' in answer && answer.somethingElse
      ? labelText('ask.something_else', { text: answer.somethingElse }, labels)
      : '';
  return [value, own].filter(Boolean).join('. ');
}

/** A question with the answer the user gave it. */
export type AskAnsweredQuestion = { question: AskQuestion; answer: AskAnswer };

/** The answers with their questions, in the card's order. A question with no answer is left out. */
export function askAnswered(card: AskCard, answers: readonly AskAnswer[]): AskAnsweredQuestion[] {
  const byQuestion = new Map(answers.map((answer) => [answer.questionId, answer]));
  return card.questions.flatMap((question) => {
    const answer = byQuestion.get(question.id);
    return answer ? [{ question, answer }] : [];
  });
}

/**
 * The user's response in words, as the model reads it in their turn: each question with its
 * answer, in the card's order, or that they skipped the questions.
 */
export function askResponseText(
  card: AskCard,
  response: AskResponse,
  labels?: LabelOverrides,
): string {
  if (response.status === 'skipped') return labelText('ask.skipped', {}, labels);
  return askAnswered(card, response.answers)
    .map(({ question, answer }) =>
      labelText(
        'ask.answer',
        { question: question.label, answer: askAnswerText(question, answer, labels) },
        labels,
      ),
    )
    .join('\n\n');
}
