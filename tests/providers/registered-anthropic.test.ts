import { assertEquals } from '@std/assert';
import {
  anthropicProvider,
  createKernelScope,
  defineProfile,
  type TurnRequest,
  z,
} from '../../mod.ts';
import { appendAssistantEventsToHistory } from '../../src/interface/mod.ts';

const TOOLS_REPLY = await Deno.readTextFile(
  new URL('./anthropic/fixtures/stream-tools.sse', import.meta.url),
);
const TEXT_REPLY = await Deno.readTextFile(
  new URL('./anthropic/fixtures/stream-text.sse', import.meta.url),
);

type Block = Record<string, unknown>;
interface Body {
  messages: { role: string; content: Block[] }[];
  tools?: Block[];
  tool_choice?: Block;
}

/** A profile with one tool, and each body it sends; replies are the recorded ones, in turn. */
function setup(atStepLimit?: 'answer') {
  const scope = createKernelScope();
  const provider = scope.providers.register(anthropicProvider, { keySlot: 'anthropic' });
  scope.tools.register({
    type: 'function',
    name: 'weather',
    description: 'The weather in a city.',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.looseObject({}),
    output: z.strictObject({ result: z.string() }),
    handler: () => ({ result: '18 degrees' }),
  });
  scope.profiles.register(
    defineProfile({
      id: 'worker',
      type: 'text',
      identity: { handle: 'Worker', system: 'Be brief.' },
      models: { main: provider.model('anthropicMessages', 'claude-sonnet-5-6') },
      inputs: { text: true },
      tools: { allow: ['weather'] },
      maxSteps: 2,
      ...(atStepLimit ? { turnBehaviour: { atStepLimit } } : {}),
    }),
  );
  const bodies: Body[] = [];
  const send: typeof fetch = (_input, init) => {
    bodies.push(JSON.parse(String(init?.body)));
    return Promise.resolve(
      new Response(bodies.length === 1 ? TOOLS_REPLY : TEXT_REPLY, {
        headers: { 'content-type': 'text/event-stream' },
      }),
    );
  };
  const run = (more: Partial<TurnRequest> = {}) =>
    Array.fromAsync(
      scope.runTurn(
        { profile: 'worker', input: { text: 'Weather?' }, ...more },
        { fetch: send, vault: { anthropic: 'fixture-key' } },
      ),
    );
  return { bodies, run };
}

for (const atStepLimit of [undefined, 'answer'] as const) {
  Deno.test(`a Claude turn sends its thinking and wire ids back after a tool, atStepLimit ${atStepLimit}`, async () => {
    const { bodies, run } = setup(atStepLimit);
    const events = await run();
    assertEquals(bodies.length, 2, JSON.stringify(events.slice(-2)));
    const [asked, called, answered] = bodies[1]?.messages ?? [];
    assertEquals(asked, bodies[0]?.messages[0]);
    assertEquals(
      called?.content.map((block) => block.type),
      ['thinking', 'tool_use'],
    );
    assertEquals(answered?.content[0]?.tool_use_id, called?.content[1]?.id);
    assertEquals(bodies[1]?.tools, bodies[0]?.tools);
    assertEquals(bodies[1]?.tool_choice, atStepLimit ? { type: 'none' } : undefined);
    assertEquals(
      events.some((event) => event.type === 'provider_warning'),
      false,
    );
  });
}

Deno.test('a later Claude turn keeps the thinking of the turn before, from the host’s own history', async () => {
  const { bodies, run } = setup();
  const events = await run();
  const done = events.findLast((event) => event.type === 'done');
  const history = appendAssistantEventsToHistory([{ role: 'user', content: 'Weather?' }], events);
  await run({
    input: { text: 'And tomorrow?', history },
    providerState: done?.type === 'done' ? done.providerState : undefined,
  });
  const [before, after] = bodies.slice(1).map((body) => body.messages);
  assertEquals(after?.slice(0, 3), before);
  assertEquals(
    after?.[3]?.content.map((block) => block.type),
    ['thinking', 'text'],
  );
});
