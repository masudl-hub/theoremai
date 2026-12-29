import { assertEquals } from '@std/assert';
import type {
  BlockNode,
  ParseOptions,
} from '../../react/node_modules/@astryxdesign/core/dist/Markdown/parser.d.ts';
import examples from '../../swift/examples/markdown.json' with { type: 'json' };
import tails from '../../swift/examples/markdown-tails.json' with { type: 'json' };
import { markdownShape } from '../fixtures/markdown-shape.ts';

const REACT = new URL('../../react/', import.meta.url).href;
// why: Specifiers held in values keep the type check off the React tree, which has its own.
const load = (path: string) => import(`${REACT}${path}`);
const parser: {
  parseMarkdown(source: string, options: ParseOptions): BlockNode[];
  trimStreamingArtifacts(source: string, options: ParseOptions): string;
} = await load('node_modules/@astryxdesign/core/dist/Markdown/parser.js');
const { MARKDOWN_READING } = await load('src/ui/markdown-plugins.tsx');

for (const { name, source, blocks } of examples) {
  Deno.test(`Markdown both readers are held to: ${name}`, () => {
    assertEquals(markdownShape(parser.parseMarkdown(source, MARKDOWN_READING)), blocks as unknown);
  });
}

Deno.test('Markdown still coming ends as both readers are held to', () => {
  for (const { name, source, shown } of tails) {
    assertEquals(parser.trimStreamingArtifacts(source, MARKDOWN_READING), shown, name);
  }
});

Deno.test('an example names Swift only where Swift differs, and says why', () => {
  for (const { name, blocks, swift } of examples) {
    if (swift)
      assertEquals(
        [JSON.stringify(swift.blocks) !== JSON.stringify(blocks), !!swift.why],
        [true, true],
        name,
      );
  }
  for (const { name, shown, swift } of tails) {
    if (swift) assertEquals([swift.shown !== shown, !!swift.why], [true, true], name);
  }
});
