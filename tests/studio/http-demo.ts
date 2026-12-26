/**
 * The studio cookbook's HTTP demo tools, run through the kernel on a fetch the caller gives:
 * the real one to record what each API answers, a replay of that recording in the tests.
 */

import { registerTool, resetTools } from '../../src/kernel/default-scope.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import { executeRegisteredTool } from '../../src/kernel/tools/execute.ts';
import type { TextProfile } from '../../src/kernel/types.ts';
import {
  DEMO_ALLOWED_HOSTS,
  DEMO_HTTP_SAMPLE_INPUT,
  demoToolSpecs,
} from '../../studio/cookbooks/tools.ts';
import { zodFromJsonSchema } from '../../studio/tool-schema.ts';
import type { RecordedExchange } from '../fixtures/cassette.ts';

/** Each demo tool's recorded traffic, by tool name. */
export type HttpDemoTape = Record<string, RecordedExchange[]>;

export const HTTP_DEMO_TAPE = new URL('./recorded/http-demo.json', import.meta.url);

const profile: TextProfile = {
  id: 'demo',
  type: 'text',
  identity: { handle: 'concierge' },
  models: {
    default: { protocol: 'openRouterOpenAi', provider: 'openrouter', apiId: 'test' },
  },
  defaultModel: 'default',
  tools: { allow: [] },
  inputs: { text: true },
  outputs: {},
  guardrails: {
    network: {
      allowedHosts: DEMO_ALLOWED_HOSTS.split(',').map((host) => host.trim()),
    },
  },
};

/** Registers every HTTP demo tool in the default scope, and returns their names. */
export function registerDemoHttpTools(): string[] {
  resetTools();
  const names: string[] = [];
  for (const seed of demoToolSpecs()) {
    const data = seed.data;
    if (data.toolType !== 'http') continue;
    const endpoint = data.endpoint?.trim();
    if (!endpoint) {
      throw new Error(`HTTP demo tool ${data.toolName} is missing endpoint`);
    }
    names.push(data.toolName);
    registerTool({
      type: 'http',
      name: data.toolName,
      description: data.description,
      category: data.category,
      access: data.access,
      permission: data.permission,
      loadTier: data.loadTier,
      paths: data.paths.length ? data.paths : ['*'],
      endpoint,
      method: data.method ?? 'GET',
      headers: data.headersJson ? JSON.parse(data.headersJson) : undefined,
      mapping: {
        pathParams: data.pathParams?.length ? data.pathParams : undefined,
        queryParams: data.queryParams?.length ? data.queryParams : undefined,
        bodyParam: data.bodyParam?.trim() || undefined,
      },
      input: zodFromJsonSchema(JSON.parse(data.inputJson)),
      output: zodFromJsonSchema(JSON.parse(data.outputJson)),
    });
  }
  profile.tools.allow = names;
  return names;
}

/** Runs one demo tool on its sample input; `undefined` when it completed, else why it did not. */
export async function runDemoTool(name: string, fetch: typeof globalThis.fetch) {
  const exec = executeRegisteredTool({
    tools: defaultKernelScope.tools,
    profile,
    name,
    input: DEMO_HTTP_SAMPLE_INPUT[name] ?? {},
    callId: `demo-${name}`,
    ctx: { fetch },
  });
  for await (const ev of exec) {
    if (ev.type !== 'tool') continue;
    if (ev.tool?.phase === 'complete') return undefined;
    if (ev.tool?.phase === 'error' && ev.tool.failure) {
      return `${ev.tool.failure.code}: ${ev.tool.failure.message}`;
    }
  }
  return 'no events';
}
