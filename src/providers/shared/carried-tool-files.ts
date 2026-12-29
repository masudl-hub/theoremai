import type { InteractionPart, TurnHistoryMessage } from '../../kernel/types.ts';

/** What stands in a tool result where a file it cannot hold was. */
function carriedFileMarker(part: InteractionPart): InteractionPart {
  return { type: 'text', text: `[${part.type}: sent in the next message]` };
}

/** What leads the files of one tool result in the user message that carries them. */
function carriedFilesLead(msg: TurnHistoryMessage): InteractionPart {
  const from = msg.name ? `the ${msg.name} result` : 'a tool result';
  return { type: 'text', text: `Files from ${from}:` };
}

/** The files of a message that `carries` picks, each behind its caption when it has one. */
function carriedFiles(
  msg: TurnHistoryMessage,
  carries: (part: InteractionPart) => boolean,
): InteractionPart[] {
  const parts = msg.parts ?? [];
  return parts.flatMap((part, index) => {
    if (!carries(part)) return [];
    const before = parts[index - 1];
    return before?.type === 'text' && before.caption ? [before, part] : [part];
  });
}

/**
 * History for a wire whose tool result holds only the `holds` part types. Every
 * other file leaves a marker in its place and follows the run of tool results in
 * one user message, so the results of a parallel call stay together. A file's
 * caption stays in the result and is sent again beside the file.
 */
export function withCarriedToolFiles(
  messages: readonly TurnHistoryMessage[],
  holds: ReadonlySet<InteractionPart['type']>,
): TurnHistoryMessage[] {
  const out: TurnHistoryMessage[] = [];
  let carried: InteractionPart[] = [];
  const flush = () => {
    if (carried.length === 0) return;
    out.push({ role: 'user', parts: carried });
    carried = [];
  };
  for (const msg of messages) {
    if (msg.role !== 'tool') {
      flush();
      out.push(msg);
      continue;
    }
    const files = carriedFiles(msg, (part) => !holds.has(part.type));
    if (files.length === 0) {
      out.push(msg);
      continue;
    }
    out.push(withMarkers(msg, (part) => holds.has(part.type)));
    carried.push(carriedFilesLead(msg), ...files);
  }
  flush();
  return out;
}

/** The message with each part `stays` rejects swapped for its carried-file marker. */
function withMarkers(
  msg: TurnHistoryMessage,
  stays: (part: InteractionPart) => boolean,
): TurnHistoryMessage {
  return {
    ...msg,
    parts: (msg.parts ?? []).map((part) => (stays(part) ? part : carriedFileMarker(part))),
  };
}

const ASSISTANT_FILES_LEAD: InteractionPart = { type: 'text', text: 'Files the assistant sent:' };

/**
 * History for a wire whose assistant content holds only text. An assistant
 * message's files leave a marker in their place and follow it in one user
 * message, after the results of any calls it made.
 */
export function withCarriedAssistantFiles(
  messages: readonly TurnHistoryMessage[],
): TurnHistoryMessage[] {
  const out: TurnHistoryMessage[] = [];
  let carried: InteractionPart[] = [];
  for (const msg of messages) {
    if (msg.role !== 'tool' && carried.length > 0) {
      out.push({ role: 'user', parts: carried });
      carried = [];
    }
    const files = msg.role === 'assistant' ? carriedFiles(msg, (p) => p.type !== 'text') : [];
    if (files.length === 0) {
      out.push(msg);
      continue;
    }
    out.push(withMarkers(msg, (part) => part.type === 'text'));
    carried.push(ASSISTANT_FILES_LEAD, ...files);
  }
  if (carried.length > 0) out.push({ role: 'user', parts: carried });
  return out;
}
