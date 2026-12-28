import { Token } from '@astryxdesign/core/Token';
import type { ToolOutputRefPart } from '@theoremjs/agents';
import { createContext, type ReactNode, use, useEffect, useMemo, useRef, useState } from 'react';
import type { MediaViewer } from './media-viewer.tsx';
import { mediaFileName, type ToolMediaShown } from './tool-media-shown.ts';

export { modelGenerated, type ToolMediaShown, toolMediaShows } from './tool-media-shown.ts';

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
  return useResolvedMediaList([reference])[0];
}

/** The name a reference's address is kept under. */
function referenceKey(reference: MediaReference): string {
  return `${String(reference.type)}\n${String(reference.mimeType)}\n${String(reference.uri)}`;
}

/**
 * What the resolver makes of each reference, in order, as `useResolvedMedia` does for one: a row
 * of pictures sent together knows every picture's address at once.
 */
export function useResolvedMediaList(
  references: readonly (MediaReference | undefined)[],
): (string | null | undefined)[] {
  const { resolve } = useToolMedia();
  const latest = useRef(references);
  latest.current = references;
  const keys = references.map((reference) =>
    reference?.uri === undefined ? undefined : referenceKey(reference),
  );
  const named = keys.map((key) => key ?? '').join('\0');
  // why: What one resolver gave stays with it; another resolver is asked afresh.
  const [given, setGiven] = useState<{ resolve?: ResolveMedia; srcs: Map<string, string | null> }>({
    srcs: new Map(),
  });
  useEffect(() => {
    // why: `named` is every reference's name; with none named, nothing is asked.
    if (named.replaceAll('\0', '') === '') return;
    let live = true;
    const give = (key: string, src: string | null) =>
      live &&
      setGiven((now) => {
        const srcs = new Map(now.resolve === resolve ? now.srcs : undefined);
        srcs.set(key, src);
        return { ...(resolve ? { resolve } : {}), srcs };
      });
    for (const reference of latest.current) {
      if (reference?.type === undefined || reference.mimeType === undefined) continue;
      if (reference.uri === undefined) continue;
      const key = referenceKey(reference);
      if (!resolve) {
        give(key, null);
        continue;
      }
      if (addressOf(resolve, key) !== undefined) continue;
      Promise.resolve()
        .then(() => resolve(reference))
        .then(
          (src) => {
            if (src) keepAddress(resolve, key, src);
            give(key, src ?? null);
          },
          () => give(key, null),
        );
    }
    return () => {
      live = false;
    };
  }, [resolve, named]);
  return keys.map((key) => {
    if (key === undefined) return null;
    const kept = addressOf(resolve, key);
    if (kept !== undefined) return kept;
    return given.resolve === resolve ? given.srcs.get(key) : undefined;
  });
}

/** A reference shown as the file it names, when nothing resolves it to show. */
export function MediaFileToken({ reference }: { reference: MediaReference }) {
  return <Token label={mediaFileName(reference.uri)} description={reference.mimeType} />;
}
