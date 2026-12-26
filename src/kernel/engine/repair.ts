import { wrapContext } from '../../guardrails/canary.ts';
import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import type { Profile, TurnHistoryMessage, TurnRepairRequest } from '../types.ts';

/**
 * The kernel's own request for the refused items of a reply (`outputs.validation.items`), where it
 * differs from every other repair: it is the runtime's message, not fenced as user data, and on a
 * turn that answers by tool it names the tool the answer goes through.
 */
interface ItemFixForm {
  kind: 'items';
  /** The answer tool, on a turn that answers by tool (`answersByTool`). */
  answerTool?: string;
}

const MAX_REPAIR_HISTORY_EXCHANGES = 2;
const MAX_REPAIR_HISTORY_MESSAGES = MAX_REPAIR_HISTORY_EXCHANGES * 2;

function scopeHistory(history: TurnHistoryMessage[] | undefined): TurnHistoryMessage[] {
  if (!history || history.length === 0) {
    return [];
  }
  return history.slice(-MAX_REPAIR_HISTORY_MESSAGES);
}

function formatHistoryBlock(
  messages: TurnHistoryMessage[],
  labels: LabelOverrides | undefined,
): string {
  if (messages.length === 0) {
    return '';
  }
  const lines = messages.map((m) => {
    // why: the host's context reads in its fence here too, never as the host's words.
    const text = m.from && m.content ? wrapContext(m.from, m.content) : m.content;
    return `${m.role === 'user' ? 'User' : 'Assistant'}: ${text}`;
  });
  const heading = labelText('repair.history_heading', { count: messages.length }, labels);
  return `${heading}\n${lines.join('\n')}\n\n`;
}

function synthesizeRepairPrompt(args: {
  profile: Profile;
  repair: TurnRepairRequest;
  history?: TurnHistoryMessage[];
  form?: ItemFixForm;
}): string {
  const { profile, repair, history, form } = args;
  const steps = form ? 'repair.items_instructions' : 'repair.prompt_instructions';
  const guidance = repair.guidance || labelText('repair.default_guidance', {}, profile.labels);

  const historyBlock = formatHistoryBlock(scopeHistory(history), profile.labels);

  let prompt = `${labelText('repair.prompt_header', {}, profile.labels)}\n\n`;
  prompt += `${labelText('repair.prompt_intro', {}, profile.labels)}\n\n`;

  // why: The refused items are lines that each say where the item goes; a quoted block of JSON is what a model copied back as text in place of calling the answer tool.
  const previous = form
    ? repair.previousOutput.trim()
    : `\`\`\`\n${repair.previousOutput.trim()}\n\`\`\``;
  prompt += `${labelText('repair.section_previous_output', {}, profile.labels)}\n${previous}\n\n`;
  prompt += `${labelText('repair.section_validator_rejection', {}, profile.labels)}\n${repair.rejection.trim()}\n\n`;

  if (guidance.trim()) {
    prompt += `${labelText('repair.section_repair_guidance', {}, profile.labels)}\n${guidance.trim()}\n\n`;
  }

  if (historyBlock) {
    prompt += historyBlock;
  }

  prompt += `${labelText('repair.section_instructions', {}, profile.labels)}\n`;
  prompt += labelText(steps, {}, profile.labels);
  if (form?.answerTool) {
    prompt += `\n\n${labelText('repair.answer_tool', { tool: form.answerTool }, profile.labels)}`;
  }

  return prompt;
}

export type { ItemFixForm };
export { synthesizeRepairPrompt };
