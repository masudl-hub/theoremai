#!/usr/bin/env -S deno run --allow-net --allow-sys --allow-env --allow-read

import {
  anthropicMessages,
  anthropicProvider,
  type CompactHistoryRequest,
  compactedTurn,
  createKernelScope,
  defineProfile,
  type ProviderCheckpoint,
  type TurnEvent,
  type TurnHistoryMessage,
  type TurnRequest,
  z,
} from '../mod.ts';
import { appendAssistantEventsToHistory, appendUserDraftToHistory } from '../src/interface/mod.ts';
import { ANTHROPIC_ENV, hostAnthropicKey, loadHostEnv } from './host-env.ts';

/** The cheapest Claude model that writes its own summaries. */
const API_ID = 'claude-haiku-5-5';

loadHostEnv();
const apiKey = hostAnthropicKey();
if (!apiKey) {
  console.error(
    `Error: ${ANTHROPIC_ENV} unset. This script reads it; Theorem itself never reads env.`,
  );
  Deno.exit(1);
}

const scope = createKernelScope();
const provider = scope.providers.register(anthropicProvider, { keySlot: 'anthropic' });
scope.tools.register({
  type: 'function',
  name: 'depot_stock',
  description: 'How many crates of one item a depot holds.',
  category: 'verify',
  access: 'read-only',
  paths: ['*'],
  loadTier: 'T0',
  permission: 'auto',
  input: z.strictObject({ depot: z.string(), item: z.string() }),
  output: z.strictObject({ crates: z.number() }),
  handler: ({ depot }) => ({ crates: depot.toLowerCase().includes('north') ? 417 : 268 }),
});
scope.profiles.register(
  defineProfile({
    id: 'verify-anthropic',
    type: 'text',
    identity: {
      handle: 'Clerk',
      system: 'You are a depot clerk. Work it out, then answer briefly.',
    },
    models: {
      main: {
        ...provider.model(anthropicMessages, API_ID, { maxOutputTokens: 4096 }),
        efforts: { high: 'high' },
        defaultEffort: 'high',
        compaction: {
          timing: 'after',
          writer: 'provider',
          previousExchanges: 0,
          maxTokens: 100_000,
          compactAt: 0.5,
          trigger: () => true,
        },
      },
    },
    inputs: { text: true },
    tools: { allow: ['depot_stock'] },
    maxSteps: 4,
  }),
);

/** What each request sent, to count the thinking that went back. */
const bodies: string[] = [];
const host = {
  vault: { anthropic: apiKey },
  fetch: (input: string | URL | Request, init?: RequestInit) => {
    bodies.push(String(init?.body ?? ''));
    return fetch(input, init);
  },
};
const signal = AbortSignal.timeout(180_000);
let history: TurnHistoryMessage[] = [];
let providerState: ProviderCheckpoint | undefined;
let tokens = 0;
let usd = 0;

function check(ok: unknown, what: string): asserts ok {
  if (!ok) throw new Error(`Failed: ${what}`);
  console.log(`ok: ${what}`);
}

function thinkingSent(): number {
  return (bodies.at(-1)?.match(/"type":"thinking","/g) ?? []).length;
}

/** One turn that must complete. Its history and checkpoint are kept for the next one. */
async function say(text: string, system?: string) {
  const turn: TurnRequest = {
    profile: 'verify-anthropic',
    input: { text, history },
    providerState,
    signal,
    ...(system ? { system } : {}),
  };
  const events: TurnEvent[] = [];
  for await (const event of scope.runTurn(turn, host)) {
    if (event.type === 'error') throw new Error(event.errorInternal ?? event.errorKind);
    events.push(event);
  }
  const done = events.findLast((event) => event.type === 'done');
  if (done?.type !== 'done' || done.stop.kind !== 'completed')
    throw new Error(`'${text}' did not complete`);
  tokens += done.tokens?.total ?? 0;
  usd += done.tokens?.cost?.usd ?? 0;
  history = appendAssistantEventsToHistory(appendUserDraftToHistory(history, { text }), events);
  providerState = done.providerState;
  const warnings = events.flatMap((event) =>
    event.type === 'provider_warning' ? [event.warning.reason] : [],
  );
  const called = events.some((event) => event.type === 'tool');
  return { turn, done, warnings, called };
}

try {
  const first = await say(
    'Use the tool: how many crates of nails do the north and south depots hold together?',
  );
  check(first.called, 'Claude called the tool and answered');

  const second = await say(
    'Lorries take 37 or 23 crates. Which mix carries exactly all of them with the fewest lorries?',
  );
  check(second.warnings.length === 0, 'the second turn kept its thinking');

  const due = second.done.compaction;
  check(due, 'a compaction is due');
  const request: CompactHistoryRequest = {
    ...compactedTurn(second.turn),
    profile: 'verify-anthropic',
    history: due.history,
    following: history.slice(due.history.length),
    tokens: due.tokens,
    providerState,
    signal,
  };
  const compacted = await scope.compactHistory(request, host);
  check(
    compacted?.providerState && !compacted.providerFailure && !compacted.providerWarning,
    'Claude wrote the summary, and no thinking was lost',
  );
  tokens += compacted.tokens?.total ?? 0;
  usd += compacted.tokens?.cost?.usd ?? 0;
  history = compacted.history;
  providerState = compacted.providerState;

  const third = await say('And which is the next best mix?');
  check(third.warnings.length === 0, 'a turn went on from the summary');
  check(bodies.at(-1)?.includes('"type":"compaction"'), 'the signed summary went back');
  check(thinkingSent() > 0, 'and so did the thinking after it');

  const fourth = await say(
    'Thanks. How many crates was it?',
    'You are a depot clerk. Answer in French.',
  );
  check(fourth.warnings.join() === 'prompt_changed', 'a new system text warned of lost thinking');
  check(thinkingSent() === 0, 'and none of it was sent');
  check(bodies.at(-1)?.includes('"type":"compaction"'), 'while the summary still went back');

  console.log(
    JSON.stringify({ apiId: API_ID, passed: true, requests: bodies.length, tokens, usd }),
  );
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Claude verification failed');
  Deno.exitCode = 1;
}
