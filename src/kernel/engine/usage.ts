import type {
  TurnCost,
  TurnEvent,
  TurnGroundingCount,
  TurnTokenSide,
  TurnTokens,
} from '../types.ts';

/** Provider usage already mapped to the OpenTelemetry GenAI meanings. */
export interface ReportedUsage {
  /** Everything the model read. `undefined` = not reported. */
  input?: number;
  /** Everything the model wrote, reasoning included. `undefined` = not reported. */
  output?: number;
  thinking?: number;
  toolUse?: number;
  cached?: number;
  cacheWrite?: number;
  cacheWrite1h?: number;
  cost?: TurnCost;
  byModality?: TurnTokens['byModality'];
  grounding?: TurnGroundingCount[];
}

export function usageCount(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

/**
 * `TurnTokens` from reported usage, or `undefined` when the provider reported
 * nothing. A missing side is 0 and listed in `estimated`. Input 0 counts as
 * missing, since every model call reads a prompt; an all-zero row (a
 * placeholder some servers stream) reports nothing.
 */
export function reportedTokens(usage: ReportedUsage): TurnTokens | undefined {
  const reportedInput = usage.input ? usage.input : undefined;
  if (reportedInput === undefined && !usage.output) return undefined;
  const estimated: TurnTokenSide[] = [];
  if (reportedInput === undefined) estimated.push('input');
  if (usage.output === undefined) estimated.push('output');
  const input = reportedInput ?? 0;
  const output = usage.output ?? 0;
  return {
    input,
    output,
    ...(usage.thinking ? { thinking: usage.thinking } : {}),
    ...(usage.toolUse ? { toolUse: usage.toolUse } : {}),
    ...(usage.cached ? { cached: usage.cached } : {}),
    ...(usage.cacheWrite ? { cacheWrite: usage.cacheWrite } : {}),
    ...(usage.cacheWrite1h ? { cacheWrite1h: usage.cacheWrite1h } : {}),
    total: input + output,
    ...(usage.cost ? { cost: usage.cost } : {}),
    ...(estimated.length > 0 ? { estimated } : {}),
    ...(usage.byModality ? { byModality: usage.byModality } : {}),
    ...(usage.grounding ? { grounding: usage.grounding } : {}),
  };
}

function sumCost(calls: TurnTokens[]): TurnCost | undefined {
  const costs = calls.flatMap((call) => (call.cost ? [call.cost] : []));
  if (costs.length === 0) return undefined;
  const upstream = costs.flatMap((cost) =>
    cost.upstreamUsd === undefined ? [] : [cost.upstreamUsd],
  );
  const partial = costs.length < calls.length || costs.some((cost) => cost.partial);
  return {
    usd: costs.reduce((sum, cost) => sum + cost.usd, 0),
    ...(upstream.length > 0 ? { upstreamUsd: upstream.reduce((sum, usd) => sum + usd, 0) } : {}),
    ...(partial ? { partial: true } : {}),
    ...(costs.some((cost) => cost.estimated) ? { estimated: true } : {}),
  };
}

/**
 * A modality's share summed across calls, kept only when every call reported
 * that modality: a partial sum would read as exact and be wrong.
 */
function sumByModality(calls: TurnTokens[]): TurnTokens['byModality'] {
  const sides = ['input', 'output', 'cached'] as const;
  const summed: NonNullable<TurnTokens['byModality']> = {};
  for (const side of sides) {
    const [first, ...rest] = calls.map((call) => call.byModality?.[side]);
    const modalities = Object.keys(first ?? {}).filter((modality) =>
      rest.every((counts) => counts?.[modality] !== undefined),
    );
    if (modalities.length === 0) continue;
    summed[side] = Object.fromEntries(
      modalities.map((modality) => [
        modality,
        calls.reduce((sum, call) => sum + (call.byModality?.[side]?.[modality] ?? 0), 0),
      ]),
    );
  }
  return Object.keys(summed).length > 0 ? summed : undefined;
}

/**
 * Grounding use summed per tool over the calls that reported it; a call that
 * ran no grounding tool reports none. `searchQueryCount` sums only when every
 * report of that tool carried it.
 */
function sumGrounding(calls: TurnTokens[]): TurnGroundingCount[] | undefined {
  const byType = new Map<string, TurnGroundingCount[]>();
  for (const entry of calls.flatMap((call) => call.grounding ?? [])) {
    byType.set(entry.type, [...(byType.get(entry.type) ?? []), entry]);
  }
  if (byType.size === 0) return undefined;
  return [...byType].map(([type, entries]) => {
    const queries = entries.every((entry) => entry.searchQueryCount !== undefined);
    return {
      type,
      count: entries.reduce((sum, entry) => sum + entry.count, 0),
      ...(queries
        ? {
            searchQueryCount: entries.reduce(
              (sum, entry) => sum + (entry.searchQueryCount ?? 0),
              0,
            ),
          }
        : {}),
    };
  });
}

/** A turn's usage: the sum of its `tokens` events. `done.tokens` and the turn's span both read it. */
export function sumEventTokens(events: readonly TurnEvent[]): TurnTokens | undefined {
  return sumTokens(events.flatMap((event) => (event.type === 'tokens' ? [event.tokens] : [])));
}

/**
 * A turn's usage with its agent tool calls': its own `tokens` events plus each
 * call's `tokens` on the tool's `complete` or `error`. `done.tokens` reads it;
 * the turn's span keeps `sumEventTokens`, since each call has its own span.
 */
export function sumTurnTokens(events: readonly TurnEvent[]): TurnTokens | undefined {
  return sumTokens(
    events.flatMap((event) => {
      if (event.type === 'tokens') return [event.tokens];
      if (event.type !== 'tool') return [];
      const { tool } = event;
      return (tool.phase === 'complete' || tool.phase === 'error') && tool.tokens
        ? [tool.tokens]
        : [];
    }),
  );
}

/**
 * A side is `estimated` when any call estimated it. Cost is `partial` when some call has none or a
 * partial one; a missing `upstreamUsd` is not missing data, since a provider may report it for some
 * calls only.
 */
export function sumTokens(calls: TurnTokens[]): TurnTokens | undefined {
  if (calls.length === 0) return undefined;
  const add = (pick: (call: TurnTokens) => number | undefined): number =>
    calls.reduce((sum, call) => sum + (pick(call) ?? 0), 0);
  const input = add((call) => call.input);
  const output = add((call) => call.output);
  const thinking = add((call) => call.thinking);
  const toolUse = add((call) => call.toolUse);
  const cached = add((call) => call.cached);
  const cacheWrite = add((call) => call.cacheWrite);
  const cacheWrite1h = add((call) => call.cacheWrite1h);
  const cost = sumCost(calls);
  const byModality = sumByModality(calls);
  const grounding = sumGrounding(calls);
  const sides: TurnTokenSide[] = ['input', 'output'];
  const estimated = sides.filter((side) => calls.some((call) => call.estimated?.includes(side)));
  const unknownMedia: Partial<Record<TurnTokenSide, number>> = {};
  for (const side of sides) {
    const count = add((call) => call.unknownMedia?.[side]);
    if (count > 0) unknownMedia[side] = count;
  }
  return {
    input,
    output,
    ...(thinking ? { thinking } : {}),
    ...(toolUse ? { toolUse } : {}),
    ...(cached ? { cached } : {}),
    ...(cacheWrite ? { cacheWrite } : {}),
    ...(cacheWrite1h ? { cacheWrite1h } : {}),
    total: input + output,
    ...(cost ? { cost } : {}),
    ...(estimated.length > 0 ? { estimated } : {}),
    ...(Object.keys(unknownMedia).length > 0 ? { unknownMedia } : {}),
    ...(byModality ? { byModality } : {}),
    ...(grounding ? { grounding } : {}),
  };
}
