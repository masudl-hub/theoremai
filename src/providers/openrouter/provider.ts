import { z } from 'zod';
import {
  bearer,
  defineProvider,
  endpointUrlSchema,
  type Provider,
} from '../../kernel/protocols/provider.ts';
import { openRouterDecisions } from './decisions-protocol.ts';
import { openRouterEmbeddings } from './embeddings-protocol.ts';
import { openRouterImages } from './images-protocol.ts';
import { openRouterOpenAi } from './protocol.ts';
import { openRouterTranscriptions } from './transcriptions-protocol.ts';

const connection = z.strictObject({
  baseUrl: endpointUrlSchema
    .optional()
    .meta({ description: 'Where the API is.', unset: 'https://openrouter.ai/api/v1' }), // labels-exempt: builder field description, read by the studio and docs
  decisionUrl: endpointUrlSchema.optional().meta({
    description: 'Where the decision API is.',
    unset: 'https://openrouter.ai/api/alpha/decisions',
  }), // labels-exempt: builder field description, read by the studio and docs
  siteUrl: z.string().trim().min(1).optional().meta({
    description: "Your app's address, sent as HTTP-Referer for OpenRouter's rankings.",
    unset: 'Not sent',
  }), // labels-exempt: builder field description, read by the studio and docs
  siteName: z.string().trim().min(1).optional().meta({
    description: "Your app's name, sent as X-Title for OpenRouter's rankings.",
    unset: 'Not sent',
  }), // labels-exempt: builder field description, read by the studio and docs
});

/** What registering `openRouterProvider` takes as `connection`. */
export interface OpenRouterConnection {
  baseUrl?: string;
  decisionUrl?: string;
  siteUrl?: string;
  siteName?: string;
}

/** OpenRouter: many labs' models behind one key. Chat, speech, transcription, images, and decisions. */
export const openRouterProvider: Provider<OpenRouterConnection, string> = defineProvider({
  id: 'openrouter',
  name: 'OpenRouter',
  description: "Many labs' models behind one key.", // labels-exempt: builder field description, read by the studio and docs
  connection: connection.default({}),
  key: z.string().trim().min(1),
  authorize: bearer(),
  // probed 2026-10-27: a working key answers 200; a wrong one or none 401.
  check: { protocol: openRouterOpenAi, path: '/key' },
  serves(at) {
    const baseUrl = at.baseUrl ?? 'https://openrouter.ai/api/v1';
    const headers: Record<string, string> = {};
    if (at.siteUrl) headers['HTTP-Referer'] = at.siteUrl;
    if (at.siteName) headers['X-Title'] = at.siteName;
    const decisionUrl = at.decisionUrl ?? 'https://openrouter.ai/api/alpha/decisions';
    return [
      { protocol: openRouterOpenAi, baseUrl, headers },
      { protocol: openRouterEmbeddings, baseUrl, headers },
      { protocol: openRouterImages, baseUrl, headers },
      { protocol: openRouterTranscriptions, baseUrl, headers },
      { protocol: openRouterDecisions, baseUrl: decisionUrl, url: () => decisionUrl, headers },
    ];
  },
});
