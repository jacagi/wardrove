// Getting product photos from shop websites: clipboard, image address, and
// the Android share sheet (see public/share-target.js).

export class WebImageError extends Error {
  readonly kind: 'blocked' | 'not-image' | 'http' | 'empty' | 'unsupported';
  constructor(kind: WebImageError['kind'], message: string) {
    super(message);
    this.name = 'WebImageError';
    this.kind = kind;
  }
}

/** First http(s) URL in a piece of text (shared text often wraps the link). */
export function extractUrl(text: string | null | undefined): string | undefined {
  const m = text?.match(/https?:\/\/[^\s<>"']+/i);
  return m?.[0].replace(/[),.;!?]+$/, '');
}

export function isHttpUrl(s: string): boolean {
  try {
    const u = new URL(s.trim());
    return u.protocol === 'https:' || u.protocol === 'http:';
  } catch {
    return false;
  }
}

/**
 * Public image proxy used when a shop does not allow downloads from other
 * sites (CORS) or blocks hotlinking. Only the image address is sent to it.
 */
export const IMAGE_PROXY = 'https://wsrv.nl/?url=';

async function fetchImage(url: string, f: typeof fetch): Promise<Blob> {
  let res: Response;
  try {
    res = await f(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
  } catch {
    throw new WebImageError(
      'blocked',
      'This website does not let apps download its images. Copy the photo itself (press and hold it, then Copy) and tap “Paste image”, or save it to your photos.',
    );
  }
  if (!res.ok) throw new WebImageError('http', `The website answered ${res.status} for that address.`);
  const blob = await res.blob();
  const type = (res.headers.get('content-type') ?? blob.type).toLowerCase();
  if (!type.startsWith('image/')) {
    throw new WebImageError(
      'not-image',
      'That link is a web page, not an image. Press and hold the product photo and choose “Copy image address” (or Copy).',
    );
  }
  return blob;
}

/**
 * Download an image from its address. Tries directly first; if the shop
 * blocks it, tries once more through the image proxy.
 */
export async function downloadImage(url: string, f: typeof fetch = fetch): Promise<Blob> {
  const target = url.trim();
  try {
    return await fetchImage(target, f);
  } catch (e) {
    if (!(e instanceof WebImageError) || (e.kind !== 'blocked' && e.kind !== 'http')) throw e;
    try {
      return await fetchImage(IMAGE_PROXY + encodeURIComponent(target), f);
    } catch {
      throw e; // report the original problem
    }
  }
}

export interface ClipboardContent {
  images: Blob[];
  text?: string;
}

/** Read an image (or text) from the clipboard. Must be called from a tap. */
export async function readClipboard(): Promise<ClipboardContent> {
  const clip = navigator.clipboard;
  if (!clip) throw new WebImageError('unsupported', 'This browser cannot read the clipboard.');
  if (typeof clip.read === 'function') {
    const items = await clip.read();
    const images: Blob[] = [];
    let text: string | undefined;
    for (const item of items) {
      const imgType = item.types.find((t) => t.startsWith('image/'));
      if (imgType) images.push(await item.getType(imgType));
      else if (!text && item.types.includes('text/plain')) {
        text = await (await item.getType('text/plain')).text();
      }
    }
    return { images, text };
  }
  return { images: [], text: await clip.readText() };
}

/** Images pasted with Ctrl/Cmd+V (desktop, iPad keyboard). */
export function imagesFromPasteEvent(e: ClipboardEvent): Blob[] {
  return Array.from(e.clipboardData?.files ?? []).filter((f) => f.type.startsWith('image/'));
}

const SHARE_CACHE = 'wardrove-share';

/** Take what was shared into the app via the Android share sheet (once). */
export async function takeSharedPayload(): Promise<{ files: Blob[]; text: string } | undefined> {
  if (!('caches' in globalThis)) return undefined;
  const cache = await caches.open(SHARE_CACHE);
  const meta = await cache.match('meta');
  if (!meta) return undefined;
  const { count, text } = (await meta.json()) as { count: number; text: string };
  const files: Blob[] = [];
  for (let i = 0; i < count; i++) {
    const r = await cache.match(`file-${i}`);
    if (r) files.push(await r.blob());
  }
  await caches.delete(SHARE_CACHE);
  return { files, text };
}
