import type { JsonValue, PageFailure } from '@theoremjs/agents';
import type { ClientTurnEvent, StatedTurn } from '../transport.ts';
import type { LiveClientTuning } from './live-options.ts';
import type { LiveCallEnd } from './live-state.ts';

/**
 * The page's result for a call: its `output`, which the tool's output schema checks before the
 * model reads it, or `failed` when the page could not do the call. The host picks the failure's
 * `code`; the call fails as a handler's `ToolFailed` does, with kind `failed`.
 */
export type PageToolAnswer = { output: unknown } | { failed: PageFailure };

/**
 * What a page tool returns: its answer, and steps to run after it. `afterDelivered` runs once the
 * relay has that answer: use it for what would cut the answer off. `afterHeard` runs later, once
 * the model's reply is over and heard: the reply ended and the call played all of its sound. Use
 * it for what would cut the reply off, such as hanging up after the model says goodbye. It runs
 * at once when the reply is interrupted, and when the call ends first. Neither runs when the
 * answer never reaches the relay.
 */
export type PageToolResult = PageToolAnswer & {
  afterDelivered?: () => void;
  afterHeard?: () => void;
};

/** One page tool: what the page does for a call the model made, and what it tells the model. */
export type PageTool = (
  args: Record<string, unknown>,
  call: { callId: string; operationId: string },
) => PageToolResult | Promise<PageToolResult>;

/** The answer alone, as it goes to the relay: `afterDelivered` and `afterHeard` stay on the page. */
export function pageToolAnswer(result: PageToolResult): PageToolAnswer {
  return 'failed' in result ? { failed: result.failed } : { output: result.output };
}

/**
 * The page's tools, by name: each answers a tool the profile declares with
 * `answeredBy: 'page'`. Any other tool runs on the relay, gates and all.
 */
export type PageTools = Record<string, PageTool>;

/** What a host gives a live call. The tuning fields keep Theorem's behaviour when left out. */
export type LiveCallOptions = LiveClientTuning & {
  /** The value chosen for each of the profile's `inputs.options`, read as the call starts. */
  options?: Record<string, string>;
  /** Which prompt lines the call gets, for a host that lets its page choose (`pageStatesTurn`). */
  stated?: StatedTurn;
  /** The model picked for the call, read as the call starts, when the profile allows it. */
  model?: string;
  /** That model's effort, read as the call starts, when the binding allows it. */
  effort?: string;
  /**
   * What the page tells the agent: any JSON. It goes with the call's opening, and
   * again whenever it changes, as background the agent reads without replying.
   */
  context?: unknown;
  pageTools?: PageTools;
  /** Every event the session sends, as `LiveClientOptions.onTurnEvent`; Theorem's UI still draws its own. */
  onTurnEvent?: (event: ClientTurnEvent) => void;
  /** The provider said the session will close soon, with the time left when it said. */
  onSessionClosing?: (timeLeftMs?: number) => void;
  /** The relay opened the call: the id it gave the call, and the profile it runs. */
  onSessionReady?: (info: { sessionId?: string; profile?: string }) => void;
  /** The host's own message from its relay, as `LiveClientOptions.onHostMessage`. */
  onHostMessage?: (message: JsonValue) => void;
  /**
   * The call ended, and why, as `LiveClientOptions.onCallEnded`: once for each call the person
   * starts. A call whose component unmounts ends as the person ending it.
   */
  onCallEnded?: (end: LiveCallEnd) => void;
  /** The reason a hang-up's close frame carries, read as the call hangs up, as `LiveClientOptions.hangUpReason`. */
  hangUpReason?: () => string | undefined;
};

/**
 * Where the page's tools and the profile's disagree, for the builder: a page
 * tool with no handler here leaves the model unanswered, and a handler for a
 * tool the profile does not give the page never runs.
 */
export function pageToolMismatch(
  declared: readonly string[],
  handled: readonly string[],
): { unanswered: string[]; unused: string[] } {
  return {
    unanswered: declared.filter((name) => !handled.includes(name)),
    unused: handled.filter((name) => !declared.includes(name)),
  };
}

/**
 * Says in the console where the page's tools and the profile's disagree. A wrong name is the
 * builder's to fix, so it is never said to the visitor.
 */
export function warnPageToolMismatch(
  declared: readonly string[],
  handled: readonly string[],
): void {
  const { unanswered, unused } = pageToolMismatch(declared, handled);
  for (const name of unanswered) {
    // labels-exempt: builder diagnostic
    console.warn(
      `Theorem: page tool '${name}' has no handler in pageTools; the agent gets no answer.`,
    );
  }
  for (const name of unused) {
    // labels-exempt: builder diagnostic
    console.warn(
      `Theorem: pageTools has '${name}', which the profile does not declare answeredBy: 'page'.`,
    );
  }
}

/** `warnPageToolMismatch` for a client that asks again and again: it warns once for each set of names. */
export function pageToolWarner(): (
  declared: readonly string[] | undefined,
  handlers: object | undefined,
) => void {
  let warned: string | undefined;
  return (declared, handlers) => {
    if (declared === undefined) return;
    const handled = Object.keys(handlers ?? {}).sort();
    const key = JSON.stringify([declared, handled]);
    if (key === warned) return;
    warned = key;
    warnPageToolMismatch(declared, handled);
  };
}
