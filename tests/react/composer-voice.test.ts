/// <reference lib="dom" />
import { assert, assertEquals } from '@std/assert';
import { installDom, loadReact } from '../fixtures/react-page.ts';

installDom();
const { React, createRoot, source } = await loadReact();
const { ChatComposerBar } = await source('ui/ChatComposerBar.tsx');
const { act, createElement: h } = React;

const iface = {
  identity: { handle: 'helper' },
  inputs: { text: true, maxFiles: 5, voice: { accept: ['audio/webm'] } },
};

/** The browser's recorder, which happy-dom has none of: it hands over one chunk as it stops. */
class Recorder {
  static isTypeSupported = () => true;
  state = 'inactive';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['sound'], { type: 'audio/webm' }) });
    this.onstop?.();
  }
}
/** The microphone's meter, at one loud level. */
class Meter {
  state = 'running';
  createAnalyser = () => ({
    fftSize: 2048,
    disconnect: () => {},
    getByteTimeDomainData: (samples: Uint8Array) => samples.fill(255),
  });
  createMediaStreamSource = () => ({ connect: () => {}, disconnect: () => {} });
  close = () => Promise.resolve();
}
const stream = { getTracks: () => [{ stop: () => {} }] };
Object.assign(globalThis, { MediaRecorder: Recorder, AudioContext: Meter });
Object.defineProperty(globalThis.navigator, 'mediaDevices', {
  value: { getUserMedia: () => Promise.resolve(stream) },
});

type Level = { current: { input: number; output: number } };
type ComposerVoice =
  | { state: 'recording'; since: number; levelsRef: Level; onStop: () => void }
  | { state: 'waiting'; src: string; mimeType?: string; onRemove: () => void };

const NOTE = new File(['sound'], 'voice-note.webm', { type: 'audio/webm' });
const ASKED = {
  name: 'ask_user_question',
  callId: 'call-1',
  arguments: {},
  prompt: 'Your trip',
  card: { title: 'Your trip', questions: [{ id: 'who', kind: 'textarea', label: 'Who comes?' }] },
  allows: { agentDecides: true, somethingElse: true, skip: true },
};

/** The composer with the app's own recorder and waiting note, and what it was given to draw. */
async function composer(extra: Record<string, unknown> = {}) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const given: ComposerVoice[] = [];
  const staged: File[] = [];
  let removed = 0;
  const renderVoice = (voice: ComposerVoice) => {
    given.push(voice);
    return voice.state === 'recording'
      ? h('button', { type: 'button', onClick: voice.onStop }, 'My stop')
      : h('button', { type: 'button', onClick: voice.onRemove }, `My note ${voice.mimeType}`);
  };
  const render = (more: Record<string, unknown> = {}) =>
    act(() =>
      root.render(
        h(ChatComposerBar, {
          iface,
          layout: 'row',
          phase: 'idle',
          pendingFiles: [],
          pendingVoice: [],
          pendingMessages: [],
          issues: [],
          failure: null,
          draftText: 'Look at this',
          onDraftTextChange: () => {},
          onVoiceStaged: (file: File) => staged.push(file),
          onVoiceClear: () => removed++,
          onSubmit: () => {},
          renderVoice,
          ...extra,
          ...more,
        }),
      ),
    );
  await render();
  const button = (name: string) =>
    [...host.querySelectorAll<HTMLButtonElement>('button')].find(
      (one) => (one.getAttribute('aria-label') ?? one.textContent) === name,
    );
  const press = async (name: string) => {
    const pressed = button(name);
    assert(pressed, `no ${name} button`);
    await act(async () => {
      pressed.click();
      await Promise.resolve();
    });
  };
  return {
    host,
    render,
    button,
    press,
    given,
    staged,
    removed: () => removed,
    close: async () => {
      await act(() => root.unmount());
      host.remove();
    },
  };
}

Deno.test("the app's recorder takes the composer's place in both layouts, and its stop stages the note", async () => {
  for (const layout of ['row', 'stacked']) {
    const drawn = await composer({ layout });
    await drawn.press('Record voice');
    const voice = drawn.given.at(-1);
    assert(voice?.state === 'recording');
    assert(Math.abs(Date.now() - voice.since) < 5_000);
    assertEquals(document.activeElement, drawn.button('My stop'));
    assertEquals(drawn.button('Stop recording'), undefined);
    const field = drawn.host.querySelector('[contenteditable]');
    assert(field, "the draft's field stays");
    assert(field.closest('[inert]'), 'the draft waits under the recorder, out of reach');
    await drawn.press('My stop');
    assertEquals(drawn.staged.length, 1);
    assert(drawn.staged[0]?.type.startsWith('audio/webm'));
    assertEquals(drawn.button('My stop'), undefined);
    assertEquals(drawn.host.querySelector('[contenteditable]'), field);
    assertEquals(field.textContent, 'Look at this');
    assertEquals(field.closest('[inert]'), null);
    assertEquals(document.activeElement, drawn.button('Record voice'));
    await drawn.close();
  }
});

/** A page that can move: a theme with a duration, and each animation held until `finish`. */
function moving() {
  const held = new Set<{ onfinish: (() => void) | null; cancel: () => void }>();
  Object.assign(Element.prototype, {
    animate: () => {
      const animation = { onfinish: null, cancel: () => held.delete(animation) };
      held.add(animation);
      return animation;
    },
    getAnimations: () => [...held],
  });
  const theme = document.head.appendChild(document.createElement('style'));
  theme.textContent = '* { --duration-medium: 200ms }';
  return {
    finish: () =>
      act(() => {
        for (const animation of [...held]) {
          held.delete(animation);
          animation.onfinish?.();
        }
      }),
    [Symbol.dispose]: () => {
      Reflect.deleteProperty(Element.prototype, 'animate');
      Reflect.deleteProperty(Element.prototype, 'getAnimations');
      theme.remove();
    },
  };
}

Deno.test('a recorder on its way out is out of reach, and gone once it has eased away', async () => {
  using page = moving();
  const drawn = await composer();
  await drawn.press('Record voice');
  await page.finish();
  await drawn.press('My stop');
  assert(drawn.button('My stop')?.closest('[inert]'), 'its stop, pressed again, would record');
  assertEquals(document.activeElement, drawn.button('Record voice'));
  await page.finish();
  assertEquals(drawn.button('My stop'), undefined);
  await drawn.close();
});

Deno.test('recording again before the recorder has eased away brings it back', async () => {
  using page = moving();
  const drawn = await composer();
  await drawn.press('Record voice');
  await drawn.press('My stop');
  await drawn.press('Record voice');
  await page.finish();
  assertEquals(drawn.button('My stop')?.closest('[inert]'), null);
  assertEquals(document.activeElement, drawn.button('My stop'));
  await drawn.close();
});

Deno.test('the tray keeps its last note while it folds away', async () => {
  using page = moving();
  const drawn = await composer({ pendingVoice: [NOTE] });
  await drawn.render({ pendingVoice: [] });
  assert(drawn.button('My note audio/webm')?.closest('[inert]'));
  await page.finish();
  assertEquals(drawn.button('My note audio/webm'), undefined);
  await drawn.close();
});

Deno.test("the recorder reads the microphone's level each frame, and the composer is not drawn again", async () => {
  const drawn = await composer();
  await drawn.press('Record voice');
  const voice = drawn.given.at(-1);
  assert(voice?.state === 'recording');
  const draws = drawn.given.length;
  await act(() => new Promise((done) => setTimeout(done, 60)));
  assertEquals(voice.levelsRef.current, { input: 1, output: 0 });
  assertEquals(drawn.given.length, draws);
  await drawn.press('My stop');
  assertEquals(voice.levelsRef.current, { input: 0, output: 0 });
  await drawn.close();
});

Deno.test('a waiting note is drawn by the app in the tray, and its remove clears it', async () => {
  for (const layout of ['row', 'stacked']) {
    const drawn = await composer({ layout, pendingVoice: [NOTE] });
    const voice = drawn.given.at(-1);
    assert(voice?.state === 'waiting');
    assert(voice.src.startsWith('blob:'));
    assertEquals(drawn.host.querySelector('audio'), null);
    await drawn.press('My note audio/webm');
    assertEquals(drawn.removed(), 1);
    await drawn.close();
  }
});

Deno.test('a card asked during a recording waits, so the stop stays in reach', async () => {
  const drawn = await composer();
  await drawn.press('Record voice');
  await drawn.render({ ask: { asked: ASKED, onAnswer: () => {} } });
  assert(drawn.button('My stop'));
  assertEquals(drawn.host.querySelector('[data-ask-body]'), null);
  await drawn.press('My stop');
  assert(drawn.host.querySelector('[data-ask-body]'));
  await drawn.close();
});

Deno.test("without it, the record button turns to stop and a waiting note is Theorem's", async () => {
  const drawn = await composer({ renderVoice: undefined, pendingVoice: [NOTE] });
  assert(drawn.host.querySelector('audio'));
  await drawn.press('Record voice');
  assert(drawn.button('Stop recording'));
  assert(drawn.host.querySelector('[contenteditable]'));
  await drawn.press('Stop recording');
  assertEquals(drawn.staged.length, 1);
  await drawn.close();
});
