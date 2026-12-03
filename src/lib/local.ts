// Local persistence in IndexedDB: image cache, pending changes (outbox) and
// scan drafts. Everything here is a cache or a queue: GitHub is the source of truth.

import { createStore, del, get, set, clear } from 'idb-keyval';
import type { Bag, Item, Outfit, Wear } from './types';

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
  | { kind: 'outfit-delete'; id: string; paths: string[]; at: number }
  | { kind: 'bag-upsert'; bag: Bag; at: number }
  | { kind: 'bag-delete'; id: string; at: number }
  | { kind: 'wear-upsert'; wear: Wear; at: number }
  | { kind: 'wear-delete'; id: string; at: number };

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
  /** Photos were added while tagging was running: tag again afterwards. */
  retagQueued?: boolean;
  /** Image came from a shop website rather than the camera. */
  fromWeb?: boolean;
  /** Going to the wishlist, not the wardrobe. */
  wish?: boolean;
  /** Fields the user edited by hand (AI results never overwrite these). */
  touched: string[];
  createdAt: number;
}

type LegacyDraft = Draft & { photo?: Blob; thumb?: Blob; aiImage?: Blob; photoStatus?: string; photoError?: string };

export async function loadDrafts(): Promise<Draft[]> {
  const raw = (await get<LegacyDraft[]>('drafts', state).catch(() => undefined)) ?? [];
  // Drafts saved by an older version had a single photo.
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  return raw.map(({ photo, thumb, aiImage, photoStatus: _s, photoError: _e, ...d }) => ({
    ...d,
    item: { ...d.item, extraPhotos: d.item.extraPhotos ?? [] },
    files: d.files ?? (photo && thumb ? { [d.item.photo]: photo, [d.item.thumb]: thumb } : {}),
    aiImages: d.aiImages ?? (aiImage ? { [d.item.photo]: aiImage } : {}),
  }));
}
export async function saveDrafts(drafts: Draft[]) {
  await set('drafts', drafts, state);
}

export async function clearLocalState() {
  await del('outbox', state);
  await del('drafts', state);
}

// ---------------------------------------------------------------------------
// Try-on: your full-body photos (poses) stay on this device (never committed).

export interface Pose {
  id: string;
  photo: Blob;
}

export const MAX_POSES = 8;

/** Your try-on photos, default first. */
export async function loadPoses(): Promise<Pose[]> {
  const poses = await get<Pose[]>('myPoses', state).catch(() => undefined);
  if (poses) return poses;
  // Older versions kept a single photo.
  const single = await get<Blob>('myPhoto', state).catch(() => undefined);
  return single ? [{ id: 'pose-1', photo: single }] : [];
}

export async function savePoses(poses: Pose[]) {
  await set('myPoses', poses.slice(0, MAX_POSES), state);
  await del('myPhoto', state).catch(() => undefined);
}
