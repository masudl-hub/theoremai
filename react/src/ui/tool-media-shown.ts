import type { LabelText } from './labels.ts';

/**
 * The media a tool returned that the chat shows: `sent`, what the tool sent to the person (a
 * consumer chat); `all`, every piece the model read as well (an evaluation view). Media a model
 * generated and files a person attached always show.
 */
export type ToolMediaShown = 'sent' | 'all';

/** Whether a tool's piece of media shows under `shown`: under `sent`, only what the tool sent. */
export function toolMediaShows(
  block: { fromTool?: true; sent?: true },
  shown: ToolMediaShown,
): boolean {
  return shown === 'all' || !block.fromTool || block.sent === true;
}

/**
 * Whether a model generated the reply's file, rather than a tool returning it. A saved file may
 * keep only `sent`, which is a tool's mark too.
 */
export function modelGenerated(file: { fromTool?: true; sent?: true }): boolean {
  return !file.fromTool && !file.sent;
}

/** The last segment of a reference, the name it reads as; the whole reference when it has none. */
export function mediaFileName(uri: string): string {
  const path = uri.split(/[?#]/)[0] ?? uri;
  const last = path.split('/').filter(Boolean).at(-1);
  try {
    return last ? decodeURIComponent(last) : uri;
  } catch {
    return last ?? uri;
  }
}

/** What a reply's picture or video is called, and what the press that opens it says where that differs. */
export type ReplyFileName = {
  name: string;
  /** What its kind is called: its name where it has no description. */
  kind: string;
  openLabel?: string;
};

const GENERATED = {
  image: '@theorem.transcript.generated_image',
  video: '@theorem.transcript.generated_video',
} as const;
const RETURNED = {
  image: '@theorem.transcript.image',
  video: '@theorem.transcript.video',
} as const;

/** A reply's picture or video, as `replyFileName` reads it. */
export type NamedFile = { mimeType: string; description?: string; fromTool?: true; sent?: true };

/** The reply's picture or video by its description, else by its kind and whether a model made it. */
export function replyFileName(t: LabelText, file: NamedFile): ReplyFileName {
  const type = file.mimeType.startsWith('image/') ? 'image' : 'video';
  const isGenerated = modelGenerated(file);
  const kind = t((isGenerated ? GENERATED : RETURNED)[type]);
  const description = file.description?.trim();
  if (description) return { name: description, kind };
  if (type === 'image' && isGenerated) {
    return { name: kind, kind, openLabel: t('@theorem.transcript.open_generated_image') };
  }
  return { name: kind, kind };
}
