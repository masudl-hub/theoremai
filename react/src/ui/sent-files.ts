import type { MediaInputKind } from '@theoremjs/agents';
import type { TranscriptBlock } from '@theoremjs/agents/interface';
import { type MediaReference, useResolvedMediaList } from './tool-media.tsx';

/** A file the person sent: its bytes (`data`) while the page has them, or the app's saved `uri`. */
export type SentFile = Pick<
  Extract<TranscriptBlock, { kind: 'user-attachment' | 'user-voice' }>,
  'name' | 'mimeType' | 'data' | 'uri' | 'type' | 'metadata'
>;

/**
 * A file the chat shows, the person's or the reply's: its bytes, or a saved `uri`. A reply's file
 * also says what it shows and whether a tool sent it.
 */
export type ChatFile = Omit<SentFile, 'name'> &
  Pick<Extract<TranscriptBlock, { kind: 'media' }>, 'description' | 'fromTool' | 'sent'>;

/** `data` as an address the page can show, or `undefined` without it. */
export function dataUrl(mimeType: string, data?: string): string | undefined {
  return data === undefined ? undefined : `data:${mimeType};base64,${data}`;
}

/** The reference a saved file is found by; `kind` names its media when the file does not. */
export function sentReference(file: ChatFile, uri: string, kind: MediaInputKind): MediaReference {
  return {
    type: file.type ?? kind,
    mimeType: file.mimeType,
    uri,
    ...(file.description === undefined ? {} : { description: file.description }),
    ...(file.metadata ? { metadata: file.metadata } : {}),
  };
}

/**
 * Where each of `files` can be shown from: its bytes, or what the app's resolver makes of its saved
 * address (`undefined` while it resolves, `null` when nothing does).
 */
export function useSentFileSrcs(files: readonly ChatFile[]): {
  srcs: (string | null | undefined)[];
  references: (MediaReference | undefined)[];
} {
  const references = files.map((file) =>
    file.uri === undefined ? undefined : sentReference(file, file.uri, 'document'),
  );
  const resolved = useResolvedMediaList(references);
  const srcs = files.map((file, at) =>
    file.uri === undefined ? (dataUrl(file.mimeType, file.data) ?? null) : resolved[at],
  );
  return { srcs, references };
}
