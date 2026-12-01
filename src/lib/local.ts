// Local persistence in IndexedDB: image cache, pending changes (outbox) and
// scan drafts. Everything here is a cache or a queue: GitHub is the source of truth.

import { createStore, del, get, set, clear } from 'idb-keyval';
import type { Item, Outfit } from './types';

const blobs = createStore('wardrove-blobs', 'blobs');
const state = createStore('wardrove-state', 'state');

export const blobCache = {
  get: (sha: string) => get<Blob>(sha, blobs),
  set: (sha: string, blob: Blob) => set(sha, blob, blobs),
};

export async function clearBlobCache() {
  await clear(blobs);
}

// ---------------------------------------------------------------------------
// Outbox: changes saved on the phone but not yet committed to GitHub.

export type PendingOp =
  | {
      kind: 'upsert';
      item: Item;
      /** New image files to write, by repo path. */
      files?: Record<string, Blob>;
      /** Image files no longer used by the item. */
      removed?: string[];
      /** @deprecated older outbox entries: blobs for item.photo / item.thumb. */
      photo?: Blob;
      thumb?: Blob;
      at: number;
    }
  | { kind: 'delete'; id: string; paths: string[]; at: number }
  | {
      kind: 'outfit-upsert';
      outfit: Outfit;
      files?: Record<string, Blob>;
      removed?: string[];
      at: number;
    }
  | { kind: 'outfit-delete'; id: string; paths: string[]; at: number };

export async function loadOutbox(): Promise<PendingOp[]> {
  return (await get<PendingOp[]>('outbox', state).catch(() => undefined)) ?? [];
}
export async function saveOutbox(ops: PendingOp[]) {
  await set('outbox', ops, state);
}

// ---------------------------------------------------------------------------
// Drafts: scanned photos waiting for review.

export type TagStatus = 'pending' | 'running' | 'done' | 'error' | 'skipped';

export interface Draft {
  id: string;
  item: Item;
  /** Photo and thumbnail blobs by repo path, for every photo of the draft. */
  files: Record<string, Blob>;
  /** Smaller JPEGs sent to Claude for tagging, by photo path. */
  aiImages: Record<string, Blob>;
  tagStatus: TagStatus;
  tagError?: string;
  /** Details came from a "Paste from Claude" block (no AI tagging needed). */
  imported?: boolean;
  /** Imported drafts: product photo download state. */
  photoStatus?: 'loading' | 'failed' | 'missing';
  photoError?: string;
  /** Photos were added while tagging was running: tag again afterwards. */
  retagQueued?: boolean;
  /** Image came from a shop website rather than the camera. */
  fromWeb?: boolean;
  /** Fields the user edited by hand (AI results never overwrite these). */
  touched: string[];
  createdAt: number;
}

type LegacyDraft = Draft & { photo?: Blob; thumb?: Blob; aiImage?: Blob };

export async function loadDrafts(): Promise<Draft[]> {
  const raw = (await get<LegacyDraft[]>('drafts', state).catch(() => undefined)) ?? [];
  // Drafts saved by an older version had a single photo.
  return raw.map(({ photo, thumb, aiImage, ...d }) => ({
    ...d,
    item: { ...d.item, extraPhotos: d.item.extraPhotos ?? [] },
    files: d.files ?? (photo && thumb ? { [d.item.photo]: photo, [d.item.thumb]: thumb } : {}),
    aiImages: d.aiImages ?? (aiImage ? { [d.item.photo]: aiImage } : {}),
    // A photo download cut short by closing the app.
    ...(d.photoStatus === 'loading' ? { photoStatus: 'failed' as const, photoError: 'The download was interrupted.' } : {}),
  }));
}
export async function saveDrafts(drafts: Draft[]) {
  await set('drafts', drafts, state);
}

export async function clearLocalState() {
  await del('outbox', state);
  await del('drafts', state);
}
