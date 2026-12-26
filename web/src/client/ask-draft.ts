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

/**
 * A card being answered: the question on screen, the answers given so far by question id, and
 * every photo and video picked, which an upload answer names by its place in `files`.
 */
export type AskDraft = {
  /** The question on screen, by its place in the card. */
  step: number;
  answers: Readonly<Record<string, AskAnswer>>;
  /** Kept in the order picked, and only while an answer names them. */
  files: readonly File[];
};

/** What the card sends: the response, and the files its uploads name, which go as the message's own. */
export type AskSend = { response: AskResponse; files: File[] };

/** What the card's main button does on the question on screen. */
export type AskDraftAction = 'agent_decides' | 'next' | 'submit';

/** A card with no answers, on its first question. */
export function askDraftStart(): AskDraft {
  return { step: 0, answers: {}, files: [] };
}

/** The question on screen. */
export function askDraftQuestion(asked: AskAsked, draft: AskDraft): AskQuestion {
  const { questions } = asked.card;
  const question = questions[Math.min(Math.max(draft.step, 0), questions.length - 1)];
  // invariant: askCardSchema holds a card to at least one question.
  if (!question) throw new RangeError('a card has at least one question'); // labels-exempt: internal invariant
  return question;
}

/**
 * `answers` with `files` cut to those an upload names, in the order picked, and each upload
 * numbered by its file's new place: a photo taken out of every answer is let go.
 */
function namedFiles(
  answers: Readonly<Record<string, AskAnswer>>,
  files: readonly File[],
): Pick<AskDraft, 'answers' | 'files'> {
  const named = new Set(
    Object.values(answers).flatMap((answer) =>
      answer.mode === 'answered' && answer.kind === 'media_upload'
        ? answer.value.map((upload) => upload.attachment)
        : [],
    ),
  );
  const kept = files.flatMap((file, at) => (named.has(at) ? [{ file, at }] : []));
  const placeOf = new Map(kept.map(({ at }, place) => [at, place]));
  const renumbered = Object.fromEntries(
    Object.entries(answers).map(([id, answer]) => [
      id,
      answer.mode === 'answered' && answer.kind === 'media_upload'
        ? {
            ...answer,
            value: answer.value.map((upload) => ({
              ...upload,
              attachment: placeOf.get(upload.attachment) ?? upload.attachment,
            })),
          }
        : answer,
    ]),
  );
  return { answers: renumbered, files: kept.map(({ file }) => file) };
}

/** `draft` with `answer` given, in place of any answer its question had. */
export function askDraftAnswer(draft: AskDraft, answer: AskAnswer): AskDraft {
  return {
    ...draft,
    ...namedFiles({ ...draft.answers, [answer.questionId]: answer }, draft.files),
  };
}

/** `draft` with no answer to `questionId`. */
export function askDraftClear(draft: AskDraft, questionId: string): AskDraft {
  const { [questionId]: _cleared, ...answers } = draft.answers;
  return { ...draft, ...namedFiles(answers, draft.files) };
}

/** `draft` on the question at `step`, held to the card. */
export function askDraftGo(asked: AskAsked, draft: AskDraft, step: number): AskDraft {
  const last = asked.card.questions.length - 1;
  return { ...draft, step: Math.min(Math.max(step, 0), last) };
}

/**
 * `draft` with `files` picked for `question`, in `slotId` when its question has slots: kept with
 * the draft's files and named by the question's answer, which holds at most the question's `max`.
 */
export function askDraftUpload(
  draft: AskDraft,
  question: Extract<AskQuestion, { kind: 'media_upload' }>,
  files: readonly File[],
  slotId?: string,
): AskDraft {
  const before = draft.answers[question.id];
  const held = before?.mode === 'answered' && before.kind === 'media_upload' ? before.value : [];
  const added = files
    .slice(0, Math.max(question.max - held.length, 0))
    .map((_, at) => ({ attachment: draft.files.length + at, ...(slotId ? { slotId } : {}) }));
  const value = [...held, ...added];
  const kept = { ...draft, files: [...draft.files, ...files.slice(0, added.length)] };
  return askDraftAnswer(kept, {
    questionId: question.id,
    kind: 'media_upload',
    mode: 'answered',
    value,
  });
}

/**
 * The draft as the card sends it to `asked`: each answer given, in the card's order, and the files
 * its uploads name, renumbered by their place among those files.
 */
export function askDraftSend(asked: AskAsked, draft: AskDraft): AskSend {
  const files: File[] = [];
  const answers = asked.card.questions.flatMap((question): AskAnswer[] => {
    const answer = draft.answers[question.id];
    if (answer?.kind !== 'media_upload' || answer.mode !== 'answered')
      return answer ? [answer] : [];
    const value = answer.value.flatMap((upload) => {
      const file = draft.files[upload.attachment];
      if (!file) return [];
      files.push(file);
      return [{ ...upload, attachment: files.length - 1 }];
    });
    return [{ ...answer, value }];
  });
  return { response: { callId: asked.callId, status: 'answered', answers }, files };
}

/** What the card sends to skip `asked`: no answers, and no files. */
export function askSkipped(asked: AskAsked): AskSend {
  return { response: { callId: asked.callId, status: 'skipped' }, files: [] };
}

/**
 * What stands between the draft and a response `asked` takes (`askResponseIssues`). With
 * `questionId`, only that question's issues: empty once its answer fits.
 */
export function askDraftIssues(asked: AskAsked, draft: AskDraft, questionId?: string): AskIssue[] {
  const { response, files } = askDraftSend(asked, draft);
  const issues = askResponseIssues(
    asked,
    response,
    files.map((file) => ({ mimeType: file.type })),
  );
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
