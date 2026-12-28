/**
 * What Deno gives while many scenarios are played: it tells of the promises that failed with
 * nobody to catch them, lets a play run on without the wait of a real timer, and ends one that
 * never comes to rest.
 *
 * @module
 */

import type { Unhandled } from './random-run.ts';

/** More turns of the event loop than any scenario needs. */
const ENDLESS = 4000;

export type Engine = { unhandled: Unhandled; stop: () => void };

export function takeEngine(): Engine {
  let reasons: string[] = [];
  let turns = 0;
  const hear = (event: PromiseRejectionEvent) => {
    event.preventDefault();
    const { reason } = event;
    reasons.push(reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason));
  };
  const { setTimeout, console } = globalThis;
  const { warn } = console;
  const { port1, port2 } = new MessageChannel();
  const waiting: (() => void)[] = [];
  port1.onmessage = () => waiting.shift()?.();
  // why: A player keeps the `setTimeout` it finds for its own turns of the event loop, always
  // with no delay. One with a delay is of a client whose play is over: it would run into the next.
  const next = (run: () => void, ms = 0) => {
    if (ms > 0) return;
    turns++;
    if (turns > ENDLESS) throw new Error('the client never comes to rest');
    waiting.push(run);
    port2.postMessage(0);
  };
  Object.assign(globalThis, { setTimeout: next });
  console.warn = () => {};
  globalThis.addEventListener('unhandledrejection', hear);
  return {
    unhandled: async () => {
      turns = 0;
      await new Promise<void>((resolve) => next(resolve));
      const heard = reasons;
      reasons = [];
      return heard;
    },
    stop: () => {
      globalThis.removeEventListener('unhandledrejection', hear);
      Object.assign(globalThis, { setTimeout });
      console.warn = warn;
      port1.close();
      port2.close();
    },
  };
}
