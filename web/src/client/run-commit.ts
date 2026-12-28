import { TheoremError, type TurnEvent } from '@theoremjs/agents';
import {
  applyTurnEventsToSession,
  type ComposerProfileInterface,
  gatedToolFromEvents,
  type InterfaceTurnSession,
  type TranscriptBlock,
} from '@theoremjs/agents/interface';
import type { ChatLineSink, ConversationLine } from './transport.ts';
import { foldAssistantTurn } from './turn-client.ts';

/**
 * The session once a reply's events are in: a reply that waits on a gate
 * keeps its events beside the transcript until the gate settles; any other is over.
 */
export function sessionAfter(
  session: InterfaceTurnSession,
  events: readonly TurnEvent[],
): InterfaceTurnSession {
  const applied = applyTurnEventsToSession(session, events);
  const gatedTool = gatedToolFromEvents(events);
  if (gatedTool) return { ...applied, gatedTool, assistantEvents: [...events] };
  return {
    ...applied,
    gatedTool: null,
    assistantEvents: [],
    pendingUserDraft: null,
    toolSnapshot: undefined,
    promotedToolIds: [],
  };
}

/** Events only a reply still being written sends, so its end must follow. */
const REPLY_PARTS: ReadonlySet<TurnEvent['type']> = new Set([
  'text',
  'thought',
  'thinking',
  'media',
  'structured',
  'structured_draft',
  'tool',
]);

/** Where a run shows itself as it streams: the reply so far, and each line the stream left out. */
export type StreamView = {
  /** `thinking`: the reply's latest event is the model's thinking, shown or not. */
  blocks(blocks: TranscriptBlock[], thinking: boolean): void;
  /** A `malformed` line: left out, and the reply goes on. */
  skipped(error: TheoremError): void;
};

/**
 * Streams into `events`, which the caller owns, so a stream that fails still
 * leaves what it delivered. A `conversation` line goes to `onConversation`. An
 * `unsupported` line is the host's to read on its own transport, and a
 * `malformed` one goes to `view.skipped`: neither enters the reply.
 *
 * Fails as `network` when the stream closes inside a reply: some HTTP stacks report a connection
 * that dropped as a clean end, so only the reply's own end says it is whole.
 */
export async function streamFoldedTurn(args: {
  iface: ComposerProfileInterface;
  view: StreamView;
  /** Seeded by the caller, and filled as the stream delivers. */
  events: TurnEvent[];
  /** The page adopts each ref from its transport; a run reads them only to know its message posted. */
  onConversation?(line: ConversationLine): void;
  stream: (onLine: ChatLineSink) => Promise<void>;
}): Promise<void> {
  let open = false;
  let elsewhere = false;
  await args.stream((line) => {
    if (line.type === 'conversation') {
      // why: A posted line starts the reply. After a `landsAs` one only the settles of the calls the
      // message walked away from may follow: the reply can run elsewhere, with no end here.
      if (line.posted) {
        open = false;
        elsewhere = line.landsAs !== undefined;
      }
      args.onConversation?.(line);
      return;
    }
    if (line.type === 'unsupported') return;
    if (line.type === 'malformed') {
      args.view.skipped(line.error);
      return;
    }
    args.events.push(line);
    if (line.type === 'done' || line.type === 'error') open = false;
    else if (!elsewhere && REPLY_PARTS.has(line.type)) open = true;
    args.view.blocks(
      foldAssistantTurn(args.iface, args.events),
      line.type === 'thought' || line.type === 'thinking',
    );
  });
  // why: An answer to one of several gates ends its stream with the reply still waiting on the rest.
  if (open && gatedToolFromEvents(args.events) === null) {
    // labels-exempt: internal diagnostic; the user reads error.network
    throw new TheoremError('network', 'the stream closed before the reply ended');
  }
}

/** `blocks` with its last `turn-done` carrying the reply's work. */
export function stampWorked(
  blocks: TranscriptBlock[],
  worked: { workedMs: number; endedAt: number },
): TranscriptBlock[] {
  const last = blocks.findLastIndex((block) => block.kind === 'turn-done');
  if (last < 0) return blocks;
  return blocks.map((block, index) => (index === last ? { ...block, ...worked } : block));
}

/**
 * A reply the person stopped, as far as it went: what they saw stays, and it closes as cancelled
 * unless the stream already closed it.
 */
export function stoppedReply(blocks: TranscriptBlock[]): TranscriptBlock[] {
  if (blocks.some((block) => block.kind === 'turn-done')) return blocks;
  return [...blocks, { id: crypto.randomUUID(), kind: 'turn-done', stop: { kind: 'cancelled' } }];
}
