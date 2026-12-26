import { Lightbox } from '@astryxdesign/core/Lightbox';
import { type ReactNode, useMemo, useState } from 'react';
import { useStable } from './stable.ts';
import { type MediaReference, useToolMedia } from './tool-media.tsx';

/** One picture or video the viewer shows. */
export type MediaViewerItem = {
  type: 'image' | 'video';
  /** The address the page loads it from. */
  src: string;
  alt: string;
  caption?: ReactNode;
  /** The saved file it was loaded from, when the app saved it: `src` may be a link that expires. */
  reference?: MediaReference;
};

/**
 * What a viewer is given: it shows `media[index]`. The viewer is mounted only while open, so
 * `isOpen` is true; closing it unmounts it.
 */
export type MediaViewerProps = {
  isOpen: boolean;
  onOpenChange: (isOpen: boolean) => void;
  media: readonly MediaViewerItem[];
  index: number;
  onIndexChange: (index: number) => void;
};

/** The viewer every picture and video in Theorem opens in. Astryx's Lightbox, with zoom, unless the page gives its own. */
export type MediaViewer = (props: MediaViewerProps) => ReactNode;

/** Astryx's Lightbox, with zoom: the viewer when the page gives none. */
export function AstryxMediaViewer({
  isOpen,
  onOpenChange,
  media,
  index,
  onIndexChange,
}: MediaViewerProps) {
  const shown = useMemo(
    () => media.map(({ src, alt, caption, type }) => ({ src, alt, caption, type })),
    [media],
  );
  return (
    <Lightbox
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      media={shown}
      index={index}
      onIndexChange={onIndexChange}
      hasZoom
    />
  );
}

/** The page's viewer, held open or closed by its caller. */
export function PageMediaViewer(props: MediaViewerProps) {
  const Viewer = useToolMedia().viewer ?? AstryxMediaViewer;
  return <Viewer {...props} />;
}

/**
 * The page's viewer over `media`, closed until `open`; render `element` where the viewer belongs.
 * `element` is `null` while it is closed. The viewer is given the same `media` array for as long
 * as its entries read the same. A viewer may report the index or open state it already has; that changes nothing.
 */
export function useMediaViewer(media: readonly MediaViewerItem[]): {
  open: (index?: number) => void;
  element: ReactNode;
} {
  const [shown, setShown] = useState<{ isOpen: boolean; index: number }>({
    isOpen: false,
    index: 0,
  });
  const steady = useStable(media, 3);
  return {
    open: (index = 0) => setShown({ isOpen: true, index }),
    element:
      shown.isOpen && steady.length > 0 ? (
        <PageMediaViewer
          isOpen={shown.isOpen}
          onOpenChange={(isOpen) =>
            setShown((current) => (current.isOpen === isOpen ? current : { ...current, isOpen }))
          }
          media={steady}
          index={shown.index}
          onIndexChange={(index) =>
            setShown((current) => (current.index === index ? current : { ...current, index }))
          }
        />
      ) : null,
  };
}
