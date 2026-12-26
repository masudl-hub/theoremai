import { assertEquals } from '@std/assert';
import { toolCallsOf } from '../../src/interface/mod.ts';
import type { TurnEvent } from '../../src/kernel/types.ts';

const sheets = { name: 'make_sheet', callId: 'call_1', operationId: 'op_1' };
const made: TurnEvent = { type: 'tool', tool: { ...sheets, arguments: { title: 'Waterings' } } };
const gated = (kind: 'auth' | 'confirmation'): TurnEvent => ({
  type: 'tool',
  tool: {
    ...sheets,
    phase: 'gate',
    at: 1,
    gate:
      kind === 'auth'
        ? {
            kind,
            tool: 'Make a spreadsheet',
            authChallenge: {
              slot: 'google',
              authType: 'oauth2',
              service: 'Google Sheets',
              message: 'This needs your Google Sheets account.',
            },
          }
        : { kind, tool: 'Make a spreadsheet' },
  },
});
const ran: TurnEvent = { type: 'tool', tool: { ...sheets, phase: 'running', at: 2 } };
const done: TurnEvent = {
  type: 'tool',
  tool: { ...sheets, phase: 'complete', output: { ok: true }, at: 3 },
};

Deno.test('a call that runs again from its sign-in gate keeps the sign-in after it ends', () => {
  const [call] = toolCallsOf([made, gated('auth'), ran, done]);
  assertEquals(call?.signedIn, { service: 'Google Sheets', slot: 'google', at: 2 });
  assertEquals(call?.state?.phase, 'complete');
});

Deno.test('a call held at its sign-in gate, or passed through another gate, has no sign-in', () => {
  assertEquals(toolCallsOf([made, gated('auth')])[0]?.signedIn, undefined);
  assertEquals(toolCallsOf([made, gated('confirmation'), ran, done])[0]?.signedIn, undefined);
});

Deno.test('a sign-in asked again is not passed until the call runs again', () => {
  const [call] = toolCallsOf([made, gated('auth'), ran, gated('auth')]);
  assertEquals(call?.signedIn, undefined);
  assertEquals(call?.state?.phase, 'gate');
});
