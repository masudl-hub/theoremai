import type { TurnEventOf } from '../kernel/turn-events.ts';
import type { Profile, TurnEvent } from '../kernel/types.ts';
import { audioDurationMs } from '../providers/shared/pcm.ts';
import { isStreamedCanaryEvent, type StreamedReplyEvent } from './canary.ts';
import { detectEvent, leakScopeOf, scopeOf } from './detect-at.ts';
import { readReply, refusalAfter, replyAfter, standingBlock } from './detect-reply.ts';
import { eventLeak, isPromptLeakHit, promptLeakReason, WITHHELD_REASON } from './egress.ts';
import type { GivenUrls } from './egress-urls.ts';
import { TheoremError } from './error.ts';
import { guardrailFromHits, guardrailTurnEvent } from './events.ts';
import { createMediaHoldClock, type MediaHoldClock, type MediaRelease } from './media-holds.ts';
import { resolveGuardrailPolicy } from './policy.ts';
import {
  createOutboundProgressiveGate,
  outboundProgressiveGate,
  type ProgressiveYieldGate,
  type ProgressiveYieldResult,
} from './progressive-yield.ts';
import { type ThoughtGuard, type ThoughtRelease, thoughtGuardFor } from './thought-guard.ts';
import type { OwnTools } from './tool-leak.ts';
import type { GuardrailContext, GuardrailHit, ResolvedGuardrailPolicy } from './types.ts';

/**
 * One piece of output not yet released: a reply-stream chunk covering
 * `[start, end)` of the gate's window, or media arriving at `start`, whose
 * `end` is where its covering transcript ends (`Infinity` until one arrives).
 */
export interface LiveHeldOutput {
  event: StreamedReplyEvent | TurnEventOf<'media'>;
  start: number;
  end: number;
  /** Media only: when the gate read it, and whether its own provider message carried transcript. */
  arrivedAt?: number;
  transcribed?: boolean;
}

/** The gate's state for one live session: its policy and context, the progressive gate, the output held, and how far reply text has been released. */
export interface LiveOutboundGateSession {
  policy: ResolvedGuardrailPolicy;
  context: GuardrailContext;
  gate: ProgressiveYieldGate | null;
  /** Reply chunks and media not yet released, in arrival order. */
  held: LiveHeldOutput[];
  /** Window offset the host has received reply text up to. */
  releasedTo: number;
  /** Stop releasing held output after a progressive egress hit. */
  withholdVisible: boolean;
  /** System-prompt leaks this cycle withheld. They pin the cycle's final verdict to block. */
  promptLeaks?: GuardrailHit[];
  /** Omits what in the session's thoughts leaks; carries from one cycle to the next. */
  thoughts?: ThoughtGuard;
  /** Milliseconds of audio this cycle released, counting only audio whose length its MIME type tells. */
  spokenMs: number;
  /** This cycle dropped audio longer than its transcript could say, and reported it. */
  unheard?: true;
  /** How long media waits in the gate, for the response's trace. */
  holds: MediaHoldClock;
}

/** What the gate does with a batch of a live model's events: `emit` what is released, `withhold` with an error, or stay `idle` when nothing is released yet. */
export type LiveOutboundBatchResult =
  | { action: 'emit'; events: TurnEvent[]; refused?: true }
  | { action: 'withhold'; error: TheoremError; events?: TurnEvent[] }
  | { action: 'idle' };

const UNTRANSCRIBED_HIT: GuardrailHit = { rule: 'live.untranscribed-audio', severity: 'high' };

// probed 2026-12-07: three live models took 49 to 69 ms of audio per transcript character in
// prose and up to 210 ms counting with pauses; no whole transcript fell more than 1.2 s behind
// 300 ms a character. One model also stopped transcribing mid-reply while its audio went on: a
// count to 30 spoken over 41 s was transcribed "One. Two. Three. Four.", one to 25 over 68 s "One.Two.".
/** The longest a transcript character takes to say, and the audio a cycle may run ahead of its transcript. */
const MAX_MS_PER_CHAR = 300;
const AUDIO_AHEAD_MS = 3000;

/** The canary and the system instruction are read for only while their detectors read somewhere (`scopeOf`). */
async function createLiveOutboundGateSession(
  profile: Profile,
  canary?: string,
  privateSystem?: readonly string[],
  givenUrls?: GivenUrls,
  ownTools?: OwnTools,
): Promise<LiveOutboundGateSession> {
  const policy = resolveGuardrailPolicy(profile.guardrails);
  const context: GuardrailContext = {
    stage: 'live_outbound',
    trust: 'untrusted',
    profileId: profile.id,
    ...leakScopeOf(policy.detect, { canary, privateSystem }),
    ...(profile.labels ? { labels: profile.labels } : {}),
    ...(givenUrls ? { givenUrls } : {}),
    ...(ownTools ? { ownTools } : {}),
  };
  const thoughts = await thoughtGuardFor(policy, context);
  return {
    policy,
    context,
    gate: await createOutboundProgressiveGate(policy, context, 'live_reply'),
    held: [],
    releasedTo: 0,
    withholdVisible: false,
    spokenMs: 0,
    holds: createMediaHoldClock(),
    ...(thoughts ? { thoughts } : {}),
  };
}

function resetCycle(session: LiveOutboundGateSession): void {
  for (const item of session.held) {
    if (item.arrivedAt !== undefined) session.holds.release(item.arrivedAt, 'dropped');
  }
  const carry = session.gate?.carryOut();
  session.gate = outboundProgressiveGate(session.policy, session.context, 'live_reply', carry);
  session.held = [];
  session.releasedTo = 0;
  session.withholdVisible = false;
  session.promptLeaks = undefined;
  session.spokenMs = 0;
  session.unheard = undefined;
}

function withholdResult(
  reason: string,
  hits: GuardrailHit[],
  prior: TurnEvent[] = [],
): LiveOutboundBatchResult {
  const guardrail = guardrailFromHits('live_outbound', 'untrusted', hits, 'block');
  return {
    action: 'withhold',
    error: new TheoremError('safety', reason),
    events: [...prior, ...(guardrail ? [guardrail] : [])],
  };
}

/** Window offset the gate has cleared for release. */
function clearedTo(gate: ProgressiveYieldGate): number {
  return gate.accumulated().length - gate.unreleased().length;
}

/**
 * Release held output up to window offset `to`: reply chunks as far as they
 * reach, media once the transcript covering it is cleared — or all of it when
 * the transcript is whole. Stops at the first item that cannot go yet, so the
 * host sees output in arrival order.
 */
function releaseHeld(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  to: number,
  into: TurnEvent[],
  cause: MediaRelease,
  transcriptWhole = false,
): void {
  const window = gate.accumulated();
  for (let item = session.held[0]; item !== undefined; item = session.held[0]) {
    const { event } = item;
    if (event.type !== 'media') {
      const from = Math.max(item.start, session.releasedTo);
      const upTo = Math.min(item.end, to);
      if (upTo > from) {
        into.push({ ...event, text: window.slice(from, upTo) });
        session.releasedTo = upTo;
      }
    }
    if (item.end > to && !(transcriptWhole && event.type === 'media')) {
      return;
    }
    if (event.type === 'media') {
      const spoken = speakIfTranscribed(session, gate, event, into);
      if (item.arrivedAt !== undefined) {
        session.holds.release(
          item.arrivedAt,
          !spoken ? 'dropped' : item.transcribed ? 'same_message' : cause,
        );
      }
    }
    session.held.shift();
  }
}

/**
 * Release `event` unless it would take the cycle's audio past what its transcript read so far
 * could say: then the provider stopped transcribing while it went on speaking, so the audio is
 * dropped and the cycle reports `live.untranscribed-audio` once.
 */
function speakIfTranscribed(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  event: TurnEventOf<'media'>,
  into: TurnEvent[],
): boolean {
  const ms = audioDurationMs(event.media);
  if (ms === undefined) {
    into.push(event);
    return true;
  }
  const said = gate.accumulated().length * MAX_MS_PER_CHAR + AUDIO_AHEAD_MS;
  if (session.spokenMs + ms <= said) {
    session.spokenMs += ms;
    into.push(event);
    return true;
  }
  if (session.unheard) return false;
  session.unheard = true;
  const guardrail = guardrailFromHits('live_outbound', 'untrusted', [UNTRANSCRIBED_HIT], 'block');
  if (guardrail) into.push(guardrail);
  return false;
}

/**
 * Apply a progressive scan result. Clean: release what the gate cleared.
 * Blocked: the rest of the cycle is withheld for its verdict.
 */
function applyScan(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  result: ProgressiveYieldResult,
  into: TurnEvent[],
  cause: MediaRelease,
): void {
  if (!result.blocked) {
    const found = result.found && detectEvent('live_reply', result.found);
    if (found) into.push(guardrailTurnEvent(found));
    releaseHeld(session, gate, clearedTo(gate), into, cause);
    return;
  }
  const leaks = result.hits.filter(isPromptLeakHit);
  if (leaks.length > 0) {
    session.promptLeaks = leaks;
  }
  session.withholdVisible = true;
  // why: A detector's stop is reported once, by the verdict on the whole reply.
  const guardrail = result.boundary
    ? undefined
    : guardrailFromHits('live_outbound', 'untrusted', result.hits, 'block');
  if (guardrail) {
    into.push(guardrail);
  }
}

/** Scan and release everything held (a non-reply event, or the end of the cycle). */
function flushHeld(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  into: TurnEvent[],
): void {
  if (session.withholdVisible || session.held.length === 0) {
    return;
  }
  applyScan(session, gate, gate.flush(), into, 'turn_event');
}

/** Media waits behind the reply before it, so speech is heard only after its transcript clears the scan. */
function holdMedia(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  event: TurnEventOf<'media'>,
  transcribed: boolean,
): void {
  const at = gate.accumulated().length;
  session.held.push({
    event,
    start: at,
    end: transcribed ? at : Number.POSITIVE_INFINITY,
    arrivedAt: session.holds.arrive(transcribed),
    transcribed,
  });
}

/** The media still waiting for a transcript chunk is covered by this one. */
function coverMedia(session: LiveOutboundGateSession, end: number): void {
  for (let i = session.held.length - 1; i >= 0; i -= 1) {
    const item = session.held[i];
    if (item === undefined || item.end !== Number.POSITIVE_INFINITY) {
      return;
    }
    item.end = end;
  }
}

function holdStreamChunk(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  event: StreamedReplyEvent,
  into: TurnEvent[],
): void {
  const text = event.text ?? '';
  if (!text) {
    return;
  }
  const start = gate.accumulated().length;
  coverMedia(session, start + text.length);
  session.held.push({ event, start, end: start + text.length });
  const result = gate.process(text);
  // why: A withheld cycle keeps feeding the window so finalize judges the whole of it.
  if (!session.withholdVisible) applyScan(session, gate, result, into, 'transcript');
}

/** Passes one provider message's events through the outbound gate: reply text and audio are held until the egress checks clear them, a prompt leak, or egress hit withholds, and thoughts go through the thought guard. */
function processLiveOutboundBatch(
  session: LiveOutboundGateSession,
  events: TurnEvent[],
): LiveOutboundBatchResult {
  const toEmit: TurnEvent[] = [];
  const { gate } = session;
  if (!gate) {
    // why: Nothing reads the reply, but a thought is read at its own boundary.
    for (const event of events) {
      if (event.type === 'media') session.holds.release(session.holds.arrive(true), 'same_message');
    }
    const { thoughts } = session;
    if (!thoughts) return emitOrIdle(events);
    return emitOrIdle(
      events.flatMap((event) =>
        event.type === 'thought' ? thoughtEvents(thoughts.push(event.text), event) : [event],
      ),
    );
  }

  // why: One batch is one provider message: its transcript is its audio's.
  let transcribed = false;
  for (const event of events) {
    if (isStreamedCanaryEvent(event)) {
      transcribed ||= Boolean(event.text);
      holdStreamChunk(session, gate, event, toEmit);
      continue;
    }

    if (event.type === 'media') {
      holdMedia(session, gate, event, transcribed);
      // why: Media not yet held until the next event can release it now.
      if (!session.withholdVisible) {
        releaseHeld(session, gate, clearedTo(gate), toEmit, 'transcript');
      }
      continue;
    }

    flushHeld(session, gate, toEmit);
    if (isGenerationComplete(event)) {
      releaseSpoken(session, gate, toEmit);
    }

    // why: The model's tool call is read at its `tool_arguments` boundary.
    const leak =
      event.type === 'tool'
        ? undefined
        : eventLeak(event, session.context, session.policy.detect, 'live_reply');
    if (leak?.stop) {
      return withholdResult(promptLeakReason(leak.hits), leak.hits, toEmit);
    }
    if (leak) {
      const flagged = detectEvent('live_reply', { action: 'flag', hits: leak.hits });
      if (flagged) toEmit.push(guardrailTurnEvent(flagged));
    }

    if (event.type === 'thought' && session.thoughts) {
      toEmit.push(...thoughtEvents(session.thoughts.push(event.text), event));
      continue;
    }
    toEmit.push(event);
  }

  return emitOrIdle(toEmit);
}

/** What a thought guard released, after the event saying what it omitted from it. */
function thoughtEvents(
  { text, hits, found }: ThoughtRelease,
  event: TurnEventOf<'thought'>,
): TurnEvent[] {
  const detected = found && detectEvent('thought', found);
  const guardrail = guardrailFromHits('thought', 'untrusted', hits, 'redact');
  return [
    ...(detected ? [guardrailTurnEvent(detected)] : []),
    ...(guardrail ? [guardrail] : []),
    ...(text ? [{ ...event, text }] : []),
  ];
}

function isGenerationComplete(event: TurnEvent): boolean {
  return event.type === 'done' && event.stop?.kind === 'generation_complete';
}

/**
 * The model finished speaking: its transcript is whole and cleared, so the
 * audio after its last chunk goes too. A cycle with no transcript keeps its
 * audio for `dropUntranscribed`; a withheld cycle keeps it for the verdict.
 */
function releaseSpoken(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  into: TurnEvent[],
): void {
  const whole = gate.accumulated().length;
  if (session.withholdVisible || whole === 0 || clearedTo(gate) < whole) {
    return;
  }
  releaseHeld(session, gate, whole, into, 'generation_complete', true);
}

function emitOrIdle(events: TurnEvent[]): LiveOutboundBatchResult {
  return events.length === 0 ? { action: 'idle' } : { action: 'emit', events };
}

/**
 * Live has no repair loop. `guardrails.detect` reads the cycle's whole
 * transcript. Allow releases what is still held; redact and refuse replace it
 * with text (held audio is dropped); block withholds it as a `safety` error.
 */
function finalEgressVerdict(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
  prior: TurnEvent[],
): LiveOutboundBatchResult {
  const { detect, blockedReply } = session.policy;
  const read = readReply({ text: gate.accumulated() }, detect, {
    boundary: 'live_reply',
    ...(session.withholdVisible ? { reportedTo: clearedTo(gate) } : {}),
    scope: scopeOf(session.policy, session.context),
  });
  /** The part of the cycle's reply the host already has. */
  const shown = gate.accumulated().slice(0, session.releasedTo);
  const stopped = standingBlock(read, session.promptLeaks);
  // why: A detector's block is reported by its own event, which names the boundary.
  const judged =
    stopped && stopped !== read.blocked
      ? guardrailFromHits('live_outbound', 'untrusted', stopped, 'block')
      : undefined;
  const events = [...prior, ...read.events.map(guardrailTurnEvent), ...(judged ? [judged] : [])];

  if (stopped) {
    // why: Live never rewrites: audio already spoken cannot be taken back for another try.
    if (blockedReply.onBlock === 'refuse') {
      const text = refusalAfter(shown, session.context.labels);
      return { action: 'emit', events: [...events, { type: 'text', text }], refused: true };
    }
    return {
      action: 'withhold',
      error: new TheoremError('safety', WITHHELD_REASON.egress),
      events,
    };
  }
  if (read.rewritten) {
    // why: The audio says what the transcript did: only the replaced text goes out.
    const text = replyAfter(shown, read.payload.text);
    return { action: 'emit', events: [...events, { type: 'text', text }] };
  }
  releaseHeld(session, gate, gate.accumulated().length, events, 'finalize', true);
  return emitOrIdle(events);
}

/**
 * A cycle that held audio but produced no transcript: nothing checked the
 * audio, so it is dropped and reported, never released.
 */
function dropUntranscribed(session: LiveOutboundGateSession, events: TurnEvent[]): TurnEvent[] {
  if (session.held.length === 0) {
    return events;
  }
  const guardrail = guardrailFromHits('live_outbound', 'untrusted', [UNTRANSCRIBED_HIT], 'block');
  return guardrail ? [...events, guardrail] : events;
}

function finalizeCycle(
  session: LiveOutboundGateSession,
  gate: ProgressiveYieldGate,
): LiveOutboundBatchResult {
  const events: TurnEvent[] = [];
  flushHeld(session, gate, events);
  if (!gate.accumulated()) {
    return emitOrIdle(dropUntranscribed(session, events));
  }
  return finalEgressVerdict(session, gate, events);
}

/** Call once after the provider has finished the cycle; it also starts the next one. */
function finalizeLiveOutboundTurn(session: LiveOutboundGateSession): LiveOutboundBatchResult {
  const thought = session.thoughts
    ? thoughtEvents(session.thoughts.flush(), { type: 'thought', text: '' })
    : [];
  if (!session.gate) return emitOrIdle(thought);
  const result = finalizeCycle(session, session.gate);
  resetCycle(session);
  if (thought.length === 0) return result;
  if (result.action === 'idle') return { action: 'emit', events: thought };
  return { ...result, events: [...thought, ...(result.events ?? [])] };
}

/** Drop the cycle's held output when the user interrupts mid-turn. */
function abortLiveOutboundTurn(session: LiveOutboundGateSession): void {
  session.thoughts?.flush();
  resetCycle(session);
}

export {
  abortLiveOutboundTurn,
  createLiveOutboundGateSession,
  finalizeLiveOutboundTurn,
  processLiveOutboundBatch,
};
