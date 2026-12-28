import { detectLanguage } from '@speed-highlight/core/detect';

/** The languages Astryx's `CodeBlock` colours, as the detector names them. A guess outside it would only add a label. */
const COLOURED = new Set(['js', 'ts', 'py', 'bash', 'json', 'css', 'html', 'xml', 'yaml', 'md']);

/** The language of untagged code, or `undefined` when the detector is unsure or the language would not be coloured. */
export function detectedCodeLanguage(code: string): string | undefined {
  const language = detectLanguage(code);
  return COLOURED.has(language) ? language : undefined;
}
