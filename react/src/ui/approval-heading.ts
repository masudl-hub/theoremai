import type { ToolGate } from '@theoremjs/agents/kernel';
import { humanize } from '@theoremjs/web/client';
import { type LabelText, toolNameLabel } from './labels.ts';

/** "@concierge wants to check the weather": the tool's `labels.request`, else its name in words. */
export function approvalHeading(
  t: LabelText,
  gate: ToolGate,
  toolName: string,
  agent?: string,
): string {
  const request =
    gate.request ??
    t('@theorem.gate.approval.use_tool', {
      tool: toolNameLabel(t, toolName, humanize(toolName).toLowerCase()),
    });
  return agent
    ? t('@theorem.gate.approval.title', { agent, request })
    : t('@theorem.gate.approval.title_no_agent', { request });
}

/** What an approval card shows that the tool would run with: what it prepared, else its input. */
export function approvalInput(gate: ToolGate, input?: unknown): string {
  const value = gate.preparedArguments ?? input;
  if (typeof value === 'string') return value;
  if (value === undefined || value === null) return '';
  return JSON.stringify(value, null, 2);
}
