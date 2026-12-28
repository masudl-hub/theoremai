/**
 * What the web client and the React package offer, read from their entry points, for
 * `swift/parity.json`: the list of each name with what Swift has for it.
 *
 *   deno task swift-parity     prints what the list lacks, and what it holds that is gone
 *
 * @module
 */

import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const ROOT = new URL('../', import.meta.url);
export const PARITY = new URL('swift/parity.json', ROOT);

/** Each entry point an app imports, in order. A name two of them export belongs to the first. */
const ENTRIES: Record<string, string> = {
  'web/client': 'web/src/client/index.ts',
  react: 'react/src/index.ts',
  'react/live': 'react/src/live.ts',
  'react/ui': 'react/src/ui/index.ts',
  'react/ui/icons': 'react/src/ui/icons.ts',
  'react/ui/theme': 'react/src/ui/theorem-theme.ts',
};

/** What Swift has for each name of one entry point. Each name is in one of the four. */
export type Names = {
  /** Built: the Swift name for each. */
  swift: Record<string, string>;
  /** Not built yet, for the package's core: the client, its state and its calls. */
  core: string[];
  /** Not built yet, for the package's SwiftUI views: React's hooks, whose logic the core has, too. */
  ui: string[];
  /** Swift needs nothing for it, and why. */
  webOnly: Record<string, string>;
};
export type Parity = {
  names: Record<string, Names>;
  /** The members of each type a developer fills in or reads, by the type's name. */
  members: Record<string, string[]>;
  /** Members Swift needs nothing for, by `member` or `Type.member`, and why. */
  webOnlyMembers: Record<string, string>;
};

/** Every name an entry point's lists hold. */
export function listed(names: Names | undefined): string[] {
  if (!names) return [];
  return [...Object.keys(names.swift), ...names.core, ...names.ui, ...Object.keys(names.webOnly)];
}

/** Types whose members are themselves features: a prop, an action, a value of the state. */
const FEATURE_TYPE = /(Props|Options|Slots|State|Handle|Controller|Transport|Input|Parts)$/;
const FEATURE_TYPES = new Set(['LiveCall', 'LiveSessionClient', 'LiveClientTuning', 'AskFields']);

function isOurs(symbol: ts.Symbol): boolean {
  const root = fileURLToPath(ROOT);
  return (symbol.declarations ?? []).some((made) => {
    const { fileName } = made.getSourceFile();
    return fileName.startsWith(root) && !fileName.includes('/node_modules/');
  });
}

function isPublic(symbol: ts.Symbol): boolean {
  const hidden = ts.ModifierFlags.Private | ts.ModifierFlags.Protected;
  return !(symbol.declarations ?? []).some(
    (made) => (ts.getCombinedModifierFlags(made) & hidden) !== 0,
  );
}

/** Every name the entry points export, and the members of the types that hold features. */
export function offered(): { names: Record<string, string[]>; members: Record<string, string[]> } {
  const config = ts.getParsedCommandLineOfConfigFile(
    fileURLToPath(new URL('react/tsconfig.json', ROOT)),
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  );
  if (!config) throw new Error('react/tsconfig.json does not read');
  const paths = Object.entries(ENTRIES).map(
    ([entry, file]) => [entry, fileURLToPath(new URL(file, ROOT))] as const,
  );
  const program = ts.createProgram(
    paths.map(([, path]) => path),
    config.options,
  );
  const checker = program.getTypeChecker();
  const seen = new Set<ts.Symbol>();
  const names: Record<string, string[]> = {};
  const members: Record<string, string[]> = {};
  for (const [entry, path] of paths) {
    const source = program.getSourceFile(path);
    const module = source && checker.getSymbolAtLocation(source);
    if (!module) throw new Error(`${path} exports nothing`);
    names[entry] = [];
    for (const exported of checker.getExportsOfModule(module)) {
      const alias = (exported.flags & ts.SymbolFlags.Alias) !== 0;
      const symbol = alias ? checker.getAliasedSymbol(exported) : exported;
      if (seen.has(symbol)) continue;
      seen.add(symbol);
      names[entry].push(exported.name);
      const holds = symbol.flags & (ts.SymbolFlags.Type | ts.SymbolFlags.Class);
      if (!holds || !(FEATURE_TYPE.test(exported.name) || FEATURE_TYPES.has(exported.name)))
        continue;
      const held = checker
        .getPropertiesOfType(checker.getDeclaredTypeOfSymbol(symbol))
        .filter((member) => isOurs(member) && isPublic(member))
        .map((member) => member.name)
        .sort();
      if (held.length > 0) members[exported.name] = held;
    }
    names[entry].sort();
  }
  return { names, members };
}

export async function readParity(): Promise<Parity> {
  return JSON.parse(await Deno.readTextFile(PARITY));
}

/** What `parity` lacks and what it holds that is gone, one line each. */
export function drift(parity: Parity, now: ReturnType<typeof offered>): string[] {
  const compare = (where: string, held: string[], real: string[]) => [
    ...real.filter((name) => !held.includes(name)).map((name) => `${where}: add ${name}`),
    ...held.filter((name) => !real.includes(name)).map((name) => `${where}: remove ${name}`),
  ];
  const groups = (held: Record<string, unknown>, real: Record<string, unknown>) => [
    ...new Set([...Object.keys(held), ...Object.keys(real)]),
  ];
  return [
    ...groups(parity.names, now.names).flatMap((entry) =>
      compare(`names.${entry}`, listed(parity.names[entry]), now.names[entry] ?? []),
    ),
    ...groups(parity.members, now.members).flatMap((type) =>
      compare(`members.${type}`, parity.members[type] ?? [], now.members[type] ?? []),
    ),
  ];
}

if (import.meta.main) {
  const lines = drift(await readParity(), offered());
  console.log(lines.length > 0 ? lines.join('\n') : 'swift/parity.json is up to date');
  if (lines.length > 0) Deno.exit(1);
}
