import { z } from 'zod';
import {
  defineProvider,
  endpointUrlSchema,
  header,
  type Provider,
} from '../../kernel/protocols/provider.ts';
import { anthropicPrices } from './prices.ts';
import { anthropicMessages } from './protocol.ts';

/** What registering `anthropicProvider` takes as `connection`. */
export interface AnthropicConnection {
  baseUrl?: string;
}

/** Anthropic: Claude with an API key, from the Claude Console. */
export const anthropicProvider: Provider<AnthropicConnection, string> = defineProvider({
  id: 'anthropic',
  name: 'Anthropic',
  description: 'Claude with an API key, from the Claude Console.', // labels-exempt: builder field description, read by the studio and docs
  connection: z
    .strictObject({
      baseUrl: endpointUrlSchema
        .optional()
        .meta({ description: 'Where the API is.', unset: 'https://api.anthropic.com/v1' }), // labels-exempt: builder field description, read by the studio and docs
    })
    .default({}),
  key: z.string().trim().min(1),
  authorize: header('x-api-key'),
  prices: anthropicPrices,
  // probed 2026-12-26: a working key answers 200; a wrong one 401.
  check: { protocol: anthropicMessages, path: '/models?limit=1' },
  serves(at) {
    return [
      {
        protocol: anthropicMessages,
        baseUrl: at.baseUrl ?? 'https://api.anthropic.com/v1',
        headers: {
          'anthropic-version': '2026-10-21',
          // why: without it the API refuses a call from a browser, where a local app may run.
          'anthropic-dangerous-direct-browser-access': 'true',
        },
      },
    ];
  },
});
