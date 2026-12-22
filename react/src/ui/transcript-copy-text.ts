import type { TranscriptBlock } from '@theoremjs/agents/interface';
import type { LabelText } from './labels.ts';

type ToolBlock = Extract<TranscriptBlock, { kind: 'tool' | 'tool-end' }>;

/** A call's name, then what it returned or how it failed. */
function toolCopyText(t: LabelText, { tool }: ToolBlock): string {
  const lines = [t('@theorem.transcript.copy_text.tool', { name: tool.name })];
  const { state } = tool;
  if (state?.phase === 'complete' && state.output !== undefined) {
    lines.push(JSON.stringify(state.output, null, 2));
  } else if (state?.phase === 'error') {
    lines.push(JSON.stringify(state.failure, null, 2));
  }
  return lines.join('\n\n');
}

/** Plain text copied from a transcript block. */
export function transcriptBlockCopyText(t: LabelText, block: TranscriptBlock): string {
  switch (block.kind) {
    case 'user-text':
      return block.text;
    case 'user-attachment':
    case 'user-voice':
      return block.name;
    case 'thought':
      return block.text;
    case 'text':
      return block.text;
    case 'tool':
    case 'tool-end':
      return toolCopyText(t, block);
    case 'client-renderable':
      return block.content ? JSON.stringify(block.content, null, 2) : '';
    case 'structured':
      return JSON.stringify(block.value, null, 2);
    case 'media':
      return t('@theorem.transcript.copy_text.media', { mimeType: block.mimeType });
    case 'grounding':
      return JSON.stringify(block.grounding, null, 2);
    case 'citation':
      return JSON.stringify(block.sources, null, 2);
    case 'evidence':
      return JSON.stringify(block.evidence, null, 2);
    case 'error':
      return block.message;
    case 'guardrail':
    case 'resumed':
    case 'late-results':
    case 'turn-done':
      return '';
  }
}
