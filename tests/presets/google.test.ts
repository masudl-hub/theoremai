import { assertEquals } from '@std/assert';
import { createToolRegistry } from '../../src/kernel/tools/registry.ts';
import { applyBuiltinMutualExclusions } from '../../src/kernel/tools/resolve.ts';
import {
  GOOGLE_BUILTIN_TOOLS,
  googleBindingViolation,
  googleFreeTierBuiltins,
} from '../../studio/cookbooks/providers.ts';

// probed 01/10/2026: a free key closes Live setup 1011 on googleSearch.
const live38 = { apiId: 'gemini-3.8-live', builtInTools: [] };

Deno.test('google preset: the free tier refuses grounding a model has no quota for', () => {
  const search = { ...live38, builtInTools: ['googleSearch'] };
  // Off the free tier, search is the account's business.
  assertEquals(googleBindingViolation(search), undefined);
  assertEquals(googleBindingViolation(search, { freeTier: true })?.field, 'builtInTools');
  assertEquals(
    googleBindingViolation(
      { apiId: 'gemini-2.5-flash', builtInTools: ['googleSearch'] },
      { freeTier: true },
    ),
    undefined,
  );
  // No model keeps free Maps quota.
  assertEquals(
    googleBindingViolation(
      { apiId: 'gemini-2.5-flash', builtInTools: ['googleMaps'] },
      { freeTier: true },
    )?.field,
    'builtInTools',
  );
  assertEquals(googleFreeTierBuiltins('gemini-2.5-flash'), ['googleSearch']);
  assertEquals(googleFreeTierBuiltins('gemini-3.5-flash-lite'), []);
});

Deno.test('google preset: the free tier refuses a model with no free quota', () => {
  assertEquals(
    googleBindingViolation(
      { apiId: 'gemini-3.1-pro-preview', builtInTools: [] },
      { freeTier: true },
    )?.field,
    'apiId',
  );
});

Deno.test('google preset: Maps is dropped beside Search or URL context', () => {
  const tools = createToolRegistry();
  for (const tool of GOOGLE_BUILTIN_TOOLS) tools.register(tool);
  const kept = (ids: string[]) => applyBuiltinMutualExclusions(tools, ids);
  assertEquals(kept(['googleSearch', 'googleMaps']), ['googleSearch']);
  assertEquals(kept(['googleMaps', 'urlContext']), ['urlContext']);
  assertEquals(kept(['googleSearch', 'urlContext']), ['googleSearch', 'urlContext']);
  assertEquals(kept(['googleMaps', 'codeExecution']), ['googleMaps', 'codeExecution']);
});
