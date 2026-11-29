import type { TranscriptBlock } from '@theoremjs/agents/interface';
import type { JsonObject } from '@theoremjs/agents/kernel';
import type { ReactNode } from 'react';

/** A reply as the transcript's `reply` slot is given it. `Host` is the type of the app's own values. */
export type ChatReply<Host extends JsonObject = JsonObject> = {
  /** The reply's blocks as the transcript draws them, its tool calls with their outputs among them. */
  blocks: readonly TranscriptBlock[];
  /**
   * The `host` value of each of the reply's blocks that has one, in order, its `turn-done` blocks
   * too. The app sets them in `beforeSave`, so a reply has them once it is saved. Empty when it has
   * none. Theorem never reads them and does not check their shape.
   */
  host: readonly Host[];
  /** `true` while the reply is on its way. */
  streaming: boolean;
};

/** Drawn under each reply. Unset or `null` draws nothing. */
export type ChatReplySlot<Host extends JsonObject = JsonObject> =
  | null
  | ((reply: ChatReply<Host>) => ReactNode);

/** What the app draws in the transcript's slots. */
export type ChatTranscriptSlots<Host extends JsonObject = JsonObject> = {
  /** Under each reply, inside its message. */
  reply?: ChatReplySlot<Host>;
};
