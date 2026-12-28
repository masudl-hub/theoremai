/**
 * Files that Swift and the core give each other. A file goes over as a mark that names it, and its
 * bytes stay where they are until something reads them.
 *
 * @module
 */

import { BYTES_NOW, NATIVE_BYTES, type NativeBytes } from './blob.ts';

/** Kept while the core holds the file. The engine lets it go with the object. */
type Held = NativeBytes;

/** What Swift gives the core as the global `theoremFiles`. */
interface TheoremFiles {
  /** The bytes of the file `id`, or `null` when the app let it go. */
  open(id: string): Held | null;
  /** Takes over a file the core made, and returns its id. */
  keep(bytes: ArrayBuffer): string;
  /** The file's mark is on its way to Swift: keep the file until it is there. */
  sent(id: string): void;
}

/** A file as JSON says it. `ClientFile` in Swift reads and writes the same. */
type FileMark = {
  $theorem: 'file';
  id: string;
  name: string;
  type: string;
  size: number;
  lastModified: number;
};

const native = (globalThis as { theoremFiles?: TheoremFiles }).theoremFiles;
const files = new Map<string, WeakRef<File>>();
const marks = new WeakMap<File, { id: string; held: Held | null }>();
const forgotten = new FinalizationRegistry<string>((id) => {
  if (!files.get(id)?.deref()) files.delete(id);
});

function hosted(): TheoremFiles {
  if (!native) throw new Error('Set the global theoremFiles before the core is loaded');
  return native;
}

function remember(file: File, id: string, held: Held | null): void {
  marks.set(file, { id, held });
  files.set(id, new WeakRef(file));
  forgotten.register(file, id);
}

/** The same mark gives the same `File`: the core tells files apart by identity. */
function fileOf(mark: FileMark): File {
  const known = files.get(mark.id)?.deref();
  if (known) return known;
  const held = hosted().open(mark.id);
  if (!held) throw new Error(`The file ${mark.name} is no longer held`);
  const { type, lastModified } = mark;
  const file = new File([], mark.name, {
    type,
    lastModified,
    [NATIVE_BYTES]: held,
  } as FilePropertyBag);
  remember(file, mark.id, held);
  return file;
}

function markOf(file: File): FileMark {
  let id = marks.get(file)?.id;
  if (id === undefined) {
    const bytes = (file as unknown as { [BYTES_NOW](): Uint8Array<ArrayBuffer> })[BYTES_NOW]();
    id = hosted().keep(bytes.slice().buffer);
    remember(file, id, hosted().open(id));
  }
  hosted().sent(id);
  const { name, type, size, lastModified } = file;
  return { $theorem: 'file', id, name, type, size, lastModified };
}

function isMark(value: object): value is FileMark {
  return '$theorem' in value && value.$theorem === 'file';
}

/**
 * `value` with each mark of a file, at any depth, made the file, and each mark of nothing made
 * `undefined`, which JSON has no word for. It changes `value` in place.
 */
export function withFiles<Value>(value: Value): Value {
  if (typeof value !== 'object' || value === null) return value;
  if (isMark(value)) return fileOf(value) as Value;
  if ('$theorem' in value && value.$theorem === 'undefined') return undefined as Value;
  const fields = value as Record<string, unknown>;
  for (const key of Object.keys(fields)) fields[key] = withFiles(fields[key]);
  return value;
}

/** Has what JSON would lose reach Swift: a file as its mark, a set as a list, a map as an object. */
export function writeAllAsJson(): void {
  const ways: [object, (this: never) => unknown][] = [
    [
      File.prototype,
      function (this: File) {
        return markOf(this);
      },
    ],
    [
      Set.prototype,
      function (this: Set<unknown>) {
        return [...this];
      },
    ],
    [
      Map.prototype,
      function (this: Map<string, unknown>) {
        return Object.fromEntries(this);
      },
    ],
    [
      Object.getPrototypeOf(Uint8Array.prototype),
      function (this: Uint8Array) {
        return Array.from(this);
      },
    ],
  ];
  for (const [prototype, toJSON] of ways) {
    Object.defineProperty(prototype, 'toJSON', { value: toJSON, configurable: true });
  }
}
