import { looksLikeImport, parseImport } from '../lib/importText';
import { downloadImage, extractUrl, readClipboard } from '../lib/webimage';
import { app } from '../state/app';
import { go } from './hooks';

const openDrafts = (ids: string[], replace: boolean) => go(ids.length === 1 ? `/scan/${ids[0]}` : '/scan', replace);

/** Create drafts from pasted "Paste from Claude" text and open them. Throws a friendly error. */
export function importText(text: string, replace = true) {
  openDrafts(app.importDrafts(parseImport(text)), replace);
}

/** Session key used to pre-fill the product link on "Add from the web". */
export const PENDING_LINK_KEY = 'wardrove.pendingLink';

/**
 * Start new item(s) from whatever is on the clipboard: photos, a Claude
 * answer, an image address or a product link. Must be called from a tap.
 * Throws an Error with a friendly message when there is nothing usable.
 */
export async function startFromClipboard(): Promise<void> {
  let clip;
  try {
    clip = await readClipboard();
  } catch (e) {
    throw new Error(
      (e as Error).name === 'NotAllowedError'
        ? 'Clipboard access was blocked. Tap Paste again and allow it when asked.'
        : 'This browser cannot read the clipboard.',
    );
  }
  await startFromPasted(clip.images, clip.text);
}

/** Same as startFromClipboard, for content from a paste event (Cmd/Ctrl+V). */
export async function startFromPasted(images: Blob[], text?: string): Promise<void> {
  if (images.length) {
    openDrafts(await app.addPhotos(images), false);
    return;
  }
  if (looksLikeImport(text)) {
    importText(text!, false);
    return;
  }
  const url = extractUrl(text);
  if (url) {
    try {
      // The address of an image (press and hold → Copy image address).
      openDrafts(await app.addPhotos([await downloadImage(url)], { fromWeb: true }), false);
    } catch {
      // A product page (or a shop that blocks downloads): continue on "Add from the web".
      try {
        sessionStorage.setItem(PENDING_LINK_KEY, url);
      } catch {
        /* ignore */
      }
      go('/add');
    }
    return;
  }
  throw new Error('Nothing to paste. Copy a photo first (press and hold it → Copy), then tap Paste.');
}
