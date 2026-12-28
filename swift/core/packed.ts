/** @module Lists of code points as short text, for the tables in `built`. `0` is a place with none. */

export const DIGITS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

/**
 * The points of a text. Each is its distance from the last, five bits a digit with the lowest first,
 * and a sixth bit when more follow. `scripts/swift-core-encodings.ts` writes them.
 */
export function unpack(text: string): number[] {
  const points: number[] = [];
  let last = 0;
  let held = 0;
  let bits = 0;
  for (const digit of text) {
    const value = DIGITS.indexOf(digit);
    held |= (value & 31) << bits;
    bits += 5;
    if (value & 32) continue;
    if (held > 0) last += held % 2 === 0 ? -(held / 2) : (held - 1) / 2;
    points.push(held > 0 ? last : 0);
    held = 0;
    bits = 0;
  }
  return points;
}
