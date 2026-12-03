import { TOOL_ACCESS, type ToolAccess } from '../vocabulary.ts';
import type { RegisteredTool, ToolAccessByInput } from './types.ts';

/** A tool's access as declared: one value for every call, or a value per call from its input. */
export type DeclaredAccess = ToolAccess | ToolAccessByInput<never>;

/** True when `access` can change more than `than`: read-only, then read-write, then destructive. */
export function isStrongerAccess(access: ToolAccess, than: ToolAccess): boolean {
  return TOOL_ACCESS.indexOf(access) > TOOL_ACCESS.indexOf(than);
}

function strongest(values: readonly ToolAccess[]): ToolAccess {
  return values.reduce((top, value) => (isStrongerAccess(value, top) ? value : top));
}

/**
 * A tool's access with no call in view: its plain `access`, or the strongest of the `values` its
 * per-call `access` can pick. Lists, MCP hints and tool tokens read this.
 */
export function toolAccessCeiling(tool: { access: DeclaredAccess }): ToolAccess {
  return typeof tool.access === 'string' ? tool.access : strongest(tool.access.values);
}

/**
 * One call's access from its input after the input schema checked it. `undefined` when the tool
 * picks per call and cannot pick for this input: `of` throws, or picks a value outside `values`.
 */
export function accessOfParsed(
  tool: { access: ToolAccess | ToolAccessByInput<unknown> },
  parsed: unknown,
): ToolAccess | undefined {
  const declared = tool.access;
  if (typeof declared === 'string') return declared;
  let picked: ToolAccess;
  try {
    picked = declared.of(parsed);
  } catch {
    // why: A call whose access cannot be picked carries none; every decision on it takes the ceiling.
    return undefined;
  }
  return declared.values.includes(picked) ? picked : undefined;
}

/**
 * The access a tool's call has, from the call's input as the model sent it. Input the schema
 * refuses gives `undefined`, as does a per-call `access` that cannot pick for it.
 */
export function toolAccessForCall(tool: RegisteredTool, input: unknown): ToolAccess | undefined {
  // invariant: Only function, HTTP, and MCP tools pick per call, and each has an input schema.
  if (typeof tool.access === 'string') return tool.access;
  const parsed = tool.input.safeParse(input);
  return parsed.success ? accessOfParsed(tool, parsed.data) : undefined;
}

/**
 * The access a decision on a call goes by: the call's access, or the tool's strongest when the
 * call's cannot be picked. It never falls to a weaker access than the call can have.
 */
export function decidedAccess(
  tool: { access: ToolAccess | ToolAccessByInput<unknown> },
  parsed: unknown,
): ToolAccess {
  return accessOfParsed(tool, parsed) ?? toolAccessCeiling(tool);
}

/** The access a decision on a call goes by, from the call's input as the model sent it. */
export function decidedAccessForCall(tool: RegisteredTool, input: unknown): ToolAccess {
  return toolAccessForCall(tool, input) ?? toolAccessCeiling(tool);
}
