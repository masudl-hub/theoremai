/**
 * Writes `swift/core/built/domain-table.ts`: what each character is in a domain name. JavaScriptCore
 * has no `URL` and no table of this, so it is read from Deno's own `URL`, one name for each question.
 * Run it again when a new Deno knows more characters; `tests/web/swift-core.test.ts` tells.
 *
 *   deno run --allow-write scripts/swift-core-domains.ts
 *
 * @module
 */

import { toUnicode } from 'node:punycode';
import { fold } from '../swift/core/domain-fold.ts';

const OUT = new URL('../swift/core/built/domain-table.ts', import.meta.url);
const [LATIN, HEBREW, ARABIC_DIGIT] = ['a', '\u05d0', '\u0660'];
const [KA, BEH, MONGOLIAN_A] = ['\u0915', '\u0628', '\u1820'];
const [NON_JOINER, JOINER] = ['\u200c', '\u200d'];

const hostOf = (name: string) => URL.parse(`http://${name}/`)?.hostname;
const isHost = (name: string) => hostOf(name) !== undefined;

/** What becomes of a character inside a name; undefined when it cannot be there. */
function become(char: string): string | undefined {
  for (const beside of [LATIN, HEBREW]) {
    const host = hostOf(beside + char + beside);
    const name = host && toUnicode(host);
    // why: A mark can melt into the letter before it, and then the name says nothing of the mark.
    if (name?.startsWith(beside) && name.endsWith(beside)) return name.slice(1, -1);
  }
  return undefined;
}

function kindOf(char: string): string {
  // invariant: A name with Hebrew in it is checked for direction, in each of its labels.
  if (isHost(`${char}${HEBREW}`)) return 'R';
  const endsLatin = isHost(`${HEBREW}.${LATIN}${char}`);
  if (!isHost(HEBREW + char)) return endsLatin ? 'L' : 'N';
  if (!endsLatin) return 'A';
  return isHost(HEBREW + char + ARABIC_DIGIT) ? 'M' : 'E';
}

function joinOf(char: string): string {
  if (isHost(KA + char + JOINER + KA)) return 'V';
  const partners = [BEH, MONGOLIAN_A];
  if (partners.some((one) => isHost(one + char + NON_JOINER + one))) {
    // why: A letter that joins on both sides passes this too; only what lets a join through is between.
    if (!partners.some((one) => isHost(char + NON_JOINER + one))) return 'T';
  }
  const front = partners.some((one) => isHost(char + NON_JOINER + one));
  const back = partners.some((one) => isHost(one + NON_JOINER + char));
  if (front) return back ? 'D' : 'F';
  return back ? 'B' : '.';
}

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
    return !'!-'.includes(this.#value);
  }

  toString(): string {
    return this.#text + this.#size.toString(36) + this.#value;
  }
}

const kinds = new Runs();
const joins = new Runs();
const mapped: [string, string][] = [];
for (let point = 0; point < 0x110000; point++) {
  const char = String.fromCodePoint(point);
  if (point < 0x80) {
    // why: What ASCII a host cannot have is for the URL to say, once the name is read.
    kinds.add(/[a-z]/i.test(char) ? 'L' : /\d/.test(char) ? 'E' : 'N');
    joins.add('.');
    continue;
  }
  const becomes = point >= 0xd800 && point < 0xe000 ? undefined : become(char);
  if (char === JOINER || char === NON_JOINER) {
    // why: Where one may stand is asked of its neighbours, not of the table.
    kinds.add('N');
    joins.add('.');
  } else if (becomes === undefined) {
    kinds.add('!');
    joins.add(undefined);
  } else if (becomes === '') {
    kinds.add('-');
    joins.add(undefined);
  } else {
    if (becomes !== fold(char)) mapped.push([char, becomes]);
    // invariant: A mapped character is a possible one; what it becomes is asked for its kind.
    kinds.add(becomes === char ? kindOf(char) : kinds.possible ? undefined : 'N');
    joins.add(becomes === char ? joinOf(char) : undefined);
  }
}

await Deno.mkdir(new URL('.', OUT), { recursive: true });
await Deno.writeTextFile(
  OUT,
  `/** @module Written by \`scripts/swift-core-domains.ts\` from Deno ${Deno.version.deno}. Do not edit. */

/** Runs of code points from U+0000: how many in base 36, then what \`domain.ts\` calls their kind. */
export const KINDS =
  '${kinds}';

/** Runs of the same form: how each code point joins its neighbours. */
export const JOINS =
  '${joins}';

/** The characters a name has in another form than \`fold\` gives. */
export const MAPPED: Record<string, string> = ${JSON.stringify(Object.fromEntries(mapped), null, 2)};
`,
);
