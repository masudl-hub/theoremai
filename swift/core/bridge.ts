/**
 * The client core as the Swift package calls it: the script after `start.ts`. It makes the global
 * `theorem`, whose functions take and give plain data.
 *
 * @module
 */

import {
  type AppFunctions,
  type Bridged,
  type ConnectionSettings,
  connect,
  type Has,
} from './controllers/app.ts';
import {
  decision,
  embedding,
  embeddingIndex,
  host,
  profileInterface,
} from './controllers/calls.ts';
import { capture } from './controllers/capture.ts';
import { chat } from './controllers/chat.ts';
import { live } from './controllers/live.ts';
import { transport } from './controllers/transport.ts';
import { withFiles, writeAllAsJson } from './files.ts';
import { helper, value } from './helpers.ts';
import { setWords, words } from './words.ts';

const KINDS = {
  chat,
  live,
  decision,
  embedding,
  embeddingIndex,
  host,
  interface: profileInterface,
  capture,
  transport,
};

const made = new Map<string, Bridged>();
type Listen = AppFunctions['tell'];
type Answer = AppFunctions['now'];
type Ask = AppFunctions['ask'];

function find(id: string): Bridged {
  const found = made.get(id);
  // labels-exempt: internal diagnostic; the package closes what it made
  if (!found) throw new Error('This controller is closed');
  return found;
}

/**
 * Calls a method. What it changed is told before its answer, so Swift never reads an old state
 * after a call returns.
 */
function run(id: string, method: string, args: unknown[]): unknown {
  const controller = find(id);
  const called = controller.methods[method];
  // labels-exempt: internal diagnostic; the package names the methods
  if (!called) throw new Error(`The controller has no method ${method}`);
  let answer: unknown;
  try {
    answer = called(...(withFiles(args) as never[]));
  } finally {
    controller.flush();
  }
  if (!(answer instanceof Promise)) return answer;
  return answer.finally(controller.flush);
}

writeAllAsJson();

const theorem = {
  helper,
  value,
  setWords,
  text: (key: string, values: Record<string, unknown>) => words().text(key, values),
  connect(settings: ConnectionSettings, tell: Listen, now: Answer, ask: Ask) {
    connect(settings, { tell, now, ask });
  },
  make(
    kind: keyof typeof KINDS,
    id: string,
    settings: object,
    has: Has,
    tell: Listen,
    now: Answer,
    ask: Ask,
  ) {
    const make = KINDS[kind] as (settings: object, functions: AppFunctions) => Bridged;
    made.set(id, make({ ...withFiles(settings), ...has }, { tell, now, ask }));
  },
  run,
  close(id: string) {
    made.get(id)?.close();
    made.delete(id);
  },
};

/** What Swift calls. */
export type Theorem = typeof theorem;

Object.assign(globalThis, { theorem });
