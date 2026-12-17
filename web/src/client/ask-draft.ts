import {
  type AskAnswer,
  type AskAnswered,
  type AskAsked,
  type AskIssue,
  type AskQuestion,
  type AskResponse,
  type AskSomethingElseKind,
  askResponseIssues,
  askTakesSomethingElse,
} from '@theoremjs/agents';

/** A card being answered: the question on screen, and the answers given so far, by question id. */
export type AskDraft = {
  /** The question on screen, by its place in the card. */
  step: number;
  answers: Readonly<Record<string, AskAnswer>>;
};

/** What the card's main button does on the question on screen. */
export type AskDraftAction = 'agent_decides' | 'next' | 'submit';

/** A card with no answers, on its first question. */
export function askDraftStart(): AskDraft {
  return { step: 0, answers: {} };
}

/** The question on screen. */
export function askDraftQuestion(asked: AskAsked, draft: AskDraft): AskQuestion {
  const { questions } = asked.card;
  const question = questions[Math.min(Math.max(draft.step, 0), questions.length - 1)];
  // invariant: askCardSchema holds a card to at least one question.
  if (!question) throw new RangeError('a card has at least one question'); // labels-exempt: internal invariant
  return question;
}

/** `draft` with `answer` given, in place of any answer its question had. */
export function askDraftAnswer(draft: AskDraft, answer: AskAnswer): AskDraft {
  return { ...draft, answers: { ...draft.answers, [answer.questionId]: answer } };
}

/** `draft` with no answer to `questionId`. */
export function askDraftClear(draft: AskDraft, questionId: string): AskDraft {
  const { [questionId]: _cleared, ...answers } = draft.answers;
  return { ...draft, answers };
}

/** `draft` on the question at `step`, held to the card. */
export function askDraftGo(asked: AskAsked, draft: AskDraft, step: number): AskDraft {
  const last = asked.card.questions.length - 1;
  return { ...draft, step: Math.min(Math.max(step, 0), last) };
}

/** The draft's answers as a response to `asked`: each answer given, in the card's order. */
export function askDraftResponse(asked: AskAsked, draft: AskDraft): AskResponse {
  const answers = asked.card.questions.flatMap((question) => draft.answers[question.id] ?? []);
  return { callId: asked.callId, status: 'answered', answers };
}

/** The response that skips `asked`. */
export function askSkipped(asked: AskAsked): AskResponse {
  return { callId: asked.callId, status: 'skipped' };
}

/**
 * What stands between the draft and a response `asked` takes (`askResponseIssues`). With
 * `questionId`, only that question's issues: empty once its answer fits.
 */
export function askDraftIssues(asked: AskAsked, draft: AskDraft, questionId?: string): AskIssue[] {
  const issues = askResponseIssues(asked, askDraftResponse(asked, draft));
  return questionId === undefined
    ? issues
    : issues.filter((issue) => issue.questionId === questionId);
}

/**
 * What the main button does on the question on screen: with no answer yet, leave it to the model
 * where the card allows; once it has one that fits, go on, or send from the last question.
 */
export function askDraftAction(asked: AskAsked, draft: AskDraft): AskDraftAction {
  const question = askDraftQuestion(asked, draft);
  const last = draft.step >= asked.card.questions.length - 1;
  const fits = askDraftIssues(asked, draft, question.id).length === 0;
  if (!fits && asked.allows.agentDecides && draft.answers[question.id] === undefined) {
    return 'agent_decides';
  }
  return last ? 'submit' : 'next';
}

/** Leaves the question on screen to the model, and goes on to the next. */
export function askDraftDecide(asked: AskAsked, draft: AskDraft): AskDraft {
  const { id, kind } = askDraftQuestion(asked, draft);
  const decided = askDraftAnswer(draft, { questionId: id, kind, mode: 'agent_decides' });
  return askDraftGo(asked, decided, draft.step + 1);
}

/** The person's own words in `answer` ("Something else"): all of it, or what they added to a pick. */
export function askOwnWords(answer: AskAnswer | undefined): string {
  if (answer?.mode === 'something_else') return answer.text;
  if (answer?.mode === 'answered' && 'somethingElse' in answer) return answer.somethingElse ?? '';
  return '';
}

/**
 * `answer` to `question` with the person's own `text`: added to their pick, or the whole answer
 * when they picked nothing. Blank `text` takes their words away; `null` is no answer left.
 */
export function askWithOwnWords(
  question: AskQuestion,
  answer: AskAnswer | undefined,
  text: string,
): AskAnswer | null {
  const { id, kind } = question;
  if (!askTakesSomethingElse(kind)) return answer ?? null;
  const words = text.trim() ? text : undefined;
  if (answer?.mode !== 'answered') {
    return words ? { questionId: id, kind, mode: 'something_else', text: words } : null;
  }
  if (!askTakesSomethingElse(answer.kind)) return answer;
  const { somethingElse: _dropped, ...pick } = answer as AskAnswered<AskSomethingElseKind>;
  return words ? { ...pick, somethingElse: words } : pick;
}
