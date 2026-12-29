/// <reference lib="dom" />
/** Types each shared example in the composer's field, and prints the query its list searched for. */
import examples from '../../swift/examples/triggers.json' with { type: 'json' };
import { installChatDom, loadReact, mountPage } from '../fixtures/react-page.ts';

installChatDom();
const react = await loadReact();
const { React } = react;
const astryx = '../../react/node_modules/@astryxdesign/core/dist/Chat/index.js';
const { ChatComposerInput } = await import(astryx);

async function searched(text: string): Promise<string | null> {
  const asked: string[] = [];
  const trigger = (character: string, hasMultiWordQuery: boolean) => ({
    character,
    hasMultiWordQuery,
    onSelect: () => '',
    searchSource: {
      search: (query: string) => {
        asked.push(character + query);
        return [];
      },
      bootstrap: () => [],
    },
  });
  const triggers = [trigger('@', false), trigger('/', true)];
  const { host, root } = await mountPage(react, () =>
    React.createElement(ChatComposerInput, { triggers, onSubmit: () => {} }),
  );
  const field = host.querySelector('[contenteditable]') as HTMLElement;
  await React.act(() => {
    const words = document.createTextNode(text);
    field.replaceChildren(words);
    document.getSelection()?.collapse(words, text.length);
    field.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await React.act(() => root.unmount());
  host.remove();
  // why: The field first asks for "" to learn whether a search waits. The last one is the query.
  return asked.at(-1) ?? null;
}

const read: { name: string; query: string | null }[] = [];
for (const { name, text } of examples) read.push({ name, query: await searched(text) });
console.log(JSON.stringify(read));
Deno.exit(0);
