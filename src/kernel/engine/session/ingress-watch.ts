import type { TraceAttributes } from '../../../observability/trace-span.ts';
import type { TurnStage } from '../../vocabulary.ts';

/** A host read or a write the session has open, named as the trace names it. */
type IngressWait = `onStage:${TurnStage}` | `lateResults:${TurnStage}` | 'lines.reserve' | 'flush';

/**
 * What a live session's ingress took and sent on each upstream socket, and what it waits on now.
 * The trace reads it, so a call whose person goes unheard shows where the input stopped.
 */
class IngressWatch {
  private accepted = 0;
  private written = 0;
  private queued = 0;
  private readonly waits = new Map<IngressWait, number>();

  /** The host gave the session audio, video or text. */
  accept(): void {
    this.accepted += 1;
  }

  /** The session handed that input to the connection. */
  write(): void {
    this.written += 1;
  }

  /** One more ingress task queued; the function it gives takes it off once it settles. */
  queue(): () => void {
    this.queued += 1;
    let settled = false;
    return () => {
      if (settled) return;
      settled = true;
      this.queued -= 1;
    };
  }

  /** Waits on `pending`, named `name` while it waits. */
  async wait<T>(name: IngressWait, pending: () => T | Promise<T>): Promise<T> {
    this.waits.set(name, (this.waits.get(name) ?? 0) + 1);
    try {
      return await pending();
    } finally {
      const left = (this.waits.get(name) ?? 1) - 1;
      if (left > 0) this.waits.set(name, left);
      else this.waits.delete(name);
    }
  }

  /** The counts of the socket that is open, then counts from zero for the socket that replaces it. */
  nextSocket(): TraceAttributes {
    const stamp = this.stamp();
    this.accepted = 0;
    this.written = 0;
    return stamp;
  }

  /** The open socket's counts, the queue's depth, and the host reads and writes open, sorted by name. */
  stamp(): TraceAttributes {
    return {
      'theorem.ingress.accepted': this.accepted,
      'theorem.ingress.written': this.written,
      'theorem.ingress.depth': this.queued,
      'theorem.ingress.awaiting': [...this.waits.keys()].sort(),
    };
  }
}

export type { IngressWait };
export { IngressWatch };
