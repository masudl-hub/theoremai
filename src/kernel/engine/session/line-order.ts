import { audioDurationMs } from '../../../providers/shared/pcm.ts';
import type { LiveLineEvent, LiveLineWork } from './mod.ts';

/**
 * Where a piece of work stood in its line's speech when it reached the session: the audio the
 * provider had sent for the line before it, the line's words the session had then, and the words
 * it had when the provider's audio went on after it.
 */
export interface WorkMark {
  audioBefore: number;
  chars: number;
  resumedChars?: number;
}

/** A model line as the session received it: its events in that order, a mark for each piece of work, and all the audio the line got. */
export interface ReceivedLine {
  events: readonly LiveLineEvent[];
  marks: ReadonlyMap<LiveLineWork, WorkMark>;
  audio: number;
}

// why: a sentence ends at its stop and any closing quote or bracket, before a space, the end, or
// a capital letter: a transcript can join two sentences with no space ("life.Summer").
const SENTENCE_END = /[.!?…]+["'”’)\]]*(?=\s|$|\p{Lu})/gu;

/** The first offset at or after `at` where no sentence is still open: `at` itself when only spaces follow a sentence's end before it. */
function sentenceEndFrom(text: string, at: number): number {
  if (at >= text.length) return text.length;
  if (at === 0 || /^\s*$/.test(text.slice(lastEndBefore(text, at), at))) return at;
  SENTENCE_END.lastIndex = at;
  const next = SENTENCE_END.exec(text);
  return next ? next.index + next[0].length : text.length;
}

function lastEndBefore(text: string, at: number): number {
  let end = 0;
  SENTENCE_END.lastIndex = 0;
  for (let found = SENTENCE_END.exec(text); found; found = SENTENCE_END.exec(text)) {
    const after = found.index + found[0].length;
    if (after > at) break;
    end = after;
  }
  return end;
}

/**
 * Where in the line's words a piece of work goes. With no audio in the line, or none before it,
 * where it was received. With no audio after it, after every word. Else after the larger of two counts of words: those received
 * before it or before the provider's audio went on after it, and the line's words in the share of
 * its audio that came before it. Then at the end of the sentence that point falls in.
 */
function placeWork(text: string, mark: WorkMark, audio: number, floor: number): number {
  if (audio <= 0) return Math.max(floor, mark.chars);
  if (mark.audioBefore >= audio) return text.length;
  // why: before any audio nothing was said yet; words that came first are of audio after it.
  if (mark.audioBefore <= 0) return Math.max(floor, mark.chars);
  const estimate = Math.round((text.length * mark.audioBefore) / audio);
  return sentenceEndFrom(text, Math.max(floor, mark.chars, mark.resumedChars ?? 0, estimate));
}

/**
 * A model line in the order it was spoken. Its words keep their order. Each piece of work goes
 * after the words the model had spoken when it took it, measured by the audio before it, and
 * moves to the end of the sentence it would split. A line with no audio, or work with no mark,
 * keeps the order received.
 */
export function orderLineAsSpoken(line: ReceivedLine): LiveLineEvent[] {
  const text = line.events.map((event) => (event.type === 'text' ? event.text : '')).join('');
  const placed: { at: number; work: LiveLineWork }[] = [];
  let received = 0;
  let floor = 0;
  for (const event of line.events) {
    if (event.type === 'text') {
      received += event.text.length;
      continue;
    }
    const mark = line.marks.get(event);
    const at = mark ? placeWork(text, mark, line.audio, floor) : Math.max(floor, received);
    floor = at;
    placed.push({ at, work: event });
  }
  const ordered: LiveLineEvent[] = [];
  let from = 0;
  for (const { at, work } of placed) {
    if (at > from) ordered.push({ type: 'text', text: text.slice(from, at) });
    from = Math.max(from, at);
    ordered.push(work);
  }
  if (from < text.length) ordered.push({ type: 'text', text: text.slice(from) });
  return ordered;
}

/** Audio the provider sent, in milliseconds where its MIME type tells them, and in chunks. */
interface AudioHeard {
  ms: number;
  chunks: number;
}

/** A piece of work's place in its line, in both audio measures until the line picks one. */
interface PendingMark {
  heard: AudioHeard;
  chars: number;
  resumedChars?: number;
}

/**
 * The speech of the model's line, as the provider sent it: `hear` reads each batch before the
 * outbound gate, which may hold audio past the work after it, with the line's words so far. `mark` places a piece of work the
 * session received; `order` closes the line in the order it was spoken and starts the next.
 */
export interface LineSpeech {
  hear(events: readonly { type: string }[], lineChars: number): void;
  mark(work: LiveLineWork, chars: number): void;
  order(events: readonly LiveLineEvent[]): LiveLineEvent[];
}

const WORK_TYPES = new Set(['thought', 'tool', 'citation']);

function isAudio(event: {
  type: string;
}): event is { type: 'media'; media: { mimeType: string; data: string } } {
  return (
    event.type === 'media' &&
    (event as { media?: { mimeType?: string } }).media?.mimeType?.startsWith('audio/') === true
  );
}

export function createLineSpeech(): LineSpeech {
  let heard: AudioHeard = { ms: 0, chunks: 0 };
  let marks = new Map<LiveLineWork, PendingMark>();
  /** Work whose line has had no audio since it. */
  let awaitingAudio: PendingMark[] = [];
  /** The audio before the current batch's first work, and whether audio followed that work in the batch. */
  let batch: { heard: AudioHeard; audioAfter: boolean } = { heard, audioAfter: false };
  return {
    hear(events, lineChars) {
      let before: AudioHeard | undefined;
      let audioAfter = false;
      for (const event of events) {
        if (before === undefined && WORK_TYPES.has(event.type)) before = { ...heard };
        if (!isAudio(event)) continue;
        if (before) audioAfter = true;
        for (const pending of awaitingAudio) pending.resumedChars = lineChars;
        awaitingAudio = [];
        heard = { ms: heard.ms + (audioDurationMs(event.media) ?? 0), chunks: heard.chunks + 1 };
      }
      batch = { heard: before ?? { ...heard }, audioAfter };
    },
    mark(work, at) {
      const pending: PendingMark = { heard: batch.heard, chars: at };
      if (batch.audioAfter) pending.resumedChars = at;
      else awaitingAudio.push(pending);
      marks.set(work, pending);
    },
    order(events) {
      const byMs = heard.ms > 0;
      const measured = new Map<LiveLineWork, WorkMark>();
      for (const [work, pending] of marks) {
        measured.set(work, {
          audioBefore: byMs ? pending.heard.ms : pending.heard.chunks,
          chars: pending.chars,
          ...(pending.resumedChars === undefined ? {} : { resumedChars: pending.resumedChars }),
        });
      }
      const ordered = orderLineAsSpoken({
        events,
        marks: measured,
        audio: byMs ? heard.ms : heard.chunks,
      });
      heard = { ms: 0, chunks: 0 };
      marks = new Map();
      awaitingAudio = [];
      batch = { heard, audioAfter: false };
      return ordered;
    },
  };
}
