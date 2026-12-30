import { TheoremError } from '../../guardrails/error.ts';

/** What the model does while a live call runs, as `registerTool.live.behavior` sets it. */
export const LIVE_TOOL_BEHAVIORS = [
  /** The model stops and waits for the result. */
  'BLOCKING',
  /** The model goes on talking, and reads the result once its reply has ended. */
  'NON_BLOCKING',
] as const;
/** What the model does while a live call runs. */
export type LiveToolBehavior = (typeof LIVE_TOOL_BEHAVIORS)[number];

/** How the model takes a non-blocking tool's result, as `registerTool.live.scheduling` sets it. */
export const LIVE_TOOL_SCHEDULINGS = [
  /** The model reads the result and says nothing about it. */
  'SILENT',
  /** The model speaks about the result once it has stopped talking. */
  'WHEN_IDLE',
  /** The model stops what it says and speaks about the result at once. */
  'INTERRUPT',
] as const;
/** How the model takes a non-blocking tool's result. */
export type LiveToolScheduling = (typeof LIVE_TOOL_SCHEDULINGS)[number];

/** How a tool runs in a live call. Every field is optional, and other profile types ignore it. */
export interface ToolLive {
  /** Unset is `NON_BLOCKING`: the model goes on talking while the call runs. */
  behavior?: LiveToolBehavior;
  /**
   * How the model takes each answer to the tool's call. Unset sends none: the answer goes once the
   * model's reply has ended, and the model takes it as it does by default. A `BLOCKING` tool takes
   * none.
   */
  scheduling?: LiveToolScheduling;
}

/** A `BLOCKING` tool with a scheduling is refused, as the model reads a waited-for result at once. */
export function assertToolLive(name: string, live: ToolLive | undefined): void {
  if (live?.behavior === 'BLOCKING' && live.scheduling !== undefined) {
    throw new TheoremError(
      'config',
      `Tool "${name}" live.scheduling takes a NON_BLOCKING tool only; live.behavior is 'BLOCKING'`, // labels-exempt: developer contract / internal diagnostic — not end-user or model copy (P2)
    );
  }
}
