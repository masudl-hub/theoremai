import { assertEquals } from '@std/assert';
import { awaitingFromEvents, gatedToolFromEvents } from '../../src/interface/session.ts';
import type { TurnEvent } from '../../src/kernel/types.ts';
import { toolSnapshot } from '../fixtures/events.ts';

Deno.test('gatedToolFromEvents: reads gate phase', () => {
  const events: TurnEvent[] = [
    { type: 'tool', tool: { name: 'risky', callId: 'g1', arguments: { id: '1' } } },
    {
      type: 'tool',
      tool: {
        name: 'risky',
        callId: 'g1',
        at: 1,
        phase: 'gate',
        gate: { kind: 'permission', tool: 'risky', permission: 'always_confirm' },
      },
    },
    { type: 'done', stop: { kind: 'gate' }, tools: toolSnapshot('risky') },
  ];
  const gated = gatedToolFromEvents(events);
  assertEquals(gated?.name, 'risky');
  assertEquals(gated?.callId, 'g1');
  assertEquals(gated?.gateKind, 'permission');
});

Deno.test('awaitingFromEvents: reads the card ask_user_question awaits', () => {
  const card = {
    title: 'Pick one',
    questions: [{ id: 'q', kind: 'textarea' as const, label: 'Which?' }],
  };
  const allows = { agentDecides: true, somethingElse: true, skip: false };
  const events: TurnEvent[] = [
    { type: 'tool', tool: { name: 'ask_user_question', callId: 'a1', arguments: card } },
    {
      type: 'tool',
      tool: {
        name: 'ask_user_question',
        callId: 'a1',
        at: 1,
        phase: 'complete',
        output: { asked: true },
      },
    },
    {
      type: 'client_renderable',
      name: 'ask_user_question',
      callId: 'a1',
      content: {
        status: 'awaiting_user_input',
        kind: 'questions',
        prompt: 'Pick one',
        card,
        allows,
      },
    },
    { type: 'tool', tool: { name: 'lookup', callId: 'b1', arguments: {} } },
    { type: 'tool', tool: { name: 'lookup', callId: 'b1', at: 1, phase: 'complete', output: {} } },
    { type: 'done', stop: { kind: 'completed' } },
  ];
  // why: The reply goes on with another call after the card; the card still waits.
  const awaiting = awaitingFromEvents(events);
  assertEquals(awaiting?.name, 'ask_user_question');
  assertEquals(awaiting?.callId, 'a1');
  assertEquals(awaiting?.arguments, card);
  assertEquals(awaiting?.prompt, 'Pick one');
  assertEquals(awaiting?.card, card);
  assertEquals(awaiting?.allows, allows);
});

Deno.test('awaitingFromEvents: null when complete is not awaiting', () => {
  const events: TurnEvent[] = [
    { type: 'tool', tool: { name: 'lookup', callId: 'c1', arguments: {} } },
    {
      type: 'tool',
      tool: { name: 'lookup', callId: 'c1', at: 1, phase: 'complete', output: { finding: 'ok' } },
    },
  ];
  assertEquals(awaitingFromEvents(events), null);
});
