/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';

const win = new Window({ url: 'http://localhost/' });
for (const key of [
  'window',
  'document',
  'navigator',
  'Node',
  'Element',
  'HTMLElement',
  'HTMLDivElement',
  'Text',
  'Range',
  'Selection',
  'MutationObserver',
  'getComputedStyle',
  'requestAnimationFrame',
  'cancelAnimationFrame',
  'ResizeObserver',
  'NodeFilter',
  'DocumentFragment',
  'Event',
  'KeyboardEvent',
  'InputEvent',
]) {
  const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
  const bound = /^(get|request|cancel)/.test(key)
    ? (value as (...args: unknown[]) => unknown).bind(win)
    : value;
  Object.defineProperty(globalThis, key, { value: bound, configurable: true, writable: true });
}
Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { createRoot } = await load(`${react}/react-dom/client.js`);
const { ChatComposerBar } = await load('../../react/src/ui/ChatComposerBar.tsx');
const { act, createElement: h } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const iface = {
  identity: { handle: 'helper' },
  inputs: { text: true, files: { accept: ['image/*'] } },
};

/** The row composer with a problem, and the parts of it the test reads. */
async function row(extra: Record<string, unknown>) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(() =>
    root.render(
      h(ChatComposerBar, {
        iface,
        layout: 'row',
        pendingFiles: [],
        pendingVoice: [],
        pendingMessages: [],
        issues: [],
        failure: null,
        isStreaming: false,
        draftText: '',
        onDraftTextChange: () => {},
        onPendingFilesChange: () => {},
        onPendingVoiceChange: () => {},
        onSubmit: () => {},
        ...extra,
      }),
    ),
  );
  const status = () => host.querySelector<HTMLElement>('.theorem-composer-status');
  return {
    host,
    status,
    /** The class of each part of the row, top to bottom. */
    order: () =>
      [...(host.querySelector('.theorem-composer-row')?.children ?? [])].map((part) =>
        ['tray', 'status', 'surface'].find(
          (name) =>
            part.matches(`.theorem-composer-${name}`) ||
            part.querySelector(`:scope > div > .theorem-composer-${name}`),
        ),
      ),
    close: async () => {
      await act(() => root.unmount());
      host.remove();
    },
  };
}

const ISSUE = { code: 'too_many_files', params: { maxFiles: 1 } };

Deno.test('a warning sits on a card above the surface, in the surface fill, with no warning colour', async () => {
  const drawn = await row({ issues: [ISSUE] });
  const card = drawn.status();
  assert(card);
  assertEquals(card.dataset.status, 'warning');
  assertEquals(card.getAttribute('role'), 'status');
  assert(
    card.style.background.startsWith(
      'var(--theorem-composer-status-fill, var(--theorem-composer-fill,',
    ),
  );
  assertEquals(drawn.order().filter(Boolean), ['status', 'surface']);
  await drawn.close();
});

Deno.test('the problem sits under the tray, so the tray and the field stay where they are', async () => {
  const file = new File(['x'], 'leaf.png', { type: 'image/png' });
  const drawn = await row({ issues: [ISSUE], pendingFiles: [file] });
  assertEquals(drawn.order().filter(Boolean), ['tray', 'status', 'surface']);
  await drawn.close();
});

Deno.test('a failure is an error the page is alerted to, and the warnings wait behind it', async () => {
  const drawn = await row({ issues: [ISSUE], failure: { error: 'The reply could not start.' } });
  const card = drawn.status();
  assertEquals(card?.dataset.status, 'error');
  assertEquals(card?.getAttribute('role'), 'alert');
  assertEquals(card?.textContent, 'The reply could not start.');
  await drawn.close();
});

Deno.test("the host's problem takes the card's place, above the surface", async () => {
  const renderStatus = (status: { message?: string }) =>
    h('p', { 'data-host-status': '' }, status.message);
  const drawn = await row({ failure: { error: 'No.' }, renderStatus });
  assertEquals(drawn.status(), null);
  const parts = [...(drawn.host.querySelector('.theorem-composer-row')?.children ?? [])];
  const mine = parts.findIndex((part) => part.matches('[data-host-status]'));
  const surface = parts.findIndex((part) => part.classList.contains('theorem-composer-surface'));
  assert(mine >= 0 && mine < surface);
  await drawn.close();
});

Deno.test("the host's hold is the status, and its draft can't be sent", async () => {
  const sent: string[] = [];
  const drawn = await row({
    held: { message: 'No messages left today.' },
    phase: 'idle',
    draftText: 'One more question',
    onSubmit: () => sent.push('sent'),
  });
  const card = drawn.status();
  assertEquals(card?.dataset.status, 'warning');
  assertEquals(card?.textContent, 'No messages left today.');
  const send = drawn.host.querySelector<HTMLButtonElement>('button[aria-label="Send"]');
  assert(send);
  assert(send.disabled || send.getAttribute('aria-disabled') === 'true');
  await act(() => send.click());
  assertEquals(sent, []);
  await drawn.close();
});

Deno.test('a send tried while held is told to the host once, in both layouts, and the button stays disabled', async () => {
  for (const layout of ['row', 'stacked']) {
    const heard: string[] = [];
    const held = {
      layout,
      held: { message: 'No messages left today.' },
      phase: 'idle',
      onSubmit: () => heard.push('sent'),
      onHeldSubmit: () => heard.push('held'),
    };
    const drawn = await row({ ...held, draftText: 'One more question' });
    const send = drawn.host.querySelector<HTMLButtonElement>('button[aria-label="Send"]');
    const field = drawn.host.querySelector<HTMLElement>('[contenteditable="true"]');
    assert(send && field);
    const enter = (on: HTMLElement) =>
      act(() => {
        on.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
        );
      });
    await act(() => send.click());
    assertEquals(heard, ['held']);
    await enter(send);
    assertEquals(heard, ['held', 'held']);
    await enter(field);
    assertEquals(heard, ['held', 'held', 'held']);
    assertEquals(send.getAttribute('aria-disabled'), 'true');
    await drawn.close();

    const empty = await row(held);
    const emptyField = empty.host.querySelector<HTMLElement>('[contenteditable="true"]');
    assert(emptyField);
    await enter(emptyField);
    assertEquals(heard.length, 3, 'nothing to send');
    await empty.close();
  }
});

Deno.test('a failure shows ahead of the hold', async () => {
  const drawn = await row({ held: { message: 'Held.' }, failure: { error: 'No.' } });
  assertEquals(drawn.status()?.textContent, 'No.');
  await drawn.close();
});

Deno.test("the host's notice is the status, and its draft still sends", async () => {
  const sent: string[] = [];
  const drawn = await row({
    notice: { type: 'warning', message: 'Two messages left today.' },
    phase: 'idle',
    draftText: 'One more question',
    onSubmit: () => sent.push('sent'),
  });
  const card = drawn.status();
  assertEquals(card?.dataset.status, 'warning');
  assertEquals(card?.textContent, 'Two messages left today.');
  const send = drawn.host.querySelector<HTMLButtonElement>('button[aria-label="Send"]');
  assert(send);
  assert(!send.disabled && send.getAttribute('aria-disabled') !== 'true');
  await act(() => send.click());
  assertEquals(sent, ['sent']);
  await drawn.close();
});

Deno.test("a failure and a hold show ahead of the host's notice, and it shows ahead of refused files", async () => {
  const notice = { type: 'warning', message: 'Notice.' };
  const failed = await row({ notice, held: { message: 'Held.' }, failure: { error: 'No.' } });
  assertEquals(failed.status()?.textContent, 'No.');
  await failed.close();
  const held = await row({ notice, held: { message: 'Held.' } });
  assertEquals(held.status()?.textContent, 'Held.');
  await held.close();
  const refused = await row({ notice, issues: [ISSUE] });
  assertEquals(refused.status()?.textContent, 'Notice.');
  await refused.close();
});

Deno.test("the host's notice shows ahead of a voice note the composer could not take", async () => {
  const file = new File(['x'], 'leaf.png', { type: 'image/png' });
  const voiceIface = {
    ...iface,
    inputs: { ...iface.inputs, maxFiles: 1, voice: { accept: ['audio/webm'] } },
  };
  const refusedVoice = async (extra: Record<string, unknown>) => {
    const drawn = await row({ iface: voiceIface, pendingFiles: [file], ...extra });
    const record = drawn.host.querySelector<HTMLButtonElement>('button[aria-label="Record voice"]');
    assert(record);
    await act(() => record.click());
    return drawn;
  };
  const alone = await refusedVoice({});
  assertEquals(alone.status()?.dataset.status, 'warning');
  assert(alone.status()?.textContent);
  await alone.close();
  const noticed = await refusedVoice({ notice: { type: 'warning', message: 'Notice.' } });
  assertEquals(noticed.status()?.textContent, 'Notice.');
  await noticed.close();
});

Deno.test("the host's notice reaches its own status in both layouts", async () => {
  for (const layout of ['row', 'stacked']) {
    const drawnStatus: unknown[] = [];
    const renderStatus = (status: { message?: string }) => {
      drawnStatus.push(status);
      return h('p', { 'data-host-status': '' }, status.message);
    };
    const notice = { type: 'error', message: 'Your plan ends today.' };
    const drawn = await row({ layout, notice, renderStatus });
    assertEquals(drawn.host.querySelector('[data-host-status]')?.textContent, notice.message);
    assertEquals(drawnStatus.at(-1), notice);
    await drawn.close();
  }
});

const TAKES_FILES = {
  ...iface,
  inputs: {
    text: true,
    maxFiles: 1,
    attachments: { accept: ['image/*'], acceptAttr: 'image/*', anotherDevice: false },
    voice: { accept: ['audio/webm'] },
  },
};

/** The composer under a status of the host's own, which holds a button while it can be dismissed. */
async function dismissible(extra: Record<string, unknown>) {
  const renderStatus = (status: { message?: string }, dismiss?: () => void) =>
    h(
      'p',
      { 'data-host-status': '' },
      status.message,
      dismiss && h('button', { type: 'button', 'data-dismiss': '', onClick: dismiss }),
    );
  const drawn = await row({ iface: TAKES_FILES, renderStatus, ...extra });
  const shown = () => drawn.host.querySelector('[data-host-status]')?.textContent ?? null;
  const button = () => drawn.host.querySelector<HTMLButtonElement>('[data-dismiss]');
  return {
    shown,
    button,
    dismiss: async () => {
      const x = button();
      assert(x);
      await act(() => x.click());
    },
    attach: async (file: File) => {
      const input = drawn.host.querySelector<HTMLInputElement>('input[type="file"]');
      assert(input);
      Object.defineProperty(input, 'files', { value: [file], configurable: true });
      await act(() => {
        input.dispatchEvent(new Event('change', { bubbles: true }));
      });
    },
    record: async () => {
      const mic = drawn.host.querySelector<HTMLButtonElement>('button[aria-label="Record voice"]');
      assert(mic);
      await act(() => mic.click());
    },
    close: drawn.close,
  };
}

const NOT_TAKEN = new File(['x'], 'notes.txt', { type: 'text/plain' });
const LEAF = new File(['x'], 'leaf.png', { type: 'image/png' });

Deno.test('dismiss clears a refused file in both layouts, and the same file refused again shows again', async () => {
  for (const layout of ['row', 'stacked']) {
    const drawn = await dismissible({ layout });
    await drawn.attach(NOT_TAKEN);
    const words = drawn.shown();
    assert(words);
    await drawn.dismiss();
    assertEquals(drawn.shown(), null);
    await drawn.attach(NOT_TAKEN);
    assertEquals(drawn.shown(), words);
    assert(drawn.button());
    await drawn.close();
  }
});

Deno.test('dismiss clears a voice note that failed, and the same failure shows again', async () => {
  const drawn = await dismissible({ pendingFiles: [LEAF] });
  await drawn.record();
  const words = drawn.shown();
  assert(words);
  await drawn.dismiss();
  assertEquals(drawn.shown(), null);
  await drawn.record();
  assertEquals(drawn.shown(), words);
  await drawn.close();
});

Deno.test('dismiss clears a refused file and a failed voice note together', async () => {
  const drawn = await dismissible({ pendingFiles: [LEAF] });
  await drawn.attach(NOT_TAKEN);
  const file = drawn.shown();
  await drawn.record();
  assert(file && drawn.shown() !== file);
  await drawn.dismiss();
  assertEquals(drawn.shown(), null);
  await drawn.close();
});

Deno.test("a failure, a hold, the host's notice and what a send refused have no dismiss", async () => {
  const others = [
    { failure: { error: 'No.' } },
    { held: { message: 'Held.' } },
    { notice: { type: 'warning', message: 'Notice.' } },
  ];
  for (const other of others) {
    // why: A refused file waits behind each, and its dismiss must not reach the one in front.
    const drawn = await dismissible(other);
    await drawn.attach(NOT_TAKEN);
    assert(drawn.shown());
    assertEquals(drawn.button(), null);
    await drawn.close();
  }
  const sent = await dismissible({ issues: [ISSUE] });
  assert(sent.shown());
  assertEquals(sent.button(), null);
  await sent.close();
});

Deno.test('under a hold whose words the person hid, a refused file and a failed voice note show, and dismiss', async () => {
  for (const layout of ['row', 'stacked']) {
    const held = { message: 'No messages left today.' };
    const drawn = await dismissible({ layout, held, hiddenHold: held, pendingFiles: [LEAF] });
    assertEquals(drawn.shown(), null);
    await drawn.attach(NOT_TAKEN);
    const file = drawn.shown();
    assert(file && file !== held.message);
    await drawn.dismiss();
    assertEquals(drawn.shown(), null);
    await drawn.record();
    const voice = drawn.shown();
    assert(voice && voice !== file && voice !== held.message);
    await drawn.dismiss();
    assertEquals(drawn.shown(), null);
    await drawn.close();
  }
});

Deno.test('a hidden hold still sends nothing, and a new hold with the same words shows them', async () => {
  const held = { message: 'No messages left today.' };
  const heard: string[] = [];
  const draft = {
    phase: 'idle',
    draftText: 'One more question',
    hiddenHold: held,
    onSubmit: () => heard.push('sent'),
    onHeldSubmit: () => heard.push('held'),
  };
  const hidden = await row({ ...draft, held });
  // why: Compared as values, a failure would print the whole document.
  assert(!hidden.status());
  const send = hidden.host.querySelector<HTMLButtonElement>('button[aria-label="Send"]');
  assertEquals(send?.getAttribute('aria-disabled'), 'true');
  await act(() => send?.click());
  assertEquals(heard, ['held']);
  await hidden.close();
  const again = await row({ ...draft, held: { ...held } });
  assertEquals(again.status()?.textContent, held.message);
  await again.close();
});

Deno.test("the host's notice shows under a hidden hold", async () => {
  const held = { message: 'Held.' };
  const drawn = await row({
    held,
    hiddenHold: held,
    notice: { type: 'warning', message: 'Notice.' },
  });
  assertEquals(drawn.status()?.textContent, 'Notice.');
  await drawn.close();
});

Deno.test("dismiss leaves what a send refused, which is the host's to clear", async () => {
  const drawn = await dismissible({ issues: [ISSUE] });
  const words = drawn.shown();
  await drawn.attach(NOT_TAKEN);
  assert(drawn.shown() !== words);
  await drawn.dismiss();
  assertEquals(drawn.shown(), words);
  assertEquals(drawn.button(), null);
  await drawn.close();
});

Deno.test('no problem draws no card', async () => {
  const drawn = await row({});
  assertEquals(drawn.status(), null);
  await drawn.close();
});

Deno.test("the working pill's end padding is a property the host sets, with Theorem's ring as the default", async () => {
  const drawn = await row({ phase: 'streaming', workingSince: Date.now(), onStop: () => {} });
  const pill = drawn.host.querySelector<HTMLElement>('[data-pill="working"]');
  assert(pill);
  assertEquals(
    pill.style.paddingInlineEnd,
    'var(--theorem-composer-pill-end-padding, calc((var(--theorem-composer-pill-height, var(--size-element-lg)) - var(--size-element-sm)) / 2))',
  );
  await drawn.close();
});

const CARE = { callId: 'c', label: 'Reading the care log', tool: 'read_care' };

Deno.test('the working pill says what the reply is doing, and a tool that runs comes first', async () => {
  const cases = [
    { extra: {}, doing: 'other', words: 'Working' },
    { extra: { thinking: true }, doing: 'thinking', words: 'Thinking' },
    { extra: { thinking: true, runningTools: [CARE] }, doing: 'tool', words: 'Working' },
  ];
  for (const { extra, doing, words } of cases) {
    const drawn = await row({ phase: 'streaming', onStop: () => {}, ...extra });
    const pill = drawn.host.querySelector<HTMLElement>('[data-pill="working"]');
    assertEquals(pill?.dataset.doing, doing);
    assertEquals(pill?.querySelector('.theorem-composer-pill-words')?.textContent, words);
    await drawn.close();
  }
});

Deno.test("the working pill gives the host's words the time, and each running tool with its label", async () => {
  const said: Record<string, unknown>[] = [];
  const drawn = await row({
    phase: 'streaming',
    workingSince: Date.now() - 65_000,
    runningTools: [
      CARE,
      { callId: 'd', label: 'Find plants', tool: 'find', unlabelledTool: 'find' },
    ],
    onStop: () => {},
    renderPillWords: (words: Record<string, unknown>) => {
      said.push(words);
      return h('b', null, 'drawn');
    },
  });
  const { elapsedMs, duration, ...rest } = said.at(-1) ?? {};
  assert(typeof elapsedMs === 'number' && elapsedMs >= 65_000);
  assertEquals(rest, {
    pill: 'working',
    doing: 'tool',
    tools: [CARE, { callId: 'd', label: 'Find plants', tool: 'find' }],
    words: `Working for ${duration}`,
  });
  const words = drawn.host.querySelector('.theorem-composer-pill-words');
  assertEquals(words?.textContent, 'drawn');
  await drawn.close();
});

Deno.test("the working pill's width and its space before stop are properties the host sets", async () => {
  const drawn = await row({ phase: 'streaming', workingSince: Date.now(), onStop: () => {} });
  const words = drawn.host.querySelector<HTMLElement>('.theorem-composer-pill-words');
  assertEquals(words?.style.inlineSize, 'var(--theorem-composer-pill-working-width, auto)');
  assertEquals(
    words?.style.marginInlineEnd,
    'var(--theorem-composer-pill-stop-gap, var(--spacing-2))',
  );
  await drawn.close();
});

Deno.test("a background call's pill names its tool, to the host's words and on the pill", async () => {
  const said: unknown[] = [];
  const renderPillWords = (words: unknown) => {
    said.push(words);
    return h('span', { 'data-host-words': '' }, 'drawn');
  };
  const drawn = await row({
    backgroundJobs: [{ callId: 'a', label: 'Working out an answer', tool: 'think_deeply' }],
    renderPillWords,
  });
  const pill = drawn.host.querySelector<HTMLElement>('[data-pill="background"]');
  assertEquals(pill?.dataset.tool, 'think_deeply');
  assert(pill?.querySelector('[data-host-words]'));
  assertEquals(said.at(-1), {
    pill: 'background',
    tool: 'think_deeply',
    words: 'Working out an answer',
  });
  await drawn.close();
});

for (const layout of ['row', 'stacked'] as const) {
  Deno.test(`the ${layout} composer shows what waits with no row above it to fold it`, async () => {
    const file = new File(['x'], 'leaf.png', { type: 'image/png' });
    const pendingMessages = [{ id: 'm1', kind: 'queue', draft: { text: 'And the roots?' } }];
    const drawn = await row({ layout, pendingFiles: [file], pendingMessages });
    const tray = drawn.host.querySelector<HTMLElement>(
      layout === 'row' ? '.theorem-composer-tray' : '.astryx-chat-composer-drawer',
    );
    assert(tray);
    assert(tray.textContent?.includes('And the roots?'));
    assert(tray.querySelector('img'));
    assertEquals(tray.querySelector('[aria-expanded]:not([aria-haspopup])'), null);
    await drawn.close();
  });
}

/** The line under the composer, and the box the composer and it share. */
function footnoteOf(host: HTMLElement) {
  const line = host.querySelector<HTMLElement>('.theorem-composer-footnote');
  return { line, stack: host.querySelector('.theorem-composer-row')?.parentElement ?? null };
}

Deno.test("the host's footnote sits under the composer, on one line of fixed height", async () => {
  const footnote = h('span', { 'data-host-note': '' }, 'Helper is AI and can make mistakes.');
  const drawn = await row({ footnote, issues: [ISSUE] });
  const { line, stack } = footnoteOf(drawn.host);
  assert(line);
  assert(line.querySelector('[data-host-note]'));
  assertEquals(stack?.lastElementChild, line);
  assertEquals(line.style.blockSize, 'var(--theorem-composer-footnote-height, var(--spacing-5))');
  assertEquals(line.style.whiteSpace, 'nowrap');
  await drawn.close();
});

Deno.test('no footnote draws no line, in the same box, so giving one never remounts the field', async () => {
  const drawn = await row({});
  const { line, stack } = footnoteOf(drawn.host);
  assertEquals(line, null);
  assertEquals(stack?.children.length, 1);
  await drawn.close();
});

Deno.test("a live call's composer takes the footnote too", async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const footnote = h('span', { 'data-host-note': '' }, 'note');
  await act(() =>
    root.render(
      h(ChatComposerBar, {
        handle: 'helper',
        isDisabled: false,
        draftText: '',
        onDraftTextChange: () => {},
        onSubmit: () => {},
        footnote,
      }),
    ),
  );
  assert(host.querySelector('.theorem-composer-footnote [data-host-note]'));
  await act(() => root.unmount());
  host.remove();
});

Deno.test('the working pill says each thing for a second before the next', async () => {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const draw = (extra: Record<string, unknown>) =>
    act(() =>
      root.render(
        h(ChatComposerBar, {
          iface,
          layout: 'row',
          pendingFiles: [],
          pendingVoice: [],
          pendingMessages: [],
          issues: [],
          failure: null,
          isStreaming: false,
          draftText: '',
          onDraftTextChange: () => {},
          onPendingFilesChange: () => {},
          onPendingVoiceChange: () => {},
          onSubmit: () => {},
          phase: 'streaming',
          onStop: () => {},
          ...extra,
        }),
      ),
    );
  const doing = () => host.querySelector<HTMLElement>('[data-pill="working"]')?.dataset.doing;
  const wait = (ms: number) => act(() => new Promise((done) => setTimeout(done, ms)));

  await draw({ thinking: true });
  await draw({ runningTools: [CARE] });
  assertEquals(doing(), 'thinking');
  await wait(500);
  // The call ends before the pill got to it, so the pill never says it.
  await draw({});
  assertEquals(doing(), 'thinking');
  await wait(600);
  assertEquals(doing(), 'other');
  await act(() => root.unmount());
  host.remove();
});
