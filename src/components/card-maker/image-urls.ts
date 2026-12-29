/**
 * One object URL per image Blob, made once and kept while the draft has the image: the box editor ties its selection
 * and undo to the URL, so the same image must keep the same URL from render to render.
 */
const urls = new Map<Blob, string>();

export function imageUrl(blob: Blob): string {
  let url = urls.get(blob);
  if (url === undefined) {
    url = URL.createObjectURL(blob);
    urls.set(blob, url);
  }
  return url;
}

/** Revokes the URLs of the images the draft no longer has (replaced, removed, another set opened). */
export function releaseImageUrls(kept: Iterable<Blob>): void {
  const keep = new Set(kept);
  for (const [blob, url] of urls)
    if (!keep.has(blob)) {
      URL.revokeObjectURL(url);
      urls.delete(blob);
    }
}
