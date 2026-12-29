import { type LabelOverrides, labelText } from '../../guardrails/labels.ts';
import { landedInReply } from '../../guardrails/tool-fence.ts';
import type { ProviderCheckpoint, ProviderWarning } from '../checkpoint.ts';
import { summaryMessage } from '../interaction-parts.ts';
import { mediaChannelForMime } from '../registry/catalog.ts';
import type {
  CompactedTurn,
  CompactionFailure,
  CompactionMeter,
  CompactionResult,
  CompactionSpec,
  CompactionTriggerContext,
  InteractionPart,
  Profile,
  TurnHistoryMessage,
  TurnInput,
  TurnRequest,
  TurnTokens,
} from '../types.ts';
import type { Equals } from '../util/exact-type.ts';
import { loadTokenEstimator } from './token-estimate.ts';

/** A history divided into the messages to compact and the messages to keep. */
export interface CompactionSplit {
  toCompact: TurnHistoryMessage[];
  toRetain: TurnHistoryMessage[];
}

/** The count a compaction trigger sees: the tokens, the meter they were counted by and the media parts left out. */
export interface CompactionTokens {
  meter: CompactionMeter;
  /** Token count compared to `compactAt * maxTokens`. */
  tokens: number;
  /**
   * Media parts left out of `tokens` because no verified rule counts them for this model.
   * Always 0 for host-supplied and provider-reported counts.
   */
  unknownMedia: number;
}

/**
 * Whether a compaction takes each field of its turn's request.
 *
 * invariant: Every field a turn request has is answered here, so a new one does not compile until
 * someone says whether it changes the prompt or the tools that saved thinking is bound to.
 */
const FROM_TURN = {
  background: true,
  builtInArgs: true,
  conversationId: true,
  effort: true,
  execution: true,
  host: true,
  metadata: true,
  model: true,
  options: true,
  path: true,
  projectId: true,
  promoted: true,
  sessionPermissions: true,
  system: true,
  answersHeldCall: false,
  continuation: false,
  continueFrom: false,
  credentials: false,
  fetch: false,
  input: false,
  labelName: false,
  lateResults: false,
  links: false,
  now: false,
  onAgentCall: false,
  onEvent: false,
  onStage: false,
  pageExecution: false,
  profile: false,
  providerState: false,
  resolveHost: false,
  sessionId: false,
  signInGate: false,
  signal: false,
  speech: false,
  stepsTaken: false,
  traceparent: false,
} as const satisfies Record<keyof TurnRequest, boolean>;
type TakenFromTurn = {
  [K in keyof TurnRequest]-?: (typeof FROM_TURN)[K] extends true ? K : never;
}[keyof TurnRequest];
true satisfies Equals<TakenFromTurn, Exclude<keyof CompactedTurn, 'input'>>;

/**
 * What a compaction takes from the turn it follows. Spread it into a `compactHistory` request, so
 * that a provider that writes the summary itself reads the prompt and tools the turn ran with.
 */
export function compactedTurn(turn: CompactedTurn): CompactedTurn {
  const taken = Object.entries(turn).filter(
    ([key, value]) => value !== undefined && FROM_TURN[key as keyof TurnRequest],
  );
  const options = turn.input?.options;
  return { ...Object.fromEntries(taken), ...(options ? { input: { options } } : {}) };
}

/** Effective meter; defaults to `'history'`. */
export function compactionMeter(spec: CompactionSpec): CompactionMeter {
  return spec.meter ?? 'history';
}

// why: An exchange starts at each `user` message, except a late result that landed inside a reply;
// system messages before the first one belong to none.
function findExchangeBoundaries(history: TurnHistoryMessage[]): number[] {
  const boundaries: number[] = [];
  for (let i = 0; i < history.length; i++) {
    if (history[i].role === 'user' && !landedInReply(history[i])) {
      boundaries.push(i);
    }
  }
  return boundaries;
}

/** Prefers host-supplied `input.historyTokens`; otherwise estimates `input.history`. */
export async function resolveHistoryTokens(
  input: TurnInput | undefined,
): Promise<Omit<CompactionTokens, 'meter'>> {
  if (input?.historyTokens != null) {
    return { tokens: input.historyTokens, unknownMedia: 0 };
  }
  const history = input?.history ?? [];
  if (history.length === 0) return { tokens: 0, unknownMedia: 0 };
  return await (await loadTokenEstimator()).messages(history);
}

/**
 * `meter: 'input'` prefers this turn's last model call (`timing: 'after'`), else the host's
 * `input.inputTokens` from the previous turn (`timing: 'before'`); `undefined` (do not fire) when
 * neither is positive. It never estimates history.
 */
export async function resolveCompactionTokens(args: {
  spec: CompactionSpec;
  input?: TurnInput;
  /** Tokens of this turn's last model call, when one completed. */
  prompt?: TurnTokens;
}): Promise<CompactionTokens | undefined> {
  const meter = compactionMeter(args.spec);
  if (meter === 'history') {
    return { meter, ...(await resolveHistoryTokens(args.input)) };
  }
  if (args.prompt && args.prompt.input > 0) {
    return { meter, tokens: args.prompt.input, unknownMedia: args.prompt.unknownMedia?.input ?? 0 };
  }
  const fromHost = args.input?.inputTokens;
  if (fromHost == null || fromHost <= 0) return undefined;
  return { meter, tokens: fromHost, unknownMedia: 0 };
}

/** True when the tokens exceed `compactAt` times `maxTokens`. */
export function compactionNeeded(tokens: number, spec: CompactionSpec): boolean {
  return tokens > spec.compactAt * spec.maxTokens;
}

/** `spec.trigger`, when set, decides alone; otherwise the token threshold does. */
export async function shouldCompact(
  resolved: CompactionTokens,
  spec: CompactionSpec,
): Promise<boolean> {
  if (spec.trigger) {
    const ctx: CompactionTriggerContext = {
      tokens: resolved.tokens,
      maxTokens: spec.maxTokens,
      compactAt: spec.compactAt,
      meter: resolved.meter,
      unknownMedia: resolved.unknownMedia,
    };
    return await spec.trigger(ctx);
  }
  return compactionNeeded(resolved.tokens, spec);
}

/**
 * `previousExchanges` semantics:
 * - `0` — compact everything, retain nothing.
 * - `≥ 1` (integer) — retain the last N exchanges.
 * - `(0, 1)` — retain exchanges that fit within this fraction of `maxTokens`,
 *   walking backwards from the most recent (token estimator; unknown media is
 *   not counted).
 */
export async function splitForCompaction(
  history: TurnHistoryMessage[],
  spec: CompactionSpec,
): Promise<CompactionSplit> {
  if (history.length === 0) {
    return { toCompact: [], toRetain: [] };
  }

  if (spec.previousExchanges === 0) {
    return { toCompact: [...history], toRetain: [] };
  }

  const boundaries = findExchangeBoundaries(history);

  if (boundaries.length === 0) {
    return { toCompact: [...history], toRetain: [] };
  }

  let cutIndex: number;

  if (spec.previousExchanges >= 1) {
    const keep = Math.min(spec.previousExchanges, boundaries.length);
    cutIndex = boundaries[boundaries.length - keep];
  } else {
    const budget = spec.previousExchanges * spec.maxTokens;
    const estimator = await loadTokenEstimator();
    let accumulated = 0;
    cutIndex = history.length;
    for (let i = boundaries.length - 1; i >= 0; i--) {
      const exchangeStart = boundaries[i];
      const exchangeEnd = i < boundaries.length - 1 ? boundaries[i + 1] : history.length;
      const exchangeMessages = history.slice(exchangeStart, exchangeEnd);
      const exchangeTokens = estimator.messages(exchangeMessages).tokens;
      if (accumulated + exchangeTokens > budget) {
        break;
      }
      accumulated += exchangeTokens;
      cutIndex = exchangeStart;
    }
  }

  if (cutIndex <= 0) {
    return { toCompact: [], toRetain: [...history] };
  }

  return {
    toCompact: history.slice(0, cutIndex),
    toRetain: history.slice(cutIndex),
  };
}

function isCompactionSummary(message: TurnHistoryMessage): boolean {
  return message.metadata?.compactionSummary === true;
}

/**
 * The split a provider's own summary is written for: it ends before the model's last reply, which
 * is kept word for word. `undefined` where there is no such place.
 *
 * why: The provider is then asked about exactly the conversation that reply was written to, so the
 * reply's thinking, and that of the messages after it, stays good behind the summary.
 * A system message goes with the prompt, and one that is summarized would change the prompt the kept
 * thinking was written behind.
 */
export function providerSplit(split: CompactionSplit): CompactionSplit | undefined {
  const { toCompact, toRetain } = split;
  const reply = toCompact.at(-1);
  const asked = toCompact.at(-2);
  if (toRetain.length === 0 || toCompact[0]?.role === 'system') return undefined;
  if (reply?.role !== 'assistant' || reply.tool_calls?.length) return undefined;
  if (!asked || asked.role === 'assistant') return undefined;
  return { toCompact: toCompact.slice(0, -1), toRetain: [reply, ...toRetain] };
}

function textPart(text: string): InteractionPart {
  return { type: 'text', text };
}

/**
 * `toCompact` as the compactor reads it: media its profile does not accept is
 * left out, and tool calls and results become the assistant's text, so no
 * provider needs the tools declared to read them. A result's files follow it
 * in a user message.
 */
export function compactorHistory(
  toCompact: readonly TurnHistoryMessage[],
  compactor: Profile,
): { history: TurnHistoryMessage[]; droppedMedia: number } {
  const labels: LabelOverrides | undefined = compactor.labels;
  const toolNames = new Map<string, string>();
  let droppedMedia = 0;
  const readable = (parts: readonly InteractionPart[] | undefined): InteractionPart[] =>
    (parts ?? []).filter((part) => {
      if (part.type === 'text' || mediaChannelForMime(compactor, part.mimeType)) return true;
      droppedMedia += 1;
      return false;
    });

  const history: TurnHistoryMessage[] = [];
  for (const message of toCompact) {
    for (const call of message.tool_calls ?? []) toolNames.set(call.id, call.function.name);
    const parts = readable(message.parts);
    if (message.role === 'tool') {
      const tool =
        message.name ?? (message.tool_call_id ? toolNames.get(message.tool_call_id) : undefined);
      const result = message.content ?? '';
      history.push({
        role: 'assistant',
        parts: [
          textPart(labelText('compaction.tool_result', { tool: tool ?? '', result }, labels)),
        ],
      });
      // why: Chat Completions takes only text in assistant content, and endpoints that enforce it refuse the call.
      if (parts.length > 0) {
        history.push({
          role: 'user',
          parts: [
            textPart(labelText('compaction.tool_files', { tool: tool ?? '' }, labels)),
            ...parts,
          ],
        });
      }
      continue;
    }
    const calls = (message.tool_calls ?? []).map((call) =>
      textPart(
        labelText(
          'compaction.tool_call',
          { tool: call.function.name, arguments: call.function.arguments },
          labels,
        ),
      ),
    );
    const all = [...parts, ...calls];
    if (!message.content && all.length === 0) continue;
    history.push({
      role: message.role,
      ...(message.content ? { content: message.content } : {}),
      ...(all.length > 0 ? { parts: all } : {}),
      ...(message.name ? { name: message.name } : {}),
      // why: the compactor reads the host's context in its fence too, never as the host's words.
      ...(message.from ? { from: message.from } : {}),
    });
  }
  return { history, droppedMedia };
}

/** What the compactor returned: a summary, or why there is none. */
export type CompactorRun = {
  /** Why the provider's own summary failed, when the compactor ran in its place. */
  providerFailure?: CompactionFailure;
} & (
  | {
      summary: string;
      droppedMedia: number;
      tokens?: TurnTokens;
      /** The state for the summary and the kept messages, when the provider wrote the summary itself. */
      providerState?: ProviderCheckpoint;
      /** Why the kept messages' thinking was left out of that state. */
      providerWarning?: ProviderWarning;
      /** The split the provider's summary was written for. */
      split?: CompactionSplit;
    }
  | { failure: CompactionFailure; droppedMedia: number; tokens?: TurnTokens }
);

/**
 * The history after one compaction. A failed compactor never leaves a hollow
 * summary: under `maxTokens` the history stays whole for the next turn to try
 * again; over it, `toCompact` is dropped (keeping any earlier summary) so the
 * turn still fits.
 */
export function compactionResult(
  split: CompactionSplit,
  run: CompactorRun,
  tokens: number,
  spec: CompactionSpec,
): CompactionResult {
  const { toCompact, toRetain } = ('summary' in run && run.split) || split;
  const shared = {
    toCompact,
    droppedMedia: run.droppedMedia,
    ...(run.tokens ? { tokens: run.tokens } : {}),
    ...(run.providerFailure ? { providerFailure: run.providerFailure } : {}),
  };
  if ('summary' in run) {
    return {
      ...shared,
      outcome: 'compacted',
      summary: run.summary,
      history: [summaryMessage(run.summary), ...toRetain],
      ...(run.providerState ? { providerState: run.providerState } : {}),
      ...(run.providerWarning ? { providerWarning: run.providerWarning } : {}),
    };
  }
  if (tokens > spec.maxTokens) {
    return {
      ...shared,
      outcome: 'dropped',
      failure: run.failure,
      history: [...toCompact.filter(isCompactionSummary), ...toRetain],
    };
  }
  return {
    ...shared,
    outcome: 'deferred',
    failure: run.failure,
    history: [...toCompact, ...toRetain],
  };
}
