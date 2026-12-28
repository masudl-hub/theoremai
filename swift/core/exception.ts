/** @module `DOMException`, as Web IDL has it. */

const CODES: Record<string, number> = {
  IndexSizeError: 1,
  HierarchyRequestError: 3,
  WrongDocumentError: 4,
  InvalidCharacterError: 5,
  NoModificationAllowedError: 7,
  NotFoundError: 8,
  NotSupportedError: 9,
  InUseAttributeError: 10,
  InvalidStateError: 11,
  SyntaxError: 12,
  InvalidModificationError: 13,
  NamespaceError: 14,
  InvalidAccessError: 15,
  TypeMismatchError: 17,
  SecurityError: 18,
  NetworkError: 19,
  AbortError: 20,
  URLMismatchError: 21,
  TimeoutError: 23,
  InvalidNodeTypeError: 24,
  DataCloneError: 25,
};

export class DOMException extends Error {
  readonly #name: string;

  constructor(message = '', name = 'Error') {
    super(String(message));
    this.#name = String(name);
  }

  override get name(): string {
    return this.#name;
  }

  get code(): number {
    return Object.hasOwn(CODES, this.#name) ? CODES[this.#name] : 0;
  }

  get [Symbol.toStringTag](): string {
    return 'DOMException';
  }
}

/** What an error says with where it was thrown, for a person who reads a log. */
export function errorText(err: unknown): string {
  if (!(err instanceof Error)) return String(err);
  const said = `${err.name}: ${err.message}`;
  if (!err.stack) return said;
  // why: V8 opens a stack with the error's words; JavaScriptCore gives the frames alone.
  return err.stack.includes(err.message) ? err.stack : `${said}\n${err.stack}`;
}
