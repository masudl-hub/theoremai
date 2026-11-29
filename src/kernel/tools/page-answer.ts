import { z } from 'zod';
import { labelText } from '../../guardrails/labels.ts';
import { ToolFailed } from './failed.ts';
import type { PageFailure, ToolContext, ToolHandler } from './types.ts';
import { uncheckedOutput } from './unchecked-output.ts';

/** A page's `failed` answer, as every wire that carries one checks it. */
export const pageFailureSchema: z.ZodType<PageFailure> = z.strictObject({
  code: z.string().min(1),
  message: z.string().min(1).optional(),
  details: z.record(z.string(), z.unknown()).optional(),
});

/**
 * The handler of a function tool the page answers (`answeredBy: 'page'`): it returns what the
 * page sent for the call (`ctx.page.output`), which the tool's `output` schema then checks. A
 * page that failed the call settles it as a handler throwing `ToolFailed` does, with kind
 * `failed`. A call the page never answered fails to the model. A call run with no answer at all
 * never reaches here: it is held at a `page` gate.
 */
export function pageAnswerHandler(name: string): ToolHandler<unknown, unknown> {
  return (_input: unknown, ctx: ToolContext) => {
    const { page } = ctx;
    if (page && 'output' in page) return uncheckedOutput(page.output);
    if (page?.failed) {
      const { code, message, details } = page.failed;
      throw new ToolFailed({
        code,
        kind: 'failed',
        message: message ?? code,
        ...(details ? { details } : {}),
      });
    }
    const { labels } = ctx.profile;
    if (page?.timedOut) throw new Error(labelText('tool.page_timed_out', {}, labels));
    throw new Error(labelText('tool.page_no_answer', { tool: name }, labels));
  };
}
