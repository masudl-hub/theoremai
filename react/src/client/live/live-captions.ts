import type { TurnEvent } from '@theoremjs/agents';
import { foldTurnEvents, type TranscriptBlock } from '@theoremjs/agents/interface';

/** What the agent did between its lines of speech: the events the chat folds into a reply's work. */
export type LiveWorkEvent = Extract<
  TurnEvent,
  { type: 'thought' | 'tool' | 'client_renderable' | 'citation' }
>;

/**
 * The session's line a caption belongs to. `named`: the session sent the line's id in a `line`
 * event before its first word or step, and the host keeps the line under it. `unnamed`: the session
 * sent none (it keeps no lines, or it is older than the `line` event), or the line was typed on
 * this page, which no `line` event names.
 */
export type LiveLineRef = { kind: 'named'; id: string } | { kind: 'unnamed' };

const UNNAMED: LiveLineRef = { kind: 'unnamed' };

/** A line of speech, or the work the agent did before its next one, in the session's line `line`. */
export type LiveCaptionTurn =
  | { id: string; line: LiveLineRef; role: 'user' | 'agent'; text: string }
  | { id: string; line: LiveLineRef; role: 'work'; events: LiveWorkEvent[] };

/** A tool step that has ended: its call, its name, and its done-tense activity label when it has one. */
export type LiveFinishedStep = { callId: string; name: string; activityPast?: string };

export type LiveCaptionState = {
  turns: LiveCaptionTurn[];
  interimUser: string;
  interimAgent: string;
  /** The agent has worked and its reply has not ended. */
  working: boolean;
  /** The step that ended last in this call, by when it ended; `null` before one has. */
  lastFinished: LiveFinishedStep | null;
  /** Each side's open line: the last one a `line` event named for it, else `unnamed`. */
  openLines: { user: LiveLineRef; agent: LiveLineRef };
};

export type ApplyLiveTranscriptOptions = {
  /** Commit as a new turn even when the last turn shares the same role (explicit text send). */
  forceNew?: boolean;
};

export function emptyLiveCaptionState(): LiveCaptionState {
  return {
    turns: [],
    interimUser: '',
    interimAgent: '',
    working: false,
    lastFinished: null,
    openLines: { user: UNNAMED, agent: UNNAMED },
  };
}

function sameLine(a: LiveLineRef, b: LiveLineRef): boolean {
  return a.kind === 'named' ? b.kind === 'named' && a.id === b.id : b.kind === 'unnamed';
}

/**
 * Where a turn of `role` in `line` adds to: a named line's last turn when it is of that role,
 * else the last turn when it is of that role and line; -1 starts a new turn.
 */
function openTurnIndex(
  turns: readonly LiveCaptionTurn[],
  role: LiveCaptionTurn['role'],
  line: LiveLineRef,
): number {
  const at =
    line.kind === 'named'
      ? turns.findLastIndex((turn) => sameLine(turn.line, line))
      : turns.length - 1;
  const turn = turns[at];
  return turn !== undefined && turn.role === role && sameLine(turn.line, line) ? at : -1;
}

/** Keep this call's lines so the next call starts below a divider. A call with no lines adds nothing. */
export function stashLiveCaptionCall(
  past: LiveCaptionTurn[][],
  turns: readonly LiveCaptionTurn[],
): LiveCaptionTurn[][] {
  if (turns.length === 0) return past;
  return [...past, [...turns]];
}

function mergeInterimWithFinal(interim: string, final: string): string {
  if (!interim) return final;
  if (!final) return interim;
  if (final.startsWith(interim) || interim.startsWith(final)) {
    return final.length >= interim.length ? final : interim;
  }
  return appendTurnText(interim, final);
}

function appendTurnText(existing: string, chunk: string): string {
  if (!existing) return chunk;
  if (!chunk) return existing;
  const needsSpace =
    !existing.endsWith(' ') &&
    !chunk.startsWith(' ') &&
    !/^\s/.test(chunk) &&
    !/^[\s.,!?;:]/.test(chunk);
  return needsSpace ? `${existing} ${chunk}` : `${existing}${chunk}`;
}

function nextTurnId(state: LiveCaptionState): string {
  return `${String(Date.now())}-${String(state.turns.length)}`;
}

/**
 * Fold streaming ASR deltas into turn-by-turn caption lines.
 * In a named line, final chunks append to the line's last turn when it is speech of the same
 * side, wherever it stands. Without one, they append to the last turn when it is the same side;
 * a side switch starts a new turn. A typed send (`forceNew`) always starts its own, unnamed.
 */
export function applyLiveTranscript(
  state: LiveCaptionState,
  text: string,
  isUser: boolean,
  interim?: boolean,
  options?: ApplyLiveTranscriptOptions,
): LiveCaptionState {
  if (!text) return state;

  if (interim) {
    return isUser ? { ...state, interimUser: text } : { ...state, interimAgent: text };
  }

  const role = isUser ? 'user' : 'agent';
  const turns = [...state.turns];
  const line = options?.forceNew ? UNNAMED : state.openLines[role];
  const at = options?.forceNew ? -1 : openTurnIndex(turns, role, line);
  const open = turns[at];
  const interimText = isUser ? state.interimUser : state.interimAgent;

  if (open !== undefined && open.role !== 'work') {
    turns[at] = { ...open, text: appendTurnText(open.text, text) };
  } else {
    const committed = options?.forceNew ? text : mergeInterimWithFinal(interimText, text);
    turns.push({ id: nextTurnId(state), line, role, text: committed });
  }

  return {
    ...state,
    turns,
    interimUser: isUser ? '' : state.interimUser,
    interimAgent: isUser ? state.interimAgent : '',
  };
}

function isWorkEvent(event: TurnEvent): event is LiveWorkEvent {
  return (
    event.type === 'thought' ||
    event.type === 'tool' ||
    event.type === 'client_renderable' ||
    event.type === 'citation'
  );
}

/** The work that made the call `callId`: where the call's later events go. -1 when no work made it. */
function callWorkIndex(turns: readonly LiveCaptionTurn[], callId: string): number {
  return turns.findIndex(
    (turn) =>
      turn.role === 'work' &&
      turn.events.some((made) => made.type === 'tool' && made.tool.callId === callId),
  );
}

/** Which turn takes `event`: `turns.length` starts a new one, -1 leaves the event out. */
function workIndex(
  turns: readonly LiveCaptionTurn[],
  event: LiveWorkEvent,
  line: LiveLineRef,
): number {
  if (event.type === 'tool' && event.tool.phase !== undefined) {
    // why: The call view's dialog asks a gate's question; the transcript's card would ask it twice.
    return event.tool.phase === 'gate' ? -1 : callWorkIndex(turns, event.tool.callId);
  }
  if (event.type === 'client_renderable') {
    // why: What a call draws again takes the place of what the first call drew, in an earlier line too.
    return callWorkIndex(turns, event.replaces ?? event.callId);
  }
  const at = openTurnIndex(turns, 'work', line);
  // why: The thought guard releases a held blank tail after the speech; it is not work of its own.
  if (event.type === 'thought' && !(at !== -1 ? event.text : event.text.trim())) return -1;
  return at !== -1 ? at : turns.length;
}

/** The step `event` ends, or null when it ends none. A step ends complete, failed or cancelled. */
function finishedStep(event: LiveWorkEvent): LiveFinishedStep | null {
  if (event.type !== 'tool') return null;
  const { tool } = event;
  if (tool.phase === 'cancel') return { callId: tool.callId, name: tool.name };
  if (tool.phase !== 'complete' && tool.phase !== 'error') return null;
  const step = { callId: tool.callId, name: tool.name };
  return tool.activityPast === undefined ? step : { ...step, activityPast: tool.activityPast };
}

/**
 * Fold a live turn event into the captions. A `line` event opens its side's line under its id. A
 * thought, a tool call, or a citation joins the agent's open line's work, else starts it; a tool
 * call's later events go to the work that made the call, and what it made for the person to the
 * work of the call that first drew it. `done` ends the reply. A step that ends
 * becomes `lastFinished`.
 */
export function applyLiveTurnEvent(state: LiveCaptionState, event: TurnEvent): LiveCaptionState {
  if (event.type === 'done') return state.working ? { ...state, working: false } : state;
  if (event.type === 'line') {
    const side = event.line.role === 'user' ? 'user' : 'agent';
    const named: LiveLineRef = { kind: 'named', id: event.line.id };
    return { ...state, openLines: { ...state.openLines, [side]: named } };
  }
  if (!isWorkEvent(event)) return state;
  const lastFinished = finishedStep(event) ?? state.lastFinished;
  const line = state.openLines.agent;
  const at = workIndex(state.turns, event, line);
  if (at === -1) return lastFinished === state.lastFinished ? state : { ...state, lastFinished };
  const turns = [...state.turns];
  const work = turns[at];
  turns[at] =
    work?.role === 'work'
      ? { ...work, events: [...work.events, event] }
      : { id: nextTurnId(state), line, role: 'work', events: [event] };
  return { ...state, turns, working: true, lastFinished };
}

/** A line as the chat's blocks: speech is one, work is what the chat folds its events into. */
function turnBlocks(turn: LiveCaptionTurn): TranscriptBlock[] {
  if (turn.role === 'work') return foldTurnEvents(turn.events, { idPrefix: turn.id });
  return [{ id: turn.id, kind: turn.role === 'user' ? 'user-text' : 'text', text: turn.text }];
}

/** How much of a broken-off line the next one must repeat to count as starting it again. */
const RESTART_MATCH = 24;

function sharedStart(a: string, b: string): number {
  let length = 0;
  while (length < a.length && length < b.length && a[length] === b[length]) length += 1;
  return length;
}

/** The later line opens with the same words as the earlier one, or with all of it when it is short. */
function restarts(earlier: string, later: string): boolean {
  const start = earlier.trim();
  return sharedStart(start, later.trim()) >= Math.min(start.length, RESTART_MATCH);
}

/**
 * Drops speech the agent broke off and began again in the same reply, which a
 * tool call mid-sentence makes it do: the line that starts over replaces it.
 */
function withoutRestarts(lines: readonly LiveCaptionTurn[]): LiveCaptionTurn[] {
  return lines.filter((line, index) => {
    if (line.role !== 'agent') return true;
    const after = lines.slice(index + 1);
    const nextUser = after.findIndex((later) => later.role === 'user');
    const reply = nextUser === -1 ? after : after.slice(0, nextUser);
    return !reply.some((later) => later.role === 'agent' && restarts(line.text, later.text));
  });
}

export type LiveCaptionTranscript = {
  blocks: TranscriptBlock[];
  /** The first block of each call after the first: where one call's captions end and the next begin. */
  callStarts: string[];
};

/** This call's turns, then the words still being heard, each in its side's open line. */
function turnsWithInterim({
  turns,
  interimUser,
  interimAgent,
  openLines,
}: LiveCaptionState): LiveCaptionTurn[] {
  const current = [...turns];
  if (interimUser)
    current.push({ id: 'interim-user', line: openLines.user, role: 'user', text: interimUser });
  if (interimAgent)
    current.push({ id: 'interim-agent', line: openLines.agent, role: 'agent', text: interimAgent });
  return current;
}

/** Captions as the chat's transcript blocks: past calls, this call, then the lines still being heard. */
export function liveCaptionTranscript(
  pastCalls: readonly (readonly LiveCaptionTurn[])[],
  captions: LiveCaptionState,
): LiveCaptionTranscript {
  const current = turnsWithInterim(captions);
  const calls = [
    ...pastCalls.map((call, index) =>
      call.map((turn) => ({ ...turn, id: `${String(index)}:${turn.id}` })),
    ),
    current,
  ]
    .map((call) => withoutRestarts(call).flatMap(turnBlocks))
    .filter((call) => call.length > 0);
  return {
    blocks: calls.flat(),
    callStarts: calls.slice(1).map((call) => call[0].id),
  };
}

/** One of this call's lines the session named, as the chat's blocks: its words and its work, in order. */
export type LiveCaptionLine = { id: string; role: 'user' | 'agent'; blocks: TranscriptBlock[] };

/**
 * This call's named lines, each once, in the order they opened, with the words still being heard
 * in their line. A host that keeps the call's lines matches them to its own by `id`. Unnamed
 * turns are left out: no line of the host's can be theirs.
 */
export function liveCaptionLines(captions: LiveCaptionState): LiveCaptionLine[] {
  const lines = new Map<string, LiveCaptionLine>();
  for (const turn of withoutRestarts(turnsWithInterim(captions))) {
    if (turn.line.kind === 'unnamed') continue;
    const role = turn.role === 'user' ? 'user' : 'agent';
    const line = lines.get(turn.line.id) ?? { id: turn.line.id, role, blocks: [] };
    lines.set(turn.line.id, { ...line, blocks: [...line.blocks, ...turnBlocks(turn)] });
  }
  return [...lines.values()];
}

/** The agent is mid-reply: a line of its speech is still arriving, or it is working. */
export function liveCaptionStreaming({ working, interimAgent }: LiveCaptionState): boolean {
  return interimAgent !== '' || working;
}

/** Clear streaming partials when a live turn completes or is interrupted. */
export function clearLiveCaptionInterim(state: LiveCaptionState): LiveCaptionState {
  if (!state.interimUser && !state.interimAgent) return state;
  return { ...state, interimUser: '', interimAgent: '' };
}

export function latestLiveCaptionTurnId(state: LiveCaptionState): string | null {
  return state.turns.at(-1)?.id ?? null;
}
