import { keptReply } from '../kernel/turn-events.ts';
import type {
  InjectedMessages,
  Source,
  ToolCallEvent,
  TurnEvent,
  TurnEventOf,
} from '../kernel/types.ts';
import { messageParts } from '../kernel/user-parts.ts';
import { partialJsonObject } from '../kernel/util/partial-json.ts';
import { LiveRenderables } from './client-renderable.ts';
import { applyToolDraft, applyToolEvent } from './tool-calls.ts';
import type {
  CitationBlock,
  FoldTurnEventsOptions,
  StructuredBlock,
  ToolBlock,
  TranscriptBlock,
  UserAttachmentBlock,
  UserTextBlock,
  UserTurnDraft,
} from './types.ts';

let turnBlockCounter = 0;

/**
 * User block ids are random: a counter restarts wherever this module loads
 * again (a hot reload, a second bundled copy) and would reuse an id already on
 * screen. Turn block ids count from each fold so streaming refolds keep keys.
 */
function nextBlockId(prefix: string): string {
  if (prefix === 'user') return `user-${globalThis.crypto.randomUUID()}`;
  turnBlockCounter += 1;
  return `${prefix}-${String(turnBlockCounter)}`;
}

/** Restarts block id numbering at zero. */
function resetBlockIds(): void {
  turnBlockCounter = 0;
}

function isAppendableTextBlock(
  block: TranscriptBlock | undefined,
  kind: 'text' | 'thought',
): block is Extract<TranscriptBlock, { kind: 'text' | 'thought' }> {
  return block?.kind === kind;
}

function appendText(
  blocks: TranscriptBlock[],
  kind: 'text' | 'thought',
  text: string,
  idPrefix: string,
): void {
  const last = blocks.at(-1);
  if (isAppendableTextBlock(last, kind)) {
    last.text += text;
    return;
  }
  blocks.push({
    id: nextBlockId(idPrefix),
    kind,
    text,
  });
}

/**
 * A decision made while text streams, or the notice of a call that failed and went on, goes ahead
 * of that text's block, so the block stays last and the rest of the text joins it.
 */
function addAheadOfText(blocks: TranscriptBlock[], block: TranscriptBlock): void {
  const last = blocks.at(-1);
  const streaming = last?.kind === 'text' || last?.kind === 'thought';
  blocks.splice(streaming ? blocks.length - 1 : blocks.length, 0, block);
}

function findToolBlock(blocks: TranscriptBlock[], id: string): ToolBlock | undefined {
  return blocks.find((block): block is ToolBlock => block.kind === 'tool' && block.id === id);
}

/** invariant: Issued operation IDs separate action blocks; historical events use callId. */
function upsertToolBlock(blocks: TranscriptBlock[], tool: ToolCallEvent): void {
  const id = `tool-${tool.operationId ?? tool.callId}`;
  const existing = findToolBlock(blocks, id);
  const call = applyToolEvent(existing?.tool, tool);
  if (existing) {
    existing.tool = call;
    return;
  }
  // why: The call the model was drafting arrives whole where its draft stood.
  const draft = tool.phase === undefined ? findToolBlock(blocks, `tool-${tool.callId}`) : undefined;
  if (draft?.tool.draft !== undefined) {
    draft.id = id;
    draft.tool = call;
    return;
  }
  blocks.push({ id, kind: 'tool', tool: call });
}

/** The call the model is still writing, as far as its draft has come. */
function upsertToolDraft(blocks: TranscriptBlock[], draft: TurnEventOf<'tool_draft'>): void {
  const id = `tool-${draft.callId}`;
  const existing = findToolBlock(blocks, id);
  const call = applyToolDraft(existing?.tool, draft);
  if (existing) {
    existing.tool = call;
    return;
  }
  blocks.push({ id, kind: 'tool', tool: call });
}

/** The structured reply the model is still writing, if one is showing. */
function openStructuredDraft(blocks: TranscriptBlock[]): StructuredBlock | undefined {
  return blocks.findLast(
    (block): block is StructuredBlock => block.kind === 'structured' && block.draft !== undefined,
  );
}

/** The structured reply the model is still writing, as far as its draft has come. */
function upsertStructuredDraft(blocks: TranscriptBlock[], text: string, idPrefix: string): void {
  const open = openStructuredDraft(blocks);
  const draft = (open?.draft ?? '') + text;
  if (open) {
    open.draft = draft;
    open.value = partialJsonObject(draft);
    return;
  }
  blocks.push({
    id: nextBlockId(idPrefix),
    kind: 'structured',
    value: partialJsonObject(draft),
    draft,
  });
}

/** The structured reply, in its draft's place when one is showing. */
function settleStructured(blocks: TranscriptBlock[], value: unknown, idPrefix: string): void {
  const open = openStructuredDraft(blocks);
  if (open) {
    open.value = value;
    delete open.draft;
    return;
  }
  blocks.push({ id: nextBlockId(idPrefix), kind: 'structured', value });
}

/** Same source: one place, or one link. */
function sameSource(a: Source, b: Source): boolean {
  if (a.type !== b.type) return false;
  if (a.placeId && b.placeId) return a.placeId === b.placeId;
  return a.uri === b.uri;
}

/**
 * One sources row per citer: the provider's grounding (no `callId`) or one
 * tool call. A stream cites the same places more than once (the search result
 * lists them, then the answer's annotations cite them), so later citations
 * fold into the row with each source listed once.
 */
function foldCitation(
  blocks: TranscriptBlock[],
  event: TurnEventOf<'citation'>,
  idPrefix: string,
): void {
  const existing = blocks.find(
    (block): block is CitationBlock => block.kind === 'citation' && block.callId === event.callId,
  );
  const sources = existing ? [...existing.sources] : [];
  for (const source of event.sources) {
    if (!sources.some((seen) => sameSource(seen, source))) sources.push(source);
  }
  if (existing) {
    existing.sources = sources;
    return;
  }
  blocks.push({
    id: nextBlockId(idPrefix),
    kind: 'citation',
    sources,
    ...(event.callId !== undefined ? { callId: event.callId } : {}),
  });
}

/** The blocks of one message the person sent, each naming that message by its first block's id. */
function ofOneMessage(blocks: readonly (UserTextBlock | UserAttachmentBlock)[]): TranscriptBlock[] {
  const messageId = blocks[0]?.id;
  return blocks.map((block) => ({ ...block, messageId }));
}

/** The `user-text` block of one injected message; none when it has no words and no refs. */
function userTextBlocks(
  text: string,
  said: Pick<InjectedMessages, 'userParts' | 'answers'>,
  idPrefix: string,
  host: { host?: InjectedMessages['host'] },
): UserTextBlock[] {
  const { userParts: parts, answers } = said;
  if (!text && !parts) return [];
  return [
    {
      id: nextBlockId(idPrefix),
      kind: 'user-text',
      text,
      ...(parts ? { parts } : {}),
      ...(answers ? { answers } : {}),
      ...host,
    },
  ];
}

/**
 * A named inject's user messages as the user's own blocks, where the reply took them in: its
 * text, then a block per file. A message from anyone else (a host's note) is not the user's to show.
 */
function injectedBlocks(inject: InjectedMessages, idPrefix: string): TranscriptBlock[] {
  const host = inject.host === undefined ? {} : { host: inject.host };
  const userParts = messageParts(inject.userParts);
  let said: Pick<InjectedMessages, 'userParts' | 'answers'> | undefined = {
    ...(userParts ? { userParts } : {}),
    ...(inject.answers ? { answers: inject.answers } : {}),
  };
  return inject.messages.flatMap((message) => {
    if (message.role !== 'user') return [];
    const parts = message.parts ?? [];
    // why: The inject's parts and answers are one message's: the first of the user's takes them.
    const takeSaid = () => {
      const taken = said ?? {};
      said = undefined;
      return taken;
    };
    const text = [message.content ?? '', ...parts.map((part) => ('text' in part ? part.text : ''))]
      .join('')
      .trim();
    return ofOneMessage([
      ...userTextBlocks(text, takeSaid(), idPrefix, host),
      ...parts.flatMap((part): UserAttachmentBlock[] =>
        'text' in part
          ? []
          : [
              {
                id: nextBlockId(idPrefix),
                kind: part.type === 'audio' ? 'user-voice' : 'user-attachment',
                name: part.mimeType,
                mimeType: part.mimeType,
                ...('data' in part
                  ? { sizeBytes: Math.floor((part.data.length * 3) / 4), data: part.data }
                  : { sizeBytes: 0, uri: part.uri, type: part.type }),
                ...host,
              },
            ],
      ),
    ]);
  });
}

/** Turns a user draft into transcript blocks: a `user-text` block for the trimmed text, then one block per attachment and per voice clip. */
function buildUserTurnBlocks(draft: UserTurnDraft, idPrefix = 'user'): TranscriptBlock[] {
  const blocks: (UserTextBlock | UserAttachmentBlock)[] = [];
  const text = draft.text?.trim() ?? '';
  const parts = messageParts(draft.parts);
  if (text || parts) {
    blocks.push({
      id: nextBlockId(idPrefix),
      kind: 'user-text',
      text,
      ...(parts ? { parts } : {}),
      ...(draft.answers ? { answers: draft.answers } : {}),
    });
  }
  for (const file of draft.attachments ?? []) {
    blocks.push({
      id: nextBlockId(idPrefix),
      kind: 'user-attachment',
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      ...(file.data !== undefined ? { data: file.data } : {}),
    });
  }
  for (const file of draft.voice ?? []) {
    blocks.push({
      id: nextBlockId(idPrefix),
      kind: 'user-voice',
      name: file.name,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
      ...(file.data !== undefined ? { data: file.data } : {}),
    });
  }
  return ofOneMessage(blocks);
}

/** The block an event adds on its own, beside the blocks before it; `undefined` for one that adds none. */
function standaloneBlock(event: TurnEvent, idPrefix: string): TranscriptBlock | undefined {
  switch (event.type) {
    case 'media':
      return event.media
        ? {
            id: nextBlockId(idPrefix),
            kind: 'media',
            mimeType: event.media.mimeType,
            data: event.media.data,
          }
        : undefined;
    case 'grounding':
      return { id: nextBlockId(idPrefix), kind: 'grounding', grounding: event.grounding };
    case 'evidence':
      return { id: nextBlockId(idPrefix), kind: 'evidence', evidence: event.evidence };
    case 'late_results':
      return {
        id: nextBlockId(idPrefix),
        kind: 'late-results',
        text: event.text,
        operationIds: event.operationIds,
        inReply: event.inReply,
      };
    case 'error':
      return event.error
        ? { id: nextBlockId(idPrefix), kind: 'error', message: event.error }
        : undefined;
    case 'done':
      return {
        id: nextBlockId(idPrefix),
        kind: 'turn-done',
        stop: event.stop,
        tokens: event.tokens,
        interactionId: event.interactionId,
        compaction: event.compaction !== undefined,
      };
    default:
      return undefined;
  }
}

/**
 * The media a tool returned beside its output, where the call stands in the reply: bytes, `sent`
 * when the tool sent them to the person, and references, always sent and kept as `uri` for the
 * app's resolver.
 * why: a tool sends a picture when it runs, so the picture comes before what the model says next.
 */
function appendToolParts(blocks: TranscriptBlock[], tool: ToolCallEvent, idPrefix: string): void {
  if (tool.phase !== 'complete') return;
  for (const part of tool.parts ?? []) {
    if (part.type === 'text') continue;
    blocks.push({
      id: nextBlockId(idPrefix),
      kind: 'media',
      mimeType: part.mimeType,
      fromTool: true,
      ...('data' in part
        ? { data: part.data, ...(part.sent ? { sent: true as const } : {}) }
        : {
            uri: part.uri,
            type: part.type,
            sent: true as const,
            ...(part.description === undefined ? {} : { description: part.description }),
          }),
      ...(part.metadata ? { metadata: part.metadata } : {}),
    });
  }
}

/** Resets only the turn id sequence, so streaming refolds keep stable `turn-*` keys. */
function foldTurnEvents(
  events: readonly TurnEvent[],
  options: FoldTurnEventsOptions = {},
): TranscriptBlock[] {
  const idPrefix = options.idPrefix ?? 'turn';
  const showThoughts = options.showThoughts ?? true;
  turnBlockCounter = 0;

  const blocks: TranscriptBlock[] = [];
  const renderables = new LiveRenderables(blocks, () => nextBlockId(idPrefix));

  for (const event of keptReply(events)) {
    switch (event.type) {
      case 'thought':
        if (showThoughts && event.text) {
          appendText(blocks, 'thought', event.text, idPrefix);
        }
        break;
      case 'text':
        if (event.text) {
          appendText(blocks, 'text', event.text, idPrefix);
        }
        break;
      case 'tool_draft':
        upsertToolDraft(blocks, event);
        break;
      case 'tool':
        upsertToolBlock(blocks, event.tool);
        appendToolParts(blocks, event.tool, idPrefix);
        renderables.call(event.tool);
        break;
      case 'structured_draft':
        upsertStructuredDraft(blocks, event.text, idPrefix);
        break;
      case 'structured':
        settleStructured(blocks, event.structured, idPrefix);
        break;
      case 'citation':
        foldCitation(blocks, event, idPrefix);
        break;
      case 'guardrail':
        addAheadOfText(blocks, {
          id: nextBlockId(idPrefix),
          kind: 'guardrail',
          guardrail: event.guardrail,
        });
        break;
      case 'resend':
        if (event.reply === 'continued' && event.notice) {
          addAheadOfText(blocks, {
            id: nextBlockId(idPrefix),
            kind: 'resumed',
            message: event.notice,
          });
        }
        break;
      case 'stage':
        for (const steer of event.injected ?? []) blocks.push(...injectedBlocks(steer, idPrefix));
        break;
      default: {
        renderables.take(event);
        const block = standaloneBlock(event, idPrefix);
        if (block) blocks.push(block);
      }
    }
  }

  return blocks;
}

/** One conversation turn as blocks: the user draft's blocks followed by the assistant events folded into blocks. */
function foldConversationTurn(
  draft: UserTurnDraft,
  assistantEvents: readonly TurnEvent[],
  options: FoldTurnEventsOptions = {},
): TranscriptBlock[] {
  return [...buildUserTurnBlocks(draft, 'user'), ...foldTurnEvents(assistantEvents, options)];
}

export { buildUserTurnBlocks, foldConversationTurn, foldTurnEvents, resetBlockIds };
