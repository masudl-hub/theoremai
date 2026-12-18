import { AWAITING_USER_INPUT_STATUS } from '../../src/kernel/schema.ts';

/** A tool output that awaits the user: a card of one question, as ask_user_question returns it. */
export const AWAITING_QUESTIONS = {
  status: AWAITING_USER_INPUT_STATUS,
  kind: 'questions' as const,
  prompt: 'Your name?',
  card: {
    title: 'Your name?',
    questions: [{ id: 'name', label: 'Your name?', kind: 'textarea' as const }],
  },
  allows: { agentDecides: true, somethingElse: true, skip: true },
};
