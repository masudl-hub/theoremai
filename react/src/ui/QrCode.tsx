import { type ComponentType, type CSSProperties, type SVGProps, useMemo } from 'react';
import { QR_EYE_SPAN, type QrModule, qrShape } from '../client/qr-code.ts';

/**
 * An app's mark: an SVG glyph that fills the box it is given. Each place that shows it sizes it,
 * so a mark is never drawn at its own size.
 */
export type AppMark = ComponentType<SVGProps<SVGSVGElement>>;

/** How the code's modules are drawn. */
export type QrCodeLook = 'dots' | 'rounded' | 'squares';

export type QrCodeProps = {
  /** What the code holds. */
  text: string;
  /** What a screen reader says for the code. */
  label: string;
  /** How its modules are drawn; `dots` by default. */
  look?: QrCodeLook;
  /** Drawn at the centre, inside a square the code leaves clear (an app's mark). */
  mark?: AppMark;
  /** Its side, as any CSS length; 100% of its box by default. */
  size?: string;
};

/**
 * The quiet zone, in modules. why: scanners need a clear margin round the code; the plate around it
 * is the theme's paper, so two modules of it, with the plate's own padding, read on every camera
 * tried, where the standard's four make the code small in a dialog.
 */
const QUIET = 2;

/**
 * The code's colours. invariant: a code reads dark on light, so the plate keeps the theme's light
 * palette in dark mode too (`color-scheme: light` resolves every `light-dark()` token light). A
 * theme recolours it with `--theorem-code-ink` (the modules and eyes) and `--theorem-code-paper`.
 */
const PLATE: CSSProperties = {
  colorScheme: 'light',
  display: 'block',
  borderRadius: 'var(--radius-container)',
  background: 'var(--theorem-code-paper, var(--color-background-card))',
  color: 'var(--theorem-code-ink, var(--color-text-primary))',
};

function Module({ at, look }: { at: QrModule; look: QrCodeLook }) {
  if (look === 'dots') {
    return <circle cx={at.x + 0.5} cy={at.y + 0.5} r={0.42} />;
  }
  const inset = look === 'rounded' ? 0.06 : 0;
  return (
    <rect
      x={at.x + inset}
      y={at.y + inset}
      width={1 - inset * 2}
      height={1 - inset * 2}
      rx={look === 'rounded' ? 0.3 : 0}
    />
  );
}

/** A finder eye: its ring, one module thick, and its 3-module pupil. */
function Eye({ at, look }: { at: QrModule; look: QrCodeLook }) {
  const ring = look === 'squares' ? 0 : 2;
  const pupil = look === 'squares' ? 0 : 1;
  return (
    <g>
      <rect
        x={at.x + 0.5}
        y={at.y + 0.5}
        width={QR_EYE_SPAN - 1}
        height={QR_EYE_SPAN - 1}
        rx={ring}
        fill="none"
        stroke="currentColor"
        strokeWidth={1}
      />
      <rect x={at.x + 2} y={at.y + 2} width={3} height={3} rx={pupil} />
    </g>
  );
}

/**
 * A QR code in the theme's look: its modules as dots, rounded or square, its eyes rounded to
 * match, and room at its centre for a mark. It is drawn as SVG, so it stays sharp at any size.
 */
export function QrCode({ text, label, look = 'dots', mark: Mark, size = '100%' }: QrCodeProps) {
  const shape = useMemo(() => qrShape(text, { hasMark: Mark !== undefined }), [text, Mark]);
  const side = shape.size + QUIET * 2;
  const area = shape.markArea;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`${-QUIET} ${-QUIET} ${side} ${side}`}
      width={size}
      height={size}
      fill="currentColor"
      style={PLATE}
    >
      {shape.modules.map((at) => (
        <Module key={`${at.x}.${at.y}`} at={at} look={look} />
      ))}
      {shape.eyes.map((at) => (
        <Eye key={`${at.x}.${at.y}`} at={at} look={look} />
      ))}
      {area !== null && Mark !== undefined ? (
        // why: A nested svg gives the mark the cleared square as its viewport, so a mark drawn as
        // an svg at 100% fills it; a module's margin is left on each side.
        <svg
          x={area.start + 0.5}
          y={area.start + 0.5}
          width={area.span - 1}
          height={area.span - 1}
          aria-hidden="true"
        >
          <Mark width="100%" height="100%" />
        </svg>
      ) : null}
    </svg>
  );
}
