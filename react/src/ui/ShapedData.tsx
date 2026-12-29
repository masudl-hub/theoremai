import { CodeBlock } from '@astryxdesign/core/CodeBlock';
import { Collapsible, CollapsibleGroup } from '@astryxdesign/core/Collapsible';
import { HStack } from '@astryxdesign/core/HStack';
import { Icon } from '@astryxdesign/core/Icon';
import { useLocale } from '@astryxdesign/core/i18n';
import { Link } from '@astryxdesign/core/Link';
import { List, ListItem } from '@astryxdesign/core/List';
import { Markdown } from '@astryxdesign/core/Markdown';
import { MetadataList, MetadataListItem } from '@astryxdesign/core/MetadataList';
import { Table, type TableColumn } from '@astryxdesign/core/Table';
import { Text } from '@astryxdesign/core/Text';
import { Thumbnail } from '@astryxdesign/core/Thumbnail';
import { ToggleButton } from '@astryxdesign/core/ToggleButton';
import { Token } from '@astryxdesign/core/Token';
import { VStack } from '@astryxdesign/core/VStack';
import type { InteractionPart } from '@theoremjs/agents';
import { Component, type CSSProperties, type ReactNode, useMemo, useState } from 'react';
import { Arrive, useArrive } from './arrive.tsx';
import { Icons } from './icons.ts';
import { keyNamer } from './labels.ts';
import { useLabels } from './labels-provider.tsx';
import { MARKDOWN_READING, useMarkdownPlugins } from './markdown-plugins.tsx';
import { type MediaViewerItem, useMediaViewer } from './media-viewer.tsx';
import {
  type ShownField,
  type ShownFold,
  type ShownListRow,
  type ShownNode,
  type ShownPart,
  type ShownReading,
  shownNode,
  shownPayload,
} from './payload-rules.ts';
import { keyedByContent } from './row-keys.ts';
import { VoicePart } from './VoicePart.tsx';

/**
 * Tool call data and structured replies drawn by their shape instead of as
 * JSON. JSON has six kinds of value, so a handful of rules cover any payload:
 *
 * - an object's plain fields → a MetadataList, keys read as words;
 * - an object's nested fields → a collapsible section each, named by the key
 *   (a chain of one-key wrappers reads as one path: "Data › Items");
 * - an object of equal-length lists (Open-Meteo's hourly, daily) → a table;
 * - a list of objects that each say what they are in a name and a line
 *   (search results, places) → a List of ListItems, linked when they carry a URL;
 * - a list of small flat objects → a table;
 * - a list of other objects → a divided CollapsibleGroup, each row named by
 *   its title field and tagged with its place or kind;
 * - a list of plain values → tokens;
 * - a list of parts (text, image, audio, video, document) → in order: text as
 *   prose, images and videos as Thumbnails sharing one viewer, audio as a
 *   voice note, a document as a token;
 * - a string holding JSON → what it holds;
 * - a plain value → text, a link, a date, Yes/No, or a dash.
 *
 * A `<key>_units` object beside `<key>` puts its units on that key's numbers.
 * What the rules don't reach (nesting past MAX_DEPTH, a render that throws)
 * shows as JSON, and the whole payload's JSON is always one tap away.
 */

function Prose({ text }: { text: string }) {
  return (
    // why: Prose (an answer, a summary) is usually Markdown; headings start small, under the section's own.
    <Markdown
      {...MARKDOWN_READING}
      density="compact"
      headingLevelStart={4}
      plugins={useMarkdownPlugins()}
    >
      {text}
    </Markdown>
  );
}

function Reading({ reading: { kind, text } }: { reading: ShownReading }): ReactNode {
  if (kind === 'none') return <Text color="secondary">{text}</Text>;
  if (kind === 'prose') return <Prose text={text} />;
  if (kind === 'link') {
    return (
      <Link href={text} target="_blank" rel="noreferrer">
        {text}
      </Link>
    );
  }
  return <span style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{text}</span>;
}

function Json({ text }: { text: string }) {
  return <CodeBlock code={text} language="json" hasLanguageLabel={false} size="sm" width="100%" />;
}

function Tokens({ tokens }: { tokens: readonly string[] }) {
  return (
    <HStack gap={1} wrap="wrap">
      {keyedByContent(tokens, (token) => token).map(({ item, key }) => (
        <Token key={key} label={item} size="sm" />
      ))}
    </HStack>
  );
}

type TableRow = { id: string; cells: readonly ShownReading[] };

function DataTable({ headers, rows }: { headers: readonly string[]; rows: ShownReading[][] }) {
  const columns: TableColumn<TableRow>[] = headers.map((header, index) => ({
    key: `c${String(index)}`,
    header,
    renderCell: ({ cells }) => {
      const reading = cells[index];
      return reading && <Reading reading={reading} />;
    },
  }));
  return (
    <Table
      data={rows.map((cells, index) => ({ id: String(index), cells }))}
      columns={columns}
      idKey="id"
      density="compact"
      textOverflow="truncate"
    />
  );
}

/** A list row's extra fields and tags, at its end. */
function ListRowEnd({ row }: { row: ShownListRow }) {
  if (row.tags.length + row.extras.length === 0) return undefined;
  return (
    <HStack gap={2} vAlign="center">
      {row.extras.map(({ key, label, reading }) => (
        <Text key={key} type="supporting" color="secondary">
          {label} <Reading reading={reading} />
        </Text>
      ))}
      {row.tags.map((tag) => (
        <Token key={tag} label={tag} size="sm" />
      ))}
    </HStack>
  );
}

function dataListItem(row: ShownListRow) {
  return {
    label: row.title,
    description: row.description,
    href: row.href,
    target: row.href ? ('_blank' as const) : undefined,
    rel: row.href ? ('noreferrer' as const) : undefined,
    endContent: <ListRowEnd row={row} />,
  };
}

/** A top-level row eases in with the rest of a returned result. Nested rows stay put. */
function ArrivingDataRow({ row }: { row: ShownListRow }) {
  const arrive = useArrive();
  return <ListItem className={arrive?.className} style={arrive?.style} {...dataListItem(row)} />;
}

function DataList({ rows, depth }: { rows: readonly ShownListRow[]; depth: number }) {
  return (
    <List hasDividers density="compact">
      {keyedByContent(rows, (row) => row.title).map(({ item: row, key }) =>
        depth === 0 ? (
          <ArrivingDataRow key={key} row={row} />
        ) : (
          <ListItem key={key} {...dataListItem(row)} />
        ),
      )}
    </List>
  );
}

type FoldProps = { fold: ShownFold; depth: number; isSection: boolean };

/** A row or a section that opens on more of the data. */
function Fold({
  fold,
  depth,
  isSection,
  className,
  style,
}: FoldProps & { className?: string; style?: CSSProperties }) {
  const inside = <Node value={fold.value} depth={depth + 1} units={fold.units} />;
  return (
    <Collapsible
      className={className}
      style={style}
      value={fold.key}
      trigger={
        isSection ? (
          <Text type="label">{fold.title}</Text>
        ) : (
          <HStack gap={2} vAlign="center" wrap="wrap">
            <Text type="body">{fold.title}</Text>
            {fold.tags.map((tag) => (
              <Token key={tag} label={tag} size="sm" />
            ))}
          </HStack>
        )
      }
    >
      {isSection ? <VStack paddingInlineStart={3}>{inside}</VStack> : inside}
    </Collapsible>
  );
}

/** A top-level row or section eases in with the result. One nested under it does not. */
function ArrivingFold(props: FoldProps) {
  const arrive = useArrive();
  return <Fold {...props} className={arrive?.className} style={arrive?.style} />;
}

function Folds({
  folds,
  depth,
  isSection,
}: {
  folds: readonly ShownFold[];
  depth: number;
  isSection: boolean;
}) {
  const One = depth === 0 ? ArrivingFold : Fold;
  // why: A row is told apart by what it holds, so rows that move do not ease in again.
  const keyOf = ({ key, title, value }: ShownFold) =>
    isSection ? key : `${title}:${JSON.stringify(value) ?? ''}`;
  return (
    <CollapsibleGroup
      type="multiple"
      hasDividers
      density="compact"
      defaultValue={folds.filter((fold) => fold.startsOpen).map((fold) => fold.key)}
    >
      {keyedByContent(folds, keyOf).map(({ item: fold, key }) => (
        <One key={key} fold={fold} depth={depth} isSection={isSection} />
      ))}
    </CollapsibleGroup>
  );
}

function FieldList({ fields }: { fields: readonly ShownField[] }) {
  return (
    <MetadataList label={{ position: 'start', width: '40%' }}>
      {fields.map(({ key, label, reading, tokens }) => (
        <MetadataListItem key={key} label={label}>
          {tokens ? <Tokens tokens={tokens} /> : <Reading reading={reading} />}
        </MetadataListItem>
      ))}
    </MetadataList>
  );
}

function Fields({
  node: { fields, folds, leadsWithFolds },
  depth,
}: {
  node: Extract<ShownNode, { kind: 'fields' }>;
  depth: number;
}) {
  const list = fields.length > 0 && <FieldList fields={fields} />;
  return (
    <VStack gap={2}>
      {!leadsWithFolds && list}
      {folds.length > 0 && <Folds folds={folds} depth={depth} isSection />}
      {leadsWithFolds && list ? <Arrive>{list}</Arrive> : null}
    </VStack>
  );
}

type MediaPart = Exclude<InteractionPart, { type: 'text' }>;

/** A media part's source: its base64 `data` as a data URL, or its `uri`. */
function partSrc(part: MediaPart): string {
  return 'uri' in part ? part.uri : `data:${part.mimeType};base64,${part.data}`;
}

/** A list of parts in its own order; every image and video opens in one viewer, so the arrows walk them all. */
function Parts({ parts }: { parts: readonly ShownPart[] }) {
  const media: MediaViewerItem[] = [];
  /** Each named part's place in the viewer, by its place in the list. */
  const slides = new Map<number, number>();
  parts.forEach(({ part, name }, index) => {
    if (part.type !== 'image' && part.type !== 'video') return;
    slides.set(index, media.length);
    media.push({ src: partSrc(part), alt: name ?? '', type: part.type });
  });
  const lightbox = useMediaViewer(media);
  return (
    <VStack gap={2}>
      {parts.map(({ part }, index) => {
        const key = String(index);
        if (part.type === 'text') return <Prose key={key} text={part.text} />;
        const slide = slides.get(index);
        const item = slide === undefined ? undefined : media[slide];
        if (slide !== undefined && item) {
          return (
            <Thumbnail
              key={key}
              src={part.type === 'image' ? item.src : undefined}
              alt={item.alt}
              label={item.alt}
              onClick={() => lightbox.open(slide)}
            />
          );
        }
        if (part.type === 'audio') {
          return (
            <VoicePart key={key} from="assistant" src={partSrc(part)} mimeType={part.mimeType} />
          );
        }
        return <Token key={key} label={part.mimeType} size="sm" />;
      })}
      {lightbox.element}
    </VStack>
  );
}

/** Each shape a value takes, drawn. */
const SHAPES: {
  [K in ShownNode['kind']]: (node: Extract<ShownNode, { kind: K }>, depth: number) => ReactNode;
} = {
  json: ({ text }) => <Json text={text} />,
  none: ({ text }) => <Text color="secondary">{text}</Text>,
  plain: ({ reading }) => (
    <Text type="body">
      <Reading reading={reading} />
    </Text>
  ),
  tokens: ({ tokens }) => <Tokens tokens={tokens} />,
  list: ({ rows }, depth) => <DataList rows={rows} depth={depth} />,
  table: ({ headers, rows }) => <DataTable headers={headers} rows={rows} />,
  rows: ({ folds }, depth) => <Folds folds={folds} depth={depth} isSection={false} />,
  fields: (node, depth) => <Fields node={node} depth={depth} />,
  parts: ({ parts }) => <Parts parts={parts} />,
};

function NodeShape({ node, depth }: { node: ShownNode; depth: number }): ReactNode {
  const shape = (SHAPES[node.kind] as (node: ShownNode, depth: number) => ReactNode)(node, depth);
  const more = 'more' in node ? node.more : undefined;
  const body = more ? (
    <VStack gap={1}>
      {shape}
      <Text type="supporting" color="secondary">
        {more}
      </Text>
    </VStack>
  ) : (
    shape
  );
  // why: A list, a set of rows, or an object's sections stagger their own children. Anything else at the top of a result is one arrival.
  if (depth !== 0 || node.kind === 'list' || node.kind === 'rows' || node.kind === 'fields') {
    return body;
  }
  return <Arrive>{body}</Arrive>;
}

function Node({
  value,
  depth,
  units,
}: {
  value: unknown;
  depth: number;
  units?: Record<string, unknown>;
}): ReactNode {
  const t = useLabels();
  const locale = useLocale();
  const node = useMemo(
    () => shownNode(t, keyNamer(t), locale, value, depth, units),
    [t, locale, value, depth, units],
  );
  return <NodeShape node={node} depth={depth} />;
}

/** A render the rules didn't foresee throws into the JSON, never into the transcript. */
class ShapeBoundary extends Component<
  { fallback: ReactNode; children: ReactNode; onFallback: () => void },
  { failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    this.props.onFallback();
  }

  override render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

export type ShapedDataProps = {
  value: unknown;
  title?: string;
  /** Drawn above the data in its data view (a tool result's figures and charts); a render that throws falls back to the JSON with it. */
  lead?: ReactNode;
  /** Top-level fields the lead already shows: the data view leaves them out, the JSON keeps them. */
  ledKeys?: readonly string[];
};

/** A tool call's input, output or failure, or a structured reply, with a switch to its JSON. */
export function ShapedData({ value, title, lead, ledKeys }: ShapedDataProps) {
  const t = useLabels();
  const locale = useLocale();
  const [view, setView] = useState<'data' | 'json'>('data');
  const payload = useMemo(
    () => shownPayload(t, keyNamer(t), locale, value, ledKeys),
    [t, locale, value, ledKeys],
  );
  const canSwitch = payload.isStructured && !payload.isBroken;
  if (payload.largeNote) {
    return (
      <VStack gap={2}>
        <Text type="supporting" color="secondary">
          {title}
        </Text>
        <Text type="supporting" color="secondary">
          {payload.largeNote}
        </Text>
        <Json text={payload.json} />
      </VStack>
    );
  }
  return (
    <VStack gap={2}>
      <HStack gap={2} vAlign="center" hAlign="between">
        <Text type="supporting" color="secondary">
          {title}
        </Text>
        {canSwitch && (
          <ToggleButton
            label={t('@theorem.data.json')}
            tooltip={t(view === 'json' ? '@theorem.data.shaped' : '@theorem.data.json')}
            size="sm"
            isIconOnly
            icon={<Icon icon={Icons.viewRendered} size="sm" />}
            pressedIcon={<Icon icon={Icons.viewSource} size="sm" />}
            isPressed={view === 'json'}
            onPressedChange={(isJson) => {
              setView(isJson ? 'json' : 'data');
            }}
          />
        )}
      </HStack>
      {payload.isBroken || (view === 'json' && canSwitch) ? (
        <Json text={payload.json} />
      ) : (
        <ShapeBoundary fallback={<Json text={payload.json} />} onFallback={() => setView('json')}>
          <VStack gap={3}>
            {lead}
            {payload.node && <NodeShape node={payload.node} depth={0} />}
          </VStack>
        </ShapeBoundary>
      )}
    </VStack>
  );
}
