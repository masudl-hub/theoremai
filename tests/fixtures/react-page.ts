/// <reference lib="dom" />
import { Window } from 'happy-dom';

/** A browser page for a React tree drawn under Deno: the globals React DOM and Astryx read. */
export function installDom(): void {
  const win = new Window({ url: 'https://app.test/' });
  for (const key of [
    'window',
    'document',
    'navigator',
    'Node',
    'Element',
    'HTMLElement',
    'HTMLInputElement',
    'HTMLSelectElement',
    'HTMLTextAreaElement',
    'getComputedStyle',
    'matchMedia',
    'requestAnimationFrame',
    'cancelAnimationFrame',
    'ResizeObserver',
    'IntersectionObserver',
    'MutationObserver',
    'CSS',
  ]) {
    const value = key === 'window' ? win : (win as unknown as Record<string, unknown>)[key];
    const bound = /^(get|request|cancel|match)/.test(key)
      ? (value as (...args: unknown[]) => unknown).bind(win)
      : value;
    Object.defineProperty(globalThis, key, { value: bound, configurable: true, writable: true });
  }
  Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });
}

/** `installDom`, with what a chat's composer and its text field read too. */
export function installChatDom(): void {
  installDom();
  for (const key of [
    'HTMLDivElement',
    'Text',
    'Range',
    'Selection',
    'NodeFilter',
    'DocumentFragment',
    'Event',
    'KeyboardEvent',
    'InputEvent',
  ]) {
    const value = (globalThis.window as unknown as Record<string, unknown>)[key];
    Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
  }
}

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const REACT = new URL('../../react/node_modules/', import.meta.url).href;

/** React and React DOM from the React package, and a module of its source by its path from `react/src/`. */
export async function loadReact() {
  const React = await load(`${REACT}react/index.js`);
  const { createRoot } = await load(`${REACT}react-dom/client.js`);
  const react = React.default ?? React;
  // why: The .tsx under test transpiles to the classic JSX runtime, which reads this global.
  Object.assign(globalThis, { React: react });
  const source = (path: string) => load(new URL(`../../react/src/${path}`, import.meta.url).href);
  return { React: react, createRoot, source };
}

/** `Page` drawn at the end of the document, with the two parts of React that `loadReact` gives. */
export async function mountPage(
  { React, createRoot }: Pick<Awaited<ReturnType<typeof loadReact>>, 'React' | 'createRoot'>,
  Page: () => unknown,
) {
  const host = document.body.appendChild(document.createElement('div'));
  const root = createRoot(host);
  await React.act(() => root.render(React.createElement(Page)));
  return { host, root };
}

/** Runs a page script in its own Deno and returns what it printed, parsed as JSON. */
export async function runPage(
  script: URL,
): Promise<{ success: boolean; stderr: string; printed: unknown }> {
  // why: The built theme imports its icons as `.js`, which Deno loads only with sloppy imports.
  const run = await new Deno.Command(Deno.execPath(), {
    args: [
      'run',
      '-A',
      '--quiet',
      '--unstable-sloppy-imports',
      '--config',
      new URL('../../deno.json', import.meta.url).pathname,
      script.pathname,
    ],
    stdout: 'piped',
    stderr: 'piped',
  }).output();
  const stderr = new TextDecoder().decode(run.stderr);
  const out = new TextDecoder().decode(run.stdout).trim();
  return { success: run.success, stderr, printed: run.success ? JSON.parse(out) : out };
}
