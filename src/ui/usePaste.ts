import { useEffect } from 'react';
import { imagesFromPasteEvent } from '../lib/webimage';
import { startFromClipboard, startFromPasted } from './importNav';

/** Tap handler for a "Paste" button: start new item(s) from the clipboard. */
export async function pasteNewItem() {
  try {
    await startFromClipboard();
  } catch (e) {
    alert((e as Error).message);
  }
}

/** Cmd/Ctrl+V anywhere on the page (outside text fields) starts new item(s). */
export function usePasteToAdd() {
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const target = e.target;
      if (target instanceof Element && target.closest('input, textarea, select, [contenteditable="true"]')) return;
      const images = imagesFromPasteEvent(e);
      const text = e.clipboardData?.getData('text/plain');
      if (!images.length && !text) return;
      e.preventDefault();
      startFromPasted(images, text).catch((err: Error) => alert(err.message));
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, []);
}
