import '../fixtures/test-host.ts';
import { assertEquals } from '@std/assert';
import { historyMessageParts } from '../../src/kernel/interaction-parts.ts';
import { projectForModel } from '../../src/kernel/tools/execute.ts';
import { formatToolResult } from '../../src/kernel/tools/model-text.ts';
import type { FunctionToolDef } from '../../src/kernel/tools/types.ts';
import {
  historyStep,
  wireInteractionPart,
} from '../../src/providers/google/interactions/framing.ts';
import {
  buildChatMessages,
  wireMessageContent,
} from '../../src/providers/openrouter/openai/compat.ts';
import { stubCompleteRequest } from '../fixtures/provider-request.ts';

const visible = { exposeToModel: true } as FunctionToolDef;

Deno.test('tool-result fidelity round-trip: project → adapters keep media parts', () => {
  const projected = projectForModel(visible, {
    finding: 'shortlist',
    candidates: [{ index: 1, caption: 'palm' }],
    parts: [
      { type: 'text', text: '1.', caption: true },
      { type: 'image', mimeType: 'image/jpeg', data: '/9j/abc' },
      { type: 'text', text: '2. missing preview' },
    ],
  });

  assertEquals(projected.parts, [
    { type: 'text', text: '1.', caption: true },
    { type: 'image', mimeType: 'image/jpeg', data: '/9j/abc' },
    { type: 'text', text: '2. missing preview' },
  ]);
  assertEquals((projected.data as { parts?: unknown }).parts, undefined);
  assertEquals(formatToolResult(projected).includes('/9j/abc'), false);

  const historyMsg = {
    role: 'tool' as const,
    tool_call_id: 'call_1',
    name: 'fetch_stock_media',
    content: formatToolResult(projected),
    parts: projected.parts,
  };

  assertEquals(historyStep(historyMsg), {
    type: 'function_result',
    name: 'fetch_stock_media',
    call_id: 'call_1',
    result: historyMessageParts(historyMsg).map(wireInteractionPart),
  });

  const messages = buildChatMessages(stubCompleteRequest({ history: [historyMsg], input: [] }));
  // A Chat Completions photo follows the result, behind its caption.
  assertEquals(
    messages.at(-1)?.content,
    wireMessageContent([
      { type: 'text', text: 'Files from the fetch_stock_media result:' },
      { type: 'text', text: '1.' },
      { type: 'image', mimeType: 'image/jpeg', data: '/9j/abc' },
    ]),
  );

  assertEquals(wireMessageContent(projected.parts ?? []), [
    { type: 'text', text: '1.' },
    {
      type: 'image_url',
      image_url: { url: 'data:image/jpeg;base64,/9j/abc' },
    },
    { type: 'text', text: '2. missing preview' },
  ]);
});

Deno.test('projectForModel: the model reads bytes without the sent mark, description or metadata, and no reference', () => {
  const uri = 'gs://bucket/card.pdf';
  const projected = projectForModel(visible, {
    finding: 'card',
    parts: [
      {
        type: 'image',
        mimeType: 'image/png',
        data: 'abc',
        sent: true,
        metadata: { alt: 'Card art' },
      },
      {
        type: 'document',
        mimeType: 'application/pdf',
        uri,
        description: 'A library card',
        metadata: { caption: 'Your card' },
      },
    ],
  });
  assertEquals(projected.parts, [{ type: 'image', mimeType: 'image/png', data: 'abc' }]);
  assertEquals(projected.media, [
    {
      type: 'image',
      mimeType: 'image/png',
      data: 'abc',
      sent: true,
      metadata: { alt: 'Card art' },
    },
    {
      type: 'document',
      mimeType: 'application/pdf',
      uri,
      description: 'A library card',
      metadata: { caption: 'Your card' },
    },
  ]);
  assertEquals(formatToolResult(projected).includes(uri), false);
  const historyMsg = {
    role: 'tool' as const,
    tool_call_id: 'call_1',
    name: 'make_card',
    content: formatToolResult(projected),
    parts: projected.parts,
  };
  const google = JSON.stringify(historyStep(historyMsg));
  const compat = JSON.stringify(
    buildChatMessages(stubCompleteRequest({ history: [historyMsg], input: [] })),
  );
  for (const wire of [google, compat]) {
    assertEquals(wire.includes(uri), false);
    assertEquals(wire.includes('"sent"'), false);
    assertEquals(wire.includes('Your card'), false);
    assertEquals(wire.includes('A library card'), false);
    assertEquals(wire.includes('Card art'), false);
  }
});
