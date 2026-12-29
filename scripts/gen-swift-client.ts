/**
 * Writes `swift/Sources/Theorem/ClientTypes.swift`: the state and the pure functions of the client
 * core as Swift, made from the TypeScript types that the web client and the React package export.
 *
 * - `swift-types.ts` says how a type's shape becomes a Swift type. All of them are in `Client`.
 * - A type of the wire is the one in `Wire`.
 * - A function is Swift's own, and calls the core. Its words and names for keys come from the
 *   labels of the app, so it takes no function for them.
 * - A function that takes or gives something other than plain data is in `BY_HAND`, with what
 *   Swift has for it. A new one fails here until it is.
 *
 *   deno task swift-client
 *
 * @module
 */

import { fileURLToPath } from 'node:url';
import ts from 'typescript';
import { SHIPPED_LABELS } from '../swift/core/words.ts';
import { wireRoots, wireTypes } from './gen-swift-wire.ts';
import { swiftStores } from './swift-stores.ts';
import {
  camel,
  type Field,
  indented,
  JSON_SHAPE,
  quoted,
  type Shape,
  Types,
  union,
} from './swift-types.ts';

const ROOT = new URL('../', import.meta.url);
export const OUT = new URL('swift/Sources/Theorem/ClientTypes.swift', ROOT);
export const LABELS_OUT = new URL('swift/Sources/Theorem/LabelKey.swift', ROOT);

const inReact = (folder: string, names: string) =>
  names.split(' ').map((name) => `react/src/${folder}/${name}.ts`);

/** Where the exported types and functions are. A name two of them export belongs to the first. */
const ENTRIES = [
  'swift/core/states.ts',
  'swift/core/app-types.ts',
  'swift/core/controllers/app.ts',
  'swift/core/controllers/chat.ts',
  'swift/core/controllers/live.ts',
  'swift/core/transcript.ts',
  'swift/core/functions.ts',
  'web/src/client/index.ts',
  ...inReact(
    'client',
    'trace-story trace-view another-device-capture composer-attachments decision-images state-fields qr-code ink-waveform voice-label image-output',
  ),
  ...inReact(
    'ui',
    'transcript-calls reply-rows transcript-rows labels approval-heading another-device-status transcript-copy-text wall-columns tool-media-shown detected-language ask-rules composer-rules live-rules sign-in-rules console-rules trace-rules chart-rules payload-rules',
  ),
];

/** Types that no function names: what an app sets a controller up with, and what it holds. */
const STATES = new Set(
  'ChatSettings LiveCallSettings LiveCaptionState TheoremHostCall DecisionInterface EmbeddingInterface HostInterface ClientFailure AnotherDeviceSession AnotherDeviceSessionStart AnotherDeviceStartRefused DecisionAsset DecisionReply EmbeddingReply EmbedOptions PageDispatchResult SendTextOptions SentTurn TheoremConversationRequest TheoremEarlierPage TheoremFollowRequest TheoremHostCallRequest TheoremInvokeRequest TheoremNotifyRequest TheoremRewindRequest TheoremRewound TheoremSteerReply TheoremSteerRequest TheoremStopRequest TheoremTurnRequest TheoremWakeRequest LiveOpening LivePicture LiveSessionInfo LiveCallEnding ConnectionSettings ChatSettings LiveCallSettings'.split(
    ' ',
  ),
);

/** What another Swift file has for a type, by its TypeScript name. */
const OUTSIDE: Record<string, string> = {
  File: 'ClientFile',
  Date: 'Date',
  ComposerProfileInterface: 'Wire.ProfileInterface',
  LiveProfileInterface: 'Wire.ProfileInterface',
  ProfileInterface: 'Wire.ProfileInterface',
  TextProfileInterface: 'Wire.ProfileInterface',
  ImageProfileInterface: 'Wire.ProfileInterface',
  SpeechProfileInterface: 'Wire.ProfileInterface',
  TranscriptionProfileInterface: 'Wire.ProfileInterface',
  TurnEvent: 'Wire.ChatLine',
  ClientTurnEvent: 'Wire.ChatLine',
  TheoremLabelOverrides: '[String: String]',
};

/** Types that hold any JSON: a value of the app's own, or one only the core reads. */
const ANY_JSON = new Set(
  'JsonObject JsonValue JsonSchema DecisionJson InterfaceTurnSession Row TraceAttributes'.split(
    ' ',
  ),
);

/** Parameters the core fills in from the app's labels, by the name of their type. */
const FILLED: Record<string, string> = {
  LabelText: 'words',
  KeyNamer: 'keyName',
  NumberFormat: 'usd',
};

/** Numbers that are always whole. Every other number is a `Double`. */
const WHOLE = new Set(
  'index count dropped maxFiles limit size start span column step draftVersion nearest'.split(' '),
);

/** Exports with no generated function, and what Swift has in their place. */
export const BY_HAND: Record<string, string> = {
  transcriptRows: 'ChatController.state.rows',
  createTranscriptRows: 'ChatController.state.rows',
  assistantRow: 'ChatController.state.rows',
  TranscriptRowsKeeper: 'ChatController.state.rows',
  Transcript: 'ChatController.state.rows',
  App: 'the closures of each controller',
  connect: 'HostConnection',
  httpOptions: 'HostConnection',
  chat: 'ChatController',
  live: 'LiveCallController',
  LISTS: 'each store applies them',
  createLiveCaptionLog: 'LiveCallController holds the captions',
  createChatController: 'ChatController',
  createChatView: 'ChatController',
  createDecisionController: 'DecisionController',
  createEmbeddingController: 'EmbeddingController',
  createEmbeddingIndexController: 'EmbeddingIndexController',
  createHostController: 'HostController',
  createInterfaceController: 'InterfaceController',
  createLiveCallController: 'LiveCallController',
  checkLiveCallInput: 'LiveCallController checks what it is given',
  LiveSessionClient: 'LiveCallController',
  prepareLiveAudio: 'LiveCallController.prepareAudio',
  applyLiveTurnToolEvent: 'LiveCallController follows the tools',
  startLiveVideoCapture: 'the package has a camera of its own',
  markedBox: 'the screens draw it',
  notifyOAuthComplete: 'a page in the browser calls it',
  isOAuthComplete: 'the sign-in sheet hears the page itself',
  createHttpTransport: 'HostConnection',
  createDecisionTransport: 'HostConnection',
  createEmbeddingTransport: 'HostConnection',
  createHostTransport: 'HostConnection',
  withPageToolDispatch: 'ChatController and HostController take the page tools',
  decisionInterface: 'a host makes it',
  embeddingInterface: 'a host makes it',
  hostInterface: 'a host makes it',
  postDecision: 'DecisionController.decide',
  postEmbedding: 'EmbeddingController.embed',
  fetchConversation: 'ChatController.refresh',
  fetchEarlierPage: 'ChatController.loadEarlier',
  fetchRewound: 'ChatController.edit and branch',
  fetchStarted: 'ChatController.branch',
  postJson: 'HostConnection',
  postNdjson: 'HostConnection',
  readNdjsonStream: 'HostConnection',
  resumeInterfaceTool: 'ChatController.resolveGate',
  streamInterfaceDraftTurn: 'ChatController.submit',
  streamInterfaceTurn: 'ChatController.submit',
  CHAT_LINES: 'Wire.ChatLine',
  TheoremStreamError: 'ClientFailure',
  resultMetaLine: 'Client.resultMeta',
  createTraceFeed: 'TraceFeed',
  recordedFeed: 'TraceFeed',
  assistantTurnTiming: 'the rows of ChatController say it',
  promptTime: 'the rows of ChatController say it',
  liveTurnStart: 'ChatController.state says it',
  TurnClockKeeper: 'ChatController keeps the clock',
  timeFormats: 'timeReading',
  traceNumbers: 'the functions that word a trace',
  startAnotherDeviceCapture: 'AnotherDeviceCapture',
  THEOREM_UI_CATALOG: 'LabelKey',
  keyNamer: 'the core names each key itself',
};

const F = ts.TypeFlags;
const root = fileURLToPath(ROOT);

function program(): { checker: ts.TypeChecker; files: ts.SourceFile[] } {
  const config = ts.getParsedCommandLineOfConfigFile(
    `${root}react/tsconfig.json`,
    {},
    { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} },
  );
  if (!config) throw new Error('react/tsconfig.json does not read');
  const made = ts.createProgram(
    ENTRIES.map((entry) => root + entry),
    config.options,
  );
  const files = ENTRIES.map((entry) => {
    const file = made.getSourceFile(root + entry);
    if (!file) throw new Error(`${entry} does not read`);
    return file;
  });
  return { checker: made.getTypeChecker(), files };
}

/** Reads TypeScript types into shapes. A type with a name of its own is kept by it in `defs`. */
class Reader {
  readonly defs = new Map<string, Shape>();
  readonly #named = new Map<string, ts.Type>();
  readonly #checker: ts.TypeChecker;
  readonly #wire = new Set(wireRoots().map((one) => one.name));

  constructor(checker: ts.TypeChecker) {
    this.#checker = checker;
  }

  /** `at` says where the type is, for an error. `open` reads a named type's own members. */
  read(type: ts.Type, at: string, open = false): Shape {
    const simple = this.#simple(type);
    if (simple) return simple;
    const symbol = type.aliasSymbol ?? type.symbol;
    const name = symbol?.name ?? '';
    if (ANY_JSON.has(name)) return JSON_SHAPE;
    if (OUTSIDE[name]) return { is: 'outside', name: OUTSIDE[name] };
    if (/^Float(32|64)Array$|^Uint8Array$|^ArrayLike$/.test(name)) {
      return { is: 'array', of: { is: 'double' } };
    }
    if (/^(Readonly)?Set$/.test(name)) return { is: 'array', of: this.#argument(type, 0, at) };
    if (!open && this.#hasOwnName(type)) return this.#ref(type, name, at);
    if (type.isUnion()) return this.#union(type, at);
    return this.#object(type, at);
  }

  #simple(type: ts.Type): Shape | undefined {
    if (type.flags & (F.Any | F.Unknown | F.Never)) return JSON_SHAPE;
    if (type.flags & F.Null) return { is: 'nullable', of: JSON_SHAPE };
    if (type.isStringLiteral()) return { is: 'literal', value: type.value };
    if (type.flags & F.StringLike && !type.isUnion()) return { is: 'string' };
    if (type.flags & F.BooleanLike) return { is: 'bool' };
    if (type.flags & F.NumberLike) return { is: 'double' };
    return;
  }

  #argument(type: ts.Type, index: number, at: string): Shape {
    return this.read(this.#checker.getTypeArguments(type as ts.TypeReference)[index], `${at}[]`);
  }

  #hasOwnName(type: ts.Type): boolean {
    if (type.aliasSymbol) return !type.aliasTypeArguments?.length && isOurs(type.aliasSymbol);
    const symbol = type.getSymbol();
    if (!symbol || !(symbol.flags & ts.SymbolFlags.Interface)) return false;
    return isOurs(symbol) && this.#checker.getTypeArguments(type as ts.TypeReference).length === 0;
  }

  #ref(type: ts.Type, name: string, at: string): Shape {
    if (this.#wire.has(name)) return { is: 'outside', name: `Wire.${name}` };
    const known = this.#named.get(name);
    if (known && known !== type) throw new Error(`${at}: two types are named ${name}`);
    if (!known) {
      this.#named.set(name, type);
      try {
        this.defs.set(name, this.read(type, name, true));
      } catch (error) {
        this.#named.delete(name);
        throw error;
      }
    }
    return { is: 'ref', to: name };
  }

  #union(type: ts.UnionType, at: string): Shape {
    const some = type.types.filter((one) => !(one.flags & (F.Undefined | F.Void)));
    const bare = some.filter((one) => !(one.flags & F.Null));
    const read = bare.map((one) => this.read(one, at, bare.length > 1));
    if (read.some((one) => one.is === 'json') || holdsAnyJson(read)) return JSON_SHAPE;
    const one = read.length === 1 ? read[0] : union(read);
    return bare.length < some.length && one.is !== 'nullable' ? { is: 'nullable', of: one } : one;
  }

  #object(type: ts.Type, at: string): Shape {
    if (this.#checker.isArrayType(type)) return { is: 'array', of: this.#argument(type, 0, at) };
    if (this.#checker.isTupleType(type)) {
      const each = this.#checker.getTypeArguments(type as ts.TypeReference);
      const read = each.map((one) => this.read(one, `${at}[]`));
      return {
        is: 'array',
        of: read.some((one) => one.is === 'json') ? JSON_SHAPE : union(read),
      };
    }
    if (type.getCallSignatures().length > 0) throw new Error(`${at} is a function`);
    const symbol = type.getSymbol();
    // why: `Record`, `Pick` and the like are the library's, and hold plain members.
    if (symbol && symbol.name !== '__type' && !isOurs(symbol))
      throw new Error(`${at} is ${symbol.name}`);
    const properties = this.#checker.getPropertiesOfType(type);
    const [index] = this.#checker.getIndexInfosOfType(type);
    if (properties.length === 0 && index) {
      return { is: 'map', of: this.read(index.type, `${at}{}`) };
    }
    return { is: 'object', fields: this.fields(properties, at) };
  }

  fields(properties: readonly ts.Symbol[], at: string): Record<string, Field> {
    const fields: Record<string, Field> = {};
    const names = new Set(properties.map(({ name }) => name));
    for (const property of properties) {
      const type = this.#checker.getTypeOfSymbol(property);
      const isOptional = (property.flags & ts.SymbolFlags.Optional) !== 0 || takesUndefined(type);
      if (type.isUnion() ? type.types.every(isNothing) : isNothing(type)) continue;
      const read = this.read(type, `${at}.${property.name}`);
      // why: The `step` between a `min` and a `max` is an amount, not the place of a step.
      const isAmount = property.name === 'step' && names.has('min');
      const isWhole = read.is === 'double' && WHOLE.has(property.name) && !isAmount;
      const shape: Shape = isWhole ? { is: 'int' } : read;
      fields[property.name] = { shape, required: !isOptional && shape.is !== 'json' };
    }
    return fields;
  }
}

/** Whether these are the kinds of JSON value, written out: a type that says so by itself. */
function holdsAnyJson(shapes: Shape[]): boolean {
  const has = (kind: Shape['is']) => shapes.some((one) => one.is === kind);
  const ofAny = shapes.some(
    (one) => (one.is === 'array' || one.is === 'map') && one.of.is === 'json',
  );
  return has('string') && has('double') && has('bool') && ofAny;
}

const isNothing = (type: ts.Type) => (type.flags & (F.Undefined | F.Never)) !== 0;
const takesUndefined = (type: ts.Type) =>
  (type.flags & F.Undefined) !== 0 ||
  (type.isUnion() && type.types.some((one) => one.flags & F.Undefined));

function isOurs(symbol: ts.Symbol): boolean {
  return (symbol.declarations ?? []).some((made) => {
    const { fileName } = made.getSourceFile();
    return fileName.startsWith(root) && !fileName.includes('/node_modules/');
  });
}

/** One argument of a Swift function: what Swift calls it, and how the core takes it. */
type Argument = { name: string; shape: Shape; isOptional: boolean };
type Parameter =
  | { is: 'one'; argument: Argument }
  /** An object whose fields Swift takes one by one. */
  | { is: 'fields'; arguments: (Argument & { key: string })[] }
  | { is: 'filled'; as: string };
type Call = {
  name: string;
  parameters: Parameter[];
  result?: Shape;
  isOptional: boolean;
  isLater: boolean;
  about: string[];
};
type Value = { name: string; shape: Shape };

class Exports {
  readonly calls: Call[] = [];
  readonly values: Value[] = [];
  /** The fields of each store. */
  readonly stores = new Map<string, Shape>();
  /** Exports that are not plain data, and why. */
  readonly refused = new Map<string, string>();
  readonly reader: Reader;
  readonly #checker: ts.TypeChecker;

  constructor() {
    const { checker, files } = program();
    this.#checker = checker;
    this.reader = new Reader(checker);
    const seen = new Set<string>();
    for (const file of files) {
      const module = checker.getSymbolAtLocation(file);
      for (const symbol of module ? checker.getExportsOfModule(module) : []) {
        if (seen.has(symbol.name)) continue;
        seen.add(symbol.name);
        this.#export(symbol, file);
      }
    }
  }

  #export(exported: ts.Symbol, file: ts.SourceFile) {
    const { name } = exported;
    const symbol =
      exported.flags & ts.SymbolFlags.Alias ? this.#checker.getAliasedSymbol(exported) : exported;
    if (BY_HAND[name] !== undefined) return;
    try {
      if (/^[A-Z]\w+Fields$/.test(name)) {
        const type = this.#checker.getDeclaredTypeOfSymbol(symbol);
        const members = this.#checker.getPropertiesOfType(type);
        const fields = this.reader.fields(members, name);
        for (const member of members) {
          const about = this.#about(member);
          if (fields[member.name] && about.length > 0) fields[member.name].about = about;
        }
        this.stores.set(name, { is: 'object', fields });
      }
      if (STATES.has(name)) {
        this.reader.read(this.#checker.getDeclaredTypeOfSymbol(symbol), name);
      }
      if (!(symbol.flags & ts.SymbolFlags.Value)) return;
      if (symbol.flags & ts.SymbolFlags.Class) throw new Error('a class');
      const type = this.#checker.getTypeOfSymbolAtLocation(symbol, file);
      const [signature, ...more] = type.getCallSignatures();
      if (more.length > 0) throw new Error('more than one signature');
      if (signature) this.calls.push(this.#call(name, symbol, signature, file));
      else this.values.push({ name, shape: this.reader.read(widened(this.#checker, type), name) });
    } catch (error) {
      this.refused.set(name, error instanceof Error ? error.message : String(error));
    }
  }

  /** The first paragraph of a symbol's comment. */
  #about(symbol: ts.Symbol): string[] {
    const text = ts.displayPartsToString(symbol.getDocumentationComment(this.#checker));
    return text
      .split(/\n\s*\n/)[0]
      .split('\n')
      .filter(Boolean)
      .map((line) => line.trim().replace(/`(null|undefined)`/g, '`nil`'));
  }

  #call(name: string, symbol: ts.Symbol, signature: ts.Signature, file: ts.SourceFile): Call {
    if (signature.typeParameters) throw new Error('type parameters');
    const parameters = signature
      .getParameters()
      .flatMap((one) => this.#parameter(one, signature.getParameters().length, name, file));
    const given = signature.getReturnType();
    const promised =
      given.symbol?.name === 'Promise'
        ? this.#checker.getTypeArguments(given as ts.TypeReference)[0]
        : undefined;
    const result = promised ?? given;
    const isVoid = (result.flags & (F.Void | F.Undefined)) !== 0;
    return {
      name,
      parameters,
      result: isVoid ? undefined : this.reader.read(result, `${name}()`),
      isOptional: takesUndefined(result),
      isLater: promised !== undefined,
      about: this.#about(symbol),
    };
  }

  #parameter(symbol: ts.Symbol, total: number, call: string, file: ts.SourceFile): Parameter[] {
    const type = this.#checker.getTypeOfSymbolAtLocation(symbol, file);
    // why: TypeScript reads `unknown` less null as an object with nothing in it.
    const bare = type.flags & F.Unknown ? type : this.#checker.getNonNullableType(type);
    const alias = (bare.aliasSymbol ?? bare.symbol)?.name ?? '';
    const as = FILLED[alias] ?? (symbol.name === 'locale' ? 'locale' : undefined);
    if (as) return [{ is: 'filled', as }];
    const made = symbol.valueDeclaration;
    const isOptional =
      takesUndefined(type) ||
      (made !== undefined && ts.isParameter(made) && this.#checker.isOptionalParameter(made));
    // why: An app has no callback to give for what it may leave out.
    if (isOptional && (bare.getCallSignatures().length > 0 || alias === 'AbortSignal')) return [];
    const at = `${call}(${symbol.name})`;
    const isLiteral = !bare.aliasSymbol && (bare.symbol?.flags ?? 0) & ts.SymbolFlags.TypeLiteral;
    const properties = this.#checker.getPropertiesOfType(bare);
    if (total === 1 && isLiteral && properties.length > 0 && !this.#checker.isArrayType(bare)) {
      const fields = Object.entries(this.reader.fields(properties, at));
      return [
        {
          is: 'fields',
          arguments: fields.map(([key, field]) => ({
            key,
            name: key,
            shape: field.shape,
            isOptional: !field.required && field.shape.is !== 'json',
          })),
        },
      ];
    }
    const name = symbol.name.startsWith('__') ? camel(alias || 'given') : symbol.name;
    const shape = this.reader.read(type, at);
    return [{ is: 'one', argument: { name, shape, isOptional } }];
  }
}

/** The type of a constant, less the values it happens to hold. */
function widened(checker: ts.TypeChecker, type: ts.Type): ts.Type {
  return checker.getBaseTypeOfLiteralType(type);
}

/** A Swift function that calls the core. */
function swiftCall(call: Call, types: Types): string {
  const typed = (one: Argument) => {
    const type = types.type(one.shape);
    return one.isOptional && !type.endsWith('?') ? `${type}?` : type;
  };
  const inputs: string[] = [];
  const passed = call.parameters.map((parameter) => {
    if (parameter.is === 'filled') return `.filled("${parameter.as}")`;
    if (parameter.is === 'fields') {
      const fields = parameter.arguments.map((one) => {
        inputs.push(`${quoted(one.name)}: ${typed(one)}${one.isOptional ? ' = nil' : ''}`);
        return `"${one.key}": .${one.isOptional ? 'optional' : 'value'}(${quoted(one.name)})`;
      });
      return `.fields([${fields.join(', ')}])`;
    }
    const { argument } = parameter;
    const label = inputs.length === 0 ? '_ ' : '';
    inputs.push(
      `${label}${quoted(argument.name)}: ${typed(argument)}${argument.isOptional ? ' = nil' : ''}`,
    );
    return `.${argument.isOptional ? 'optional' : 'value'}(${quoted(argument.name)})`;
  });
  const result = call.result && types.type(call.result);
  const returned = result && (call.isOptional && !result.endsWith('?') ? `${result}?` : result);
  const at = call.isLater ? 'await Helpers.later' : 'Helpers.call';
  return [
    ...call.about.map((line) => `/// ${line}`),
    `${call.isLater ? '' : '@MainActor '}public static func ${quoted(call.name)}(${inputs.join(', ')}) ${call.isLater ? 'async ' : ''}throws${returned ? ` -> ${returned}` : ''} {`,
    `  try ${at}(${[`"${call.name}"`, ...passed].join(', ')})`,
    '}',
  ].join('\n');
}

function swiftValue({ name, shape }: Value, types: Types): string {
  const type = types.type(shape);
  return `@MainActor public static var ${quoted(/[a-z]/.test(name) ? name : camel(name.toLowerCase()))}: ${type} {\n  get throws { try Helpers.value("${name}") }\n}`;
}

/** The whole file, as the types stand now. */
export function swiftClient(): string {
  const found = new Exports();
  if (found.refused.size > 0) {
    const lines = [...found.refused].map(([name, why]) => `  ${name}: ${why}`);
    throw new Error(`say in BY_HAND what Swift has for these:\n${lines.join('\n')}`);
  }
  const types = new Types({ types: wireTypes(), name: 'Wire' });
  for (const [name, shape] of found.reader.defs) types.add(name, shape, found.reader.defs);
  for (const call of found.calls) {
    if (call.result) types.within(call.name, call.result);
    for (const one of call.parameters) {
      for (const { name, shape } of one.is === 'fields'
        ? one.arguments
        : one.is === 'one'
          ? [one.argument]
          : [])
        types.within(`${call.name} ${name}`, shape);
    }
  }
  for (const { name, shape } of found.values) types.within(name.toLowerCase(), shape);
  for (const [name, shape] of found.stores) {
    if (shape.is !== 'object') continue;
    for (const [key, field] of Object.entries(shape.fields)) {
      types.within(`${name.replace(/Fields$/, '')} ${key}`, field.shape);
    }
  }
  types.name();
  const calls = found.calls.sort((a, b) => (a.name < b.name ? -1 : 1));
  const inClient = (parts: string[]) => `extension Client {\n${indented(parts.join('\n\n'))}\n}`;
  return `${[
    '// Written by `deno task swift-client` from the types of the client core. Do not edit it.',
    'import Foundation\nimport Observation\nimport TheoremWire',
    '/// The state of the client core, and the functions that read it.\npublic enum Client {}',
    inClient([...types.aliases(), ...types.swift()]),
    `extension Client {\n${swiftStores(found.stores, types).join('\n\n')}\n}`,
    inClient(calls.map((call) => swiftCall(call, types))),
    inClient(found.values.map((value) => swiftValue(value, types))),
  ].join('\n\n')}\n`;
}

/** The key of each line the screens write, those of Astryx's parts among them. */
export function swiftLabels(): string {
  const names = new Set<string>();
  const cases = Object.entries(SHIPPED_LABELS).map(([key, { defaultMessage, params }]) => {
    const name = camel(key.replace(/^@theorem\./, '').replace(/^@/, ''));
    if (names.has(name)) throw new Error(`two labels are named ${name} in Swift`);
    names.add(name);
    const takes = params?.length ? ` Takes ${params.map((one) => `\`${one}\``).join(', ')}.` : '';
    return [
      `  /// ${JSON.stringify(defaultMessage)}${takes}`,
      `  case ${quoted(name)} = ${JSON.stringify(key)}`,
    ].join('\n');
  });
  return `${[
    '// Written by `deno task swift-client` from the labels of the React package. Do not edit it.',
    '/// A line the screens write. An app replaces one by its key in `TheoremLabels`.',
    'public enum LabelKey: String, CaseIterable, Hashable, Sendable {',
    ...cases,
    '}',
  ].join('\n')}\n`;
}

if (import.meta.main) {
  await Deno.writeTextFile(LABELS_OUT, swiftLabels());
  await Deno.writeTextFile(OUT, swiftClient());
}
