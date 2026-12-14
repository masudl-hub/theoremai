import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { Fragment, type ReactNode, useEffect, useState } from 'react';

/**
 * How wide a column of pictures in the chat is: half the column, less half the gap between the two
 * (`gap={2}`, `--spacing-2`), so a picture reads without opening and two columns sit side by side.
 */
export const CHAT_PICTURE_WIDTH = 'calc((100% - var(--spacing-2)) / 2)';

// why: A picture's frame has the picture's own shape from its first draw, so nothing moves as it
// loads. Its shape is read before it shows, and kept by address, so a message drawn again
// (`drawWithin`) has it at once. Only a shape is kept; an address that gave none is read again.
const shapes = new Map<string, number>();

/** Width over height of the picture at `src`, or `null` when it cannot be read. */
function readShape(src: string): Promise<number | null> {
  const picture = new Image();
  picture.src = src;
  return picture.decode().then(
    () =>
      picture.naturalWidth > 0 && picture.naturalHeight > 0
        ? picture.naturalWidth / picture.naturalHeight
        : null,
    () => null,
  );
}

/**
 * Width over height of each picture, in order: `undefined` while it is read (or has no address
 * yet), `null` when it cannot be.
 */
export function usePictureShapes(
  srcs: readonly (string | undefined)[],
): (number | null | undefined)[] {
  const [read, setRead] = useState<ReadonlyMap<string, number | null>>(new Map());
  const named = srcs.map((src) => src ?? '').join('\n');
  useEffect(() => {
    let live = true;
    for (const src of named.split('\n')) {
      if (src === '' || shapes.has(src)) continue;
      void readShape(src).then((ratio) => {
        if (ratio !== null) shapes.set(src, ratio);
        if (live) setRead((now) => new Map(now).set(src, ratio));
      });
    }
    return () => {
      live = false;
    };
  }, [named]);
  return srcs.map((src) => (src === undefined ? undefined : (shapes.get(src) ?? read.get(src))));
}

/** A picture at its own shape, as wide as `width`, that opens full size on a tap. */
function PictureCard(props: {
  src: string;
  alt: string;
  /** The card's name, which says what a tap does. */
  label: string;
  ratio: number;
  width: string;
  maxWidth?: number;
  onOpen: () => void;
}) {
  return (
    <ClickableCard
      label={props.label}
      onClick={props.onOpen}
      padding={0}
      width={props.width}
      {...(props.maxWidth === undefined ? {} : { maxWidth: props.maxWidth })}
    >
      <AspectRatio ratio={props.ratio} fit="cover">
        <img src={props.src} alt={props.alt} />
      </AspectRatio>
    </ClickableCard>
  );
}

/**
 * One picture in the chat, at its own shape, that opens full size. `reading` shows while its shape
 * is read, and `unreadable` when it cannot be.
 */
export function ChatPicture(props: {
  src: string;
  alt: string;
  label: string;
  width: string;
  maxWidth?: number;
  reading: ReactNode;
  unreadable: ReactNode;
  onOpen: () => void;
}) {
  const [ratio] = usePictureShapes([props.src]);
  if (ratio === undefined) return props.reading;
  if (ratio === null) return props.unreadable;
  const { reading: _reading, unreadable: _unreadable, ...card } = props;
  return <PictureCard {...card} ratio={ratio} />;
}

/** A picture in a row: its address (`undefined` while it is found, `null` when there is none). */
export type ChatPictureItem = {
  src: string | null | undefined;
  alt: string;
  label: string;
  /** What shows in its place while its shape is read, or when it cannot be shown. */
  named: ReactNode;
};

type Placed = { item: ChatPictureItem & { src: string }; ratio: number; index: number };

/**
 * Masonry: each picture goes to the shorter of two columns, in order, so pictures of any shape
 * pack against each other with no gaps of their own. One picture is one column.
 */
function columnsOf(placed: readonly Placed[]): Placed[][] {
  const columns: Placed[][] = placed.length > 1 ? [[], []] : [[]];
  const heights = columns.map(() => 0);
  for (const picture of placed) {
    const shorter = heights[1] !== undefined && heights[1] < (heights[0] ?? 0) ? 1 : 0;
    columns[shorter]?.push(picture);
    heights[shorter] = (heights[shorter] ?? 0) + 1 / picture.ratio;
  }
  return columns;
}

/**
 * Pictures shown together, as masonry in two columns of half the chat's width, each at its own
 * shape. Every shape is read before any shows, so the pictures are placed once and never move:
 * until then, each picture's `named` holds its place. A picture that cannot be shown stays named
 * under the others. `justify` puts the columns at the sender's side.
 */
export function ChatPictures(props: {
  items: readonly ChatPictureItem[];
  justify: 'start' | 'end';
  onOpen: (index: number) => void;
}) {
  const ratios = usePictureShapes(props.items.map((item) => item.src ?? undefined));
  const reading = props.items.some(
    (item, i) => item.src === undefined || (item.src !== null && ratios[i] === undefined),
  );
  const named = (items: readonly { item: ChatPictureItem; index: number }[]) => (
    <HStack gap={2} wrap="wrap" justify={props.justify} width="100%">
      {items.map(({ item, index }) => (
        <Fragment key={index}>{item.named}</Fragment>
      ))}
    </HStack>
  );
  if (reading) return named(props.items.map((item, index) => ({ item, index })));
  const placed: Placed[] = [];
  const unshown: { item: ChatPictureItem; index: number }[] = [];
  props.items.forEach((item, index) => {
    const ratio = ratios[index];
    if (typeof item.src === 'string' && typeof ratio === 'number')
      placed.push({ item: { ...item, src: item.src }, ratio, index });
    else unshown.push({ item, index });
  });
  return (
    <VStack gap={2} width="100%">
      {placed.length > 0 && (
        <HStack gap={2} align="start" justify={props.justify} width="100%">
          {columnsOf(placed).map((column, c) => (
            <VStack key={column[0]?.index ?? c} gap={2} width={CHAT_PICTURE_WIDTH}>
              {column.map(({ item, ratio, index }) => (
                <PictureCard
                  key={index}
                  src={item.src}
                  alt={item.alt}
                  label={item.label}
                  ratio={ratio}
                  width="100%"
                  onOpen={() => props.onOpen(index)}
                />
              ))}
            </VStack>
          ))}
        </HStack>
      )}
      {unshown.length > 0 && named(unshown)}
    </VStack>
  );
}
