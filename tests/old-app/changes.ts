/**
 * What changed between two JSON Schemas of one message, and which changes break an app that has the
 * first. An app sends some messages and reads the others, so one change can be safe on one side only.
 *
 * @module
 */

import type { Schema } from '../../scripts/gen-swift-wire.ts';
import type { Side } from './old-app.ts';
import { KIND_KEYS, optionsOf, resolve } from './places.ts';

export type Change = { at: string; what: string };

const LIMITS = {
  minLength: 'low',
  minItems: 'low',
  minimum: 'low',
  exclusiveMinimum: 'low',
  maxLength: 'high',
  maxItems: 'high',
  maximum: 'high',
  exclusiveMaximum: 'high',
} as const;

type Fields = {
  fields: Map<string, Schema>;
  required: Set<string>;
  closed: boolean;
  rest?: Schema;
};

/** An object's fields, with those of every part of an intersection. */
function fieldsOf(schema: Schema, root: Schema): Fields {
  const parts = ((schema.allOf ?? []) as Schema[]).map((part) =>
    fieldsOf(resolve(part, root), root),
  );
  const own = Object.entries(schema.properties ?? {}) as [string, Schema][];
  const more = schema.additionalProperties;
  return {
    fields: new Map([...own, ...parts.flatMap(({ fields }) => [...fields])]),
    required: new Set([
      ...(schema.required ?? []),
      ...parts.flatMap(({ required }) => [...required]),
    ]),
    closed: more === false || parts.some(({ closed }) => closed),
    ...(typeof more === 'object' ? { rest: more as Schema } : {}),
  };
}

function typeOf(schema: Schema): string {
  if (schema.allOf || schema.properties) return 'object';
  const literal = schema.const ?? schema.enum?.[0];
  if (literal !== undefined) return typeof literal;
  return String(schema.type ?? 'anything');
}

/** The words a schema takes, when it takes only some. */
function wordsOf(schema: Schema): string[] | undefined {
  if (schema.const !== undefined) return [String(schema.const)];
  return schema.enum?.map(String);
}

/** Each option of a union by the kind it is for. An option for two kinds is under both. */
function byKind(options: Schema[], root: Schema): Map<string, Schema> {
  const found = new Map<string, Schema>();
  for (const option of options) {
    const { fields } = fieldsOf(option, root);
    const said = KIND_KEYS.flatMap((key) => {
      const words = wordsOf(fields.get(key) ?? {});
      return words ? [words.map((word) => `${key}=${word}`)] : [];
    });
    const names = said.reduce<string[]>(
      (names, words) =>
        names.flatMap((name) => words.map((word) => (name ? `${name},${word}` : word))),
      [''],
    );
    for (const name of names) {
      const base = name || typeOf(option);
      let free = base;
      for (let n = 2; found.has(free); n++) free = `${base}#${n}`;
      found.set(free, option);
    }
  }
  return found;
}

/** The changes from `before` to `after` that break an app built with `before`. */
export function breaking(side: Side, before: Schema, after: Schema): Change[] {
  const found: Change[] = [];
  const seen = new Map<Schema, Set<Schema>>();
  const say = (at: string, what: string) => found.push({ at: at || '(the message)', what });

  const compareWords = (was: string[] | undefined, is: string[] | undefined, at: string) => {
    if (!was && is && side === 'sent')
      say(at, `took any word, and now takes only ${is.join(', ')}`);
    if (!was || !is) return;
    for (const word of was.filter((word) => !is.includes(word))) say(at, `'${word}' is gone`);
  };

  const compareLimits = (was: Schema, is: Schema, at: string) => {
    for (const [limit, end] of Object.entries(LIMITS) as [keyof typeof LIMITS, string][]) {
      const none = end === 'low' ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY;
      const [old, now] = [was[limit] ?? none, is[limit] ?? none] as [number, number];
      const narrower = end === 'low' ? now > old : now < old;
      const wider = end === 'low' ? now < old : now > old;
      if (side === 'sent' ? narrower : wider)
        say(at, `${limit} was ${was[limit] ?? 'not set'}, and is ${is[limit] ?? 'not set'}`);
    }
    const strict = side === 'sent' ? is : was;
    if (
      (was.pattern !== is.pattern || was.format !== is.format) &&
      (strict.pattern || strict.format)
    )
      say(
        at,
        `its format was ${was.format ?? was.pattern ?? 'free'}, and is ${is.format ?? is.pattern ?? 'free'}`,
      );
  };

  const compareObjects = (was: Schema, is: Schema, at: string) => {
    const old = fieldsOf(was, before);
    const now = fieldsOf(is, after);
    for (const [name, field] of old.fields) {
      const next = now.fields.get(name);
      const where = `${at}.${name}`;
      if (!next) {
        say(where, 'the field is gone');
        continue;
      }
      if (side === 'sent' && now.required.has(name) && !old.required.has(name))
        say(where, 'the field was optional, and the host now needs it');
      if (side === 'read' && old.required.has(name) && !now.required.has(name))
        say(where, 'the app needs the field, and the host may now leave it out');
      compare(field, next, where);
    }
    for (const name of now.fields.keys()) {
      if (old.fields.has(name)) continue;
      if (side === 'sent' && now.required.has(name))
        say(`${at}.${name}`, 'the host needs a new field');
    }
    if (old.rest && now.rest) compare(old.rest, now.rest, `${at}{}`);
  };

  const compareUnions = (was: Schema[], is: Schema[], at: string) => {
    const now = byKind(is, after);
    for (const [kind, option] of byKind(was, before)) {
      const next = now.get(kind);
      if (next) compare(option, next, `${at}(${kind})`);
      else say(at, `the kind '${kind}' is gone`);
    }
  };

  function compare(rawBefore: Schema, rawAfter: Schema, at: string): void {
    const was = resolve(rawBefore, before);
    const is = resolve(rawAfter, after);
    const against = seen.get(was) ?? new Set();
    if (against.has(is)) return;
    seen.set(was, against.add(is));
    const wasOptions = optionsOf(was, before);
    const isOptions = optionsOf(is, after);
    if (wasOptions || isOptions) {
      compareUnions(wasOptions ?? [was], isOptions ?? [is], at);
      return;
    }
    const [old, now] = [typeOf(was), typeOf(is)];
    const free = side === 'sent' ? now : old;
    if (old !== now) {
      if (free !== 'anything') say(at, `was ${old}, and is ${now}`);
      return;
    }
    compareWords(wordsOf(was), wordsOf(is), at);
    compareLimits(was, is, at);
    if (old === 'array')
      compare((was.items ?? {}) as Schema, (is.items ?? {}) as Schema, `${at}[]`);
    if (old === 'object') compareObjects(was, is, at);
  }

  compare(before, after, '');
  return found;
}
