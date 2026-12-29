import { assertEquals } from '@std/assert';
import type { TurnEvent } from '../../mod.ts';
import type { ToolCall, TranscriptBlock } from '../../src/interface/mod.ts';
import { readerOf } from '../../web/src/server/conversation-inbox.ts';
import { readerBlocks } from '../../web/src/server/reader-blocks.ts';

const at = 5;
const KEY = { name: 'look', callId: 'c1' };
const FILE = {
  type: 'image',
  mimeType: 'image/png',
  data: 'c2hvd24=',
  metadata: { note: 'SECRET' },
} as const;

/** A call that ran, went on in the background, asked for a sign-in, and has a call of its own. */
const CALL: ToolCall = {
  ...KEY,
  operationId: 'op-1',
  arguments: { q: 'SECRET' },
  stepId: 'step-1',
  renders: { number: 1 },
  edited: { from: { q: 'SECRET' }, to: { q: 'SECRET' } },
  activity: 'Looking for SECRET',
  access: 'read-only',
  activityPast: 'Looked for SECRET',
  outputDraft: 'SECRET so far',
  state: { ...KEY, phase: 'complete', at, output: 'SECRET', readBack: 'SECRET', parts: [FILE] },
  startedAt: 1,
  endedAt: at,
  detached: { at: 3, readBack: 'SECRET' },
  steps: [
    { name: 'dig', callId: 'c2', arguments: {}, draft: '{"q":"SECRET' },
    {
      name: 'dig',
      callId: 'c3',
      arguments: { q: 'SECRET' },
      activityPast: 'Dug for SECRET',
      startedAt: 2,
      state: { name: 'dig', callId: 'c3', phase: 'running', at: 2, activity: 'SECRET' },
      activity: 'SECRET',
    },
  ],
  signedIn: { service: 'SECRET', slot: 'SECRET', at: 2 },
};

/** One saved block of each kind, with SECRET in all it says: a new kind fails to compile here. */
const SAVED: { [K in TranscriptBlock['kind']]: (TranscriptBlock & { kind: K })[] } = {
  'user-text': [{ id: 'u1', kind: 'user-text', text: 'My own words' }],
  'user-attachment': [
    { id: 'u2', kind: 'user-attachment', name: 'a.png', mimeType: 'image/png', sizeBytes: 1 },
  ],
  'user-voice': [
    { id: 'u3', kind: 'user-voice', name: 'a.wav', mimeType: 'audio/wav', sizeBytes: 1 },
  ],
  text: [{ id: 'b1', kind: 'text', text: 'SECRET' }],
  thought: [{ id: 'b2', kind: 'thought', text: 'SECRET' }],
  tool: [{ id: 'b3', kind: 'tool', tool: CALL }],
  'tool-end': [
    {
      id: 'b4',
      kind: 'tool-end',
      tool: {
        ...KEY,
        arguments: {},
        state: {
          ...KEY,
          phase: 'error',
          at,
          failure: { kind: 'internal', code: 'broke', message: 'SECRET', error: 'SECRET' },
        },
      },
    },
  ],
  'client-renderable': [
    { id: 'b5', kind: 'client-renderable', ...KEY, content: { title: 'SECRET' } },
  ],
  structured: [
    { id: 'b6', kind: 'structured', value: { a: 'SECRET' } },
    { id: 'b7', kind: 'structured', value: { a: 'SECRET' }, draft: '{"a":"SECRET' },
  ],
  media: [
    { id: 'b8', kind: 'media', mimeType: 'image/png', data: 'SECRET' },
    {
      id: 'b9',
      kind: 'media',
      mimeType: FILE.mimeType,
      data: FILE.data,
      fromTool: true,
      metadata: FILE.metadata,
    },
    {
      id: 'b10',
      kind: 'media',
      mimeType: 'image/png',
      uri: 'https://files.example/SECRET',
      type: 'image',
      fromTool: true,
      sent: true,
      description: 'SECRET',
      metadata: { note: 'SECRET' },
    },
  ],
  grounding: [{ id: 'b11', kind: 'grounding', grounding: { searchHtml: 'SECRET' } }],
  citation: [
    {
      id: 'b12',
      kind: 'citation',
      callId: 'c1',
      sources: [{ title: 'SECRET', uri: 'https://a.example', type: 'web' }],
    },
  ],
  evidence: [
    {
      id: 'b13',
      kind: 'evidence',
      evidence: { provider: 'p', kind: 'code_execution_call', code: 'SECRET', id: 'e1' },
    },
  ],
  guardrail: [
    {
      id: 'b14',
      kind: 'guardrail',
      guardrail: {
        stage: 'output_final',
        trust: 'untrusted',
        action: 'redact',
        hits: [],
        errorInternal: 'SECRET',
      },
    },
  ],
  'late-results': [
    { id: 'b15', kind: 'late-results', text: 'SECRET', operationIds: ['op-1'], inReply: true },
  ],
  resumed: [{ id: 'b16', kind: 'resumed', message: 'SECRET' }],
  error: [{ id: 'b17', kind: 'error', message: 'SECRET' }],
  'turn-done': [
    {
      id: 'b18',
      kind: 'turn-done',
      stop: { kind: 'tool', native: 'SECRET' },
      tokens: { input: 5, output: 2, total: 7 },
      interactionId: 'SECRET',
      compaction: true,
      workedMs: 4,
      endedAt: 9,
    },
    { id: 'b19', kind: 'turn-done', compaction: false },
  ],
};
const BLOCKS: TranscriptBlock[] = Object.values(SAVED).flat();
const PERSONS = BLOCKS.filter((block) => block.kind.startsWith('user-'));

function read(redact?: (event: TurnEvent) => TurnEvent, blocks: TranscriptBlock[] = BLOCKS) {
  const forReader = readerOf({
    clientEvents: { reader: 'builder', ...(redact ? { redact } : {}) },
  });
  return readerBlocks({ forReader, hostForReader: (values) => values }, blocks);
}

const masked = <T>(value: T): T => JSON.parse(JSON.stringify(value).replaceAll('SECRET', '***'));

Deno.test('a saved block says what it was saved with when the app has no rule', () => {
  assertEquals(read(), BLOCKS);
});

Deno.test("an app's rule for live events reaches all a saved conversation says", () => {
  assertEquals(read(masked), masked(BLOCKS));
});

Deno.test('a saved block whose event the rule answers with another type is left out', () => {
  assertEquals(
    read(() => ({ type: 'thinking' })),
    PERSONS,
  );
});

Deno.test('a call loses the part of its run the rule keeps back, and goes when its end does', () => {
  const only = (phase: string | undefined) => (event: TurnEvent) =>
    event.type === 'tool' && event.tool.phase === phase ? { type: 'thinking' as const } : event;
  const callUnder = (phase: string | undefined) => {
    const [block] = read(only(phase), SAVED.tool);
    return block?.kind === 'tool' ? block.tool : undefined;
  };
  assertEquals(callUnder(undefined), undefined);
  assertEquals(callUnder('complete'), undefined);
  const { edited: _e, activity: _a, access: _c, steps = [], ...ran } = CALL;
  // The step that still runs goes with the event that says so.
  assertEquals(callUnder('running'), { ...ran, steps: steps.slice(0, 1) });
  const { outputDraft: _o, ...undrafted } = CALL;
  assertEquals(callUnder('draft'), undrafted);
  const { detached: _d, ...undetached } = CALL;
  assertEquals(callUnder('background'), undetached);
  const { signedIn: _s, ...unsigned } = CALL;
  assertEquals(callUnder('gate'), unsigned);
});

Deno.test("a tool's saved file is read as its call returned it", () => {
  const seen: unknown[] = [];
  const file = SAVED.media.slice(1, 2);
  const shown = read(
    (event) => {
      if (event.type !== 'tool' || event.tool.phase !== 'complete') return event;
      const { tool } = event;
      if (tool.parts?.length === 1) seen.push(tool.name);
      return { type: 'tool', tool: { ...tool, parts: [] } };
    },
    [...SAVED.tool, ...file],
  );
  assertEquals(
    shown.map(({ kind }) => kind),
    ['tool'],
  );
  assertEquals(new Set(seen), new Set(['look']));
});
