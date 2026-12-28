/// <reference lib="dom" />
/// <reference lib="deno.ns" />
import { assert, assertEquals } from '@std/assert';
import { Window } from 'happy-dom';
import { notifyOAuthComplete, OAUTH_CHANNEL } from '../../web/src/client/oauth-popup.ts';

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
  'matchMedia',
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
  const bound = /^(get|request|cancel|match)/.test(key)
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
const { ChatTranscript } = await load('../../react/src/ui/ChatTranscript.tsx');
const { act, createElement: h } = React.default ?? React;
// why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
Object.assign(globalThis, { React: React.default ?? React });

const prompt = { id: 'u1', kind: 'user-text', text: 'Make me a watering sheet' };
const words = {
  id: 'a1',
  kind: 'text',
  text: 'To make the spreadsheet I need to sign in to your Google Sheets.',
};
const gate = {
  kind: 'auth',
  tool: 'Make a spreadsheet',
  authChallenge: {
    slot: 'google',
    authType: 'oauth2',
    service: 'Google Sheets',
    message: 'Needs Google Sheets.',
    authorizationUrl: 'https://accounts.example/auth',
  },
};
const asking = {
  id: 'a2',
  kind: 'tool',
  tool: {
    name: 'make_sheet',
    callId: 'call-1',
    arguments: {},
    state: { name: 'make_sheet', callId: 'call-1', phase: 'gate', gate, at: 1 },
  },
};
const signedIn = {
  id: 'a2',
  kind: 'tool',
  tool: {
    name: 'make_sheet',
    callId: 'call-1',
    arguments: {},
    state: { name: 'make_sheet', callId: 'call-1', phase: 'complete', output: {}, at: 3 },
    signedIn: { service: 'Google Sheets', slot: 'google', at: 2 },
  },
};
const paused = { id: 'a9', kind: 'turn-done', stop: { kind: 'gate' } };

/** The transcript drawn with `props`, read, then unmounted. */
async function drawn(props: Record<string, unknown>, read: (host: HTMLElement) => void) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await act(() =>
    root.render(h(ChatTranscript, { handle: 'Bonsai', stepLayout: 'inline', ...props })),
  );
  read(host);
  await act(() => root.unmount());
  host.remove();
}

const buttons = (host: HTMLElement) =>
  [...host.querySelectorAll('button')].map((button) => button.textContent?.trim());

Deno.test('a sign-in asks under the reply words with Continue and Not now, and no card', async () => {
  await drawn({ blocks: [prompt, words, asking, paused] }, (host) => {
    const text = host.textContent ?? '';
    assert(text.indexOf('sign in to your Google Sheets') < text.indexOf('This needs your'));
    assert(buttons(host).includes('Continue'));
    assert(buttons(host).includes('Not now'));
    assertEquals(text.includes('Sign in to use'), false);
  });
});

Deno.test('Not now answers the sign-in with deny', async () => {
  const decided: unknown[] = [];
  await drawn(
    {
      blocks: [prompt, words, asking, paused],
      onToolDecision: (index: number, action: string) => decided.push([index, action]),
    },
    (host) => {
      const notNow = [...host.querySelectorAll('button')].find(
        (button) => button.textContent?.trim() === 'Not now',
      );
      notNow?.click();
    },
  );
  assertEquals(decided, [[2, 'deny']]);
});

Deno.test('a sign-in opens secure web pages only, with no hold on this one', async () => {
  const opened: unknown[] = [];
  const features = new Set<string>();
  const had = Object.getOwnPropertyDescriptor(globalThis, 'open');
  Object.defineProperty(globalThis, 'open', {
    value: (url: unknown, _target: string, how: string) => {
      opened.push(url);
      for (const feature of how.split(',')) features.add(feature);
      return null;
    },
    configurable: true,
  });
  try {
    for (const authorizationUrl of [
      'javascript:alert(1)',
      ' JavaScript:alert(1)',
      'data:text/html,hi',
      'not an address',
      'http://accounts.example/auth',
      'http://localhost.accounts.example/auth',
      'https://accounts.example/auth',
      'http://localhost:9000/auth',
      'http://127.0.0.1:9000/auth',
      'http://[::1]:9000/auth',
    ]) {
      const authChallenge = { ...gate.authChallenge, authorizationUrl };
      const state = { ...asking.tool.state, gate: { ...gate, authChallenge } };
      const block = { ...asking, tool: { ...asking.tool, state } };
      await drawn({ blocks: [prompt, words, block, paused] }, (host) => {
        const go = [...host.querySelectorAll('button')].find(
          (button) => button.textContent?.trim() === 'Continue',
        );
        go?.click();
      });
    }
  } finally {
    if (had) Object.defineProperty(globalThis, 'open', had);
    else Reflect.deleteProperty(globalThis, 'open');
  }
  assertEquals(opened, [
    'https://accounts.example/auth',
    'http://localhost:9000/auth',
    'http://127.0.0.1:9000/auth',
    'http://[::1]:9000/auth',
  ]);
  assert(features.has('noopener'));
});

Deno.test('the callback page’s word resumes the sign-in it is for, and no other', async () => {
  const decided: unknown[] = [];
  const own = new Map(
    ['open', 'location'].map((key) => [key, Object.getOwnPropertyDescriptor(globalThis, key)]),
  );
  const channel = new BroadcastChannel(OAUTH_CHANNEL);
  const said = () =>
    new Promise<string>((resolve) => {
      channel.onmessage = (event) => setTimeout(() => resolve(event.origin), 0);
    });
  // why: Deno gives its messages an origin of its own, so the page takes that one.
  const first = said();
  notifyOAuthComplete('none');
  const origin = await first;
  Object.defineProperty(globalThis, 'open', { value: () => null, configurable: true });
  Object.defineProperty(globalThis, 'location', { value: { origin }, configurable: true });
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  try {
    await act(() =>
      root.render(
        h(ChatTranscript, {
          handle: 'Bonsai',
          stepLayout: 'inline',
          blocks: [prompt, words, asking, paused],
          onAuthenticated: (index: number, secret?: string) => decided.push([index, secret]),
        }),
      ),
    );
    await act(() => {
      [...host.querySelectorAll('button')]
        .find((button) => button.textContent?.trim() === 'Continue')
        ?.click();
    });
    for (const [slot, answers] of [
      ['other', 0],
      ['google', 1],
      ['google', 1],
    ] as const) {
      const heard = said();
      notifyOAuthComplete(slot);
      await act(() => heard);
      assertEquals(decided.length, answers, slot);
    }
  } finally {
    await act(() => root.unmount());
    host.remove();
    channel.close();
    for (const [key, had] of own) {
      if (had) Object.defineProperty(globalThis, key, had);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});

Deno.test('a call that went on after the sign-in keeps one line where it is', async () => {
  await drawn({ blocks: [prompt, words, signedIn] }, (host) => {
    assert(host.textContent?.includes('Signed in to Google Sheets'));
    assertEquals(buttons(host).includes('Continue'), false);
  });
});

Deno.test('the signIn slot draws both states in place of Theorem’s, and null draws none', async () => {
  const seen: string[] = [];
  const signIn = (given: { state: string }) => {
    seen.push(given.state);
    return h('span', { 'data-own': '' }, `own ${given.state}`);
  };
  await drawn({ blocks: [prompt, words, asking, paused], slots: { signIn } }, (host) => {
    assertEquals(host.querySelector('[data-own]')?.textContent, 'own asking');
    assertEquals(buttons(host).includes('Not now'), false);
  });
  await drawn({ blocks: [prompt, words, signedIn], slots: { signIn } }, (host) => {
    assertEquals(host.querySelector('[data-own]')?.textContent, 'own signed-in');
  });
  assertEquals(seen.includes('asking') && seen.includes('signed-in'), true);
  await drawn({ blocks: [prompt, words, signedIn], slots: { signIn: null } }, (host) => {
    assertEquals(host.textContent?.includes('Signed in'), false);
  });
});
