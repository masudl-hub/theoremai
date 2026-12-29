/// <reference lib="dom" />
/**
 * What the React screens do as the SwiftUI ones do. Each of these was once done on one side only.
 */
import { assert, assertEquals } from '@std/assert';
import type { TraceRecord } from '../../mod.ts';
import { installChatDom, loadReact } from '../fixtures/react-page.ts';
import { stubRecord, stubSpan } from '../fixtures/trace-record.ts';

installChatDom();
/** Whether the page's pictures load. A test sets it. */
const pictures = { load: false };
Object.assign(globalThis, {
  Image: class {
    onload: (() => void) | null = null;
    onerror: (() => void) | null = null;
    naturalWidth = 200;
    naturalHeight = 100;
    set src(_: string) {
      queueMicrotask(() => (pictures.load ? this.onload : this.onerror)?.());
    }
  },
});
const { React, createRoot, source } = await loadReact();
const { RequestCard } = await source('ui/ConsoleFrame.tsx');
const { TraceFeedBody } = await source('ui/TraceInspector.tsx');
const { TheoremDecisionAnswers } = await source('ui/DecisionAnswers.tsx');
const { AuthChallengeCard } = await source('ui/ToolGateCard.tsx');
const { act, createElement } = React;

function page() {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  return {
    host,
    draw: (element: unknown) =>
      act(() => {
        root.render(element);
        return Promise.resolve();
      }),
    close: async () => {
      await act(() => root.unmount());
      host.remove();
    },
  };
}

Deno.test('Escape stops a running request, and does nothing to one that does not run', async () => {
  const { host, draw, close } = page();
  let stops = 0;
  const card = (onStop?: () => void) =>
    createElement(RequestCard, { title: 'Request', onRun: () => {}, onStop }, 'Fields');
  const pressEscape = () => {
    const press = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true });
    act(() => host.querySelector('h3')?.dispatchEvent(press));
  };
  await draw(card());
  pressEscape();
  assertEquals(stops, 0);
  await draw(card(() => (stops += 1)));
  pressEscape();
  assertEquals(stops, 1);
  await close();
});

function turn(id: string, asked: string): TraceRecord {
  return {
    ...stubRecord(),
    spans: [
      {
        ...stubSpan(),
        traceId: id.repeat(32),
        spanId: id.repeat(16),
        startTimeUnixNano: `${id}000000`,
        endTimeUnixNano: `${id}900000`,
        attributes: {
          'gen_ai.operation.name': 'invoke_agent',
          'gen_ai.agent.name': 'helper',
          'gen_ai.input.messages': [{ role: 'user', parts: [{ type: 'text', content: asked }] }],
        },
      },
    ],
  };
}

Deno.test("a trace's only turn stays open when a second turn comes", async () => {
  const { host, draw, close } = page();
  const trace = (...records: TraceRecord[]) =>
    createElement(TraceFeedBody, {
      traces: { records: () => records, subscribe: () => () => {} },
      isWide: false,
    });
  const isTurn = () => host.querySelector('[role="tree"], [data-trace-search], input') !== null;
  await draw(trace(turn('1', 'First')));
  assert(isTurn(), 'the only turn is open');
  await draw(trace(turn('1', 'First'), turn('2', 'Second')));
  assert(isTurn(), 'and it stays so');
  await close();
});

const BOX = { top: 0.1, bottom: 0.6, left: 0.2, right: 0.7 };

Deno.test('a box whose image does not load, or that has no area, shows in a plain frame', async () => {
  const drawn = async (load: boolean, box: typeof BOX) => {
    pictures.load = load;
    const { host, draw, close } = page();
    await draw(
      createElement(TheoremDecisionAnswers, {
        iface: {
          identity: { handle: 'jev' },
          contract: 'pantry.v1',
          inputs: { state: 'json' },
          questions: [{ id: 'Ginger', type: 'box', labels: [], image: 'photo' }],
        },
        result: { answers: { Ginger: { type: 'box', box, confidence: 0.9 } } },
        asked: { images: { photo: { mimeType: 'image/png', data: 'AAAA' } }, state: {} },
      }),
    );
    const frame = [...host.querySelectorAll<HTMLElement>('div[aria-hidden] > div')].find(
      ({ style }) => style.position === 'absolute' && style.left.endsWith('%'),
    );
    const found = { left: frame?.style.left, isCut: host.innerHTML.includes('data:image/png') };
    await close();
    return found;
  };
  assertEquals(await drawn(true, BOX), { left: undefined, isCut: true });
  assertEquals(await drawn(false, BOX), { left: '20%', isCut: false });
  assertEquals(await drawn(true, { ...BOX, right: BOX.left }), { left: '20%', isCut: false });
});

Deno.test('a sign-in in a call can be declined, and one in a page has no such button', async () => {
  const { host, draw, close } = page();
  let declined = 0;
  const card = (more: Record<string, unknown>) =>
    createElement(AuthChallengeCard, {
      gate: {
        tool: 'share_doc',
        kind: 'auth',
        authChallenge: { mode: 'oauth', vendor: 'acme', reason: 'missing' },
      },
      toolName: 'share_doc',
      onAuthenticated: () => {},
      ...more,
    });
  const notNow = () =>
    [...host.querySelectorAll('button')].find(({ textContent }) => textContent === 'Not now');
  await draw(card({}));
  assertEquals(notNow(), undefined);
  await draw(card({ onDecline: () => (declined += 1) }));
  await act(() => notNow()?.click());
  assertEquals(declined, 1);
  await close();
});
