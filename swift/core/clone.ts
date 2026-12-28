/** @module `structuredClone`, as HTML has it, without `transfer`. A `Proxy` is copied as an object. */

import { Blob, File } from './blob.ts';
import { DOMException } from './exception.ts';

const ERRORS: Record<string, ErrorConstructor> = {
  Error,
  EvalError,
  RangeError,
  ReferenceError,
  SyntaxError,
  TypeError,
  URIError,
};

/** Objects of the engine that have no copy. This folder's own classes are added by `noCopyOf`. */
const NO_COPY: (abstract new (...args: never[]) => object)[] = [
  Promise,
  WeakMap,
  WeakSet,
  WeakRef,
  FinalizationRegistry,
];
export function noCopyOf(...classes: (abstract new (...args: never[]) => object)[]): void {
  NO_COPY.push(...classes);
}

function refuse(what: string): never {
  throw new DOMException(`${what} could not be cloned.`, 'DataCloneError');
}

type Seen = Map<object, object>;

function copyView(view: ArrayBufferView, seen: Seen): ArrayBufferView {
  const buffer = copy(view.buffer, seen) as ArrayBuffer;
  if (view instanceof DataView) return new DataView(buffer, view.byteOffset, view.byteLength);
  const array = view as Uint8Array;
  // invariant: A subclass is copied as the typed array the engine made it from.
  const name = array[Symbol.toStringTag] as 'Uint8Array';
  return new globalThis[name](buffer, array.byteOffset, array.length);
}

function copyError(err: Error, seen: Seen): Error {
  const Made = Object.hasOwn(ERRORS, String(err.name)) ? ERRORS[String(err.name)] : Error;
  const made = new Made();
  seen.set(err, made);
  const put = (key: string, value: unknown) =>
    Object.defineProperty(made, key, { value, configurable: true, writable: true });
  const message = Object.getOwnPropertyDescriptor(err, 'message');
  if (message && 'value' in message) put('message', String(message.value));
  put('stack', String(err.stack ?? ''));
  if (Object.hasOwn(err, 'cause')) put('cause', copy(err.cause, seen));
  return made;
}

/** A copy of an object that holds no other; undefined for one that does. */
function copyLeaf(value: object): object | undefined {
  if (value instanceof Date) return new Date(value.getTime());
  if (value instanceof RegExp) return new RegExp(value.source, value.flags);
  if (value instanceof ArrayBuffer) return value.slice(0);
  if (value instanceof File) {
    return new File([value], value.name, { type: value.type, lastModified: value.lastModified });
  }
  if (value instanceof Blob) return value.slice(0, value.size, value.type);
  if (value instanceof DOMException) return new DOMException(value.message, value.name);
  if (value instanceof Boolean || value instanceof Number || value instanceof String) {
    return Object(value.valueOf());
  }
  return value instanceof BigInt ? Object(value.valueOf()) : undefined;
}

function copyInside(value: object, seen: Seen): object {
  if (value instanceof Map) {
    const made = new Map();
    seen.set(value, made);
    for (const [key, held] of [...value]) made.set(copy(key, seen), copy(held, seen));
    return made;
  }
  if (value instanceof Set) {
    const made = new Set();
    seen.set(value, made);
    for (const held of [...value]) made.add(copy(held, seen));
    return made;
  }
  const made: object = Array.isArray(value) ? new Array(value.length) : {};
  seen.set(value, made);
  for (const key of Object.keys(value)) {
    // why: Reading one key can take another away.
    if (!Object.hasOwn(value, key)) continue;
    Object.defineProperty(made, key, {
      value: copy((value as Record<string, unknown>)[key], seen),
      configurable: true,
      enumerable: true,
      writable: true,
    });
  }
  return made;
}

function copy(value: unknown, seen: Seen): unknown {
  if (typeof value === 'symbol') refuse(String(value));
  if (typeof value === 'function') refuse(value.name || 'A function');
  if (typeof value !== 'object' || value === null) return value;
  const known = seen.get(value);
  if (known) return known;
  if (NO_COPY.some((one) => value instanceof one)) {
    refuse(Object.prototype.toString.call(value));
  }
  if (value instanceof Error && !(value instanceof DOMException)) return copyError(value, seen);
  const made = ArrayBuffer.isView(value) ? copyView(value, seen) : copyLeaf(value);
  if (!made) return copyInside(value, seen);
  seen.set(value, made);
  return made;
}

export function structuredClone(value: unknown, options?: { transfer?: unknown[] }): unknown {
  if (options?.transfer?.length) refuse('structuredClone moves nothing: a value to transfer');
  return copy(value, new Map());
}
