import { type TranscriptBlock, withClientRenderables } from '../../src/interface/mod.ts';
import { AWAITING_USER_INPUT_STATUS } from '../../src/kernel/schema.ts';

const ASKS = {
  clientRenderable: { output: ['status', 'kind', 'prompt', 'card', 'allows'] },
} as const;

/** Saved blocks as a page gets them: each `ask_user_question` call followed by the card it asks. */
export function withCards(blocks: readonly TranscriptBlock[]): TranscriptBlock[] {
  return withClientRenderables(blocks, {
    get: (name) => (name === 'ask_user_question' ? ASKS : undefined),
  });
}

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
