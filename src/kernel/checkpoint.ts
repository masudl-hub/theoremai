import { z } from 'zod';
import { type JsonValue, jsonValueSchema, keySorted } from './json.ts';
import type { InteractionPart, TurnHistoryMessage } from './types.ts';
import { sentMimeType } from './util/mime.ts';

/**
 * A protocol's saved continuation, and what it was saved for. It is used only when the next call
 * goes to the same protocol, provider registration, connection, model, key slot, and keyed options.
 */
export interface ProviderCheckpoint {
  protocol: string;
  provider: string;
  /** The protocol's `continuation.version` the data was written under. */
  version: number;
  apiId: string;
  /** The slot whose key the saved state belongs to. */
  keySlot?: string;
  /** Hash of the provider's connection and the options the protocol keys its state on. */
  compatibilityKey: string;
  coveredHistoryLength: number;
  coveredHistoryHash: string;
  /**
   * A hash of each covered message, for a protocol that can go on from part of its state: a host
   * that changed a later message still gets the state for those before it.
   */
  coveredMessageHashes?: string[];
  data: JsonValue;
  /** The wire's own id for each Theorem call id the saved state holds, sent back in its place. */
  wireCallIds?: Record<string, string>;
  /**
   * The file types this model's provider named as ones it cannot read, and its words. The next turn
   * on the model reads the history without them, as this one did, so the saved state still fits.
   */
  refusedMedia?: { types: string[]; said: string };
}
export const providerCheckpointSchema: z.ZodType<ProviderCheckpoint> = z.strictObject({
  protocol: z.string().min(1),
  provider: z.string().min(1),
  version: z.number().int().positive(),
  apiId: z.string().min(1),
  keySlot: z.string().min(1).optional(),
  compatibilityKey: z.string(),
  coveredHistoryLength: z.number().int().nonnegative(),
  coveredHistoryHash: z.string(),
  coveredMessageHashes: z.array(z.string()).optional(),
  data: jsonValueSchema,
  wireCallIds: z.record(z.string().min(1), z.string().min(1)).optional(),
  refusedMedia: z.strictObject({ types: z.array(z.string().min(1)), said: z.string() }).optional(),
});

/**
 * Why a saved continuation was dropped and the conversation sent from the transcript. On
 * `history_changed`, a protocol that can keeps the part from before the first changed message. On
 * `prompt_changed`, the system text or the tools are not the ones the model's thinking was signed
 * behind: the conversation goes back without that thinking, and the checkpoint still fits.
 */
export type ProviderStateRebuilt =
  | 'provider_changed'
  | 'model_changed'
  | 'connection_changed'
  | 'key_changed'
  | 'history_changed'
  | 'prompt_changed'
  | 'version_changed';
export interface ProviderWarning {
  code: 'provider_state_rebuilt';
  reason: ProviderStateRebuilt;
}
export const providerWarningSchema: z.ZodType<ProviderWarning> = z.strictObject({
  code: z.literal('provider_state_rebuilt'),
  reason: z.enum([
    'provider_changed',
    'model_changed',
    'connection_changed',
    'key_changed',
    'history_changed',
    'prompt_changed',
    'version_changed',
  ]),
});

export interface ProviderContinuationPolicy {
  /**
   * Who holds the conversation a checkpoint continues: the host passes history back, the provider
   * keeps it and the checkpoint travels alone, or the profile is stateless and every request stands
   * alone.
   *
   * @remarks Who holds the conversation a checkpoint continues. `'host'` (unset) passes the covered
   * history back with the checkpoint. `'provider'` passes the checkpoint alone: the provider's
   * stored conversation is the history, and a turn that goes elsewhere needs the host's history.
   * `'stateless'` keeps no conversation: a request that carries history or a checkpoint is refused,
   * and completion carries no checkpoint.
   */
  history?: 'host' | 'stateless' | 'provider';
}
export const providerContinuationSchema: z.ZodType<ProviderContinuationPolicy> = z.strictObject({
  history: z.enum(['host', 'stateless', 'provider']).optional(),
});

const CONTEXT_OPEN = /<turn_context from="(?:server|client)">\n/y;
const CONTEXT_CLOSE = '\n</turn_context>\n\n';
const USER_OPEN = /<user_data(?: id="[^"\n]*")?>\n/y;
const USER_CLOSE = '\n</user_data>';

/** Where `tag` ends when it stands at `at`, or -1. */
function endOfTag(tag: RegExp, text: string, at: number): number {
  tag.lastIndex = at;
  return tag.test(text) ? tag.lastIndex : -1;
}

/**
 * A user message without what a turn sends around it, the `<user_data>` tags and any
 * `<turn_context>` blocks before them; a host's history has neither. What follows the tags, such as
 * the note for a file the provider refused, stays.
 */
export function withoutUserFence(text: string): string {
  let at = 0;
  // invariant: a person writes this text, so each block is read once, in one way. A pattern that can
  // match the blocks in many ways takes exponential time on text made for it.
  for (;;) {
    const inside = endOfTag(CONTEXT_OPEN, text, at);
    if (inside === -1) break;
    const close = text.indexOf(CONTEXT_CLOSE, inside);
    if (close === -1) return text;
    at = close + CONTEXT_CLOSE.length;
  }
  const inside = endOfTag(USER_OPEN, text, at);
  const close = text.lastIndexOf(USER_CLOSE);
  if (inside === -1 || close < inside) return text;
  return text.slice(inside, close) + text.slice(close + USER_CLOSE.length);
}

/**
 * What a message says, in the one form the kernel's history and a host's share: no user tags, the
 * text before the files, `image/jpg` by its real name, and no space around a reply, since the turn's
 * own text events put a blank line between two calls' words.
 */
function canonicalParts(message: TurnHistoryMessage): InteractionPart[] {
  const parts: InteractionPart[] = [
    ...(message.content === undefined ? [] : [{ type: 'text' as const, text: message.content }]),
    ...(message.parts ?? []),
  ];
  if (message.role === 'assistant')
    return parts.flatMap((part): InteractionPart[] => {
      if (part.type !== 'text') return [part];
      const text = part.text.trim();
      return text ? [{ ...part, text }] : [];
    });
  if (message.role !== 'user') return parts;
  const texts = parts.flatMap((part) =>
    part.type === 'text' ? [{ ...part, text: withoutUserFence(part.text) }] : [],
  );
  const files = parts.flatMap((part) =>
    part.type === 'text' ? [] : [{ ...part, mimeType: sentMimeType(part.mimeType) }],
  );
  return [...texts, ...files];
}

export async function historyHash(history: readonly TurnHistoryMessage[]): Promise<string> {
  const hash = await crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(
      JSON.stringify(
        keySorted(
          history.map((message) => {
            const parts = canonicalParts(message);
            const { content: _content, parts: _parts, ...rest } = message;
            return { ...rest, ...(parts.length ? { parts } : {}) };
          }),
        ),
      ),
    ),
  );
  let hex = '';
  for (const byte of new Uint8Array(hash)) hex += byte.toString(16).padStart(2, '0');
  return hex;
}

/** A hash of each message, as `historyHash` reads it. */
export function messageHashes(history: readonly TurnHistoryMessage[]): Promise<string[]> {
  return Promise.all(history.map((message) => historyHash([message])));
}
