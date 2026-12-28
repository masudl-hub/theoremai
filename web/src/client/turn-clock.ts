import { replyKey, type TranscriptTurnGroup, type TurnSpan } from './transcript-groups.ts';

/**
 * When each turn was first seen, and how long each sat paused on approvals.
 * invariant: One clock per chat: the transcript's status line and the composer's working pill
 * read the same one, so they show the same time.
 */
export type TurnClock = {
  /** When the turn with this key was first seen. */
  timeOf: (key: string) => number;
  /**
   * When the reply to `prompt` started, its approval waits skipped; `undefined` until it runs in
   * this session. A prompt split by a divider still finds its turn.
   */
  replyStart: (prompt: TranscriptTurnGroup) => number | undefined;
};

/** Keeps a chat's turn clock: show it the transcript at each change, and it dates what is new. */
export class TurnClockKeeper {
  /** First-seen time per group key, so timestamps don't jump while streaming. */
  readonly #times = new Map<string, number>();
  /**
   * Each turn's span, keyed by the user group that started it. A turn stops at a gate and streams
   * again under the same prompt once it's answered; the wait in between counts as paused, not
   * worked.
   */
  readonly #spans = new Map<string, TurnSpan>();
  // why: A transcript can first show already streaming, on the first send; that's the start.
  #wasStreaming = false;

  /** The clock over `groups`, the transcript as it now stands. */
  see(groups: readonly TranscriptTurnGroup[], streaming: boolean): TurnClock {
    this.#date(groups);
    this.#span(streaming, groups.findLast((group) => group.kind === 'user')?.key);
    const turnKey = new Map<string, string>();
    for (const group of groups) {
      if (group.kind === 'user') for (const block of group.blocks) turnKey.set(block.id, group.key);
    }
    return {
      timeOf: this.#timeOf,
      replyStart: (prompt) => {
        const key = turnKey.get(prompt.blocks[0]?.id ?? '') ?? prompt.key;
        const span = this.#spans.get(key);
        return span ? this.#timeOf(key) + span.pausedMs : undefined;
      },
    };
  }

  // why: A key first asked for later (a divider's group) keeps the time it was first asked for.
  #timeOf = (key: string): number => {
    const known = this.#times.get(key);
    if (known !== undefined) return known;
    const at = Date.now();
    this.#times.set(key, at);
    return at;
  };

  // why: Every block's id is seen now, so a transcript that groups with dividers finds its times.
  #date(groups: readonly TranscriptTurnGroup[]): void {
    const now = Date.now();
    const see = (key: string) => {
      if (!this.#times.has(key)) this.#times.set(key, now);
    };
    for (const [index, group] of groups.entries()) {
      see(group.kind === 'user' ? group.key : replyKey(groups, index));
      for (const block of group.blocks) {
        see(block.id);
        if (group.kind === 'user') see(`${block.id}:reply`);
      }
    }
  }

  #span(streaming: boolean, lastUserKey: string | undefined): void {
    if (lastUserKey && streaming !== this.#wasStreaming) {
      const now = Date.now();
      const span = this.#spans.get(lastUserKey);
      if (streaming) {
        const pausedMs = span?.endedAt === undefined ? 0 : span.pausedMs + now - span.endedAt;
        this.#spans.set(lastUserKey, { pausedMs });
      } else if (span) {
        this.#spans.set(lastUserKey, { ...span, endedAt: now });
      }
    }
    this.#wasStreaming = streaming;
  }
}

/** When the reply in progress started, its approval waits skipped; `undefined` when none runs. */
export function liveTurnStart(
  groups: readonly TranscriptTurnGroup[],
  clock: TurnClock,
  streaming: boolean,
): number | undefined {
  if (!streaming) return undefined;
  const prompt = groups.findLast((group) => group.kind === 'user');
  return prompt ? clock.replyStart(prompt) : undefined;
}
