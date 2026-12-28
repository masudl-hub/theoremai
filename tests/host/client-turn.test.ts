import { assertEquals } from '@std/assert';
import { TheoremError } from '../../src/guardrails/error.ts';
import { clientError, forClient, forClientEvents } from '../../src/host/client-turn.ts';
import { turnEventSchema } from '../../src/kernel/turn-events.ts';
import type { TurnEvent, TurnHistoryMessage } from '../../src/kernel/types.ts';
import { firstOf } from '../fixtures/events.ts';

Deno.test('forClient strips errorInternal from error events', () => {
  const event: TurnEvent = {
    type: 'error',
    errorKind: 'unavailable',
    error: 'The service is temporarily unavailable.',
    errorInternal: 'Gemini HTTP 503: upstream timeout',
  };
  const client = firstOf([forClient(event)], 'error');
  assertEquals(client?.error, 'The service is temporarily unavailable.');
  assertEquals(Object.hasOwn(client ?? {}, 'errorInternal'), false);
});

Deno.test('forClient leaves error events without errorInternal unchanged', () => {
  const event: TurnEvent = {
    type: 'error',
    errorKind: 'internal',
    error: 'Something went wrong.',
  };
  assertEquals(forClient(event), event);
});

Deno.test('forClient strips errorInternal from an ended session', () => {
  const event: TurnEvent = {
    type: 'session',
    session: {
      kind: 'ended',
      message: 'The call has ended. Please start a new one to carry on.',
      ended: { cause: 'go_away', code: 1008, closedAfterMs: 41_000 },
    },
    errorInternal: 'Gemini Live WebSocket closed during session (1008: session limit)',
  };
  const client = firstOf([forClient(event)], 'session');
  assertEquals(Object.hasOwn(client ?? {}, 'errorInternal'), false);
  assertEquals(client?.session, event.type === 'session' ? event.session : undefined);
});

Deno.test('forClient strips errorInternal from guardrail events', () => {
  const event: TurnEvent = {
    type: 'guardrail',
    guardrail: {
      stage: 'output_final',
      trust: 'untrusted',
      action: 'block',
      hits: [{ rule: 'detect.acme.classifier', severity: 'high' }],
      errorInternal: 'classifier at 10.0.0.7 unreachable',
    },
  };
  const client = firstOf([forClient(event)], 'guardrail');
  assertEquals(client?.guardrail.action, 'block');
  assertEquals(Object.hasOwn(client?.guardrail ?? {}, 'errorInternal'), false);
  assertEquals(firstOf(forClientEvents([event]), 'guardrail')?.guardrail.errorInternal, undefined);
});

Deno.test('forClient strips errorInternal from both failures of a compaction', () => {
  const failed = { stop: 'provider_error' as const, errorInternal: 'HTTP 400 at 10.0.0.7' };
  const event: TurnEvent = {
    type: 'compaction',
    timing: 'before',
    meter: 'history',
    tokensBefore: 600,
    unknownMedia: 0,
    messagesBefore: 4,
    messagesAfter: 4,
    outcome: 'deferred',
    history: [],
    droppedMedia: 0,
    failure: failed,
    providerFailure: failed,
  };
  const client = firstOf([forClient(event)], 'compaction');
  assertEquals(client?.failure, { stop: 'provider_error' });
  assertEquals(client?.providerFailure, { stop: 'provider_error' });
  assertEquals(event.providerFailure, failed);
});

Deno.test('forClient strips evidence.raw by default', () => {
  const event: TurnEvent = {
    type: 'evidence',
    evidence: {
      provider: 'google',
      kind: 'code_execution_call',
      id: 'step-1',
      code: 'print(1)',
      raw: { type: 'code_execution_call', id: 'step-1' },
    },
  };
  assertEquals(forClient(event), {
    type: 'evidence',
    evidence: {
      provider: 'google',
      kind: 'code_execution_call',
      id: 'step-1',
      code: 'print(1)',
    },
  });
});

Deno.test('forClient keeps evidence.raw when includeEvidenceRaw is true', () => {
  const raw = { type: 'url_context_result' };
  const event: TurnEvent = {
    type: 'evidence',
    evidence: {
      provider: 'google',
      kind: 'provider_step',
      step: 'url_context_result',
      raw,
    },
  };
  assertEquals(
    firstOf([forClient(event, { includeEvidenceRaw: true })], 'evidence')?.evidence.raw,
    raw,
  );
});

Deno.test('forClient passes through text, media, citations, and grounding unchanged', () => {
  const text: TurnEvent = { type: 'text', text: 'hello' };
  const media: TurnEvent = {
    type: 'media',
    media: { mimeType: 'image/png', data: 'abc' },
  };
  const citation: TurnEvent = {
    type: 'citation',
    sources: [{ title: 'Example', uri: 'https://example.com', type: 'web' }],
  };
  const grounding: TurnEvent = {
    type: 'grounding',
    grounding: { searchHtml: '<div></div>' },
  };
  assertEquals(forClient(text), text);
  assertEquals(forClient(media), media);
  assertEquals(forClient(citation), citation);
  assertEquals(forClient(grounding), grounding);
});

Deno.test('forClientEvents maps an entire batch', () => {
  const events: TurnEvent[] = [
    { type: 'text', text: 'hi' },
    {
      type: 'error',
      errorKind: 'unavailable',
      error: 'Unavailable',
      errorInternal: 'Gemini HTTP 500',
    },
  ];
  const out = forClientEvents(events);
  assertEquals(out.length, 2);
  assertEquals(out[0], { type: 'text', text: 'hi' });
  assertEquals(firstOf(out, 'error')?.errorInternal, undefined);
});

Deno.test('forClient strips GuardrailHit.match even when present', () => {
  const event: TurnEvent = {
    type: 'guardrail',
    guardrail: {
      stage: 'input',
      trust: 'untrusted',
      action: 'redact',
      hits: [
        {
          rule: 'detect.injection',
          severity: 'high',
          span: { start: 0, end: 10 },
          match: 'ignore all',
        },
      ],
    },
  };
  const hit = firstOf([forClient(event)], 'guardrail')?.guardrail.hits[0];
  assertEquals(hit?.rule, 'detect.injection');
  assertEquals(Object.hasOwn(hit ?? {}, 'match'), false);
});

Deno.test('a builder reads a failure as its raw diagnostic, a visitor as the profile wording', () => {
  const event: TurnEvent = {
    type: 'error',
    errorKind: 'auth',
    error: "Sorry, the assistant can't connect at the moment.",
    errorInternal: "The vault has no credential in slot 'openrouter'",
  };
  assertEquals(forClient(event, { reader: 'builder' }), {
    type: 'error',
    errorKind: 'auth',
    error: "The vault has no credential in slot 'openrouter'",
  });
  assertEquals(firstOf([forClient(event, { reader: 'visitor' })], 'error')?.error, event.error);
});

Deno.test('a builder reads why a session ended, a visitor the profile wording', () => {
  const ended = { cause: 'go_away', code: 1008, closedAfterMs: 1 } as const;
  const event: TurnEvent = {
    type: 'session',
    session: { kind: 'ended', message: 'The call has ended.', ended },
    errorInternal: 'socket closed (1008)',
  };
  assertEquals(forClient(event, { reader: 'builder' }), {
    type: 'session',
    session: { kind: 'ended', message: 'socket closed (1008)', ended },
  });
  assertEquals(forClient(event), { type: 'session', session: event.session });
});

Deno.test("a builder reads a tool call's failure as what failed, a visitor the profile wording", () => {
  const failure = {
    code: 'unknown_tool',
    kind: 'request',
    message: "Tool 'nope' is not registered",
    error: 'Sorry, something went wrong.',
  } as const;
  const event: TurnEvent = {
    type: 'tool',
    tool: { name: 'nope', callId: 'call_1', at: 1, phase: 'error', failure },
  };
  const read = (options?: { reader: 'builder' }) => {
    const tool = firstOf([forClient(event, options)], 'tool')?.tool;
    return tool && 'failure' in tool ? tool.failure?.error : undefined;
  };
  assertEquals(read({ reader: 'builder' }), failure.message);
  assertEquals(read(), failure.error);
});

Deno.test('clientError words a caught failure by the same rule as forClient', () => {
  const err = new TheoremError('auth', "The vault has no credential in slot 'openrouter'");
  assertEquals(clientError(err), {
    error: "Sorry, the assistant can't connect at the moment.",
    errorKind: 'auth',
  });
  assertEquals(clientError(err, undefined, { reader: 'builder' }), {
    error: "The vault has no credential in slot 'openrouter'",
    errorKind: 'auth',
  });
});

Deno.test("forClient strips a called agent's diagnostics from its call's progress", () => {
  const nested: TurnEvent = {
    type: 'error',
    errorKind: 'unavailable',
    error: 'Sorry, the model is busy.',
    errorInternal: 'HTTP 503: busy',
  };
  const event: TurnEvent = {
    type: 'tool',
    tool: {
      name: 'ask_researcher',
      callId: 'c1',
      phase: 'progress',
      at: 1,
      data: { agent: 'researcher', event: nested },
    },
  };
  const visitor = JSON.stringify(forClient(event));
  assertEquals(visitor.includes('HTTP 503: busy'), false);
  assertEquals(visitor.includes('Sorry, the model is busy.'), true);
  const builder = JSON.stringify(forClient(event, { reader: 'builder' }));
  assertEquals(builder.includes('HTTP 503: busy'), true);
});

Deno.test("forClient runs the app's redact last, on the copy Theorem already stripped", () => {
  const seen: TurnEvent[] = [];
  const event: TurnEvent = {
    type: 'tool',
    tool: {
      name: 'save_item',
      callId: 'c1',
      phase: 'complete',
      at: 1,
      output: { cost: 3, name: 'lamp' },
    },
    errorInternal: 'raw reason',
  };
  const copy = forClient(event, {
    redact: (read) => {
      seen.push(read);
      if (read.type !== 'tool' || read.tool.phase !== 'complete') return read;
      return { ...read, tool: { ...read.tool, output: { name: 'lamp' } } };
    },
  });
  assertEquals(Object.hasOwn(seen[0] ?? {}, 'errorInternal'), false);
  assertEquals(JSON.stringify(copy).includes('cost'), false);
  assertEquals(JSON.stringify(copy).includes('lamp'), true);
});

Deno.test("forClient runs the app's redact on a called agent's event too", () => {
  const nested: TurnEvent = {
    type: 'tool',
    tool: {
      name: 'look_up',
      callId: 'c2',
      phase: 'complete',
      at: 1,
      output: { cost: 3 },
    },
  };
  const event: TurnEvent = {
    type: 'tool',
    tool: {
      name: 'ask_researcher',
      callId: 'c1',
      phase: 'progress',
      at: 1,
      data: { agent: 'researcher', event: nested },
    },
  };
  const copy = forClient(event, {
    redact: (read) =>
      read.type === 'tool' && read.tool.phase === 'complete'
        ? { ...read, tool: { ...read.tool, output: {} } }
        : read,
  });
  assertEquals(JSON.stringify(copy).includes('cost'), false);
});

Deno.test("forClient strips a stage's tool changes for a visitor and keeps them for the builder", () => {
  const tools = {
    loaded: [
      { type: 'function' as const, name: 'look_up', description: 'looks up', parameters: {} },
    ],
    unloaded: ['send_mail'],
  };
  const event: TurnEvent = { type: 'stage', stage: 'post_tool', callId: 'c3', tools };
  assertEquals(forClient(event), { type: 'stage', stage: 'post_tool', callId: 'c3' });
  const builder = forClient(event, { reader: 'builder' });
  assertEquals(builder.type === 'stage' && builder.tools, tools);
});

Deno.test("forClient strips a loader's declarations for a visitor and keeps them for the builder", () => {
  const loadedTools = [
    { type: 'function' as const, name: 'look_up', description: 'looks up', parameters: {} },
  ];
  const event: TurnEvent = {
    type: 'tool',
    tool: {
      name: 'load_tools',
      callId: 'c3',
      phase: 'complete',
      at: 1,
      output: { loaded: ['look_up'] },
      loadedTools,
    },
  };
  const visitor = forClient(event);
  assertEquals(visitor.type === 'tool' && 'loadedTools' in visitor.tool, false);
  assertEquals(
    visitor.type === 'tool' && visitor.tool.phase === 'complete' && visitor.tool.output,
    {
      loaded: ['look_up'],
    },
  );
  const builder = forClient(event, { reader: 'builder' });
  assertEquals(
    builder.type === 'tool' && builder.tool.phase === 'complete' && builder.tool.loadedTools,
    loadedTools,
  );
});

const SAVED = {
  protocol: 'scripted',
  provider: 'scripted',
  version: 1,
  apiId: 'stub-model',
  compatibilityKey: 'k',
  coveredHistoryLength: 1,
  coveredHistoryHash: 'h',
  data: { thinking: 'PRIVATE' },
};
const READ: TurnHistoryMessage[] = [{ role: 'user', content: 'PRIVATE' }];
const ENDED: TurnEvent = {
  type: 'done',
  stop: { kind: 'completed' },
  providerState: SAVED,
  compaction: { needed: true, meter: 'history', tokens: 900, unknownMedia: 0, history: READ },
};
const COMPACTED: TurnEvent = {
  type: 'compaction',
  timing: 'before',
  meter: 'history',
  tokensBefore: 600,
  unknownMedia: 0,
  messagesBefore: 4,
  messagesAfter: 1,
  outcome: 'compacted',
  summary: 'PRIVATE',
  history: READ,
  droppedMedia: 0,
  providerState: SAVED,
};

Deno.test('forClient keeps saved state and the history the model reads from a visitor', () => {
  assertEquals(forClient(ENDED), {
    type: 'done',
    stop: { kind: 'completed' },
    compaction: { needed: true, meter: 'history', tokens: 900, unknownMedia: 0, history: [] },
  });
  const { providerState: _state, summary: _summary, ...compacted } = COMPACTED;
  assertEquals(forClient(COMPACTED), { ...compacted, history: [] });
  for (const event of [ENDED, COMPACTED]) {
    assertEquals(turnEventSchema.safeParse(forClient(event)).success, true);
    assertEquals(forClient(event, { reader: 'builder' }), event);
  }
});

Deno.test('forClient keeps the signed thinking behind a call from a visitor', () => {
  const event = {
    type: 'tool',
    tool: {
      name: 'look',
      callId: 'c1',
      arguments: { q: 'ferns' },
      reasoning: [{ data: { signature: 'PRIVATE' }, origin: { apiId: 'PRIVATE' } }],
      stepId: 's1',
    },
  } as unknown as TurnEvent;
  assertEquals(forClient(event), {
    type: 'tool',
    tool: { name: 'look', callId: 'c1', arguments: { q: 'ferns' }, stepId: 's1' },
  });
  assertEquals(forClient(event, { reader: 'builder' }), event);
});

Deno.test("forClient keeps a called agent's saved state from a visitor", () => {
  for (const event of [ENDED, COMPACTED]) {
    const nested: TurnEvent = {
      type: 'tool',
      tool: {
        callId: 'c1',
        name: 'ask_helper',
        phase: 'progress',
        at: 1,
        data: { agent: 'helper', event },
      },
    };
    assertEquals(JSON.stringify(nested).includes('PRIVATE'), true);
    assertEquals(JSON.stringify(forClient(nested)).includes('PRIVATE'), false);
  }
});

Deno.test("forClient leaves a live call's checkpoint, which its page resumes from", () => {
  const event: TurnEvent = { type: 'provider_checkpoint', providerState: SAVED, history: READ };
  assertEquals(forClient(event), event);
});
