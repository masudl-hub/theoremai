/// <reference lib="dom" />
/** How each kind of value shows in the details of a trace span. */
import { assert, assertEquals } from '@std/assert';
import type { TraceEntry, TraceReadValue } from '../../react/src/client/trace-detail.ts';
import { installDom, loadReact } from '../fixtures/react-page.ts';

installDom();
const { React, createRoot, source } = await loadReact();
const { TraceEntryList } = await source('ui/TraceValues.tsx');
const { TheoremLabelsProvider } = await source('ui/labels-provider.tsx');
const { act, createElement } = React;

const entry = (label: string, value: TraceReadValue): TraceEntry => ({ key: label, label, value });

/** The list of `entries` on a page, read by `read`. */
async function listed<T>(entries: TraceEntry[], read: (host: HTMLElement) => T): Promise<T> {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(() =>
    root.render(
      createElement(TheoremLabelsProvider, null, createElement(TraceEntryList, { entries })),
    ),
  );
  try {
    return read(host);
  } finally {
    await act(() => root.unmount());
    host.remove();
  }
}

const SHOWN: [what: string, value: TraceReadValue, text: string][] = [
  ['an option by its label', { kind: 'option', label: 'Stopped', doc: 'It ended.' }, 'Stopped'],
  ['text as it is', { kind: 'text', text: 'gemini' }, 'gemini'],
  ['a flag that is on', { kind: 'flag', isOn: true }, 'Yes'],
  ['a flag that is off', { kind: 'flag', isOn: false }, 'No'],
  ['a count with its thousands apart', { kind: 'number', value: 1250, unit: 'none' }, '1,250'],
  ['a cost in dollars', { kind: 'number', value: 0.0125, unit: 'usd' }, '$0.0125'],
  ['a list as a sentence', { kind: 'list', items: ['a', 'b', 'c'] }, 'a, b, and c'],
];
for (const [what, value, text] of SHOWN) {
  Deno.test(`a trace value shows ${what}`, async () => {
    const shown = await listed([entry('Field', value)], (host) => host.textContent ?? '');
    assert(shown.includes('Field'), shown);
    assert(shown.includes(text), shown);
  });
}

Deno.test('a duration in a trace has a unit, and a time is a <time>', async () => {
  const duration = entry('Took', { kind: 'number', value: 2000, unit: 'duration' });
  const time = entry('Start', { kind: 'time', ms: 1_790_000_000_000 });
  const took = await listed([duration], (host) => host.textContent ?? '');
  assert(/2\s?s/.test(took), took);
  const at = await listed(
    [time],
    (host) => host.querySelector('time')?.getAttribute('datetime') ?? '',
  );
  assertEquals(Date.parse(at), 1_790_000_000_000);
});

Deno.test('groups of trace values show each group, the same one twice too', async () => {
  const group = [entry('Role', { kind: 'text', text: 'user' })];
  const value: TraceReadValue = { kind: 'groups', groups: [group, group] };
  const shown = await listed([entry('Messages', value)], (host) => host.textContent ?? '');
  assertEquals(shown.split('user').length - 1, 2);
});

Deno.test('long trace text shows when the reader asks for it, and hides again', async () => {
  const value: TraceReadValue = { kind: 'stored', code: 'the whole prompt', language: 'text' };
  const steps = await listed([entry('Prompt', value)], (host) => {
    const isShown = () => (host.textContent ?? '').includes('the whole prompt');
    const press = () => act(() => host.querySelector('button')?.click());
    const seen = [isShown()];
    press();
    seen.push(isShown());
    press();
    seen.push(isShown());
    return seen;
  });
  assertEquals(steps, [false, true, false]);
});

Deno.test('a list with no trace values draws nothing', async () => {
  assertEquals(await listed([], (host) => host.textContent), '');
});
