/** @module The controllers of a decision, an embedding, an index, a host and an interface. */

import {
  createDecisionController,
  createDecisionTransport,
  createEmbeddingController,
  createEmbeddingIndexController,
  createEmbeddingTransport,
  createHostController,
  createHostTransport,
  createHttpTransport,
  createInterfaceController,
  type TraceFeed,
} from '../../../web/src/client/index.ts';
import { LISTS } from '../states.ts';
import { App, type AppFunctions, type Bridged, type Has, httpOptions } from './app.ts';
import { Emitter } from './emitter.ts';

export type CallSettings = { endpoint?: string };

type Followed = { getState(): object; subscribe(listener: () => void): () => void };

/** A controller that asks the host to describe itself once followed. */
function followed(
  kind: keyof typeof LISTS,
  controller: Followed,
  app: App,
  methods: Bridged['methods'],
  traces?: TraceFeed,
  stop: () => void = () => undefined,
): Bridged {
  const emitter = new Emitter(
    () => controller.getState(),
    LISTS[kind],
    (change) => app.change(change),
  );
  const stops: (() => void)[] = [];
  if (traces) stops.push(traces.subscribe(() => app.tell('trace', traces.records().at(-1))));
  let follows = false;
  return {
    methods: {
      ...methods,
      follow() {
        if (follows) return;
        follows = true;
        stops.push(controller.subscribe(emitter.changed));
        emitter.flush();
      },
    },
    flush: emitter.flush,
    close() {
      stop();
      for (const end of stops) end();
      emitter.close();
    },
  };
}

export function decision(settings: CallSettings, functions: AppFunctions): Bridged {
  const transport = createDecisionTransport(httpOptions(settings.endpoint));
  const controller = createDecisionController({ transport });
  const { decide, cancel } = controller;
  const methods = { decide, cancel };
  return followed('decision', controller, new App(functions), methods, transport.traces, cancel);
}

export function embedding(settings: CallSettings, functions: AppFunctions): Bridged {
  const transport = createEmbeddingTransport(httpOptions(settings.endpoint));
  const controller = createEmbeddingController({ transport });
  const { embed, cancel } = controller;
  const methods = { embed, cancel };
  return followed('embedding', controller, new App(functions), methods, transport.traces, cancel);
}

export function embeddingIndex(settings: CallSettings, functions: AppFunctions): Bridged {
  const transport = createEmbeddingTransport(httpOptions(settings.endpoint));
  const controller = createEmbeddingIndexController({ transport });
  const { index, cancel } = controller;
  const methods = { index, cancel };
  const app = new App(functions);
  return followed('embeddingIndex', controller, app, methods, transport.traces, cancel);
}

export function host(settings: CallSettings & Has, functions: AppFunctions): Bridged {
  const app = new App(functions);
  const transport = createHostTransport(httpOptions(settings.endpoint));
  const controller = createHostController({
    transport,
    pageTools: app.pageTools(settings.pageTools),
  });
  const { run, answer, cancel, cancelAll } = controller;
  const methods = {
    run,
    answer,
    cancel,
    cancelAll,
    update: (next: Has) =>
      controller.update({ transport, pageTools: app.pageTools(next.pageTools) }),
  };
  return followed('host', controller, app, methods, transport.traces, cancelAll);
}

export function profileInterface(settings: CallSettings, functions: AppFunctions): Bridged {
  const transport = createHttpTransport(httpOptions(settings.endpoint));
  const controller = createInterfaceController({ transport });
  return followed('interface', controller, new App(functions), {});
}
