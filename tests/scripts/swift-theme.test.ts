/**
 * The look of the SwiftUI views is the web's: each colour, corner, shadow, duration and desktop text
 * style that `swift/Sources/TheoremUI/Parts/Theme` writes down is the built web theme's value.
 */
import { assertEquals } from '@std/assert';

const ROOT = new URL('../../', import.meta.url);
const read = (path: string) => Deno.readTextFileSync(new URL(path, ROOT));
const SWIFT = 'swift/Sources/TheoremUI/Parts/Theme/';

/** The web token each Swift colour is. */
const COLORS: Record<string, string> = {
  surface: 'background-surface',
  body: 'background-body',
  card: 'background-card',
  popover: 'background-popover',
  muted: 'background-muted',
  inverted: 'background-inverted',
  accent: 'accent',
  accentMuted: 'accent-muted',
  onAccent: 'on-accent',
  neutral: 'neutral',
  pressed: 'overlay-pressed',
  hovered: 'overlay-hover',
  overlay: 'overlay',
  text: 'text-primary',
  textSecondary: 'text-secondary',
  textDisabled: 'text-disabled',
  textAccent: 'text-accent',
  textInfo: 'text-info',
  textSuccess: 'text-success',
  textWarning: 'text-warning',
  textError: 'text-error',
  icon: 'icon-primary',
  iconSecondary: 'icon-secondary',
  info: 'info',
  success: 'success',
  warning: 'warning',
  error: 'error',
  infoMuted: 'info-muted',
  successMuted: 'success-muted',
  warningMuted: 'warning-muted',
  errorMuted: 'error-muted',
  border: 'border',
  borderStrong: 'border-emphasized',
  borderControl: 'border-control',
  tileBorder: 'border',
  skeleton: 'skeleton',
  track: 'track',
  tagRed: 'background-red',
  tagRedText: 'text-red',
  tagOrange: 'background-orange',
  tagOrangeText: 'text-orange',
  tagYellow: 'background-yellow',
  tagYellowText: 'text-yellow',
  tagBlue: 'background-blue',
  tagBlueText: 'text-blue',
};
/** Colours with no web token of their own, and why. */
const OWN_COLORS: Record<string, string> = {
  scrim: 'the web dims a picture that fills the screen with the browser’s own backdrop',
};
/** The web mixes these from another colour as it draws. */
const MIXED_SYNTAX: Record<string, string> = {
  added: 'success-muted, at a quarter',
  removed: 'error-muted, at a quarter',
};
const RADIUS: Record<string, string> = {
  inner: 'inner',
  element: 'element',
  tile: 'element',
  container: 'container',
  page: 'page',
  chat: 'chat',
};
const SHADOWS: Record<string, string> = { low: 'low', medium: 'med', high: 'high' };
const TEXT = ['body', 'large', 'label', 'supporting', 'code'];
const WEIGHTS: Record<string, string> = {
  regular: 'normal',
  medium: 'medium',
  semibold: 'semibold',
  bold: 'bold',
};

/** The tokens as the theme's own root declares them; later blocks change them for one part only. */
function webTokens(): Map<string, string> {
  const css = read('react/src/ui/built/theme.css');
  const root = css.slice(css.indexOf('@layer astryx-theme'));
  const tokens = new Map<string, string>();
  for (const [, name, value] of root.matchAll(/^\s*--([\w-]+):\s*([^;]+);/gm)) {
    if (name && value && !tokens.has(name)) tokens.set(name, value);
  }
  return tokens;
}

const tokens = webTokens();
function token(name: string): string {
  const value = tokens.get(name);
  if (value === undefined) throw new Error(`The web theme has no --${name}`);
  return value;
}

type Shade = { rgb: string; alpha: number };
const shade = (hex: string): Shade => ({
  rgb: hex.slice(1, 7).toLowerCase(),
  alpha: Math.round(hex.length === 9 ? Number.parseInt(hex.slice(7), 16) : 255),
});

/** A web colour as its light and dark shades. */
function webColor(name: string): [Shade, Shade] {
  const hexes = token(`color-${name}`).match(/#[0-9a-f]{6,8}/gi) ?? [];
  const [light, dark = light] = hexes;
  if (!light || !dark) throw new Error(`--color-${name} is not written as a hex colour`);
  return [shade(light), shade(dark)];
}

/** What stands between the braces of the type `name`. */
function swiftType(source: string, name: string): string {
  const start = source.indexOf(`struct ${name}:`);
  if (start < 0) throw new Error(`No struct ${name}`);
  return source.slice(start, source.indexOf('init() {}', start));
}

const opacity = (args: string, side: string): number => {
  const found = args.match(new RegExp(`${side}Opacity:\\s*([\\d.]+)(?:\\s*/\\s*([\\d.]+))?`));
  if (!found) return 255;
  return Math.round((Number(found[1]) / Number(found[2] ?? 1)) * 255);
};

/** Each `ThemeColor` the type sets, by name. */
function swiftColors(source: string, type: string): Map<string, [Shade, Shade]> {
  const colors = new Map<string, [Shade, Shade]>();
  const found = swiftType(source, type).matchAll(
    /public var `?(\w+)`? = ThemeColor\(\s*0x([0-9a-f]{6}), 0x([0-9a-f]{6})([^)]*)\)/g,
  );
  for (const [, name = '', light = '', dark = '', rest = ''] of found) {
    colors.set(name, [
      { rgb: light, alpha: opacity(rest, 'light') },
      { rgb: dark, alpha: opacity(rest, 'dark') },
    ]);
  }
  return colors;
}

/**
 * A Swift file with each `ThemeDefaults.name` replaced by the value that `ThemeDefaults.swift`
 * declares for it, so the checks below read the numbers as they are written.
 */
function resolved(source: string): string {
  const defaults = read(`${SWIFT}ThemeDefaults.swift`);
  return source.replace(/ThemeDefaults\.(\w+)/g, (_, name: string) => {
    const declared = defaults.match(
      new RegExp(`static let ${name}(?::[^=\\n]+)? = (\\[\\n[\\s\\S]*?\\n  \\]|[^\\n]+)`),
    );
    if (!declared) throw new Error(`ThemeDefaults.swift has no ${name}`);
    return declared[1] ?? '';
  });
}

const theme = resolved(read(`${SWIFT}TheoremTheme.swift`));
const px = (value: string) =>
  value.endsWith('rem') ? Number.parseFloat(value) * 16 : Number.parseFloat(value);

Deno.test('each colour of the Swift theme is the web theme’s, light and dark', () => {
  const swift = swiftColors(theme, 'Colors');
  const declared = [...swiftType(theme, 'Colors').matchAll(/public var (\w+)/g)].map((m) => m[1]);
  assertEquals([...swift.keys()], declared, 'a colour is written in a way this test cannot read');
  assertEquals(
    [...swift.keys()].filter((name) => !(name in OWN_COLORS)).sort(),
    Object.keys(COLORS).sort(),
    'name the web token of each new colour',
  );
  assertEquals(
    Object.fromEntries(Object.keys(COLORS).map((name) => [name, swift.get(name)])),
    Object.fromEntries(Object.entries(COLORS).map(([name, web]) => [name, webColor(web)])),
  );
});

Deno.test('each colour of code in Swift is the web theme’s', () => {
  const swift = swiftColors(theme, 'SyntaxColors');
  for (const name of Object.keys(MIXED_SYNTAX)) swift.delete(name);
  assertEquals(
    Object.fromEntries(swift),
    Object.fromEntries([...swift.keys()].map((name) => [name, webColor(`syntax-${name}`)])),
  );
});

Deno.test('each colour of the Swift charts is the web charts’', () => {
  const swift = swiftColors(resolved(read(`${SWIFT}ChartFill.swift`)), 'ChartColors');
  const web = [
    ...read('react/src/ui/trace-patterns.tsx').matchAll(
      /--theorem-trace-([\w-]+), light-dark\((#\w{6}), (#\w{6})\)/g,
    ),
  ].map(([, name = '', light = '', dark = '']) => [
    name.replace(/-(\w)/g, (_, next: string) => next.toUpperCase()),
    [shade(light), shade(dark)],
  ]);
  assertEquals(Object.fromEntries(swift), Object.fromEntries(web));
});

Deno.test('each corner, shadow and duration of the Swift theme is the web theme’s', () => {
  const number = (type: string, name: string) =>
    Number(swiftType(theme, type).match(new RegExp(`var ${name}: \\w+ = ([\\d.]+)`))?.[1]);
  assertEquals(
    Object.keys(RADIUS).map((name) => [name, number('Radius', name)]),
    Object.entries(RADIUS).map(([name, web]) => [name, px(token(`radius-${web}`))]),
  );
  const speeds = ['fast', 'medium', 'slow'];
  assertEquals(
    speeds.map((name) => [name, Math.round(number('Motion', name) * 1000)]),
    speeds.map((name) => [name, Number.parseFloat(token(`duration-${name}`))]),
  );
  const layers = swiftType(theme, 'Shadows');
  for (const [name, web] of Object.entries(SHADOWS)) {
    const written = layers.slice(layers.indexOf(`var ${name} =`));
    const swift = [...written.matchAll(/ShadowLayer\(([\d.]+), ([\d.]+), blur: (\d+), y: (\d+)\)/g)]
      .slice(0, 2)
      .map((m) => m.slice(1).map(Number));
    const drawn = [
      ...token(`shadow-${web}`).matchAll(
        /0 (\d+)px (\d+)px light-dark\(oklch\(0 0 0 \/ (\d+)%\), oklch\(0 0 0 \/ (\d+)%\)\)/g,
      ),
    ].map(([, y, blur, light, dark]) => [
      Number(light) / 100,
      Number(dark) / 100,
      Number(blur),
      Number(y),
    ]);
    assertEquals(swift, drawn, name);
  }
});

Deno.test('the desktop text of Swift has the web theme’s sizes, weights and line heights', () => {
  const type = resolved(read(`${SWIFT}TypeScale.swift`));
  const start = type.indexOf('static let desktop');
  const desktop = type.slice(start, type.indexOf('static let touch', start));
  const size = (name: string): number => {
    const step = token(`text-${name}-size`).match(/--font-size-(\w+)/)?.[1];
    return Number(token(`_scaled-font-size-${step}`).match(/calc\(([\d.]+)rem/)?.[1]) * 16;
  };
  const web = (name: string) => ({
    size: size(name),
    weight: token(`text-${name}-weight`).match(/--font-weight-(\w+)/)?.[1],
    leading: Number(token(`text-${name}-leading`)),
  });
  const swift = (written: string) => ({
    size: Number(written.match(/size: ([\d.]+)/)?.[1]),
    weight: WEIGHTS[written.match(/weight: \.(\w+)/)?.[1] ?? 'regular'],
    leading: Number(written.match(/leading: ([\d.]+)/)?.[1]),
  });
  const headings = [
    ...desktop.slice(desktop.indexOf('headings:')).matchAll(/TypeStyle\(([^)]*)\)/g),
  ].map((m) => swift(m[1] ?? ''));
  assertEquals(
    {
      ...Object.fromEntries(
        TEXT.map((name) => [
          name,
          swift(desktop.match(new RegExp(`${name}: TypeStyle\\(([^)]*)\\)`))?.[1] ?? ''),
        ]),
      ),
      headings,
    },
    {
      ...Object.fromEntries(TEXT.map((name) => [name, web(name)])),
      headings: [1, 2, 3, 4, 5, 6].map((level) => web(`heading-${level}`)),
    },
  );
});
