/**
 * What the question card decides before it draws: what each press makes of an answer, and what its
 * main button does. The SwiftUI card calls the same functions.
 *
 * @module
 */

import type { AskAnswer, AskAsked, AskCard, AskIssue, AskQuestion } from '@theoremjs/agents';
import {
  type AskDraft,
  type AskDraftAction,
  type AskSend,
  askDraftAction,
  askDraftDecide,
  askDraftGo,
  askDraftIssues,
  askDraftQuestion,
  askDraftSend,
} from '@theoremjs/web/client';
import type { LabelText } from './labels.ts';

/** What a − or + button makes of a number, and whether it is off. */
export type AskStep = { value: number; isOff: boolean };

/** How many decimal places `value` is written with. */
function placesOf(value: number): number {
  const [digits = '', power = '0'] = String(value).split('e');
  return Math.max(0, (digits.split('.')[1]?.length ?? 0) - Number(power));
}

/**
 * One step on from `value`, up or down. It is off when the step would leave `min` to `max`: a step
 * cut short would not be one.
 */
export function askStep(args: {
  value: number;
  step: number;
  min: number;
  max: number;
  isMore: boolean;
}): AskStep {
  const { value, step, min, max, isMore } = args;
  // why: Steps of 0.1 add up to 0.30000000000000004, which is also past a `max` of 0.3.
  const places = Math.min(100, Math.max(placesOf(value), placesOf(step)));
  const next = Number((isMore ? value + step : value - step).toFixed(places));
  return { value: next, isOff: isMore ? next > max : next < min };
}

/**
 * The picks after a press on option `id`. One choice takes the last's place. Where the question
 * takes several, the press adds the option or lets it go, and the picks keep the card's order.
 */
export function askSelectPress(
  question: { options: readonly { id: string }[]; multiple?: boolean },
  picked: readonly string[],
  id: string,
): string[] {
  if (!question.multiple) return [id];
  return question.options
    .map((option) => option.id)
    .filter((option) => picked.includes(option) !== (option === id));
}

/** The ranking with `id` moved to place `to`, counted from 0 without it, or let go for `null`. */
export function askRankMove(ranked: readonly string[], id: string, to: number | null): string[] {
  const rest = ranked.filter((one) => one !== id);
  if (to === null) return rest;
  return [...rest.slice(0, to), id, ...rest.slice(to)];
}

/** An option's share of an allocation, its boxes that are filled, and its two buttons. */
export type AskShare = { id: string; amount: number; filled: number; less: AskStep; more: AskStep };

/** How an allocation stands. */
export type AskShares = { placed: number; left: number; boxes: number; options: AskShare[] };

type AllocationQuestion = { options: readonly { id: string }[]; total: number; step: number };

/** How an allocation stands with `given` placed so far. */
export function askShares(
  question: AllocationQuestion,
  given: Readonly<Record<string, number>>,
): AskShares {
  const { total, step } = question;
  const placed = Object.values(given).reduce((sum, amount) => sum + amount, 0);
  const left = total - placed;
  return {
    placed,
    left,
    boxes: Math.max(1, Math.floor(total / step)),
    options: question.options.map(({ id }) => {
      const amount = given[id] ?? 0;
      const from = { value: amount, step, min: 0, max: amount + left };
      return {
        id,
        amount,
        filled: Math.floor(amount / step),
        less: askStep({ ...from, isMore: false }),
        more: askStep({ ...from, isMore: true }),
      };
    }),
  };
}

/** The allocation with option `id` at `amount`: every option has its number, 0 where none is placed. */
export function askSharesWith(
  question: AllocationQuestion,
  given: Readonly<Record<string, number>>,
  id: string,
  amount: number,
): Record<string, number> {
  return Object.fromEntries(
    question.options.map((one) => [one.id, one.id === id ? amount : (given[one.id] ?? 0)]),
  );
}

/** The requirements and the preferences a person marked. */
export type AskMarks = { hard: string[]; soft: string[] };

/** The marks after a press on option `id`'s `to`: a second press on the same one takes it away. */
export function askMarkPress(
  marked: { hard: readonly string[]; soft: readonly string[] },
  id: string,
  to: 'hard' | 'soft',
): AskMarks {
  const hard = marked.hard.filter((one) => one !== id);
  const soft = marked.soft.filter((one) => one !== id);
  if (!marked[to].includes(id)) (to === 'hard' ? hard : soft).push(id);
  return { hard, soft };
}

/** Where the card stands: the draft, and the questions the person could not go on from. */
export type AskCardStand = { draft: AskDraft; invalid: string[] };

/** The first question with an issue, and each that has one marked; `null` when no question has. */
export function askCardIssues(
  asked: AskAsked,
  draft: AskDraft,
  issues: readonly AskIssue[],
): AskCardStand | null {
  const wrong = [...new Set(issues.flatMap((issue) => issue.questionId ?? []))];
  const first = asked.card.questions.findIndex((question) => wrong.includes(question.id));
  return first < 0 ? null : { draft: askDraftGo(asked, draft, first), invalid: wrong };
}

/** What a press on the main button does: `send` is what to send, when it sends. */
export type AskCardPress = AskCardStand & { send: AskSend | null };

/** The main button: goes on, leaves the question to the agent, or sends the card. */
export function askCardPress(
  asked: AskAsked,
  draft: AskDraft,
  invalid: readonly string[],
): AskCardPress {
  const stand = { draft, invalid: [...invalid], send: null };
  const action = askDraftAction(asked, draft);
  if (action === 'agent_decides') return { ...stand, draft: askDraftDecide(asked, draft) };
  if (action === 'next') {
    const { id } = askDraftQuestion(asked, draft);
    if (askDraftIssues(asked, draft, id).length) return { ...stand, invalid: [id] };
    return { ...stand, draft: askDraftGo(asked, draft, draft.step + 1) };
  }
  const wrong = askCardIssues(asked, draft, askDraftIssues(asked, draft));
  return wrong ? { ...wrong, send: null } : { ...stand, send: askDraftSend(asked, draft) };
}

/** The main button's words. A card can name its own for sending. */
export function askPrimaryLabel(
  action: AskDraftAction,
  submitLabel: string | undefined,
  t: LabelText,
): string {
  if (action === 'agent_decides') return t('@theorem.ask.agent_decides');
  if (action === 'next') return t('@theorem.ask.next');
  return submitLabel ?? t('@theorem.ask.submit');
}

/** A question with the answer the person gave it. */
export type AskAnswered = { question: AskQuestion; answer: AskAnswer };

/** The answers in the card's own order. A question with no answer is left out. */
export function askAnswered(card: AskCard, answers: readonly AskAnswer[]): AskAnswered[] {
  const byQuestion = new Map(answers.map((answer) => [answer.questionId, answer]));
  return card.questions.flatMap((question) => {
    const answer = byQuestion.get(question.id);
    return answer ? [{ question, answer }] : [];
  });
}

/** A day with no clock, such as `2026-03-14`, as people read one. */
export function askDayText(locale: string, day: string): string {
  const date = new Date(day);
  if (Number.isNaN(date.getTime())) return day;
  // why: A bare date is a calendar day, parsed at UTC midnight: read it in UTC, or it slips a day west of Greenwich.
  return new Intl.DateTimeFormat(locale, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** The days a person picked, in words: one, or the first to the last. `said` is how each reads. */
export function askDaysText(
  t: LabelText,
  days: { start: string; end: string },
  said: { start: string; end: string },
): string {
  return days.start === days.end ? said.start : t('@theorem.ask.answer_date_range', said);
}
