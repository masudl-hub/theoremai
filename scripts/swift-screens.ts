/**
 * Holds each hand-written SwiftUI screen to its React one. The two share no code, so no test sees
 * it when only one of them changes. `swift/screens.json` pairs every web file that Swift does not
 * run as it is with the Swift files that do its work. It holds a digest of each file, on both sides,
 * as it was when someone last compared it with the other side.
 *
 *   deno task swift-screens                  prints each file to compare
 *   deno task swift-screens --read <file>…   records that you compared these files with the other side
 *
 * @module
 */

import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import type { TheoremHost } from '../swift/core/host.ts';
import { install } from '../swift/core/install.ts';

const ROOT = new URL('../', import.meta.url);
const at = (path: string) => new URL(path, ROOT);
export const SCREENS = at('swift/screens.json');
export const SWIFT = 'swift/Sources/';

/** What an app on the web imports. */
const WEB = [
  'react/src/index.ts',
  'react/src/live.ts',
  'react/src/ui/index.ts',
  'react/src/ui/icons.ts',
  'react/src/ui/theorem-theme.ts',
  'web/src/client/index.ts',
];
/** What the Swift package runs as it is. */
const CORE = 'swift/core/bridge.ts';
/** Files that no module imports, or that a build makes, and that still decide how the web looks. */
const LOOKS = ['react/src/ui/built/theme.css'];
const MADE = /\/built\/.*\.js$/;
/** The library that draws the web's controls. A new version can change a screen by itself. */
const LIBRARY = '@astryxdesign/core';

/** What the core has over Swift's own microphone, output and camera, which may leave out what a file asks. */
const DEVICE = ['navigator', 'AudioContext'];

/**
 * The names a browser has that a file cannot count on in Swift: the ones the core does not install,
 * and the devices.
 */
export async function browserOnly(): Promise<Set<string>> {
  const dom = await Deno.readTextFile(at('node_modules/typescript/lib/lib.dom.d.ts'));
  const into = {};
  // why: Installing reads the clock and the address, and calls nothing else of the host.
  install({ now: () => 0, baseUrl: 'https://app.invalid/' } as TheoremHost, into);
  const has = new Set(Object.keys(Object.getOwnPropertyDescriptors(into)));
  const names = [...dom.matchAll(/^declare (?:var|function) (\w+)/gm)].map((m) => m[1] ?? '');
  return new Set([...names.filter((name) => !has.has(name)), ...DEVICE]);
}

/** One web file, and what does its work in Swift. */
export type Pair = {
  /** The Swift files that do what it does, from `swift/Sources/`. */
  swift: string[];
  /** Why Swift has no file for it. Only a pair with no Swift file has it. */
  why?: string;
  /** What Swift does another way on purpose. */
  differs?: string;
};
export type Screens = {
  /** The version of the web's control library that the Swift screens were compared with. */
  library: string;
  files: Record<string, Pair>;
  /** SwiftUI files that do no web file's work, and what they are for. */
  swiftOnly: Record<string, string>;
  /** Lines of text that only the web's own screens show, and why. */
  webLabels: Record<string, string>;
  /** Lines of text that only the Swift screens show, and why. */
  swiftLabels: Record<string, string>;
  /** The digest of each paired file, web and Swift, when it was last compared. */
  read: Record<string, string>;
};

type Graph = {
  modules: {
    specifier: string;
    local?: string;
    dependencies?: { code?: { specifier: string } }[];
  }[];
};

/** Every file of this repo that `entries` run. An import of types alone runs nothing. */
async function runs(entries: string[]): Promise<Set<string>> {
  const found = new Set<string>();
  const graphs = entries.map(async (entry) => {
    const { code, stdout, stderr } = await new Deno.Command(Deno.execPath(), {
      args: ['info', '--json', '--no-lock', entry],
      cwd: fileURLToPath(ROOT),
    }).output();
    if (code !== 0) throw new Error(new TextDecoder().decode(stderr));
    const { modules } = JSON.parse(new TextDecoder().decode(stdout)) as Graph;
    const known = new Map(modules.map((module) => [module.specifier, module]));
    const left = [at(entry).href];
    for (let next = left.pop(); next; next = left.pop()) {
      const path = next.startsWith(ROOT.href) ? next.slice(ROOT.href.length) : undefined;
      const module = known.get(next);
      // why: A built file can name a module by the name it has once the package is built.
      if (path === undefined || !module?.local || path.includes('node_modules/')) continue;
      if (found.has(path)) continue;
      found.add(path);
      for (const { code: used } of module.dependencies ?? []) if (used) left.push(used.specifier);
    }
  });
  await Promise.all(graphs);
  return found;
}

/** Whether `text` uses one of the global `names`. A type does not count, nor a name of its own. */
export function usesAny(text: string, names: Set<string>): boolean {
  const file = ts.createSourceFile('a.tsx', text, ts.ScriptTarget.Latest, true);
  const own = new Set<string>();
  const used = new Set<string>();
  const visit = (node: ts.Node): void => {
    if (ts.isTypeNode(node) || ts.isInterfaceDeclaration(node)) return;
    if (ts.isIdentifier(node) && names.has(node.text)) {
      const { parent } = node;
      const isName = (parent as { name?: ts.Node }).name === node;
      const isGlobal =
        ts.isPropertyAccessExpression(parent) && parent.expression.getText() === 'globalThis';
      if (!isName || isGlobal) used.add(node.text);
      else if (!(ts.isPropertyAccessExpression(parent) || ts.isPropertyAssignment(parent)))
        own.add(node.text);
    }
    ts.forEachChild(node, visit);
  };
  visit(file);
  return [...used].some((name) => !own.has(name));
}

/**
 * Each web file whose work Swift does again, or does without: the ones that the shared core does not
 * run, and the ones that ask for something only a browser has.
 */
export async function apart(): Promise<string[]> {
  const [web, core] = await Promise.all([runs(WEB), runs([CORE])]);
  const client = [...core].filter((path) => /^(?:web|react)\/src\//.test(path));
  const names = await browserOnly();
  const asks = await Promise.all(
    client.map(async (path) => usesAny(await Deno.readTextFile(at(path)), names)),
  );
  const own = [...web].filter((path) => !core.has(path) && !MADE.test(path));
  return [...new Set([...own, ...client.filter((_, index) => asks[index]), ...LOOKS])].sort();
}

const printer = ts.createPrinter({ removeComments: true });

/** A digest of what a file says to the machine: a comment or a line break does not change it. */
export async function digest(path: string, text: string): Promise<string> {
  // why: "image/*" in Swift opens no comment, so one counts only where a line starts.
  const plain = /\.tsx?$/.test(path)
    ? printer.printFile(ts.createSourceFile(path, text, ts.ScriptTarget.Latest, true))
    : text
        .replace(/^\s*(?:\/\*[\s\S]*?\*\/|\/\/.*$)/gm, '')
        .replace(/\s*\n\s*/g, ' ')
        .trim();
  const hash = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(plain));
  return [...new Uint8Array(hash).slice(0, 8)]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

export async function readScreens(): Promise<Screens> {
  return JSON.parse(await Deno.readTextFile(SCREENS));
}

/** The version of the control library that the React package installs. */
export async function library(): Promise<string> {
  const lock = JSON.parse(await Deno.readTextFile(at('react/package-lock.json')));
  return lock.packages[`node_modules/${LIBRARY}`].version;
}

/** The files as they are: `web` in full, and the Swift files that a pair names. */
export type Now = { library: string; web: string[]; files: Record<string, string> };

export async function now(screens: Screens): Promise<Now> {
  const web = await apart();
  const swift = Object.values(screens.files).flatMap((pair) =>
    pair.swift.map((file) => SWIFT + file),
  );
  const files = await Promise.all(
    [...new Set([...web, ...swift])].map(async (path) => [
      path,
      await digest(path, await Deno.readTextFile(at(path))),
    ]),
  );
  return { library: await library(), web, files: Object.fromEntries(files) };
}

/** Each file that someone has to compare, one line each. */
export function unread(screens: Screens, { library, web, files }: Now): string[] {
  const pairs = Object.entries(screens.files);
  const others = (path: string): string => {
    const pair = screens.files[path];
    if (pair) return pair.swift.join(', ') || `nothing in Swift (${pair.why})`;
    return pairs
      .filter(([, { swift }]) => swift.some((file) => SWIFT + file === path))
      .map(([file]) => file)
      .join(', ');
  };
  const unpaired = web.filter((path) => !screens.files[path]);
  const gone = pairs.map(([path]) => path).filter((path) => !web.includes(path));
  return [
    ...unpaired.map(
      (path) => `${path} is new: write in swift/screens.json what does its work in Swift`,
    ),
    ...Object.entries(files)
      .filter(([path, digest]) => screens.read[path] !== digest && !unpaired.includes(path))
      .map(([path]) => `${path} changed: compare it with ${others(path)}`),
    ...gone.map((path) => `${path} is gone, or the shared core runs it now: take it out`),
    ...(screens.library === library
      ? []
      : [`${LIBRARY} went from ${screens.library} to ${library}: compare how the screens look`]),
  ];
}

const LABEL_KEYS = 'swift/Sources/Theorem/LabelKey.swift';
/** Swift files that a script writes. They name every label, so they say nothing of a screen. */
const GENERATED = /\/(?:LabelKey|ClientTypes|WireTypes)\.swift$/;
// why: `image/*` in a string opens no comment, so a comment counts only where a line starts.
const comments = /(?<=^\s*\{?)(?:\/\*[\s\S]*?\*\/|\/\/.*$)/gm;

async function sources(folder: string, kind: RegExp): Promise<string[]> {
  const found: string[] = [];
  for await (const { name, isDirectory } of Deno.readDir(at(folder))) {
    const path = `${folder}/${name}`;
    if (isDirectory && name !== 'built') found.push(...(await sources(path, kind)));
    else if (kind.test(name)) found.push(path);
  }
  return found;
}

async function joined(paths: string[]): Promise<string> {
  const texts = await Promise.all(paths.map((path) => Deno.readTextFile(at(path))));
  return texts.join('\n').replace(comments, '');
}

/** The labels that `text` names. It names every label that starts with a key it puts together. */
export function named(text: string, keys: string[]): Set<string> {
  const written = new Set(text.match(/@theorem(?:\.[\w-]+)+[._]?/g) ?? []);
  const started = [...written].filter((key) => /[._]$/.test(key));
  return new Set(
    keys.filter((key) => written.has(key) || started.some((start) => key.startsWith(start))),
  );
}

/** Theorem's own labels that only the web's screens show, and those that only Swift's do. */
export async function labels(): Promise<{ web: Set<string>; swift: Set<string> }> {
  const cases = new Map(
    [
      ...(await Deno.readTextFile(at(LABEL_KEYS))).matchAll(/case `?(\w+)`? = "(@theorem[^"]+)"/g),
    ].map(([, name = '', key = '']) => [key, name]),
  );
  const keys = [...cases.keys()];
  const [screens, client, core, swift] = await Promise.all([
    apart().then((paths) => joined(paths.filter((path) => /\.tsx?$/.test(path)))),
    sources('react/src', /(?<!^labels)\.tsx?$/).then(joined),
    sources('swift/core', /\.ts$/).then(joined),
    sources('swift/Sources', /\.swift$/).then((paths) =>
      joined(paths.filter((path) => !GENERATED.test(path))),
    ),
  ]);
  const byCore = named(core, keys);
  const inSwift = named(swift, keys);
  const used = new Set(swift.match(/(?<=\.`?)\w+/g) ?? []);
  for (const [key, name] of cases) if (used.has(name)) inSwift.add(key);
  // why: Swift may show a line that the web's shared code chooses, so any web file can name it.
  const anywhere = named(client, keys);
  return {
    web: new Set([...named(screens, keys)].filter((key) => !inSwift.has(key) && !byCore.has(key))),
    swift: new Set([...inSwift].filter((key) => !anywhere.has(key))),
  };
}

/** The cases of each generated enum that can also be one this app does not know. */
async function enums(): Promise<Map<string, Set<string>>> {
  const found = new Map<string, Set<string>>();
  for (const path of [
    'swift/Sources/Theorem/ClientTypes.swift',
    'swift/Sources/TheoremWire/WireTypes.swift',
  ]) {
    const text = await Deno.readTextFile(at(path));
    for (const [, indent = '', name = '', body = ''] of text.matchAll(
      /^( *)public (?:indirect )?enum (\w+)[^\n]*\{\n([\s\S]*?)^\1\}/gm,
    )) {
      const cases = body.matchAll(new RegExp(`^${indent} {2}case \`?(\\w+)`, 'gm'));
      const names = new Set([...cases].map((match) => match[1] ?? ''));
      if (names.has('unknown')) found.set(`${path}:${name}`, names);
    }
  }
  return found;
}

/**
 * The `default:` of each switch in `text` that seems to be over a generated enum. A case that the
 * web adds would go there unseen, where a switch that names each case stops the build.
 */
export function openSwitches(text: string, known: Iterable<Set<string>>): number[] {
  const lines = text.split('\n');
  const all = [...known];
  const indent = (line: string) => line.length - line.trimStart().length;
  return lines.flatMap((line, end) => {
    if (!/^\s*default:/.test(line)) return [];
    const own = lines
      .slice(0, end)
      .findLastIndex((above) => /\bswitch\b.*\{$/.test(above) && indent(above) <= indent(line));
    const cases = lines
      .slice(own + 1, end)
      .filter((above) => indent(above) === indent(line) && /^\s*case\b/.test(above))
      .flatMap((above) => [...(above.split(/: |:$/)[0] ?? '').matchAll(/(?:case |, )\.(\w+)/g)])
      .map((match) => match[1] ?? '');
    const isKnown = cases.length > 0 && all.some((names) => cases.every((name) => names.has(name)));
    return isKnown ? [end + 1] : [];
  });
}

/** Each such `default:` in the hand-written Swift, as `file:line`. */
export async function open(): Promise<string[]> {
  const known = [...(await enums()).values()];
  const paths = (await sources('swift/Sources', /\.swift$/)).filter(
    (path) => !GENERATED.test(path),
  );
  const found = await Promise.all(
    paths.map(async (path) =>
      openSwitches(await Deno.readTextFile(at(path)), known).map((line) => `${path}:${line}`),
    ),
  );
  return found.flat();
}

/** The one Swift file that sets how a number or a date reads. `IntlTests` reads it against `Intl`. */
export const FORMATS = 'swift/Sources/TheoremUI/Screens/Shared/Words.swift';
const OWN_FORMAT =
  /\.(?:fractionLength|significantDigits|dateStyle|notation)\b|String\(format:|\b(?:DateFormatter|NumberFormatter|RelativeDateTimeFormatter|ListFormatter|ByteCountFormatter|FormatStyle)\b|\.formatted\(/;

/** Whether the Swift text sets the form of a number or a date itself. */
export function formats(text: string): boolean {
  return OWN_FORMAT.test(text.replace(comments, ''));
}

/** The files of the Swift screens that set the form of a number or a date themselves. */
export async function formatting(): Promise<string[]> {
  const paths = await sources('swift/Sources/TheoremUI', /\.swift$/);
  const own = await Promise.all(
    paths.map(async (path) => formats(await Deno.readTextFile(at(path)))),
  );
  return paths.filter((_, index) => own[index]);
}

/** The JSON as Biome lays it out: a list on one line where it fits. */
function written(screens: Screens): string {
  const text = JSON.stringify(screens, null, 2).replace(
    /^( *"swift": )\[([^\]]*)\](,?)$/gm,
    (all, start, items, end) => {
      const line = `${start}[${items.trim().replace(/\s*\n\s*/g, ' ')}]${end}`;
      return line.length <= 100 ? line : all;
    },
  );
  return `${text}\n`;
}

if (import.meta.main) {
  const [flag, ...paths] = Deno.args;
  const screens = await readScreens();
  const current = await now(screens);
  if (flag === '--read') {
    if (paths.length === 0) throw new Error('name each file that you compared with the other side');
    for (const path of paths) {
      const digest = current.files[path];
      if (path === LIBRARY) screens.library = current.library;
      else if (digest) screens.read[path] = digest;
      else throw new Error(`no pair in swift/screens.json has ${path}`);
    }
    const held = Object.entries(screens.read).filter(([path]) => path in current.files);
    screens.read = Object.fromEntries(held.sort(([a], [b]) => (a < b ? -1 : 1)));
    await Deno.writeTextFile(SCREENS, written(screens));
  }
  const lines = unread(screens, current);
  console.log(lines.length > 0 ? lines.join('\n') : 'each screen was compared with its other side');
  if (lines.length > 0) Deno.exit(1);
}
