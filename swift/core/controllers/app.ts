/**
 * What a controller asks of the app, over the functions Swift gives it. The app's settings are
 * plain data; the names in `answers` say which of its functions the app has.
 *
 * @module
 */

import {
  type ClientTurnEvent,
  clientFailure,
  type HttpOptions,
  type PageToolResult,
  type PageTools,
} from '../../../web/src/client/index.ts';
import { withFiles } from '../files.ts';
import type { StateChange } from './emitter.ts';

/** The app's functions, by the name each call starts with. */
export type AppFunctions = {
  /** Only listens. */
  tell(name: string, value: unknown): void;
  /** Answers at once. */
  now(name: string, value: unknown): unknown;
  /** Answers when it can. */
  ask(name: string, value: unknown): Promise<unknown>;
};

/** What of the app's a controller may ask, beside its settings. */
export type Has<Asked extends string = string> = {
  /** The app's functions, by name. */
  answers: Asked[];
  /** The app's page tools, by name; left out when it runs none. */
  pageTools?: string[];
};

export class App {
  readonly #functions: AppFunctions;

  constructor(functions: AppFunctions) {
    this.#functions = functions;
  }

  change(change: StateChange): void {
    this.#functions.tell('change', change);
  }

  tell(name: string, value: unknown = null): void {
    this.#functions.tell(name, value ?? null);
  }

  now<Answer>(name: string, value: unknown = null): Answer | undefined {
    return (withFiles(this.#functions.now(name, value)) ?? undefined) as Answer | undefined;
  }

  async ask<Answer>(name: string, value: unknown = null): Promise<Answer> {
    return withFiles(await this.#functions.ask(name, value)) as Answer;
  }

  /** A listener for the core, or none when the app does not listen: some change what the core does. */
  listener<Value>(has: readonly string[], name: string): ((value: Value) => void) | undefined {
    return has.includes(name) ? (value) => this.tell(name, value) : undefined;
  }

  /** The listener of a reply's events. JSON has no words for an `Error`, so a `malformed` one says its failure. */
  turnEvents(has: readonly string[]): ((event: ClientTurnEvent) => void) | undefined {
    const tell = this.listener<unknown>(has, 'onTurnEvent');
    return (
      tell &&
      ((event) =>
        tell(
          event.type === 'malformed'
            ? { type: event.type, failure: clientFailure(event.error) }
            : event,
        ))
    );
  }

  /** The page tools, by the names the app has. What each does after its answer, it does by itself. */
  pageTools(names: readonly string[] | undefined): PageTools | undefined {
    if (!names) return undefined;
    return Object.fromEntries(
      names.map((name) => [
        name,
        async (args: Record<string, unknown>, call: { callId: string; operationId: string }) => {
          const answer = await this.ask<PageToolResult & { waits?: string }>('pageTool', {
            name,
            args,
            ...call,
          });
          const { waits, ...result } = answer;
          if (waits === undefined) return result as PageToolResult;
          return {
            ...result,
            afterDelivered: () => this.tell('pageToolDelivered', waits),
            afterHeard: () => this.tell('pageToolHeard', waits),
          } as PageToolResult;
        },
      ]),
    );
  }
}

/** How requests to the app's server go, for each of its controllers. */
export type ConnectionSettings = {
  credentials: RequestCredentials;
  sendWireVersion: boolean;
  /** Headers that never change. The app's function adds to them before each request. */
  headers: Record<string, string>;
  asksForHeaders: boolean;
};

let connection: HttpOptions = {};

export function connect(settings: ConnectionSettings, functions: AppFunctions): void {
  const { asksForHeaders, headers, ...rest } = settings;
  const app = new App(functions);
  connection = {
    ...rest,
    headers: asksForHeaders
      ? async () => ({ ...headers, ...(await app.ask<Record<string, string>>('headers')) })
      : headers,
  };
}

export function httpOptions(endpoint: string | undefined): HttpOptions & { endpoint?: string } {
  return endpoint === undefined ? connection : { ...connection, endpoint };
}

/** What a bridged controller is to `bridge.ts`. */
export type Bridged = {
  methods: Record<string, (...args: never[]) => unknown>;
  /** Tells Swift what changed and is not told yet. */
  flush(): void;
  close(): void;
};
