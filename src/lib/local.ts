// Local persistence in IndexedDB: image cache, pending changes (outbox) and
// scan drafts. Everything here is a cache or a queue: GitHub is the source of truth.

import { createStore, del, get, set, clear } from 'idb-keyval';
import type { Item } from './types';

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
  | { kind: 'upsert'; item: Item; photo?: Blob; thumb?: Blob; at: number }
  | { kind: 'delete'; id: string; paths: string[]; at: number };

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
  photo: Blob;
  thumb: Blob;
  /** Smaller JPEG sent to Claude for tagging. */
  aiImage: Blob;
  tagStatus: TagStatus;
  tagError?: string;
  /** Image came from a shop website rather than the camera. */
  fromWeb?: boolean;
  /** Fields the user edited by hand (AI results never overwrite these). */
  touched: string[];
  createdAt: number;
}

export async function loadDrafts(): Promise<Draft[]> {
  return (await get<Draft[]>('drafts', state).catch(() => undefined)) ?? [];
}
export async function saveDrafts(drafts: Draft[]) {
  await set('drafts', drafts, state);
}

export async function clearLocalState() {
  await del('outbox', state);
  await del('drafts', state);
}
