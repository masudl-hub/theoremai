import '../fixtures/test-host.ts';
import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { toolCallsOf } from '../../src/interface/tool-calls.ts';
import { registerProfile, registerTool } from '../../src/kernel/default-scope.ts';
import { assertEquals, assertThrows } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { callActionKind, type ToolActionKindRule } from '../../src/kernel/tools/action-kind.ts';
import { toolEventsOf } from '../fixtures/events.ts';
import { invokeRegisteredTool } from '../fixtures/test-tools.ts';

const RULE: ToolActionKindRule = {
  cases: [
    { when: 'action is erase', kind: 'delete' },
    { when: 'action is list', kind: 'read' },
  ],
  otherwise: 'write',
};

const tool = (name: string, actionKind?: ToolActionKindRule) => ({
  type: 'function' as const,
  name,
  description: 'Keeps notes',
  category: 'test',
  access: 'read-write' as const,
  paths: ['*'],
  loadTier: 'T0' as const,
  permission: 'always_confirm' as const,
  ...(actionKind ? { actionKind } : {}),
  input: z.object({ action: z.enum(['save', 'list', 'erase']) }),
  output: z.object({ ok: z.boolean() }),
  handler: () => Promise.resolve({ ok: true }),
});

Deno.test('a call takes the first case its input holds, else the other kind', () => {
  assertEquals(
    ['erase', 'list', 'save'].map((action) => callActionKind(RULE, { action })),
    ['delete', 'read', 'write'],
  );
  assertEquals(callActionKind('read', {}), 'read');
  assertEquals(callActionKind(undefined, {}), undefined);
});

Deno.test('a case on a list holds when any of its items does', () => {
  const rule: ToolActionKindRule = {
    cases: [{ in: 'steps', when: 'action is remove', kind: 'delete' }],
    otherwise: 'write',
  };
  assertEquals(
    [
      { steps: [{ action: 'save' }, { action: 'remove' }] },
      { steps: [{ action: 'save' }] },
      {},
    ].map((input) => callActionKind(rule, input)),
    ['delete', 'write', 'write'],
  );
});

Deno.test('a condition the input can never hold is refused at registration', () => {
  assertThrows(
    () =>
      registerTool(
        tool('kind_list_refused', {
          cases: [{ in: 'action', when: 'x is y', kind: 'delete' }],
          otherwise: 'write',
        }),
      ),
    TheoremError,
    'actionKind',
  );
  for (const when of ['verb is erase', 'action is drop', 'erase it']) {
    assertThrows(
      () =>
        registerTool(
          tool('kind_refused', { cases: [{ when, kind: 'delete' }], otherwise: 'write' }),
        ),
      TheoremError,
      'actionKind',
    );
  }
});

Deno.test("a call's first event, its gate and its saved call carry what it does", async () => {
  registerTool(tool('kind_notes', RULE));
  registerTool(tool('kind_none'));
  registerProfile(
    defineProfile({
      type: 'host',
      id: 'action_kind_host',
      tools: { allow: ['kind_notes', 'kind_none'] },
      observability: { writeTo: false },
    }),
  );
  const run = (name: string) =>
    invokeRegisteredTool({ profile: 'action_kind_host', name, input: { action: 'erase' } });

  const events = await run('kind_notes');
  assertEquals(toolEventsOf(events, 'gate')[0]?.gate.actionKind, 'delete');
  assertEquals(toolCallsOf(events)[0]?.actionKind, 'delete');

  const bare = await run('kind_none');
  assertEquals(toolEventsOf(bare, 'gate')[0]?.gate.actionKind, undefined);
  assertEquals(toolCallsOf(bare)[0]?.actionKind, undefined);
});
