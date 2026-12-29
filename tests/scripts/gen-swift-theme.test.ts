import { assert } from '@std/assert';
import { OUT, swiftTheme } from '../../scripts/gen-swift-theme.ts';

const swift = await Deno.readTextFile(OUT);

// swiftTheme() throws, naming the token, when a mapped web token is gone. This test then fails.
Deno.test('the Swift theme defaults are the ones the web theme makes now (`deno task swift-theme`)', () => {
  assert(swift === swiftTheme(), 'run `deno task swift-theme`');
});
