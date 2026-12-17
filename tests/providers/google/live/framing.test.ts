import { assertEquals, assertExists, assertThrows } from '@std/assert';
import { TheoremError } from '../../../../src/guardrails/error.ts';
import type { ToolLive } from '../../../../src/kernel/tools/live.ts';
import {
  formatToolFailureForModel,
  formatToolResult,
} from '../../../../src/kernel/tools/model-text.ts';
import type { ModelRequest } from '../../../../src/kernel/types.ts';
import {
  buildGeminiLiveClientContent,
  buildGeminiLiveRealtimeInput,
  buildGeminiLiveSetupMessage,
  buildGeminiLiveToolResponses,
  buildGeminiLiveToolResult,
  buildGeminiLiveWebSocketUrl,
  extractLiveUsageTokens,
  foldGeminiLiveServerMessage,
  type LiveFold,
  newLiveFold,
  parseGeminiLiveMessage,
  parseGoAwayTimeLeftMs,
  wireFunctionDeclaration,
} from '../../../../src/providers/google/live/framing.ts';
import { eventAt, rawCallsOf, toolEventsOf } from '../../../fixtures/events.ts';

/** One server message on a fresh connection. */
function foldMessage(message: Record<string, unknown>, fold: LiveFold = newLiveFold()) {
  return foldGeminiLiveServerMessage(message, fold);
}

Deno.test('buildGeminiLiveWebSocketUrl encodes api key parameter', () => {
  const url = buildGeminiLiveWebSocketUrl('test-key-123');
  assertEquals(url.includes('key=test-key-123'), true);
  assertEquals(url.startsWith('wss://generativelanguage.googleapis.com/ws/'), true);
});

Deno.test('buildGeminiLiveSetupMessage constructs standard setup frame', () => {
  const req: ModelRequest = {
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    temperature: 0.7,
    maxOutputTokens: 2048,
    system: 'You are a helpful live assistant.',
    builtins: [],
    thinking: 'low',
    input: [],
    structured: null,
    image: null,
    live: {
      voice: 'Puck',
      vad: {
        activityHandling: 'START_OF_ACTIVITY_INTERRUPTS',
        startSensitivity: 'START_SENSITIVITY_HIGH',
        endSensitivity: 'END_SENSITIVITY_LOW',
        prefixPaddingMs: 300,
        silenceDurationMs: 1200,
      },
      sessionResumption: true,
      contextCompression: { triggerTokens: 100_000, slidingWindow: { targetTokens: 40_000 } },
      transcription: {
        input: true,
        output: true,
      },
    },
  };

  const setupMsg = buildGeminiLiveSetupMessage(req) as {
    setup: {
      model: string;
      generationConfig: Record<string, unknown>;
      systemInstruction: { parts: Array<{ text: string }> };
      realtimeInputConfig: Record<string, unknown>;
      sessionResumption: Record<string, unknown>;
      contextWindowCompression: Record<string, unknown>;
      inputAudioTranscription: Record<string, unknown>;
      outputAudioTranscription: Record<string, unknown>;
    };
  };

  assertEquals(setupMsg.setup.model, 'models/gemini-3.1-flash-live-preview');
  assertEquals(
    setupMsg.setup.systemInstruction.parts[0]?.text,
    'You are a helpful live assistant.',
  );
  assertEquals(
    (
      setupMsg.setup.generationConfig.speechConfig as {
        voiceConfig: { prebuiltVoiceConfig: { voiceName: string } };
      }
    ).voiceConfig.prebuiltVoiceConfig.voiceName,
    'Puck',
  );
  assertEquals(
    (setupMsg.setup.generationConfig.thinkingConfig as { thinkingLevel: string }).thinkingLevel,
    'low',
  );
  assertExists(setupMsg.setup.sessionResumption);
  assertEquals(setupMsg.setup.contextWindowCompression, {
    triggerTokens: 100_000,
    slidingWindow: { targetTokens: 40_000 },
  });
  assertExists(setupMsg.setup.realtimeInputConfig);
  assertExists(setupMsg.setup.inputAudioTranscription);
  assertExists(setupMsg.setup.outputAudioTranscription);
  // Empty sessions must not gate on clientContent history — that stalls realtime.
  assertEquals((setupMsg.setup as { historyConfig?: unknown }).historyConfig, undefined);
});

Deno.test('buildGeminiLiveSetupMessage omits VAD and compression when profile omits them', () => {
  const req: ModelRequest = {
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    temperature: 0.7,
    maxOutputTokens: 2048,
    system: 'You are a helpful live assistant.',
    builtins: [],
    thinking: 'low',
    input: [],
    structured: null,
    image: null,
    live: { voice: 'Puck' },
  };

  const setupMsg = buildGeminiLiveSetupMessage(req) as {
    setup: {
      realtimeInputConfig?: unknown;
      contextWindowCompression?: unknown;
    };
  };

  assertEquals(setupMsg.setup.realtimeInputConfig, undefined);
  assertEquals(setupMsg.setup.contextWindowCompression, undefined);
});

Deno.test('buildGeminiLiveSetupMessage sends summaries as includeThoughts, and no thinkingConfig when both are unset', () => {
  const thinkingConfig = (overrides: Partial<ModelRequest>) => {
    const req: ModelRequest = {
      model: 'gemini-3.1-flash-live-preview',
      apiId: 'gemini-3.1-flash-live-preview',
      temperature: 0.7,
      maxOutputTokens: 2048,
      system: 'You are a helpful live assistant.',
      builtins: [],
      thinking: undefined,
      input: [],
      structured: null,
      image: null,
      ...overrides,
    };
    const { setup } = buildGeminiLiveSetupMessage(req) as {
      setup: { generationConfig: Record<string, unknown> };
    };
    return setup.generationConfig.thinkingConfig;
  };

  assertEquals(thinkingConfig({}), undefined);
  assertEquals(thinkingConfig({ thinking: 'low' }), { thinkingLevel: 'low' });
  assertEquals(thinkingConfig({ summaries: 'auto' }), { includeThoughts: true });
  assertEquals(thinkingConfig({ thinking: 'high', summaries: 'none' }), {
    thinkingLevel: 'high',
    includeThoughts: false,
  });
});

Deno.test('buildGeminiLiveSetupMessage leaves an empty sliding window to Gemini defaults', () => {
  const req: ModelRequest = {
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    temperature: 0.7,
    maxOutputTokens: 2048,
    system: 'You are a helpful live assistant.',
    builtins: [],
    thinking: 'low',
    input: [],
    structured: null,
    image: null,
    live: { voice: 'Puck', contextCompression: { slidingWindow: {} } },
  };

  const setupMsg = buildGeminiLiveSetupMessage(req) as {
    setup: { contextWindowCompression?: unknown };
  };
  assertEquals(setupMsg.setup.contextWindowCompression, { slidingWindow: {} });
});

Deno.test('buildGeminiLiveSetupMessage seeds historyConfig only when history is present', () => {
  const req: ModelRequest = {
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    temperature: 0.7,
    maxOutputTokens: 2048,
    system: 'You are a helpful live assistant.',
    builtins: [],
    thinking: 'low',
    input: [],
    structured: null,
    image: null,
    history: [{ role: 'user', content: 'prior turn' }],
    live: { voice: 'Puck' },
  };

  const setupMsg = buildGeminiLiveSetupMessage(req) as {
    setup: { historyConfig?: { initialHistoryInClientContent?: boolean } };
  };
  assertEquals(setupMsg.setup.historyConfig?.initialHistoryInClientContent, true);
});

Deno.test('buildGeminiLiveSetupMessage leaves historyConfig out for gemini-live-1, which refuses it', () => {
  for (const apiId of ['gemini-live-1', 'models/gemini-live-1']) {
    const setupMsg = buildGeminiLiveSetupMessage({
      model: 'gemini-live-1',
      apiId,
      temperature: 0.7,
      maxOutputTokens: 2048,
      system: 'You are a helpful live assistant.',
      builtins: [],
      thinking: 'low',
      input: [],
      structured: null,
      image: null,
      history: [{ role: 'user', content: 'prior turn' }],
      context: ['what the call knows'],
      live: { voice: 'Puck' },
    }) as { setup: Record<string, unknown> };
    assertEquals('historyConfig' in setupMsg.setup, false, apiId);
  }
});

Deno.test('buildGeminiLiveSetupMessage declares builtins as their own tools and functions together', () => {
  const req: ModelRequest = {
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    system: '',
    maxOutputTokens: 100,
    temperature: 0,
    builtins: [{ id: 'googleSearch' }],
    input: [],
    structured: null,
    image: null,
    wireTools: [
      {
        type: 'function',
        name: 'getCurrentWeather',
        description: 'Get weather for location',
        parameters: { type: 'object', properties: { location: { type: 'string' } } },
      },
    ],
  };

  const setupMsg = buildGeminiLiveSetupMessage(req) as {
    setup: { tools: Array<Record<string, unknown>> };
  };
  // The setup shape every Live model accepted for search (probe 23/09/2026).
  assertEquals(setupMsg.setup.tools[0], { googleSearch: {} });
  const decls = setupMsg.setup.tools[1]?.functionDeclarations as Array<{ name: string }>;
  assertEquals(
    decls.map((d) => d.name),
    ['getCurrentWeather'],
  );
  assertEquals(setupMsg.setup.tools.length, 2);
});

Deno.test('buildGeminiLiveSetupMessage rejects a builtin Google does not run', () => {
  assertThrows(
    () =>
      buildGeminiLiveSetupMessage({
        model: 'gemini-3.1-flash-live-preview',
        apiId: 'gemini-3.1-flash-live-preview',
        system: '',
        maxOutputTokens: 100,
        temperature: 0,
        builtins: [{ id: 'webSearch' }],
        input: [],
        structured: null,
        image: null,
      }),
    TheoremError,
    "Builtin 'webSearch' is not a Google tool",
  );
});

Deno.test('buildGeminiLiveSetupMessage rejects args for a builtin, which Live cannot take', () => {
  assertThrows(
    () =>
      buildGeminiLiveSetupMessage({
        model: 'gemini-3.1-flash-live-preview',
        apiId: 'gemini-3.1-flash-live-preview',
        system: '',
        maxOutputTokens: 100,
        temperature: 0,
        builtins: [{ id: 'googleMaps', args: { location: { latitude: 1, longitude: 2 } } }],
        input: [],
        structured: null,
        image: null,
      }),
    TheoremError,
    "Builtin 'googleMaps' takes no args on Google Live",
  );
});

Deno.test('buildGeminiLiveClientContent seeds the opening context as one user turn after history', () => {
  assertEquals(
    buildGeminiLiveClientContent([{ role: 'assistant', content: 'Hi.' }], ['<a>', '<b>']),
    {
      clientContent: {
        turns: [
          { role: 'model', parts: [{ text: 'Hi.' }] },
          { role: 'user', parts: [{ text: '<a>' }, { text: '<b>' }] },
        ],
        turnComplete: true,
      },
    },
  );
  assertEquals(buildGeminiLiveClientContent([], []), null);
});

Deno.test("buildGeminiLiveClientContent seeds the host's context from history in its fence", () => {
  assertEquals(
    buildGeminiLiveClientContent([{ role: 'system', from: 'server', content: 'Earlier: Figgy.' }]),
    {
      clientContent: {
        turns: [
          {
            role: 'user',
            parts: [{ text: '<turn_context from="server">\nEarlier: Figgy.\n</turn_context>' }],
          },
        ],
        turnComplete: true,
      },
    },
  );
});

Deno.test('buildGeminiLiveSetupMessage waits for the seed when only context opens the call', () => {
  const setupMsg = buildGeminiLiveSetupMessage({
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    system: 's',
    builtins: [],
    input: [],
    structured: null,
    image: null,
    context: ['<turn_context from="server">\nx\n</turn_context>'],
  } as ModelRequest) as { setup: { historyConfig?: unknown } };
  assertEquals(setupMsg.setup.historyConfig, { initialHistoryInClientContent: true });
});

Deno.test('buildGeminiLiveClientContent formats conversation history', () => {
  const content = buildGeminiLiveClientContent([
    { role: 'user', content: 'Hello there' },
    { role: 'assistant', content: 'General Kenobi!' },
  ]) as {
    clientContent: {
      turns: Array<{ role: string; parts: Array<{ text: string }> }>;
      turnComplete: boolean;
    };
  };

  assertEquals(content.clientContent.turnComplete, true);
  assertEquals(content.clientContent.turns.length, 2);
  assertEquals(content.clientContent.turns[0]?.role, 'user');
  assertEquals(content.clientContent.turns[0]?.parts[0]?.text, 'Hello there');
  assertEquals(content.clientContent.turns[1]?.role, 'model');
  assertEquals(content.clientContent.turns[1]?.parts[0]?.text, 'General Kenobi!');
});

Deno.test('buildGeminiLiveClientContent sends history content first, then parts', () => {
  assertEquals(
    buildGeminiLiveClientContent([
      {
        role: 'user',
        content: 'What is on this leaf?',
        parts: [{ type: 'image', mimeType: 'image/png', data: 'iVBORw0=' }],
      },
    ]),
    {
      clientContent: {
        turns: [
          {
            role: 'user',
            parts: [
              { text: 'What is on this leaf?' },
              { inlineData: { mimeType: 'image/png', data: 'iVBORw0=' } },
            ],
          },
        ],
        turnComplete: true,
      },
    },
  );
});

Deno.test('buildGeminiLiveClientContent replays tool calls and results as function parts, media as a user turn after', () => {
  assertEquals(
    buildGeminiLiveClientContent([
      { role: 'user', content: 'Where is order A1042?' },
      {
        role: 'assistant',
        content: 'Checking.',
        tool_calls: [
          {
            id: 'call_1',
            type: 'function',
            function: { name: 'lookup_order', arguments: '{"order_id":"A1042"}' },
          },
        ],
      },
      {
        role: 'tool',
        tool_call_id: 'call_1',
        name: 'lookup_order',
        content: '{"status":"shipped"}',
        parts: [{ type: 'image', mimeType: 'image/png', data: 'iVBORw0=' }],
      },
    ]),
    {
      clientContent: {
        turns: [
          { role: 'user', parts: [{ text: 'Where is order A1042?' }] },
          {
            role: 'model',
            parts: [
              { text: 'Checking.' },
              {
                functionCall: { id: 'call_1', name: 'lookup_order', args: { order_id: 'A1042' } },
              },
            ],
          },
          {
            role: 'user',
            parts: [
              {
                functionResponse: {
                  id: 'call_1',
                  name: 'lookup_order',
                  response: { result: '{"status":"shipped"}' },
                },
              },
            ],
          },
          { role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: 'iVBORw0=' } }] },
        ],
        turnComplete: true,
      },
    },
  );
});

Deno.test('buildGeminiLiveClientContent sends only the tool fields history carries', () => {
  assertEquals(buildGeminiLiveClientContent([{ role: 'tool', content: 'done' }]), {
    clientContent: {
      turns: [{ role: 'user', parts: [{ functionResponse: { response: { result: 'done' } } }] }],
      turnComplete: true,
    },
  });
});

Deno.test('buildGeminiLiveClientContent rejects malformed tool-call history arguments', () => {
  assertThrows(
    () =>
      buildGeminiLiveClientContent([
        {
          role: 'assistant',
          tool_calls: [
            {
              id: 'call_1',
              type: 'function',
              function: { name: 'lookup_order', arguments: '{"a"' },
            },
          ],
        },
      ]),
    TheoremError,
  );
});

Deno.test('buildGeminiLiveRealtimeInput serializes audio, video, and text parts', () => {
  const textMsg = buildGeminiLiveRealtimeInput({ type: 'text', text: 'Live prompt' }) as {
    realtimeInput: { text: string };
  };
  assertEquals(textMsg.realtimeInput.text, 'Live prompt');

  const audioMsg = buildGeminiLiveRealtimeInput({
    type: 'audio',
    mimeType: 'audio/pcm;rate=16000',
    data: 'AQIDBA==',
  }) as { realtimeInput: { audio: { mimeType: string; data: string } } };
  assertEquals(audioMsg.realtimeInput.audio.mimeType, 'audio/pcm;rate=16000');
  assertEquals(audioMsg.realtimeInput.audio.data, 'AQIDBA==');

  const videoMsg = buildGeminiLiveRealtimeInput({
    type: 'video',
    mimeType: 'image/jpeg',
    data: 'dGVzdA==',
  }) as { realtimeInput: { video: { mimeType: string; data: string } } };
  assertEquals(videoMsg.realtimeInput.video.mimeType, 'image/jpeg');
  assertEquals(videoMsg.realtimeInput.video.data, 'dGVzdA==');
});

Deno.test('buildGeminiLiveRealtimeInput creates text input payload', () => {
  assertEquals(buildGeminiLiveRealtimeInput({ type: 'text', text: 'hello' }), {
    realtimeInput: { text: 'hello' },
  });
});

Deno.test('buildGeminiLiveRealtimeInput sends the mime it is given', () => {
  // 'audio/pcm' with no rate is accepted on every Live model (probe 23/09/2026).
  assertEquals(
    buildGeminiLiveRealtimeInput({ type: 'audio', mimeType: 'audio/pcm', data: 'AQ==' }),
    {
      realtimeInput: { audio: { mimeType: 'audio/pcm', data: 'AQ==' } },
    },
  );
});

Deno.test('buildGeminiLiveToolResult formats a function response, alone when it holds no media', () => {
  const frames = buildGeminiLiveToolResult('call_123', 'get_weather', {
    temp: 72,
    condition: 'Sunny',
  });
  assertEquals(frames.length, 1);
  const resp = frames[0] as {
    toolResponse: {
      functionResponses: Array<{ id: string; name: string; response: { result: unknown } }>;
    };
  };
  const firstFn = resp.toolResponse.functionResponses[0];
  assertEquals(firstFn?.id, 'call_123');
  assertEquals(firstFn?.name, 'get_weather');
  assertEquals((firstFn?.response?.result as { temp: number } | undefined)?.temp, 72);
});

Deno.test('buildGeminiLiveToolResult maps tool errors to response.error', () => {
  const resp = buildGeminiLiveToolResult('call_404', 'navigate', {
    error: 'Element not found',
  })[0] as {
    toolResponse: {
      functionResponses: Array<{ response: { error: string } }>;
    };
  };
  assertEquals(resp.toolResponse.functionResponses[0]?.response?.error, 'Element not found');
});

Deno.test('buildGeminiLiveToolResponses batches multiple function responses', () => {
  const resp = buildGeminiLiveToolResponses([
    { id: 'a', name: 'one', output: { ok: true } },
    { id: 'b', name: 'two', output: { error: 'nope' } },
  ]) as {
    toolResponse: {
      functionResponses: Array<{ id: string; name: string; response: Record<string, unknown> }>;
    };
  };
  assertEquals(resp.toolResponse.functionResponses.length, 2);
  assertEquals(resp.toolResponse.functionResponses[0]?.id, 'a');
  assertEquals(resp.toolResponse.functionResponses[1]?.response?.error, 'nope');
});

Deno.test('scheduling goes at the top of its own function response, and none sends none', () => {
  const resp = buildGeminiLiveToolResponses([
    { id: 'a', name: 'one', output: { ok: true }, scheduling: 'SILENT' },
    { id: 'b', name: 'two', output: { ok: true } },
    { id: 'c', name: 'three', output: { error: 'nope' }, scheduling: 'WHEN_IDLE' },
    { id: 'd', name: 'four', output: 'done', scheduling: 'INTERRUPT' },
  ]) as { toolResponse: { functionResponses: Array<Record<string, unknown>> } };
  assertEquals(resp.toolResponse.functionResponses, [
    { id: 'a', name: 'one', response: { result: { ok: true } }, scheduling: 'SILENT' },
    { id: 'b', name: 'two', response: { result: { ok: true } } },
    { id: 'c', name: 'three', response: { error: 'nope' }, scheduling: 'WHEN_IDLE' },
    { id: 'd', name: 'four', response: { result: 'done' }, scheduling: 'INTERRUPT' },
  ]);
});

Deno.test('a result with media keeps its scheduling on the function response, not the media turn', () => {
  const frames = buildGeminiLiveToolResult(
    'call_7',
    'look',
    'Here is the screen.',
    [{ type: 'image', mimeType: 'image/png', data: 'iVBORw0KGgo=' }],
    'SILENT',
  );
  assertEquals(
    frames.map((frame) => Object.keys(frame)),
    [['toolResponse'], ['clientContent']],
  );
  const [response] = (frames[0] as { toolResponse: { functionResponses: unknown[] } }).toolResponse
    .functionResponses as Array<Record<string, unknown>>;
  assertEquals(response?.scheduling, 'SILENT');
  assertEquals(Object.keys((frames[1] as { clientContent: object }).clientContent), [
    'turns',
    'turnComplete',
  ]);
});

Deno.test("wireFunctionDeclaration sends the tool's behavior, NON_BLOCKING when unset, and no live field", () => {
  const declare = (live?: ToolLive) =>
    wireFunctionDeclaration({
      type: 'function',
      name: 'lookup',
      description: 'Look something up',
      parameters: { type: 'object', properties: {} },
      ...(live ? { live } : {}),
    });
  assertEquals(
    [
      declare(),
      declare({ behavior: 'NON_BLOCKING', scheduling: 'SILENT' }),
      declare({ behavior: 'BLOCKING' }),
    ].map((decl) => decl.behavior),
    ['NON_BLOCKING', 'NON_BLOCKING', 'BLOCKING'],
  );
  assertEquals(Object.keys(declare({ behavior: 'BLOCKING' })).sort(), [
    'behavior',
    'description',
    'name',
    'parametersJsonSchema',
  ]);
});

Deno.test('foldGeminiLiveServerMessage handles model audio, text, transcriptions, and interruption', () => {
  const textEvts = foldMessage({
    serverContent: {
      modelTurn: {
        parts: [
          { thought: true, text: 'Thinking about the answer' },
          { text: 'Here is the answer' },
        ],
      },
    },
  });
  assertEquals(textEvts, [
    { type: 'thought', text: 'Thinking about the answer' },
    { type: 'text', text: 'Here is the answer' },
  ]);

  const interruptedEvts = foldMessage({
    serverContent: {
      interrupted: true,
    },
  });
  assertEquals(interruptedEvts, [
    { type: 'done', interrupted: true, stop: { kind: 'interrupted' } },
  ]);

  // 4 bytes of PCM (2 samples: 0, 0)
  const pcmBase64 = btoa(String.fromCharCode(0, 0, 0, 0));
  const audioEvts = foldMessage({
    serverContent: {
      modelTurn: {
        parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: pcmBase64 } }],
      },
    },
  });
  assertEquals(audioEvts.length, 1);
  const audio = eventAt(audioEvts, 0, 'media')?.media;
  assertEquals(audio?.mimeType, 'audio/wav');
  const wav = new DataView(Uint8Array.from(atob(audio?.data ?? ''), (c) => c.charCodeAt(0)).buffer);
  assertEquals(wav.getUint32(24, true), 24000);

  // A mime without a stated rate is not wrapped at a guessed one.
  const unstated = foldMessage({
    serverContent: {
      modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm', data: pcmBase64 } }] },
    },
  });
  assertEquals(unstated, [{ type: 'media', media: { mimeType: 'audio/pcm', data: pcmBase64 } }]);

  const resumeEvts = foldMessage({
    sessionResumptionUpdate: {
      newHandle: 'handle_xyz_987',
      resumable: true,
    },
  });
  assertEquals(resumeEvts, [
    {
      type: 'evidence',
      sessionResumptionHandle: 'handle_xyz_987',
      evidence: {
        provider: 'google',
        kind: 'session_resumption',
        resumable: true,
        raw: { newHandle: 'handle_xyz_987', resumable: true },
      },
    },
  ]);
});

Deno.test('foldGeminiLiveServerMessage folds output and interim transcriptions mid-turn', () => {
  const outputOnly = foldMessage({
    serverContent: {
      outputTranscription: { text: 'spoken by model' },
    },
  });
  assertEquals(outputOnly, [
    {
      type: 'evidence',
      text: 'spoken by model',
      evidence: { provider: 'google', kind: 'output_transcription' },
    },
  ]);

  const both = foldMessage({
    serverContent: {
      inputTranscription: { text: 'user hello' },
      outputTranscription: { text: 'agent hello' },
    },
  });
  assertEquals(both, [
    {
      type: 'evidence',
      text: 'user hello',
      evidence: { provider: 'google', kind: 'input_transcription' },
    },
    {
      type: 'evidence',
      text: 'agent hello',
      evidence: { provider: 'google', kind: 'output_transcription' },
    },
  ]);

  const interim = foldMessage({
    serverContent: {
      interimInputTranscription: { text: 'hel' },
    },
  });
  assertEquals(interim, [
    {
      type: 'evidence',
      text: 'hel',
      evidence: { provider: 'google', kind: 'input_transcription', interim: true },
    },
  ]);
});

Deno.test('foldGeminiLiveServerMessage folds goAway, tool cancel, waitingForInput, generationComplete', () => {
  const goAway = foldMessage({
    goAway: { timeLeft: '10s' },
  });
  assertEquals(goAway, [
    { type: 'session', session: { kind: 'closing_soon', timeLeftMs: 10_000 } },
  ]);

  const fold = newLiveFold();
  foldMessage(
    {
      toolCall: {
        functionCalls: [
          { id: 'call_1', name: 'get_room_humidity', args: {} },
          { id: 'call_2', name: 'get_light_level', args: {} },
        ],
      },
    },
    fold,
  );
  // The wire shape (probe 23/09/2026): ids only.
  const cancel = foldMessage({ toolCallCancellation: { ids: ['call_1', 'call_2'] } }, fold);
  assertEquals(
    toolEventsOf(cancel, 'cancel').map(({ at: _at, ...cancelled }) => cancelled),
    [
      { phase: 'cancel', name: 'get_room_humidity', callId: 'call_1' },
      { phase: 'cancel', name: 'get_light_level', callId: 'call_2' },
    ],
  );
  assertEquals(cancel.length, 2);

  const waiting = foldMessage({
    serverContent: { waitingForInput: true },
  });
  assertEquals(waiting, [{ type: 'session', session: { kind: 'waiting_for_input' } }]);

  const genDone = foldMessage({
    serverContent: { generationComplete: true },
  });
  assertEquals(genDone, [{ type: 'done', stop: { kind: 'generation_complete' } }]);
});

Deno.test('foldGeminiLiveServerMessage emits resumable false without a new handle', () => {
  const evts = foldMessage({
    sessionResumptionUpdate: { resumable: false },
  });
  assertEquals(evts, [
    {
      type: 'evidence',
      evidence: {
        provider: 'google',
        kind: 'session_resumption',
        resumable: false,
        raw: { resumable: false },
      },
    },
  ]);
});

Deno.test('parseGoAwayTimeLeftMs reads a protobuf Duration string', () => {
  assertEquals(parseGoAwayTimeLeftMs('10s'), 10_000);
  assertEquals(parseGoAwayTimeLeftMs('1.5s'), 1_500);
  assertEquals(parseGoAwayTimeLeftMs('0s'), 0);
  assertEquals(parseGoAwayTimeLeftMs(10), undefined);
  assertEquals(parseGoAwayTimeLeftMs('10'), undefined);
  assertEquals(parseGoAwayTimeLeftMs(''), undefined);
  assertEquals(parseGoAwayTimeLeftMs(undefined), undefined);
});

Deno.test('parseGeminiLiveMessage distinguishes empty from malformed', () => {
  assertEquals(parseGeminiLiveMessage('{"setupComplete": true}'), {
    ok: true,
    value: { setupComplete: true },
  });
  assertEquals(parseGeminiLiveMessage(''), { ok: false, reason: 'empty' });
  assertEquals(parseGeminiLiveMessage('   '), { ok: false, reason: 'empty' });
  assertEquals(parseGeminiLiveMessage('invalid json'), { ok: false, reason: 'malformed' });
  assertEquals(parseGeminiLiveMessage('[]'), { ok: false, reason: 'malformed' });
  assertEquals(parseGeminiLiveMessage('null'), { ok: false, reason: 'malformed' });
});

// Counts are a live gemini-3.1-flash-live-preview response (22/09/2026).
Deno.test('extractLiveUsageTokens adds thoughts to output and total, as text', () => {
  assertEquals(extractLiveUsageTokens({}), undefined);
  assertEquals(
    extractLiveUsageTokens({
      promptTokenCount: 155,
      responseTokenCount: 67,
      totalTokenCount: 222,
      thoughtsTokenCount: 95,
    }),
    {
      input: 155,
      output: 162,
      thinking: 95,
      total: 317,
      byModality: { output: { text: 95 } },
    },
  );
  assertEquals(
    extractLiveUsageTokens({
      promptTokenCount: 10,
      responseTokenCount: 40,
      thoughtsTokenCount: 30,
      responseTokensDetails: [{ modality: 'AUDIO', tokenCount: 40 }],
    })?.byModality?.output,
    { audio: 40, text: 30 },
  );
});

Deno.test('extractLiveUsageTokens keeps per-modality details as reported, lower-cased', () => {
  // Recorded shape (23/09/2026): details list only some prompt tokens.
  assertEquals(
    extractLiveUsageTokens({
      promptTokenCount: 200,
      responseTokenCount: 300,
      totalTokenCount: 500,
      promptTokensDetails: [{ modality: 'TEXT', tokenCount: 150 }],
      responseTokensDetails: [{ modality: 'AUDIO', tokenCount: 300 }],
    }),
    {
      input: 200,
      output: 300,
      total: 500,
      byModality: { input: { text: 150 }, output: { audio: 300 } },
    },
  );
});

Deno.test('extractLiveUsageTokens adds tool-use prompt tokens to input and keeps cache share', () => {
  assertEquals(
    extractLiveUsageTokens({
      promptTokenCount: 100,
      responseTokenCount: 10,
      toolUsePromptTokenCount: 40,
      cachedContentTokenCount: 60,
    }),
    { input: 140, output: 10, toolUse: 40, cached: 60, total: 150 },
  );
});

Deno.test('extractLiveUsageTokens keeps the cached share by modality from cacheTokensDetails', () => {
  assertEquals(
    extractLiveUsageTokens({
      promptTokenCount: 1000,
      responseTokenCount: 50,
      cachedContentTokenCount: 600,
      promptTokensDetails: [
        { modality: 'TEXT', tokenCount: 700 },
        { modality: 'AUDIO', tokenCount: 300 },
      ],
      cacheTokensDetails: [
        { modality: 'TEXT', tokenCount: 400 },
        { modality: 'AUDIO', tokenCount: 200 },
      ],
    })?.byModality,
    { input: { text: 700, audio: 300 }, cached: { text: 400, audio: 200 } },
  );
});

Deno.test('extractLiveUsageTokens adds the tool-use prompt shares to input by modality', () => {
  assertEquals(
    extractLiveUsageTokens({
      promptTokenCount: 100,
      responseTokenCount: 10,
      toolUsePromptTokenCount: 40,
      promptTokensDetails: [{ modality: 'TEXT', tokenCount: 100 }],
      toolUsePromptTokensDetails: [
        { modality: 'TEXT', tokenCount: 30 },
        { modality: 'IMAGE', tokenCount: 10 },
      ],
    })?.byModality?.input,
    { text: 130, image: 10 },
  );
});

Deno.test('wireFunctionDeclaration sends the JSON Schema as parametersJsonSchema, const as a one-value enum', () => {
  const wired = wireFunctionDeclaration({
    type: 'function',
    name: 'think_deeply',
    description: 'Think harder',
    parameters: {
      type: 'object',
      properties: {
        question: { type: 'string' },
        mode: { type: ['string', 'null'] },
        part: { type: 'string', const: 'display_name' },
      },
      required: ['question'],
    },
  });
  assertEquals(wired.name, 'think_deeply');
  assertEquals(wired.parametersJsonSchema, {
    type: 'object',
    properties: {
      question: { type: 'string' },
      mode: { type: ['string', 'null'] },
      part: { type: 'string', enum: ['display_name'] },
    },
    required: ['question'],
  });
});

Deno.test('foldGeminiLiveServerMessage emits malformed_arguments on bad tool JSON', () => {
  const events = foldMessage({
    toolCall: {
      functionCalls: [{ id: 'call_bad', name: 'search', args: '{not-json' }],
    },
  });
  const [call] = rawCallsOf(events);
  assertEquals(typeof call?.stepId, 'string');
  assertEquals(rawCallsOf(events), [
    {
      name: 'search',
      callId: 'call_bad',
      arguments: {},
      stepId: call?.stepId,
      stepCallCount: 1,
    },
  ]);
  const failure = {
    code: 'malformed_arguments',
    kind: 'bad_response',
    message: 'malformed tool arguments JSON',
    details: { raw: '{not-json' },
  } as const;
  assertEquals(
    toolEventsOf(events, 'error').map(({ at: _at, ...failed }) => failed),
    [
      {
        phase: 'error',
        name: 'search',
        callId: 'call_bad',
        failure,
        readBack: formatToolResult(formatToolFailureForModel(failure)),
        activityPast: "Couldn't complete search",
      },
    ],
  );
  assertEquals(events.length, 2);
});

Deno.test('foldGeminiLiveServerMessage handles tool calls and usage tokens', () => {
  const events = foldMessage({
    toolCall: {
      functionCalls: [{ id: 'call_1', name: 'search', args: '{"q": "deno"}' }],
    },
    usageMetadata: {
      promptTokenCount: 12,
      responseTokenCount: 8,
      totalTokenCount: 20,
    },
  });
  const [call] = rawCallsOf(events);
  assertEquals(events, [
    {
      type: 'tool',
      tool: {
        name: 'search',
        callId: 'call_1',
        arguments: { q: 'deno' },
        stepId: call?.stepId,
        stepCallCount: 1,
      },
    },
    { type: 'tokens', tokens: { input: 12, output: 8, total: 20 } },
  ]);
});

Deno.test('foldGeminiLiveServerMessage gives the calls of one toolCall message one stepId and their count', () => {
  const fold = newLiveFold();
  const first = rawCallsOf(
    foldMessage(
      {
        toolCall: {
          functionCalls: [
            { id: 'call_a', name: 'search', args: '{}' },
            { id: 'call_b', name: 'lookup', args: '{}' },
          ],
        },
      },
      fold,
    ),
  );
  const later = rawCallsOf(
    foldMessage(
      { toolCall: { functionCalls: [{ id: 'call_c', name: 'search', args: '{}' }] } },
      fold,
    ),
  );
  assertEquals(typeof first[0]?.stepId, 'string');
  assertEquals(first[1]?.stepId, first[0]?.stepId);
  assertEquals(later[0]?.stepId === first[0]?.stepId, false);
  assertEquals(
    [...first, ...later].map((call) => call.stepCallCount),
    [2, 2, 1],
  );
});

Deno.test('Live client-content history and realtime input reject media references', () => {
  assertThrows(
    () =>
      buildGeminiLiveClientContent([
        {
          role: 'user',
          parts: [{ type: 'image', mimeType: 'image/png', uri: 'files/img1' }],
        },
      ]),
    TheoremError,
    'media references are not supported on geminiLive',
  );
  assertThrows(
    () => buildGeminiLiveRealtimeInput({ type: 'video', mimeType: 'video/mp4', uri: 'files/v1' }),
    TheoremError,
    'media references are not supported on geminiLive',
  );
});

Deno.test('wireLiveTools declares a live function with no live behavior NON_BLOCKING', () => {
  const req: ModelRequest = {
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    system: '',
    maxOutputTokens: 100,
    temperature: 0,
    builtins: [],
    input: [],
    structured: null,
    image: null,
    wireTools: [
      {
        type: 'function',
        name: 'lookup',
        description: 'Look something up',
        parameters: { type: 'object', properties: {} },
      },
    ],
  };
  const setupMsg = buildGeminiLiveSetupMessage(req) as {
    setup: { tools: Array<{ functionDeclarations: Array<Record<string, unknown>> }> };
  };
  const decls = setupMsg.setup.tools[0]?.functionDeclarations ?? [];
  assertEquals(decls.length, 1);
  assertEquals(decls[0]?.behavior, 'NON_BLOCKING');
});

Deno.test('foldGeminiLiveServerMessage folds interactionStatus and turnComplete into session events', () => {
  const working = foldMessage({
    serverContent: { turnComplete: true, interactionStatus: 'IN_PROGRESS' },
  });
  assertEquals(
    working.map((ev) => (ev.type === 'session' ? ev.session?.kind : ev.type)),
    ['turn_complete', 'working'],
  );

  const idle = foldMessage({ serverContent: { interactionStatus: 'IDLE' } });
  assertEquals(idle, [{ type: 'session', session: { kind: 'idle' } }]);

  assertEquals(foldMessage({ serverContent: { interactionStatus: 'BOGUS' } }), []);
  assertEquals(foldMessage({ interactionStatus: 'IDLE' }), []);
  assertEquals(foldMessage({}), []);
});

Deno.test('foldGeminiLiveServerMessage emits grounding from serverContent.groundingMetadata', () => {
  // Shape recorded from gemini-3.1-flash-live-preview with googleSearch (23/09/2026).
  const groundingMetadata = {
    groundingChunks: [
      { web: { uri: 'https://grounding.example/redirect/a', title: 'rhs.org.uk' } },
    ],
    searchEntryPoint: { renderedContent: '<div class="chip">chelsea</div>' },
    webSearchQueries: ['chelsea best in show'],
  };
  const events = foldMessage({ serverContent: { groundingMetadata } });
  assertEquals(events, [
    {
      type: 'grounding',
      grounding: {
        metadata: groundingMetadata,
        chunks: groundingMetadata.groundingChunks,
        searchHtml: '<div class="chip">chelsea</div>',
      },
    },
    {
      type: 'citation',
      sources: [{ type: 'web', uri: 'https://grounding.example/redirect/a', title: 'rhs.org.uk' }],
    },
  ]);
  assertEquals(foldMessage({ serverContent: { grounding_metadata: groundingMetadata } }), []);
});

Deno.test('a Live cancel for a call the connection never issued is an error', () => {
  const events = foldMessage({ toolCallCancellation: { ids: ['call_9'] } });
  assertEquals(events, [
    {
      type: 'error',
      errorKind: 'bad_response',
      errorInternal: 'Live cancelled a tool call it never issued: call_9',
    },
  ]);
});

Deno.test('foldGeminiLiveServerMessage folds voiceActivity as evidence', () => {
  // gemini-3.1-flash-live-preview (probe 23/09/2026).
  const voiceActivity = { type: 'ACTIVITY_START', audioOffset: '0.360s' };
  assertEquals(foldMessage({ serverContent: {}, voiceActivity }), [
    {
      type: 'evidence',
      evidence: { provider: 'google', kind: 'voice_activity', raw: voiceActivity },
    },
  ]);
});

Deno.test('foldGeminiLiveServerMessage folds a codeExecutionResult part as evidence', () => {
  // gemini-2.5-flash-native-audio reports a URL fetch this way (probe 23/09/2026).
  const result = { outcome: 'OUTCOME_OK', output: 'Browsing the web.' };
  assertEquals(
    foldMessage({ serverContent: { modelTurn: { parts: [{ codeExecutionResult: result }] } } }),
    [
      {
        type: 'evidence',
        evidence: {
          provider: 'google',
          kind: 'code_execution_result',
          result: 'Browsing the web.',
          isError: false,
          raw: result,
        },
      },
    ],
  );
  const failed = foldMessage({
    serverContent: {
      modelTurn: { parts: [{ codeExecutionResult: { outcome: 'OUTCOME_FAILED' } }] },
    },
  });
  assertEquals(failed, [
    {
      type: 'evidence',
      evidence: {
        provider: 'google',
        kind: 'code_execution_result',
        isError: true,
        raw: { outcome: 'OUTCOME_FAILED' },
      },
    },
  ]);
});

Deno.test('buildGeminiLiveSetupMessage sends the thinking level it is given', () => {
  const req: ModelRequest = {
    model: 'gemini-3.1-flash-live-preview',
    apiId: 'gemini-3.1-flash-live-preview',
    temperature: 0.7,
    maxOutputTokens: 2048,
    system: '',
    builtins: [],
    thinking: 'xhigh',
    input: [],
    structured: null,
    image: null,
    live: {},
  };
  const { setup } = buildGeminiLiveSetupMessage(req) as {
    setup: { generationConfig: Record<string, unknown> };
  };
  assertEquals(setup.generationConfig.thinkingConfig, { thinkingLevel: 'xhigh' });
});

Deno.test('live tool results send their inline media as a user turn after the response', () => {
  assertEquals(
    buildGeminiLiveToolResult('media-call', 'inspect', 'Approved image', [
      { type: 'text', text: 'Beside it' },
      { type: 'image', mimeType: 'image/png', data: 'AQ==' },
    ]),
    [
      {
        toolResponse: {
          functionResponses: [
            { id: 'media-call', name: 'inspect', response: { result: 'Approved image' } },
          ],
        },
      },
      {
        clientContent: {
          turns: [
            { role: 'user', parts: [{ inlineData: { mimeType: 'image/png', data: 'AQ==' } }] },
          ],
          turnComplete: true,
        },
      },
    ],
  );
});
