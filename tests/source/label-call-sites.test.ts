import { assertEquals } from '@std/assert';
import { LABEL_KEYS, type LabelKey, labelPlaceholders } from '../../src/guardrails/labels.ts';

/** The keys of an object literal at its top level, from just after its `{`; spreads are left out. */
function literalKeys(source: string, from: number): string[] {
  let depth = 1;
  let top = '';
  for (let at = from; at < source.length && depth > 0; at++) {
    const char = source[at];
    if ('{(['.includes(char)) depth++;
    else if ('})]'.includes(char)) depth--;
    else if (depth === 1) top += char;
  }
  return [...top.matchAll(/(?:^|,)\s*(\.\.\.)?(\w+)\s*(?=:|,|$)/g)]
    .filter(([, spread]) => !spread)
    .map(([, , name]) => name);
}

// why: in tests/source because it reads the repo's source as text, which Stryker rewrites in its copy.
// No config that the Mutation workflow uses runs this folder.
Deno.test('every placeholder a call site fills is one an override may use', async () => {
  const listed = await new Deno.Command('git', {
    args: [
      'ls-files',
      'src/*.ts',
      'web/src/*.ts',
      'web/src/*.tsx',
      'react/src/*.ts',
      'react/src/*.tsx',
      'studio/*.ts',
      'studio/*.tsx',
    ],
    stdout: 'piped',
  }).output();
  const files = new TextDecoder().decode(listed.stdout).trim().split('\n');
  let sites = 0;
  for (const file of files.filter((path) => !path.includes('/built/'))) {
    const source = await Deno.readTextFile(file);
    for (const call of source.matchAll(/\blabel(?:Text|Default)\(\s*'([\w.]+)'\s*,\s*\{/g)) {
      const key = call[1] as LabelKey;
      const at = `${file}:${source.slice(0, call.index).split('\n').length}`;
      assertEquals([at, LABEL_KEYS.includes(key)], [at, true]);
      const unknown = literalKeys(source, (call.index ?? 0) + call[0].length).filter(
        (name) => !labelPlaceholders(key).includes(name),
      );
      assertEquals([at, key, unknown], [at, key, []]);
      sites++;
    }
  }
  assertEquals(sites > 100, true);
});
