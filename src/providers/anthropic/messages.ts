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
import { mimeEssence } from '../../kernel/util/mime.ts';
import { withCarriedAssistantFiles, withCarriedToolFiles } from '../shared/carried-tool-files.ts';
import { historyToolArguments } from '../shared/tool-args.ts';

/** One reply as Claude wrote it: its content blocks, and where its message stands in the history. */
export interface SavedReply {
  at: number;
  content: JsonObject[];
}

/** A user message as it went out in its turn, its `<user_data>` tags on. */
export interface SentText {
  at: number;
  text: string;
}

/**
 * Claude's own replies, kept word for word. A thinking block's signature is good only behind the
 * exact system, tools, and messages it was written after, so `asked` keeps the tags a host's history
 * has not; `digest` is a hash of those, the last
 * reply included, over the first `messages` messages.
 */
export interface SavedReplies {
  replies: SavedReply[];
  asked: SentText[];
  messages: number;
  digest: string;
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
  /** The replies sent back word for word, as this request sent them. */
  replies: SavedReply[];
  /** The earlier user messages sent back with their tags on. */
  asked: SentText[];
}

const RESULT_PARTS: ReadonlySet<InteractionPart['type']> = new Set(['text', 'image', 'document']);

// probed 2026-12-26: `image/tiff` is refused, with these named as the ones allowed.
const IMAGE_TYPES: ReadonlySet<string> = new Set([
  'image/jpeg',
  'image/png',
  'image/gif',
  'image/webp',
]);

const THINKING: ReadonlySet<unknown> = new Set(['thinking', 'redacted_thinking']);

function unreadable(mimeType: string): TheoremError {
  return new TheoremError('unsupported', `the Messages API cannot read ${mimeType}`, {
    refusedMedia: [mimeType],
  });
}

function textBlock(text: string): JsonObject[] {
  // probed 2026-12-26: an empty text block is refused. One of only space says nothing, so it goes too.
  return text.trim() ? [{ type: 'text', text }] : [];
}

function partBlocks(part: InteractionPart): JsonObject[] {
  if (part.type === 'text') return textBlock(part.text);
  const mime = mimeEssence(part.mimeType);
  const image = part.type === 'image' && IMAGE_TYPES.has(mime);
  const pdf = part.type === 'document' && mime === 'application/pdf';
  const plain = part.type === 'document' && mime.startsWith('text/');
  if (!(image || pdf || plain)) throw unreadable(part.mimeType);
  if (isMediaRefPart(part)) {
    if (plain) throw unreadable(part.mimeType);
    return [{ type: part.type, source: { type: 'url', url: part.uri } }];
  }
  if (plain) {
    const data = new TextDecoder().decode(base64ToBytes(part.data));
    return [{ type: 'document', source: { type: 'text', media_type: 'text/plain', data } }];
  }
  return [{ type: part.type, source: { type: 'base64', media_type: mime, data: part.data } }];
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

/** A host's own call id, in the characters the API allows. */
function wireCallId(id: string | undefined): string {
  if (!id) throw new TheoremError('request', 'a tool call in the history has no id');
  return id.replace(/[^A-Za-z0-9_-]/g, '_');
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

/** A user message, with the tags it first went out in when its words are still the same. */
function askedBlocks(message: TurnHistoryMessage, sent: string | undefined): JsonObject[] {
  const blocks = contentBlocks(historyMessageParts(message));
  const only = blocks.length === 1 ? blocks[0]?.text : undefined;
  return sent !== undefined && only === withoutUserFence(sent) ? textBlock(sent) : blocks;
}

/** The history without the system messages that lead it, and the system text with them. */
function splitSystem(request: ProtocolRequest): { system: string; from: number } {
  const history = request.history ?? [];
  const lead = history.findIndex((message) => historyMessageRole(message) !== 'system');
  const from = lead === -1 ? history.length : lead;
  const texts = history.slice(0, from).map((message) => message.content ?? '');
  return { system: [request.system, ...texts].filter(Boolean).join('\n\n'), from };
}

/** The history and the input as messages, each reply in `replies` sent as Claude wrote it. */
function wireMessages(
  request: ProtocolRequest,
  from: number,
  replies: readonly SavedReply[],
  asked: readonly SentText[],
): WireMessage[] {
  const history = request.history ?? [];
  const written = new Map(replies.map((reply) => [history[reply.at], reply.content]));
  const tagged = new Map(asked.map(({ at, text }) => [history[at], text]));
  const out: WireMessage[] = [];
  let results: JsonObject[] | undefined;
  const push = (role: WireMessage['role'], content: JsonObject[]) => {
    if (content.length > 0) out.push({ role, content });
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
    if (historyMessageRole(message) === 'assistant')
      push('assistant', written.get(message) ?? assistantBlocks(message));
    // why: a later system message goes on the user's side; only some models take one mid-conversation.
    else push('user', askedBlocks(message, tagged.get(message)));
  }
  push('user', contentBlocks(request.input));
  return out;
}

function toolsOf(request: ProtocolRequest): JsonObject[] {
  const offered = request.wireTools?.length ? request.wireTools : (request.withdrawnTools ?? []);
  return offered.map((tool) => ({
    name: tool.name,
    description: tool.description,
    input_schema: tool.parameters as JsonObject,
    ...(request.stream === false ? {} : { eager_input_streaming: true }),
  }));
}

/** A hash of what a thinking signature is bound to. Key order does not count, as the API ignores it. */
function digestOf(prompt: Omit<Prompt, 'replies' | 'asked'>): Promise<string> {
  const { system, tools, messages } = prompt;
  return sha256(JSON.stringify(keySorted({ system, tools, messages })));
}

function withoutThinking(replies: readonly SavedReply[]): SavedReply[] {
  return replies.map(({ at, content }) => ({
    at,
    content: content.filter((block) => !THINKING.has(block.type)),
  }));
}

/**
 * A request's prompt. Saved replies go back with their thinking only where everything before it is
 * as it was; otherwise the same replies go without any, which the API takes, where one signature
 * out of place is refused.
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
  const messages = wireMessages(request, from, replies, asked);
  if (!saved) return { system, tools, messages, replies, asked };
  const covered = messages.slice(0, saved.messages);
  if ((await digestOf({ system, tools, messages: covered })) === saved.digest)
    return { system, tools, messages, replies, asked };
  const bare = withoutThinking(replies);
  return {
    system,
    tools,
    messages: wireMessages(request, from, bare, asked),
    replies: bare,
    asked,
  };
}

/** The user messages that go out in a turn's tags. Only text: a file would be saved whole. */
function taggedTexts(messages: readonly TurnHistoryMessage[]): SentText[] {
  return messages.flatMap((message, at) => {
    const parts = historyMessageParts(message);
    if (message.role !== 'user' || !parts.every((part) => part.type === 'text')) return [];
    const text = parts.map((part) => (part.type === 'text' ? part.text : '')).join('');
    return withoutUserFence(text) === text ? [] : [{ at, text }];
  });
}

/** What to save once Claude has answered `prompt` with `content`. */
export async function savedReplies(
  request: ProtocolRequest<SavedReplies>,
  prompt: Prompt,
  content: JsonObject[],
): Promise<SavedReplies> {
  const messages: WireMessage[] = [...prompt.messages, { role: 'assistant', content }];
  const history = request.history ?? [];
  const at = history.length + (request.input.length > 0 ? 1 : 0);
  // why: a turn's own message is in the input or, tags and all, in the history already.
  const fresh = taggedTexts([...history, { role: 'user', parts: request.input }]);
  return {
    replies: [...prompt.replies, { at, content }],
    asked: [...prompt.asked.filter((sent) => !fresh.some(({ at }) => at === sent.at)), ...fresh],
    messages: messages.length,
    digest: await digestOf({ system: prompt.system, tools: prompt.tools, messages }),
  };
}
