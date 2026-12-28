import { assert } from '@std/assert';
import { LABELS_OUT, OUT, swiftClient, swiftLabels } from '../../scripts/gen-swift-client.ts';
import { value } from '../../swift/core/helpers.ts';

const swift = await Deno.readTextFile(OUT);

Deno.test('the Swift client is the one the client core makes now (`deno task swift-client`)', () => {
  assert(swift === swiftClient(), 'run `deno task swift-client`');
});

Deno.test('the Swift label keys are the ones the screens ship (`deno task swift-client`)', async () => {
  assert((await Deno.readTextFile(LABELS_OUT)) === swiftLabels(), 'run `deno task swift-client`');
});

Deno.test('every function and value the Swift client asks for is in the core', () => {
  const asked = [...swift.matchAll(/Helpers\.(?:call|later|value)\(\s*"([^"]+)"/g)].map(
    (m) => m[1],
  );
  assert(asked.length > 150);
  for (const name of asked) value(name ?? '');
});
