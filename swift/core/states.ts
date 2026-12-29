/**
 * What each controller tells Swift it shows: plain data, with the fields that grow as lists of
 * their own. `scripts/gen-swift-client.ts` writes a Swift store for each type here, so a type
 * named `…Fields` is `…State` there.
 *
 * @module
 */

import type { TraceRecord } from '@theoremjs/agents';
import type { ProfileInterface } from '@theoremjs/agents/interface';
import type { AnotherDeviceCaptureView } from '../../react/src/client/another-device-capture.ts';
import type {
  ChatHold,
  ChatState,
  ChatViewState,
  ClientFailure,
  EmbeddingIndexState,
  LiveCallState,
  LiveCaptionState,
  LiveCaptionTurn,
  TheoremDecisionState,
  TheoremEmbeddingState,
  TheoremHostState,
} from '../../web/src/client/index.ts';
import type { ComposerPickers } from './pickers.ts';
import type { ChatRow } from './transcript.ts';

/** The app's hold on the chat's messages, as it stands. */
export type ChatHeld = ChatHold & {
  /** Goes up each time the hold keeps a message back, so its words can show again. */
  count: number;
};

export type ChatFields = Omit<ChatViewState, 'shownBlocks' | 'turnClock' | 'session' | 'held'> &
  Pick<ChatState, 'draftText' | 'draftParts'> & {
    /** The number the app gave the draft it set last. A draft with an older number is out of date. */
    draftVersion: number;
    /** The transcript as a screen shows it: a row for each message, reply and divider. */
    rows: ChatRow[];
    /** Why the chat sends nothing now; `null` when it can send. */
    held: ChatHeld | null;
    /** What the composer lets the person pick: a model, its effort, and the profile's options. */
    pickers: ComposerPickers;
    /** Where the profile's interface stands. `live`: the profile is for calls, so this chat cannot run it. */
    described: 'loading' | 'ready' | 'error' | 'live';
    /** Why the host could not describe the profile. */
    describeFailure: ClientFailure | null;
  };

export type LiveCallFields = Omit<LiveCallState, 'videoPreview' | 'captions'> & {
  /** The lines of this call. */
  captionTurns: LiveCaptionTurn[];
  /** What this call says now, beside its lines. */
  caption: Omit<LiveCaptionState, 'turns'>;
  /** The number the app gave the draft it set last. */
  draftVersion: number;
  /** The lines of this call and those before it, as a transcript shows them. */
  rows: ChatRow[];
  /** The trace records of every session this call opened. */
  traces: TraceRecord[];
};

export type DecisionFields = TheoremDecisionState;
export type EmbeddingFields = TheoremEmbeddingState;
export type EmbeddingIndexFields = EmbeddingIndexState;
export type HostFields = TheoremHostState;
export type InterfaceFields = {
  status: 'loading' | 'ready' | 'error';
  iface: ProfileInterface | null;
  failure: ClientFailure | null;
};
export type CaptureFields = { view: AnotherDeviceCaptureView | null };

/** The fields sent in parts: only the items that changed. */
export const LISTS = {
  chat: [
    'rows',
    'blocks',
    'streamBlocks',
    'pendingMessages',
    'outgoing',
    'backgroundJobs',
    'runningTools',
  ],
  live: ['rows', 'captionTurns', 'pastCalls', 'traces'],
  decision: [],
  embedding: [],
  embeddingIndex: [],
  host: ['calls'],
  interface: [],
  capture: [],
} as const satisfies Record<string, readonly string[]>;
