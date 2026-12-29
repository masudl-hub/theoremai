/**
 * The handler's conversation inbox: each chat's late results, kept in the session store, and the
 * person's messages, kept in memory. A late result is a detached call that ended; the transcript
 * says whether a saved reply told it, and the session keeps who holds the chat and which replies
 * were handed what. A message is told once a saved reply landed it.
 *
 * @module
 */

import {
  type LabelOverrides,
  type LateResultItem,
  labelText,
  type Profile,
  type ToolOperationOutcome,
  type TurnEvent,
} from '@theoremjs/agents';
import type { ConversationInbox, Handover, InboxRead } from '@theoremjs/agents/conversation';
import { withPublicLabels } from '@theoremjs/agents/guardrails';
import { type ClientTurnOptions, forClient } from '@theoremjs/agents/host';
import type { TranscriptBlock } from '@theoremjs/agents/interface';
import type { ConversationState, DetachedEnding } from './conversation-store.ts';
import { type MessageShelf, type OwnItem, ownKey, type PersonMessage } from './own-inbox.ts';
import type { MutableStore } from './session-authority.ts';
import type {
  SessionConversationInbox,
  SessionInboxEntry,
  SessionToolOperation,
  TheoremSessionState,
} from './session-store.ts';

/** A background call that ended, as the session keeps it. */
export type SettledOperation = Extract<SessionToolOperation, { status: 'settled' }>;

/** A detached call as its chat's transcript keeps it: what an end is told about. */
export type DetachedCall = { operationId: string; callId: string; name: string; at: number };

/**
 * What became of a detached call, as the model and the page read it: the end the session saved, or
 * that it is unresolved when the session holds no end (the call was cut off, or its saved end was
 * dropped). Undefined while it runs.
 */
export function detachedEnd(
  call: DetachedCall,
  operation: SessionToolOperation | undefined,
  labels: Profile['labels'],
): ToolOperationOutcome | undefined {
  if (operation?.status === 'settled') return operation.outcome;
  if (operation !== undefined && operation.status !== 'uncertain') return undefined;
  return uncertainEnd(
    call,
    operation
      ? { code: operation.reason, at: operation.detectedAt }
      : { code: 'outcome_not_retained', at: call.at },
    labels,
  );
}

/**
 * The end of a detached call no record holds an outcome for: an `internal` failure in the words
 * of `tool.execution_uncertain`, with effects unknown. `found.code` says why no outcome is held,
 * `found.at` when that was found. For a host that keeps a call's record itself.
 */
export function uncertainEnd(
  call: Omit<DetachedCall, 'at'>,
  found: { code: string; at: number },
  labels: Profile['labels'],
): ToolOperationOutcome {
  const message = labelText('tool.execution_uncertain', {}, labels);
  const failure = { code: found.code, kind: 'internal', message } as const;
  const { operationId, callId, name } = call;
  return {
    event: {
      type: 'tool',
      tool: { name, callId, operationId, at: found.at, phase: 'error', failure, readBack: message },
    },
    effects: 'unknown',
    replay: { failure },
  };
}

/**
 * When a call detached, epoch ms: kept after its end is saved on its block, so the end is told
 * apart. A block saved before `detached` was kept has only its background phase. Undefined for a
 * call that never detached, and for a start a host set (`ToolCallHostState`).
 */
function detachedAt(tool: Extract<TranscriptBlock, { kind: 'tool' }>['tool']): number | undefined {
  const { state } = tool;
  // why: A start a host set from its own records is no call this session detached: its end is the host's.
  if (state !== undefined && 'setBy' in state) return undefined;
  return tool.detached?.at ?? (state?.phase === 'background' ? state.at : undefined);
}

/** Who reads a chat's events: the host's `clientEvents`, in the profile's `labels`. */
export type ChatReader = { clientEvents?: ClientTurnOptions; labels?: LabelOverrides };

/**
 * An event as `reader` reads it: a failure in the profile's wording, then `forClient`. The page,
 * a late read and every end saved for it read the same.
 */
export function readerOf(reader: ChatReader): (event: TurnEvent) => TurnEvent {
  return (event) => forClient(withPublicLabels(event, reader.labels), reader.clientEvents);
}

/**
 * A detached call's end as `reader` reads it: what a conversation store's `end` takes, as the
 * handler saves it when the call ends. For a host that saves an end it kept itself, such as one
 * that ended before its store had `end`. Undefined when the reader reads the outcome as no call's
 * end.
 */
export function detachedEnding(
  operationId: string,
  outcome: ToolOperationOutcome,
  reader: ChatReader,
): DetachedEnding | undefined {
  return readerEnding(operationId, outcome, readerOf(reader));
}

/** A detached call's end as `forReader` lets its reader read it: its event, and what it cited. */
export function readerEnding(
  operationId: string,
  outcome: ToolOperationOutcome,
  forReader: (event: TurnEvent) => TurnEvent,
): DetachedEnding | undefined {
  const event = forReader(outcome.event);
  if (event.type !== 'tool') return undefined;
  const { tool } = event;
  if (tool.phase !== 'complete' && tool.phase !== 'error') return undefined;
  const cited =
    outcome.sources &&
    forReader({ type: 'citation', sources: outcome.sources, callId: tool.callId });
  return {
    operationId,
    tool,
    ...(cited?.type === 'citation' ? { sources: cited.sources } : {}),
  };
}

/** Options for {@link sessionConversationInbox}. */
export type SessionConversationInboxOptions = {
  sessions: MutableStore<TheoremSessionState>;
  sessionId: string;
  /** How long a hold has a chat after it opens or renews, in milliseconds. */
  leaseMs: number;
  /** The chat as its last save left it, by its id; undefined when the store no longer has it. */
  conversation: (key: string) => Promise<ConversationState | undefined>;
  /** Whether this request may read the call's result: the handler's `authorizeToolReplay`. */
  readable: (operation: SettledOperation) => Promise<boolean>;
  /** The profile's labels, for the words of an end the session does not hold. */
  labels: Profile['labels'];
  /** The person's messages, by session and chat: the handler's, so every request reads them. */
  shelf: MessageShelf;
  now?: () => number;
};

/** The inbox of one session's chats, and the save that tells a message. */
export type SessionOwnInbox = ConversationInbox<OwnItem> & {
  /** Marks the messages `ids` told: a saved reply landed them. */
  settle(key: string, ids: readonly string[]): Promise<void>;
  /**
   * The person's messages that no saved reply told, in the order they arrived: those that wait, and
   * those a reply that still runs was handed.
   */
  untold(key: string): Promise<PersonMessage[]>;
};

/**
 * Saves the person's message for the reply that holds the chat, and moves the inbox's version so a
 * hold that is about to let go reads it.
 */
export async function arrivePersonMessage(
  options: Pick<SessionConversationInboxOptions, 'sessions' | 'sessionId' | 'shelf'>,
  key: string,
  message: PersonMessage,
): Promise<void> {
  const scoped = ownKey(options.sessionId, key);
  const kept = options.shelf.get(scoped) ?? new Map<string, PersonMessage>();
  options.shelf.set(scoped, kept);
  await options.sessions.mutate(options.sessionId, (state) => {
    state.inbox ??= { version: 0, conversations: {} };
    const { conversations } = state.inbox;
    const entries = Object.hasOwn(conversations, key) ? conversations[key].entries : {};
    const triedBefore = new Map<string, number>();
    for (const id of kept.keys()) {
      const entry = Object.hasOwn(entries, id) ? entries[id] : undefined;
      // why: a reply that has the message now was handed it before this one came
      if (entry) triedBefore.set(id, entry.handovers.length + (entry.handed ? 1 : 0));
    }
    // invariant: the message is on the shelf before the version moves, so a hold that reads the new version finds it
    kept.set(message.id, { ...message, triedBefore });
    options.shelf.set(scoped, kept);
    state.inbox.version += 1;
  });
}

/** The operation ids a chat's saved replies told, those its paused reply holds, and its untold calls. */
function transcriptState(conversation: ConversationState | undefined) {
  const told = new Set<string>();
  const detached: DetachedCall[] = [];
  for (const block of conversation?.transcript ?? []) {
    if (block.kind === 'late-results') for (const id of block.operationIds) told.add(id);
    const { tool } = block.kind === 'tool' ? block : { tool: undefined };
    const at = tool && detachedAt(tool);
    if (tool?.operationId && at !== undefined) {
      const { operationId, callId, name } = tool;
      detached.push({ operationId, callId, name, at });
    }
  }
  const paused = new Set<string>();
  const draft: DetachedCall[] = [];
  for (const event of conversation?.paused?.events ?? []) {
    if (event.type === 'late_results') for (const id of event.operationIds) paused.add(id);
    const tool = event.type === 'tool' ? event.tool : undefined;
    if (tool?.phase === 'background' && tool.operationId) {
      const { operationId, callId, name, at } = tool;
      draft.push({ operationId, callId, name, at });
    }
  }
  return {
    told,
    paused,
    pausedReply: conversation?.paused?.reply,
    untold: detached.filter((call) => !told.has(call.operationId)),
    /** The calls the paused reply read, wherever it detached them. */
    kept: [...detached, ...draft].filter((call) => paused.has(call.operationId)),
  };
}

function operationOf(state: TheoremSessionState, id: string): SessionToolOperation | undefined {
  return Object.hasOwn(state.operations, id) ? state.operations[id] : undefined;
}

/** Creates the {@link ConversationInbox} of one session's chats, keyed by `StoredConversation.id`. */
export function sessionConversationInbox(
  options: SessionConversationInboxOptions,
): SessionOwnInbox {
  const { sessions, sessionId, leaseMs } = options;
  const now = options.now ?? Date.now;

  const inboxOf = (state: TheoremSessionState, key: string): SessionConversationInbox => {
    state.inbox ??= { version: 0, conversations: {} };
    const conversations = state.inbox.conversations;
    if (!Object.hasOwn(conversations, key)) conversations[key] = { leasedUntil: 0, entries: {} };
    return conversations[key];
  };
  // invariant: a hold has the chat until another hold takes it. A lapsed lease only lets another
  // hold open; until one does, the hold renews, hands and saves as before.
  const has = (inbox: SessionConversationInbox, hold: string): boolean => inbox.hold === hold;
  /** Handed to a reply whose hold still has the chat. */
  const heldLive = (inbox: SessionConversationInbox, entry: SessionInboxEntry) =>
    entry.handed !== undefined && has(inbox, entry.handed.hold);
  const entryOf = (inbox: SessionConversationInbox, id: string): SessionInboxEntry => {
    if (!Object.hasOwn(inbox.entries, id)) inbox.entries[id] = { handovers: [] };
    return inbox.entries[id];
  };
  const item = (
    id: string,
    outcome: ToolOperationOutcome,
    entry: SessionInboxEntry | undefined,
  ): LateResultItem => ({
    id,
    kind: 'late_result',
    handovers: [...(entry?.handovers ?? [])],
    outcome,
  });
  const messageItem = (message: PersonMessage, entry: SessionInboxEntry | undefined) => ({
    ...message,
    handovers: [...(entry?.handovers ?? [])],
  });
  const shelfKey = (key: string) => ownKey(sessionId, key);
  /** The person's messages that no saved reply told and none gave up, whether or not a live hold has them. */
  const untoldMessages = (inbox: SessionConversationInbox, key: string): PersonMessage[] =>
    [...(options.shelf.get(shelfKey(key))?.values() ?? [])].filter(
      ({ id }) => !(Object.hasOwn(inbox.entries, id) && inbox.entries[id].givenUp),
    );
  /** The person's messages that wait: untold, and no live hold has them. */
  const waitingMessages = (inbox: SessionConversationInbox, key: string): PersonMessage[] =>
    untoldMessages(inbox, key).filter(
      ({ id }) => !(Object.hasOwn(inbox.entries, id) && heldLive(inbox, inbox.entries[id])),
    );
  /** The call's end; undefined while it runs. */
  const endOf = (state: TheoremSessionState, call: DetachedCall) =>
    detachedEnd(call, operationOf(state, call.operationId), options.labels);
  const handTo = (
    entry: SessionInboxEntry,
    hold: string,
    handover: Omit<Handover, 'hold' | 'at'>,
    at: number,
  ) => {
    // invariant: A reply that lost its hold never gave its item back: what it was handed counts as a handover.
    if (entry.handed) entry.handovers.push(entry.handed);
    entry.handed = { ...handover, hold, at };
  };
  /** The chat's untold calls that no paused reply keeps. */
  const untoldCalls = async (key: string) => {
    const conversation = await options.conversation(key);
    const chat = transcriptState(conversation);
    return { chat, calls: chat.untold.filter((call) => !chat.paused.has(call.operationId)) };
  };
  /** The call's end, while it waits for a reply: ended, not given up, and no live hold has it. */
  const waiting = (
    inbox: SessionConversationInbox,
    state: TheoremSessionState,
    call: DetachedCall,
  ): ToolOperationOutcome | undefined => {
    const id = call.operationId;
    const entry = Object.hasOwn(inbox.entries, id) ? inbox.entries[id] : undefined;
    if (entry?.givenUp || (entry && heldLive(inbox, entry))) return undefined;
    return endOf(state, call);
  };
  /** Whether this request may read the end: a saved result only as the host allows; an unresolved end always. */
  const readable = (state: TheoremSessionState, id: string) => {
    const operation = operationOf(state, id);
    return operation?.status === 'settled' ? options.readable(operation) : Promise.resolve(true);
  };

  /** Changes one chat's lock and entries in one session write. */
  const change = <T>(
    key: string,
    apply: (inbox: SessionConversationInbox, state: TheoremSessionState, at: number) => T,
  ) => sessions.mutate(sessionId, (state) => apply(inboxOf(state, key), state, now()));
  /** Acts on each of `ids` that waits, only while `hold` has the chat; returns those it acted on. */
  const actOnWaiting = async (
    key: string,
    hold: string,
    ids: readonly string[],
    act: (entry: SessionInboxEntry, at: number) => void,
  ) => {
    const { calls } = await untoldCalls(key);
    const wanted = calls.filter((call) => ids.includes(call.operationId));
    return change(key, (inbox, state, at): OwnItem[] => {
      if (!has(inbox, hold)) return [];
      const ended = wanted.flatMap((call): OwnItem[] => {
        const outcome = waiting(inbox, state, call);
        if (!outcome) return [];
        const entry = entryOf(inbox, call.operationId);
        act(entry, at);
        return [item(call.operationId, outcome, entry)];
      });
      const messages = waitingMessages(inbox, key)
        .filter((message) => ids.includes(message.id))
        .map((message) => {
          const entry = entryOf(inbox, message.id);
          act(entry, at);
          return messageItem(message, entry);
        });
      return [...messages, ...ended];
    });
  };
  const lease = (inbox: SessionConversationInbox, hold: string, at: number) => {
    inbox.hold = hold;
    inbox.leasedUntil = at + leaseMs;
  };

  return {
    open(key, hold) {
      return change(key, (inbox, _state, at) => {
        if (inbox.hold !== undefined && inbox.hold !== hold && inbox.leasedUntil > at) {
          return { outcome: 'held' as const, leasedUntil: inbox.leasedUntil };
        }
        lease(inbox, hold, at);
        return { outcome: 'opened' as const };
      });
    },
    takeOver(key, hold) {
      return change(key, (inbox, _state, at) => lease(inbox, hold, at));
    },
    renew(key, hold) {
      return change(key, (inbox, _state, at) => {
        if (!has(inbox, hold)) return false;
        lease(inbox, hold, at);
        return true;
      });
    },
    async read(key): Promise<InboxRead<OwnItem>> {
      const { calls } = await untoldCalls(key);
      const state = await sessions.read(sessionId);
      const inbox = state.inbox?.conversations[key] ?? { leasedUntil: 0, entries: {} };
      const items: OwnItem[] = waitingMessages(inbox, key).map((message) =>
        messageItem(message, inbox.entries[message.id]),
      );
      for (const call of calls) {
        const id = call.operationId;
        const outcome = waiting(inbox, state, call);
        if (outcome && (await readable(state, id)))
          items.push(item(id, outcome, inbox.entries[id]));
      }
      return { items, version: String(state.inbox?.version ?? 0) };
    },
    hand(key, hold, handover, ids) {
      return actOnWaiting(key, hold, ids, (entry, at) => handTo(entry, hold, handover, at));
    },
    async giveBack(key, hold, reply, ids) {
      const { chat } = await untoldCalls(key);
      await change(key, (inbox) => {
        for (const id of ids) {
          const entry = Object.hasOwn(inbox.entries, id) ? inbox.entries[id] : undefined;
          if (entry?.handed?.hold !== hold || entry.handed.reply !== reply) continue;
          const kept =
            options.shelf.get(shelfKey(key))?.has(id) ||
            chat.untold.some((call) => call.operationId === id);
          const gone = chat.told.has(id) || !kept;
          if (gone) {
            delete inbox.entries[id];
            continue;
          }
          entry.handovers.push(entry.handed);
          delete entry.handed;
        }
      });
    },
    async resume(key, hold, paused, handover) {
      const { chat } = await untoldCalls(key);
      if (chat.pausedReply !== paused) return [];
      return change(key, (inbox, state, at) => {
        if (!has(inbox, hold)) return [];
        return chat.kept.flatMap((call) => {
          const outcome = endOf(state, call);
          const entry = entryOf(inbox, call.operationId);
          if (!outcome || heldLive(inbox, entry)) return [];
          handTo(entry, hold, handover, at);
          return [item(call.operationId, outcome, entry)];
        });
      });
    },
    async settle(key, ids) {
      const kept = options.shelf.get(shelfKey(key));
      for (const id of ids) kept?.delete(id);
      if (kept?.size === 0) options.shelf.delete(shelfKey(key));
      await change(key, (inbox) => {
        for (const id of ids) delete inbox.entries[id];
      });
    },
    async untold(key) {
      const state = await sessions.read(sessionId);
      return untoldMessages(
        state.inbox?.conversations[key] ?? { leasedUntil: 0, entries: {} },
        key,
      );
    },
    giveUp(key, hold, ids) {
      return actOnWaiting(key, hold, ids, (entry) => {
        if (entry.handed) entry.handovers.push(entry.handed);
        delete entry.handed;
        entry.givenUp = true;
      });
    },
    release(key, hold, version) {
      return change(key, (inbox, state) => {
        if (inbox.hold !== hold) return 'lost' as const;
        if (String(state.inbox?.version ?? 0) !== version) return 'moved' as const;
        delete inbox.hold;
        inbox.leasedUntil = 0;
        return 'released' as const;
      });
    },
    async letGo(key, hold) {
      await change(key, (inbox) => {
        if (inbox.hold !== hold) return;
        delete inbox.hold;
        inbox.leasedUntil = 0;
      });
    },
  };
}
