/** Decodes a base64 string to bytes. */
export function base64ToBytes(data: string): Uint8Array<ArrayBuffer> {
  const bin = atob(data);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

/** Encodes bytes as a base64 string. */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = '';
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin);
}

/** Bytes in one base64 group, and the characters that spell them. */
const GROUP_BYTES = 3;
const GROUP_CHARS = 4;

/** The number of bytes base64 `data` decodes to, read from its length and padding without decoding it. */
export function base64DecodedLength(data: string): number {
  const pad = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
  return Math.floor((data.length * GROUP_BYTES) / GROUP_CHARS) - pad;
}
