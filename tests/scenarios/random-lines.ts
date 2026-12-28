/**
 * What a host says about one turn, before anything is disturbed: the lines of a chat's reply and
 * the events of a live call share most of their kinds.
 *
 * @module
 */

import type { Json, JsonObject, Pick } from './random-pick.ts';

export const gateOf = (pick: Pick, tool: string): JsonObject =>
  pick.of<JsonObject>([
    { kind: 'permission', tool, permission: 'always_confirm' },
    {
      kind: 'confirmation',
      tool,
      summary: 'Do it?',
      request: { q: 1 },
      access: 'read-only',
      preparedArguments: { q: 1 },
    },
    {
      kind: 'auth',
      tool,
      authChallenge: { slot: 'main', authType: 'api_key', service: 'Mail', message: 'Sign in' },
    },
    {
      kind: 'auth',
      tool,
      authChallenge: {
        slot: 'main',
        authType: 'oauth2',
        service: 'Mail',
        message: 'Sign in',
        authorizationUrl: 'https://example.com/authorize',
        state: 's-1',
      },
    },
    { kind: 'page', tool },
  ]);

const FAILURE = { code: 'tool_failed', kind: 'unavailable', message: 'It failed.' };

/** The phases one tool call goes through, in the order an honest host sends them. */
export function toolLines(pick: Pick, name: string, call: number): Json[] {
  const callId = `call-${call}`;
  const operationId = `op-${call}`;
  const at = 1_767_225_600_000 + call;
  const phase = (named: string, more: JsonObject = {}): Json => ({
    type: 'tool',
    tool: { name, callId, operationId, at, phase: named, ...more },
  });
  const lines: Json[] = [];
  if (pick.chance(0.3)) lines.push({ type: 'tool_draft', callId, name, text: '{"q":' });
  lines.push({ type: 'tool', tool: { name, callId, operationId, arguments: { q: call } } });
  if (pick.chance(0.6)) lines.push(phase('running', { activity: 'Looking' }));
  if (pick.chance(0.3)) lines.push(phase('progress', { data: pick.junk(1) }));
  if (pick.chance(0.2)) lines.push(phase('draft', { text: pick.text() }));
  if (pick.chance(0.2)) lines.push(phase('warning', { code: 'slow', message: 'Slow' }));
  lines.push(
    pick.weighted<Json>([
      [4, () => phase('complete', { output: pick.junk(2) })],
      [2, () => phase('error', { failure: FAILURE })],
      [1, () => phase('cancel')],
      [2, () => phase('gate', { gate: gateOf(pick, name) })],
      [2, () => phase('dispatch', { grantId: `grant-${call}`, arguments: { q: call } })],
      [1, () => phase('background', { readBack: 'later' })],
    ]),
  );
  return lines;
}

const errorLine = (pick: Pick): Json => ({
  type: 'error',
  error: 'It broke.',
  errorKind: pick.of(['unavailable', 'provider', 'rate_limited', 'nobody_knows']),
});

const TOKENS = { input: 3, output: 5, total: 8 };

/** One turn of a chat, up to its `done`; `call` numbers its tool calls. */
/** What may come anywhere: an error, and a kind of line the client does not know. */
const oddLines = (pick: Pick): [number, () => Json[]][] => [
  [1, () => [errorLine(pick)]],
  [1, () => [{ type: 'hologram', beam: pick.junk() }]],
];

export function turnLines(pick: Pick, call: number): Json[] {
  const lines: Json[] = [];
  if (pick.chance(0.4)) {
    lines.push({ type: 'conversation', ref: pick.of(['ref-1', 'ref-2']), posted: true });
  }
  if (pick.chance(0.3)) lines.push({ type: 'line', line: { id: `row-${call}`, role: 'user' } });
  for (let parts = pick.int(1, 5); parts > 0; parts--) {
    lines.push(
      ...pick.weighted<Json[]>([
        [6, () => [{ type: 'text', text: pick.text() }]],
        [2, () => [{ type: 'thought', text: pick.text() }]],
        [1, () => [{ type: 'thinking' }]],
        [
          4,
          () =>
            toolLines(pick, pick.of(['lookup', 'highlight', 'write_report']), call * 10 + parts),
        ],
        [1, () => [{ type: 'tokens', tokens: TOKENS }]],
        [1, () => [{ type: 'attempt', attempt: 1, reason: 'egress' }]],
        [
          1,
          (): Json[] => [
            { type: 'citation', sources: [{ title: 'A', uri: 'https://a.example', type: 'web' }] },
            { type: 'grounding', grounding: { searchHtml: '<b>a</b>' } },
          ],
        ],
        [
          1,
          (): Json[] => [
            {
              type: 'client_renderable_draft',
              callId: `call-${call}`,
              name: 'make_card',
              field: 'body',
              text: pick.text(),
            },
            {
              type: 'client_renderable',
              callId: `call-${call}`,
              name: 'make_card',
              content: { body: pick.text() },
              ...(pick.chance(0.4) ? { replaces: `call-${call - 1}` } : {}),
            },
          ],
        ],
        [
          1,
          (): Json[] => [
            { type: 'structured_draft', text: '{"a":' },
            { type: 'structured', structured: { a: pick.junk(1) } },
          ],
        ],
        [
          1,
          (): Json[] => [
            {
              type: 'resend',
              stop: { kind: 'stream_incomplete' },
              reply: pick.of(['retracted', 'continued']),
            },
          ],
        ],
        [1, () => [{ type: 'media', media: { mimeType: 'image/png', data: 'AAAA' } }]],
        [
          1,
          (): Json[] => [
            {
              type: 'stage',
              stage: 'post_tool',
              injected: [{ id: 'm-1', messages: [{ role: 'user', content: pick.text() }] }],
            },
          ],
        ],
        [
          1,
          (): Json[] => [
            {
              type: 'late_results',
              text: pick.text(),
              operationIds: [`op-${call}`],
              stage: 'pre_turn',
              step: 1,
              inReply: true,
            },
          ],
        ],
        ...oddLines(pick),
        [1, () => [{ type: 'custom', kind: 'note', data: pick.junk() }]],
      ]),
    );
  }
  lines.push({
    type: 'done',
    stop: { kind: pick.of(['completed', 'completed', 'completed', 'length', 'gate', 'tool']) },
    tokens: TOKENS,
  });
  return lines;
}

/** Sound of `samples` silent PCM samples, in base64. */
const sound = (samples: number): string => `${'A'.repeat(Math.ceil((samples * 2) / 3) * 4)}`;

/** One turn of a live call, as events. */
export function liveEvents(pick: Pick, call: number): Json[] {
  const events: Json[] = [];
  const heard = (kind: string): Json => ({
    type: 'evidence',
    text: pick.text(),
    evidence: { provider: 'google', kind, ...(pick.chance(0.5) ? { interim: true } : {}) },
  });
  if (pick.chance(0.5)) events.push({ type: 'session', session: { kind: 'working' } });
  for (let parts = pick.int(1, 5); parts > 0; parts--) {
    events.push(
      ...pick.weighted<Json[]>([
        [
          4,
          (): Json[] => [
            {
              type: 'media',
              media: {
                data: pick.chance(0.8)
                  ? sound(pick.int(1, 2400))
                  : pick.of(['', 'A', '%%%', 'AAA']),
                mimeType: pick.of([
                  'audio/pcm;rate=24000',
                  'audio/pcm;rate=0',
                  'audio/wav',
                  'image/png',
                ]),
              },
            },
          ],
        ],
        [3, () => [heard('output_transcription')]],
        [3, () => [heard('input_transcription')]],
        [2, () => [{ type: 'text', text: pick.text() }]],
        [4, () => toolLines(pick, pick.of(['show_page', 'lookup', 'plan']), call * 10 + parts)],
        [
          1,
          (): Json[] => [
            { type: 'provider_warning', warning: { code: 'provider_state_rebuilt', reason: 'r' } },
          ],
        ],
        ...oddLines(pick),
        [
          1,
          (): Json[] => [
            {
              type: 'session',
              session: pick.of<JsonObject>([
                { kind: 'waiting_for_input' },
                { kind: 'idle' },
                { kind: 'closing_soon', timeLeftMs: pick.number() },
                {
                  kind: 'ended',
                  message: 'Over.',
                  ended: { cause: 'go_away', code: 1000, closedAfterMs: 5 },
                },
              ]),
            },
          ],
        ],
      ]),
    );
  }
  events.push({
    type: 'done',
    stop: { kind: pick.of(['completed', 'generation_complete', 'tool', 'cancelled']) },
    ...(pick.chance(0.2) ? { interrupted: true } : {}),
  });
  events.push({ type: 'session', session: { kind: 'turn_complete' } });
  return events;
}
