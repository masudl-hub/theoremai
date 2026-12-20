import { labelText, TheoremError, z } from '@theoremjs/agents';
import { checkedCapacity, fitSession, type TheoremSessionCapacity } from './session-limits.ts';
import {
  emptySessionState,
  type PerSessionStore,
  pruneGates,
  pruneInbox,
  type SessionSnapshot,
  type TheoremSessionState,
  type TheoremSessionStore,
  theoremSessionStateSchema,
} from './session-store.ts';
export type MutableStore<T> = {
  read(sessionId: string): Promise<T>;
  mutate<R>(sessionId: string, change: (value: T) => R | Promise<R>): Promise<R>;
};
/**
 * The state one caller last read or wrote for its session, kept as long as that caller. A change
 * tries it first and saves a load; `compareAndSwap` refuses it once another write has landed.
 */
export type HeldSession = { last?: { snapshot: SessionSnapshot | undefined } };
/** Session state with the capacity its store declared. */
export type SessionStateStore = {
  readonly capacity?: TheoremSessionCapacity;
  /** Always loads, and leaves what it loaded in `held`. */
  read(sessionId: string, held?: HeldSession): Promise<TheoremSessionState>;
  mutate<R>(
    sessionId: string,
    change: (value: TheoremSessionState) => R | Promise<R>,
    held?: HeldSession,
  ): Promise<R>;
};
/** How many times `mutate` tries a change before it reads as `session.busy`. */
const MUTATE_TRIES = 8;
/** The first wait after a lost swap, in milliseconds. Each later wait doubles, up to the cap. */
const BACKOFF_BASE_MS = 10;
const BACKOFF_CAP_MS = 200;

// invariant: One queue per host store object, so every wrapper over that store shares it.
const lanes = new WeakMap<object, Map<string, Promise<void>>>();

/** Runs one change after the changes this process already queued for that session. */
function inLane<R>(store: object, sessionId: string, run: () => Promise<R>): Promise<R> {
  const queued = lanes.get(store) ?? new Map<string, Promise<void>>();
  lanes.set(store, queued);
  const turn = (queued.get(sessionId) ?? Promise.resolve()).then(run);
  const tail = turn.then(
    () => {},
    () => {},
  );
  queued.set(sessionId, tail);
  void tail.then(() => {
    if (queued.get(sessionId) === tail) queued.delete(sessionId);
  });
  return turn;
}

/** Waits half the window, then a random part of the other half, so racing workers spread out. */
function backoff(conflict: number): Promise<void> {
  const window = Math.min(BACKOFF_CAP_MS, BACKOFF_BASE_MS * 2 ** conflict);
  return new Promise((resolve) => setTimeout(resolve, window / 2 + Math.random() * (window / 2)));
}

/** Session state, with expired gates dropped as it loads so they can't be answered. */
export function sessionStateStore(
  store: TheoremSessionStore,
  gateTtlMs: number | undefined,
  operationRetentionMs: number,
): SessionStateStore {
  if (typeof store.compareAndSwap !== 'function') {
    throw new TheoremError('config', labelText('error.config'), {
      cause: { code: 'session_store_contract', required: 'compareAndSwap' },
    });
  }
  const capacity = checkedCapacity(store.capacity);
  const writeResult = z.discriminatedUnion('written', [
    z.strictObject({ written: z.literal(false) }),
    z.strictObject({ written: z.literal(true), revision: z.string().min(1) }),
  ]);
  const opened = (snapshot: SessionSnapshot | undefined, now: number) => {
    const parsed = theoremSessionStateSchema.safeParse(
      snapshot === undefined ? emptySessionState() : snapshot.state,
    );
    if (
      !parsed.success ||
      (snapshot !== undefined && (typeof snapshot.revision !== 'string' || !snapshot.revision))
    ) {
      throw new TheoremError('config', labelText('error.config'), {
        cause: { code: 'session_store_state' },
      });
    }
    const stored = JSON.stringify(parsed.data);
    const state = structuredClone(parsed.data);
    if (gateTtlMs !== undefined)
      for (const gate of Object.values(state.gates)) gate.expiresAt ??= gate.createdAt + gateTtlMs;
    state.gates = pruneGates(state.gates, now, gateTtlMs);
    for (const operation of Object.values(state.operations)) {
      if (operation.status === 'ready' && operation.answer.resume.granted === true)
        operation.answer.resume.gateKind ??= operation.pending.gate.kind;
    }
    state.operations = Object.fromEntries(
      Object.entries(state.operations).filter(
        ([, operation]) =>
          operation.status !== 'settled' ||
          now < (operation.retainUntil ?? operation.settledAt + operationRetentionMs),
      ),
    );
    pruneInbox(state, now);
    return { revision: snapshot?.revision ?? null, stored, state };
  };
  return {
    ...(capacity ? { capacity } : {}),
    async read(sessionId, held) {
      const snapshot = await store.load(sessionId);
      const { state } = opened(snapshot, Date.now());
      if (held) held.last = { snapshot };
      return state;
    },
    mutate(sessionId, change, held) {
      // why: Writers in one process wait their turn here, so only other workers can win a swap
      // from a state loaded in that turn.
      return inLane(store, sessionId, () => swap(sessionId, change, held));
    },
  };
  /** Runs a change on one snapshot. `next` is absent when the change left the state as stored. */
  async function transition<R>(
    snapshot: SessionSnapshot | undefined,
    change: (value: TheoremSessionState) => R | Promise<R>,
    now: number,
  ): Promise<{ result: R; revision: string | null; next?: TheoremSessionState }> {
    const { revision, stored, state } = opened(snapshot, now);
    const result = await change(state);
    if (gateTtlMs !== undefined)
      for (const gate of Object.values(state.gates)) gate.expiresAt ??= gate.createdAt + gateTtlMs;
    for (const operation of Object.values(state.operations)) {
      if (operation.status === 'settled')
        operation.retainUntil ??= operation.settledAt + operationRetentionMs;
    }
    if (capacity) fitSession(state, capacity);
    pruneInbox(state, now);
    const next = theoremSessionStateSchema.safeParse(state);
    if (!next.success) {
      throw new TheoremError('config', labelText('error.config'), {
        cause: { code: 'session_store_transition' },
      });
    }
    // why: A change that left the state as stored has nothing to save, so it takes no revision.
    if (JSON.stringify(next.data) === stored) return { result, revision };
    return { result, revision, next: next.data };
  }
  /** Saves one changed state. False when another write landed first. */
  async function saved(
    sessionId: string,
    revision: string | null,
    next: TheoremSessionState,
    held: HeldSession | undefined,
  ): Promise<boolean> {
    const written = writeResult.safeParse(await store.compareAndSwap(sessionId, revision, next));
    if (!written.success) {
      throw new TheoremError('config', labelText('error.config'), {
        cause: { code: 'session_store_write_result' },
      });
    }
    if (!written.data.written) return false;
    if (written.data.revision === revision) {
      throw new TheoremError('config', labelText('error.config'), {
        cause: { code: 'session_store_revision' },
      });
    }
    if (held) held.last = { snapshot: { revision: written.data.revision, state: next } };
    return true;
  }
  async function swap<R>(
    sessionId: string,
    change: (value: TheoremSessionState) => R | Promise<R>,
    held: HeldSession | undefined,
  ): Promise<R> {
    const now = Date.now();
    const last = held?.last;
    if (held && last) {
      held.last = undefined;
      // invariant: Only a written swap proves the held state was current. A change that threw or
      // changed nothing on it decides nothing, so it runs again on a fresh load.
      const tried = await transition(last.snapshot, change, now).catch(() => undefined);
      if (tried?.next && (await saved(sessionId, tried.revision, tried.next, held)))
        return tried.result;
    }
    for (let conflict = 0; conflict < MUTATE_TRIES; conflict++) {
      if (conflict > 0) await backoff(conflict - 1);
      const { result, revision, next } = await transition(await store.load(sessionId), change, now);
      if (!next || (await saved(sessionId, revision, next, held))) return result;
    }
    throw new TheoremError(
      'unavailable',
      `Other writes changed the session on each of ${MUTATE_TRIES} tries, so this change was not saved`, // labels-exempt: internal diagnostic; the user reads session.busy
      { copy: { key: 'session.busy' }, cause: { code: 'session_store_contention' } },
    );
  }
}

/** A store read and changed one session at a time: each change waits for the one before it. */
export function lockedStore<T>(
  store: PerSessionStore<T>,
  loaded: (value: T | undefined) => T,
): MutableStore<T> {
  const read = async (sessionId: string) => loaded(await store.load(sessionId));
  return {
    read,
    mutate(sessionId, change) {
      return inLane(store, sessionId, async () => {
        const value = await read(sessionId);
        const result = change(value);
        await store.save(sessionId, value);
        return result;
      });
    },
  };
}
