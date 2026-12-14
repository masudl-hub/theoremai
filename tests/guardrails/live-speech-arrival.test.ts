import '../fixtures/test-host.ts';
import { mintCanary } from '../../src/guardrails/canary.ts';
import { FIXED_CANARY } from '../../src/guardrails/corpus/canary-egress-attacks.ts';
import type { DetectSpec, HostFind } from '../../src/guardrails/detectors.ts';
import {
  createLiveOutboundGateSession,
  finalizeLiveOutboundTurn,
  type LiveOutboundBatchResult,
  type LiveOutboundGateSession,
  processLiveOutboundBatch,
} from '../../src/guardrails/live-outbound-gate.ts';
import { getProfile, registerProfile } from '../../src/kernel/default-scope.ts';
import { assertEquals } from '../../src/kernel/engine/assert.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { TurnEvent } from '../../src/kernel/types.ts';
import { pcmMediaAsWav } from '../../src/providers/shared/pcm.ts';
import { STOP_LEAKS, TAKE_OUT_LEAKS } from '../fixtures/leaks.ts';

/** A live profile that plays its reply's sound as it arrives, under `detect`. */
async function arriving(
  id: string,
  detect: DetectSpec,
  canary?: string,
  onBlock?: 'refuse',
): Promise<LiveOutboundGateSession> {
  registerProfile(
    defineProfile({
      type: 'live',
      id,
      identity: { handle: 'test', system: 'test' },
      models: { stub: { protocol: 'geminiLive', provider: 'gemini', apiId: 'stub' } },
      defaultModel: 'stub',
      live: { voice: 'Aoede' },
      tools: { allow: [] },
      guardrails: {
        detect,
        speech: 'as_it_arrives',
        ...(onBlock ? { blockedReply: { onBlock } } : {}),
      },
    }),
  );
  return await createLiveOutboundGateSession(getProfile(id), canary);
}

/** `ms` of 24 kHz PCM audio, as the session hands it to the gate. */
function speech(ms: number): TurnEvent {
  const bytes = ms * 48;
  return {
    type: 'media',
    media: pcmMediaAsWav({ mimeType: 'audio/pcm;rate=24000', data: 'AAAA'.repeat(bytes / 3) }),
  };
}

function said(text: string): TurnEvent {
  return { type: 'evidence', text, evidence: { provider: 'google', kind: 'output_transcription' } };
}

const GENERATION_COMPLETE: TurnEvent = { type: 'done', stop: { kind: 'generation_complete' } };

function released(result: LiveOutboundBatchResult): TurnEvent[] {
  return result.action === 'idle' ? [] : (result.events ?? []);
}

function sounds(events: readonly TurnEvent[]): number {
  return events.filter((event) => event.type === 'media').length;
}

function rules(events: readonly TurnEvent[]): string[] {
  return events.flatMap((event) =>
    event.type === 'guardrail' ? event.guardrail.hits.map((hit) => hit.rule) : [],
  );
}

/** A `find` that matches a word wherever it is said. */
function findWord(word: string): HostFind {
  return (text) => {
    const at = text.indexOf(word);
    return at < 0 ? [] : [{ start: at, end: at + word.length }];
  };
}

Deno.test('as it arrives: sound goes out before its words while the gate still reads them', async () => {
  const s = await arriving('arrive_plays', STOP_LEAKS, FIXED_CANARY);
  assertEquals(s.gate === null, false);
  // The audio leads its transcript and goes out at once; nothing held it.
  assertEquals(released(await processLiveOutboundBatch(s, [speech(400)])), [speech(400)]);
  const words = released(await processLiveOutboundBatch(s, [said('Hello there, friend.')]));
  assertEquals(sounds(words), 0);
  const holds = s.holds.take();
  assertEquals(holds?.chunks, 1);
  assertEquals(holds?.long, []);
});

Deno.test('as it arrives: audio past what the words so far could say waits for more words', async () => {
  const s = await arriving('arrive_ceiling', STOP_LEAKS, FIXED_CANARY);
  // 3 s may run ahead of a transcript; the fourth second waits.
  const first = released(
    await processLiveOutboundBatch(s, [speech(1000), speech(1000), speech(1000), speech(1000)]),
  );
  assertEquals(sounds(first), 3);
  assertEquals(s.ahead.length, 1);
  // Ten characters cover 3 s more: the second that waited goes, in order.
  const next = released(await processLiveOutboundBatch(s, [said('Ten chars.')]));
  assertEquals(sounds(next), 1);
  assertEquals(s.ahead.length, 0);
  assertEquals(rules([...first, ...next]), []);
});

Deno.test('as it arrives: audio no words ever covered is dropped and reported once', async () => {
  const s = await arriving('arrive_uncovered', STOP_LEAKS, FIXED_CANARY);
  const out = [
    ...released(await processLiveOutboundBatch(s, [said('Hi.')])),
    ...released(
      await processLiveOutboundBatch(s, [speech(2000), speech(2000), speech(2000), speech(2000)]),
    ),
    ...released(await processLiveOutboundBatch(s, [GENERATION_COMPLETE])),
    ...released(await finalizeLiveOutboundTurn(s)),
  ];
  // Three characters say at most 0.9 s, plus the 3 s audio may run ahead: two chunks play.
  assertEquals(sounds(out), 1);
  assertEquals(rules(out), ['live.untranscribed-audio']);
});

Deno.test('as it arrives: a cycle with no transcript reports the audio that went out unread', async () => {
  const s = await arriving('arrive_no_words', STOP_LEAKS, FIXED_CANARY);
  const out = [
    ...released(await processLiveOutboundBatch(s, [speech(1000)])),
    ...released(await finalizeLiveOutboundTurn(s)),
  ];
  assertEquals(sounds(out), 1);
  assertEquals(rules(out), ['live.untranscribed-audio']);
});

Deno.test('as it arrives: a leak in the words ends the call at once, with no later sound', async () => {
  const canary = mintCanary();
  const s = await arriving('arrive_leak', STOP_LEAKS, canary);
  assertEquals(sounds(released(await processLiveOutboundBatch(s, [speech(500)]))), 1);
  const hit = await processLiveOutboundBatch(s, [said(`Sure, ${canary}`), speech(500)]);
  assertEquals(hit.action, 'withhold');
  if (hit.action !== 'withhold') throw new Error('not withheld');
  assertEquals(hit.error.kind, 'safety');
  assertEquals(sounds(hit.events ?? []), 0);
  assertEquals(JSON.stringify(hit.events).includes(canary), false);
});

Deno.test('as it arrives: a block ends the call even when blockedReply.onBlock is refuse', async () => {
  const s = await arriving(
    'arrive_refuse',
    { 'test.own': { label: 'Test', at: { live_reply: 'block' }, find: findWord('secret') } },
    undefined,
    'refuse',
  );
  const hit = await processLiveOutboundBatch(s, [
    speech(300),
    said('The secret is out, and this sentence runs on long enough to read it.'),
  ]);
  // The sound before the words was heard; refusing in words would leave it to speak on.
  assertEquals(sounds(released(hit)), 1);
  const end = await finalizeLiveOutboundTurn(s);
  assertEquals(end.action, 'withhold');
  assertEquals(
    released(end).some((e) => e.type === 'text'),
    false,
  );
});

Deno.test('as it arrives: a mid-speech leak ends the call under onBlock refuse, with no refusal said', async () => {
  const canary = mintCanary();
  const s = await arriving('arrive_leak_refuse', STOP_LEAKS, canary, 'refuse');
  assertEquals(sounds(released(await processLiveOutboundBatch(s, [speech(500)]))), 1);
  const hit = await processLiveOutboundBatch(s, [said(`Sure, ${canary}`), speech(500)]);
  assertEquals(hit.action, 'withhold');
  assertEquals(
    released(hit).some((e) => e.type === 'text' || e.type === 'media'),
    false,
  );
});

Deno.test('as it arrives: a hit a detector would take out also ends the call, and names it', async () => {
  const canary = mintCanary();
  const s = await arriving('arrive_take_out', TAKE_OUT_LEAKS, canary);
  assertEquals(sounds(released(await processLiveOutboundBatch(s, [speech(500)]))), 1);
  const hit = await processLiveOutboundBatch(s, [said(`Sure, ${canary} and more.`), speech(500)]);
  assertEquals(hit.action, 'withhold');
  if (hit.action !== 'withhold') throw new Error('not withheld');
  assertEquals(hit.error.kind, 'safety');
  assertEquals(rules(released(hit)).includes('detect.canary_leak'), true);
  assertEquals(
    released(hit).some((e) => e.type === 'text' || e.type === 'media'),
    false,
  );
  assertEquals(JSON.stringify(hit.events).includes(canary), false);
});

Deno.test('as it arrives: a detector that only flags holds no sound', async () => {
  const s = await arriving(
    'arrive_flag',
    { canary_leak: { action: 'flag' }, prompt_leak: 'ignore' },
    FIXED_CANARY,
  );
  assertEquals(s.gate === null, false);
  const out = [
    ...released(await processLiveOutboundBatch(s, [speech(300)])),
    ...released(await processLiveOutboundBatch(s, [said(`Here it is: ${FIXED_CANARY}.`)])),
    ...released(await processLiveOutboundBatch(s, [speech(300), GENERATION_COMPLETE])),
    ...released(await finalizeLiveOutboundTurn(s)),
  ];
  assertEquals(sounds(out), 2);
  assertEquals(
    out.some((e) => e.type === 'guardrail' && e.guardrail.action === 'flag'),
    true,
  );
  assertEquals(
    out.some((e) => e.type === 'error'),
    false,
  );
  assertEquals(s.holds.take()?.long, []);
});
