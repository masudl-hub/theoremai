import { type LabelOverrides, labelText } from '../../../guardrails/labels.ts';
import type { AskAnswer, AskResponse } from './answers.ts';
import { ASK_SCALE_STOPS, type AskCard, type AskQuestion, askChoicesOf } from './questions.ts';

const LIST = ', ';

function optionLabel(question: AskQuestion, id: string): string {
  return askChoicesOf(question).find((option) => option.id === id)?.label ?? id;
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
      return Object.entries(answer.value)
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
    case 'image_upload':
      return labelText('ask.images', { count: answer.value.length }, labels);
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
  const byQuestion = new Map(response.answers.map((answer) => [answer.questionId, answer]));
  return card.questions
    .flatMap((question) => {
      const answer = byQuestion.get(question.id);
      return answer
        ? [
            labelText(
              'ask.answer',
              { question: question.label, answer: askAnswerText(question, answer, labels) },
              labels,
            ),
          ]
        : [];
    })
    .join('\n\n');
}
