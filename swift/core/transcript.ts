/**
 * The transcript of a chat as rows, decided as React's `ChatTranscript` decides them. A row names
 * its blocks by id, since the state has them already.
 *
 * @module
 */

import type { ProfileInterface, TranscriptBlock } from '@theoremjs/agents/interface';
import type { JsonObject } from '@theoremjs/agents/kernel';
import type { AssistantRow } from '../../react/src/ui/reply-rows.ts';
import {
  createTranscriptRows,
  type DividerRow,
  type TranscriptRow,
  type TranscriptRowsArgs,
  type UserRow,
} from '../../react/src/ui/transcript-rows.ts';
import {
  type ChatViewState,
  groupTranscriptBlocks,
  type TranscriptTurnGroup,
} from '../../web/src/client/index.ts';
import { words } from './words.ts';

/** How a chat's transcript reads. Each is as the props of React's `ChatTranscript` say. */
export type TranscriptOptions = Pick<
  TranscriptRowsArgs,
  | 'bodyKindPlacement'
  | 'dividers'
  | 'drawsRenderables'
  | 'nameAppears'
  | 'showResumedNotice'
  | 'showToolDurations'
  | 'showWorkStatus'
  | 'stepLayout'
  | 'toolFailureReasonKinds'
  | 'toolMedia'
  | 'usage'
> & {
  /** The name on replies. Left out, it is the profile's handle. */
  handle?: string;
};

/** The app's functions that the rows are read with. */
export type TranscriptAsks = {
  turnKeyOf?: (host: JsonObject) => string;
  turnTimeOf?: (host: JsonObject) => number | undefined;
  placeBlocks?: (blocks: TranscriptBlock[]) => TranscriptBlock[];
};

/** A message the person sent, with its blocks by id. */
export type SentRow = Omit<UserRow, 'blocks'> & { blockIds: string[] };
/** A reply, with its blocks by id. */
export type ReplyRow = Omit<AssistantRow, 'blocks'> & { blockIds: string[] };
/** One row of the transcript. */
export type ChatRow = DividerRow | SentRow | ReplyRow;

/** Asks the app once for each `host` value: a long chat reads all of its rows for each change. */
function once<Answer>(ask: ((host: JsonObject) => Answer) | undefined) {
  if (!ask) return undefined;
  const known = new WeakMap<JsonObject, { answer: Answer }>();
  return (host: JsonObject): Answer => {
    let kept = known.get(host);
    if (!kept) {
      kept = { answer: ask(host) };
      known.set(host, kept);
    }
    return kept.answer;
  };
}

export class Transcript {
  readonly #rowsOf = createTranscriptRows();
  readonly #turnKeyOf: TranscriptAsks['turnKeyOf'];
  readonly #turnTimeOf: TranscriptAsks['turnTimeOf'];
  readonly #placeBlocks: TranscriptAsks['placeBlocks'];
  readonly #sent = new WeakMap<TranscriptRow, ChatRow>();
  #grouped?: { from: unknown[]; blocks: TranscriptBlock[]; groups: TranscriptTurnGroup[] };
  #last?: { rows: TranscriptRow[]; sent: ChatRow[] };

  constructor(asks: TranscriptAsks) {
    this.#turnKeyOf = once(asks.turnKeyOf);
    this.#turnTimeOf = once(asks.turnTimeOf);
    this.#placeBlocks = asks.placeBlocks;
  }

  #turns(shown: TranscriptBlock[], dividers: TranscriptOptions['dividers']) {
    const last = this.#grouped;
    if (last && last.from[0] === shown && last.from[1] === dividers) return last;
    const blocks = this.#placeBlocks?.(shown) ?? shown;
    const breaks = dividers && new Set(Object.keys(dividers));
    const groups = groupTranscriptBlocks(blocks, breaks, this.#turnKeyOf);
    this.#grouped = { from: [shown, dividers], blocks, groups };
    return this.#grouped;
  }

  /** The rows now. The same list while they read the same. */
  rows(view: ChatViewState, iface: ProfileInterface | null, options: TranscriptOptions): ChatRow[] {
    const { handle, ...shown } = options;
    const { t, toolLabelCase } = words();
    const { blocks, groups } = this.#turns(view.shownBlocks, options.dividers);
    const rows = this.#rowsOf({
      ...shown,
      t,
      toolLabelCase,
      blocks,
      groups,
      handle:
        handle ?? (iface ? t('@theorem.agent.handle', { handle: iface.identity.handle }) : ''),
      clock: view.turnClock,
      streaming: view.streaming,
      delivery: view.delivery,
      answering: view.answering,
      outgoing: view.outgoing,
      pendingMessages: view.pendingMessages,
      labels: iface?.labels,
      imageOutput: iface?.type === 'image',
      turnTimeOf: this.#turnTimeOf,
    });
    if (this.#last?.rows !== rows) this.#last = { rows, sent: rows.map(this.#named) };
    return this.#last.sent;
  }

  readonly #named = (row: TranscriptRow): ChatRow => {
    if (row.kind === 'divider') return row;
    const known = this.#sent.get(row);
    if (known) return known;
    const { blocks, ...rest } = row;
    const named = { ...rest, blockIds: blocks.map(({ id }) => id) } as ChatRow;
    this.#sent.set(row, named);
    return named;
  };
}
