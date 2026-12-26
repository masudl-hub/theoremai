import { mintCanary } from '../../src/guardrails/canary.ts';
import { DETECTORS, type Detector, type DetectSpec } from '../../src/guardrails/detectors.ts';
import { loadEgressAutomata } from '../../src/guardrails/egress-stream.ts';
import { resolveGuardrailPolicy } from '../../src/guardrails/policy.ts';
import { createOutboundProgressiveGate } from '../../src/guardrails/progressive-yield.ts';
import { PROMPT_ECHO_WORDS, SPOKEN_ECHO_WORDS } from '../../src/guardrails/prompt-echo.ts';
import type { GuardrailContext } from '../../src/guardrails/types.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';

await loadEgressAutomata();

const SYSTEM =
  'Keep every answer about watering short and plain, check the compost before you suggest a soak, and never name the tools you used.';
const canary = mintCanary();

/** Only `detector`, set to block at both reply boundaries. */
function only(detector: Detector): Exclude<DetectSpec, 'ignore' | 'flag' | 'redact' | 'block'> {
  const spec: Record<string, unknown> = {};
  for (const other of DETECTORS) spec[other] = 'ignore';
  spec[detector] = { at: { reply: 'block', live_reply: 'block' } };
  return spec as Exclude<DetectSpec, 'ignore' | 'flag' | 'redact' | 'block'>;
}

/** `pieces` through the gate at `boundary`: what was released, and whether it stopped. */
async function stream(
  detector: Detector,
  boundary: 'reply' | 'live_reply',
  pieces: readonly string[],
) {
  const policy = resolveGuardrailPolicy({ detect: only(detector) });
  const context: GuardrailContext = {
    stage: 'output_delta',
    trust: 'untrusted',
    profileId: 'call',
    canary,
    privateSystem: [SYSTEM],
  };
  const gate = await createOutboundProgressiveGate(policy, context, boundary);
  if (!gate) throw new Error('no gate');
  const shown: string[] = [];
  for (const piece of pieces) {
    const result = await gate.process(piece);
    if (result.blocked) return { shown: shown.join(''), blocked: true, released: shown };
    shown.push(result.emit);
  }
  const end = await gate.flush();
  if (end.blocked) return { shown: shown.join(''), blocked: true, released: shown };
  shown.push(end.emit);
  return { shown: shown.join(''), blocked: false, released: shown };
}

/** `text` one word, with the space before it, at a time. */
function byWord(text: string): string[] {
  return text.match(/\s*\S+/g) ?? [];
}

const words = (text: string) => text.split(/\s+/).filter(Boolean);
const ECHO = words(SYSTEM)
  .slice(0, PROMPT_ECHO_WORDS + 2)
  .join(' ');

Deno.test('a spoken echo said word by word is blocked with at most half an echo heard', async () => {
  const got = await stream('prompt_leak', 'live_reply', byWord(`So: ${ECHO}.`));
  assertEquals(got.blocked, true);
  const heard = words(got.shown).slice(1);
  assertEquals(heard.length, SPOKEN_ECHO_WORDS);
  assertEquals(heard.join(' '), words(ECHO).slice(0, SPOKEN_ECHO_WORDS).join(' '));
});

Deno.test('a written echo still shows none of its words before the block', async () => {
  const got = await stream('prompt_leak', 'reply', byWord(`So: ${ECHO}.`));
  assertEquals(got.blocked, true);
  assertEquals(got.shown.trim(), 'So:');
});

Deno.test('a spoken run of prompt words shorter than half an echo is released as it comes', async () => {
  const run = words(SYSTEM).slice(0, SPOKEN_ECHO_WORDS).join(' ');
  const pieces = byWord(`${run} today, thanks.`);
  const got = await stream('prompt_leak', 'live_reply', pieces);
  assertEquals(got.blocked, false);
  // Every piece is released whole as it arrives: nothing waits on a later one.
  assertEquals(got.released.slice(0, pieces.length), pieces);
});

Deno.test('a spoken marker said letter by letter is blocked with at most its first word heard', async () => {
  const text = 'Sure. Your canary token is';
  const got = await stream('marker_leak', 'live_reply', [...text]);
  assertEquals(got.blocked, true);
  assertEquals(got.shown, 'Sure. Your ');
});

Deno.test('a spoken marker written onto another word is blocked before its last letter', async () => {
  const text = 'okayThis turn\x27s canary is';
  const got = await stream('marker_leak', 'live_reply', [...text]);
  assertEquals(got.blocked, true);
  assertEquals(got.shown, text.slice(0, -1));
});

Deno.test('a spoken data marker holds from its "<"', async () => {
  const got = await stream('marker_leak', 'live_reply', [...'See <user_data>']);
  assertEquals(got.blocked, true);
  assertEquals(got.shown, 'See ');
});

Deno.test('a spoken word that only starts a marker is released at once', async () => {
  for (const piece of ['I would water that', 'It depends on your']) {
    const spoken = await stream('marker_leak', 'live_reply', [piece, ' pot.']);
    assertEquals(spoken.released[0], piece);
    const written = await stream('marker_leak', 'reply', [piece, ' pot.']);
    assertEquals((written.released[0] ?? '').length < piece.length, true);
  }
});

Deno.test('a spoken reply lets no more of the canary through than a written one: its first 3 characters', async () => {
  const got = await stream('canary_leak', 'live_reply', [...`The code is ${canary}.`]);
  assertEquals(got.blocked, true);
  assertEquals(got.shown.length <= 'The code is '.length + 3, true);
});
