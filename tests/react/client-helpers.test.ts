import { assertEquals } from '@std/assert';
import {
  formatAttachmentSize,
  resolveAttachPreviewStyle,
} from '../../react/src/client/attachment-hover-preview.ts';
import {
  computeInkBarTargets,
  INK_WAVE_BAR_COUNT,
  inkWaveDriver,
  inkWavePhases,
  stepInkBarHeights,
} from '../../react/src/client/ink-waveform.ts';
import {
  applyLiveTranscript,
  applyLiveTurnEvent,
  clearLiveCaptionInterim,
  emptyLiveCaptionState,
  latestLiveCaptionTurnId,
  liveCaptionLines,
  liveCaptionStreaming,
  liveCaptionTranscript,
} from '../../react/src/client/live/live-captions.ts';
import {
  assistantTurnTiming,
  backgroundJobs,
  composeAssistantTurn,
  groupTranscriptBlocks,
  pendingPromptOf,
  promptTime,
  replyKey,
  type TranscriptTurnGroup,
  toolCallLabel,
  workStatus,
} from '../../react/src/client/transcript-groups.ts';
import { resolveScrollToBottomScrollTop } from '../../react/src/client/transcript-scroll.ts';
import { voiceFormatFromMime } from '../../react/src/client/voice-label.ts';
import {
  composerDrawerLabel,
  liveStateLabel,
  liveStepLabel,
  toolLabelText,
  voiceNoteName,
  workStatusLabel,
} from '../../react/src/ui/labels.ts';
import { toolMediaShows } from '../../react/src/ui/tool-media-shown.ts';
import { transcriptBlockCopyText } from '../../react/src/ui/transcript-copy-text.ts';
import { interfaceFromProfile, type TranscriptBlock } from '../../src/interface/mod.ts';
import { registerTools } from '../../src/kernel/default-scope.ts';
import { defineProfile } from '../../src/kernel/registry/profiles.ts';
import { defaultKernelScope } from '../../src/kernel/scope.ts';
import { toolCallRequestEvent, toolEvent } from '../../src/kernel/tools/events.ts';
import type { ProviderEvidence, Source } from '../../src/kernel/turn-events.ts';
import type { TurnEvent } from '../../src/kernel/types.ts';
import { malformedToolCall } from '../../src/providers/shared/tool-args.ts';
import { GOOGLE_BUILTIN_TOOLS } from '../../studio/cookbooks/providers.ts';
import { composerDrawerSummary } from '../../web/src/client/composer-drawer.ts';
import { composerShortcut, resolveComposerHint } from '../../web/src/client/composer-hints.ts';
import { composerActionState } from '../../web/src/client/composer-primary.ts';
import {
  applyLiveToolTurnEvent,
  type LiveToolCallDraft,
  liveTranscriptFromEvidence,
  shouldForwardMicFrame,
} from '../../web/src/client/live/live-mic-forward.ts';
import { liveState } from '../../web/src/client/live/live-state.ts';
import { stampWorked } from '../../web/src/client/run-commit.ts';
import { citationsFromBlock } from '../../web/src/client/source-citations.ts';
import { withCards } from '../fixtures/awaiting.ts';
import { foldedCall } from '../fixtures/events.ts';
import { CHAT_MEDIA_LIMITS, geminiModels } from '../fixtures/models.ts';
import { defaultLabels as t } from './default-labels.ts';

registerTools(GOOGLE_BUILTIN_TOOLS);

const CALC = { name: 'calc', callId: 'c6' };

Deno.test('transcriptBlockCopyText formats all block kinds', () => {
  assertEquals(transcriptBlockCopyText(t, { kind: 'user-text', id: '1', text: 'hello' }), 'hello');
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'user-attachment',
      id: '2',
      name: 'doc.pdf',
      mimeType: 'application/pdf',
      sizeBytes: 100,
    }),
    'doc.pdf',
  );
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'user-voice',
      id: '3',
      name: 'voice.wav',
      mimeType: 'audio/wav',
      sizeBytes: 200,
    }),
    'voice.wav',
  );
  assertEquals(
    transcriptBlockCopyText(t, { kind: 'thought', id: '4', text: 'thinking...' }),
    'thinking...',
  );
  assertEquals(transcriptBlockCopyText(t, { kind: 'text', id: '5', text: 'world' }), 'world');
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'tool',
      id: '6',
      tool: foldedCall(CALC, {}, { phase: 'complete', output: { res: 42 } }),
    }),
    'Tool: calc\n\n{\n  "res": 42\n}',
  );
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'tool',
      id: '6b',
      tool: foldedCall(
        CALC,
        {},
        {
          phase: 'error',
          failure: { code: 'bad', kind: 'failed', message: 'err' },
        },
      ),
    }),
    'Tool: calc\n\n{\n  "code": "bad",\n  "kind": "failed",\n  "message": "err"\n}',
  );
  assertEquals(
    transcriptBlockCopyText(t, { kind: 'tool', id: '6c', tool: foldedCall(CALC, {}) }),
    'Tool: calc',
  );
  assertEquals(
    transcriptBlockCopyText(t, { kind: 'structured', id: '7', value: { x: 1 } }),
    '{\n  "x": 1\n}',
  );
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'media',
      id: '8',
      mimeType: 'image/png',
      uri: 'https://example.com/img.png',
      type: 'image',
      fromTool: true,
      sent: true,
    }),
    '[image/png media]',
  );
  assertEquals(
    transcriptBlockCopyText(t, { kind: 'media', id: '8b', mimeType: 'image/png' }),
    '[image/png media]',
  );
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'grounding',
      id: '9',
      grounding: { searchHtml: '<div>chip</div>' },
    }),
    '{\n  "searchHtml": "<div>chip</div>"\n}',
  );
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'citation',
      id: '9b',
      sources: [{ type: 'web', title: 'a', uri: 'https://a.example' }],
    }),
    '[\n  {\n    "type": "web",\n    "title": "a",\n    "uri": "https://a.example"\n  }\n]',
  );
  assertEquals(
    transcriptBlockCopyText(t, {
      kind: 'evidence',
      id: '10',
      evidence: { provider: 'google', kind: 'url_context' },
    }),
    '{\n  "provider": "google",\n  "kind": "url_context"\n}',
  );
  assertEquals(transcriptBlockCopyText(t, { kind: 'error', id: '11', message: 'fatal' }), 'fatal');
  assertEquals(transcriptBlockCopyText(t, { kind: 'turn-done', id: '12' }), '');
});

/** The words of the caption line at `index`. */
function said(state: ReturnType<typeof emptyLiveCaptionState>, index: number): string {
  const turn = state.turns[index];
  return turn.role === 'work' ? '' : turn.text;
}

Deno.test('applyLiveTranscript merges interim and final text correctly', () => {
  let state = emptyLiveCaptionState();
  assertEquals(state.turns.length, 0);

  assertEquals(applyLiveTranscript(state, '', true), state);

  state = applyLiveTranscript(state, 'Hello', true, true);
  assertEquals(state.interimUser, 'Hello');

  state = applyLiveTranscript(state, 'Hello world', true, false);
  assertEquals(state.turns.length, 1);
  assertEquals(said(state, 0), 'Hello world');
  assertEquals(state.interimUser, '');

  state = applyLiveTranscript(state, ' again', true, false);
  assertEquals(state.turns.length, 1);
  assertEquals(said(state, 0), 'Hello world again');

  state = applyLiveTranscript(state, 'Hi there', false, false);
  assertEquals(state.turns.length, 2);
  assertEquals(state.turns[1].role, 'agent');
  assertEquals(said(state, 1), 'Hi there');

  state = applyLiveTranscript(state, 'New prompt', false, false, { forceNew: true });
  assertEquals(state.turns.length, 3);
  assertEquals(said(state, 2), 'New prompt');

  state = applyLiveTranscript(state, 'thinking', false, true);
  assertEquals(state.interimAgent, 'thinking');

  state = clearLiveCaptionInterim(state);
  assertEquals(state.interimUser, '');
  assertEquals(state.interimAgent, '');
  assertEquals(typeof latestLiveCaptionTurnId(state), 'string');
});

Deno.test('a line reads as it was said when its chunks split words, spaces and punctuation', () => {
  const heard = (chunks: string[], isUser = false) =>
    said(
      chunks.reduce(
        (state, chunk) => applyLiveTranscript(state, chunk, isUser, false),
        emptyLiveCaptionState(),
      ),
      0,
    );
  // Chunks as gemini-live sent them on a real call.
  assertEquals(
    heard(['Got her right', ' ', "here. Jade'", 's', ' soil is sittin', 'g', ' at sevente', 'en']),
    "Got her right here. Jade's soil is sitting at seventeen",
  );
  assertEquals(
    heard([' between forty-', 'five and forty-nin', 'e', ' degrees', '.', ' When I']),
    ' between forty-five and forty-nine degrees. When I',
  );
  assertEquals(heard(['bon', 'e dry', ' soil'], true), 'bone dry soil');
});

Deno.test('final words take the place of the interim ones they correct', () => {
  let state = applyLiveTranscript(emptyLiveCaptionState(), 'Whether in', true, true);
  state = applyLiveTranscript(state, 'Weather', true, false);
  state = applyLiveTranscript(state, ' in Lisbon?', true, false);
  assertEquals(said(state, 0), 'Weather in Lisbon?');
});

/** A caption no `line` event named. */
const UNNAMED = { kind: 'unnamed' } as const;

/** Work that is one thought, as a live call's captions hold it. */
function thought(id: string, text: string) {
  return { id, line: UNNAMED, role: 'work' as const, events: [{ type: 'thought' as const, text }] };
}

Deno.test('applyLiveTurnEvent keeps a thought on its own line, before the speech that follows', () => {
  let state = applyLiveTranscript(emptyLiveCaptionState(), 'What is on today?', true, false);
  assertEquals(applyLiveTurnEvent(state, { type: 'thought', text: '' }), state);
  assertEquals(applyLiveTurnEvent(state, { type: 'thought', text: '\n\n' }), state);

  state = applyLiveTurnEvent(state, { type: 'thought', text: '**Checking the calendar**\n\n' });
  state = applyLiveTurnEvent(state, { type: 'thought', text: 'The user wants today.' });
  assertEquals(liveCaptionStreaming(state), true);
  state = applyLiveTranscript(state, 'You have', false, false);
  state = applyLiveTranscript(state, ' two meetings.', false, false);

  // The thought guard releases a held blank tail when the turn ends, after the speech.
  assertEquals(applyLiveTurnEvent(state, { type: 'thought', text: '\n\n' }), state);

  assertEquals(
    liveCaptionTranscript([], state).blocks.map((block) => [
      block.kind,
      'text' in block ? block.text : '',
    ]),
    [
      ['user-text', 'What is on today?'],
      ['thought', '**Checking the calendar**\n\nThe user wants today.'],
      ['text', 'You have two meetings.'],
    ],
  );
});

Deno.test('applyLiveTurnEvent folds a tool call into the block the chat draws', () => {
  const call = { name: 'get_weather', callId: 'c1', arguments: { city: 'Lisbon' } };
  let state = applyLiveTranscript(emptyLiveCaptionState(), 'Weather in Lisbon?', true, false);
  // A phase for a call the captions never saw is left out.
  assertEquals(
    applyLiveTurnEvent(state, { type: 'tool', tool: { ...call, phase: 'running', at: 1 } }),
    state,
  );

  state = applyLiveTurnEvent(state, { type: 'thought', text: 'Looking it up.' });
  state = applyLiveTurnEvent(state, { type: 'tool', tool: call });
  state = applyLiveTurnEvent(state, { type: 'tool', tool: { ...call, phase: 'running', at: 1 } });
  state = applyLiveTranscript(state, 'One moment.', false, false);
  // The call settles after the agent has spoken: it stays in the work that made it.
  state = applyLiveTurnEvent(state, {
    type: 'tool',
    tool: { ...call, phase: 'complete', at: 5, output: { celsius: 18 } },
  });
  assertEquals(liveCaptionStreaming(state), true);
  state = applyLiveTurnEvent(state, { type: 'done', stop: { kind: 'completed' } });
  assertEquals(liveCaptionStreaming(state), false);

  const { blocks } = liveCaptionTranscript([], state);
  assertEquals(
    blocks.map((block) => block.kind),
    ['user-text', 'thought', 'tool', 'text'],
  );
  const tool = blocks[2];
  assertEquals(tool.kind === 'tool' && tool.id, 'tool-c1');
  assertEquals(tool.kind === 'tool' && tool.tool.arguments, { city: 'Lisbon' });
  assertEquals(tool.kind === 'tool' && tool.tool.state?.phase, 'complete');
  assertEquals(tool.kind === 'tool' && [tool.tool.startedAt, tool.tool.endedAt], [1, 5]);
});

Deno.test('in a live call, what a tool draws again takes the place of what it drew first', () => {
  const name = 'draw_note';
  const made = (callId: string, source: string, replaces?: string): TurnEvent => ({
    type: 'client_renderable',
    name,
    callId,
    ...(replaces ? { replaces } : {}),
    content: { source },
  });
  let state = applyLiveTurnEvent(emptyLiveCaptionState(), {
    type: 'tool',
    tool: { name, callId: 'c1', arguments: {}, renders: { number: 1 } },
  });
  state = applyLiveTurnEvent(state, made('c1', 'v1'));
  state = applyLiveTranscript(state, 'Let me fix that.', false, false);
  state = applyLiveTurnEvent(state, { type: 'line', line: { id: 'l2', role: 'assistant' } });
  state = applyLiveTurnEvent(state, {
    type: 'tool',
    tool: { name, callId: 'c2', arguments: {}, renders: { number: 1, replaces: 'c1' } },
  });
  state = applyLiveTurnEvent(state, made('c2', 'v2', 'c1'));
  const { blocks } = liveCaptionTranscript([], state);
  assertEquals(
    blocks.map((block) =>
      block.kind === 'client-renderable' ? block.content?.source : block.kind,
    ),
    ['tool', 'v2', 'text', 'tool'],
  );
});

Deno.test('a live tool call shows the media it returned where the chat shows it', () => {
  const call = { name: 'draw_card', callId: 'c1', arguments: {} };
  let state = applyLiveTurnEvent(emptyLiveCaptionState(), { type: 'tool', tool: call });
  state = applyLiveTurnEvent(state, {
    type: 'tool',
    tool: {
      ...call,
      phase: 'complete',
      at: 2,
      output: { drawn: true },
      parts: [
        { type: 'image', mimeType: 'image/png', data: 'AAAA', sent: true },
        { type: 'image', mimeType: 'image/png', data: 'BBBB' },
        {
          type: 'document',
          mimeType: 'application/pdf',
          uri: 'https://files.example.com/card.pdf',
        },
      ],
    },
  });

  const media = liveCaptionTranscript([], state).blocks.flatMap((block) =>
    block.kind === 'media' ? [block] : [],
  );
  assertEquals(
    media.map((block) => ({ ...block, id: undefined })),
    [
      {
        id: undefined,
        kind: 'media',
        mimeType: 'image/png',
        fromTool: true,
        data: 'AAAA',
        sent: true,
      },
      { id: undefined, kind: 'media', mimeType: 'image/png', fromTool: true, data: 'BBBB' },
      {
        id: undefined,
        kind: 'media',
        mimeType: 'application/pdf',
        fromTool: true,
        uri: 'https://files.example.com/card.pdf',
        type: 'document',
        sent: true,
      },
    ],
  );
  // The call view shows what the tool sent, as a chat does by default.
  assertEquals(
    media.map((block) => toolMediaShows(block, 'sent')),
    [true, false, true],
  );
});

Deno.test('liveCaptionTranscript turns captions into the transcript blocks the chat draws', () => {
  const past = [[{ id: 'a', line: UNNAMED, role: 'user' as const, text: 'Earlier' }], []];
  const captions = {
    turns: [
      { id: 'a', line: UNNAMED, role: 'user' as const, text: 'Hi' },
      thought('b', '**Greeting**'),
      { id: 'c', line: UNNAMED, role: 'agent' as const, text: 'Hello.' },
    ],
    interimUser: 'And',
    interimAgent: '',
    working: false,
    lastFinished: null,
    openLines: { user: UNNAMED, agent: UNNAMED },
  };
  assertEquals(liveCaptionTranscript(past, captions), {
    blocks: [
      { id: '0:a', kind: 'user-text', text: 'Earlier' },
      { id: 'a', kind: 'user-text', text: 'Hi' },
      { id: 'b-1', kind: 'thought', text: '**Greeting**' },
      { id: 'c', kind: 'text', text: 'Hello.' },
      { id: 'interim-user', kind: 'user-text', text: 'And' },
    ],
    callStarts: ['a'],
  });
  assertEquals(liveCaptionTranscript([], emptyLiveCaptionState()), { blocks: [], callStarts: [] });
  assertEquals(liveCaptionStreaming(captions), false);
  assertEquals(liveCaptionStreaming({ ...captions, interimAgent: 'So' }), true);
  assertEquals(liveCaptionStreaming({ ...captions, working: true }), true);
});

Deno.test('liveCaptionTranscript drops speech the agent broke off and began again', () => {
  const cutOff = 'Lisbon in November is a fantastic choice for a tight budget. Outside of the';
  const again =
    'Lisbon in November is a fantastic choice for a tight budget. You get lower prices.';
  const ids = (turns: Parameters<typeof liveCaptionTranscript>[1]['turns'], interimAgent = '') =>
    liveCaptionTranscript([], {
      turns,
      interimUser: '',
      interimAgent,
      working: false,
      lastFinished: null,
      openLines: { user: UNNAMED, agent: UNNAMED },
    }).blocks.map((block) => block.id);
  const start = [
    { id: 'q', line: UNNAMED, role: 'user' as const, text: 'Plan a trip' },
    thought('t1', 'Plan'),
    { id: 'a1', line: UNNAMED, role: 'agent' as const, text: cutOff },
    thought('t2', 'Searched'),
  ];
  assertEquals(ids([...start, { id: 'a2', line: UNNAMED, role: 'agent', text: again }]), [
    'q',
    't1-1',
    't2-1',
    'a2',
  ]);
  // The first line stays until the second has repeated enough of it, heard or still arriving.
  assertEquals(ids([...start, { id: 'a2', line: UNNAMED, role: 'agent', text: 'Lisbon in' }]), [
    'q',
    't1-1',
    'a1',
    't2-1',
    'a2',
  ]);
  assertEquals(ids(start, again), ['q', 't1-1', 't2-1', 'interim-agent']);
  // Different words after a thought are a second line, and a later reply never replaces an earlier one.
  assertEquals(
    ids([...start, { id: 'a2', line: UNNAMED, role: 'agent', text: 'Here is the plan.' }]),
    ['q', 't1-1', 'a1', 't2-1', 'a2'],
  );
  assertEquals(
    ids([
      ...start,
      { id: 'q2', line: UNNAMED, role: 'user', text: 'Again?' },
      { id: 'a2', line: UNNAMED, role: 'agent', text: again },
    ]),
    ['q', 't1-1', 'a1', 't2-1', 'q2', 'a2'],
  );
  // A short line is restarted only by one that opens with all of it.
  const short = [
    { id: 'a1', line: UNNAMED, role: 'agent' as const, text: 'Okay.' },
    thought('t', 'x'),
  ];
  assertEquals(
    ids([...short, { id: 'a2', line: UNNAMED, role: 'agent', text: 'Okay. Here it is.' }]),
    ['t-1', 'a2'],
  );
  assertEquals(
    ids([...short, { id: 'a2', line: UNNAMED, role: 'agent', text: 'Okra is cheap.' }]),
    ['a1', 't-1', 'a2'],
  );
});

Deno.test('groupTranscriptBlocks starts a new turn at a break', () => {
  const blocks = [
    { id: 'a', kind: 'text' as const, text: 'Bye.' },
    { id: 'b', kind: 'text' as const, text: 'Hello again.' },
    { id: 'c', kind: 'text' as const, text: 'How can I help?' },
  ];
  assertEquals(
    groupTranscriptBlocks(blocks).map((group) => group.key),
    ['a'],
  );
  assertEquals(
    groupTranscriptBlocks(blocks, new Set(['b'])).map((group) => [group.key, group.blocks.length]),
    [
      ['a', 1],
      ['b', 2],
    ],
  );
});

Deno.test('groupTranscriptBlocks closes a message whose turn was stopped', () => {
  const groups = groupTranscriptBlocks([
    { id: 'a', kind: 'user-text', text: 'Tell me a story' },
    { id: 's', kind: 'turn-done', stop: { kind: 'cancelled' } },
    { id: 'b', kind: 'user-text', text: 'A short one' },
    { id: 'c', kind: 'text', text: 'Once.' },
    { id: 'd', kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 5, endedAt: 9 },
  ]);
  assertEquals(
    groups.map((group) => [group.key, group.kind === 'user' && group.stop?.kind === 'cancelled']),
    [
      ['a', true],
      ['b', false],
      ['c', false],
    ],
  );
  assertEquals(groups[2]?.kind === 'assistant' && groups[2].workedMs, 5);
  assertEquals(groups[2]?.kind === 'assistant' && groups[2].stop, { kind: 'completed' });
});

Deno.test('groupTranscriptBlocks keeps answers the reply took in its turn', () => {
  const answers = { callId: 'c1', status: 'skipped' as const };
  const steered = groupTranscriptBlocks([
    { id: 'u', kind: 'user-text', text: 'Plan my shelf' },
    { id: 'a', kind: 'text', text: 'While you answer, a note.' },
    { id: 'n', kind: 'user-text', text: 'Skipped', answers },
    { id: 'b', kind: 'text', text: 'You skipped it.' },
    { id: 'd', kind: 'turn-done', stop: { kind: 'completed' }, workedMs: 5, endedAt: 9 },
  ]);
  assertEquals(
    steered.map((group) => [group.key, group.kind, group.blocks.map((block) => block.id)]),
    [
      ['u', 'user', ['u']],
      ['a', 'assistant', ['a', 'n', 'b']],
    ],
  );
  assertEquals(steered[1]?.kind === 'assistant' && steered[1].workedMs, 5);
  assertEquals(
    composeAssistantTurn(steered[1]?.blocks ?? []).body.map((block) => block.id),
    ['a', 'b'],
    'the answers show under the call that asked, not in the reply',
  );
  const after = groupTranscriptBlocks([
    { id: 'a', kind: 'text', text: 'Answer when you can.' },
    { id: 'd', kind: 'turn-done', stop: { kind: 'completed' } },
    { id: 'n', kind: 'user-text', text: 'Skipped', answers },
    { id: 'b', kind: 'text', text: 'You skipped it.' },
  ]);
  assertEquals(
    after.map((group) => group.key),
    ['a', 'n', 'b'],
    'answers after the reply ended start the next turn',
  );
});

Deno.test('inkWaveDriver and computeInkBarTargets calculate animations', () => {
  assertEquals(inkWaveDriver('disconnected', false, 0, 0), 'idle');
  assertEquals(inkWaveDriver('connecting', false, 0, 0), 'connecting');
  assertEquals(inkWaveDriver('ready', true, 0, 0), 'tool');
  assertEquals(inkWaveDriver('speaking', false, 0, 0), 'output');
  assertEquals(inkWaveDriver('ready', false, 0, 0.5), 'output');
  assertEquals(inkWaveDriver('ready', false, 0.5, 0), 'input');
  assertEquals(inkWaveDriver('working', false, 0, 0), 'working');
  assertEquals(inkWaveDriver('listening', false, 0, 0), 'idle');
  assertEquals(inkWaveDriver('ready', false, 0, 0), 'idle');
  assertEquals(inkWaveDriver('ready', false, 0, 0, true), 'idle');

  const phases = inkWavePhases(INK_WAVE_BAR_COUNT);
  assertEquals(phases.length, INK_WAVE_BAR_COUNT);

  const targetsIdle = computeInkBarTargets({
    phases,
    timeMs: 1000,
    driver: 'idle',
    inputLevel: 0,
    outputLevel: 0,
  });
  assertEquals(targetsIdle.length, INK_WAVE_BAR_COUNT);

  const targetsFrozen = computeInkBarTargets({
    phases,
    timeMs: 1000,
    driver: 'output',
    inputLevel: 0.5,
    outputLevel: 0.8,
    frozen: true,
  });
  assertEquals(targetsFrozen.length, INK_WAVE_BAR_COUNT);

  for (const driver of ['output', 'input', 'tool', 'working', 'connecting'] as const) {
    const res = computeInkBarTargets({
      phases,
      timeMs: 500,
      driver,
      inputLevel: 0.2,
      outputLevel: 0.4,
    });
    assertEquals(res.length, INK_WAVE_BAR_COUNT);
  }

  const stepped = stepInkBarHeights([0, 0], [1, 1], 0.5);
  assertEquals(stepped, [0.5, 0.5]);
});

/** The default UI's status line for a live call's state. */
function liveLine(args: Parameters<typeof liveState>[0]): string {
  return liveStateLabel(t, liveState(args), args.toolName ? { name: args.toolName } : null);
}

Deno.test("a live call's tool line is the tool's activity label, else its name in words", () => {
  assertEquals(
    liveStateLabel(t, 'calling_tool', {
      name: 'search_web',
      activity: 'Searching the web for otters',
    }),
    'Searching the web for otters',
  );
  assertEquals(liveStateLabel(t, 'calling_tool', { name: 'search_web' }), 'calling search web');
});

Deno.test("a live call's tool line keeps the label as written unless told to raise its first character", () => {
  const tool = { name: 'note', activity: 'wrote a note and saved the list' };
  assertEquals(liveStateLabel(t, 'calling_tool', tool), 'wrote a note and saved the list');
  assertEquals(
    liveStateLabel(t, 'calling_tool', tool, 'sentence'),
    'Wrote a note and saved the list',
  );
  assertEquals(
    liveStateLabel(
      t,
      'calling_tool',
      { name: 'note', activity: 'Brought back Revive Plant' },
      'lower',
    ),
    'brought back revive plant',
  );
  assertEquals(
    liveStateLabel(t, 'calling_tool', tool, 'as-written'),
    'wrote a note and saved the list',
  );
});

Deno.test('toolLabelText raises one character, by code point, only for sentence case', () => {
  assertEquals(toolLabelText('saved a and saved b', 'sentence'), 'Saved a and saved b');
  assertEquals(toolLabelText('Saved', 'sentence'), 'Saved');
  assertEquals(toolLabelText('', 'sentence'), '');
  assertEquals(toolLabelText('élan up', 'sentence'), 'Élan up');
  assertEquals(toolLabelText('𐐨x', 'sentence'), '𐐀x');
  assertEquals(toolLabelText('Saved Plan İ', 'lower'), 'saved plan i̇');
  assertEquals(toolLabelText('saved', 'as-written'), 'saved');
  assertEquals(toolLabelText('saved'), 'saved');
});
Deno.test('liveState maps all states and connect phases; liveStateLabel words them', () => {
  assertEquals(
    liveLine({ status: 'ready', connectPhase: null, toolName: 'search', isMuted: false }),
    'calling search',
  );
  assertEquals(
    liveLine({
      status: 'connecting',
      connectPhase: 'socket',
      toolName: null,
      isMuted: false,
    }),
    'connecting',
  );
  assertEquals(
    liveLine({
      status: 'connecting',
      connectPhase: 'microphone',
      toolName: null,
      isMuted: false,
    }),
    'requesting mic',
  );
  // A dropped call says so, over a tool that was running when it dropped.
  assertEquals(
    liveLine({ status: 'reconnecting', connectPhase: null, toolName: 'search', isMuted: false }),
    'reconnecting',
  );
  assertEquals(
    liveLine({ status: 'speaking', connectPhase: null, toolName: null, isMuted: false }),
    'speaking',
  );
  assertEquals(
    liveLine({ status: 'listening', connectPhase: null, toolName: null, isMuted: false }),
    'listening',
  );
  assertEquals(
    liveLine({ status: 'listening', connectPhase: null, toolName: null, isMuted: true }),
    'muted',
  );
  assertEquals(
    liveLine({
      status: 'listening',
      connectPhase: null,
      toolName: null,
      isMuted: false,
      voiceEnabled: false,
    }),
    'connected',
  );
  assertEquals(
    liveLine({ status: 'connecting', connectPhase: null, toolName: null, isMuted: false }),
    'connecting',
  );
  assertEquals(
    liveLine({ status: 'error', connectPhase: null, toolName: null, isMuted: false }),
    'error',
  );
  assertEquals(
    liveLine({ status: 'disconnected', connectPhase: null, toolName: null, isMuted: false }),
    'ended',
  );
});

Deno.test('voiceFormatFromMime reads the format; voiceNoteName words it', () => {
  assertEquals(voiceFormatFromMime('audio/webm;codecs=opus'), 'webm');
  assertEquals(voiceFormatFromMime('audio/wav'), 'wav');
  assertEquals(voiceFormatFromMime('audio/mpeg'), 'mp3');
  assertEquals(voiceFormatFromMime('audio/mp4'), 'm4a');
  assertEquals(voiceFormatFromMime('audio/aac'), 'm4a');
  assertEquals(voiceFormatFromMime('AUDIO/OGG'), 'ogg');
  assertEquals(voiceFormatFromMime('application/octet-stream'), undefined);
  assertEquals(voiceNoteName(t, 'webm'), 'voice.webm');
  assertEquals(voiceNoteName(t, undefined), 'voice note');
});

Deno.test('shouldForwardMicFrame, liveTranscriptFromEvidence, applyLiveToolTurnEvent', () => {
  assertEquals(
    shouldForwardMicFrame({
      isMuted: false,
      socketOpen: true,
      modelPlaying: false,
      rms: 0.1,
      bargeInRmsWhileSpeaking: 0.3,
    }),
    true,
  );
  assertEquals(
    shouldForwardMicFrame({
      isMuted: true,
      socketOpen: true,
      modelPlaying: false,
      rms: 0.5,
      bargeInRmsWhileSpeaking: 0.3,
    }),
    false,
  );
  assertEquals(
    shouldForwardMicFrame({
      isMuted: false,
      socketOpen: false,
      modelPlaying: false,
      rms: 0.5,
      bargeInRmsWhileSpeaking: 0.3,
    }),
    false,
  );
  assertEquals(
    shouldForwardMicFrame({
      isMuted: false,
      socketOpen: true,
      modelPlaying: true,
      rms: 0.2,
      bargeInRmsWhileSpeaking: 0.3,
    }),
    false,
  );

  const transcript = (evidence: ProviderEvidence, text?: string) =>
    liveTranscriptFromEvidence({
      type: 'evidence',
      evidence,
      ...(text === undefined ? {} : { text }),
    });
  assertEquals(
    transcript({ provider: 'google', kind: 'input_transcription', interim: true }, 'abc'),
    {
      text: 'abc',
      isUser: true,
      interim: true,
    },
  );
  assertEquals(transcript({ provider: 'google', kind: 'output_transcription' }, 'def'), {
    text: 'def',
    isUser: false,
    interim: false,
  });
  assertEquals(transcript({ provider: 'google', kind: 'voice_activity' }, 'def'), null);
  assertEquals(transcript({ provider: 'google', kind: 'input_transcription' }, ''), null);
  assertEquals(transcript({ provider: 'google', kind: 'input_transcription' }), null);

  const accum = { cancelledToolIds: new Set<string>(), toolCalls: [] as LiveToolCallDraft[] };
  applyLiveToolTurnEvent(
    toolEvent({ name: 'search', callId: 'c1' }, { phase: 'cancel' }).tool,
    accum,
  );
  assertEquals([...accum.cancelledToolIds], ['c1']);

  applyLiveToolTurnEvent(
    toolCallRequestEvent({ name: 'search', callId: 't1' }, { q: 'hi' }).tool,
    accum,
  );
  const bad = { name: 'calc', callId: 't2' };
  for (const event of malformedToolCall(bad, 'oops', '{')) {
    if (event.type === 'tool') applyLiveToolTurnEvent(event.tool, accum);
  }
  // The session answered the malformed call; only the usable one runs.
  assertEquals(accum.toolCalls, [{ id: 't1', name: 'search', arguments: { q: 'hi' } }]);
});

Deno.test('composer drawer summary names what is waiting, by kind', () => {
  const kinds = (...list: ('steer' | 'queue' | 'stash')[]) => list.map((kind) => ({ kind }));
  assertEquals(composerDrawerSummary({ pendingMessages: [], attachmentCount: 0 }), null);
  const queued = composerDrawerSummary({
    pendingMessages: kinds('queue', 'queue'),
    attachmentCount: 0,
  });
  assertEquals(queued, { count: 2, parts: [{ kind: 'queue', n: 2 }] });
  assertEquals(queued && composerDrawerLabel(t, queued), 'queued');
  const attached = composerDrawerSummary({ pendingMessages: [], attachmentCount: 1 });
  assertEquals(attached && composerDrawerLabel(t, attached), 'attached');
  const mixed = composerDrawerSummary({
    pendingMessages: kinds('stash', 'queue', 'queue', 'steer'),
    attachmentCount: 1,
  });
  assertEquals(mixed?.count, 5);
  assertEquals(
    mixed && composerDrawerLabel(t, mixed),
    '1 steering · 2 queued · 1 stashed · 1 attached',
  );
});

Deno.test('composer hint suggests stashing only when the whole draft is selected', () => {
  const full = resolveComposerHint({
    draftText: 'plan the launch',
    selectedText: 'plan the launch',
    canStash: true,
  });
  assertEquals(full?.id, 'stash-selected-draft');
  assertEquals(full && t(`@theorem.composer.hint.${full.id}.message`), 'Replacing this?');
  assertEquals(
    resolveComposerHint({ draftText: 'plan the launch', selectedText: 'plan', canStash: true }),
    null,
  );
  assertEquals(resolveComposerHint({ draftText: '', selectedText: '', canStash: true }), null);
  assertEquals(
    resolveComposerHint({
      draftText: 'plan the launch',
      selectedText: 'plan the launch',
      canStash: false,
    }),
    null,
  );
});

Deno.test('composer shortcuts: mod+Enter steers, mod+shift+Enter sends now, mod+shift+S stashes', () => {
  const key = { code: '', key: '', metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
  const enter = { ...key, code: 'Enter', key: 'Enter' };
  const s = { ...key, code: 'KeyS', key: 's' };
  assertEquals(composerShortcut({ ...enter, metaKey: true }), 'steer');
  assertEquals(composerShortcut({ ...enter, ctrlKey: true }), 'steer');
  assertEquals(composerShortcut({ ...enter, metaKey: true, shiftKey: true }), 'send_now');
  assertEquals(composerShortcut({ ...s, metaKey: true, shiftKey: true }), 'stash');
  assertEquals(composerShortcut({ ...s, ctrlKey: true, shiftKey: true }), 'stash');
  // why: Plain Enter is the field's own send or queue, not a menu action.
  assertEquals(composerShortcut(enter), null);
  assertEquals(composerShortcut({ ...enter, shiftKey: true }), null);
  assertEquals(composerShortcut({ ...s, metaKey: true }), null);
  assertEquals(composerShortcut({ ...enter, metaKey: true, altKey: true }), null);
});

Deno.test('composeAssistantTurn streams the answer after the latest tool in the body', () => {
  const tool: TranscriptBlock = {
    id: 't',
    kind: 'tool',
    tool: foldedCall({ name: 'plan_day', callId: 'p1' }, {}, { phase: 'complete', output: {} }),
  };
  const blocks: TranscriptBlock[] = [
    { id: 'r', kind: 'thought', text: 'Planning' },
    { id: 'n', kind: 'text', text: 'Let me check.' },
    tool,
    { id: 'm', kind: 'media', mimeType: 'image/jpeg', data: 'AAAA' },
    { id: 'a', kind: 'text', text: 'Here is **the plan**.' },
  ];
  const turn = composeAssistantTurn(blocks);
  assertEquals(
    turn.trace.map((item) => item.kind),
    ['reasoning', 'narration', 'tool'],
  );
  assertEquals(
    turn.body.map((block) => block.id),
    ['m', 'a'],
  );
});

Deno.test('composeAssistantTurn keeps a call that asked the person in the open, with the words around it', () => {
  const asked: TranscriptBlock = {
    id: 'q',
    kind: 'tool',
    tool: foldedCall(
      { name: 'ask_user_question', callId: 'q1' },
      {},
      {
        phase: 'complete',
        output: {
          status: 'awaiting_user_input',
          kind: 'questions',
          prompt: 'Light',
          card: {
            title: 'Light',
            questions: [{ id: 'sun', kind: 'textarea', label: 'Where does the sun fall?' }],
          },
          allows: { agentDecides: true, somethingElse: true, skip: true },
          resolved: [],
        },
      },
    ),
  };
  const looked: TranscriptBlock = {
    id: 't',
    kind: 'tool',
    tool: foldedCall({ name: 'plan_day', callId: 'p1' }, {}, { phase: 'complete', output: {} }),
  };
  const blocks = withCards([
    { id: 'n', kind: 'text', text: 'Let me check.' },
    looked,
    asked,
    { id: 'a', kind: 'text', text: 'The card is open.' },
  ]);
  const turn = composeAssistantTurn(blocks);
  assertEquals(
    turn.trace.map((item) => item.kind),
    ['narration', 'tool'],
  );
  assertEquals(
    turn.body.map((block) => block.id),
    ['q', 'q-renderable', 'a'],
  );
});

Deno.test('composeAssistantTurn in place keeps every step and word where it came, and drops steps that say nothing', () => {
  const call = (id: string): TranscriptBlock => ({
    id,
    kind: 'tool',
    tool: foldedCall({ name: 'plan_day', callId: id }, {}, { phase: 'complete', output: {} }),
  });
  const blocks: TranscriptBlock[] = [
    { id: 'blank', kind: 'text', text: '' },
    { id: 'n', kind: 'text', text: 'Let me check.' },
    call('t1'),
    { id: 'r', kind: 'thought', text: 'Two hints, one lamp.' },
    { id: 'empty', kind: 'thought', text: '  ' },
    call('t2'),
    call('t3'),
    { id: 'a', kind: 'text', text: 'Cleaned up.' },
  ];
  const turn = composeAssistantTurn(blocks, { stepLayout: 'inline' });
  assertEquals(turn.trace, []);
  assertEquals(turn.hasTrace, false);
  assertEquals(turn.hasSteps, true);
  assertEquals(
    turn.body.map((block) => block.id),
    ['n', 't1', 'r', 't2', 't3', 'a'],
  );
  // The answer after the last call stays while it streams in, empty at first.
  const starting = composeAssistantTurn([call('t1'), { id: 'a', kind: 'text', text: '' }], {
    stepLayout: 'inline',
  });
  assertEquals(
    starting.body.map((block) => block.id),
    ['t1', 'a'],
  );
  const plain = composeAssistantTurn([{ id: 'a', kind: 'text', text: 'Hi.' }], {
    stepLayout: 'inline',
  });
  assertEquals(plain.hasSteps, false);
});

Deno.test('groupTranscriptBlocks keeps tools and text in one assistant turn', () => {
  const blocks = [
    { id: 'user-1', kind: 'user-text', text: 'hi' },
    { id: 'tool-1', kind: 'tool', tool: { name: 'joke', phase: 'complete', output: { a: 1 } } },
    { id: 'turn-1', kind: 'text', text: 'punchline' },
    { id: 'user-2', kind: 'user-text', text: 'lol' },
  ] as TranscriptBlock[];
  const groups = groupTranscriptBlocks(blocks);
  assertEquals(
    groups.map((group) => group.kind),
    ['user', 'assistant', 'user'],
  );
  assertEquals(groups[1]?.blocks.length, 2);
});

Deno.test("a reply's usage is the sum of its runs, with a part-reported cost marked partial", () => {
  const blocks = [
    { id: 'u-1', kind: 'user-text', text: 'hi' },
    { id: 'a-1', kind: 'text', text: 'one' },
    { id: 'd-1', kind: 'turn-done', tokens: { input: 90, output: 10, total: 100 } },
    { id: 'a-2', kind: 'text', text: 'two' },
    {
      id: 'd-2',
      kind: 'turn-done',
      tokens: { input: 40, output: 5, total: 45, cost: { usd: 0.002 } },
    },
    { id: 'u-2', kind: 'user-text', text: 'again' },
    { id: 'a-3', kind: 'text', text: 'three' },
    { id: 'd-3', kind: 'turn-done' },
  ] as TranscriptBlock[];
  const replies = groupTranscriptBlocks(blocks).flatMap((group) =>
    group.kind === 'assistant' ? [group.usage] : [],
  );
  assertEquals(replies, [{ total: 145, cost: { usd: 0.002, partial: true } }, undefined]);
});

Deno.test('composeAssistantTurn keeps a plain reply in the body', () => {
  const turn = composeAssistantTurn([{ id: 't-1', kind: 'text', text: 'hello **world**' }]);
  assertEquals(turn.hasTrace, false);
  assertEquals(
    turn.body.map((block) => block.kind),
    ['text'],
  );
});

Deno.test('composeAssistantTurn puts citations last by default', () => {
  const turn = composeAssistantTurn([
    {
      id: 'c-1',
      kind: 'citation',
      sources: [{ title: 'Paper', uri: 'https://example.com/a', type: 'web' }],
    },
    { id: 't-1', kind: 'text', text: 'Here is the answer.' },
  ]);
  assertEquals(
    turn.body.map((block) => block.id),
    ['t-1', 'c-1'],
  );
});

Deno.test('composeAssistantTurn keeps citation stream order when placement is empty', () => {
  const turn = composeAssistantTurn(
    [
      {
        id: 'c-1',
        kind: 'citation',
        sources: [{ title: 'Paper', uri: 'https://example.com/a', type: 'web' }],
      },
      { id: 't-1', kind: 'text', text: 'Here is the answer.' },
    ],
    { bodyKindPlacement: {} },
  );
  assertEquals(
    turn.body.map((block) => block.id),
    ['c-1', 't-1'],
  );
});

/** The default UI's status line for a turn's work. */
function workLine(args: Parameters<typeof workStatus>[0]): string {
  return workStatusLabel(t, workStatus(args));
}

Deno.test('workStatus is working while streaming and worked after; workStatusLabel words it', () => {
  assertEquals(workLine({ streaming: true, hasSteps: false }), 'Working…');
  assertEquals(workLine({ streaming: true, hasSteps: true }), 'Working…');
  assertEquals(workLine({ streaming: false, hasSteps: false }), '');
  assertEquals(workLine({ streaming: false, hasSteps: true, elapsedMs: 2300 }), 'Worked for 2.3s');
  assertEquals(workLine({ streaming: false, hasSteps: false, elapsedMs: 2300 }), 'Worked for 2.3s');
  assertEquals(workLine({ streaming: false, hasSteps: true }), 'Worked');
});

Deno.test('workStatus with the status turned off keeps only a fold trigger, without its time', () => {
  const off = { shown: false, elapsedMs: 2300 } as const;
  assertEquals(workLine({ ...off, streaming: true, hasSteps: true, folds: true }), 'Working…');
  assertEquals(workLine({ ...off, streaming: false, hasSteps: true, folds: true }), 'Worked');
  assertEquals(workLine({ ...off, streaming: true, hasSteps: true, folds: false }), '');
  assertEquals(workLine({ ...off, streaming: false, hasSteps: true, folds: false }), '');
  assertEquals(workLine({ ...off, streaming: false, hasSteps: false, folds: true }), '');
});

Deno.test('formatAttachmentSize covers B/KB/MB', () => {
  assertEquals(formatAttachmentSize(0), '');
  assertEquals(formatAttachmentSize(512), '512 B');
  assertEquals(formatAttachmentSize(2048), '2.0 KB');
  assertEquals(formatAttachmentSize(2 * 1024 * 1024), '2.0 MB');
});

Deno.test('resolveAttachPreviewStyle opens above when there is room, else below', () => {
  const above = resolveAttachPreviewStyle(
    { left: 40, top: 220, bottom: 250 },
    { width: 800, height: 600 },
  );
  assertEquals([above.left, above.bottom, above.top], [40, 600 - 220 + 6, undefined]);
  const below = resolveAttachPreviewStyle(
    { left: 40, top: 40, bottom: 70 },
    { width: 800, height: 600 },
  );
  assertEquals([below.top, below.bottom], [70 + 6, undefined]);
});

Deno.test('resolveScrollToBottomScrollTop targets the live edge', () => {
  assertEquals(resolveScrollToBottomScrollTop({ scrollHeight: 1400, clientHeight: 600 }), 800);
  assertEquals(resolveScrollToBottomScrollTop({ scrollHeight: 400, clientHeight: 600 }), 0);
});

Deno.test('a committed reply carries its work on its latest turn-done, and its group reads it', () => {
  const prompt: TranscriptBlock = { id: 'user-1', kind: 'user-text', text: 'hi' };
  const reply: TranscriptBlock[] = [
    { id: 'turn-1', kind: 'text', text: 'on it' },
    { id: 'turn-2', kind: 'turn-done' },
    { id: 'turn-3', kind: 'text', text: 'done' },
    { id: 'turn-4', kind: 'turn-done' },
  ];
  const blocks = [prompt, ...stampWorked(reply, { workedMs: 4200, endedAt: 99 })];
  assertEquals(blocks.at(-1), {
    id: 'turn-4',
    kind: 'turn-done',
    workedMs: 4200,
    endedAt: 99,
  });
  assertEquals(blocks.at(-3), { id: 'turn-2', kind: 'turn-done' });
  const reread = groupTranscriptBlocks(blocks).at(-1);
  assertEquals(
    reread?.kind === 'assistant' ? [reread.workedMs, reread.endedAt] : undefined,
    [4200, 99],
  );
});

Deno.test('promptTime dates a sent prompt from its stopped reply, so a restored chat keeps it', () => {
  const groups: TranscriptTurnGroup[] = [
    { kind: 'user', key: 'u1', blocks: [] },
    { kind: 'assistant', key: 'turn-1', blocks: [], workedMs: 4, endedAt: 15 },
    { kind: 'user', key: 'u2', blocks: [] },
  ];
  const timeOf = () => 99;
  assertEquals(promptTime(groups, 0, timeOf), 11);
  assertEquals(promptTime(groups, 2, timeOf), 99);
});

Deno.test('assistantTurnTiming keys replies by their prompt; a stopped reply reads its time from its blocks', () => {
  const user = (key: string): TranscriptTurnGroup => ({ kind: 'user', key, blocks: [] });
  const reply = (key: string, workedMs?: number): TranscriptTurnGroup => ({
    kind: 'assistant',
    key,
    blocks: [],
    ...(workedMs === undefined ? {} : { workedMs, endedAt: 15 }),
  });
  // Block ids restart every reply, so both replies' groups carry the same key.
  const groups = [user('u1'), reply('turn-1', 2), user('u2'), reply('turn-1')];
  // u2 started at 20 and paused 3 on an approval before it streamed again.
  const replyStart = (prompt: TranscriptTurnGroup) => (prompt.key === 'u2' ? 23 : undefined);
  assertEquals(replyKey(groups, 1), 'u1:reply');
  assertEquals(replyKey(groups, 3), 'u2:reply');
  assertEquals(assistantTurnTiming({ groups, index: 1, streaming: true, replyStart }), {
    key: 'u1:reply',
    live: false,
    workedMs: 2,
    endedAt: 15,
  });
  assertEquals(assistantTurnTiming({ groups, index: 3, streaming: true, replyStart }), {
    key: 'u2:reply',
    live: true,
    startedAt: 23,
  });
  // Stopped without a stamp (a host that doesn't stamp, a failed run): untimed.
  assertEquals(assistantTurnTiming({ groups, index: 3, streaming: false, replyStart }), {
    key: 'u2:reply',
    live: false,
  });
  // The stamp needs no span: it survives a remount or a reload of saved blocks.
  assertEquals(
    assistantTurnTiming({ groups, index: 1, streaming: false, replyStart: () => undefined }),
    {
      key: 'u1:reply',
      live: false,
      workedMs: 2,
      endedAt: 15,
    },
  );
  assertEquals(
    assistantTurnTiming({ groups: [reply('a0')], index: 0, streaming: false, replyStart }),
    {
      key: 'a0',
      live: false,
    },
  );
  assertEquals(pendingPromptOf(groups), undefined);
  assertEquals(pendingPromptOf(groups.slice(0, 3))?.key, 'u2');
});

Deno.test('composerActionState gates the primary button on payload, phase, and recording', () => {
  const iface = interfaceFromProfile(
    defineProfile({
      id: 'react.composer.actions',
      type: 'text',
      identity: { handle: 'composer_bot', system: 'You reply.' },
      ...geminiModels('gemini35FlashLite'),
      tools: { allow: [] },
      inputs: { text: true, ...CHAT_MEDIA_LIMITS },
    }),
    defaultKernelScope.tools,
  );
  if (iface.type !== 'text') throw new Error('expected a text interface');
  assertEquals(iface.allowSteering, true);
  const base = {
    iface,
    draftText: '',
    pendingFiles: [],
    pendingVoice: [],
    recording: false,
  } as const;
  const empty = composerActionState({ ...base, phase: 'idle' });
  assertEquals(empty.primary, 'none');
  assertEquals(empty.primaryDisabled, true);
  assertEquals(empty.menuActions, []);
  const drafted = composerActionState({ ...base, phase: 'idle', draftText: 'hi' });
  assertEquals(drafted.primaryDisabled, false);
  assertEquals(
    composerActionState({ ...base, phase: 'idle', draftText: 'hi', recording: true })
      .primaryDisabled,
    true,
  );
  const voiced = composerActionState({
    ...base,
    phase: 'idle',
    pendingVoice: [new File(['a'], 'v.webm')],
  });
  assertEquals(voiced.primaryDisabled, false);
  const filed = composerActionState({
    ...base,
    phase: 'idle',
    pendingFiles: [new File(['a'], 'a.txt', { type: 'text/plain' })],
  });
  assertEquals(filed.primaryDisabled, false);
  const streaming = composerActionState({ ...base, phase: 'streaming' });
  assertEquals(streaming.primary, 'stop');
  assertEquals(streaming.primaryDisabled, false);
  const steering = composerActionState({ ...base, phase: 'streaming', draftText: 'more' });
  assertEquals(steering.primary, 'queue');
  assertEquals(steering.menuActions, ['queue', 'steer', 'send_now', 'stash']);
});

Deno.test('source citations link only http(s) sources', () => {
  const web = (title: string, uri: string): Source => ({ type: 'web', title, uri });
  const citations = citationsFromBlock({
    kind: 'citation',
    id: 'c1',
    sources: [
      web('Docs', 'http://example.org/docs'),
      web('', 'https://www.example.com/a'),
      web('', 'data:text/html,<script>alert(1)</script>'),
      web('', 'javascript:alert(1)'),
      web('', 'httpx://example.com'),
    ],
  });
  assertEquals(
    citations.map((citation) => [citation.title, citation.href]),
    [
      ['Docs', 'http://example.org/docs'],
      ['example.com', 'https://www.example.com/a'],
      ['web', undefined],
      ['web', undefined],
      ['example.com', undefined],
    ],
  );
});

Deno.test("a source names its site for the host's icon, never the page", () => {
  const web = (title: string, uri: string): Source => ({ type: 'web', title, uri });
  const citations = citationsFromBlock({
    kind: 'citation',
    id: 'c1',
    sources: [
      web('Docs', 'https://docs.example.org/a/b?q=secret'),
      // Gemini grounding links through a redirect and names the site in the title.
      web('lisboa.pt', 'https://vertexaisearch.cloud.google.com/grounding-api-redirect/abc'),
      web(
        'Lisbon travel guide',
        'https://vertexaisearch.cloud.google.com/grounding-api-redirect/def',
      ),
      web('', 'javascript:alert(1)'),
    ],
  });
  assertEquals(
    citations.map((citation) => citation.site),
    ['docs.example.org', 'lisboa.pt', undefined, undefined],
  );
});

Deno.test('background jobs are the calls still running in the background, until their results land', () => {
  const tool = (callId: string, operationId: string, phase: 'background' | 'complete') => ({
    kind: 'tool' as const,
    tool: {
      name: 'render_video',
      callId,
      operationId,
      arguments: {},
      activity: `Rendering ${callId}`,
      state:
        phase === 'background'
          ? { phase, name: 'render_video', callId, at: 1, readBack: 'still running' }
          : { phase, name: 'render_video', callId, at: 2, output: {} },
    },
  });
  const blocks = [
    tool('a', 'op-a', 'background'),
    tool('b', 'op-b', 'background'),
    tool('c', 'op-c', 'complete'),
  ] as unknown as TranscriptBlock[];
  assertEquals(backgroundJobs(blocks), [
    { callId: 'a', label: 'Rendering a', tool: 'render_video' },
    { callId: 'b', label: 'Rendering b', tool: 'render_video' },
  ]);
  const landed = [
    ...blocks,
    { kind: 'late-results', text: '', operationIds: ['op-a'], inReply: false },
  ] as unknown as TranscriptBlock[];
  assertEquals(backgroundJobs(landed), [
    { callId: 'b', label: 'Rendering b', tool: 'render_video' },
  ]);
});

Deno.test('a tool row reads as its filled activity label, else the tool name in words', () => {
  const call = { name: 'save_to_collection', callId: 'c1', arguments: {} };
  assertEquals(toolCallLabel(call), 'Save to collection');
  const running = {
    ...call,
    activity: 'Saving Max to your collection',
    activityPast: 'Saved Max',
  };
  assertEquals(toolCallLabel(running), 'Saving Max to your collection');
  const complete = {
    ...running,
    state: { phase: 'complete' as const, name: call.name, callId: 'c1', at: 1, output: {} },
  };
  assertEquals(toolCallLabel(complete), 'Saved Max');
  assertEquals(toolCallLabel({ ...complete, activityPast: undefined }), 'Save to collection');
  const failed = {
    ...running,
    activityPast: "Couldn't save Max",
    state: {
      phase: 'error' as const,
      name: call.name,
      callId: 'c1',
      at: 1,
      failure: { code: 'upstream', kind: 'failed' as const, message: 'x' },
    },
  };
  assertEquals(toolCallLabel(failed), "Couldn't save Max");
  const cancelled = {
    ...running,
    state: { phase: 'cancel' as const, name: call.name, callId: 'c1', at: 1 },
  };
  // A stopped call never ended, so it keeps the words it ran with.
  assertEquals(toolCallLabel(cancelled), 'Saving Max to your collection');
  assertEquals(toolCallLabel({ ...cancelled, activity: undefined }), 'Save to collection');
});

Deno.test('applyLiveTurnEvent keeps the step that ended last, by when it ended', () => {
  const search = { name: 'search_shops', callId: 'c1', arguments: {} };
  const note = { name: 'write_note', callId: 'c2', arguments: {} };
  let state = applyLiveTurnEvent(emptyLiveCaptionState(), { type: 'tool', tool: search });
  assertEquals(state.lastFinished, null);
  state = applyLiveTurnEvent(state, { type: 'tool', tool: note });
  state = applyLiveTurnEvent(state, {
    type: 'tool',
    tool: { ...note, phase: 'complete', at: 2, output: {}, activityPast: 'Wrote a note' },
  });
  assertEquals(state.lastFinished, {
    callId: 'c2',
    name: 'write_note',
    activityPast: 'Wrote a note',
  });
  // The earlier call ends later, in the work that made it: it is the one that ended last.
  state = applyLiveTurnEvent(state, {
    type: 'tool',
    tool: {
      ...search,
      phase: 'error',
      at: 3,
      failure: { code: 'offline', kind: 'failed', message: 'offline' },
    },
  });
  assertEquals(state.lastFinished, { callId: 'c1', name: 'search_shops' });
  state = applyLiveTurnEvent(state, { type: 'tool', tool: { ...note, phase: 'cancel', at: 4 } });
  assertEquals(state.lastFinished, { callId: 'c2', name: 'write_note' });
  // A gate is no ending, and a new call's captions start with none.
  const gated = applyLiveTurnEvent(state, {
    type: 'tool',
    tool: { ...search, phase: 'gate', at: 5, gate: { kind: 'confirmation', tool: 'search_shops' } },
  });
  assertEquals(gated.lastFinished, state.lastFinished);
  assertEquals(emptyLiveCaptionState().lastFinished, null);
});

Deno.test("a live call's step line is the running step, else the held one as the chat words it", () => {
  const running = { name: 'search_web', activity: 'Searching the web' };
  const held = { callId: 'c1', name: 'write_note', activityPast: 'wrote a note' };
  assertEquals(liveStepLabel(t, 'calling_tool', running, held), 'Searching the web');
  assertEquals(liveStepLabel(t, 'listening', null, held, 'sentence'), 'Wrote a note');
  assertEquals(
    liveStepLabel(t, 'listening', null, { callId: 'c1', name: 'write_note' }),
    'Write note',
  );
  assertEquals(liveStepLabel(t, 'listening', null, null), null);
});

Deno.test('a named line folds its words and its work under the id the session sent', () => {
  const call = { callId: 'c1', name: 'weather', arguments: {} };
  let state = applyLiveTurnEvent(emptyLiveCaptionState(), {
    type: 'line',
    line: { id: 'msg.1', role: 'user' },
  });
  state = applyLiveTranscript(state, 'Weather', true, true);
  state = applyLiveTranscript(state, 'Weather in Lisbon?', true, false);
  state = applyLiveTurnEvent(state, { type: 'line', line: { id: 'msg.2', role: 'assistant' } });
  state = applyLiveTurnEvent(state, { type: 'tool', tool: call });
  state = applyLiveTranscript(state, 'Sunny.', false, false);
  // why: The keeper speaks over the reply; the reply's late words still go to its own line.
  state = applyLiveTurnEvent(state, { type: 'line', line: { id: 'msg.3', role: 'user' } });
  state = applyLiveTranscript(state, 'Thanks', true, false);
  state = applyLiveTranscript(state, ' And warm.', false, false);
  state = applyLiveTranscript(state, 'and', true, true);

  assertEquals(
    liveCaptionLines(state).map((line) => [
      line.id,
      line.role,
      line.blocks.map((block) =>
        block.kind === 'text' || block.kind === 'user-text' ? block.text : block.kind,
      ),
    ]),
    [
      ['msg.1', 'user', ['Weather in Lisbon?']],
      ['msg.2', 'agent', ['tool', 'Sunny. And warm.']],
      ['msg.3', 'user', ['Thanks', 'and']],
    ],
  );
});

Deno.test('without a line event the fold splits lines on a side switch, and names none', () => {
  let state = applyLiveTranscript(emptyLiveCaptionState(), 'Hi', true, false);
  state = applyLiveTranscript(state, 'Hello.', false, false);
  state = applyLiveTranscript(state, 'Typed', true, false, { forceNew: true });
  assertEquals(
    state.turns.map((turn) => [turn.role, turn.line.kind]),
    [
      ['user', 'unnamed'],
      ['agent', 'unnamed'],
      ['user', 'unnamed'],
    ],
  );
  assertEquals(liveCaptionLines(state), []);
});
