/**
 * Writes `swift/Sources/TheoremUI/Parts/Theme/ThemeDefaults.swift`: the values of the Swift theme
 * that equal a value of the web theme today. The hand-written structs take their defaults from it.
 *
 * The values are read from the web theme, not copied here:
 *
 * - `react/src/ui/built/theme.css` holds the resolved tokens of `react/src/ui/theorem-theme.ts`,
 *   light and dark. The first block is the desktop theme; the block under the coarse-pointer
 *   media query is the phone's.
 * - `react/node_modules/@astryxdesign/core/dist/astryx.css` holds the base tokens that Astryx
 *   gives the theme: spacing, easing and font weights.
 * - `react/src/ui/trace-patterns.tsx` holds the chart fills, which are not tokens.
 *
 * Each mapped name in `COLOR_TOKENS`, `SYNTAX`, `CHARTS`, `RADIUS`, `SHADOWS`, `MOTION`, `TYPE`
 * and the spacing unit is a Swift value that equals its web value. A Swift value that differs from
 * the web, or has no web token, is not listed: it stays written by hand. A mapped token that the
 * web theme no longer has makes this script fail.
 *
 *   deno task swift-theme
 *
 * @module
 */

import { fileURLToPath } from 'node:url';

const ROOT = new URL('../', import.meta.url);
export const OUT = new URL('swift/Sources/TheoremUI/Parts/Theme/ThemeDefaults.swift', ROOT);
const BUILT = new URL('react/src/ui/built/theme.css', ROOT);
const BASE = new URL('react/node_modules/@astryxdesign/core/dist/astryx.css', ROOT);
const TRACE = new URL('react/src/ui/trace-patterns.tsx', ROOT);

/** Which block of the built theme a token is read from. */
type Scope = 'desktop' | 'phone';

const COLOR_TOKENS: [string, string][] = [
  ['surface', '--color-background-surface'],
  ['body', '--color-background-body'],
  ['card', '--color-background-card'],
  ['popover', '--color-background-popover'],
  ['muted', '--color-background-muted'],
  ['inverted', '--color-background-inverted'],
  ['accent', '--color-accent'],
  ['accentMuted', '--color-accent-muted'],
  ['onAccent', '--color-on-accent'],
  ['neutral', '--color-neutral'],
  ['pressed', '--color-overlay-pressed'],
  ['hovered', '--color-overlay-hover'],
  ['overlay', '--color-overlay'],
  ['text', '--color-text-primary'],
  ['textSecondary', '--color-text-secondary'],
  ['textDisabled', '--color-text-disabled'],
  ['textAccent', '--color-text-accent'],
  ['textInfo', '--color-text-info'],
  ['textSuccess', '--color-text-success'],
  ['textWarning', '--color-text-warning'],
  ['textError', '--color-text-error'],
  ['icon', '--color-icon-primary'],
  ['iconSecondary', '--color-icon-secondary'],
  ['info', '--color-info'],
  ['success', '--color-success'],
  ['warning', '--color-warning'],
  ['error', '--color-error'],
  ['infoMuted', '--color-info-muted'],
  ['successMuted', '--color-success-muted'],
  ['warningMuted', '--color-warning-muted'],
  ['errorMuted', '--color-error-muted'],
  ['border', '--color-border'],
  ['borderStrong', '--color-border-emphasized'],
  ['borderControl', '--color-border-control'],
  ['skeleton', '--color-skeleton'],
  ['track', '--color-track'],
  ['tagRed', '--color-background-red'],
  ['tagRedText', '--color-text-red'],
  ['tagOrange', '--color-background-orange'],
  ['tagOrangeText', '--color-text-orange'],
  ['tagYellow', '--color-background-yellow'],
  ['tagYellowText', '--color-text-yellow'],
  ['tagBlue', '--color-background-blue'],
  ['tagBlueText', '--color-text-blue'],
];

/** Code colours: each is `--color-syntax-<name>`. */
const SYNTAX = [
  'keyword',
  'string',
  'comment',
  'number',
  'function',
  'type',
  'variable',
  'operator',
  'constant',
  'tag',
  'attribute',
  'property',
  'punctuation',
  'background',
];

/** Chart fills: the constants of `trace-patterns.tsx`, each a `light-dark(...)` fallback. */
const CHARTS: [string, string][] = [
  ['clear', 'TRACE_CLEAR'],
  ['shade1', 'TRACE_SHADE_1'],
  ['shade2', 'TRACE_SHADE_2'],
  ['shade3', 'TRACE_SHADE_3'],
  ['hatchBase', 'HATCH_BASE'],
  ['hatchStripe', 'HATCH_STRIPE'],
  ['failed', 'TRACE_FAILED'],
];

/** Radius, in points: a token's rem or px. */
const RADIUS: [string, string][] = [
  ['inner', '--radius-inner'],
  ['element', '--radius-element'],
  ['container', '--radius-container'],
  ['page', '--radius-page'],
  ['chat', '--radius-chat'],
];

/** Shadow layers: the token's `0 <y>px <blur>px light-dark(...)` layers. */
const SHADOWS: [string, string][] = [
  ['low', '--shadow-low'],
  ['medium', '--shadow-med'],
  ['high', '--shadow-high'],
];

/** Durations, in seconds, and the easing curve of the motion. */
const MOTION: [string, string][] = [
  ['fast', '--duration-fast'],
  ['medium', '--duration-medium'],
  ['slow', '--duration-slow'],
];

/** The type sizes, line heights and weights: [constant, scope, token, kind]. */
const TYPE: [string, Scope, string, 'px' | 'num' | 'weight'][] = [
  ['desktopBodySize', 'desktop', '--font-size-base', 'px'],
  ['desktopBodyLeading', 'desktop', '--text-body-leading', 'num'],
  ['desktopBodyWeight', 'desktop', '--text-body-weight', 'weight'],
  ['desktopLargeSize', 'desktop', '--font-size-lg', 'px'],
  ['desktopLargeLeading', 'desktop', '--text-large-leading', 'num'],
  ['desktopLargeWeight', 'desktop', '--text-large-weight', 'weight'],
  ['desktopLabelSize', 'desktop', '--font-size-base', 'px'],
  ['desktopLabelLeading', 'desktop', '--text-label-leading', 'num'],
  ['desktopLabelWeight', 'desktop', '--text-label-weight', 'weight'],
  ['desktopSupportingSize', 'desktop', '--font-size-sm', 'px'],
  ['desktopSupportingLeading', 'desktop', '--text-supporting-leading', 'num'],
  ['desktopSupportingWeight', 'desktop', '--text-supporting-weight', 'weight'],
  ['desktopCodeSize', 'desktop', '--text-code-size', 'px'],
  ['desktopCodeLeading', 'desktop', '--text-code-leading', 'num'],
  ['desktopCodeWeight', 'desktop', '--text-code-weight', 'weight'],
  ['desktopHeading1Size', 'desktop', '--text-heading-1-size', 'px'],
  ['desktopHeading1Leading', 'desktop', '--text-heading-1-leading', 'num'],
  ['desktopHeading1Weight', 'desktop', '--text-heading-1-weight', 'weight'],
  ['desktopHeading2Size', 'desktop', '--text-heading-2-size', 'px'],
  ['desktopHeading2Leading', 'desktop', '--text-heading-2-leading', 'num'],
  ['desktopHeading2Weight', 'desktop', '--text-heading-2-weight', 'weight'],
  ['desktopHeading3Size', 'desktop', '--text-heading-3-size', 'px'],
  ['desktopHeading3Leading', 'desktop', '--text-heading-3-leading', 'num'],
  ['desktopHeading3Weight', 'desktop', '--text-heading-3-weight', 'weight'],
  ['desktopHeading4Size', 'desktop', '--text-heading-4-size', 'px'],
  ['desktopHeading4Leading', 'desktop', '--text-heading-4-leading', 'num'],
  ['desktopHeading4Weight', 'desktop', '--text-heading-4-weight', 'weight'],
  ['desktopHeading5Size', 'desktop', '--text-heading-5-size', 'px'],
  ['desktopHeading5Leading', 'desktop', '--text-heading-5-leading', 'num'],
  ['desktopHeading5Weight', 'desktop', '--text-heading-5-weight', 'weight'],
  ['desktopHeading6Size', 'desktop', '--text-heading-6-size', 'px'],
  ['desktopHeading6Leading', 'desktop', '--text-heading-6-leading', 'num'],
  ['desktopHeading6Weight', 'desktop', '--text-heading-6-weight', 'weight'],
  ['phoneBodyWeight', 'phone', '--text-body-weight', 'weight'],
  ['phoneLargeSize', 'phone', '--font-size-lg', 'px'],
  ['phoneLargeWeight', 'phone', '--text-large-weight', 'weight'],
  ['phoneLabelSize', 'phone', '--font-size-base', 'px'],
  ['phoneLabelWeight', 'phone', '--text-label-weight', 'weight'],
  ['phoneSupportingSize', 'phone', '--font-size-sm', 'px'],
  ['phoneSupportingWeight', 'phone', '--text-supporting-weight', 'weight'],
  ['phoneCodeWeight', 'phone', '--text-code-weight', 'weight'],
  ['phoneHeading1Size', 'phone', '--text-heading-1-size', 'px'],
  ['phoneHeading1Weight', 'phone', '--text-heading-1-weight', 'weight'],
  ['phoneHeading2Size', 'phone', '--text-heading-2-size', 'px'],
  ['phoneHeading2Weight', 'phone', '--text-heading-2-weight', 'weight'],
  ['phoneHeading3Size', 'phone', '--text-heading-3-size', 'px'],
  ['phoneHeading3Weight', 'phone', '--text-heading-3-weight', 'weight'],
  ['phoneHeading4Weight', 'phone', '--text-heading-4-weight', 'weight'],
  ['phoneHeading5Weight', 'phone', '--text-heading-5-weight', 'weight'],
  ['phoneHeading6Weight', 'phone', '--text-heading-6-weight', 'weight'],
];

const WEIGHT_CASE: Record<string, string> = {
  '400': '.regular',
  '500': '.medium',
  '600': '.semibold',
  '700': '.bold',
};

type Decls = Map<string, string>;

/** Every `--name: value` in `text`, the first of each name kept. */
function declarations(text: string): Decls {
  const out: Decls = new Map();
  for (const m of text.matchAll(/(--[\w-]+):\s*([^;]+);/g)) {
    if (!out.has(m[1])) out.set(m[1], m[2].trim());
  }
  return out;
}

function readWeb() {
  const built = Deno.readTextFileSync(BUILT);
  const at = built.indexOf('@media (width < 1024px) and (pointer: coarse)');
  const end = built.indexOf('@layer astryx-theme {', at);
  if (at < 0 || end < 0) throw new Error('theme.css has no phone block: run `astryx theme build`');
  const desktop = declarations(built.slice(0, at));
  const phone = declarations(built.slice(at, end));
  const base = declarations(Deno.readTextFileSync(BASE));
  const trace = Deno.readTextFileSync(TRACE);
  return { desktop, phone, base, trace };
}

type Web = ReturnType<typeof readWeb>;

/** The tokens that Astryx's base sheet sets and the web theme does not override. */
const BASE_TOKENS = /^--(font|ease|spacing)-/;

/** A token's value, with every `var(...)` followed. Throws if the web theme has no such token. */
function token(web: Web, scope: Scope, name: string, depth = 0): string {
  const own = scope === 'phone' ? web.phone : web.desktop;
  const fromBase = BASE_TOKENS.test(name) ? web.base.get(name) : undefined;
  const value = own.get(name) ?? web.desktop.get(name) ?? fromBase;
  if (value === undefined) throw new Error(`the web theme has no ${name}`);
  const ref = value.match(/^var\((--[\w-]+)/);
  if (ref && depth < 10) return token(web, scope, ref[1], depth + 1);
  return value;
}

/** A length in points: `14px`, `0.875rem`, or the root size of a `min(calc(...rem ...))`. */
function points(value: string): number {
  const calc = value.match(/calc\(([\d.]+)rem/);
  if (calc) return Number(calc[1]) * 16;
  const rem = value.match(/^([\d.]+)rem$/);
  if (rem) return Number(rem[1]) * 16;
  const px = value.match(/^([\d.]+)px$/);
  if (px) return Number(px[1]);
  throw new Error(`not a length: ${value}`);
}

interface Rgba {
  rgb: number;
  alpha: number;
}

function hex(text: string): Rgba {
  const m = text.trim().match(/^#([0-9a-f]{6})([0-9a-f]{2})?$/i);
  if (!m) throw new Error(`not a colour: ${text}`);
  return { rgb: parseInt(m[1], 16), alpha: m[2] ? parseInt(m[2], 16) : 255 };
}

/** A colour, light and dark: `#rrggbb[aa]`, or `light-dark(#.., #..)`. */
function colour(value: string): { light: Rgba; dark: Rgba } {
  const pair = value.match(/^light-dark\((#[0-9a-fA-F]+),\s*(#[0-9a-fA-F]+)\)$/);
  if (pair) return { light: hex(pair[1]), dark: hex(pair[2]) };
  const one = hex(value);
  return { light: one, dark: one };
}

function colourLiteral(c: { light: Rgba; dark: Rgba }): string {
  const opacity = (alpha: number, name: string) =>
    alpha === 255 ? '' : `, ${name}: ${alpha}.0 / 255`;
  const hexOf = (n: number) => `0x${n.toString(16).padStart(6, '0')}`;
  return `ThemeColor(${hexOf(c.light.rgb)}, ${hexOf(c.dark.rgb)}${opacity(c.light.alpha, 'lightOpacity')}${opacity(c.dark.alpha, 'darkOpacity')})`;
}

/** Shadow layers: `0 <y>px <blur>px light-dark(oklch(0 0 0 / a%), oklch(0 0 0 / b%))`. */
function shadowLayers(value: string): string[] {
  const layers = [
    ...value.matchAll(
      /0 (\d+)px (\d+)px light-dark\(oklch\(0 0 0 \/ ([\d.]+)%\), oklch\(0 0 0 \/ ([\d.]+)%\)\)/g,
    ),
  ];
  if (layers.length === 0) throw new Error(`not a shadow: ${value}`);
  return layers.map(
    (m) =>
      `TheoremTheme.ShadowLayer(${Number(m[3]) / 100}, ${Number(m[4]) / 100}, blur: ${m[2]}, y: ${m[1]})`,
  );
}

function traceColour(web: Web, constant: string): string {
  const m = web.trace.match(
    new RegExp(`const ${constant} = 'var\\([^']*?, (light-dark\\([^']*\\))\\)';`),
  );
  if (!m) throw new Error(`trace-patterns.tsx has no ${constant}`);
  return colourLiteral(colour(m[1]));
}

const cap = (name: string) => name[0].toUpperCase() + name.slice(1);

/** The Swift file: each value that equals the web theme, as a constant of `ThemeDefaults`. */
export function swiftTheme(): string {
  const web = readWeb();
  const lines: string[] = [];
  const add = (name: string, type: string, value: string) =>
    lines.push(`  static let ${name}${type ? `: ${type}` : ''} = ${value}`);

  lines.push(
    '// Written by `deno task swift-theme` from the web theme. Do not edit it.',
    '',
    'import SwiftUI',
    '',
    '/// The values of the web theme that the Swift theme has, as its defaults.',
    'enum ThemeDefaults {',
  );

  lines.push('  // Colours: light and dark.');
  for (const [name, tok] of COLOR_TOKENS) {
    add(`color${cap(name)}`, '', colourLiteral(colour(token(web, 'desktop', tok))));
  }
  for (const name of SYNTAX) {
    add(
      `syntax${cap(name)}`,
      '',
      colourLiteral(colour(token(web, 'desktop', `--color-syntax-${name}`))),
    );
  }
  for (const [name, constant] of CHARTS) add(`chart${cap(name)}`, '', traceColour(web, constant));

  lines.push('  // Radius, in points.');
  for (const [name, tok] of RADIUS)
    add(`radius${cap(name)}`, 'CGFloat', String(points(token(web, 'desktop', tok))));

  lines.push('  // Shadows: each layer is a colour light and dark, a blur and a y offset.');
  for (const [name, tok] of SHADOWS) {
    const layers = shadowLayers(token(web, 'desktop', tok));
    lines.push(`  static let shadow${cap(name)}: [TheoremTheme.ShadowLayer] = [`);
    lines.push(...layers.map((layer) => `    ${layer},`));
    lines.push('  ]');
  }

  lines.push('  // Motion: durations in seconds, and the easing curve.');
  for (const [name, tok] of MOTION) {
    const seconds = Number(token(web, 'desktop', tok).replace(/ms$/, '')) / 1000;
    add(`motion${cap(name)}`, 'Double', String(seconds));
  }
  const curve = token(web, 'desktop', '--ease-standard').match(/cubic-bezier\(([^)]+)\)/);
  if (!curve) throw new Error('--ease-standard is not a cubic-bezier');
  const axes = ['X1', 'Y1', 'X2', 'Y2'];
  for (const [i, axis] of axes.entries()) {
    add(`motionEase${axis}`, 'Double', curve[1].split(',')[i].trim());
  }

  lines.push('  // Spacing: the unit that gaps and padding are multiples of.');
  add('spacingUnit', 'CGFloat', String(points(token(web, 'desktop', '--spacing-1'))));

  lines.push('  // Type: sizes in points, line heights as multiples of the size, and weights.');
  for (const [name, scope, tok, kind] of TYPE) {
    const value = token(web, scope, tok);
    if (kind === 'px') add(name, 'CGFloat', String(points(value)));
    else if (kind === 'num') add(name, 'CGFloat', value);
    else {
      const weight = WEIGHT_CASE[value];
      if (!weight) throw new Error(`${tok} is ${value}, which has no Swift weight`);
      add(name, 'Font.Weight', weight);
    }
  }

  lines.push('}');
  return `${lines.join('\n')}\n`;
}

if (import.meta.main) {
  await Deno.writeTextFile(OUT, swiftTheme());
  console.log(`wrote ${fileURLToPath(OUT)}`);
}
