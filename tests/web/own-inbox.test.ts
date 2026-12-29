import { assertEquals, assertThrows } from '@std/assert';
import { TheoremError } from '../../mod.ts';
import type { ReplyRun } from '../../src/conversation/mod.ts';
import {
  createOwnInbox,
  openRun,
  personMessageOf,
  scopedStop,
  steerRun,
  theoremSteerRequestSchema,
} from '../../web/src/server/mod.ts';
import { type OwnItem, ownPolicy, ownReads } from '../../web/src/server/own-inbox.ts';

Deno.test('a steer body keeps the trimmed id, and its message is one user message', () => {
  const body = theoremSteerRequestSchema.parse({
    turnId: ' turn-1 ',
    id: ' steer-1 ',
    input: { text: 'steered' },
  });
  assertEquals('turnId' in body ? body.turnId : undefined, 'turn-1');
  assertEquals(personMessageOf(body), {
    id: 'steer-1',
    kind: 'person_message',
    handovers: [],
    messages: [{ role: 'user', content: 'steered' }],
  });
});

Deno.test("a steer's files go to the model beside its text", () => {
  const photo = { name: 'leaf.png', mimeType: 'image/png', data: 'aGk=' };
  assertEquals(
    personMessageOf({ id: 'steer-1', input: { text: 'this one', attachments: [photo] } }),
    {
      id: 'steer-1',
      kind: 'person_message',
      handovers: [],
      messages: [
        {
          role: 'user',
          parts: [
            { type: 'image', mimeType: 'image/png', data: 'aGk=' },
            { type: 'text', text: 'this one' },
          ],
        },
      ],
    },
  );
});

Deno.test('a steer without a turn or a conversation, an id, or a message fails its check', () => {
  const input = { text: 'steered' };
  // Each body fails both forms: to a turn by its id, and to the reply that holds a conversation.
  // A body that only one form could have been fails with that form's reason alone.
  const refused: [unknown, string[]][] = [
    [{ turnId: 't', input }, ['id', 'id']],
    [{ turnId: 't', id: '  ', input }, ['id']],
    [{ turnId: 't', id: 7, input }, ['id', 'id']],
    [{ id: 'steer-1', input }, ['turnId', 'conversation']],
    [{ turnId: 't', id: 'steer-1' }, ['input', 'input']],
    [{ turnId: 't', id: 'steer-1', input: 'steered' }, ['input', 'input']],
  ];
  for (const [body, paths] of refused) {
    const parsed = theoremSteerRequestSchema.safeParse(body);
    assertEquals(parsed.success, false);
    if (parsed.success) continue;
    const [issue] = parsed.error.issues;
    const reasons =
      issue?.code === 'invalid_union'
        ? issue.errors.map((form) => form[0]?.path[0])
        : [issue?.path[0]];
    assertEquals(reasons, paths);
  }
});

Deno.test('a steer with no text and no file is refused', () => {
  assertThrows(
    () => personMessageOf({ id: 'steer-1', input: { text: '  ' } }),
    TheoremError,
    'a steer needs text or a file',
  );
});

Deno.test('a steer reaches a run while it is open, and no run after it closes', async () => {
  const own = createOwnInbox();
  const message = personMessageOf({ id: 'steer-1', input: { text: 'first' } });
  assertEquals(steerRun(own, 's-1', 'turn-1', message), false);
  const run = openRun(own, 's-1', 'turn-1', 60_000);
  assertEquals(steerRun(own, 's-2', 'turn-1', message), false, "another session's run");
  assertEquals(steerRun(own, 's-1', 'turn-1', message), true);
  assertEquals(
    (await run.memory.read('turn-1')).items.map((item) => item.id),
    ['steer-1'],
  );
  run.close();
  assertEquals(steerRun(own, 's-1', 'turn-1', message), false);
});

Deno.test('a stop reaches the run that holds the name, scoped to its session', async () => {
  const own = createOwnInbox();
  const mine = scopedStop(own.stop, 's-1');
  const theirs = scopedStop(own.stop, 's-2');
  assertEquals(await mine.ask('turn-1'), false);
  const waiting = mine.stopped('turn-1', 'hold-1', new AbortController().signal);
  assertEquals(await theirs.ask('turn-1'), false, "another session's stop");
  assertEquals(await mine.ask('turn-1'), true);
  assertEquals(await waiting, true);
  assertEquals(await mine.stopped('turn-1', 'hold-1', new AbortController().signal), true);
  await mine.clear('turn-1', 'hold-1');
  assertEquals(await mine.ask('turn-1'), false);
});

Deno.test('a stop that asks as its hold closes is not stopped', async () => {
  const own = createOwnInbox();
  const stop = scopedStop(own.stop, 's-1');
  const waiting = stop.stopped('turn-2', 'hold-2', new AbortController().signal);
  await stop.clear('turn-2', 'hold-2');
  assertEquals(await waiting, false);
  assertEquals(await stop.ask('turn-2'), false);
});

/** A person's message `id`, as the inbox holds it. */
function said(id: string): OwnItem {
  return personMessageOf({ id, input: { text: id } });
}

/** A late result `id`, as the inbox holds it. */
function ended(id: string): OwnItem {
  return {
    id,
    kind: 'late_result',
    handovers: [],
    outcome: {
      event: {
        type: 'tool',
        tool: {
          operationId: id,
          callId: id,
          name: 'job',
          at: 1,
          phase: 'complete',
          output: 'done',
          readBack: 'done',
        },
      },
      effects: 'completed',
      replay: {},
    },
  };
}

/** The reads of a reply that opened with `opened`; each later take gives the next of `takes`. */
function readsOf(
  opened: readonly OwnItem[],
  takes: OwnItem[][] = [],
  opening: ReplyRun<OwnItem>['opening'] = 'wake',
) {
  let asked = 0;
  const run: ReplyRun<OwnItem> = {
    hold: 'hold-1',
    reply: 'reply-1',
    opening,
    opened,
    resumed: [],
    signal: new AbortController().signal,
    take: () => {
      asked += 1;
      return Promise.resolve(takes.shift() ?? []);
    },
  };
  const reads = ownReads(run);
  return {
    asked: () => asked,
    late: async (stage: 'pre_turn' | 'post_tool', step: number) =>
      (await reads.late({ stage, step, host: undefined })).map(
        ({ event }) => event.tool.operationId,
      ),
    message: async (stage: 'pre_turn' | 'post_tool', step: number) => {
      const asks = await reads.stage({ stage, step, history: [] });
      return asks?.injects?.[0]?.id;
    },
    opened: () => reads.opened().map(({ id }) => id),
    refused: reads.refused,
    done: reads.done,
  };
}

Deno.test('a message two replies handed back is read by the reply to a new message, and by no wake', async () => {
  const handover = { hold: 'hold-1', reply: 'reply-1', stage: 'pre_turn', step: 0, at: 1 } as const;
  const back = (id: string, times: number): OwnItem => ({
    ...said(id),
    handovers: Array.from({ length: times }, () => handover),
  });
  const policy = ownPolicy({ host: () => Promise.resolve(undefined) });
  const told = async (items: OwnItem[], opening: ReplyRun['opening']) =>
    (await policy(items, { stage: 'pre_turn', step: 0, opening })).tell;
  for (const opening of ['wake', 'follow_up'] as const) {
    assertEquals(await told([back('steer-1', 1)], opening), ['steer-1']);
    assertEquals(await told([back('steer-1', 2)], opening), []);
    assertEquals(await told([back('steer-1', 2), said('steer-2')], opening), [], 'out of order');
  }
  assertEquals(await told([back('steer-1', 2), said('steer-2')], 'message'), ['steer-1']);
});

Deno.test('a new message lets the one two replies handed back be tried twice more by a wake', async () => {
  const handover = { hold: 'hold-1', reply: 'reply-1', stage: 'pre_turn', step: 0, at: 1 } as const;
  const policy = ownPolicy({ host: () => Promise.resolve(undefined) });
  const told = async (times: number) => {
    const first = { ...said('steer-1'), handovers: Array.from({ length: times }, () => handover) };
    const newest = { ...said('steer-2'), triedBefore: new Map([['steer-1', 2]]) };
    return (await policy([first, newest], { stage: 'pre_turn', step: 0, opening: 'wake' })).tell;
  };
  assertEquals(await told(2), ['steer-1']);
  assertEquals(await told(3), ['steer-1']);
  assertEquals(await told(4), []);
});

Deno.test('a reply that opened with a message and a late result gives each to its own reader', async () => {
  const reads = readsOf([said('steer-1'), ended('op-1')]);
  // The kernel asks for late results before its first step, and runs `pre_turn` at that step.
  assertEquals(await reads.late('pre_turn', 0), ['op-1']);
  assertEquals(await reads.message('pre_turn', 1), 'steer-1');
  assertEquals(reads.asked(), 0, 'one moment takes once');
});

Deno.test('a late result taken beside the first of two calls is read once the step ends', async () => {
  const reads = readsOf([], [[said('steer-1'), ended('op-1')], [said('steer-2')]]);
  assertEquals(await reads.message('pre_turn', 1), undefined);
  assertEquals(await reads.message('post_tool', 1), 'steer-1');
  assertEquals(await reads.message('post_tool', 1), 'steer-2');
  assertEquals(await reads.late('post_tool', 1), ['op-1']);
});

Deno.test('a reply is done with the message a guardrail refused, and not with another it took', async () => {
  const reads = readsOf([], [[said('steer-1')], [said('steer-2')]]);
  assertEquals(await reads.message('post_tool', 1), 'steer-1');
  assertEquals(await reads.message('post_tool', 1), 'steer-2');
  assertEquals(reads.done([]), []);
  reads.refused("the application's own");
  assertEquals(reads.done([]), [], "an application's inject refuses no message");
  reads.refused('steer-1');
  assertEquals(reads.done([]), ['steer-1']);
  assertEquals(reads.done(['steer-2']), ['steer-1', 'steer-2']);
});

Deno.test('a refused wake is done with the message it opened with, and a refused message with none', () => {
  const wake = readsOf([said('steer-1'), ended('op-1')]);
  assertEquals(wake.opened(), ['steer-1']);
  assertEquals(wake.done(['steer-1']), ['steer-1']);
  assertEquals(readsOf([said('steer-1')], [], 'follow_up').opened(), ['steer-1']);
  assertEquals(readsOf([said('steer-1')], [], 'message').opened(), []);
});
