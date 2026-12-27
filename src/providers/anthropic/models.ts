/** What the Messages API takes from one Claude model. */
export interface ClaudeModel {
  /** The most output tokens one reply may have. */
  maxOutputTokens: number;
  /** It decides for itself how much to think, at the level a request names. */
  adaptiveThinking: boolean;
  /** The API can write a summary of its conversation. */
  summary: boolean;
}

const current: ClaudeModel = { maxOutputTokens: 128_000, adaptiveThinking: true, summary: true };
const budgeted: ClaudeModel = { maxOutputTokens: 64_000, adaptiveThinking: false, summary: false };

/* probed 2026-12-27: `max_tokens` and `capabilities.thinking` of each model the Models API lists,
 * and the supported models in https://platform.claude.com/docs/en/build-with-claude/compaction-on-demand.
 * The Mythos models are not listed for every account: their limits are the documented ones.
 */
const MODELS: Readonly<Record<string, ClaudeModel>> = {
  'claude-fable-5-2': current,
  'claude-mythos-5-2': current,
  'claude-fable-5-1': current,
  'claude-mythos-5-1': current,
  'claude-fable-5': current,
  'claude-mythos-5': current,
  'claude-opus-5-6': current,
  'claude-opus-5-5': current,
  'claude-opus-5': current,
  'claude-opus-4-8': current,
  'claude-opus-4-7': current,
  'claude-opus-4-6': current,
  'claude-opus-4-5': budgeted,
  'claude-opus-4-5-20251101': budgeted,
  'claude-sonnet-5-6': current,
  'claude-sonnet-5-5': current,
  'claude-sonnet-5': current,
  'claude-sonnet-4-6': current,
  'claude-haiku-5-5': current,
  'claude-haiku-4-5': budgeted,
  'claude-haiku-4-5-20251001': budgeted,
};

/** Every model listed here, by its API id. */
export const CLAUDE_MODELS: readonly string[] = Object.keys(MODELS);

/** What is known of a model, or `undefined` for one not listed here: its profile and the API then decide. */
export function claudeModel(apiId: string): ClaudeModel | undefined {
  return Object.hasOwn(MODELS, apiId) ? MODELS[apiId] : undefined;
}
