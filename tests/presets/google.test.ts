import { assertEquals } from '@std/assert';
import { createToolRegistry } from '../../src/kernel/tools/registry.ts';
import { applyBuiltinMutualExclusions } from '../../src/kernel/tools/resolve.ts';
import { GOOGLE_BUILTIN_TOOLS } from '../../studio/cookbooks/providers.ts';

Deno.test('google preset: Maps is dropped beside Search or URL context', () => {
  const tools = createToolRegistry();
  for (const tool of GOOGLE_BUILTIN_TOOLS) tools.register(tool);
  const kept = (ids: string[]) => applyBuiltinMutualExclusions(tools, ids);
  assertEquals(kept(['googleSearch', 'googleMaps']), ['googleSearch']);
  assertEquals(kept(['googleMaps', 'urlContext']), ['urlContext']);
  assertEquals(kept(['googleSearch', 'urlContext']), ['googleSearch', 'urlContext']);
  assertEquals(kept(['googleMaps', 'codeExecution']), ['googleMaps', 'codeExecution']);
});
