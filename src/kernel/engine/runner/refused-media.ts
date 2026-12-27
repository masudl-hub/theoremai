import { labelText } from '../../../guardrails/labels.ts';
import type { ProviderCheckpoint } from '../../checkpoint.ts';
import type { MediaRefused, RefusedMedia } from '../../turn-events.ts';
import type { InteractionPart, Profile, TurnHistoryMessage } from '../../types.ts';
import type { StepExecutionState } from './state.ts';

/** The files taken out of a call, and how to put them back if the retry without them fails too. */
export interface RefusedMediaTry {
  dropped: RefusedMedia[];
  said: string;
  originals: Map<number, TurnHistoryMessage>;
  /** The types the provider named, dropped wherever they stand; empty when it named none, and only then are `originals` kept. */
  named: Set<string>;
}

function isMedia(part: InteractionPart): boolean {
  return part.type !== 'text';
}

function holdsMedia(message: TurnHistoryMessage): boolean {
  return message.parts?.some(isMedia) === true;
}

/** why: a provider may name a refused type with parameters the message's file does not carry, or without them, so a type matches on its name alone. */
function typeKey(mimeType: string): string {
  return (mimeType.split(';')[0] ?? '').trim().toLowerCase();
}

/** invariant: a named `image/*` is every image, as a MIME wildcard is. */
function isNamed(part: InteractionPart, named: ReadonlySet<string>): boolean {
  if (!isMedia(part) || !('mimeType' in part)) return false;
  const type = typeKey(part.mimeType);
  return named.has(type) || named.has(`${type.split('/')[0] ?? ''}/*`);
}

function noteKey(mimeType: string, fromTool: boolean) {
  if (fromTool) return 'turn.media_refused_tool' as const;
  if (mimeType.startsWith('image/')) return 'turn.media_refused_image' as const;
  if (mimeType.startsWith('video/')) return 'turn.media_refused_video' as const;
  return 'turn.media_refused_file' as const;
}

/** The messages a refused call could do without: this turn's files, or else the conversation's. */
function refusedAt(state: StepExecutionState): number[] {
  const held = state.currentHistory.flatMap((message, at) => (holdsMedia(message) ? [at] : []));
  const thisTurn = held.filter((at) => at >= state.turnStart);
  return thisTurn.length > 0 ? thisTurn : held;
}

/**
 * Whether the next call has a file to go without: one of a named type, or with none named any
 * file, once a turn. A named type may come back, when a later tool returns another such file.
 */
export function canDropMedia(
  state: StepExecutionState,
  named: readonly string[] | undefined,
  tried: RefusedMediaTry | undefined,
): boolean {
  if (!named?.length) return !tried && state.currentHistory.some(holdsMedia);
  if (tried && tried.named.size === 0) return false;
  const types = new Set(named.map(typeKey));
  return state.currentHistory.some((message) =>
    message.parts?.some((part) => isNamed(part, types)),
  );
}

/**
 * Puts a note for each file, in its place in a tool's result and after the rest of a user's
 * message, so the model knows what it could not read: the files of each
 * type the provider named, wherever the conversation holds them, or else every file at
 * `refusedAt`.
 */
export function dropMedia(
  state: StepExecutionState,
  said: string,
  labels: Profile['labels'],
  named: readonly string[] | undefined,
  tried: RefusedMediaTry | undefined,
): RefusedMediaTry {
  const next: RefusedMediaTry = tried ?? {
    dropped: [],
    said: '',
    originals: new Map(),
    named: new Set(),
  };
  if (!next.said.includes(said)) next.said = next.said ? `${next.said}\n${said}` : said;
  const types = new Set((named ?? []).map(typeKey));
  for (const type of types) next.named.add(type);
  const drops = (part: InteractionPart) => (types.size > 0 ? isNamed(part, types) : isMedia(part));
  const at = types.size > 0 ? state.currentHistory.map((_, index) => index) : refusedAt(state);
  for (const index of at) {
    const message = state.currentHistory[index];
    if (!message?.parts?.some(drops)) continue;
    const from = index < state.turnStart ? 'history' : message.role === 'tool' ? 'tool' : 'input';
    if (types.size === 0) next.originals.set(index, message);
    const kept: InteractionPart[] = [];
    const notes: InteractionPart[] = [];
    for (const part of message.parts) {
      if (!drops(part) || part.type === 'text') {
        kept.push(part);
        continue;
      }
      next.dropped.push({ mimeType: part.mimeType, from });
      const text = labelText(noteKey(part.mimeType, message.role === 'tool'), {}, labels);
      // why: A host's history puts a user's files before their words, so a note in a file's place would read elsewhere next turn.
      (message.role === 'user' ? notes : kept).push({ type: 'text', text });
    }
    state.currentHistory[index] = { ...message, parts: [...kept, ...notes] };
  }
  return next;
}

/** The retry failed as well, and the files it went without come back. */
export function restoreMedia(state: StepExecutionState, tried: RefusedMediaTry): void {
  for (const [at, message] of tried.originals) state.currentHistory[at] = message;
}

/**
 * Leaves the files of the types an earlier turn's checkpoint names out of the history that turn's
 * state covers, before the first call. A new file is sent, so the provider has its say on it.
 */
export function dropRefusedBefore(
  state: StepExecutionState,
  checkpoint: ProviderCheckpoint | undefined,
  labels: Profile['labels'],
): void {
  const { binding } = state.trace;
  const refused = checkpoint?.refusedMedia;
  if (!refused || checkpoint.provider !== binding?.provider || checkpoint.apiId !== binding.apiId)
    return;
  state.mediaBefore = dropMedia(state, refused.said, labels, refused.types, undefined);
  if (state.mediaBefore.dropped.length > 0) state.mediaRefused = refusedReport([state.mediaBefore]);
}

/** What the provider said, each line once. */
function saidBy(tries: readonly RefusedMediaTry[]): string {
  return [...new Set(tries.flatMap(({ said }) => said.split('\n')))].join('\n');
}

/** The turn's checkpoint, with the types its provider named, now or before, for the next turn to leave out. */
export function withRefusedMedia(
  checkpoint: ProviderCheckpoint,
  { mediaBefore, mediaTry }: Pick<StepExecutionState, 'mediaBefore' | 'mediaTry'>,
): ProviderCheckpoint {
  const naming = [mediaBefore, mediaTry].flatMap((tried) => (tried?.named.size ? [tried] : []));
  if (naming.length === 0) return checkpoint;
  const types = [...new Set(naming.flatMap(({ named }) => [...named]))];
  return { ...checkpoint, refusedMedia: { types, said: saidBy(naming) } };
}

/** What the host reads on `done`. */
export function refusedReport(tries: readonly RefusedMediaTry[]): MediaRefused {
  return { dropped: tries.flatMap(({ dropped }) => dropped), said: saidBy(tries) };
}
