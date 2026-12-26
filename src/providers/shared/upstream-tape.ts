import { redactCanaryText } from '../../guardrails/canary.ts';
import { sha256, sha256Base64 } from '../../kernel/engine/hash.ts';
import { mapStrings } from '../../kernel/engine/tree.ts';

/*invariant:
 * Inline bytes on a taped row are stored as their sha256, never as bytes.
 * The shapes are the ones every taped transport sends (probes 23/09/2026):
 *
 * - `{ mime_type, data }`: Interactions request parts, stream deltas and
 *   buffered steps (image, audio, document); the OpenRouter speech body row.
 * - `{ mimeType, data }`: Theorem's own media parts (a tool's raw output) and
 *   Gemini Live `inlineData`.
 * - `{ b64_json, media_type }`: OpenRouter `/images` `data[]` entries.
 * - a `data:<mime>;base64,<bytes>` string: OpenRouter chat
 *   `message.images[].image_url.url`.
 * - a part that names its own bytes by `type`, with no mime: Interactions
 *   `image` deltas (`data`, probed 30/10/2026), its signatures (`signature` on
 *   a `thought_signature` delta, a `thought` or a `function_call`; 1 000 384
 *   characters on one image call, 02/11/2026), and OpenRouter's
 *   `reasoning.encrypted` (`data`).
 *
 * The hash covers the raw bytes, the same hash a trace blob part carries. A
 * record whose bytes were hashed carries `dataKind: 'sha256'`; a hashed data
 * url becomes `data:<mime>;sha256,<hex>`. Inline data that is not base64 is
 * hashed as text and says so: `dataKind: 'text_sha256'`, `data:<mime>;text_sha256,<hex>`.
 */

const DATA_URL = /^data:([^;,]+);base64,/;

/** Where a part with no mime holds its bytes, by its `type`. */
const BYTES_KEY_BY_TYPE = new Map([
  ['image', 'data'],
  ['audio', 'data'],
  ['thought_signature', 'signature'],
  ['thought', 'signature'],
  ['function_call', 'signature'],
  ['reasoning.encrypted', 'data'],
  ['base64', 'data'],
  ['thinking', 'signature'],
  ['signature_delta', 'signature'],
  ['redacted_thinking', 'data'],
]);

export function inlineBytesKey(rec: Record<string, unknown>): string | undefined {
  const mime = rec.mime_type ?? rec.mimeType;
  if (typeof mime === 'string' && typeof rec.data === 'string') {
    return 'data';
  }
  if (typeof rec.media_type === 'string' && typeof rec.b64_json === 'string') {
    return 'b64_json';
  }
  const key = typeof rec.type === 'string' ? BYTES_KEY_BY_TYPE.get(rec.type) : undefined;
  // why: A call carries an empty `signature` when its thought held the real one; that is no bytes.
  return key && typeof rec[key] === 'string' && rec[key] !== '' ? key : undefined;
}

const BYTES_SHA256 = 'sha256';
const TEXT_SHA256 = 'text_sha256';

async function inlineHash(base64: string): Promise<{ kind: string; hash: string }> {
  const digest = await sha256Base64(base64);
  return digest
    ? { kind: BYTES_SHA256, hash: digest.hash }
    : { kind: TEXT_SHA256, hash: await sha256(base64) };
}

async function scrubString(text: string): Promise<string> {
  const match = DATA_URL.exec(text);
  if (!match) {
    return text;
  }
  const { kind, hash } = await inlineHash(text.slice(match[0].length));
  return `data:${match[1]};${kind},${hash}`;
}

export async function scrubRecord(rec: Record<string, unknown>): Promise<Record<string, unknown>> {
  const bytesKey = inlineBytesKey(rec);
  let dataKind: string | undefined;
  const pairs = await Promise.all(
    Object.entries(rec).map(async ([key, nested]): Promise<[string, unknown]> => {
      if (key === bytesKey && typeof nested === 'string') {
        const { kind, hash } = await inlineHash(nested);
        dataKind = kind;
        return [key, hash];
      }
      return [key, await scrubUpstream(nested)];
    }),
  );
  const out = Object.fromEntries(pairs);
  if (dataKind) {
    out.dataKind = dataKind;
  }
  return out;
}

export function scrubUpstream(value: unknown): Promise<unknown> {
  if (typeof value === 'string') {
    return scrubString(value);
  }
  if (Array.isArray(value)) {
    return Promise.all(value.map((item) => scrubUpstream(item)));
  }
  if (value && typeof value === 'object') {
    return scrubRecord(value as Record<string, unknown>);
  }
  return Promise.resolve(value);
}

export function removeCanaries(text: string, canaries: readonly string[]): string {
  return canaries.reduce((out, canary) => redactCanaryText(out, canary), text);
}

export function redactCanaryInTree(value: unknown, canaries: readonly string[]): unknown {
  if (!canaries.some(Boolean)) {
    return value;
  }
  return mapStrings(value, (text) => removeCanaries(text, canaries));
}

export async function tapeUpstream(value: unknown, canaries: readonly string[]): Promise<unknown> {
  return redactCanaryInTree(await scrubUpstream(value), canaries);
}
