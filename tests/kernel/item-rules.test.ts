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
  ItemCheckTurn,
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

Deno.test('a whole list that rewords its kept items gives only its refused items, by index', async () => {
  const event = await reply(
    scopeWith('fix'),
    provider([
      {
        summary: 'dim it',
        claims: [
          { claim: 'kept, reworded', source: 'a' },
          { claim: 'bare', source: 'b' },
          { claim: 'another claim', source: 'z' },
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

Deno.test('a refused item split in as many pieces as the list is long is read as a whole list', async () => {
  const event = await reply(
    scopeWith('fix'),
    provider(
      [
        {
          claims: [
            { claim: 'bare, first half', source: 'b' },
            { claim: 'bare, second half', source: 'b' },
          ],
        },
      ],
      [],
      { summary: 'dim it', claims: [{ claim: 'kept', source: 'a' }, { claim: 'bare' }] },
    ),
  );
  // The piece at the refused index is taken; the other piece is not read, and nothing reports it.
  assertEquals(event.structured, {
    summary: 'dim it',
    claims: [
      { claim: 'kept', source: 'a' },
      { claim: 'bare, second half', source: 'b' },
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

const CITED_REPLY = {
  type: 'object',
  properties: {
    claims: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          id: { type: 'string' },
          claim: { type: 'string' },
          source: { type: 'string' },
        },
        required: ['id', 'claim'],
      },
    },
    sentences: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          text: { type: 'string' },
          cites: { type: 'array', items: { type: 'string' } },
        },
        required: ['text', 'cites'],
      },
    },
  },
  required: ['claims', 'sentences'],
};

/** The ids of the claims a sentence may cite: those in the reply that no check has refused. */
function citable(turn: ItemCheckTurn): string[] {
  const claims = (turn.reply as { claims?: { id: string }[] }).claims ?? [];
  return claims
    .filter((_, index) => !turn.refused.some((at) => at.path === 'claims' && at.index === index))
    .map(({ id }) => id);
}

/** A sentence passes when every claim it cites is in the reply and not refused. */
const grounded: ProfileItemRule['check'] = (item, turn) => {
  const missing = (item as { cites: string[] }).cites.filter((id) => !citable(turn).includes(id));
  return missing.length === 0
    ? { isValid: true }
    : { isValid: false, error: `cites ${missing.join(', ')}, which was refused or removed` };
};

/**
 * A scope whose sentences cite its claims. The sentence rule is listed before the claim rule, so a
 * sentence is refused for its claim whatever order the rules run in.
 */
function citedScope(
  claims: ProfileItemRule['onFail'],
  sentences: ProfileItemRule['check'] = grounded,
): KernelScope {
  const scope = createTestKernelScope();
  scope.schemas.register('item_rules_reply', { jsonSchema: CITED_REPLY });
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
        validation: {
          items: {
            sentences: { check: sentences, onFail: 'fix' },
            claims: { check: cited, onFail: claims },
          },
          maxRetries: 1,
        },
      },
    }),
  );
  return scope;
}

const CITED = {
  claims: [
    { id: 'c1', claim: 'kept', source: 'a' },
    { id: 'c2', claim: 'bare' },
  ],
  sentences: [
    { text: 'Kept says so.', cites: ['c1'] },
    { text: 'Bare says so.', cites: ['c2'] },
  ],
};

Deno.test('a sentence that cites a refused claim goes back in the same rewrite, as lines', async () => {
  const seen: ModelRequest[] = [];
  const event = await reply(
    citedScope('fix'),
    provider(
      [
        {
          claims: [{ id: 'c2', claim: 'bare', source: 'b' }],
          sentences: [{ text: 'Bare, now cited, says so.', cites: ['c2'] }],
        },
      ],
      seen,
      CITED,
    ),
  );
  assertEquals(seen.length, 2);
  const asked = String(seen[1]?.history?.at(-1)?.content);
  assertEquals(asked.includes('sentences[0]: {"text":"Bare says so.","cites":["c2"]}'), true);
  assertEquals(asked.includes('claims[0]: {"id":"c2","claim":"bare"}'), true);
  assertEquals(asked.includes('sentences[0]: cites c2, which was refused or removed'), true);
  assertEquals(asked.includes('claims[0]: a claim needs a source'), true);
  assertEquals(asked.includes('```'), false);
  assertEquals(asked.includes('"claim":"kept"'), false);
  assertEquals(event.structured, {
    claims: [
      { id: 'c1', claim: 'kept', source: 'a' },
      { id: 'c2', claim: 'bare', source: 'b' },
    ],
    sentences: [
      { text: 'Kept says so.', cites: ['c1'] },
      { text: 'Bare, now cited, says so.', cites: ['c2'] },
    ],
  });
  assertEquals(event.removed, undefined);
});

Deno.test('a claim refused again after its rewrite takes the sentence that cites it', async () => {
  const event = await reply(
    citedScope('fix'),
    provider(
      [
        {
          claims: [{ id: 'c2', claim: 'still bare' }],
          sentences: [{ text: 'Bare says so again.', cites: ['c2'] }],
        },
      ],
      [],
      CITED,
    ),
  );
  assertEquals(event.structured, {
    claims: [{ id: 'c1', claim: 'kept', source: 'a' }],
    sentences: [{ text: 'Kept says so.', cites: ['c1'] }],
  });
  assertEquals(event.removed, [
    {
      path: 'sentences',
      reason: 'cites c2, which was refused or removed',
      item: { text: 'Bare says so again.', cites: ['c2'] },
    },
    { path: 'claims', reason: 'a claim needs a source', item: { id: 'c2', claim: 'still bare' } },
  ]);
});

Deno.test('a removed claim takes the sentence that cites it, by a check that reads only the reply', async () => {
  const inReply: ProfileItemRule['check'] = (item, turn) => {
    const ids = ((turn.reply as { claims: { id: string }[] }).claims ?? []).map(({ id }) => id);
    return (item as { cites: string[] }).cites.every((id) => ids.includes(id))
      ? { isValid: true }
      : { isValid: false, error: 'cites a claim that is gone' };
  };
  const seen: ModelRequest[] = [];
  const event = await reply(citedScope('drop', inReply), provider([], seen, CITED));
  assertEquals(seen.length, 1);
  assertEquals(event.structured, {
    claims: [{ id: 'c1', claim: 'kept', source: 'a' }],
    sentences: [{ text: 'Kept says so.', cites: ['c1'] }],
  });
  assertEquals(event.removed, [
    { path: 'claims', reason: 'a claim needs a source', item: { id: 'c2', claim: 'bare' } },
    {
      path: 'sentences',
      reason: 'cites a claim that is gone',
      item: { text: 'Bare says so.', cites: ['c2'] },
    },
  ]);
});

const KEYED_CLAIM = {
  type: 'object',
  properties: { id: { type: 'string' }, claim: { type: 'string' }, source: { type: 'string' } },
  required: ['id', 'claim'],
};
const KEYED_REPLY = {
  type: 'object',
  properties: { claims: { type: 'array', items: KEYED_CLAIM } },
  required: ['claims'],
};

const byId = (item: unknown) => (item as { id: string }).id;

/** A scope whose `claims` items must be cited, each told apart by `key`, by default its `id`. */
function keyedScope(key: (item: unknown) => string | number = byId): KernelScope {
  const scope = createTestKernelScope();
  scope.schemas.register('item_rules_reply', { jsonSchema: KEYED_REPLY });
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
        validation: {
          items: {
            claims: { check: cited, onFail: 'fix', key },
          },
          maxRetries: 1,
        },
      },
    }),
  );
  return scope;
}

const KEYED = {
  claims: [
    { id: 'c1', claim: 'one', source: 'a' },
    { id: 'c2', claim: 'two' },
    { id: 'c3', claim: 'three', source: 'c' },
    { id: 'c4', claim: 'four' },
  ],
};

async function keyedReply(rewrite: unknown): Promise<TurnEventOf<'structured'>> {
  return await reply(keyedScope(), provider([rewrite], [], KEYED));
}

Deno.test('by key, a whole list with its fixes first puts each fix in its own place', async () => {
  const event = await keyedReply({
    claims: [
      { id: 'c2', claim: 'two', source: 'b' },
      { id: 'c4', claim: 'four', source: 'd' },
      { id: 'c1', claim: 'one, retyped', source: 'a' },
      { id: 'c3', claim: 'three, retyped', source: 'c' },
    ],
  });
  assertEquals(event.structured, {
    claims: [
      { id: 'c1', claim: 'one', source: 'a' },
      { id: 'c2', claim: 'two', source: 'b' },
      { id: 'c3', claim: 'three', source: 'c' },
      { id: 'c4', claim: 'four', source: 'd' },
    ],
  });
  assertEquals(event.removed, undefined);
});

Deno.test('by key, a whole list of another length is read item by item', async () => {
  const event = await keyedReply({
    claims: [
      { id: 'c4', claim: 'four', source: 'd' },
      { id: 'c1', claim: 'one, retyped', source: 'a' },
      { id: 'c2', claim: 'two', source: 'b' },
    ],
  });
  assertEquals(event.structured, {
    claims: [
      { id: 'c1', claim: 'one', source: 'a' },
      { id: 'c2', claim: 'two', source: 'b' },
      { id: 'c3', claim: 'three', source: 'c' },
      { id: 'c4', claim: 'four', source: 'd' },
    ],
  });
});

Deno.test('by key, an item with a new key is added at the end and checked', async () => {
  const event = await keyedReply({
    claims: [
      { id: 'c2', claim: 'two', source: 'b' },
      { id: 'c4', claim: 'four', source: 'd' },
      { id: 'c5', claim: 'five, which two needs', source: 'e' },
      { id: 'c6', claim: 'six, uncited' },
    ],
  });
  assertEquals(event.structured, {
    claims: [
      { id: 'c1', claim: 'one', source: 'a' },
      { id: 'c2', claim: 'two', source: 'b' },
      { id: 'c3', claim: 'three', source: 'c' },
      { id: 'c4', claim: 'four', source: 'd' },
      { id: 'c5', claim: 'five, which two needs', source: 'e' },
    ],
  });
  assertEquals(event.removed, [
    { path: 'claims', reason: 'a claim needs a source', item: { id: 'c6', claim: 'six, uncited' } },
  ]);
});

Deno.test('by key, a refused item with no rewrite of its key is removed as unreadable', async () => {
  const event = await keyedReply({ claims: [{ id: 'c2', claim: 'two', source: 'b' }] });
  assertEquals(event.structured, {
    claims: [
      { id: 'c1', claim: 'one', source: 'a' },
      { id: 'c2', claim: 'two', source: 'b' },
      { id: 'c3', claim: 'three', source: 'c' },
    ],
  });
  assertEquals(event.removed, [
    {
      path: 'claims',
      reason: 'a claim needs a source',
      item: { id: 'c4', claim: 'four' },
      cause: { kind: 'rewrite_unreadable', message: labelText('repair.rewrite_unreadable') },
    },
  ]);
});

Deno.test('by key, a key that throws is reported and its refused item is removed as unreadable', async () => {
  const events: TurnEvent[] = [];
  const key = (item: unknown) => {
    if (byId(item) === 'c4') throw new Error('no key for c4');
    return byId(item);
  };
  for await (const event of runScopedTurn(
    keyedScope(key),
    { profile: 'item_rules', input: { text: 'Help' } },
    provider(
      [
        {
          claims: [
            { id: 'c2', claim: 'two', source: 'b' },
            { id: 'c4', claim: 'four', source: 'd' },
          ],
        },
      ],
      [],
      KEYED,
    ),
  )) {
    events.push(event);
  }
  const failed = events.filter((e): e is TurnEventOf<'hook_failed'> => e.type === 'hook_failed');
  assertEquals(failed.length > 0, true);
  assertEquals(
    failed.every((e) => e.hook === 'outputs.validation'),
    true,
  );
  const event = events.find((e): e is TurnEventOf<'structured'> => e.type === 'structured');
  assertEquals(event?.structured, {
    claims: [
      { id: 'c1', claim: 'one', source: 'a' },
      { id: 'c2', claim: 'two', source: 'b' },
      { id: 'c3', claim: 'three', source: 'c' },
    ],
  });
  assertEquals(event?.removed?.[0]?.cause?.kind, 'rewrite_unreadable');
});

Deno.test('by key, a key two items of the list share names neither', async () => {
  const shared = {
    claims: [
      { id: 'c1', claim: 'one', source: 'a' },
      { id: 'c2', claim: 'two' },
      { id: 'c2', claim: 'three', source: 'c' },
    ],
  };
  const event = await reply(
    keyedScope(),
    provider([{ claims: [{ id: 'c2', claim: 'two', source: 'b' }] }], [], shared),
  );
  assertEquals(event.structured, {
    claims: [
      { id: 'c1', claim: 'one', source: 'a' },
      { id: 'c2', claim: 'three', source: 'c' },
    ],
  });
  assertEquals(event.removed?.[0]?.cause?.kind, 'rewrite_unreadable');
});
