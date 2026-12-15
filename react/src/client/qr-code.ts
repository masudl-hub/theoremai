/**
 * A QR code as shapes to draw: its modules, its three finder eyes, and the square left clear for a
 * mark at its centre. Drawing them is the page's (`QrCode`), so the code takes the theme's look
 * rather than black squares on white.
 *
 * @module
 */

import { correction, generate } from 'lean-qr';

/** One dark module, at its column and row. */
export type QrModule = { x: number; y: number };

export type QrShape = {
  /** Modules per side, without the quiet zone. */
  size: number;
  /** The dark modules outside the eyes and the mark's square. */
  modules: QrModule[];
  /** Each finder eye's top-left corner; an eye is 7 modules square. */
  eyes: QrModule[];
  /** The square cleared for a mark, in modules; null without one. */
  markArea: { start: number; span: number } | null;
};

/** An eye's side, in modules. */
export const QR_EYE_SPAN = 7;

/**
 * The share of the code's side a mark may cover. why: at error correction H a code reads with up
 * to 30% of its modules lost; a fifth of the side clears about 4% of them, which leaves the
 * scanner a wide margin for glare and a tilted phone.
 */
const MARK_SHARE = 0.2;

function inEye(x: number, y: number, size: number): boolean {
  const far = size - QR_EYE_SPAN;
  const near = (v: number) => v < QR_EYE_SPAN;
  const end = (v: number) => v >= far;
  return (near(x) && near(y)) || (end(x) && near(y)) || (near(x) && end(y));
}

/** The mark's square: odd, so it centres on a module, and at least 3 modules across. */
function markAreaFor(size: number): { start: number; span: number } {
  const raw = Math.max(3, Math.floor(size * MARK_SHARE));
  const span = raw % 2 === 0 ? raw + 1 : raw;
  return { start: Math.floor((size - span) / 2), span };
}

/**
 * The shapes of the code for `text`. With a mark the code is made at error correction H, so the
 * cleared centre still reads; without one, at M.
 */
export function qrShape(text: string, options: { hasMark: boolean }): QrShape {
  const code = generate(text, {
    minCorrectionLevel: options.hasMark ? correction.H : correction.M,
  });
  const size = code.size;
  const markArea = options.hasMark ? markAreaFor(size) : null;
  const inMark = (x: number, y: number) =>
    markArea !== null &&
    x >= markArea.start &&
    x < markArea.start + markArea.span &&
    y >= markArea.start &&
    y < markArea.start + markArea.span;
  const modules: QrModule[] = [];
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      if (code.get(x, y) && !inEye(x, y, size) && !inMark(x, y)) {
        modules.push({ x, y });
      }
    }
  }
  const far = size - QR_EYE_SPAN;
  return {
    size,
    modules,
    eyes: [
      { x: 0, y: 0 },
      { x: far, y: 0 },
      { x: 0, y: far },
    ],
    markArea,
  };
}
