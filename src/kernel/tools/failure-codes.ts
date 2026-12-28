/**
 * The codes Theorem gives a failed tool call. A host that writes its own words for a failure keys
 * them by this list, so a code Theorem adds is one its map does not compile without.
 *
 * A service's own answer is not in it: `http_<status>` is a tool server's HTTP status, and an MCP
 * failure's code starts with `mcp_`. A code the host states is not in it either: a `ToolFailed`, a
 * stage's `deny`, or the reason a background call was stopped.
 */
export const TOOL_FAILURE_CODES = [
  /** The profile does not allow the tool. */
  'not_allowed',
  /** No tool has this name. */
  'unknown_tool',
  /** The tool exists and is not loaded in this turn. */
  'not_loaded',
  /** The turn does not grant the tool. */
  'not_gated',
  /** The step can only answer, so it has no tools. */
  'not_offered',
  /** The provider runs this tool, so a call to it does not run here. */
  'provider_native',
  /** The loop guard closed the tool: it failed in too many steps in a row. */
  'tool_failing',
  /** The loop guard refused a call that already failed, sent again with the same input. */
  'same_call',
  /** An agent tool was called more often than one turn allows. */
  'call_limit',
  /** The provider sent arguments that are not a JSON object, or a call with no name. */
  'malformed_arguments',
  /** The input does not fit the tool's schema, or sets a field the host fills. */
  'invalid_input',
  /** The call replaces a drawn item that does not exist. */
  'unknown_item',
  /** The call waits for a call that is not in its step. */
  'wait_unknown',
  /** The calls of a step wait for each other. */
  'wait_cycle',
  /** A guardrail stopped the call's arguments. */
  'arguments_blocked',
  /** The turn has read untrusted content, and the call may not run after it. */
  'tainted_turn',
  /** The call names a destination that the turn may not send to. */
  'remote_destination',
  /** The network rules refused the tool's address. */
  'network_blocked',
  /** The host's `onAgentCall` refused to run the agent. */
  'refused_by_host',
  /** The person declined the approval or the sign-in. */
  'denied',
  /** The approval or the sign-in waited too long. */
  'expired',
  /** The call was stopped before it finished. */
  'cancelled',
  /** The tool has no credential to send, or a stage refused the call and gave no code. */
  'not_authorized',
  /** The tool asked for a permission that its sign-in does not declare. */
  'out_of_scope',
  /** The credential belongs to another service than the one the call goes to. */
  'credential_audience_mismatch',
  /** The tool is at its own request limit, so nothing was sent. */
  'rate_limit_window',
  /** The request did not reach the service, or its answer did not arrive whole. */
  'network_error',
  /** The service did not answer in time. */
  'timeout',
  /** The request failed for another reason. */
  'request_failed',
  /** The service's answer is larger than the tool accepts. */
  'response_too_large',
  /** The service's answer cannot be read. */
  'invalid_response',
  /** The tool's handler threw an error that is not a `ToolFailed`. */
  'handler_error',
  /** The tool's answer does not fit its output schema. */
  'invalid_output',
  /** A guardrail stopped the tool's answer. */
  'output_blocked',
  /** The answer is larger than a background call can keep. */
  'result_too_large',
  /** A background call failed after its turn had its reply. */
  'run_failed',
  /** A background call asked for the person's input after its turn ended. */
  'awaiting_after_reply',
  /** The agent that the tool runs did not finish its turn. */
  'agent_failed',
  /** A host hook that approves, starts, or keeps the call threw an error. */
  'hook_failed',
  /** The call ended with no result. */
  'invoke_failed',
] as const;
/** One of {@linkcode TOOL_FAILURE_CODES}. */
export type ToolFailureCode = (typeof TOOL_FAILURE_CODES)[number];
