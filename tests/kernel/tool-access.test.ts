import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import {
  decidedAccessForCall,
  toolAccessCeiling,
  toolAccessForCall,
} from '../../src/kernel/tools/access.ts';
import type { ToolDefinitionInput } from '../../src/kernel/tools/types.ts';
import { createTestKernelScope } from '../fixtures/provider-scope.ts';

const ACTION = z.object({ action: z.enum(['read', 'send', 'erase', 'odd']) });

/** A tool whose access is picked from its `action`: `odd` picks a value it never named. */
function pickingTool(
  name: string,
  of?: (input: { action: string }) => string,
): ToolDefinitionInput {
  return {
    type: 'function',
    name,
    description: 'picks its access per call',
    category: 'test',
    access: {
      values: ['read-only', 'read-write'],
      of: (of ??
        ((input) =>
          input.action === 'send'
            ? 'read-write'
            : input.action === 'odd'
              ? 'destructive'
              : 'read-only')) as (input: z.infer<typeof ACTION>) => 'read-only',
    },
    loadTier: 'T0',
    permission: 'auto',
    paths: ['*'],
    input: ACTION,
    output: z.object({}),
    handler: () => ({}),
  } as ToolDefinitionInput;
}

/** The message a registration throws as a TheoremError, or 'registered'. */
function registering(def: ToolDefinitionInput): string {
  try {
    createTestKernelScope().tools.register(def);
  } catch (err) {
    return err instanceof TheoremError ? `${err.kind}: ${err.message}` : String(err);
  }
  return 'registered';
}

Deno.test('a call carries the access its tool picks from its input', () => {
  const scope = createTestKernelScope();
  scope.tools.register(pickingTool('picks'));
  const tool = scope.tools.get('picks');
  if (!tool) throw new Error('not registered');
  assertEquals(
    ['read', 'send'].map((action) => toolAccessForCall(tool, { action })),
    ['read-only', 'read-write'],
  );
  assertEquals(toolAccessCeiling(tool), 'read-write');
});

Deno.test('a call whose access cannot be picked carries none, and is decided by the strongest', () => {
  const scope = createTestKernelScope();
  scope.tools.register(pickingTool('picks'));
  scope.tools.register(
    pickingTool('throws', () => {
      throw new Error('no access for this one');
    }),
  );
  const picks = scope.tools.get('picks');
  const throws = scope.tools.get('throws');
  if (!picks || !throws) throw new Error('not registered');
  const cases = [
    ['picks a value outside its values', picks, { action: 'odd' }],
    ['input the schema refuses', picks, { action: 'other' }],
    ['of throws', throws, { action: 'read' }],
  ] as const;
  assertEquals(
    cases.map(([label, tool, input]) => [
      label,
      toolAccessForCall(tool, input),
      decidedAccessForCall(tool, input),
    ]),
    cases.map(([label]) => [label, undefined, 'read-write']),
  );
});

Deno.test('a plain access is every call’s access', () => {
  const scope = createTestKernelScope();
  scope.tools.register({ ...pickingTool('plain'), access: 'destructive' } as ToolDefinitionInput);
  const tool = scope.tools.get('plain');
  if (!tool) throw new Error('not registered');
  assertEquals(
    [toolAccessForCall(tool, { action: 'read' }), toolAccessCeiling(tool)],
    ['destructive', 'destructive'],
  );
});

Deno.test('registerTool refuses a per-call access it cannot read', () => {
  const access = (value: unknown) =>
    ({ ...pickingTool('bad'), access: value }) as ToolDefinitionInput;
  const of = () => 'read-only';
  assertEquals(
    [
      registering(access({ values: [], of })),
      registering(access({ values: ['read-only', 'loud'], of })),
      registering(access({ values: ['read-only', 'read-only'], of })),
      registering(access({ values: ['read-only'] })),
      registering({
        type: 'builtin',
        name: 'bad',
        description: 'a builtin',
        category: 'test',
        access: { values: ['read-only'], of },
        loadTier: 'T0',
        permission: 'auto',
        paths: ['*'],
      } as unknown as ToolDefinitionInput),
    ],
    [
      'config: Tool "bad" access values needs at least one access',
      "config: Tool \"bad\" access values takes only 'read-only', 'read-write', 'destructive'",
      'config: Tool "bad" access values names an access twice',
      'config: Tool "bad" access of needs a function from the call\'s input to its access',
      'config: Tool "bad" access picks per call on a \'builtin\' tool, which has no input schema to pick from',
    ],
  );
});
