import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { keptReply } from '../../src/kernel/turn-events.ts';
import type { Source, TurnEvent } from '../../src/kernel/types.ts';

const page: Source = { title: 'Room guide', uri: 'https://example.com/room', type: 'web' };
const grounded: Source = { title: 'Lamp guide', uri: 'https://example.com/lamp', type: 'web' };

const toolCitation: TurnEvent = { type: 'citation', sources: [page], callId: 'call_1' };
const providerCitation: TurnEvent = { type: 'citation', sources: [grounded] };

const text = (value: string): TurnEvent => ({ type: 'text', text: value });
const citations = (events: readonly TurnEvent[]) =>
  keptReply(events).filter((event) => event.type === 'citation');

Deno.test('an attempt keeps the citation of a tool call that ran before it', () => {
  const events: TurnEvent[] = [
    toolCitation,
    text('draft'),
    { type: 'attempt', attempt: 1, reason: 'validation' },
    text('final'),
  ];
  assertEquals(citations(events), [toolCitation]);
  assertEquals(
    keptReply(events).filter((event) => event.type === 'text'),
    [text('final')],
  );
});

Deno.test('an attempt drops a provider citation, which has no callId', () => {
  const events: TurnEvent[] = [
    text('draft'),
    providerCitation,
    { type: 'attempt', attempt: 1, reason: 'validation' },
    text('final'),
  ];
  assertEquals(citations(events), []);
});

Deno.test('a retracted resend keeps a tool citation and drops a provider one', () => {
  const events: TurnEvent[] = [
    text('draft'),
    toolCitation,
    providerCitation,
    { type: 'resend', stop: { kind: 'provider_error' }, reply: 'retracted' },
    text('final'),
  ];
  assertEquals(citations(events), [toolCitation]);
});

Deno.test('a stage that released nothing keeps a tool citation and drops a provider one', () => {
  const events: TurnEvent[] = [
    text('draft'),
    toolCitation,
    providerCitation,
    { type: 'stage', stage: 'before_end', released: 0 },
    text('final'),
  ];
  assertEquals(citations(events), [toolCitation]);
});
