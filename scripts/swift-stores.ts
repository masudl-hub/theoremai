/**
 * The Swift stores: for each type of `swift/core/states.ts`, a class that SwiftUI observes field by
 * field, and the change of it that the core sends. A store starts with what its controller holds
 * before anything happens, read here from the controller itself.
 *
 * @module
 */

import type { LiveProfileInterface } from '@theoremjs/agents/interface';
import type { AppFunctions, Bridged } from '../swift/core/controllers/app.ts';
import {
  decision,
  embedding,
  embeddingIndex,
  host,
  profileInterface,
} from '../swift/core/controllers/calls.ts';
import { chat } from '../swift/core/controllers/chat.ts';
import type { FieldChange } from '../swift/core/controllers/emitter.ts';
import { live } from '../swift/core/controllers/live.ts';
import { LISTS } from '../swift/core/states.ts';
import { indented, type ObjectShape, quoted, type Shape, type Types } from './swift-types.ts';

/** Each kind of controller: its type in `states.ts`, less `Fields`. */
export const STORES: Record<keyof typeof LISTS, string> = {
  chat: 'Chat',
  live: 'LiveCall',
  decision: 'Decision',
  embedding: 'Embedding',
  embeddingIndex: 'EmbeddingIndex',
  host: 'Host',
  interface: 'Interface',
  capture: 'Capture',
};

/** A profile for calls, with nothing in it that a store shows. */
const CALL = {
  type: 'live',
  identity: { handle: '' },
  live: {},
  models: {},
  tools: {},
} as unknown as LiveProfileInterface;

type Start = Record<string, FieldChange>;

/** The first change a controller tells: all its fields. None asks the network for anything yet. */
function started(make: (functions: AppFunctions) => Bridged): Start {
  let first: Start | undefined;
  const made = make({
    tell(name, value) {
      if (name === 'change') first ??= value as Start;
    },
    now: () => undefined,
    ask: () => new Promise(() => undefined),
  });
  made.flush();
  made.close();
  if (!first) throw new Error('a controller told nothing');
  return first;
}

function starts(): Record<keyof typeof LISTS, Start> {
  const has = { answers: [] };
  return {
    chat: started((app) => chat({ ...has }, app)),
    live: started((app) => live({ ...has, iface: CALL, video: { frameIntervalMs: 1000 } }, app)),
    decision: started((app) => decision({}, app)),
    embedding: started((app) => embedding({}, app)),
    embeddingIndex: started((app) => embeddingIndex({}, app)),
    host: started((app) => host({ ...has }, app)),
    interface: started((app) => profileInterface({}, app)),
    capture: { view: { v: null } },
  };
}

/** `value` as a Swift expression of the type `type`. */
function literal(value: unknown, type: string): string {
  if (value === null || value === undefined) return 'nil';
  if (typeof value === 'boolean' || typeof value === 'number') return String(value);
  if (Array.isArray(value) && value.length === 0) return '[]';
  if (typeof value === 'string' && type === 'String') return JSON.stringify(value);
  return `StoreStart.read(#"${JSON.stringify(value)}"#)`;
}

function store(kind: keyof typeof LISTS, shape: ObjectShape, start: Start, types: Types): string {
  const lists: readonly string[] = LISTS[kind];
  const name = STORES[kind];
  const fields = Object.entries(shape.fields).map(([key, field]) => {
    const read = types.type(field.shape);
    const isMissing = !field.required && field.shape.is !== 'json';
    const type = isMissing && !read.endsWith('?') ? `${read}?` : read;
    const isList = lists.includes(key);
    if (isList && field.shape.is !== 'array') throw new Error(`${name}.${key} is no list`);
    const told = start[key];
    const value = told && 'v' in told ? told.v : undefined;
    if (value === undefined && !type.endsWith('?')) throw new Error(`${name}.${key} starts unsaid`);
    return {
      key,
      name: quoted(key),
      type,
      about: field.about,
      start: type === 'JSONValue' && value === null ? '.null' : literal(value, type),
      change: isList ? `ListChange<${type.slice(1, -1)}>` : `FieldChange<${type}>`,
    };
  });
  const unknown = Object.keys(start).filter((key) => !shape.fields[key]);
  if (unknown.length > 0) throw new Error(`${name}Fields lacks ${unknown.join(', ')}`);
  return [
    `@MainActor @Observable public final class ${name}State {`,
    ...fields.flatMap((field) => [
      ...(field.about ?? []).map((line) => `  /// ${line}`),
      `  public internal(set) var ${field.name}: ${field.type} = ${field.start}`,
    ]),
    '',
    '  nonisolated init() {}',
    '',
    `  func apply(_ change: ${name}Change) {`,
    ...fields.map((field) => `    change.${field.name}?.apply(to: &${field.name})`),
    '  }',
    '}',
    '',
    `struct ${name}Change: StoreChange {`,
    ...fields.map((field) => `  var ${field.name}: ${field.change}?`),
    '',
    '  var faults: [any Error] {',
    `    [${fields.map((field) => `${field.name}?.fault`).join(', ')}].compactMap { $0 }`,
    '  }',
    '}',
  ].join('\n');
}

/** Every store, from the shapes of the `…Fields` types. */
export function swiftStores(shapes: Map<string, Shape>, types: Types): string[] {
  const told = starts();
  return (Object.keys(STORES) as (keyof typeof LISTS)[]).map((kind) => {
    const shape = shapes.get(`${STORES[kind]}Fields`);
    if (shape?.is !== 'object') throw new Error(`states.ts has no object ${STORES[kind]}Fields`);
    return indented(store(kind, shape, told[kind], types));
  });
}
