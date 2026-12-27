import { TheoremError } from '../../guardrails/error.ts';
import { withoutUserFence } from '../../kernel/checkpoint.ts';
import { sha256 } from '../../kernel/engine/hash.ts';
import {
  historyMessageParts,
  historyMessageRole,
  isMediaRefPart,
} from '../../kernel/interaction-parts.ts';
import { type JsonObject, keySorted } from '../../kernel/json.ts';
import type { ProtocolRequest } from '../../kernel/protocols/mod.ts';
import { isFramedToolFailure } from '../../kernel/tools/model-text.ts';
import type { InteractionPart, TurnHistoryMessage } from '../../kernel/types.ts';
import { base64ToBytes } from '../../kernel/util/base64.ts';
import { sentMimeType } from '../../kernel/util/mime.ts';
import { withCarriedAssistantFiles, withCarriedToolFiles } from '../shared/carried-tool-files.ts';
import { historyToolArguments } from '../shared/tool-args.ts';

/**
 * One reply as Claude wrote it: its content blocks, where its message stands in the history, and
 * `since`, a hash of the messages sent between the reply before it and this one. A summary the API
 * wrote is kept as a reply too: its one signed block, in the summary message's place.
 */
export interface SavedReply {
  at: number;
  content: JsonObject[];
  since: string;
  /** The kernel's words that asked for it on a turn's last step, which no history holds. */
  note?: string;
}

/**
 * The words of a user message as they went out in its turn: their `<user_data>` tags on, and `block`,
 * where they stood among its files. A host's history has no tags and may put the files first.
 */
export interface SentText {
  at: number;
  text: string;
  block: number;
}

/**
 * Claude's own replies, kept word for word. A thinking block's signature is good only behind the
 * exact system, tools, and messages it was written after: `head` is a hash of the system and tools,
 * each reply's `since` one of its messages, and `asked` keeps how each user message went out.
 */
export interface SavedReplies {
  head: string;
  replies: SavedReply[];
  asked: SentText[];
}

export interface WireMessage extends JsonObject {
  role: 'user' | 'assistant';
  content: JsonObject[];
}

/** What a request says, before any setting: the part a thinking signature is bound to. */
export interface Prompt {
  system: string;
  tools: JsonObject[];
  messages: WireMessage[];
  /** A hash of the system and tools. */
  head: string;
  /** The replies sent back word for word, as this request sent them. */
  replies: SavedReply[];
  /** The messages after the last of those replies. */
  rest: WireMessage[];
  /** How the user messages went out, where a host's history may hold them in another form. */
  asked: SentText[];
}

const RESULT_PARTS: ReadonlySet<InteractionPart['type']> = new Set(['text', 'image', 'document']);

/** Text by another name: sent as text, as `text/*` is. */
const TEXT_TYPES: ReadonlySet<string> = new Set([
  'application/json',
  'application/javascript',
  'application/x-javascript',
  'application/x-python',
]);

// probed 2026-12-26: `image/tiff` is refused, with these named as the ones allowed.
const IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

/** How each image type's base64 opens. */
const IMAGE_OPENINGS = [
  ['image/jpeg', '/9j/'],
  ['image/png', 'iVBORw0KGgo'],
  ['image/gif', 'R0lGOD'],
  ['image/webp', 'UklGR'],
] as const;

const THINKING: ReadonlySet<unknown> = new Set(['thinking', 'redacted_thinking']);

type MediaPart = Exclude<InteractionPart, { type: 'text' }>;

/** The content block a file goes in, or `undefined` for one the API cannot read. */
function blockOf(
  part: MediaPart,
): { type: 'image' | 'document' | 'text'; mime: string } | undefined {
  const mime = sentMimeType(part.mimeType);
  if (part.type === 'image') return IMAGE_TYPES.has(mime) ? { type: 'image', mime } : undefined;
  if (part.type !== 'document') return undefined;
  if (mime === 'application/pdf') return { type: 'document', mime };
  const plain = mime.startsWith('text/') || TEXT_TYPES.has(mime);
  // probed 2026-12-26: only an image or a PDF may be a link.
  return plain && !isMediaRefPart(part) ? { type: 'text', mime } : undefined;
}

/** The types of the request's files that the API cannot read. */
export function unreadableTypes(request: ProtocolRequest): string[] {
  const parts = [...(request.history ?? []).flatMap((m) => m.parts ?? []), ...request.input];
  const types = parts.flatMap((part) =>
    part.type === 'text' || blockOf(part) ? [] : [part.mimeType],
  );
  return [...new Set(types)];
}

function textBlock(text: string): JsonObject[] {
  // probed 2026-12-26: an empty text block is refused. One of only space says nothing, so it goes too.
  return text.trim() ? [{ type: 'text', text }] : [];
}

function partBlocks(part: InteractionPart): JsonObject[] {
  if (part.type === 'text') return textBlock(part.text);
  const block = blockOf(part);
  // invariant: `unreadableTypes` stopped the call before this.
  if (!block)
    throw new TheoremError('unsupported', `the Messages API cannot read ${part.mimeType}`);
  if (isMediaRefPart(part)) return [{ type: block.type, source: { type: 'url', url: part.uri } }];
  if (block.type === 'text') {
    const data = new TextDecoder().decode(base64ToBytes(part.data));
    return [{ type: 'document', source: { type: 'text', media_type: 'text/plain', data } }];
  }
  // probed 2026-12-26: an image named as another type is refused, so its own bytes name it.
  const own =
    block.type === 'image' && IMAGE_OPENINGS.find(([, opening]) => part.data.startsWith(opening));
  const media_type = own ? own[0] : block.mime;
  return [{ type: block.type, source: { type: 'base64', media_type, data: part.data } }];
}

/**
 * Parts as content blocks. Text alone is one block, joined as the history joins it: a turn's first
 * call sends its input in parts and its later calls send the same words from the history.
 */
function contentBlocks(parts: readonly InteractionPart[]): JsonObject[] {
  if (parts.every((part) => part.type === 'text'))
    return textBlock(parts.map((part) => (part.type === 'text' ? part.text : '')).join(''));
  return parts.flatMap(partBlocks);
}

/**
 * A host's own call id, in the characters the API allows. An id that has another one goes out
 * wholly as its bytes, and so does one that looks like such bytes, so two ids never become one.
 */
function wireCallId(id: string | undefined): string {
  if (!id) throw new TheoremError('request', 'a tool call in the history has no id');
  if (/^(?!hex_)[A-Za-z0-9_-]+$/.test(id)) return id;
  const bytes = Array.from(new TextEncoder().encode(id), (byte) =>
    byte.toString(16).padStart(2, '0'),
  );
  return `hex_${bytes.join('')}`;
}

function assistantBlocks(message: TurnHistoryMessage): JsonObject[] {
  return [
    ...contentBlocks(historyMessageParts(message)),
    ...(message.tool_calls ?? []).map((call) => ({
      type: 'tool_use',
      id: wireCallId(call.id),
      name: call.function.name,
      input: historyToolArguments(call.function.arguments) as JsonObject,
    })),
  ];
}

function resultBlock(message: TurnHistoryMessage): JsonObject {
  const content = contentBlocks(historyMessageParts(message));
  return {
    type: 'tool_result',
    tool_use_id: wireCallId(message.tool_call_id),
    ...(content.length > 0 ? { content } : {}),
    ...(isFramedToolFailure(message.content ?? '') ? { is_error: true } : {}),
  };
}

/**
 * An empty result for each call of a reply that ended the turn, as a structured answer does.
 * why: the history holds that answer as words, and the API refuses a call with no result after it.
 */
function answerResults(reply: readonly JsonObject[]): JsonObject[] {
  return reply.flatMap((block) =>
    block.type === 'tool_use' ? [{ type: 'tool_result', tool_use_id: block.id ?? '' }] : [],
  );
}

/** A user message as it first went out, when its words are still the same. */
function askedBlocks(message: TurnHistoryMessage, sent: SentText | undefined): JsonObject[] {
  const blocks = contentBlocks(historyMessageParts(message));
  if (!sent) return blocks;
  const at = blocks.findIndex(({ type }) => type === 'text');
  const text = blocks[at]?.text;
  if (text !== sent.text && text !== withoutUserFence(sent.text)) return blocks;
  return blocks.toSpliced(at, 1).toSpliced(sent.block, 0, ...textBlock(sent.text));
}

/** What to keep of a user message that a host's history may hold in another form: tagged, or with files. */
function sentText(at: number, blocks: readonly JsonObject[]): SentText[] {
  const block = blocks.findIndex(({ type }) => type === 'text');
  const text = blocks[block]?.text;
  if (typeof text !== 'string') return [];
  const same = blocks.length === 1 && withoutUserFence(text) === text;
  return same ? [] : [{ at, text, block }];
}

/** A system message's text. */
function systemText(message: TurnHistoryMessage): string {
  return historyMessageParts(message)
    .map((part) => {
      if (part.type === 'text') return part.text;
      throw new TheoremError(
        'request',
        `the Messages API takes text alone in a system message, not ${part.mimeType}`,
      );
    })
    .join('');
}

/** The history without the system messages that lead it, and the system text with them. */
function splitSystem(request: ProtocolRequest): { system: string; from: number } {
  const history = request.history ?? [];
  const lead = history.findIndex((message) => historyMessageRole(message) !== 'system');
  const from = lead === -1 ? history.length : lead;
  const texts = history.slice(0, from).map(systemText);
  return { system: [request.system, ...texts].filter(Boolean).join('\n\n'), from };
}

/** A request's messages, and what a check of the replies among them needs. */
interface Wire extends Pick<Prompt, 'messages' | 'asked' | 'rest'> {
  /** For each reply sent as Claude wrote it, the messages since the one before it. */
  since: Map<SavedReply, WireMessage[]>;
}

/** The history and the input as messages, each reply in `replies` sent as Claude wrote it. */
function wireMessages(
  request: ProtocolRequest,
  from: number,
  replies: readonly SavedReply[],
  asked: readonly SentText[],
): Wire {
  const history = request.history ?? [];
  const written = new Map(replies.map((reply) => [history[reply.at], reply]));
  const before = new Map(asked.map((sent) => [history[sent.at], sent]));
  const places = new Map(history.map((message, at) => [message, at]));
  const out: WireMessage[] = [];
  const kept: SentText[] = [];
  const since: Wire['since'] = new Map();
  let replyEnd = 0;
  let results: JsonObject[] | undefined;
  const push = (role: WireMessage['role'], content: JsonObject[]) => {
    if (content.length > 0) out.push({ role, content });
  };
  /** Ends what Claude reads before a reply with the words that asked for it. */
  const pushNote = (note: string | undefined) => {
    const last = out.at(-1);
    if (last?.role === 'user') last.content.push(...textBlock(note ?? ''));
    else push('user', textBlock(note ?? ''));
  };
  const sent = withCarriedToolFiles(withCarriedAssistantFiles(history.slice(from)), RESULT_PARTS);
  for (const message of sent) {
    if (message.role === 'tool') {
      // invariant: every result of one reply's calls stands in the one message after it.
      if (results) results.push(resultBlock(message));
      else {
        results = [resultBlock(message)];
        push('user', results);
      }
      continue;
    }
    results = undefined;
    if (historyMessageRole(message) === 'assistant') {
      const reply = written.get(message);
      if (!reply) {
        push('assistant', assistantBlocks(message));
        continue;
      }
      pushNote(reply.note);
      since.set(reply, out.slice(replyEnd));
      push('assistant', reply.content);
      replyEnd = out.length;
      if (!message.tool_calls) push('user', answerResults(reply.content));
    }
    // why: a later system message goes on the user's side; only some models take one mid-conversation.
    else {
      const blocks = askedBlocks(message, before.get(message));
      const at = places.get(message);
      if (at !== undefined) kept.push(...sentText(at, blocks));
      push('user', blocks);
    }
  }
  const input = contentBlocks(turnInput(request));
  kept.push(...sentText(history.length, input));
  push('user', input);
  pushNote(request.lastStepNote);
  return { messages: out, asked: kept, since, rest: out.slice(replyEnd) };
}

/** The input without the kernel's last-step words, which end it. */
function turnInput({ input, lastStepNote }: ProtocolRequest): InteractionPart[] {
  return lastStepNote ? input.slice(0, -1) : input;
}

/**
 * The tools the model may call, with those withdrawn from this step in the places they had: a
 * thinking signature is bound to the list and its order.
 *
 * invariant: probed 2026-12-27: a thinking signature is bound to `eager_input_streaming` too, so a
 * request that does not stream sends it as well. The API takes it there, and it changes nothing.
 */
function toolsOf(request: ProtocolRequest): JsonObject[] {
  const { declaredTools: declared = [], wireTools: wire = [] } = request;
  const names = new Set(declared.map((tool) => tool.name));
  const sent = [...declared, ...wire.filter((tool) => !names.has(tool.name))];
  return sent.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters as JsonObject,
    eager_input_streaming: true,
  }));
}

/** A hash of something a thinking signature is bound to. Key order does not count, as the API ignores it. */
function digestOf(value: JsonObject | JsonObject[]): Promise<string> {
  return sha256(JSON.stringify(keySorted(value)));
}

function withoutThinking(reply: SavedReply): SavedReply {
  return { ...reply, content: reply.content.filter((block) => !THINKING.has(block.type)) };
}

/**
 * A request's prompt. Saved replies go back with their thinking up to the first change in what they
 * were written after; from there on the same replies go without any.
 *
 * invariant: probed 2026-12-26: one signature behind a change is refused, and so is one whose
 * reply before it lost its own thinking. Thinking before the change stays good, and so does any
 * Claude writes after it. Probed 2026-12-27: a summary Claude wrote is not bound to the system
 * text or the tools, so it goes back behind new ones, where the thinking after it may not.
 */
export async function promptOf(request: ProtocolRequest<SavedReplies>): Promise<Prompt> {
  const { system, from } = splitSystem(request);
  const tools = toolsOf(request);
  const saved = request.state;
  const held = request.history?.length ?? 0;
  if (saved?.replies.some((reply) => reply.at >= held))
    throw new TheoremError('request', 'the Messages API keeps no conversation: send the history');
  const replies = saved?.replies ?? [];
  const asked = saved?.asked ?? [];
  const head = await digestOf({ system, tools });
  const { since, ...wire } = wireMessages(request, from, replies, asked);
  const now = await Promise.all(
    replies.map(async (reply) => {
      const messages = since.get(reply);
      return messages && { ...reply, since: await digestOf(messages) };
    }),
  );
  const changed = now.findIndex((reply, index) => reply?.since !== replies[index]?.since);
  const good = saved && saved.head !== head ? 0 : changed === -1 ? replies.length : changed;
  const kept = now.flatMap((reply, index) =>
    reply ? [index < good ? reply : withoutThinking(reply)] : [],
  );
  if (good === replies.length) return { system, tools, head, ...wire, replies: kept };
  const { since: _since, ...bare } = wireMessages(request, from, kept, asked);
  return { system, tools, head, ...bare, replies: kept };
}

/**
 * Whether thinking saved from message `from` on stays out of `prompt` because its system text or
 * tools are new.
 */
export function promptChanged(
  saved: SavedReplies | undefined,
  prompt: Prompt,
  from: number,
): boolean {
  return (
    saved !== undefined &&
    saved.head !== prompt.head &&
    saved.replies.some(
      ({ at, content }) => at >= from && content.some((block) => THINKING.has(block.type)),
    )
  );
}

/** What to save once Claude has answered `prompt` with `content`. */
export async function savedReplies(
  request: ProtocolRequest<SavedReplies>,
  prompt: Prompt,
  content: JsonObject[],
): Promise<SavedReplies> {
  const at = (request.history?.length ?? 0) + (turnInput(request).length > 0 ? 1 : 0);
  const note = request.lastStepNote;
  const since = await digestOf(prompt.rest);
  return {
    head: prompt.head,
    replies: [...prompt.replies, { at, content, since, ...(note ? { note } : {}) }],
    asked: prompt.asked,
  };
}

/** The part of the saved state that is about the first `messages` messages. */
export function savedUpTo(saved: SavedReplies, messages: number): SavedReplies | undefined {
  const replies = saved.replies.filter(({ at }) => at < messages);
  const asked = saved.asked.filter(({ at }) => at < messages);
  return replies.length + asked.length > 0 ? { ...saved, replies, asked } : undefined;
}

/**
 * The request for a summary of its first `messages` messages, as a request that sends only those:
 * the one the reply after them answered, with the last-step words that asked for it.
 */
export function summaryRequest(
  request: ProtocolRequest<SavedReplies>,
  messages: number,
): ProtocolRequest<SavedReplies> {
  const { state, ...rest } = request;
  const before = state && savedUpTo(state, messages);
  const note = state?.replies.find(({ at }) => at === messages)?.note;
  return {
    ...rest,
    history: request.history?.slice(0, messages) ?? [],
    input: note ? [{ type: 'text', text: note }] : [],
    ...(note ? { lastStepNote: note } : {}),
    ...(before ? { state: before } : {}),
  };
}

/**
 * What to save once the API has summarized the first `messages` messages: its signed block, where
 * the summary message now stands, then the replies after them.
 *
 * invariant: probed 2026-12-26: thinking in the messages that directly follow the summarized ones
 * stays good behind the block, as long as those were sent as they were when Claude wrote it.
 * The summary covers the last-step words that asked for the reply right after it.
 */
export async function savedSummary(
  request: ProtocolRequest<SavedReplies>,
  messages: number,
  block: JsonObject,
): Promise<SavedReplies> {
  const moved = <T extends { at: number }>(entries: readonly T[] = []): T[] =>
    entries.flatMap((entry) =>
      entry.at < messages ? [] : [{ ...entry, at: entry.at - messages + 1 }],
    );
  const whole = await promptOf({ ...request, input: [] });
  const after = moved(whole.replies).map(({ note, ...reply }) =>
    note && reply.at > 1 ? { ...reply, note } : reply,
  );
  const replies: SavedReply[] = [{ at: 0, content: [block], since: '' }, ...after];
  const asked = moved(whole.asked);
  const summary: TurnHistoryMessage = { role: 'assistant', content: '' };
  const history = [summary, ...(request.history ?? []).slice(messages)];
  const { since } = wireMessages({ ...request, history, input: [] }, 0, replies, asked);
  return {
    head: whole.head,
    replies: await Promise.all(
      replies.map(async (reply) => ({ ...reply, since: await digestOf(since.get(reply) ?? []) })),
    ),
    asked,
  };
}

/** Whether a prompt holds a summary the API wrote, which only a request that names its beta may send. */
export function holdsSummary(prompt: Pick<Prompt, 'replies'>): boolean {
  return prompt.replies.some(({ content }) => content[0]?.type === 'compaction');
}
