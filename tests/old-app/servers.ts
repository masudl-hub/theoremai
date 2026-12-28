/**
 * The hosts of the tests, on the server code as it is now: a chat, a host profile, a decision and an
 * embedding. No test reaches a provider.
 *
 * @module
 */

import { defaultKernelScope, type ModelEvent, registerTool, z } from '../../mod.ts';
import {
  createMemoryConversationStore,
  createMemoryNotifier,
  createMemoryReplyFeed,
  createTheoremDecisionHandler,
  createTheoremEmbeddingHandler,
  createTheoremHandler,
  createTheoremHostHandler,
} from '../../web/src/server/mod.ts';
import { registerFixtureProviders } from '../fixtures/provider-scope.ts';
import { FIXTURE_VAULT, fixtureHostOptions } from '../fixtures/registered-runner.ts';
import { TEST_OPERATION_RETENTION_MS } from '../fixtures/retention.ts';
import type { Host } from './old-app.ts';

export type Handler = (request: Request) => Promise<Response>;

registerFixtureProviders(defaultKernelScope);
for (const [name, permission] of [
  ['old_app_look', 'auto'],
  ['old_app_delete', 'always_confirm'],
] as const) {
  registerTool({
    type: 'function',
    name,
    description: 'Looks up a plant, or deletes it.',
    category: 'test',
    access: permission === 'auto' ? 'read-only' : 'destructive',
    paths: ['*'],
    loadTier: 'T0',
    permission,
    input: z.object({ q: z.string() }),
    output: z.object({ found: z.string() }),
    handler: ({ q }) => ({ found: q }),
  });
}

/** What the model says to a message: it calls the tool the message names, or answers in words. */
async function* said(message: string, answered: boolean): AsyncGenerator<ModelEvent> {
  const name = ['old_app_look', 'old_app_delete'].find((tool) => message.includes(tool));
  if (message.includes('fail')) throw new Error('the model is down');
  if (name && !answered) {
    yield { type: 'tool', tool: { name, callId: 'call_1', arguments: { q: 'fern' } } };
    return;
  }
  yield { type: 'thought', text: 'A plant.' };
  yield { type: 'text', text: 'Water it.' };
  yield { type: 'tokens', tokens: { input: 3, output: 2, total: 5 } };
  yield { type: 'done', stop: { kind: 'completed' } };
}

const decision = (): Handler =>
  createTheoremDecisionHandler({
    profile: {
      type: 'decision',
      id: 'old-app-decision',
      identity: { handle: 'triage' },
      models: { jev: { protocol: 'systemOne', provider: 'typesafe', apiId: 'jev-latest' } },
      inputs: { state: 'json' },
      decision: { contract: 'test.v1' },
    },
    questions: {
      next: { type: 'choice', instructions: 'What next?', criteria: { ask: 'Ask.', act: 'Act.' } },
    },
    vault: { slot_a: 'k' },
    fetch: () =>
      Promise.resolve(
        Response.json({
          model: 'jev-1',
          answers: {
            next: {
              type: 'choice',
              choice: 'ask',
              confidence: 0.9,
              probabilities: { ask: 0.9, act: 0.1 },
            },
          },
          usage: { input_tokens: 10, output_tokens: 5 },
        }),
      ),
  });

const embedding = (): Handler =>
  createTheoremEmbeddingHandler({
    profile: {
      type: 'embedding',
      id: 'old-app-embedding',
      identity: { handle: 'search' },
      inputs: { text: true },
      allowModelSelect: true,
      models: {
        m: { protocol: 'geminiEmbeddings', provider: 'gemini', apiId: 'gemini-embedding-2' },
      },
    },
    vault: FIXTURE_VAULT,
    fetch: (_url, init) => {
      const { requests } = JSON.parse(String(init?.body));
      return Promise.resolve(
        Response.json({ embeddings: (requests ?? ['one']).map(() => ({ values: [0.1, 0.2] })) }),
      );
    },
  });

const PLAN = { plan: { choices: [{ value: 'free' }, { value: 'pro' }] } };
const MODEL = {
  protocol: 'scripted',
  provider: 'scripted',
  apiId: 'stub-model',
  efforts: { normal: 'minimal', high: 'high' },
  defaultEffort: 'normal',
  allowEffortSelect: true,
} as const;

const chat = (): Handler =>
  createTheoremHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    pageStatesTurn: true,
    conversationStore: createMemoryConversationStore(),
    notifier: createMemoryNotifier(),
    replyFeed: createMemoryReplyFeed(),
    profile: {
      type: 'text',
      id: 'old-app-chat',
      identity: { handle: 'helper', system: 'You help.', options: PLAN },
      models: { stub: MODEL, other: MODEL },
      defaultModel: 'stub',
      allowModelSelect: true,
      tools: { allow: ['old_app_look', 'old_app_delete'] },
      inputs: {
        text: true,
        options: {
          tone: { choices: [{ value: 'dry' }, { value: 'warm' }] },
        },
        context: { from: ['client'], maxChars: 200 },
      },
      guardrails: { detect: 'ignore' },
    },
    provider: () =>
      fixtureHostOptions({
        complete: ({ history = [] }) => {
          const asked = history.findLastIndex(({ role }) => role === 'user');
          return said(history[asked]?.content ?? '', history.length > asked + 1);
        },
      }),
  });

const host = (): Handler =>
  createTheoremHostHandler({
    operationRetentionMs: TEST_OPERATION_RETENTION_MS,
    profile: {
      type: 'host',
      id: 'old-app-host',
      tools: { allow: ['old_app_look', 'old_app_delete'] },
      guardrails: { detect: { injection: 'ignore' } },
    },
  });

/** A new host of each type, with nothing kept in it. */
export const SERVERS: Record<Host, () => Handler> = { theorem: chat, host, decision, embedding };

/** A `fetch` that keeps the session's cookie, as the phone does. */
export function browserOf(handler: Handler): typeof fetch {
  let cookie = '';
  return async (url, init) => {
    const headers = new Headers(init?.headers);
    if (cookie) headers.set('cookie', cookie);
    const response = await handler(new Request(url, { ...init, headers }));
    cookie = response.headers.get('set-cookie')?.split(';')[0] ?? cookie;
    return response;
  };
}
