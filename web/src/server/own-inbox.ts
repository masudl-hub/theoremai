/**
 * Theorem's own conversation inbox, for the replies that hold no app `inbox`. A message the person
 * sends while a reply runs is an item in it, beside the session's ended background calls. The
 * reply takes one message at each `pre_turn`, `post_tool` and `before_end`, and a save of the
 * reply that landed it tells it once. A stop reaches the reply that holds the conversation.
 *
 * The inbox is named by the chat's conversation. A chat that keeps no conversation (`'stateless'`)
 * is named by its run: the `turnId` the page sent. Both live in process memory, so a steer and the
 * reply it joins must reach the same process.
 *
 * @module
 */

import {
  type AskResponse,
  isTurnInjectStage,
  type LateResultItem,
  type LateResultsDecider,
  type LateResultsSource,
  messageParts,
  type RefText,
  type StageHandler,
  TheoremError,
  type TurnEvent,
  type TurnHistoryMessage,
  textOfParts,
  type UserPart,
} from '@theoremjs/agents';
import {
  createMemoryInbox,
  type InboxItem,
  type InboxPolicy,
  type MemoryInbox,
  type ReplyRun,
  type TakeAt,
} from '@theoremjs/agents/conversation';
import { appendUserDraftToHistory } from '@theoremjs/agents/interface';
import type { StageInject } from '@theoremjs/agents/kernel';
import type { TheoremSteerRequest } from '../client/transport.ts';
import type { HoldStop } from './conversation-core.ts';

/** A message the person sent into a running reply, as the one user message the model reads. */
export interface PersonMessage extends InboxItem<'person_message'> {
  messages: TurnHistoryMessage[];
  /** The message's words and refs, when it names the host's objects (`StageInject.userParts`). */
  userParts?: UserPart[];
  /** The person's answers to a card of questions, typed (`StageInject.answers`). */
  answers?: AskResponse;
  /**
   * How many replies had been handed each message that waited when this one arrived, by id. Theorem's
   * own inbox sets it, so a new message lets the ones ahead of it be tried again.
   */
  triedBefore?: ReadonlyMap<string, number>;
}

/** What Theorem's own inbox holds: ended background calls and the person's messages. */
export type OwnItem = LateResultItem | PersonMessage;

/** Whether `item` is a person's message. */
export function isPersonMessage(item: OwnItem): item is PersonMessage {
  return item.kind === 'person_message';
}

/**
 * A steer as a client posts it (a checked `TheoremSteerRequest`) as an inbox item: its id is the
 * client's, and a reply names it in `stage.injected` once it lands. A message with no text and no
 * file is refused. A message of answers has no text of its own: `answersText` is its words, which
 * the host wrote from the card it holds (`checkMessage`, or the intake's `sent.answersText`).
 */
export function personMessageOf(
  steer: Pick<TheoremSteerRequest, 'id' | 'input'>,
  refText?: RefText,
  answersText?: string,
): PersonMessage {
  const { attachments, voice, answers } = steer.input;
  if (answers && answersText === undefined) {
    // labels-exempt: internal diagnostic; the user reads error.request
    throw new TheoremError('request', 'a steer of answers needs the words the host wrote for them');
  }
  const userParts = messageParts(steer.input.parts);
  const text = answers
    ? answersText
    : steer.input.parts
      ? textOfParts(userParts ?? steer.input.parts, refText)
      : steer.input.text;
  const messages = appendUserDraftToHistory(
    [],
    { ...(text === undefined ? {} : { text }) },
    { ...(attachments ? { attachments } : {}), ...(voice ? { voice } : {}) },
  );
  // labels-exempt: internal diagnostic; the user reads the error kind's (or copy key's) wording
  if (!messages.length) throw new TheoremError('request', 'a steer needs text or a file');
  return {
    id: steer.id,
    kind: 'person_message',
    handovers: [],
    messages,
    ...(userParts ? { userParts } : {}),
    ...(answers ? { answers } : {}),
  };
}

/** The person's messages the session inbox keeps in memory, by session and conversation. */
export type MessageShelf = Map<string, Map<string, PersonMessage>>;

/** The stop of replies run by this process, which Theorem's own inbox uses when the app gives none. */
export type MemoryHoldStop = HoldStop & {
  /** Whether a model run of a reply holding `conversation` is running now. */
  running(conversation: string): boolean;
};

type RunningHold = { stopped: boolean; settle: Set<(stopped: boolean) => void> };

/** Creates the memory stop. A stop asked reaches every model run of the conversation under way. */
function createMemoryHoldStop(): MemoryHoldStop {
  const holds = new Map<string, Map<string, RunningHold>>();
  const holdOf = (conversation: string, hold: string): RunningHold => {
    const byHold = holds.get(conversation) ?? new Map<string, RunningHold>();
    holds.set(conversation, byHold);
    const running = byHold.get(hold) ?? { stopped: false, settle: new Set() };
    byHold.set(hold, running);
    return running;
  };
  const drop = (conversation: string, hold: string) => {
    const byHold = holds.get(conversation);
    byHold?.delete(hold);
    if (byHold?.size === 0) holds.delete(conversation);
  };
  return {
    running: (conversation) => (holds.get(conversation)?.size ?? 0) > 0,
    ask(conversation) {
      const byHold = holds.get(conversation);
      if (!byHold?.size) return Promise.resolve(false);
      for (const running of byHold.values()) {
        running.stopped = true;
        for (const settle of running.settle) settle(true);
        running.settle.clear();
      }
      return Promise.resolve(true);
    },
    stopped(conversation, hold, over) {
      const running = holdOf(conversation, hold);
      if (running.stopped) return Promise.resolve(true);
      return new Promise((resolve) => {
        running.settle.add(resolve);
        over.addEventListener(
          'abort',
          () => {
            running.settle.delete(resolve);
            resolve(false);
          },
          { once: true },
        );
      });
    },
    clear(conversation, hold) {
      const running = holds.get(conversation)?.get(hold);
      for (const settle of running?.settle ?? []) settle(false);
      drop(conversation, hold);
      return Promise.resolve();
    },
  };
}

/** What every request of one handler shares: the memory the own inbox keeps. */
export type OwnInbox = {
  /** The messages a stored chat's session inbox tells beside the decider's late results. */
  shelf: MessageShelf;
  /** The inbox of each run of a chat that keeps no conversation, by session and `turnId`, while it runs. */
  runs: Map<string, MemoryInbox<OwnItem>>;
  /** The conversation each running reply of a stored chat holds, by session and the page's `turnId`. */
  turns: Map<string, string>;
  /**
   * The tool calls and stage lines of each reply this process runs, by its conversation's id, while
   * it runs: a card the reply asked is read here before the reply's save holds it.
   */
  replies: Map<string, TurnEvent[]>;
  stop: MemoryHoldStop;
};

/** Creates the memory one handler's replies share. */
export function createOwnInbox(): OwnInbox {
  return {
    shelf: new Map(),
    runs: new Map(),
    turns: new Map(),
    replies: new Map(),
    stop: createMemoryHoldStop(),
  };
}

/** A stop whose names are scoped, so no scope reaches another's reply. */
export function scopedStop(stop: HoldStop, scope: string): HoldStop {
  return {
    ask: (name) => stop.ask(ownKey(scope, name)),
    stopped: (name, hold, over) => stop.stopped(ownKey(scope, name), hold, over),
    clear: (name, hold) => stop.clear(ownKey(scope, name), hold),
  };
}

/** The inbox of one run of a chat that keeps no conversation: Theorem's own, in memory, while it runs. */
export type RunInbox = { memory: MemoryInbox<OwnItem>; close(): void };

/**
 * Opens the inbox of the run `name` in `scope`. A person's message reaches it with `steerRun`,
 * and a reply under a hold of it (`namedRun`) takes it. `close` ends it; a message still waiting is lost.
 */
export function openRun(own: OwnInbox, scope: string, name: string, leaseMs: number): RunInbox {
  const key = ownKey(scope, name);
  const memory = createMemoryInbox<OwnItem>({ leaseMs });
  own.runs.set(key, memory);
  return { memory, close: () => own.runs.delete(key) };
}

/** Puts a person's message into the run `name` in `scope`. False when no such run is open. */
export function steerRun(
  own: OwnInbox,
  scope: string,
  name: string,
  message: PersonMessage,
): boolean {
  const memory = own.runs.get(ownKey(scope, name));
  if (!memory) return false;
  memory.arrive(name, message);
  return true;
}

/** The inbox's name for a conversation or a run in one session: no session reaches another's. */
export function ownKey(sessionId: string, name: string): string {
  return `${sessionId}\u0000${name}`;
}

/** Replies that may hand one message back, since the newest one arrived, before only a reply to a new message reads it. */
const HANDOVERS_PER_MESSAGE_COUNT = 2;

/**
 * The rule for what a reply takes: the first waiting message, one at each moment, and the
 * decider's choice among the late results. A wake or a follow-up takes no message once two
 * replies have handed the first one back since the newest arrived: a reply that never reads it
 * would be run for it again without end. The messages behind it wait too, so the model reads them
 * in the order they were sent. Each new message allows two more tries.
 */
export function ownPolicy(options: {
  decider?: LateResultsDecider;
  host: () => Promise<unknown>;
}): InboxPolicy<OwnItem> {
  const { decider } = options;
  return async (items, moment) => {
    const messages = items.filter(isPersonMessage);
    const first = messages.at(0);
    const before = (first && messages.at(-1)?.triedBefore?.get(first.id)) ?? 0;
    const tries = (first?.handovers.length ?? 0) - before;
    const message =
      moment.opening === 'message' || tries < HANDOVERS_PER_MESSAGE_COUNT ? first : undefined;
    const late = items.filter((item): item is LateResultItem => item.kind === 'late_result');
    const choice = decider
      ? await decider.policy(late, { ...moment, host: await options.host() })
      : { tell: [] };
    return {
      tell: [...(message ? [message.id] : []), ...choice.tell],
      ...(choice.giveUp ? { giveUp: choice.giveUp } : {}),
    };
  };
}

/** What a reply takes from its hold: late results for the kernel's source, messages for a stage. */
export type OwnReads = {
  late: LateResultsSource;
  stage: StageHandler;
  /**
   * The messages the reply opened with, handed over at once: a refusal answers them with no stage.
   * None when the reply answers a message of its own, which the refusal is about.
   */
  opened(): StageInject[];
  /** A guardrail refused the inject with this id. */
  refused(id: string): void;
  /**
   * The messages this reply is done with: those it took whose ids are among `landed`, and one a
   * guardrail refused. A refused one goes back to no reply, which would be refused for it again.
   */
  done(landed: readonly string[]): string[];
};

/**
 * One take of the hold at each moment, shared by the two readers: the kernel asks for late results,
 * and the stage handler for a message. Each reader reads a moment once. What a take gives waits
 * for its own reader, which may name the moment by another step or read it after a later take.
 */
export function ownReads(run: ReplyRun<OwnItem>): OwnReads {
  type Reader = 'late' | 'stage';
  type Moment = { taken: Promise<void>; read: Set<Reader> };
  const moments = new Map<string, Moment>();
  const waiting: { late: LateResultItem[]; stage: PersonMessage[] } = { late: [], stage: [] };
  let opening = true;
  const handed = new Set<string>();
  const refused = new Set<string>();
  const hand = ({ id, messages, userParts, answers }: PersonMessage): StageInject => {
    handed.add(id);
    return {
      id,
      messages,
      ...(userParts ? { userParts } : {}),
      ...(answers ? { answers } : {}),
    };
  };
  const take = async (at: TakeAt, first: boolean): Promise<void> => {
    for (const item of first ? run.opened : await run.take(at)) {
      if (isPersonMessage(item)) waiting.stage.push(item);
      else waiting.late.push(item);
    }
  };
  const read = async (who: Reader, at: TakeAt): Promise<void> => {
    // why: The kernel opens a turn's late results at step 0 and its `pre_turn` stage at step 1: one moment.
    const key = at.stage === 'pre_turn' ? at.stage : `${at.stage}:${at.step}`;
    let moment = moments.get(key);
    if (!moment || moment.read.has(who)) {
      const first = opening && at.stage === 'pre_turn';
      opening &&= !first;
      moment = { taken: take(at, first), read: new Set() };
      moments.set(key, moment);
    }
    moment.read.add(who);
    await moment.taken;
  };
  return {
    late: async ({ stage, step }) => {
      await read('late', { stage, step });
      return waiting.late.splice(0).map((item) => item.outcome);
    },
    stage: async ({ stage, step }) => {
      if (!isTurnInjectStage(stage)) return undefined;
      await read('stage', { stage, step });
      const message = waiting.stage.shift();
      return message && { injects: [hand(message)] };
    },
    opened: () =>
      run.opening === 'wake' || run.opening === 'follow_up'
        ? run.opened.filter(isPersonMessage).map(hand)
        : [],
    refused: (id) => {
      refused.add(id);
    },
    done: (landed) => [...handed].filter((id) => refused.has(id) || landed.includes(id)),
  };
}
