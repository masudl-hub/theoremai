import { createTestKernelScope } from '../fixtures/provider-scope.ts';
import { runScopedTurn } from '../fixtures/registered-runner.ts';
import '../fixtures/test-host.ts';
import { assertThrows } from '@std/assert';
import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { labelText } from '../../src/guardrails/labels.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { KernelScope } from '../../src/kernel/scope.ts';
import type {
  ModelRequest,
  ProfileItemRule,
  TurnEvent,
  TurnEventOf,
  TurnModel,
} from '../../src/kernel/types.ts';
import { geminiModels } from '../fixtures/models.ts';

const CLAIM = {
  type: 'object',
  properties: { claim: { type: 'string' }, source: { type: 'string' } },
  required: ['claim'],
};
const REPLY = {
  type: 'object',
  properties: { summary: { type: 'string' }, claims: { type: 'array', items: CLAIM } },
  required: ['summary', 'claims'],
};

const cited: ProfileItemRule['check'] = (item) =>
  typeof item === 'object' && item !== null && 'source' in item
    ? { isValid: true }
    : { isValid: false, error: 'a claim needs a source' };

/** A scope with one profile whose `claims` items must be cited. */
function scopeWith(
  onFail: ProfileItemRule['onFail'],
  maxRetries = 1,
  labels?: Record<string, string>,
): KernelScope {
  const scope = createTestKernelScope();
  scope.schemas.register('item_rules_reply', { jsonSchema: REPLY });
  scope.profiles.register(
    defineProfile({
      type: 'text',
      id: 'item_rules',
      identity: { handle: 'item rules' },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 2,
      tools: { allow: [] },
      inputs: { text: true },
      outputs: {
        structured: 'item_rules_reply',
        validation: { items: { claims: { check: cited, onFail } }, maxRetries },
      },
      ...(labels ? { labels } : {}),
    }),
  );
  return scope;
}

const FIRST = {
  summary: 'dim it',
  claims: [{ claim: 'kept', source: 'a' }, { claim: 'bare' }, { claim: 'last', source: 'c' }],
};

/** Answers the first call with `first` and each later call with the next of `rewrites`. */
function provider(
  rewrites: unknown[],
  seen: ModelRequest[] = [],
  first: unknown = FIRST,
): TurnModel {
  return {
    async *complete(req) {
      await Promise.resolve();
      seen.push(req);
      const reply = seen.length === 1 ? first : rewrites[seen.length - 2];
      yield { type: 'text', text: JSON.stringify(reply) };
      yield { type: 'structured', structured: reply };
    },
  };
}

async function reply(scope: KernelScope, model: TurnModel): Promise<TurnEventOf<'structured'>> {
  const events: TurnEvent[] = [];
  for await (const event of runScopedTurn(
    scope,
    { profile: 'item_rules', input: { text: 'Help' } },
    model,
  )) {
    events.push(event);
  }
  const structured = events.filter((e): e is TurnEventOf<'structured'> => e.type === 'structured');
  assertEquals(structured.length, 1);
  return structured[0] as TurnEventOf<'structured'>;
}

Deno.test('drop removes a refused item, keeps the rest and makes no second call', async () => {
  const seen: ModelRequest[] = [];
  const event = await reply(scopeWith('drop'), provider([], seen));
  assertEquals(seen.length, 1);
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'last', source: 'c' },
    ],
  });
  assertEquals(event.removed, [
    { path: 'claims', reason: 'a claim needs a source', item: { claim: 'bare' } },
  ]);
});

Deno.test('fix asks for the refused item alone and puts its rewrite back in place', async () => {
  const seen: ModelRequest[] = [];
  const event = await reply(
    scopeWith('fix'),
    provider([{ claims: [{ claim: 'bare', source: 'b' }] }], seen),
  );
  assertEquals(seen.length, 2);
  // The rewrite keeps the reply's schema, and reads only the refused item.
  assertEquals(seen[0]?.structured?.jsonSchema, REPLY);
  assertEquals(JSON.stringify(seen[1]?.structured), JSON.stringify(seen[0]?.structured));
  const asked = String(seen[1]?.history?.at(-1)?.content);
  assertEquals(asked.includes('"claim":"bare"'), true);
  assertEquals(asked.includes('"claim":"kept"'), false);
  assertEquals(asked.includes('claims[0]: a claim needs a source'), true);
  assertEquals(asked.includes(labelText('repair.items_instructions')), true);
  assertEquals(asked.includes(labelText('repair.prompt_instructions')), false);
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'bare', source: 'b' },
      { claim: 'last', source: 'c' },
    ],
  });
  assertEquals(event.removed, undefined);
});

Deno.test('a whole reply as the rewrite gives only its refused items, by index', async () => {
  const event = await reply(
    scopeWith('fix'),
    provider([
      {
        summary: 'changed',
        claims: [
          { source: 'a', claim: 'kept' },
          { claim: 'bare', source: 'b' },
          { claim: 'last', source: 'c' },
        ],
      },
    ]),
  );
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'bare', source: 'b' },
      { claim: 'last', source: 'c' },
    ],
  });
  assertEquals(event.removed, undefined);
});

Deno.test('the refused items beside other fields are read by position', async () => {
  const event = await reply(
    scopeWith('fix'),
    provider([{ summary: 'changed', claims: [{ claim: 'bare', source: 'b' }] }]),
  );
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'bare', source: 'b' },
      { claim: 'last', source: 'c' },
    ],
  });
});

const NEITHER_SHAPE = {
  'a whole list that changed a kept item': [
    { claim: 'changed', source: 'z' },
    { claim: 'bare', source: 'b' },
    { claim: 'last', source: 'c' },
  ],
  'a whole list reordered': [
    { claim: 'bare', source: 'b' },
    { claim: 'kept', source: 'a' },
    { claim: 'last', source: 'c' },
  ],
  'a kept item where the refused one was asked for': [{ source: 'a', claim: 'kept' }],
  'a list of another length': [
    { claim: 'kept', source: 'a' },
    { claim: 'last', source: 'c' },
  ],
  'a whole list that changed every kept item': [
    { claim: 'kept, reworded', source: 'a' },
    { claim: 'bare', source: 'b' },
    { claim: 'last, reworded', source: 'c' },
  ],
};

for (const [name, claims] of Object.entries(NEITHER_SHAPE)) {
  Deno.test(`${name} gives no rewrite`, async () => {
    const event = await reply(scopeWith('fix'), provider([{ summary: 'dim it', claims }]));
    assertEquals(event.structured, {
      summary: 'dim it',
      claims: [
        { claim: 'kept', source: 'a' },
        { claim: 'last', source: 'c' },
      ],
    });
    assertEquals(event.removed, [
      {
        path: 'claims',
        reason: 'a claim needs a source',
        item: { claim: 'bare' },
        cause: { kind: 'rewrite_unreadable', message: labelText('repair.rewrite_unreadable') },
      },
    ]);
  });
}

Deno.test('a refused item split in two puts both pieces in its place, each checked again', async () => {
  const event = await reply(
    scopeWith('fix'),
    provider([
      {
        summary: 'dim it',
        claims: [{ claim: 'bare, first half', source: 'b' }, { claim: 'bare, second half' }],
      },
    ]),
  );
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'bare, first half', source: 'b' },
      { claim: 'last', source: 'c' },
    ],
  });
  assertEquals(event.removed, [
    { path: 'claims', reason: 'a claim needs a source', item: { claim: 'bare, second half' } },
  ]);
});

const TWO_BARE = {
  summary: 'dim it',
  claims: [
    { claim: 'one' },
    { claim: 'kept', source: 'a' },
    { claim: 'two' },
    { claim: 'last', source: 'c' },
  ],
};

Deno.test('the refused items fill their places in order, and a split adds after the last', async () => {
  const event = await reply(
    scopeWith('fix'),
    provider(
      [
        {
          claims: [
            { claim: 'one', source: 'x' },
            { claim: 'two', source: 'y' },
            { claim: 'two, more', source: 'z' },
          ],
        },
      ],
      [],
      TWO_BARE,
    ),
  );
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'one', source: 'x' },
      { claim: 'kept', source: 'a' },
      { claim: 'two', source: 'y' },
      { claim: 'two, more', source: 'z' },
      { claim: 'last', source: 'c' },
    ],
  });
  assertEquals(event.removed, undefined);
});

Deno.test('fewer rewrites than refused items give no rewrite', async () => {
  const event = await reply(
    scopeWith('fix'),
    provider([{ claims: [{ claim: 'one and two', source: 'x' }] }], [], TWO_BARE),
  );
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'last', source: 'c' },
    ],
  });
  assertEquals(
    event.removed?.map(({ item, cause }) => [item, cause?.kind]),
    [
      [{ claim: 'one' }, 'rewrite_unreadable'],
      [{ claim: 'two' }, 'rewrite_unreadable'],
    ],
  );
});

Deno.test("the rewrite's guidance is the profile's own line when it sets one", async () => {
  const seen: ModelRequest[] = [];
  await reply(
    scopeWith('fix', 1, { 'repair.items_guidance': 'Cite these or leave them out.' }),
    provider([{ claims: [{ claim: 'bare', source: 'b' }] }], seen),
  );
  const asked = String(seen[1]?.history?.at(-1)?.content);
  assertEquals(asked.includes('Cite these or leave them out.'), true);
  assertEquals(asked.includes(labelText('repair.items_guidance')), false);
});

Deno.test('an item refused again after its one rewrite is removed', async () => {
  const seen: ModelRequest[] = [];
  const event = await reply(
    scopeWith('fix', 3),
    provider([{ claims: [{ claim: 'still bare' }] }], seen),
  );
  assertEquals(seen.length, 2);
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'last', source: 'c' },
    ],
  });
  assertEquals(event.removed, [
    { path: 'claims', reason: 'a claim needs a source', item: { claim: 'still bare' } },
  ]);
});

Deno.test('fix with no retries left removes the item', async () => {
  const seen: ModelRequest[] = [];
  const event = await reply(scopeWith('fix', 0), provider([], seen));
  assertEquals(seen.length, 1);
  assertEquals(event.removed?.length, 1);
});

Deno.test('an item rule on a path that is not a list is refused at registration', () => {
  const scope = createTestKernelScope();
  scope.schemas.register('item_rules_reply', { jsonSchema: REPLY });
  assertThrows(
    () =>
      scope.profiles.register(
        defineProfile({
          type: 'text',
          id: 'item_rules',
          identity: { handle: 'item rules' },
          ...geminiModels('gemini35FlashLite'),
          maxSteps: 2,
          tools: { allow: [] },
          inputs: { text: true },
          outputs: {
            structured: 'item_rules_reply',
            validation: { items: { summary: { check: cited, onFail: 'drop' } } },
          },
        }),
      ),
    TheoremError,
    'outputs.validation.items has summary',
  );
});

Deno.test('an agent tool returns what the called agent removed', async () => {
  const scope = scopeWith('drop');
  scope.tools.register({
    type: 'agent',
    name: 'ask',
    description: 'Ask.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    profile: 'item_rules',
  });
  scope.profiles.register(
    defineProfile({
      type: 'text',
      id: 'item_rules_caller',
      identity: { handle: 'caller', system: 'CALLER' },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['ask'] },
      inputs: { text: true },
    }),
  );
  let callerStep = 0;
  const model: TurnModel = {
    async *complete(req) {
      await Promise.resolve();
      if (!req.system.includes('CALLER')) {
        yield { type: 'structured', structured: FIRST };
        return;
      }
      callerStep += 1;
      if (callerStep === 1) {
        yield { type: 'tool', tool: { name: 'ask', arguments: { text: 'q' }, callId: 'c1' } };
        return;
      }
      yield { type: 'text', text: 'Done.' };
    },
  };
  const events: TurnEvent[] = [];
  for await (const event of runScopedTurn(
    scope,
    { profile: 'item_rules_caller', input: { text: 'Help' } },
    model,
  )) {
    events.push(event);
  }
  const complete = events.flatMap((e) =>
    e.type === 'tool' && 'phase' in e.tool && e.tool.phase === 'complete' ? [e.tool.output] : [],
  );
  assertEquals(complete, [
    {
      structured: {
        summary: 'dim it',
        claims: [
          { claim: 'kept', source: 'a' },
          { claim: 'last', source: 'c' },
        ],
      },
      removed: [{ path: 'claims', reason: 'a claim needs a source', item: { claim: 'bare' } }],
    },
  ]);
});

Deno.test('a check reads what the tools of the turn returned', async () => {
  const scope = createTestKernelScope();
  scope.schemas.register('item_rules_reply', { jsonSchema: REPLY });
  scope.tools.register({
    type: 'function',
    name: 'read',
    description: 'Read.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({ page: z.string() }),
    output: z.object({ page: z.string() }),
    handler: ({ page }) => ({ page }),
  });
  const turns: unknown[] = [];
  scope.profiles.register(
    defineProfile({
      type: 'text',
      id: 'item_rules',
      identity: { handle: 'item rules' },
      ...geminiModels('gemini35FlashLite'),
      maxSteps: 3,
      tools: { allow: ['read'] },
      inputs: { text: true },
      outputs: {
        structured: 'item_rules_reply',
        validation: {
          items: {
            claims: {
              check: (item, turn) => {
                turns.push(turn.toolResults);
                const read = JSON.stringify(turn.toolResults);
                return typeof item === 'object' &&
                  item !== null &&
                  'source' in item &&
                  read.includes(`"page":"${item.source}"`)
                  ? { isValid: true }
                  : { isValid: false, error: 'not a page that was read' };
              },
              onFail: 'drop',
            },
          },
        },
      },
    }),
  );
  let step = 0;
  const model: TurnModel = {
    async *complete() {
      await Promise.resolve();
      step += 1;
      if (step === 1) {
        yield { type: 'tool', tool: { name: 'read', arguments: { page: 'a' }, callId: 'c1' } };
        return;
      }
      yield { type: 'structured', structured: FIRST };
    },
  };
  const event = await reply(scope, model);
  assertEquals(turns[0], [{ tool: 'read', output: { page: 'a' } }]);
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [{ claim: 'kept', source: 'a' }],
  });
  assertEquals(
    event.removed?.map(({ item }) => item),
    [{ claim: 'bare' }, { claim: 'last', source: 'c' }],
  );
});
