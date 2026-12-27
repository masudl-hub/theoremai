import { type LabelOverrides, labelText } from '../guardrails/labels.ts';
import type { WireFunctionTool } from './turn-events.ts';
import type { ModelRequest, ResolvedGeneration } from './types.ts';

/** The tool a structured turn with tools answers through. */
export const ANSWER_TOOL = 'final_answer';

/**
 * True when the turn's structured output comes from the answer tool, not from a response format.
 *
 * why: Many endpoints refuse a response format beside tools, and many models given both answer in
 * JSON at once without calling a tool. Read it off the turn's generation, not one step's: the
 * step that must answer has its tools taken away, and still answers through this tool.
 */
export function answersByTool(
  generation: Pick<ResolvedGeneration, 'structured' | 'tools'>,
): boolean {
  return generation.structured !== null && generation.tools.wire.length > 0;
}

/** The answer tool for one schema. */
function answerTool(
  structured: NonNullable<ResolvedGeneration['structured']>,
  labels: LabelOverrides | undefined,
): WireFunctionTool {
  return {
    type: 'function',
    name: ANSWER_TOOL,
    description: labelText('structured.answer_tool', {}, labels),
    parameters: structured.jsonSchema,
  };
}

/**
 * The turn's tools and output for a summary of its own conversation: the same tools a reply is
 * offered, the answer tool with them, and plain text out.
 *
 * why: The provider reads the conversation behind the tools it was written with.
 */
export function forSummary(
  generation: Pick<ResolvedGeneration, 'structured' | 'tools'>,
  labels: LabelOverrides | undefined,
): Pick<ResolvedGeneration, 'structured' | 'tools'> {
  const { structured, tools } = generation;
  if (!structured || !answersByTool(generation)) return { structured: null, tools };
  return {
    structured: null,
    tools: { ...tools, wire: [...tools.wire, answerTool(structured, labels)] },
  };
}

/** The request with the answer tool in place of the response format, when the turn answers by tool. */
export function withAnswerTool(
  request: ModelRequest,
  generation: Pick<ResolvedGeneration, 'structured' | 'tools'>,
  labels: LabelOverrides | undefined,
): ModelRequest {
  const { structured } = generation;
  if (!structured || !answersByTool(generation)) return request;
  const tool = answerTool(structured, labels);
  return { ...request, structured: null, wireTools: [...(request.wireTools ?? []), tool] };
}
