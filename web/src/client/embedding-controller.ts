import type { EmbeddingInput, EmbeddingResult, EmbeddingUsage } from '@theoremjs/agents';
import { Describer, type Description } from './described.ts';
import { addUsage, embeddingBatches } from './embedding-input.ts';
import type {
  EmbeddingInterface,
  EmbeddingTransport,
  EmbedOptions,
} from './embedding-transport.ts';
import { NOT_CALLED, OneCall, type OneCallState } from './one-call.ts';
import { Store } from './store.ts';

/** An embedding profile and its last embedding, which stays while the next one runs. */
export type TheoremEmbeddingState = Description<EmbeddingInterface> &
  OneCallState<'embedding', EmbeddingResult>;

/**
 * One embedding profile, with no framework. Read it with `getState` and follow it with
 * `subscribe`; each method is bound. The host is asked to describe the profile once someone
 * follows.
 */
export interface EmbeddingController {
  getState(): TheoremEmbeddingState;
  /** Called after each change. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /**
   * Uses another transport from the next call on. The description, the result and a call still
   * running stay until the new transport describes itself or is called.
   */
  update(options: { transport: EmbeddingTransport }): void;
  /**
   * Embeds `inputs`. A new embedding aborts the one still running. It never rejects: a failure is
   * in the state.
   */
  embed(inputs: readonly EmbeddingInput[], options?: EmbedOptions): Promise<void>;
  /** Stops the embedding still running; the last result stays. */
  cancel(): void;
}

export function createEmbeddingController(options: {
  transport: EmbeddingTransport;
}): EmbeddingController {
  let { transport } = options;
  const describer = new Describer(transport, (description) => store.set(description));
  const store = new Store<TheoremEmbeddingState>(
    { iface: null, describeFailure: null, ...NOT_CALLED },
    describer.follow,
  );
  const call = new OneCall<'embedding', EmbeddingResult>('embedding', store);
  return {
    getState: store.get,
    subscribe: store.subscribe,
    update: (next) => {
      transport = next.transport;
      describer.setTransport(transport);
    },
    embed: (inputs, embedOptions) => {
      const to = transport;
      return call.run(to.traces, (signal) => to.embed(inputs, embedOptions, signal));
    },
    cancel: () => call.cancel(),
  };
}

/** Documents embedded for search: each one's vector, in the order given. */
export type EmbeddingIndex = {
  inputs: readonly EmbeddingInput[];
  vectors: readonly (readonly number[])[];
  model: string;
  usage?: EmbeddingUsage;
  /** How many requests it took. */
  requests: number;
};

/** How far an indexing has come, in requests. */
export type IndexProgress = { done: number; total: number };

/** The last index made, which stays while the next one is made. */
export type EmbeddingIndexState = OneCallState<'indexing', EmbeddingIndex> & {
  /** `null` while nothing is indexed. */
  progress: IndexProgress | null;
};

/** Documents embedded for search, with no framework. Each method is bound. */
export interface EmbeddingIndexController {
  getState(): EmbeddingIndexState;
  /** Called after each change. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
  /** Uses another transport from the next index on; one still being made keeps its own. */
  update(options: { transport: EmbeddingTransport }): void;
  /**
   * Embeds `inputs` with `task: 'document'`, as many requests as the profile's limits (`rules`)
   * need, one after another. A new index aborts the one still running; a request that fails stops
   * it. It never rejects: a failure is in the state.
   */
  index(inputs: readonly EmbeddingInput[], rules: EmbeddingInterface['inputs']): Promise<void>;
  /** Stops the index still being made; the last one stays. */
  cancel(): void;
}

async function indexWith(
  transport: EmbeddingTransport,
  signal: AbortSignal,
  inputs: readonly EmbeddingInput[],
  rules: EmbeddingInterface['inputs'],
  onProgress: (progress: IndexProgress) => void,
): Promise<{ result: EmbeddingIndex }> {
  const batches = embeddingBatches(inputs, rules);
  const vectors: (readonly number[])[] = [];
  let model = '';
  let usage: EmbeddingUsage | undefined;
  onProgress({ done: 0, total: batches.length });
  for (const [at, batch] of batches.entries()) {
    const reply = await transport.embed(batch, { task: 'document' }, signal);
    // why: A transport may answer a request that was stopped; its records and progress belong to no index now.
    signal.throwIfAborted();
    // why: Each request's records go to the trace as it lands, so a long index shows its calls one by one.
    for (const record of reply.traces ?? []) transport.traces?.push(record);
    vectors.push(...reply.result.embeddings.map((vector) => vector.values));
    model = reply.result.model;
    usage = addUsage(usage, reply.result.usage);
    onProgress({ done: at + 1, total: batches.length });
  }
  return {
    result: { inputs, vectors, model, ...(usage ? { usage } : {}), requests: batches.length },
  };
}

export function createEmbeddingIndexController(options: {
  transport: EmbeddingTransport;
}): EmbeddingIndexController {
  let { transport } = options;
  const store = new Store<EmbeddingIndexState>({ ...NOT_CALLED, progress: null });
  const call = new OneCall<'indexing', EmbeddingIndex>('indexing', {
    get: store.get,
    // why: Progress is an index's own: it goes when the call it counts does, and starts empty.
    set: (change) =>
      store.set(change.status === undefined ? change : { ...change, progress: null }),
  });
  return {
    getState: store.get,
    subscribe: store.subscribe,
    update: (next) => {
      transport = next.transport;
    },
    index: (inputs, rules) => {
      const to = transport;
      return call.run(to.traces, (signal) =>
        indexWith(to, signal, inputs, rules, (progress) => store.set({ progress })),
      );
    },
    cancel: () => call.cancel(),
  };
}
