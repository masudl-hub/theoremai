/** @module What `Headers` and `URLSearchParams` both read from their names and values. */

export abstract class Pairs {
  abstract entries(): Generator<[string, string], void, void>;

  *keys(): Generator<string, void, void> {
    for (const [name] of this.entries()) yield name;
  }

  *values(): Generator<string, void, void> {
    for (const [, value] of this.entries()) yield value;
  }

  [Symbol.iterator](): Generator<[string, string], void, void> {
    return this.entries();
  }
}
