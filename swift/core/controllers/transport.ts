/**
 * The requests themselves, for an app that draws no chat of ours: each method of a transport, with
 * the lines of a reply told as they come.
 *
 * @module
 */

import {
  createDecisionTransport,
  createEmbeddingTransport,
  createHostTransport,
  createHttpTransport,
  type TraceFeed,
} from '../../../web/src/client/index.ts';
import { App, type AppFunctions, type Bridged, httpOptions } from './app.ts';

export type TransportSettings = {
  to: 'profile' | 'decision' | 'embedding' | 'host';
  endpoint?: string;
};

const MAKES = {
  profile: createHttpTransport,
  decision: createDecisionTransport,
  embedding: createEmbeddingTransport,
  host: createHostTransport,
};

/** Methods whose second argument hears each line of the reply. */
const STREAMS = new Set('turn invoke follow wake notify call'.split(' '));

export function transport({ to, endpoint }: TransportSettings, functions: AppFunctions): Bridged {
  const app = new App(functions);
  const running = new AbortController();
  const made = MAKES[to](httpOptions(endpoint)) as unknown as Record<string, unknown>;
  const { traces } = made as { traces?: TraceFeed };
  const stopTraces = traces?.subscribe(() => app.tell('trace', traces.records().at(-1)));
  const methods: Bridged['methods'] = {};
  for (const [name, method] of Object.entries(made)) {
    if (typeof method !== 'function') continue;
    methods[name] = (...args: unknown[]) => {
      if (STREAMS.has(name)) {
        return method(args[0], (line: unknown) => app.tell('line', line ?? null), running.signal);
      }
      // why: A decision takes its signal before its images, and an embedding after its options.
      if (name === 'decide') return method(args[0], running.signal, args[1], args[2]);
      if (name === 'embed') return method(args[0], args[1], running.signal);
      if (name === 'describe') return method(running.signal);
      return method(args[0], running.signal);
    };
  }
  return {
    methods,
    flush: () => undefined,
    close() {
      stopTraces?.();
      running.abort();
    },
  };
}
