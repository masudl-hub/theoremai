/// <reference lib="dom" />
import { liveTextInterface } from '../fixtures/live-text-profile.ts';
import { installDom, loadReact } from '../fixtures/react-page.ts';

/**
 * A call screen drawn by `LiveRunner` with a pin, in each way a host gives one. Prints, as JSON,
 * where each pin was drawn on the stage and what its function was given.
 */

const iface = liveTextInterface('live-runner-pin');

installDom();
// why: A browser has audio output, and a call opens it as it starts.
Object.assign(globalThis, {
  AudioContext: class {
    state = 'running';
    close() {
      return Promise.resolve();
    }
  },
});
const { React, createRoot, source } = await loadReact();
const { LiveRunner } = await source('ui/LiveRunner.tsx');
const { useLiveCall } = await source('components/live/use-live-call.ts');
const { act, createElement } = React;

type Call = { handle: string; startCall: (options: { video: boolean }) => void };
type Where = { drawn: boolean; afterWaveform: boolean; beforeControls: boolean; parts: number };

/** How many parts the stage's column holds: the waveform's box and the controls are two of them. */
function stageParts(wave: Element, control: Element): number {
  let part: Element | null = wave;
  while (part?.parentElement && !part.parentElement.contains(control)) part = part.parentElement;
  return part?.parentElement?.children.length ?? 0;
}

/** Where the pin sits: after the waveform's box and before every control of the call. */
function where(host: HTMLElement): Where {
  const pin = host.querySelector('[data-pin]');
  const wave = host.querySelector('[aria-hidden="true"]');
  const controls = [...host.querySelectorAll('button')];
  if (!wave || controls.length === 0) throw new Error('the call screen drew no stage');
  const parts = stageParts(wave, controls[0]);
  if (!pin) return { drawn: false, afterWaveform: false, beforeControls: false, parts };
  return {
    drawn: true,
    parts,
    afterWaveform: (wave.compareDocumentPosition(pin) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    beforeControls: controls.every(
      (button) => (pin.compareDocumentPosition(button) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0,
    ),
  };
}

const settle = () => act(() => new Promise((done) => setTimeout(done, 20)));

/** Draws a started call with `pin`, then with the captions closed. */
async function stage(pin: unknown, camera?: HTMLVideoElement) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  let call: Call | undefined;
  function Page() {
    // why: A connection that never opens keeps the call on its stage without a relay.
    call = useLiveCall({ iface, connection: () => new Promise(() => {}) });
    return createElement(LiveRunner, {
      call: camera ? { ...call, videoPreview: camera, videoFacingMode: 'user' } : call,
      slots: pin === undefined ? {} : { pin },
    });
  }
  await act(() => root.render(createElement(Page)));
  await act(() => call?.startCall({ video: false }));
  await settle();
  const open = where(host);
  const isShown = () => camera !== undefined && host.contains(camera);
  const cameras = [isShown()];
  const toggle = host.querySelector('button[aria-controls]');
  if (!(toggle instanceof HTMLElement)) throw new Error('the call screen drew no captions toggle');
  const expanded = toggle.getAttribute('aria-expanded');
  await act(() => toggle.click());
  await settle();
  const toggled = toggle.getAttribute('aria-expanded') !== expanded;
  const closed = where(host);
  cameras.push(isShown());
  await act(() => root.unmount());
  host.remove();
  return { open, closed, toggled, ...(camera ? { cameras } : {}) };
}

/** Whether the camera shows with the captions open, then closed. */
const cameras = (await stage(undefined, document.createElement('video'))).cameras;

const given: string[] = [];
console.log(
  JSON.stringify({
    cameras,
    none: await stage(undefined),
    node: await stage(createElement('aside', { 'data-pin': '' }, 'A link')),
    render: await stage((call: Call) => {
      given.push(call.handle);
      return createElement('aside', { 'data-pin': '' }, call.handle);
    }),
    given: [...new Set(given)],
  }),
);
