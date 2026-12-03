import { useEffect, useState, useSyncExternalStore } from 'react';
import { app, type AppState } from '../state/app';

export function useApp(): AppState {
  return useSyncExternalStore(app.subscribe, app.getState);
}

/** Object URL for a file in the data repo (or a pending local one). */
export function useRepoImage(path: string | undefined, version?: unknown): string | undefined {
  const [url, setUrl] = useState<string>();
  const [prevPath, setPrevPath] = useState(path);
  if (prevPath !== path) {
    setPrevPath(path);
    setUrl(undefined);
  }
  useEffect(() => {
    if (!path) return;
    let alive = true;
    app
      .imageUrl(path)
      .then((u) => alive && setUrl(u))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [path, version]);
  return url;
}

const blobUrls = new WeakMap<Blob, string>();

/** Object URL for a local Blob (one URL per Blob, kept for the page lifetime). */
export function useBlobUrl(blob: Blob | undefined): string | undefined {
  if (!blob) return undefined;
  let url = blobUrls.get(blob);
  if (!url) {
    url = URL.createObjectURL(blob);
    blobUrls.set(blob, url);
  }
  return url;
}

export type Route =
  | { name: 'home' }
  | { name: 'item'; id: string }
  | { name: 'scan' }
  | { name: 'add'; shared: boolean }
  | { name: 'outfits' }
  | { name: 'import' }
  | { name: 'luggage' }
  | { name: 'bag'; id: string }
  | { name: 'outfit'; id: string; withItem?: string }
  | { name: 'draft'; id: string }
  | { name: 'settings' }
  | { name: 'camera' }
  | { name: 'tags' }
  | { name: 'worn' }
  | { name: 'stats' }
  | { name: 'reclassify' }
  | { name: 'wishlist' }
  | { name: 'wishAdd' };

function parse(hash: string): Route {
  const parts = hash.replace(/^#\/?/, '').split('/').filter(Boolean).map(decodeURIComponent);
  if (parts[0] === 'item' && parts[1]) return { name: 'item', id: parts[1] };
  if (parts[0] === 'scan' && parts[1]) return { name: 'draft', id: parts[1] };
  if (parts[0] === 'scan') return { name: 'scan' };
  if (parts[0] === 'settings') return { name: 'settings' };
  if (parts[0] === 'camera') return { name: 'camera' };
  if (parts[0] === 'tags') return { name: 'tags' };
  if (parts[0] === 'stats') return { name: 'stats' };
  if (parts[0] === 'reclassify') return { name: 'reclassify' };
  if (parts[0] === 'wishlist') return { name: 'wishlist' };
  if (parts[0] === 'wish' && parts[1] === 'add') return { name: 'wishAdd' };
  // #/today, and #/worn from before the tab was renamed.
  if (parts[0] === 'worn' || parts[0] === 'today') return { name: 'worn' };
  if (parts[0] === 'add') return { name: 'add', shared: parts[1] === 'shared' };
  if (parts[0] === 'outfits') return { name: 'outfits' };
  if (parts[0] === 'import') return { name: 'import' };
  if (parts[0] === 'luggage') return { name: 'luggage' };
  if (parts[0] === 'bag' && parts[1]) return { name: 'bag', id: parts[1] };
  if (parts[0] === 'outfit' && parts[1]) return { name: 'outfit', id: parts[1], withItem: parts[2] };
  return { name: 'home' };
}

export function useRoute(): Route {
  const hash = useSyncExternalStore(
    (cb) => {
      window.addEventListener('hashchange', cb);
      return () => window.removeEventListener('hashchange', cb);
    },
    () => window.location.hash,
  );
  return parse(hash);
}

export function go(path: string, replace = false) {
  const hash = `#${path}`;
  if (replace) window.location.replace(hash);
  else window.location.hash = hash;
}

/** Go back if we came from inside the app, otherwise to `fallback`. */
export function back(fallback = '/') {
  if (window.history.length > 1) window.history.back();
  else go(fallback, true);
}

let scrollLocks = 0;

/**
 * Stop the page behind a full-screen overlay (editor, camera, picker) from
 * scrolling and showing its scroll bar. Counted, so nested overlays work.
 */
export function useScrollLock() {
  useEffect(() => {
    if (scrollLocks++ === 0) document.documentElement.classList.add('scroll-locked');
    return () => {
      if (--scrollLocks === 0) document.documentElement.classList.remove('scroll-locked');
    };
  }, []);
}
