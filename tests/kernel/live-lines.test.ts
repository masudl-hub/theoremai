import { assertEquals, assertRejects, assertStringIncludes, assertThrows } from '@std/assert';
import { z } from 'zod';
import { TheoremError } from '../../src/guardrails/error.ts';
import { foldTurnEvents } from '../../src/interface/blocks.ts';
import {
  clearProfiles,
  registerProfile,
  registerTool,
  resetTools,
  runSession,
} from '../../src/kernel/default-scope.ts';
import type { LiveLine, LiveLines } from '../../src/kernel/engine/session/mod.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import type { ToolFailure, ToolGate, TurnEvent } from '../../src/kernel/turn-events.ts';
import type { TurnHistoryMessage } from '../../src/kernel/types.ts';
import { MockLiveWebSocket } from '../fixtures/live-socket.ts';
import { HOST_BINDINGS } from '../fixtures/models.ts';

const tick = (ms = 5) => new Promise((resolve) => setTimeout(resolve, ms));

const AUDIO = { data: 'AAAA', mimeType: 'audio/pcm;rate=16000' };
const heard = (text: string) => ({ serverContent: { inputTranscription: { text } } });
const said = (text: string) => ({ serverContent: { outputTranscription: { text } } });
const TURN_COMPLETE = { serverContent: { turnComplete: true } };

/** A host that numbers lines in order; `log` has what it kept and saw, in the order it happened. */
function lineHost(failKeep = false, failAmend = false) {
  let next = 0;
  const log: string[] = [];
  const kept: LiveLine[] = [];
  const amended: LiveLine[] = [];
  const lines: LiveLines = {
    reserve: () => {
      next += 1;
      return Promise.resolve(`msg.${next}`);
    },
    note: ({ id, role }) => `[note] ${role} ${id}`,
    keep: async (line) => {
      await tick();
      if (failKeep) throw new Error('store down');
      kept.push(line);
      log.push(`keep ${line.id}`);
    },
    amend: async (line) => {
      await tick();
      if (failAmend) throw new Error('store down');
      amended.push(line);
      log.push(`amend ${line.id}`);
    },
  };
  /** Each line as the host holds it now: as kept, or as last amended. */
  const held = () => kept.map((line) => amended.findLast((later) => later.id === line.id) ?? line);
  return { lines, kept, amended, held, log };
}

async function openLines(
  id: string,
  lines?: LiveLines,
  log: string[] = [],
  greeting?: string,
  handler: () => Promise<{ finding: string }> | { finding: string } = () => ({ finding: 'ok' }),
  ungated = false,
) {
  clearProfiles();
  resetTools();
  registerTool({
    type: 'function',
    name: 'live_lookup',
    description: 'look something up',
    category: 'test',
    access: 'read-only',
    paths: ['*'],
    loadTier: 'T0',
    permission: 'auto',
    input: z.object({}),
    output: z.object({ finding: z.string() }),
    handler,
  });
  const profile = defineProfile({
    type: 'live',
    id,
    identity: { handle: 'live', system: 'hi' },
    models: { gemini31FlashLive: { ...HOST_BINDINGS.gemini31FlashLive, keySlot: 'main' } },
    live: { voice: 'Aoede', ingress: { text: true }, ...(greeting ? { greeting } : {}) },
    tools: { allow: ['live_lookup'] },
    ...(ungated ? { guardrails: { detect: 'ignore' as const } } : {}),
  });
  registerProfile(profile);
  const sockets: MockLiveWebSocket[] = [];
  let history: readonly TurnHistoryMessage[] = [];
  const session = await runSession(
    {
      profile: profile.id,
      onStage: ({ stage, history: seen }) => {
        if (stage === 'post_turn') history = structuredClone(seen);
      },
    },
    {
      vault: { main: 'test-key' },
      openWebSocket: () => {
        const socket = new MockLiveWebSocket();
        sockets.push(socket);
        setTimeout(() => socket.open(), 0);
        return Promise.resolve(socket as unknown as WebSocket);
      },
      ...(lines ? { lines } : {}),
    },
  );
  const [mock] = sockets;
  if (!mock) throw new Error('no socket opened');
  /** The kernel's id for each call the model made, in the order the session surfaced them. */
  const issued: string[] = [];
  /** The operation id of each call the model made, in the same order. */
  const operations: string[] = [];
  /** Every event the session surfaced, in order. */
  const events: TurnEvent[] = [];
  const drain = (async () => {
    for await (const event of session.events()) {
      events.push(event);
      if (event.type === 'tool' && event.tool.phase === undefined) {
        log.push('tool');
        issued.push(event.tool.callId);
        if (event.tool.operationId) operations.push(event.tool.operationId);
      }
    }
  })();
  /** The texts sent as clientContent; `seeded` is the opening seed, the rest are mid-call notes. */
  const clientTexts = (turnComplete: boolean) =>
    mock.sent.flatMap((frame): string[] => {
      const content = JSON.parse(frame)?.clientContent;
      if (!content || content.turnComplete !== turnComplete) return [];
      return content.turns.flatMap((turn: { parts: { text?: string }[] }) =>
        turn.parts.flatMap((part) => (part.text ? [part.text] : [])),
      );
    });
  const deliver = async (...frames: unknown[]) => {
    for (const frame of frames) {
      mock.deliver(frame);
      await tick();
    }
    await tick(20);
  };
  const end = async () => {
    await session.close();
    mock.close();
    await drain.catch(() => undefined);
  };
  return {
    session,
    mock,
    drain,
    deliver,
    end,
    clientTexts,
    issued,
    operations,
    events,
    history: () => history,
  };
}

Deno.test('a user line is kept under the id its note gave, before the tool call reaches the host', async () => {
  const host = lineHost();
  const call = await openLines('lines_tool_waits', host.lines, host.log);
  assertEquals(call.clientTexts(true), ['[note] user msg.1']);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('My name'), heard(' is Ada.'), {
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  assertEquals(host.kept, [
    { id: 'msg.1', role: 'user', text: 'My name is Ada.', end: 'finished' },
  ]);
  assertEquals(host.log, ['keep msg.1', 'tool']);
  // msg.2 is the model's first line, reserved at the open.
  assertEquals(call.clientTexts(false), ['[note] user msg.3']);
  await call.end();
});

Deno.test("the model's turn is one line, kept and then noted", async () => {
  const host = lineHost();
  const call = await openLines('lines_reply', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Hi'), said('Hello'), said(' there.'), TURN_COMPLETE);
  assertEquals(host.kept, [
    { id: 'msg.1', role: 'user', text: 'Hi', end: 'finished' },
    {
      id: 'msg.2',
      role: 'assistant',
      text: 'Hello there.',
      events: [{ type: 'text', text: 'Hello there.' }],
      end: 'finished',
    },
  ]);
  assertEquals(call.clientTexts(false), ['[note] user msg.3', '[note] assistant msg.2']);
  assertEquals(call.history(), [
    { role: 'system', content: '[note] user msg.1' },
    { role: 'user', content: 'Hi' },
    { role: 'assistant', content: 'Hello there.' },
    { role: 'system', content: '[note] assistant msg.2' },
  ]);
  await call.end();
});

Deno.test('what the model says before a call is one message with the call', async () => {
  const call = await openLines('lines_said_then_call');
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), {
    serverContent: { modelTurn: { parts: [{ text: 'Let me look.' }] } },
  });
  await call.deliver({
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  await call.session.executeTool({ callId: issued });
  await call.deliver(
    { serverContent: { modelTurn: { parts: [{ text: 'Found it.' }] } } },
    TURN_COMPLETE,
  );
  assertEquals(
    call.history().map((m) => [m.role, m.content ?? null, m.tool_calls?.map((c) => c.id) ?? null]),
    [
      ['user', 'Look it up.', null],
      ['assistant', 'Let me look.', [issued]],
      ['tool', 'ok', null],
      ['assistant', 'Found it.', null],
    ],
  );
  await call.end();
});

Deno.test('what the model speaks before a call is one message with the call', async () => {
  const call = await openLines('lines_spoken_then_call');
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), said('Let me look.'));
  await call.deliver({
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  await call.session.executeTool({ callId: issued });
  await call.deliver(said('Found it.'), TURN_COMPLETE);
  assertEquals(
    call.history().map((m) => [m.role, m.content ?? null, m.tool_calls?.map((c) => c.id) ?? null]),
    [
      ['user', 'Look it up.', null],
      ['assistant', 'Let me look.', [issued]],
      ['tool', 'ok', null],
      ['assistant', 'Found it.', null],
    ],
  );
  await call.end();
});

Deno.test('without lines, the chunks of what the user said are one history entry', async () => {
  const call = await openLines('lines_unset');
  assertEquals(call.clientTexts(true), []);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('My name'), heard(' is Ada.'), said('Hello, Ada.'), TURN_COMPLETE);
  assertEquals(call.history(), [
    { role: 'user', content: 'My name is Ada.' },
    { role: 'assistant', content: 'Hello, Ada.' },
  ]);
  assertEquals(call.clientTexts(false), []);
  await call.end();
});

Deno.test('a typed line takes the id the model was given, as a spoken one does', async () => {
  const host = lineHost();
  const call = await openLines('lines_typed', host.lines);
  await call.session.sendText('What is this leaf?');
  await call.deliver(said('A fig.'), TURN_COMPLETE);
  assertEquals(host.kept[0], {
    id: 'msg.1',
    role: 'user',
    text: 'What is this leaf?',
    end: 'finished',
  });
  await call.end();
});

Deno.test('each line reaches the host as a line event before its first event, under its kept id', async () => {
  const host = lineHost();
  const call = await openLines('lines_line_events', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look'), heard(' it up.'), said('Let me look.'), TURN_COMPLETE);
  await call.deliver(heard('Thanks.'), {
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  await call.end();
  const seen = call.events.flatMap((event): string[] => {
    if (event.type === 'line') return [`line ${event.line.role} ${event.line.id}`];
    if (event.type === 'evidence') return [event.evidence.kind];
    if (event.type === 'tool' && event.tool.phase === undefined) return ['tool'];
    return [];
  });
  assertEquals(seen, [
    'line user msg.1',
    'input_transcription',
    'input_transcription',
    'line assistant msg.2',
    'output_transcription',
    'line user msg.3',
    'input_transcription',
    'line assistant msg.4',
    'tool',
  ]);
  assertEquals(
    host.held().map((line) => [line.role, line.id]),
    [
      ['user', 'msg.1'],
      ['assistant', 'msg.2'],
      ['user', 'msg.3'],
      ['assistant', 'msg.4'],
    ],
  );
});

Deno.test('without lines, no line event is sent', async () => {
  const call = await openLines('lines_no_line_events');
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Hi'), said('Hello.'), TURN_COMPLETE);
  await call.end();
  assertEquals(
    call.events.some((event) => event.type === 'line'),
    false,
  );
});

Deno.test('the greeting is not a line: the first line is the first thing the user says', async () => {
  const host = lineHost();
  const call = await openLines('lines_greeting', host.lines, [], 'Greet the visitor.');
  await call.deliver(said('Hello!'), TURN_COMPLETE);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Hi.'), said('How can I help?'), TURN_COMPLETE);
  assertEquals(host.kept, [
    {
      id: 'msg.2',
      role: 'assistant',
      text: 'Hello!',
      events: [{ type: 'text', text: 'Hello!' }],
      end: 'finished',
    },
    { id: 'msg.1', role: 'user', text: 'Hi.', end: 'finished' },
    {
      id: 'msg.3',
      role: 'assistant',
      text: 'How can I help?',
      events: [{ type: 'text', text: 'How can I help?' }],
      end: 'finished',
    },
  ]);
  await call.end();
});

Deno.test('closing keeps what the user said that the model never answered', async () => {
  const host = lineHost();
  const call = await openLines('lines_close', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Goodbye.'));
  assertEquals(host.kept, []);
  await call.end();
  assertEquals(host.kept, [{ id: 'msg.1', role: 'user', text: 'Goodbye.', end: 'finished' }]);
});

const hearing = (text: string) => ({ serverContent: { interimInputTranscription: { text } } });

Deno.test('a call that ends while the user is still being heard keeps their words so far, cut off', async () => {
  const host = lineHost();
  const call = await openLines('lines_cut_off_user', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('My fern'), hearing(' is droop'), hearing(' is drooping and'));
  await call.end();
  assertEquals(host.kept, [
    { id: 'msg.1', role: 'user', text: 'My fern is drooping and', end: 'cut_off' },
  ]);
});

Deno.test('a call that ends while the user is heard only in part keeps that part, cut off', async () => {
  const host = lineHost();
  const call = await openLines('lines_cut_off_interim_only', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(hearing('Wait, one'));
  await call.end();
  assertEquals(host.kept, [{ id: 'msg.1', role: 'user', text: 'Wait, one', end: 'cut_off' }]);
});

Deno.test('words heard in part and then in full are a finished line at the close', async () => {
  const host = lineHost();
  const call = await openLines('lines_interim_then_final', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(hearing('Thank'), heard('Thank you.'));
  await call.end();
  assertEquals(host.kept, [{ id: 'msg.1', role: 'user', text: 'Thank you.', end: 'finished' }]);
});

const GENERATION_COMPLETE = { serverContent: { generationComplete: true } };

Deno.test('words the model finished generating are a finished line when the call ends before its turn', async () => {
  const host = lineHost();
  const call = await openLines('lines_generated_then_end', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Bye.'), said('Goodbye!'), GENERATION_COMPLETE);
  await call.end();
  assertEquals(
    host.kept.map((line) => [line.role, line.text, line.end]),
    [
      ['user', 'Bye.', 'finished'],
      ['assistant', 'Goodbye!', 'finished'],
    ],
  );
});

Deno.test('words the user is still being heard saying are dropped with the captions on a done', async () => {
  const host = lineHost();
  const call = await openLines('lines_interim_dropped_on_done', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Hi.'), said('Hello.'), hearing(' And'), GENERATION_COMPLETE);
  await call.end();
  assertEquals(
    host.kept.map((line) => [line.role, line.text, line.end]),
    [
      ['user', 'Hi.', 'finished'],
      ['assistant', 'Hello.', 'finished'],
    ],
  );
});

Deno.test("a call that ends in the model's turn keeps what the host was given of it, cut off", async () => {
  const host = lineHost();
  const call = await openLines('lines_cut_off_model', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Why?'), said('Because the soil'));
  await call.end();
  // why: the outbound gate holds the reply's tail until its scan clears it, and a turn the call
  // ended never clears it, so the host was given less than the model said. The line keeps that.
  const shown = call.events
    .flatMap((event) =>
      event.type === 'evidence' && event.evidence.kind === 'output_transcription'
        ? [event.text ?? '']
        : [],
    )
    .join('');
  assertEquals('Because the soil'.startsWith(shown) && shown.length > 0, true);
  assertEquals(host.kept, [
    { id: 'msg.1', role: 'user', text: 'Why?', end: 'finished' },
    {
      id: 'msg.2',
      role: 'assistant',
      text: shown,
      events: [{ type: 'text', text: shown }],
      end: 'cut_off',
    },
  ]);
});

Deno.test('a line the host cannot keep at the close is reported once', async () => {
  const host = lineHost(true);
  const call = await openLines('lines_keep_fails', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Goodbye.'));
  const reports: string[] = [];
  await call.session.close().catch((err: Error) => reports.push(err.message));
  call.mock.close();
  await call.drain.catch((err: Error) => reports.push(err.message));
  assertEquals(reports.length, 1);
  assertStringIncludes(reports[0] ?? '', 'store down');
});

/** A kept line's events as `text:<words>` and `tool:<phase>`, in order. */
function lineEvents(line: LiveLine | undefined): string[] {
  if (line?.role !== 'assistant') throw new Error('not a model line');
  return line.events.map((event) =>
    event.type === 'text'
      ? `text:${event.text}`
      : event.type === 'tool'
        ? `tool:${event.tool.phase ?? 'call'}`
        : event.type,
  );
}

Deno.test("a model line carries its words and its tool's events in the order they happened", async () => {
  const host = lineHost();
  const call = await openLines('lines_events_in_order', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), said('Let me look.'));
  await call.deliver({
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  await call.session.executeTool({ callId: issued });
  await call.deliver(said(' Found it.'), TURN_COMPLETE);
  const line = host.kept.at(-1);
  assertEquals(line?.text, 'Let me look. Found it.');
  assertEquals(lineEvents(line), [
    'text:Let me look.',
    'tool:call',
    'tool:running',
    'tool:complete',
    'text: Found it.',
  ]);
  // The model's call and the host's phases of it fold to one step.
  assertEquals(foldEachLine(host.held()), [['text', 'tool:complete', 'text']]);
  assertEquals(host.amended, []);
  await call.end();
});

Deno.test('a turn in which the model only worked is a line with no words', async () => {
  const host = lineHost();
  const call = await openLines('lines_work_only', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Goodbye.'), {
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  await call.session.executeTool({ callId: issued });
  await call.deliver(TURN_COMPLETE);
  const line = host.kept.at(-1);
  assertEquals([line?.role, line?.text], ['assistant', '']);
  assertEquals(lineEvents(line), ['tool:call', 'tool:running', 'tool:complete']);
  await call.end();
});

/** Each model line the host holds, folded alone as a host folds it: its blocks, a step by phase. */
function foldEachLine(held: readonly LiveLine[]): string[][] {
  return held.flatMap((line) =>
    line.role === 'assistant'
      ? [
          foldTurnEvents(line.events).map((block) =>
            block.kind === 'tool' ? `tool:${block.tool.state?.phase ?? 'call'}` : block.kind,
          ),
        ]
      : [],
  );
}

Deno.test('a call the user spoke over settles on the line that made it, never on the next', async () => {
  const host = lineHost();
  const call = await openLines('lines_late_phase', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), said('Let me look.'), {
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  await call.deliver({ serverContent: { interrupted: true } }, TURN_COMPLETE);
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  const made = host.kept.at(-1);
  assertEquals(lineEvents(made), ['text:Let me look.', 'tool:call']);
  await call.session.executeTool({ callId: issued });
  await call.deliver(heard('Go on.'), said('Found it.'), TURN_COMPLETE);
  await call.end();
  assertEquals(
    host.amended.map((line) => [line.id, lineEvents(line)]),
    [
      [made?.id, ['text:Let me look.', 'tool:call', 'tool:running']],
      [made?.id, ['text:Let me look.', 'tool:call', 'tool:running', 'tool:complete']],
    ],
  );
  assertEquals(lineEvents(host.kept.at(-1)), ['text:Found it.']);
  assertEquals(foldEachLine(host.held()), [['text', 'tool:complete'], ['text']]);
});

for (const ungated of [false, true]) {
  const gate = ungated ? 'with no outbound gate' : 'through the outbound gate';
  Deno.test(`a model line the user spoke over is kept interrupted, with the words its transcript got to, ${gate}`, async () => {
    const host = lineHost();
    const call = await openLines(
      `lines_interrupted_${ungated}`,
      host.lines,
      [],
      undefined,
      undefined,
      ungated,
    );
    await call.session.sendAudio(AUDIO);
    await call.deliver(heard('Tell me about ferns.'), speech(800), said('Ferns like shade and'));
    await call.deliver(speech(400), { serverContent: { interrupted: true } }, TURN_COMPLETE);
    await call.session.sendAudio(AUDIO);
    await call.deliver(heard('Wait.'), said('Yes?'), TURN_COMPLETE);
    await call.end();
    const model = host.kept.filter((line) => line.role === 'assistant');
    assertEquals(
      model.map((line) => line.end),
      ['interrupted', 'finished'],
    );
    const [first] = model;
    assertEquals('Ferns like shade and'.startsWith(first?.text ?? '-'), true);
    assertEquals(
      host.kept.filter((line) => line.role === 'user').map((line) => line.end),
      ['finished', 'finished'],
    );
  });
}

Deno.test('a model line with no words whose turn was interrupted is kept finished', async () => {
  const host = lineHost();
  const call = await openLines('lines_interrupted_no_words', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), lookup);
  await call.deliver({ serverContent: { interrupted: true } }, TURN_COMPLETE);
  await call.end();
  assertEquals(
    host.kept.filter((line) => line.role === 'assistant').map((line) => line.end),
    ['finished'],
  );
});

Deno.test('a call that settles after the call ended still settles on the line that made it', async () => {
  const host = lineHost();
  let release = () => {};
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const call = await openLines('lines_phase_after_end', host.lines, [], undefined, async () => {
    await released;
    return { finding: 'ok' };
  });
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), said('Let me look.'), {
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  const running = call.session.executeTool({ callId: issued });
  await tick(20);
  await call.end();
  const made = host.kept.at(-1);
  assertEquals(lineEvents(made), ['text:Let me look.', 'tool:call', 'tool:running']);
  // Its words ended in the call: nothing was cut off.
  assertEquals(made?.end, 'finished');
  release();
  // A closed session answers the model nothing, so the call's runner hears that.
  await assertRejects(() => running, Error, 'Live session is closed');
  assertEquals(
    host.amended.map((line) => [line.id, lineEvents(line)]),
    [[made?.id, ['text:Let me look.', 'tool:call', 'tool:running', 'tool:complete']]],
  );
  // The amend keeps how the line ended.
  assertEquals(
    host.amended.map((line) => line.end),
    ['finished'],
  );
  assertEquals(foldEachLine(host.held()), [['text', 'tool:complete']]);
});

/** The run another process made of the model's first call: running, then `settle`. */
function ranElsewhere(
  call: { issued: string[]; operations: string[] },
  settle:
    | { phase: 'complete'; output: unknown; readBack: string }
    | { phase: 'gate'; gate: ToolGate }
    | { phase: 'error'; failure: ToolFailure; readBack: string },
): TurnEvent[] {
  const [callId] = call.issued;
  const [operationId] = call.operations;
  if (!callId || !operationId) throw new Error('the session never surfaced the call');
  const base = { callId, operationId, name: 'live_lookup' };
  return [
    { type: 'tool', tool: { ...base, phase: 'running', at: 1 } },
    { type: 'tool', tool: { ...base, at: 2, ...settle } },
  ];
}

/** The model's call, made and left running as the call ends. */
async function callLeftRunning(id: string, host: ReturnType<typeof lineHost>) {
  const call = await openLines(id, host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), said('Let me look.'), {
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  return call;
}

/** What the model was sent as tool answers. */
function toolResponses(mock: MockLiveWebSocket): unknown[] {
  return mock.sent.flatMap((frame) => JSON.parse(frame)?.toolResponse?.functionResponses ?? []);
}

const FOUND = { phase: 'complete', output: { finding: 'ok' }, readBack: 'found it' } as const;

Deno.test('a call another process settles after the call ended amends the line that made it, and the model reads nothing', async () => {
  const host = lineHost();
  const call = await callLeftRunning('lines_answer_after_end', host);
  await call.end();
  const made = host.kept.at(-1);
  assertEquals(lineEvents(made), ['text:Let me look.', 'tool:call']);
  const answered = call.session.answerToolCall({
    callId: call.issued[0] ?? '',
    events: ranElsewhere(call, FOUND),
  });
  assertEquals(answered.outputRaw, { finding: 'ok' });
  await answered.amended;
  assertEquals(
    host.amended.map((line) => [line.id, lineEvents(line)]),
    [[made?.id, ['text:Let me look.', 'tool:call', 'tool:running', 'tool:complete']]],
  );
  assertEquals(foldEachLine(host.held()), [['text', 'tool:complete']]);
  assertEquals(toolResponses(call.mock), []);
  assertThrows(
    () =>
      call.session.answerToolCall({
        callId: call.issued[0] ?? '',
        events: ranElsewhere(call, FOUND),
      }),
    TheoremError,
    'not waiting for an answer',
  );
});

Deno.test('an answer that lands while the close keeps the last line joins that line', async () => {
  const host = lineHost();
  const call = await callLeftRunning('lines_answer_while_closing', host);
  const closing = call.session.close();
  const answered = call.session.answerToolCall({
    callId: call.issued[0] ?? '',
    events: ranElsewhere(call, FOUND),
  });
  await answered.amended;
  await closing;
  call.mock.close();
  await call.drain.catch(() => undefined);
  assertEquals(foldEachLine(host.held()), [['text', 'tool:complete']]);
  assertEquals(toolResponses(call.mock), []);
});

Deno.test("a gate answered after the call ended stays open for the run that answers it, and each amends the call's line", async () => {
  const host = lineHost();
  const call = await callLeftRunning('lines_gate_after_end', host);
  await call.end();
  const callId = call.issued[0] ?? '';
  const asked = call.session.answerToolCall({
    callId,
    events: ranElsewhere(call, {
      phase: 'gate',
      gate: { kind: 'confirmation', tool: 'live_lookup' },
    }),
  });
  assertEquals(asked.gated?.kind, 'confirmation');
  await asked.amended;
  assertEquals(foldEachLine(host.held()), [['text', 'tool:gate']]);
  const denied = call.session.answerToolCall({
    callId,
    events: ranElsewhere(call, {
      phase: 'error',
      failure: { code: 'declined', kind: 'declined', message: 'declined' },
      readBack: 'declined',
    }),
  });
  await denied.amended;
  assertEquals(foldEachLine(host.held()), [['text', 'tool:error']]);
  assertEquals(toolResponses(call.mock), []);
});

Deno.test('a line the host cannot amend after the call ended fails the answer that carried it', async () => {
  const host = lineHost(false, true);
  const call = await callLeftRunning('lines_answer_amend_fails', host);
  await call.end();
  const answered = call.session.answerToolCall({
    callId: call.issued[0] ?? '',
    events: ranElsewhere(call, FOUND),
  });
  await assertRejects(() => answered.amended, Error, 'store down');
});

Deno.test('a closed session that keeps no lines takes no answer', async () => {
  const call = await openLines('lines_none_answer_after_end');
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Look it up.'), {
    toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] },
  });
  await call.end();
  assertThrows(
    () =>
      call.session.answerToolCall({
        callId: call.issued[0] ?? '',
        events: ranElsewhere(call, FOUND),
      }),
    TheoremError,
    'Live session is closed',
  );
});

Deno.test('a call the model cancelled that another process ran anyway settles on its line, and the model reads nothing', async () => {
  const host = lineHost();
  const call = await callLeftRunning('lines_answer_after_cancel', host);
  await call.deliver({ toolCallCancellation: { ids: ['c1'] } }, TURN_COMPLETE);
  const callId = call.issued[0] ?? '';
  const answered = call.session.answerToolCall({ callId, events: ranElsewhere(call, FOUND) });
  assertEquals(answered.outputRaw, { finding: 'ok' });
  await answered.amended;
  await call.end();
  assertEquals(foldEachLine(host.held()), [['text', 'tool:complete']]);
  assertEquals(toolResponses(call.mock), []);
  assertThrows(
    () => call.session.answerToolCall({ callId, events: ranElsewhere(call, FOUND) }),
    TheoremError,
    'not waiting for an answer',
  );
});

Deno.test('a gate on a call the model cancelled stays open for the run that answers it, and the model reads nothing', async () => {
  const host = lineHost();
  const call = await callLeftRunning('lines_gate_after_cancel', host);
  await call.deliver({ toolCallCancellation: { ids: ['c1'] } }, TURN_COMPLETE);
  const callId = call.issued[0] ?? '';
  const asked = call.session.answerToolCall({
    callId,
    events: ranElsewhere(call, {
      phase: 'gate',
      gate: { kind: 'confirmation', tool: 'live_lookup' },
    }),
  });
  assertEquals(asked.gated?.kind, 'confirmation');
  await asked.amended;
  const denied = call.session.answerToolCall({
    callId,
    events: ranElsewhere(call, {
      phase: 'error',
      failure: { code: 'declined', kind: 'declined', message: 'declined' },
      readBack: 'declined',
    }),
  });
  await denied.amended;
  await call.end();
  assertEquals(foldEachLine(host.held()), [['text', 'tool:error']]);
  assertEquals(toolResponses(call.mock), []);
});

Deno.test('a call the model cancelled that no run answers stays cancelled on its line', async () => {
  const host = lineHost();
  const call = await callLeftRunning('lines_cancel_unanswered', host);
  await call.deliver({ toolCallCancellation: { ids: ['c1'] } }, TURN_COMPLETE);
  await call.end();
  assertEquals(foldEachLine(host.held()), [['text', 'tool:cancel']]);
});

Deno.test('a line id the host never gives holds no audio: speech after it still reaches the model', async () => {
  const host = lineHost();
  let reserved = 0;
  const reserve = host.lines.reserve;
  host.lines.reserve = () => {
    reserved += 1;
    return reserved <= 2 ? reserve() : new Promise<string>(() => {});
  };
  const call = await openLines('lines_reserve_hangs', host.lines, host.log);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Hello.'), said('Hi.'), TURN_COMPLETE);
  assertEquals(reserved > 2, true);
  const audioFrames = () => call.mock.sent.filter((frame) => frame.includes(AUDIO.data)).length;
  const before = audioFrames();
  await call.session.sendAudio(AUDIO);
  await call.session.sendAudio(AUDIO);
  assertEquals(audioFrames(), before + 2);
  await call.end();
});

/** `ms` of the model's speech in one message: 24 kHz 16-bit PCM is 48 bytes, 64 base64 characters, a millisecond. */
const speech = (ms: number) => ({
  serverContent: {
    modelTurn: {
      parts: [{ inlineData: { data: 'A'.repeat(ms * 64), mimeType: 'audio/pcm;rate=24000' } }],
    },
  },
});
const lookup = { toolCall: { functionCalls: [{ id: 'c1', name: 'live_lookup', args: {} }] } };

for (const ungated of [false, true]) {
  const gate = ungated ? 'with no outbound gate' : 'through the outbound gate';
  Deno.test(`a call made as the model stops speaking goes after all its words, though their transcript comes after the call, ${gate}`, async () => {
    const host = lineHost();
    const call = await openLines(
      `lines_spoken_end_${ungated}`,
      host.lines,
      [],
      undefined,
      undefined,
      ungated,
    );
    await call.session.sendAudio(AUDIO);
    await call.deliver(heard('Bye.'), speech(400), speech(400), speech(400), lookup);
    const [issued] = call.issued;
    if (!issued) throw new Error('the session never surfaced the call');
    await call.session.executeTool({ callId: issued });
    await call.deliver(said('Bye for now, '), said('Sam. Talk soon.'), TURN_COMPLETE);
    const line = host.kept.at(-1);
    assertEquals(line?.text, 'Bye for now, Sam. Talk soon.');
    assertEquals(lineEvents(line), [
      'text:Bye for now, Sam. Talk soon.',
      'tool:call',
      'tool:running',
      'tool:complete',
    ]);
    await call.end();
  });

  Deno.test(`a call that ends the session after the model's last words keeps its line finished, though their transcript comes after the call, ${gate}`, async () => {
    const host = lineHost();
    const call = await openLines(
      `lines_spoken_hang_up_${ungated}`,
      host.lines,
      [],
      undefined,
      undefined,
      ungated,
    );
    await call.session.sendAudio(AUDIO);
    await call.deliver(heard('Bye.'), speech(400), speech(400), lookup);
    const [issued] = call.issued;
    if (!issued) throw new Error('the session never surfaced the call');
    await call.session.executeTool({ callId: issued });
    await call.deliver(said('Bye for now, '), said('Sam.'));
    await call.end();
    const line = host.kept.at(-1);
    assertEquals(line?.end, 'finished');
    assertEquals(lineEvents(line).slice(0, 2), ['text:Bye for now, Sam.', 'tool:call']);
  });

  Deno.test(`a session that ends while the model speaks on after its call keeps the line cut off, ${gate}`, async () => {
    const host = lineHost();
    const call = await openLines(
      `lines_spoken_on_${ungated}`,
      host.lines,
      [],
      undefined,
      undefined,
      ungated,
    );
    await call.session.sendAudio(AUDIO);
    await call.deliver(heard('Bye.'), speech(400), said('Bye for now.'), lookup);
    const [issued] = call.issued;
    if (!issued) throw new Error('the session never surfaced the call');
    await call.session.executeTool({ callId: issued });
    await call.deliver(speech(800), said(' Take care and'));
    await call.end();
    assertEquals(host.kept.at(-1)?.end, 'cut_off');
  });

  Deno.test(`a call made mid-speech goes at the end of the sentence the model was saying, ${gate}`, async () => {
    const host = lineHost();
    const call = await openLines(
      `lines_spoken_mid_${ungated}`,
      host.lines,
      [],
      undefined,
      undefined,
      ungated,
    );
    await call.session.sendAudio(AUDIO);
    await call.deliver(
      heard('How do these grow?'),
      speech(1500),
      said('Growth slows right down'),
      lookup,
    );
    const [issued] = call.issued;
    if (!issued) throw new Error('the session never surfaced the call');
    await call.session.executeTool({ callId: issued });
    await call.deliver(
      speech(1500),
      said(' in the winter, when the days are short.'),
      speech(1000),
      said(' Then it picks up again.'),
      TURN_COMPLETE,
    );
    assertEquals(lineEvents(host.kept.at(-1)), [
      'text:Growth slows right down in the winter, when the days are short.',
      'tool:call',
      'tool:running',
      'tool:complete',
      'text: Then it picks up again.',
    ]);
    await call.end();
  });
}

Deno.test('a call the model waits on goes after the words it said before, not into what it says after', async () => {
  const host = lineHost();
  const call = await openLines('lines_spoken_blocking', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Check it.'), speech(600), lookup);
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  await call.session.executeTool({ callId: issued });
  // The transcript of the words before the call comes late, before the model speaks again.
  await call.deliver(
    said('One moment.'),
    speech(2400),
    said(' The result is ready for you now.'),
    TURN_COMPLETE,
  );
  assertEquals(lineEvents(host.kept.at(-1)), [
    'text:One moment.',
    'tool:call',
    'tool:running',
    'tool:complete',
    'text: The result is ready for you now.',
  ]);
  await call.end();
});

Deno.test('a call made before the model speaks stays before its words', async () => {
  const host = lineHost();
  const call = await openLines('lines_spoken_first', host.lines);
  await call.session.sendAudio(AUDIO);
  await call.deliver(heard('Note that.'), lookup);
  const [issued] = call.issued;
  if (!issued) throw new Error('the session never surfaced the call');
  await call.session.executeTool({ callId: issued });
  await call.deliver(
    speech(800),
    said('Spring gardens burst.'),
    speech(800),
    said(' Summer brings sun.'),
    TURN_COMPLETE,
  );
  assertEquals(lineEvents(host.kept.at(-1)), [
    'tool:call',
    'tool:running',
    'tool:complete',
    'text:Spring gardens burst. Summer brings sun.',
  ]);
  await call.end();
});
