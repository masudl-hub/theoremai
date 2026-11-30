import { assert, assertEquals, assertStringIncludes } from '@std/assert';

// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(path);
const react = '../../react/node_modules';
const React = await load(`${react}/react/index.js`);
const { renderToStaticMarkup } = await load(`${react}/react-dom/server.node.js`);
const { Icons, noIcon, TheoremIconsProvider } = await load('../../react/src/ui/icons.ts');
const { createElement } = React.default ?? React;

const mark = (name: string) => () => createElement('mark', null, name);
const provide = (icons: Record<string, unknown>, ...children: unknown[]) =>
  createElement(TheoremIconsProvider, { icons }, ...children);

Deno.test('a name draws its default with the attributes Theorem gives it', () => {
  const html = renderToStaticMarkup(createElement(Icons.copy, { size: 12 }));
  assertStringIncludes(html, 'tabler-icon-copy');
  assertStringIncludes(html, 'width="12"');
});

Deno.test('a host draws a name differently, and a nested provider keeps the rest', () => {
  const html = renderToStaticMarkup(
    provide(
      { copy: mark('mine'), edit: mark('pen') },
      provide(
        { edit: noIcon },
        createElement(Icons.copy),
        createElement(Icons.edit),
        createElement(Icons.search),
      ),
    ),
  );
  assertStringIncludes(html, '<mark>mine</mark>');
  assert(!html.includes('pen'));
  assert(!html.includes('tabler-icon-edit'));
  assertStringIncludes(html, 'tabler-icon-search');
});

// why: A glyph imported anywhere else could not be changed by a host.
Deno.test("the icon map is the one module of Theorem's React that imports Tabler", async () => {
  const found: string[] = [];
  const walk = async (dir: URL) => {
    for await (const entry of Deno.readDir(dir)) {
      const url = new URL(entry.name + (entry.isDirectory ? '/' : ''), dir);
      if (entry.isDirectory) await walk(url);
      else if ((await Deno.readTextFile(url)).includes("from '@tabler/icons-react'")) {
        found.push(url.pathname.split('/react/src/')[1] ?? url.pathname);
      }
    }
  };
  await walk(new URL('../../react/src/', import.meta.url));
  assertEquals(found, ['ui/icons.ts']);
});
