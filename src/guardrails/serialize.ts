const CIRCULAR = '[circular]';

/** A value rendered as text for a guardrail scan, and whether it could not be rendered. */
export interface ScanText {
  text: string;
  /** True when the payload could not be rendered and was not inspected. */
  unscannable: boolean;
}

/** A media part: a photo, sound or document held as base64 next to its mime type. A text file is words. */
function isMediaPart(value: object): boolean {
  return (
    'mimeType' in value &&
    typeof value.mimeType === 'string' &&
    !value.mimeType.startsWith('text/') &&
    'data' in value &&
    typeof value.data === 'string'
  );
}

function render(value: unknown, keepMedia: boolean): ScanText {
  if (value === undefined) {
    return { text: '', unscannable: false };
  }
  if (typeof value === 'string') {
    return { text: value, unscannable: false };
  }
  const seen = new WeakSet<object>();
  try {
    const json = JSON.stringify(value, (_key, val: unknown) => {
      if (typeof val === 'bigint') {
        return val.toString();
      }
      if (typeof val === 'object' && val !== null) {
        if (seen.has(val)) {
          return CIRCULAR;
        }
        seen.add(val);
        if (!keepMedia && isMediaPart(val)) {
          return { ...val, data: undefined };
        }
      }
      return val;
    });
    return { text: json ?? '', unscannable: false };
  } catch {
    return { text: '', unscannable: true };
  }
}

/**
 * A guardrail must never be the thing that throws: cycles and bigints still get inspected, and
 * only a payload that defeats that (a throwing `toJSON`) comes back `unscannable` so the caller can fail closed.
 */
function textForScan(value: unknown): ScanText {
  return render(value, true);
}

/** The names, strings and numbers in a JSON value, in the order JSON writes them. */
function wordsIn(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (typeof value === 'number') return [String(value)];
  if (typeof value !== 'object' || value === null) return [];
  if (Array.isArray(value)) return value.flatMap(wordsIn);
  return Object.entries(value).flatMap(([name, held]) => [name, ...wordsIn(held)]);
}

/**
 * A value as the person gets it on a page: its names, strings and numbers, one to a line, without
 * the quotes and escapes of JSON. A detector that looks for JSON finds only JSON in a string.
 */
function wordsForScan(value: unknown): ScanText {
  const scan = textForScan(value);
  if (scan.unscannable || !scan.text || typeof value === 'string') return scan;
  return { text: wordsIn(JSON.parse(scan.text)).join('\n'), unscannable: false };
}

/**
 * The words a request gives the model, without the bytes of its media. What is found here is
 * allowed back out in the reply, so leaving bytes out only ever blocks more. Never use it to look
 * for something to block.
 */
function givenText(value: unknown): string {
  return render(value, false).text;
}

/** Discards `unscannable`: only for callers to whom an unrenderable payload is the same as no match. */
function scanTextOf(value: unknown): string {
  return textForScan(value).text;
}

export { CIRCULAR, givenText, scanTextOf, textForScan, wordsForScan };
