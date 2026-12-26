// invariant: A `client-renderable` block is built from a turn's events or its saved calls, never saved
// itself, so a page that watched a reply and one that opens it later show the same content.

import {
  contentOf,
  type DeclaresRenderable,
  renderedInputFields,
  renderedOutputFields,
} from '../kernel/tools/client-renderable.ts';
import type { ToolCallEvent, TurnEvent, TurnEventOf } from '../kernel/types.ts';
import { toolCallRanWith } from './tool-calls.ts';
import type { ClientRenderableBlock, ToolBlock, ToolCall, TranscriptBlock } from './types.ts';

/** One item a reply shows, and the calls its content and its draft came from. */
type LiveItem = {
  block: ClientRenderableBlock;
  contentCall?: string;
  draftCall?: string;
};

/** Puts `block` right after the call that first drew it, or last when that call is not shown yet. */
function placeAfterCall(
  blocks: TranscriptBlock[],
  block: ClientRenderableBlock,
  callId: string,
): void {
  const from = blocks.indexOf(block);
  if (from >= 0) blocks.splice(from, 1);
  const call = blocks.findLastIndex(({ kind }, at) => {
    const held = blocks[at];
    return kind === 'tool' && held?.kind === 'tool' && held.tool.callId === callId;
  });
  blocks.splice(call < 0 ? blocks.length : call + 1, 0, block);
}

/**
 * The items a reply shows while its events arrive. An item stands after the call that first drew
 * it. A call that draws it again writes a `draft` over the last content that passed; when that call
 * fails, the item goes back to it. An item with nothing that passed goes when the reply stops.
 */
export class LiveRenderables {
  /** By the callId of the call that first drew the item. */
  private readonly items = new Map<string, LiveItem>();
  /** The item each call draws, in the order the calls came. */
  private readonly roots = new Map<string, string>();

  constructor(
    private readonly blocks: TranscriptBlock[],
    private readonly nextId: () => string,
  ) {}

  /** What an event other than a call's own changes in the items. */
  take(event: TurnEvent): void {
    if (event.type === 'client_renderable_draft') this.draft(event);
    else if (event.type === 'client_renderable') this.show(event);
    else if (event.type === 'done' || event.type === 'error') this.stop();
  }

  /** The next piece of a field a call is writing. */
  private draft({
    callId,
    name,
    replaces,
    field,
    text,
  }: TurnEventOf<'client_renderable_draft'>): void {
    const item = this.itemOf(callId, name, replaces);
    if (this.isBefore(callId, item.draftCall ?? item.contentCall)) return;
    const { block } = item;
    const written = item.draftCall === callId ? block.draft : undefined;
    item.draftCall = callId;
    block.callId = callId;
    block.draft = { ...written, [field]: (written?.[field] ?? '') + text };
  }

  /** What a completed call made. */
  private show({ callId, name, replaces, content }: TurnEventOf<'client_renderable'>): void {
    const item = this.itemOf(callId, name, replaces);
    if (this.isBefore(callId, item.contentCall)) return;
    item.block.content = content;
    item.contentCall = callId;
    if (!item.draftCall || !this.isBefore(callId, item.draftCall)) this.dropDraft(item);
  }

  /** A call's own event: where it stands, and whether its draft came to nothing. */
  call(tool: ToolCallEvent): void {
    if (tool.phase === undefined) {
      const root = this.rootOf(tool.callId, tool.renders?.replaces);
      const item = root === tool.callId ? this.items.get(root) : undefined;
      if (item) placeAfterCall(this.blocks, item.block, root);
      return;
    }
    if (tool.phase !== 'error' && tool.phase !== 'cancel') return;
    const item = this.items.get(this.roots.get(tool.callId) ?? tool.callId);
    // why: With nothing to go back to, the draft stays for the call that corrects it.
    if (item?.contentCall && item.draftCall === tool.callId) this.dropDraft(item);
  }

  /** The reply stopped: only content that passed stays. */
  private stop(): void {
    for (const [root, item] of this.items) {
      this.dropDraft(item);
      if (item.contentCall) continue;
      this.blocks.splice(this.blocks.indexOf(item.block), 1);
      this.items.delete(root);
    }
  }

  private dropDraft(item: LiveItem): void {
    delete item.block.draft;
    delete item.draftCall;
    if (item.contentCall) item.block.callId = item.contentCall;
  }

  private rootOf(callId: string, replaces: string | undefined): string {
    const root = this.roots.get(callId) ?? replaces ?? callId;
    this.roots.set(callId, root);
    return root;
  }

  private itemOf(callId: string, name: string, replaces?: string): LiveItem {
    const root = this.rootOf(callId, replaces);
    const held = this.items.get(root);
    if (held) return held;
    const block: ClientRenderableBlock = {
      id: this.nextId(),
      kind: 'client-renderable',
      name,
      callId,
    };
    const item: LiveItem = { block };
    this.items.set(root, item);
    placeAfterCall(this.blocks, block, root);
    return item;
  }

  /** Whether `callId` came before `other`. */
  private isBefore(callId: string, other: string | undefined): boolean {
    if (other === undefined || other === callId) return false;
    const order = [...this.roots.keys()];
    return order.indexOf(callId) < order.indexOf(other);
  }
}

/** The tools a saved transcript's calls are read by, such as a `ToolRegistry`. */
export type RenderableTools = {
  get(name: string): DeclaresRenderable | undefined;
};

/** What a saved call made for the person, by its tool's declaration; none unless it completed. */
function savedContent(call: ToolCall, tools: RenderableTools): Record<string, unknown> | undefined {
  const tool = tools.get(call.name);
  if (!tool?.clientRenderable || call.state?.phase !== 'complete') return undefined;
  const content = {
    ...contentOf(renderedInputFields(tool), toolCallRanWith(call)),
    ...contentOf(renderedOutputFields(tool), call.state.output),
  };
  return Object.keys(content).length > 0 ? content : undefined;
}

/** `blocks` without what their calls made for the person: a transcript as a store keeps it. */
export function withoutClientRenderables(blocks: readonly TranscriptBlock[]): TranscriptBlock[] {
  return blocks.filter((block) => block.kind !== 'client-renderable');
}

/**
 * A saved transcript with the `client-renderable` blocks its completed calls made, read by the
 * declarations `tools` holds now: a tool no longer registered shows nothing. Each item stands after
 * the call that first drew it and shows the last call that drew it. When a page starts after that
 * first call, the item stands at the first call the page holds. Run it before `blockWithoutToolData`,
 * which takes away what it reads. Blocks already there are built again, never doubled. An item has the
 * `host` value of the call it stands after, so it stays in that call's reply.
 */
export function withClientRenderables(
  blocks: readonly TranscriptBlock[],
  tools: RenderableTools,
): TranscriptBlock[] {
  const saved = withoutClientRenderables(blocks);
  // why: A provider may reuse a callId in a later reply, so an id names the last call before it.
  const roots = new Map<string, ToolBlock>();
  const shown = new Map<ToolBlock, ClientRenderableBlock>();
  for (const block of saved) {
    if (block.kind !== 'tool') continue;
    const { tool } = block;
    const root = (tool.renders?.replaces && roots.get(tool.renders.replaces)) || block;
    roots.set(tool.callId, root);
    if (tool.renders?.replaces) roots.set(tool.renders.replaces, root);
    const content = savedContent(tool, tools);
    if (!content) continue;
    shown.set(root, {
      id: `${root.id}-renderable`,
      kind: 'client-renderable',
      name: tool.name,
      callId: tool.callId,
      content,
      ...(root.host ? { host: root.host } : {}),
    });
  }
  return saved.flatMap((block) => {
    const made = block.kind === 'tool' ? shown.get(block) : undefined;
    return made ? [block, made] : [block];
  });
}
