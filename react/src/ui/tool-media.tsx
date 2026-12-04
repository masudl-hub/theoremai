import { Token } from '@astryxdesign/core/Token';
import type { ToolOutputRefPart } from '@theoremjs/agents';
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from 'react';
import type { MediaViewer } from './media-viewer.tsx';
import { mediaFileName, type ToolMediaShown } from './tool-media-shown.ts';

export { type ToolMediaShown, toolMediaShows } from './tool-media-shown.ts';

/** A reference a tool returned, with the tool's own `metadata`: the person is shown it, the model never read it. */
export type MediaReference = ToolOutputRefPart;

/**
 * Turns a tool's reference into an address the page may load, under the viewer's own sign-in, or
 * `null` when there is none. Without it, a reference shows as a named file.
 */
export type ResolveMedia = (reference: MediaReference) => string | null | Promise<string | null>;

/** What a page shows of tool media, how it loads a reference, and the viewer its pictures open in. */
export type ToolMediaView = { shown: ToolMediaShown; resolve?: ResolveMedia; viewer?: MediaViewer };

const ToolMediaContext = createContext<ToolMediaView>({ shown: 'sent' });

export function ToolMediaProvider({
  media = 'sent',
  resolveMedia,
  mediaViewer,
  children,
}: {
  media?: ToolMediaShown;
  resolveMedia?: ResolveMedia;
  mediaViewer?: MediaViewer;
  children: ReactNode;
}) {
  const value = useMemo<ToolMediaView>(
    () => ({
      shown: media,
      ...(resolveMedia ? { resolve: resolveMedia } : {}),
      ...(mediaViewer ? { viewer: mediaViewer } : {}),
    }),
    [media, resolveMedia, mediaViewer],
  );
  return <ToolMediaContext value={value}>{children}</ToolMediaContext>;
}

export function useToolMedia(): ToolMediaView {
  return use(ToolMediaContext);
}

// why: A message drawn again (`drawWithin`) shows the address its reference had, rather than ask
// the resolver for it again. Only an address is kept; a reference with none is asked again.
const resolvedBy = new WeakMap<ResolveMedia, Map<string, string>>();

/** The address `resolve` gave the reference named by `key`, if it gave one. */
function addressOf(resolve: ResolveMedia | undefined, key: string): string | undefined {
  return resolve && resolvedBy.get(resolve)?.get(key);
}

/** Keeps the address `resolve` gave the reference named by `key`. */
function keepAddress(resolve: ResolveMedia, key: string, src: string): void {
  const kept = resolvedBy.get(resolve) ?? new Map<string, string>();
  kept.set(key, src);
  resolvedBy.set(resolve, kept);
}

/**
 * What the resolver makes of `reference`: `undefined` while it works, `null` when it gives no
 * address (or there is no resolver, or it throws).
 */
export function useResolvedMedia(reference: MediaReference | undefined): string | null | undefined {
  const { resolve } = useToolMedia();
  const latest = useRef(reference);
  latest.current = reference;
  const type = reference?.type;
  const mimeType = reference?.mimeType;
  const uri = reference?.uri;
  const key = `${String(type)}\n${String(mimeType)}\n${String(uri)}`;
  const kept = addressOf(resolve, key);
  const [resolved, setResolved] = useState<{ uri: string; src: string | null } | undefined>(
    uri !== undefined && kept !== undefined ? { uri, src: kept } : undefined,
  );
  useEffect(() => {
    const current = latest.current;
    if (current === undefined || type === undefined || mimeType === undefined || uri === undefined)
      return;
    if (!resolve) {
      setResolved({ uri, src: null });
      return;
    }
    const known = addressOf(resolve, key);
    if (known !== undefined) {
      setResolved({ uri, src: known });
      return;
    }
    let live = true;
    Promise.resolve()
      .then(() => resolve(current))
      .then(
        (src) => {
          if (src) keepAddress(resolve, key, src);
          if (live) setResolved({ uri, src: src ?? null });
        },
        () => live && setResolved({ uri, src: null }),
      );
    return () => {
      live = false;
    };
  }, [resolve, key, type, mimeType, uri]);
  if (uri === undefined) return null;
  return resolved?.uri === uri ? resolved.src : undefined;
}

/** A reference shown as the file it names, when nothing resolves it to show. */
export function MediaFileToken({ reference }: { reference: MediaReference }) {
  return <Token label={mediaFileName(reference.uri)} description={reference.mimeType} />;
}
