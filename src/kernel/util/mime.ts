/** Lower-case `type/subtype`, parameters removed. */
export function mimeEssence(mime: string): string {
  return (mime.split(';')[0] ?? '').trim().toLowerCase();
}

/** The type a file goes out under: its essence, with `image/jpg` by its registered name. */
export function sentMimeType(mimeType: string): string {
  const essence = mimeEssence(mimeType);
  return essence === 'image/jpg' ? 'image/jpeg' : essence;
}
