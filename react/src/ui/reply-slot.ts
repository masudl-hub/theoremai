import type { ChatToolCallItem, ChatToolCallsProps } from '@astryxdesign/core/Chat';
import type { MarkdownProps } from '@astryxdesign/core/Markdown';
import type { MarkdownPluginEntry } from '@astryxdesign/core/Markdown/plugins';
import type { ClientRenderableBlock, ToolCall, TranscriptBlock } from '@theoremjs/agents/interface';
import type { AskCard, AskResponse, JsonObject, ToolGate } from '@theoremjs/agents/kernel';
import type { SourceCitation } from '@theoremjs/web/client';
import type { ReactNode } from 'react';
import type { SentFile } from './sent-files.ts';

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

/** One part a message draws, as the transcript's `afterPart` slot is given it. */
export type ChatDrawnPart = {
  /** Whose message the part is in: the person's, or a reply. */
  sender: 'user' | 'assistant';
  /**
   * The blocks the part draws: one block's words or file, or a run the transcript draws as one
   * (tool calls side by side, images and videos side by side, neighbouring sources).
   */
  blocks: readonly TranscriptBlock[];
  /** The message's blocks, in order, its `turn-done` blocks too. */
  message: readonly TranscriptBlock[];
  /** `true` while the reply the part is in is on its way; `false` on the person's messages. */
  streaming: boolean;
};

/**
 * Drawn right after each part a message draws: inside the bubble after the person's words, after
 * the person's file, and after each part of a reply's body. A reply's gate cards and the steps
 * folded in its trace are not parts. Unset or `null` draws nothing.
 */
export type ChatAfterPartSlot = null | ((part: ChatDrawnPart) => ReactNode);

/** A reply's name as the transcript's `name` slot is given it. */
export type ChatReplyName = {
  handle: string;
  /** `true` while the reply is on its way. */
  streaming: boolean;
};

/** Draws a reply's name. Unset draws the handle. */
export type ChatNameSlot = (name: ChatReplyName) => ReactNode;

/** One call's row as the `toolCalls` slot is given it. */
export type ChatToolCallRow = ChatToolCallItem & {
  /**
   * The call the row draws, whole: its tool's name, its access, its arguments, its state and the
   * rest, as the transcript holds it. Theorem reads none of it for you; draw from it what you want.
   */
  tool: ToolCall;
  /**
   * Set on a call that went on in the background after its reply. `running`: it has not ended, and
   * the row's `status` is `running`. `started`: it ended, and the end has a row of its own where it
   * happened. This row only says the call started: its `status` is `pending`, since a row has no
   * outcome to show, and nothing is still to come on it. Draw it as settled.
   */
  background?: 'running' | 'started';
  /**
   * The call's steps, each a row built as this one is: the calls its agent made, or the steps its
   * handler reported, in the order they started. Set whenever the call has steps, whether or not
   * the transcript shows tool data: a step's row is its labels and where it stands. Theorem's own
   * row lists them in its detail.
   */
  steps?: ChatToolCallRow[];
};

/** A list of tool calls as the transcript's `toolCalls` slot is given it. */
export type ChatToolCallList = {
  /**
   * What the transcript gives Astryx's `ChatToolCalls`. A call's `key` is its operation id, or its
   * call id, so it stays the same from the live reply to the saved one.
   */
  list: Omit<ChatToolCallsProps, 'calls'> & { calls: ChatToolCallRow[] };
  /** `true` while the reply the calls belong to is on its way. */
  streaming: boolean;
};

/** Draws a list of tool calls. Unset draws Astryx's `ChatToolCalls`. */
export type ChatToolCallsSlot = (calls: ChatToolCallList) => ReactNode;

/**
 * Draws the words of a reply and of its thoughts, from what the transcript gives Astryx's
 * `Markdown`. Unset draws Astryx's `Markdown`.
 */
export type ChatMarkdownSlot = (
  markdown: MarkdownProps<readonly MarkdownPluginEntry[]>,
) => ReactNode;

/** A reply's work status as the transcript's `status` slot is given it. */
export type ChatTurnStatus = {
  /** The status's words: "Working for 12s" while the reply is on its way, then "Worked for 22s" or "Worked". */
  words: string;
  /** `true` while the reply is on its way. */
  streaming: boolean;
};

/**
 * Draws the words of a reply's work status. Unset draws them as Astryx's `Text`. What it returns
 * stays mounted from "Working" to "Worked", so it can animate the change.
 */
export type ChatStatusSlot = (status: ChatTurnStatus) => ReactNode;

/** Draws the line at the transcript's top while older messages load. Unset draws Theorem's. */
export type ChatLoadingEarlierSlot = () => ReactNode;

/** Older messages that did not load, as the transcript's `earlierFailed` slot is given them. */
export type ChatEarlierFailure = {
  /** Asks for them again. */
  retry: () => void;
};

/** Draws the line at the transcript's top when older messages did not load. Unset draws Theorem's. */
export type ChatEarlierFailedSlot = (failure: ChatEarlierFailure) => ReactNode;

/**
 * A sign-in a reply asks for, as the transcript's `signIn` slot is given it. `asking`: the call
 * waits on the person, under the reply's words. `signed-in`: the person signed in and the call went
 * on; it stays where the call is.
 */
export type ChatSignIn =
  | {
      state: 'asking';
      tool: ToolCall;
      gate: Extract<ToolGate, { kind: 'auth' }>;
      /** The answer on its way: `auth` after a sign-in, `deny` after Not now; `null` before one is sent. */
      answering: 'auth' | 'deny' | null;
      /** Answers the gate as signed in: `secret` is a key the person typed, for the server to save. */
      authenticate: (secret?: string) => void;
      /** Answers the gate with Not now: the call goes on without the sign-in. */
      decline: () => void;
    }
  | { state: 'signed-in'; tool: ToolCall; signedIn: NonNullable<ToolCall['signedIn']> };

/**
 * Draws a sign-in a reply asks for. Left out, Theorem draws its own: the reason with Continue and
 * Not now, then one line once signed in. `null` draws nothing. A function gets the sign-in and
 * Theorem's part, to keep, wrap, or replace.
 */
export type ChatSignInSlot = null | ((signIn: ChatSignIn, standard: ReactNode) => ReactNode);

/**
 * The person's answers to a card of questions, as the transcript's `askAnswers` slot is given them.
 * They show under the row of the call that asked, in place of a message of the person's own.
 */
export type ChatAskAnswers = {
  /** The call that asked. */
  tool: ToolCall;
  /** The card it asked, as the person answered it. */
  card: AskCard;
  /** Their answers, or that they skipped the card. */
  response: AskResponse;
  /** The photos and videos their message carries, which an upload answer names by place. */
  files: readonly SentFile[];
  /** `sent` once the host has them; `sending` and `not_sent` while it does not. */
  delivery: 'sent' | 'sending' | 'not_sent';
};

/**
 * Draws a card's answers. Left out, Theorem draws its own: each question, quiet, over its answer
 * in words, pictures as thumbnails, or one line that the person skipped. `null` draws nothing. A
 * function gets the answers and Theorem's part, to keep, wrap, or replace.
 */
export type ChatAskAnswersSlot =
  | null
  | ((answers: ChatAskAnswers, standard: ReactNode) => ReactNode);

/**
 * How a date the person picked reads in a card's answers, given as YYYY-MM-DD; a range reads its
 * two days with `@theorem.ask.answer_date_range`. Left out, Theorem reads it in the locale: the
 * weekday, day, month and year.
 */
export type ChatAskDateSlot = (date: string) => string;
/**
 * A row of sources in a reply, as the transcript's `sources` slot is given it. A reply's sources
 * are one row under its words; with `bodyKindPlacement={{}}` they stay where they were cited,
 * a row for each run of them.
 */
export type ChatSourceRow = {
  /** The row's sources, in the order they were cited, as Theorem's chips draw them. */
  citations: readonly SourceCitation[];
  /** The neighbouring citation blocks the row draws. */
  blocks: readonly TranscriptBlock[];
  /** The reply's blocks, in order: the calls the sources came from among them. */
  message: readonly TranscriptBlock[];
  /** `true` while the reply is on its way. */
  streaming: boolean;
};

/**
 * Draws each row of sources in a reply. Left out, Theorem draws its own: a chip for each source that
 * fits the row, then one that opens the rest. `null` draws nothing. A function gets the row and
 * Theorem's part, to keep, wrap, or replace.
 */
export type ChatSourcesSlot = null | ((sources: ChatSourceRow, standard: ReactNode) => ReactNode);

/** A voice note as the transcript's `voice` slot is given it. */
export type ChatVoiceNote = {
  /** The address it plays from. For a file your app saved, it is what `resolveMedia` returned. */
  src: string;
  /** The recording's type, such as `audio/webm`; left out when a call's result does not say. */
  mimeType?: string;
  /** Whose note it is: the person's, or the assistant's, in a reply or a call's result. */
  from: 'user' | 'assistant';
};

/**
 * Draws each voice note in the transcript: one the person sent, one in a reply, and a clip in a
 * call's result. Left out, Theorem draws its own: a small waveform that plays when it is pressed.
 * `null` draws nothing. A function gets the note and Theorem's part, to keep, wrap, or replace.
 */
export type ChatVoiceSlot = null | ((voice: ChatVoiceNote, standard: ReactNode) => ReactNode);

/**
 * Draws what a tool's call made for the person: one `client-renderable` block, by its tool's `name`.
 * While a call writes it, `draft` holds what has come. With `content` beside `draft`, the call draws
 * it again: take `content` away and draw `draft` in its place. When that call fails, `draft` goes
 * and `content` stands again. The block keeps its `id` throughout. Theorem draws nothing for a
 * block without this slot. A card of questions is not passed here: Theorem draws it.
 */
export type ChatClientRenderableSlot = (block: ClientRenderableBlock) => ReactNode;

/** What the app draws in the transcript's slots. */
export type ChatTranscriptSlots<Host extends JsonObject = JsonObject> = {
  /** Under each reply, inside its message. */
  reply?: ChatReplySlot<Host>;
  /**
   * In each message's details, right after its time, on the person's messages and on replies. The
   * details show with the message's time and copy button; a reply on its way has none yet.
   */
  details?: ChatDetailsSlot<Host>;
  /** Right after each part a message draws; see {@link ChatAfterPartSlot}. */
  afterPart?: ChatAfterPartSlot;
  /** In place of a reply's name, where the name shows (`nameAppears`). */
  name?: ChatNameSlot;
  /** In place of each list of tool calls: in a reply, in its trace, and in an agent call's detail. */
  toolCalls?: ChatToolCallsSlot;
  /** What a tool made for the person (`clientRenderable`); see {@link ChatClientRenderableSlot}. */
  clientRenderable?: ChatClientRenderableSlot;
  /** In place of a sign-in a reply asks for, waiting and once signed in; see {@link ChatSignInSlot}. */
  signIn?: ChatSignInSlot;
  /** In place of a card's answers under the call that asked; see {@link ChatAskAnswersSlot}. */
  askAnswers?: ChatAskAnswersSlot;
  /** How a date reads in a card's answers; see {@link ChatAskDateSlot}. */
  askDate?: ChatAskDateSlot;
  /** In place of a reply's row of sources; see {@link ChatSourcesSlot}. */
  sources?: ChatSourcesSlot;
  /** In place of each voice note; see {@link ChatVoiceSlot}. */
  voice?: ChatVoiceSlot;
  /** In place of the Markdown of a reply's words and thoughts. */
  markdown?: ChatMarkdownSlot;
  /**
   * In place of the words of a reply's work status. With a trace, they are the trigger that opens it.
   */
  status?: ChatStatusSlot;
  /**
   * In place of the line at the transcript's top while older messages load (`earlier` is
   * `loading`). Return `null` to show nothing there.
   */
  loadingEarlier?: ChatLoadingEarlierSlot;
  /**
   * In place of the line at the transcript's top when older messages did not load (`earlier` is
   * `failed`). They load again only when `retry` is called.
   */
  earlierFailed?: ChatEarlierFailedSlot;
};
