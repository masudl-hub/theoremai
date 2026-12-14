import { AspectRatio } from '@astryxdesign/core/AspectRatio';
import { ClickableCard } from '@astryxdesign/core/ClickableCard';
import { HStack } from '@astryxdesign/core/HStack';
import { VStack } from '@astryxdesign/core/VStack';
import { Fragment, type ReactNode, useEffect, useState } from 'react';

/**
 * How wide a column of pictures in the chat is: half the column, less half the gap between the two
 * (`gap={2}`, `--spacing-2`), so a picture reads without opening and two columns sit side by side.
 */
const CHAT_PICTURE_WIDTH = 'calc((100% - var(--spacing-2)) / 2)';

// why: A picture's frame has the picture's own shape from its first draw, so nothing moves as it
// loads. Its shape is read before it shows, and kept by address, so a message drawn again
// (`drawWithin`) has it at once. Only a shape is kept; an address that gave none is read again.
const shapes = new Map<string, PictureShape>();

/** A picture's shape, width over height, and how many pixels wide it is. */
type PictureShape = { ratio: number; pixels: number };

/**
 * The tallest a picture in the chat is drawn, as height over width: a taller picture is drawn
 * narrower, whole, at this height, rather than cropped (Masud, BONS-114).
 */
const TALLEST = 4 / 3;

/** The picture at `src`'s shape, or `null` when it cannot be read. */
function readShape(src: string): Promise<PictureShape | null> {
  const picture = new Image();
  picture.src = src;
  return picture.decode().then(
    () =>
      picture.naturalWidth > 0 && picture.naturalHeight > 0
        ? { ratio: picture.naturalWidth / picture.naturalHeight, pixels: picture.naturalWidth }
        : null,
    () => null,
  );
}

/**
 * Each picture's shape, in order: `undefined` while it is read (or has no address yet), `null`
 * when it cannot be.
 */
function usePictureShapes(
  srcs: readonly (string | undefined)[],
): (PictureShape | null | undefined)[] {
  const [read, setRead] = useState<ReadonlyMap<string, PictureShape | null>>(new Map());
  const named = srcs.map((src) => src ?? '').join('\n');
  useEffect(() => {
    let live = true;
    for (const src of named.split('\n')) {
      if (src === '' || shapes.has(src)) continue;
      void readShape(src).then((shape) => {
        if (shape !== null) shapes.set(src, shape);
        if (live) setRead((now) => new Map(now).set(src, shape));
      });
    }
    return () => {
      live = false;
    };
  }, [named]);
  return srcs.map((src) => (src === undefined ? undefined : (shapes.get(src) ?? read.get(src))));
}

/** How much of its room a picture's width takes: all of it, unless the picture is taller than `TALLEST`. */
function shareOfRoom(shape: PictureShape): number {
  return Math.min(1, shape.ratio * TALLEST);
}

/**
 * A picture at its own shape, so it is never stretched or cropped, that opens full size on a tap.
 * It fills `width` unless it is taller than `TALLEST`, then it is narrower at that height. It is
 * never wider than its own pixels on this screen, so it is never blown up: a small picture shows
 * small, and opens to be seen whole.
 */
function PictureCard(props: {
  src: string;
  alt: string;
  /** The card's name, which says what a tap does. */
  label: string;
  shape: PictureShape;
  /** The room it has. */
  width: string;
  maxWidth?: number;
  onOpen: () => void;
}) {
  const share = shareOfRoom(props.shape);
  // why: A picture drawn wider than its pixels on this screen is blown up, and pixelated.
  const pixels = props.shape.pixels / (globalThis.devicePixelRatio || 1);
  return (
    <ClickableCard
      label={props.label}
      onClick={props.onOpen}
      padding={0}
      width={share === 1 ? props.width : `calc(${props.width} * ${share})`}
      maxWidth={Math.min(pixels, props.maxWidth ?? pixels)}
    >
      <AspectRatio ratio={props.shape.ratio} fit="cover">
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
  const [shape] = usePictureShapes([props.src]);
  if (shape === undefined) return props.reading;
  if (shape === null) return props.unreadable;
  const { reading: _reading, unreadable: _unreadable, ...card } = props;
  return <PictureCard {...card} shape={shape} />;
}

/** A picture in a row: its address (`undefined` while it is found, `null` when there is none). */
export type ChatPictureItem = {
  src: string | null | undefined;
  alt: string;
  label: string;
  /** What shows in its place while its shape is read, or when it cannot be shown. */
  named: ReactNode;
};

type Placed = { item: ChatPictureItem & { src: string }; shape: PictureShape; index: number };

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
    heights[shorter] = (heights[shorter] ?? 0) + Math.min(1 / picture.shape.ratio, TALLEST);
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
  const shapes = usePictureShapes(props.items.map((item) => item.src ?? undefined));
  const reading = props.items.some(
    (item, i) => item.src === undefined || (item.src !== null && shapes[i] === undefined),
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
    const shape = shapes[index];
    if (typeof item.src === 'string' && shape)
      placed.push({ item: { ...item, src: item.src }, shape, index });
    else unshown.push({ item, index });
  });
  return (
    <VStack gap={2} width="100%">
      {placed.length > 0 && (
        <HStack gap={2} align="start" justify={props.justify} width="100%">
          {columnsOf(placed).map((column, c) => (
            <VStack
              key={column[0]?.index ?? c}
              gap={2}
              width={CHAT_PICTURE_WIDTH}
              hAlign={props.justify}
            >
              {column.map(({ item, shape, index }) => (
                <PictureCard
                  key={index}
                  src={item.src}
                  alt={item.alt}
                  label={item.label}
                  shape={shape}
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
