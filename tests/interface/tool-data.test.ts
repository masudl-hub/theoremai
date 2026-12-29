import { assert, assertEquals } from '@std/assert';
import {
  askedIn,
  blockWithoutToolData,
  eventWithoutToolData,
  type TranscriptBlock,
  toolCallsOf,
} from '../../src/interface/mod.ts';
import type { AwaitingUserInput } from '../../src/kernel/turn-events.ts';
import type { TurnEvent } from '../../src/kernel/types.ts';
import { withCards } from '../fixtures/awaiting.ts';

const CALL = { name: 'delete_photo', callId: 'c1', at: 1 } as const;

function tool(phase: Extract<TurnEvent, { type: 'tool' }>['tool']): TurnEvent {
  return { type: 'tool', tool: phase };
}

Deno.test('a call the model makes reaches the person with no arguments', () => {
  const made = tool({ name: 'delete_photo', callId: 'c1', arguments: { photo: 'lamp.jpg' } });
  assertEquals(
    eventWithoutToolData(made),
    tool({ name: 'delete_photo', callId: 'c1', arguments: {} }),
  );
});

Deno.test("a call's data phases, its draft, and late results reach the person as nothing", () => {
  const dataOnly: TurnEvent[] = [
    tool({ ...CALL, phase: 'progress', data: { rows: 3 } }),
    tool({ ...CALL, phase: 'draft', text: 'Deleting lamp' }),
    { type: 'tool_draft', callId: 'c1', name: 'delete_photo', text: '{"photo":' },
    {
      type: 'late_results',
      text: 'lamp.jpg deleted',
      operationIds: ['o1'],
      stage: 'post_tool',
      step: 1,
      inReply: true,
    },
  ];
  for (const event of dataOnly) assertEquals(eventWithoutToolData(event), undefined);
});

Deno.test('a completed call keeps its label and the media it sent, not its output', () => {
  const done = tool({
    ...CALL,
    phase: 'complete',
    output: { deleted: 'lamp.jpg' },
    readBack: 'deleted lamp.jpg',
    modelRead: [0, 1, 2],
    activityPast: 'Deleted the photo',
    parts: [
      { type: 'text', text: 'deleted' },
      { type: 'image', mimeType: 'image/jpeg', data: 'AAAA' },
      { type: 'image', mimeType: 'image/jpeg', data: 'BBBB', sent: true },
      { type: 'image', mimeType: 'image/jpeg', uri: 'media/lamp.jpg' },
    ],
  });
  assertEquals(
    eventWithoutToolData(done),
    tool({
      ...CALL,
      phase: 'complete',
      output: null,
      activityPast: 'Deleted the photo',
      parts: [
        { type: 'image', mimeType: 'image/jpeg', data: 'BBBB', sent: true },
        { type: 'image', mimeType: 'image/jpeg', uri: 'media/lamp.jpg' },
      ],
    }),
  );
});

const ASKING: AwaitingUserInput = {
  status: 'awaiting_user_input',
  kind: 'questions',
  prompt: 'Which plant first?',
  card: {
    title: 'Which plant first?',
    questions: [
      {
        id: 'first',
        kind: 'select',
        label: 'Which plant first?',
        options: [
          { id: 'fern', label: 'Boston fern' },
          { id: 'fig', label: 'Fiddle-leaf fig' },
        ],
      },
    ],
  },
  allows: { agentDecides: true, somethingElse: true, skip: true },
};

Deno.test('a call that asks the person loses its output; its card is an event of its own', () => {
  const asked = tool({
    name: 'ask_user_question',
    callId: 'c2',
    at: 1,
    phase: 'complete',
    output: { ...ASKING, resolved: [{ ref: { kind: 'plant', id: 'fern' }, label: 'Boston fern' }] },
    readBack: 'asked which plant first',
  });
  assertEquals(
    eventWithoutToolData(asked),
    tool({ name: 'ask_user_question', callId: 'c2', at: 1, phase: 'complete', output: null }),
  );
  const card: TurnEvent = {
    type: 'client_renderable',
    name: 'ask_user_question',
    callId: 'c2',
    content: { ...ASKING },
  };
  assertEquals(eventWithoutToolData(card), card);
});

Deno.test('a saved call that asks the person still opens its card for them', () => {
  const block: TranscriptBlock = {
    id: 'b2',
    kind: 'tool',
    tool: {
      name: 'ask_user_question',
      callId: 'c2',
      arguments: { title: 'Which plant first?' },
      state: { ...CALL, callId: 'c2', phase: 'complete', output: { ...ASKING, resolved: [] } },
    },
  };
  const shown = withCards([block]).flatMap((held) => blockWithoutToolData(held) ?? []);
  const [call] = shown;
  assert(call?.kind === 'tool' && call.tool.state?.phase === 'complete');
  assertEquals(call.tool.state.output, null);
  assertEquals(askedIn(shown), {
    name: 'ask_user_question',
    callId: 'c2',
    arguments: {},
    prompt: 'Which plant first?',
    card: ASKING.card,
    allows: ASKING.allows,
  });
});

Deno.test('an approval keeps its wording and loses the arguments it was prepared with', () => {
  const gated = tool({
    ...CALL,
    phase: 'gate',
    readBack: 'waiting',
    gate: {
      kind: 'confirmation',
      tool: 'delete_photo',
      request: 'delete the photo of Lamp',
      preparedArguments: { photo: 'lamp.jpg' },
    },
  });
  assertEquals(
    eventWithoutToolData(gated),
    tool({
      ...CALL,
      phase: 'gate',
      gate: { kind: 'confirmation', tool: 'delete_photo', request: 'delete the photo of Lamp' },
    }),
  );
});

Deno.test('a call the page runs keeps its arguments, which the page needs to run it', () => {
  const dispatch = tool({
    ...CALL,
    phase: 'dispatch',
    grantId: 'g1',
    arguments: { photo: 'lamp.jpg' },
  });
  assertEquals(eventWithoutToolData(dispatch), dispatch);
});

Deno.test("a saved tool call loses its arguments, edits and output, and its steps' too", () => {
  const block: TranscriptBlock = {
    id: 'b1',
    kind: 'tool',
    tool: {
      name: 'delete_photo',
      callId: 'c1',
      arguments: { photo: 'lamp.jpg' },
      edited: { from: { photo: 'lamp.jpg' }, to: { photo: 'lamp-2.jpg' } },
      activityPast: 'Deleted the photo',
      steps: [{ name: 'find_photo', callId: 'c0', arguments: { subject: 'Lamp' } }],
      state: { ...CALL, phase: 'complete', output: { deleted: 'lamp-2.jpg' } },
    },
  };
  assertEquals(blockWithoutToolData(block), {
    id: 'b1',
    kind: 'tool',
    tool: {
      name: 'delete_photo',
      callId: 'c1',
      arguments: {},
      activityPast: 'Deleted the photo',
      state: { ...CALL, phase: 'complete', output: null },
      steps: [{ name: 'find_photo', callId: 'c0', arguments: {} }],
    },
  });
});

Deno.test("a step's progress reaches the person as the step's own call, without its data", () => {
  const ran = tool({
    name: 'find_photo',
    callId: 'c1/1',
    phase: 'complete',
    at: 2,
    output: { photo: 'lamp.jpg' },
    activityPast: 'Found the photo',
  });
  for (const by of [{ tool: 'delete_photo' }, { agent: 'helper' }]) {
    assertEquals(
      eventWithoutToolData(tool({ ...CALL, phase: 'progress', data: { ...by, event: ran } })),
      tool({
        ...CALL,
        phase: 'progress',
        data: {
          ...by,
          event: tool({
            name: 'find_photo',
            callId: 'c1/1',
            phase: 'complete',
            at: 2,
            output: null,
            activityPast: 'Found the photo',
          }),
        },
      }),
    );
  }
  const drafted = { type: 'tool_draft', callId: 'c1/1', name: 'find_photo', text: '{' };
  assertEquals(
    eventWithoutToolData(
      tool({ ...CALL, phase: 'progress', data: { tool: 'delete_photo', event: drafted } }),
    ),
    undefined,
  );
});

Deno.test('late results leave the saved transcript; every other block stays as it is', () => {
  const late: TranscriptBlock = {
    id: 'l1',
    kind: 'late-results',
    text: 'lamp.jpg deleted',
    operationIds: ['o1'],
    inReply: false,
  };
  const text: TranscriptBlock = { id: 't1', kind: 'text', text: 'Done.' };
  assertEquals(blockWithoutToolData(late), undefined);
  assertEquals(blockWithoutToolData(text), text);
});

Deno.test('a saved background call reads as its live events did, and says nothing of what the model read', () => {
  const ran = [
    tool({ name: 'delete_photo', callId: 'c1', arguments: { photo: 'lamp.jpg' } }),
    tool({ ...CALL, phase: 'running' }),
    tool({ ...CALL, phase: 'background', readBack: 'Queued for the model alone' }),
  ];
  const ended = tool({ ...CALL, at: 2, phase: 'complete', output: { deleted: 'lamp.jpg' } });
  for (const events of [ran, [...ran, ended]]) {
    const live = toolCallsOf(events.flatMap((event) => eventWithoutToolData(event) ?? []));
    const [call] = toolCallsOf(events);
    assert(call);
    const block = { id: 'b1', kind: 'tool', tool: call } as const;
    const end = { id: 'b2', kind: 'tool-end', tool: call } as const;
    const agent = { ...block, tool: { ...CALL, arguments: {}, steps: [call] } };
    assertEquals(blockWithoutToolData(block), { ...block, tool: live[0] });
    assertEquals(blockWithoutToolData(end), { ...end, tool: live[0] });
    assertEquals(blockWithoutToolData(agent), { ...agent, tool: { ...agent.tool, steps: live } });
    assertEquals(live[0]?.detached, { at: 1, readBack: '' });
  }
});

Deno.test("a failed call keeps its code and the person's wording, not what the model read", () => {
  const failure = {
    code: 'broke',
    kind: 'internal',
    message: 'relation "photos" does not exist',
    error: 'That did not work.',
    details: { table: 'photos' },
  } as const;
  const shown = {
    code: 'broke',
    kind: 'internal',
    message: '',
    error: 'That did not work.',
  } as const;
  const events: TurnEvent[] = [
    tool({ name: CALL.name, callId: 'c1', arguments: {} }),
    tool({
      ...CALL,
      phase: 'progress',
      data: { agent: 'a', event: tool({ name: 'dig', callId: 'c2', arguments: {} }) },
    }),
    tool({
      ...CALL,
      phase: 'progress',
      data: {
        agent: 'a',
        event: tool({ name: 'dig', callId: 'c2', phase: 'error', at: 2, failure }),
      },
    }),
    tool({ ...CALL, phase: 'error', failure }),
  ];
  const failuresOf = (calls: ReturnType<typeof toolCallsOf>) =>
    calls
      .flatMap((call) => [call, ...(call.steps ?? [])])
      .map(({ state }) => (state?.phase === 'error' ? state.failure : undefined));
  const live = toolCallsOf(events.flatMap((event) => eventWithoutToolData(event) ?? []));
  assertEquals(failuresOf(live), [shown, shown]);
  const [call] = toolCallsOf(events);
  assert(call);
  const saved = blockWithoutToolData({ id: 'b1', kind: 'tool', tool: call });
  assertEquals(saved?.kind === 'tool' && failuresOf([saved.tool]), [shown, shown]);
  const found = blockWithoutToolData({
    id: 'b2',
    kind: 'tool-end',
    tool: { ...call, steps: [], state: { ...CALL, setBy: 'host', phase: 'error', failure } },
  });
  assertEquals(found?.kind === 'tool-end' && failuresOf([found.tool]), [shown]);
});
