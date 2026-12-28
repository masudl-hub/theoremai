/**
 * Functions of the client whose own form takes something a Swift app cannot send, such as a
 * function: each takes plain data here. `scripts/gen-swift-client.ts` writes Swift for these
 * first, and then for what the client exports.
 *
 * @module
 */

import type { DecisionAsset, DecisionJson } from '@theoremjs/agents';
import {
  type DecisionImages,
  droppedImages as dropped,
} from '../../react/src/client/decision-images.ts';
import { type LabelText, resultMeta as meta } from '../../react/src/ui/labels.ts';
import {
  type HostToolView,
  type TheoremHostCall,
  timeFormats,
  hostConsoleView as viewOf,
} from '../../web/src/client/index.ts';

/** The line under a decision's or an embedding's result. `tokens` is its words for the tokens used. */
export function resultMeta(
  t: LabelText,
  usd: Intl.NumberFormat,
  result: {
    model: string;
    usage?: { inputTokens?: number; costUsd?: number };
    elapsedMs?: number | null;
    tokens: string;
  },
): string {
  return meta(t, usd, { ...result, tokens: () => result.tokens });
}

/** How each date of a time chart reads: on its axis, and in full. */
export function chartDates(dates: readonly string[], locale: string): ChartDate[] {
  const options = timeFormats(dates);
  const tick = new Intl.DateTimeFormat(locale, options.tick);
  const when = new Intl.DateTimeFormat(locale, options.when);
  return dates.map((text) => {
    const date = new Date(text);
    if (Number.isNaN(date.getTime())) return { tick: text, when: text };
    return { tick: tick.format(date), when: when.format(date) };
  });
}
export type ChartDate = { tick: string; when: string };

/** What a host's console shows: the picked tool, its request, its call on show, and the calls before it. */
export function hostConsoleView(args: {
  tools: readonly HostToolView[];
  picked?: string;
  drafts: Readonly<Record<string, string>>;
  calls: readonly TheoremHostCall[];
  shownId: string | null;
}): HostConsole {
  return viewOf({ ...args, picked: args.picked });
}
export type HostConsole = {
  tool: HostToolView | undefined;
  text: string;
  shown: TheoremHostCall | null;
  earlier: TheoremHostCall[];
};

/** The images and state after files are dropped, each file with the image read from it. */
export function droppedImages(
  files: readonly { file: File; image: DecisionAsset }[],
  held: { images: DecisionImages; host?: DecisionImages; state: Record<string, DecisionJson> },
): { images: DecisionImages; state: Record<string, DecisionJson> } {
  return dropped(
    files.map(({ file, image }) => [file, image] as const),
    held,
  );
}

export { interfaceShowsToolData } from '../../src/interface/tool-data.ts';
