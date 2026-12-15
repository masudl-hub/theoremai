/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';
import type { UserPart } from '../../src/interface/mod.ts';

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
const { ChatComposerInput } = await load(`${react}/@astryxdesign/core/dist/Chat/index.js`);
const { ChatComposerBar } = await load('../../react/src/ui/ChatComposerBar.tsx');
const { refToken } = await load('../../react/src/ui/composer-refs.tsx');
const { act, createElement: h } = React.default ?? React;
// why: `deno coverage` loses files when deno.json sets a JSX runtime, so the .tsx under test
// transpiles to the classic one, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const REF = { type: 'ref', kind: 'document', id: 'doc-7' } as const;
const PARTS: UserPart[] = [{ type: 'text', text: 'Compare ' }, REF, { type: 'text', text: ' now' }];
const iface = { identity: { handle: 'helper' }, inputs: { text: true } };

type Props = Record<string, unknown>;
type Drawn = { props: Props };

/** The composer bar over a draft the test holds, as a chat controller does. */
async function bar(
  extra: Props = {},
  initial: { text: string; parts?: UserPart[] } = { text: '' },
) {
  const draft = { ...initial };
  const inputRef: {
    current: { insertToken(t: unknown): void; insertText(t: string): void } | null;
  } = { current: null };
  const sent: UserPart[][] = [];
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  const draw = () =>
    root.render(
      h(ChatComposerBar, {
        iface,
        layout: 'row',
        pendingFiles: [],
        pendingVoice: [],
        pendingMessages: [],
        issues: [],
        isStreaming: false,
        inputRef,
        draftText: draft.text,
        draftParts: draft.parts,
        onDraftTextChange: (text: string) => {
          draft.text = text;
          draft.parts = undefined;
          draw();
        },
        onDraftPartsChange: (parts: UserPart[] | undefined) => {
          draft.parts = parts;
          draw();
        },
        onPendingFilesChange: () => {},
        onPendingVoiceChange: () => {},
        // why: The chat empties the draft once the host has the message, as it does here at once.
        onSubmit: () => {
          sent.push(draft.parts ?? []);
          draft.text = '';
          draft.parts = undefined;
          draw();
        },
        ...extra,
      }),
    );
  await act(() => draw());
  return {
    draft,
    inputRef,
    chips: () => host.querySelectorAll('[data-astryx-token]').length,
    tokens: () => [...host.querySelectorAll('[data-astryx-token]')],
    words: () => host.querySelector('[contenteditable]')?.textContent,
    close: async () => {
      await act(() => root.unmount());
      host.remove();
    },
  };
}

/** An input that is today's, noting the props it was given. */
function slot() {
  const seen: Drawn[] = [];
  const Input = (props: Props) => {
    seen.push({ props });
    return h(ChatComposerInput, props);
  };
  return { Input, seen };
}

for (const layout of ['row', 'stacked']) {
  Deno.test(`the ${layout} composer draws the input it is given, with its triggers`, async () => {
    const { Input, seen } = slot();
    const triggers = [{ character: '@', searchSource: { search: () => [], bootstrap: () => [] } }];
    const drawn = await bar({ layout, inputComponent: Input, triggers });
    assert(seen.length > 0);
    assertEquals(seen.at(-1)?.props.triggers, triggers);
    await drawn.close();
  });
}

Deno.test('an inserted ref reaches the draft typed, between the words around it', async () => {
  const drawn = await bar();
  await act(() => {
    drawn.inputRef.current?.insertText('Compare ');
  });
  await act(() => {
    drawn.inputRef.current?.insertToken(refToken(REF));
  });
  assertEquals(drawn.chips(), 1);
  assertEquals(drawn.draft.parts?.slice(0, 2), [PARTS[0], REF]);
  await drawn.close();
});

for (const layout of ['row', 'stacked']) {
  Deno.test(`a saved draft drawn again in the ${layout} composer shows its chips`, async () => {
    const drawn = await bar({ layout }, { text: 'Compare doc-7 now', parts: PARTS });
    assertEquals(drawn.chips(), 1);
    assertEquals(drawn.draft.parts, PARTS);
    assertEquals(drawn.draft.text, 'Compare doc-7 now');
    await drawn.close();
  });
}

Deno.test('parts that no longer spell the words are not written over them', async () => {
  const drawn = await bar({}, { text: 'something else', parts: PARTS });
  assertEquals(drawn.chips(), 0);
  assertEquals(drawn.words(), 'something else');
  await drawn.close();
});

Deno.test("the live composer draws the input it is given, and keeps a ref's chip", async () => {
  const { Input, seen } = slot();
  const drawn = await bar(
    { isDisabled: false, iface: undefined, handle: 'helper', inputComponent: Input },
    { text: 'Compare doc-7 now', parts: PARTS },
  );
  assert(seen.length > 0);
  assertEquals(drawn.chips(), 1);
  await drawn.close();
});

/** Puts the caret in the middle of what a chip shows, as a click on it does. */
function caretInChip(chip: Element): void {
  let text: Node = chip;
  while (text.firstChild) text = text.firstChild;
  const range = document.createRange();
  range.setStart(text, 1);
  range.collapse(true);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

Deno.test('an insert with the caret in a chip lands after it, not inside it', async () => {
  const drawn = await bar();
  await act(() => {
    drawn.inputRef.current?.insertToken(refToken(REF));
  });
  const other = { type: 'ref', kind: 'document', id: 'doc-9' } as const;
  for (const insert of [
    () => drawn.inputRef.current?.insertToken(refToken(other)),
    () => drawn.inputRef.current?.insertText('here'),
  ]) {
    const [first] = drawn.tokens();
    await act(() => caretInChip(first));
    await act(() => {
      insert();
    });
    assertEquals(first.textContent, 'doc-7');
    assertEquals(first.querySelector('[data-astryx-token]'), null);
  }
  const [first, second] = drawn.tokens();
  assertEquals(second.parentNode, first.parentNode);
  assertEquals(
    drawn.draft.parts?.filter((part) => part.type === 'ref'),
    [REF, other],
  );
  await drawn.close();
});

const OTHER = { type: 'ref', kind: 'document', id: 'doc-9' } as const;

function field(): HTMLElement {
  return [...document.querySelectorAll<HTMLElement>('[contenteditable="true"]')].at(
    -1,
  ) as HTMLElement;
}

function select(from: Node, start: number, to: Node, end: number): void {
  const range = document.createRange();
  range.setStart(from, start);
  range.setEnd(to, end);
  const selection = document.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

const caretAt = (offset: number) => select(field(), offset, field(), offset);

function press(key: string): void {
  for (const type of ['keydown', 'keyup']) {
    field().dispatchEvent(new KeyboardEvent(type, { key, bubbles: true, cancelable: true }));
  }
}

function clipboard() {
  const data = new Map<string, string>();
  return {
    data,
    setData: (type: string, value: string) => data.set(type, value),
    getData: (type: string) => data.get(type) ?? '',
    files: [],
    types: [],
  };
}

function clip(type: string, clipboardData: ReturnType<typeof clipboard>): void {
  const event = new Event(type, { bubbles: true, cancelable: true });
  Object.defineProperty(event, 'clipboardData', { value: clipboardData });
  field().dispatchEvent(event);
}

async function compare(drawn: Awaited<ReturnType<typeof bar>>, ref: typeof REF | typeof OTHER) {
  await act(() => {
    drawn.inputRef.current?.insertText('Compare ');
  });
  await act(() => {
    drawn.inputRef.current?.insertToken(refToken(ref));
  });
}

const refsOf = (parts: UserPart[] | undefined) => parts?.filter((part) => part.type === 'ref');

for (const layout of ['row', 'stacked']) {
  Deno.test(`↑ recall in the ${layout} composer brings back the chips, ↓ the draft's`, async () => {
    const drawn = await bar({ layout });
    await compare(drawn, REF);
    await act(() => press('Enter'));
    assertEquals(drawn.chips(), 0);
    await act(() => {
      drawn.inputRef.current?.insertText('and ');
    });
    await act(() => {
      drawn.inputRef.current?.insertToken(refToken(OTHER));
    });
    await act(() => caretAt(0));
    await act(() => press('ArrowUp'));
    assertEquals(drawn.chips(), 1);
    assertEquals(refsOf(drawn.draft.parts), [REF]);
    await act(() => press('ArrowDown'));
    assertEquals(drawn.chips(), 1);
    assertEquals(refsOf(drawn.draft.parts), [OTHER]);
    await drawn.close();
  });

  Deno.test(`copy, cut and paste in the ${layout} composer keep the chips`, async () => {
    const drawn = await bar({ layout });
    await compare(drawn, REF);
    const data = clipboard();
    await act(() => select(field(), 0, field(), field().childNodes.length));
    await act(() => clip('copy', data));
    assertEquals(data.getData('text/plain').trim(), 'Compare doc-7');
    await act(() => caretAt(field().childNodes.length));
    await act(() => clip('paste', data));
    assertEquals(drawn.chips(), 2);
    assertEquals(refsOf(drawn.draft.parts), [REF, REF]);
    await act(() => select(field(), 0, field(), field().childNodes.length));
    await act(() => clip('cut', data));
    assertEquals(drawn.chips(), 0);
    assertEquals(drawn.draft.parts, undefined);
    await act(() => clip('paste', data));
    assertEquals(refsOf(drawn.draft.parts), [REF, REF]);
    await drawn.close();
  });
}

Deno.test('a paste from outside stays plain text, whatever it claims', async () => {
  const drawn = await bar();
  const data = clipboard();
  data.setData('text/plain', 'doc-7');
  data.setData('application/x-theorem-parts', 'a-key-no-copy-made');
  await act(() => clip('paste', data));
  assertEquals(drawn.chips(), 0);
  assertEquals(drawn.words(), 'doc-7');
  assertEquals(drawn.draft.parts, undefined);
  await drawn.close();
});

Deno.test('typing or pasting with the caret in a chip lands after it', async () => {
  const drawn = await bar();
  await act(() => {
    drawn.inputRef.current?.insertToken(refToken(REF));
  });
  const [chip] = drawn.tokens();
  await act(() => caretInChip(chip));
  await act(() => {
    field().dispatchEvent(
      new InputEvent('beforeinput', {
        inputType: 'insertText',
        data: 'x',
        bubbles: true,
        cancelable: true,
      }),
    );
  });
  const data = clipboard();
  data.setData('text/plain', 'pasted');
  await act(() => caretInChip(chip));
  await act(() => clip('paste', data));
  assertEquals(chip.textContent, 'doc-7');
  assert(drawn.words()?.includes('x'));
  assert(drawn.words()?.includes('pasted'));
  assertEquals(refsOf(drawn.draft.parts), [REF]);
  await act(() => caretInChip(chip));
  await act(() => press('a'));
  assert(!chip.contains(document.getSelection()?.anchorNode ?? null));
  await drawn.close();
});

Deno.test('↑ steps back through sent messages, each with its chips', async () => {
  const drawn = await bar();
  await compare(drawn, REF);
  await act(() => press('Enter'));
  await compare(drawn, OTHER);
  await act(() => press('Enter'));
  await act(() => caretAt(0));
  await act(() => press('ArrowUp'));
  assertEquals(refsOf(drawn.draft.parts), [OTHER]);
  await act(() => press('ArrowUp'));
  assertEquals(refsOf(drawn.draft.parts), [REF]);
  await drawn.close();
});

for (const [starts, ref] of [
  ['words', false],
  ['a ref', true],
] as const) {
  Deno.test(`a paste that starts with ${starts} replaces what is selected`, async () => {
    const drawn = await bar();
    if (ref) {
      await act(() => {
        drawn.inputRef.current?.insertToken(refToken(REF));
      });
    } else await compare(drawn, REF);
    const data = clipboard();
    const all = () => select(field(), 0, field(), field().childNodes.length);
    await act(all);
    await act(() => clip('copy', data));
    await act(all);
    await act(() => clip('paste', data));
    assertEquals(drawn.chips(), 1);
    assertEquals(refsOf(drawn.draft.parts), [REF]);
    assertEquals(drawn.words()?.trim(), ref ? 'doc-7' : 'Compare doc-7');
    await drawn.close();
  });
}

for (const layout of ['row', 'stacked']) {
  Deno.test(`the ${layout} composer draws its problem with the host's status, not Astryx's`, async () => {
    const seen: unknown[] = [];
    const renderStatus = (status: unknown) => {
      seen.push(status);
      return h('p', { 'data-host-status': '' }, 'Host status');
    };
    const failure = { error: 'Could not send', kind: 'network' };
    const drawn = await bar({ layout, failure, renderStatus });
    assertEquals(seen.at(-1), { type: 'error', message: 'Could not send' });
    assert(document.querySelector('[data-host-status]'));
    assertEquals(document.body.textContent?.split('Could not send').length, 1);
    await drawn.close();
  });

  Deno.test(`the ${layout} composer with no problem draws no host status`, async () => {
    let calls = 0;
    const drawn = await bar({ layout, failure: null, renderStatus: () => calls++ });
    assertEquals(calls, 0);
    await drawn.close();
  });
}

for (const layout of ['row', 'stacked']) {
  Deno.test(`Enter in the ${layout} composer sends, and leaves the field to the chat`, async () => {
    let sends = 0;
    const drawn = await bar(
      { layout, phase: 'idle', onSubmit: () => (sends += 1) },
      { text: 'My orchid has spots' },
    );
    await act(() => press('Enter'));
    assertEquals(sends, 1);
    // invariant: The chat empties the field once the host has the message; Enter never does.
    assertEquals(drawn.draft.text, 'My orchid has spots');
    assertEquals(drawn.words(), 'My orchid has spots');
    await drawn.close();
  });

  Deno.test(`Enter in the ${layout} composer while its message is on its way does nothing`, async () => {
    let sends = 0;
    const drawn = await bar(
      { layout, phase: 'streaming', awaitingSave: true, onSubmit: () => (sends += 1) },
      { text: 'My orchid has spots' },
    );
    assertEquals(field(), undefined, 'the field takes no edit');
    const locked = document.querySelector('[contenteditable]');
    assert(locked);
    await act(() => {
      locked.dispatchEvent(
        new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }),
      );
    });
    assertEquals(sends, 0);
    assertEquals(drawn.draft.text, 'My orchid has spots');
    await drawn.close();
  });
}

Deno.test('Enter never stops a reply: with nothing typed it does nothing', async () => {
  let stops = 0;
  const drawn = await bar({ phase: 'streaming', onStop: () => (stops += 1) });
  await act(() => press('Enter'));
  assertEquals(stops, 0);
  await drawn.close();
});
