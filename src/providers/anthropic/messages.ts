import { TheoremError } from '../../guardrails/error.ts';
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

/**
 * Claude's own replies, kept word for word. A thinking block's signature is good only behind the
 * exact system, tools, and messages it was written after; `digest` is a hash of those, the last
 * reply included, over the first `messages` messages.
 */
export interface SavedReplies {
  replies: SavedReply[];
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
  // why: the API refuses a text block with nothing but space in it.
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
): WireMessage[] {
  const history = request.history ?? [];
  const written = new Map(replies.map((reply) => [history[reply.at], reply.content]));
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
    else push('user', contentBlocks(historyMessageParts(message)));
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
function digestOf(prompt: Omit<Prompt, 'replies'>): Promise<string> {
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
  const messages = wireMessages(request, from, replies);
  if (!saved) return { system, tools, messages, replies };
  const covered = messages.slice(0, saved.messages);
  if ((await digestOf({ system, tools, messages: covered })) === saved.digest)
    return { system, tools, messages, replies };
  const bare = withoutThinking(replies);
  return { system, tools, messages: wireMessages(request, from, bare), replies: bare };
}

/** What to save once Claude has answered `prompt` with `content`. */
export async function savedReplies(
  request: ProtocolRequest<SavedReplies>,
  prompt: Prompt,
  content: JsonObject[],
): Promise<SavedReplies> {
  const messages: WireMessage[] = [...prompt.messages, { role: 'assistant', content }];
  const at = (request.history?.length ?? 0) + (request.input.length > 0 ? 1 : 0);
  return {
    replies: [...prompt.replies, { at, content }],
    messages: messages.length,
    digest: await digestOf({ system: prompt.system, tools: prompt.tools, messages }),
  };
}
