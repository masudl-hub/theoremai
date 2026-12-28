import { assert } from '@std/assert';

const read = (path: string) => Deno.readTextFile(new URL(`../../swift/${path}`, import.meta.url));

Deno.test('each Swift example of the README is code that the package’s tests compile', async () => {
  const [readme, compiled] = await Promise.all([
    read('README.md'),
    read('Tests/TheoremTests/ReadmeExamples.swift'),
  ]);
  const examples = [...readme.matchAll(/```swift\n([\s\S]*?)\n```/g)].map(([, code]) => code ?? '');
  assert(examples.length > 5);
  for (const code of examples)
    assert(compiled.includes(code), `Not in ReadmeExamples.swift:\n${code}`);
});
