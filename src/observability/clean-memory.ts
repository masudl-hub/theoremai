// why: A host's instructions and tool definitions are the longest texts in most records and the same
// from turn to turn, so cleaning them again for every record held the process longer than
// everything else a record stores.

/**
 * How many characters {@linkcode rememberCleaned} keeps, over every text and its cleaned form
 * together. Past it, the text used longest ago is dropped and cleaned again when it comes back.
 */
const REMEMBERED_CHARS = 8_000_000;

/** What each text cleans to, by how it was cleaned and the text itself; the last used is last. */
const cleanedByText = new Map<string, string>();
let heldChars = 0;

function drop(key: string, cleaned: string): void {
  cleanedByText.delete(key);
  heldChars -= key.length + cleaned.length;
}

/**
 * `clean(text)`, kept for the next record in this process. `how` is everything `clean` answers by
 * besides the text. The key holds the whole text, never its hash, so no text can answer for
 * another.
 */
function rememberCleaned(how: string, text: string, clean: (text: string) => string): string {
  const key = JSON.stringify(how) + text;
  const known = cleanedByText.get(key);
  const cleaned = known ?? clean(text);
  if (known !== undefined) drop(key, known);
  cleanedByText.set(key, cleaned);
  heldChars += key.length + cleaned.length;
  for (const [oldest, held] of cleanedByText) {
    if (heldChars <= REMEMBERED_CHARS) break;
    drop(oldest, held);
  }
  return cleaned;
}

export { REMEMBERED_CHARS, rememberCleaned };
