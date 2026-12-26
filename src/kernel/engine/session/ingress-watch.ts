import type { TraceAttributes } from '../../../observability/trace-span.ts';
import type { TurnStage } from '../../vocabulary.ts';

/** A host read or a write the session has open, named as the trace names it. */
type IngressWait = `onStage:${TurnStage}` | `lateResults:${TurnStage}` | 'lines.reserve' | 'flush';

/**
 * What a live session's ingress took and sent on each upstream socket, and what it waits on now.
 * The trace reads it, so a call whose person goes unheard shows where the input stopped.
 */
interface IngressWatch {
  /** The host gave the session audio, video or text. */
  accept(): void;
  /** The session handed that input to the connection. */
  write(): void;
  /** One more ingress task queued; the function it gives takes it off once it settles. */
  queue(): () => void;
  /** Waits on `pending`, named `name` while it waits. */
  wait<T>(name: IngressWait, pending: () => T | Promise<T>): Promise<T>;
  /** The counts of the socket that is open, then counts from zero for the socket that replaces it. */
  nextSocket(): TraceAttributes;
  /** The open socket's counts, the queue's depth, and the host reads and writes open, sorted by name. */
  stamp(): TraceAttributes;
}

/** A watch with nothing counted and nothing open. */
function createIngressWatch(): IngressWatch {
  let accepted = 0;
  let written = 0;
  let queued = 0;
  const waits = new Map<IngressWait, number>();
  const stamp = (): TraceAttributes => ({
    'theorem.ingress.accepted': accepted,
    'theorem.ingress.written': written,
    'theorem.ingress.depth': queued,
    'theorem.ingress.awaiting': [...waits.keys()].sort(),
  });
  return {
    accept: () => {
      accepted += 1;
    },
    write: () => {
      written += 1;
    },
    queue: () => {
      queued += 1;
      let settled = false;
      return () => {
        if (settled) return;
        settled = true;
        queued -= 1;
      };
    },
    wait: async (name, pending) => {
      waits.set(name, (waits.get(name) ?? 0) + 1);
      try {
        return await pending();
      } finally {
        const left = (waits.get(name) ?? 1) - 1;
        if (left > 0) waits.set(name, left);
        else waits.delete(name);
      }
    },
    nextSocket: () => {
      const counted = stamp();
      accepted = 0;
      written = 0;
      return counted;
    },
    stamp,
  };
}

export type { IngressWait, IngressWatch };
export { createIngressWatch };
