import type {
  BlockNode,
  InlineNode,
} from '../../react/node_modules/@astryxdesign/core/dist/Markdown/parser.d.ts';

/** Words drawn one way. Plain words are a string; `is` names the styles in alphabetical order. */
export type MarkdownRun = string | { text: string; is?: string[]; link?: string };

/** A block as the shared Markdown examples write it, which the Swift tests write the same way. */
export type MarkdownShape =
  | { heading: number; words: MarkdownRun[] }
  | { paragraph: MarkdownRun[] }
  | { code: string; language?: string }
  | { quote: MarkdownShape[] }
  | { list: 'numbers' | 'bullets'; items: MarkdownItem[] }
  | { columns: string[]; header: MarkdownRun[][]; rows: MarkdownRun[][][] }
  | { picture: string; alt: string }
  | { rule: true };
export type MarkdownItem = { number?: number; isDone?: boolean; blocks: MarkdownShape[] };

/** What the web's reader calls the language of code that names none. */
const NO_LANGUAGE = 'plaintext';

type Run = { text: string; is: string[]; link?: string };
const STYLES = { bold: 'bold', italic: 'italic', strikethrough: 'struck' } as const;

function runs(nodes: readonly InlineNode[], is: string[] = [], link?: string): Run[] {
  return nodes.flatMap((node): Run[] => {
    switch (node.type) {
      case 'text':
        // why: One line break in a paragraph is drawn as a space.
        return [{ text: node.content.replaceAll('\r', '').replaceAll('\n', ' '), is, link }];
      case 'break':
        return [{ text: '\n', is, link }];
      case 'code':
        return [{ text: node.content, is: [...is, 'code'], link }];
      case 'link':
        return runs(node.children, is, node.href);
      case 'bold':
      case 'italic':
      case 'strikethrough':
        return runs(node.children, [...is, STYLES[node.type]], link);
      default:
        throw new Error(`No example draws ${node.type} inside words.`);
    }
  });
}

function words(nodes: readonly InlineNode[]): MarkdownRun[] {
  const joined: { text: string; key: string; run: Omit<Run, 'text'> }[] = [];
  for (const { text, is, link } of runs(nodes)) {
    const run = { is: [...new Set(is)].sort(), link };
    const key = JSON.stringify(run);
    const last = joined.at(-1);
    if (last?.key === key) last.text += text;
    else if (text) joined.push({ text, key, run });
  }
  return joined.map(({ text, run: { is, link } }) =>
    is.length || link ? { text, ...(is.length ? { is } : {}), ...(link ? { link } : {}) } : text,
  );
}

/** A paragraph, with each picture in it as a block of its own. */
function paragraph(nodes: readonly InlineNode[]): MarkdownShape[] {
  const at = nodes.findIndex((node) => node.type === 'image');
  const before = words(at < 0 ? nodes : nodes.slice(0, at));
  const shown = before.some((run) => (typeof run === 'string' ? run : run.text).trim());
  const picture = nodes[at];
  return [
    ...(shown ? [{ paragraph: before }] : []),
    ...(picture?.type === 'image' ? [{ picture: picture.src, alt: picture.alt }] : []),
    ...(at < 0 ? [] : paragraph(nodes.slice(at + 1))),
  ];
}

function shape(block: BlockNode): MarkdownShape[] {
  switch (block.type) {
    case 'heading':
      return [{ heading: block.level, words: words(block.children) }];
    case 'paragraph':
      return paragraph(block.children);
    case 'codeblock':
      return [
        {
          code: block.content,
          ...(block.language !== NO_LANGUAGE ? { language: block.language } : {}),
        },
      ];
    case 'blockquote':
      return [{ quote: markdownShape(block.children) }];
    case 'list':
      return [
        {
          list: block.ordered ? 'numbers' : 'bullets',
          items: block.items.map((item, index) => ({
            ...(block.ordered ? { number: (block.start ?? 1) + index } : {}),
            ...(item.checked === undefined ? {} : { isDone: item.checked }),
            blocks: markdownShape(item.children),
          })),
        },
      ];
    case 'table':
      return [
        {
          columns: block.alignments.map((side) => side ?? 'left'),
          header: block.headers.map((cell) => words(cell.children)),
          rows: block.rows.map((row) => row.map((cell) => words(cell.children))),
        },
      ];
    case 'image':
      return [{ picture: block.src, alt: block.alt }];
    case 'hr':
      return [{ rule: true }];
  }
}

/** What the web's Markdown reader made of a text, as the shared examples write it. */
export function markdownShape(blocks: readonly BlockNode[]): MarkdownShape[] {
  return blocks.flatMap(shape);
}
