import { assertEquals } from '@std/assert';
import { fieldDocs } from '../../scripts/gen-field-docs.ts';
import { EXPORT_DOCS, FIELD_DOCS, OPTION_DOCS } from '../../src/kernel/field-docs.ts';

// why: in tests/source because it reads the repo's source as text, and no mutation config runs this
// folder: Stryker's copy of the source is rewritten.
Deno.test('field-docs.ts is what the generator writes from the JSDoc now', () => {
  const { docs, exports, options, problems } = fieldDocs();
  assertEquals(problems, []);
  assertEquals(FIELD_DOCS, docs, 'run: deno task field-docs');
  assertEquals(EXPORT_DOCS, exports, 'run: deno task field-docs');
  assertEquals(OPTION_DOCS, options, 'run: deno task field-docs');
});
