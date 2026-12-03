/**
 * Where a session's open pages hear that a background call ended or the app saved a reply. The line
 * carries no content: a page that hears it reads the conversation, so one read decides what a
 * reader sees.
 *
 * @module
 */

/**
 * Keyed by session id. The default lives in process memory, which reaches only pages connected to
 * the process that ran the call. Bring a shared one (Redis, a Durable Object) for several instances.
 */
export interface TheoremNotifier {
  /** Calls `changed` for each `publish` under `sessionId`, until the returned function runs. */
  subscribe(sessionId: string, changed: () => void): (() => void) | Promise<() => void>;
  publish(sessionId: string): void | Promise<void>;
  /**
   * The session's last `publish`, as a mark that changes with each one. A page reads the
   * conversation under the mark taken just before, and its `/notify` hears at once only when the
   * mark moved since. invariant: a mark never names two publishes, across instances and restarts
   * too, so a mark that compares equal means nothing was published between.
   */
  mark(sessionId: string): string | Promise<string>;
}

export function createMemoryNotifier(): TheoremNotifier {
  const listeners = new Map<string, Set<() => void>>();
  // why: A page takes its mark before it listens, so the marks outlive the listeners. One string
  // per session that this process ever published under.
  const marks = new Map<string, string>();
  const instance = crypto.randomUUID();
  let published = 0;
  return {
    subscribe(sessionId, changed) {
      const listening = listeners.get(sessionId) ?? new Set();
      listeners.set(sessionId, listening);
      listening.add(changed);
      return () => {
        listening.delete(changed);
        if (listening.size === 0 && listeners.get(sessionId) === listening)
          listeners.delete(sessionId);
      };
    },
    publish(sessionId) {
      published += 1;
      marks.set(sessionId, `${instance}:${String(published)}`);
      for (const changed of [...(listeners.get(sessionId) ?? [])]) changed();
    },
    mark: (sessionId) => marks.get(sessionId) ?? `${instance}:0`,
  };
}
