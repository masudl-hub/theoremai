import type { TheoremError } from '../guardrails/error.ts';
import type { LiveToolScheduling } from '../kernel/tools/live.ts';
import type {
  InteractionPart,
  ModelEvent,
  TurnHistoryMessage,
  WireFunctionTool,
} from '../kernel/types.ts';

/** Where a live model is in its reply when a frame arrives. */
export type LiveTurnPhase = 'streaming' | 'complete' | 'abort';

/** Tape row: the first key was refused for quota, so the call starts again on the fallback slot. */
export const KEY_FALLBACK_ROW = 'key_fallback';

/** The provider's warning before it closed a live socket. */
export interface LiveGoAway {
  timeLeftMs?: number;
  /** Milliseconds from the last warning to the close. */
  closedAfterMs: number;
}

/** One thing a live socket received. `row` is the parsed frame, so the kernel records it beside the events it produced. */
export type LiveQueueItem =
  | {
      type: 'batch';
      events: ModelEvent[];
      turnPhase: LiveTurnPhase;
      row: Record<string, unknown>;
    }
  | { type: 'row'; row: Record<string, unknown> }
  | { type: 'error'; error: Error; row?: Record<string, unknown> }
  /** `error` is set when the close was not normal; `goAway` when the provider warned first. */
  | { type: 'closed'; code: number; reason: string; error?: TheoremError; goAway?: LiveGoAway };

/**
 * An open live socket, in the kernel's terms: the setup the session was opened with, what the
 * session sends the model, `batches` for what it receives, and `close`. A send on a socket that is
 * no longer open is dropped.
 */
export interface LiveConnection {
  readonly setup: Record<string, unknown>;
  flush?(): Promise<void>;
  /** Text the model reads without it ending the user's turn. */
  sendContext(text: string): void;
  /** Text, audio, or video from the user, as it arrives. */
  sendInput(input: InteractionPart): void;
  /** The result of a tool call the model made. `scheduling`: how the model takes it; unset sends none. */
  sendToolResponse(
    callId: string,
    name: string,
    output: unknown,
    parts?: InteractionPart[],
    scheduling?: LiveToolScheduling,
  ): void;
  batches(): AsyncGenerator<LiveQueueItem>;
  /**
   * Close this socket and open a fresh one that declares `next().wireTools` and is seeded with
   * `next().history` and `next().context`. `next` is read once the sends made before this call
   * have gone. Every send made after it waits, then reaches the new socket in order. `batches`
   * goes on with the new socket's events and does not report the old socket's close. Rejects when
   * the new socket fails to open; `batches` then ends with that error.
   */
  reopen(next: () => LiveReopen): Promise<void>;
  close(code?: number, reason?: string): void;
}

/** What a reopened live socket declares and is seeded with. */
export interface LiveReopen {
  wireTools: WireFunctionTool[];
  history: TurnHistoryMessage[];
  context: string[];
}
