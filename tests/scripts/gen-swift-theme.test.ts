import { assert } from '@std/assert';
import { OUT, swiftTheme } from '../../scripts/gen-swift-theme.ts';

const swift = await Deno.readTextFile(OUT);

Deno.test('the Swift theme defaults are the ones the web theme makes now (`deno task swift-theme`)', () => {
  assert(swift === swiftTheme(), 'run `deno task swift-theme`');
});

Deno.test('every web token the Swift theme maps is still in the web theme (`deno task swift-theme`)', () => {
  // swiftTheme() throws, naming the token, when a mapped token is gone from the web theme.
  assert(swiftTheme().length > 0);
});
