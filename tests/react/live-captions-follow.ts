/// <reference lib="dom" />
import { emptyLiveCaptionState } from '../../web/src/client/live/live-captions.ts';
import { installChatDom, loadReact } from '../fixtures/react-page.ts';

/**
 * A live call's captions in a panel 100px high, whose words grow. Prints, as JSON, how far down the
 * panel stands after each step.
 */

installChatDom();
let height = 80;
const grown = new Set<() => void>();
Object.assign(globalThis, {
  ResizeObserver: class {
    own: () => void;
    constructor(told: (entries: unknown[]) => void) {
      this.own = () => told([]);
    }
    observe() {
      grown.add(this.own);
    }
    unobserve() {}
    disconnect() {
      grown.delete(this.own);
    }
  },
});
// why: happy-dom lays nothing out, so the test gives the panel its size.
Object.defineProperties(HTMLElement.prototype, {
  clientHeight: { configurable: true, get: () => 100 },
  scrollHeight: { configurable: true, get: () => height },
});
const { React, createRoot, source } = await loadReact();
const { LiveCaptionsPanel } = await source('ui/LiveCaptionsPanel.tsx');
const { act, createElement } = React;

const root = createRoot(document.body.appendChild(document.createElement('div')));
const captions = {
  ...emptyLiveCaptionState(),
  turns: [{ id: 'one', line: { kind: 'unnamed' }, role: 'agent', text: 'Water it on Monday.' }],
};
await act(() =>
  root.render(
    createElement(LiveCaptionsPanel, {
      handle: 'helper',
      captions,
      pastCalls: [],
      draftText: '',
      onDraftTextChange() {},
      onSubmit() {},
      isDisabled: false,
      showComposer: false,
    }),
  ),
);
const panel = document.querySelector<HTMLElement>('.theorem-panel-scroll');
if (!panel) throw new Error('the captions drew no scroller');

/** The words become `to` pixels high. */
async function grow(to: number): Promise<number> {
  height = to;
  await act(async () => {
    for (const tell of [...grown]) tell();
    await new Promise((done) => setTimeout(done, 1500));
  });
  return Math.round(panel?.scrollTop ?? -1);
}

const first = await grow(400);
const more = await grow(700);
await act(() => {
  panel.scrollTop = 200;
  panel.dispatchEvent(new Event('scroll'));
});
const reading = await grow(900);
console.log(JSON.stringify({ first, more, reading }));
Deno.exit(0);
