/**
 * Writes `swift/core/built/domain-table.ts`: what each character is in a domain name. JavaScriptCore
 * has no `URL` and no table of this, so it is read from the files of one version of Unicode. The
 * installed Deno has no part in it: each Deno brings the Unicode version it was built with.
 *
 *   deno run --allow-net=www.unicode.org --allow-write scripts/swift-core-domains.ts
 *
 * For a newer Unicode, change `VERSION` and run it again.
 *
 * @module
 */

import { fold } from '../swift/core/domain-fold.ts';

const VERSION = '17.0.0';
const OUT = new URL('../swift/core/built/domain-table.ts', import.meta.url);
const FILES = `https://www.unicode.org/Public/${VERSION}`;
const POINTS = 0x110000;
/** The Unicode version of the oldest engine the core runs in, which is that of iOS 17. */
const OLDEST = 15;
const [NON_JOINER, JOINER] = [0x200c, 0x200d];

/** A file of Unicode's as what it says of each code point: the fields after the first. */
async function read(path: string): Promise<string[][]> {
  const response = await fetch(`${FILES}/${path}`);
  if (!response.ok) throw new Error(`${response.url} answered ${response.status}`);
  const said: string[][] = new Array(POINTS).fill([]);
  for (const line of (await response.text()).split('\n')) {
    const [range, ...fields] = line
      .replace(/#.*/, '')
      .split(';')
      .map((field) => field.trim());
    if (range === '') continue;
    const [first, last = first] = range.split('..').map((point) => Number.parseInt(point, 16));
    said.fill(fields, first, last + 1);
  }
  return said;
}

const [uses, categories, directions, joinings, classes, ages] = await Promise.all([
  read('idna/IdnaMappingTable.txt'),
  read('ucd/extracted/DerivedGeneralCategory.txt'),
  read('ucd/extracted/DerivedBidiClass.txt'),
  read('ucd/extracted/DerivedJoiningType.txt'),
  read('ucd/extracted/DerivedCombiningClass.txt'),
  read('ucd/DerivedAge.txt'),
]);

/** What becomes of a character inside a name; undefined when it cannot be there. */
function become(point: number): string | undefined {
  const [use, mapping = ''] = uses[point];
  switch (use) {
    // why: The URL standard keeps the characters that older names had in another form, such as `ß`.
    case 'valid':
    case 'deviation':
      return String.fromCodePoint(point);
    case 'ignored':
      return '';
    case 'mapped':
      return mapping
        .split(' ')
        .map((one) => String.fromCodePoint(Number.parseInt(one, 16)))
        .join('');
    case 'disallowed':
      return undefined;
    default:
      throw new Error(`U+${point.toString(16)} is ${use} in a domain name`);
  }
}

/** A direction as `domain.ts` names it; the others are none of these. */
const KIND: Record<string, string> = { L: 'L', R: 'R', AL: 'R', AN: 'A', EN: 'E', NSM: 'M' };
/** A way to join as `domain.ts` names it; the others join nothing. */
const JOIN: Record<string, string> = { T: 'T', D: 'D', R: 'B', L: 'F' };

const kindOf = (point: number) => KIND[directions[point][0]] ?? 'N';
const joinOf = (point: number) =>
  // invariant: Combining class 9 is the virama.
  classes[point][0] === '9' ? 'V' : (JOIN[joinings[point][0]] ?? '.');
const isMark = (point: number) => categories[point][0].startsWith('M');
/** Whether the oldest engine does not know the character, so cannot fold it. */
const isNew = (point: number) => Number.parseFloat(ages[point][0]) > OLDEST;
/** Whether this version has no character there. A noncharacter never will be one. */
const isFree = (point: number) =>
  categories[point][0] === 'Cn' &&
  (point & 0xfffe) !== 0xfffe &&
  !(point >= 0xfdd0 && point <= 0xfdef);

/** Writes values as runs: how many in a row, in base 36, then the value. */
class Runs {
  #text = '';
  #value = '';
  #size = 0;

  add(value: string | undefined): void {
    // why: A character that is never asked about joins the run it is in.
    if (this.#size === 0) this.#value = value ?? '.';
    else if (value !== undefined && value !== this.#value) {
      this.#text += this.#size.toString(36) + this.#value;
      this.#value = value;
      this.#size = 0;
    }
    this.#size++;
  }

  /** Whether the run it is in is of characters a name can have. */
  get possible(): boolean {
    return !'!?-'.includes(this.#value);
  }

  toString(): string {
    return this.#text + this.#size.toString(36) + this.#value;
  }
}

const kinds = new Runs();
const joins = new Runs();
const marks = new Runs();
const mapped: [string, string][] = [];
for (let point = 0; point < POINTS; point++) {
  const char = String.fromCodePoint(point);
  marks.add(isMark(point) ? 'M' : isFree(point) ? undefined : '.');
  if (point < 0x80) {
    // why: What ASCII a host cannot have is for the URL to say, once the name is read.
    kinds.add(/[a-z]/i.test(char) ? 'L' : /\d/.test(char) ? 'E' : 'N');
    joins.add('.');
    continue;
  }
  const becomes = become(point);
  if (point === JOINER || point === NON_JOINER) {
    // why: Where one may stand is asked of its neighbours, not of the table.
    kinds.add('N');
    joins.add('.');
  } else if (becomes === undefined) {
    kinds.add(isFree(point) ? '?' : '!');
    joins.add(undefined);
  } else if (becomes === '') {
    kinds.add('-');
    joins.add(undefined);
  } else {
    if (isNew(point) ? becomes !== char : becomes !== fold(char)) mapped.push([char, becomes]);
    // invariant: A mapped character is a possible one; what it becomes is asked for its kind.
    kinds.add(becomes === char ? kindOf(point) : kinds.possible ? undefined : 'N');
    joins.add(becomes === char ? joinOf(point) : undefined);
  }
}

await Deno.mkdir(new URL('.', OUT), { recursive: true });
await Deno.writeTextFile(
  OUT,
  `/** @module Written by \`scripts/swift-core-domains.ts\` from Unicode ${VERSION}. Do not edit. */

/** The version of Unicode that the tables are of. */
export const UNICODE = '${VERSION}';

/** Runs of code points from U+0000: how many in base 36, then what \`domain.ts\` calls their kind. */
export const KINDS =
  '${kinds}';

/** Runs of the same form: how each code point joins its neighbours. */
export const JOINS =
  '${joins}';

/** Runs of the same form: \`M\` for a mark, which no label starts with. */
export const MARKS =
  '${marks}';

/** The characters a name has in another form than \`fold\` gives in each engine. */
export const MAPPED: Record<string, string> = ${JSON.stringify(Object.fromEntries(mapped), null, 2)};
`,
);
