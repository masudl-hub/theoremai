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

/** A message as the transcript's `details` slot is given it. `Host` is the type of the app's own values. */
export type ChatMessageDetails<Host extends JsonObject = JsonObject> = {
  /** Whose message it is: the person's, or a reply. */
  sender: 'user' | 'assistant';
  /** The message's blocks as the transcript draws them. */
  blocks: readonly TranscriptBlock[];
  /**
   * The `host` value of each of the message's blocks that has one, in order, its `turn-done` blocks
   * too. Empty when none has one. Theorem never reads them and does not check their shape.
   */
  host: readonly Host[];
};

/** Drawn in each message's details, right after its time. Unset or `null` draws nothing. */
export type ChatDetailsSlot<Host extends JsonObject = JsonObject> =
  | null
  | ((message: ChatMessageDetails<Host>) => ReactNode);

/** What the app draws in the transcript's slots. */
export type ChatTranscriptSlots<Host extends JsonObject = JsonObject> = {
  /** Under each reply, inside its message. */
  reply?: ChatReplySlot<Host>;
  /**
   * In each message's details, right after its time, on the person's messages and on replies. The
   * details show with the message's time and copy button; a reply on its way has none yet.
   */
  details?: ChatDetailsSlot<Host>;
};
