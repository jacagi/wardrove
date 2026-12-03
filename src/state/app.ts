// App state outside React: GitHub store, outbox sync, scan drafts, AI tagging.
// Components read it via useApp() (useSyncExternalStore).

import { GitHubStore, describeGitHubError, GitHubError, type Snapshot } from '../lib/github';
import { isConfigured, loadConfig, saveConfig, type Config } from '../lib/config';
import {
  blobCache,
  clearLocalState,
  loadDrafts,
  loadOutbox,
  saveDrafts,
  saveOutbox,
  type Draft,
  type PendingOp,
} from '../lib/local';
import { applyOps, commitMessage, filesForOps } from '../lib/ops';
import { processPhoto } from '../lib/images';
import { itemFromImport, type ImportedItem } from '../lib/importText';
import { tagsByUse } from '../lib/tags';
import { typesInUse } from '../lib/vocab';
import { localDate } from '../lib/wears';
import {
  allPhotos,
  blankItem,
  newItemId,
  newPhotoRef,
  withMainPhoto,
  withReplacedPhoto,
  withoutPhoto,
  type Item,
  type Bag,
  type Outfit,
  type PhotoRef,
  type Wear,
  newWearId,
} from '../lib/types';

export type LoadStatus = 'unconfigured' | 'loading' | 'ready' | 'error';

export interface AppState {
  config: Config;
  status: LoadStatus;
  loadError?: string;
  snapshot?: Snapshot;
  /** Remote wardrobe with pending local changes applied. */
  items: Item[];
  outfits: Outfit[];
  bags: Bag[];
  /** Wear log, oldest first. */
  wears: Wear[];
  pendingIds: ReadonlySet<string>;
  outboxSize: number;
  syncing: boolean;
  syncError?: string;
  drafts: Draft[];
  processing: number;
}

type Listener = () => void;

const MAX_OPS_PER_COMMIT = 25;

export class App {
  private state: AppState;
  private listeners = new Set<Listener>();
  private store: GitHubStore | undefined;
  private outbox: PendingOp[] = [];
  private syncTimer: ReturnType<typeof setTimeout> | undefined;
  private syncBackoff = 0;
  /** Number of outbox ops being committed right now. */
  private inFlight = 0;
  private tagging = new Set<string>();
  private objectUrls = new Map<string, string>();

  constructor() {
    const config = loadConfig();
    this.state = {
      config,
      status: isConfigured(config) ? 'loading' : 'unconfigured',
      items: [],
      outfits: [],
      bags: [],
      wears: [],
      pendingIds: new Set(),
      outboxSize: 0,
      syncing: false,
      drafts: [],
      processing: 0,
    };
  }

  // ---- subscription -------------------------------------------------------
  subscribe = (l: Listener) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  getState = () => this.state;
  private set(patch: Partial<AppState>) {
    this.state = { ...this.state, ...patch };
    for (const l of this.listeners) l();
  }
  private recompute(extra: Partial<AppState> = {}) {
    const base = extra.snapshot ?? this.state.snapshot;
    const data = base ? applyOps(base, this.outbox) : undefined;
    const pendingIds = new Set(
      this.outbox.map((o) =>
        o.kind === 'upsert'
          ? o.item.id
          : o.kind === 'outfit-upsert'
            ? o.outfit.id
            : o.kind === 'bag-upsert'
              ? o.bag.id
              : o.kind === 'wear-upsert'
                ? o.wear.id
                : o.id,
      ),
    );
    this.set({
      ...extra,
      items: data?.wardrobe.items ?? [],
      outfits: data?.outfits.outfits ?? [],
      bags: data?.luggage.bags ?? [],
      wears: [...(data?.wears.wears ?? [])].sort(
        (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt),
      ),
      pendingIds,
      outboxSize: this.outbox.length,
    });
  }

  // ---- lifecycle ----------------------------------------------------------
  async start() {
    this.outbox = await loadOutbox();
    const drafts = await loadDrafts();
    this.recompute({ drafts });
    window.addEventListener('online', () => this.scheduleSync(0));
    if (isConfigured(this.state.config)) await this.reload();
    this.pumpTagging();
  }

  private makeStore(c: Config) {
    return new GitHubStore({
      owner: c.owner.trim(),
      repo: c.repo.trim(),
      token: c.token.trim(),
      branch: c.branch.trim() || undefined,
      blobCache,
    });
  }

  async reload() {
    const { config } = this.state;
    if (!isConfigured(config)) {
      this.set({ status: 'unconfigured' });
      return;
    }
    this.store ??= this.makeStore(config);
    if (!this.state.snapshot) this.set({ status: 'loading', loadError: undefined });
    try {
      const snapshot = await this.store.load();
      this.recompute({ snapshot, status: 'ready', loadError: undefined });
      this.scheduleSync(0);
    } catch (e) {
      this.set({
        status: this.state.snapshot ? 'ready' : 'error',
        loadError: describeGitHubError(e),
      });
    }
  }

  /** Validate a config against GitHub without saving it. */
  async testConfig(c: Config): Promise<string> {
    const s = this.makeStore(c);
    const info = await s.repoInfo();
    if (!info.canPush) throw new Error('The token can read but not write this repository.');
    return `Connected to ${info.fullName}${info.private ? ' (private)' : ' (⚠ public!)'}`;
  }

  async updateConfig(c: Config) {
    const prev = this.state.config;
    saveConfig(c);
    const repoChanged =
      prev.owner !== c.owner || prev.repo !== c.repo || prev.token !== c.token || prev.branch !== c.branch;
    this.set({ config: c });
    if (repoChanged) {
      this.store = undefined;
      this.set({ snapshot: undefined, items: [] });
      await this.reload();
    }
    this.pumpTagging();
  }

  async resetLocal() {
    await clearLocalState();
    this.outbox = [];
    this.recompute({ drafts: [] });
  }

  // ---- images -------------------------------------------------------------
  /** Object URL for a repo path (pending local blob first, then GitHub). */
  async imageUrl(path: string): Promise<string | undefined> {
    for (let i = this.outbox.length - 1; i >= 0; i--) {
      const op = this.outbox[i];
      let blob: Blob | undefined;
      if (op.kind === 'outfit-upsert') blob = op.files?.[path];
      else if (op.kind === 'upsert')
        blob = op.files?.[path] ?? (op.item.photo === path ? op.photo : op.item.thumb === path ? op.thumb : undefined);
      if (blob) return this.urlFor(`local:${op.at}:${path}`, blob);
    }
    const sha = this.state.snapshot?.paths.get(path);
    if (!sha || !this.store) return undefined;
    const cached = this.objectUrls.get(sha);
    if (cached) return cached;
    const blob = await this.store.readBlob(sha);
    return this.urlFor(sha, blob);
  }

  private urlFor(key: string, blob: Blob) {
    let url = this.objectUrls.get(key);
    if (!url) {
      url = URL.createObjectURL(blob);
      this.objectUrls.set(key, url);
    }
    return url;
  }

  // ---- edits --------------------------------------------------------------
  private async enqueue(op: PendingOp) {
    let outbox = this.outbox;
    if (op.kind === 'bag-upsert') {
      // Packing taps on the same bag: keep only the latest version, except in
      // the batch that is being committed right now.
      const id = op.bag.id;
      outbox = outbox.filter((o, i) => i < this.inFlight || !(o.kind === 'bag-upsert' && o.bag.id === id));
    }
    this.outbox = [...outbox, op];
    // Update the screen first, so a quick second tap builds on this change.
    this.recompute();
    await saveOutbox(this.outbox);
    this.scheduleSync(1500);
  }

  /** Queue an item save, with any new image files and paths to delete. */
  async saveItem(item: Item, files?: Record<string, Blob>, removed?: string[]) {
    const updated = { ...item, updatedAt: new Date().toISOString() };
    await this.enqueue({ kind: 'upsert', item: updated, files, removed, at: Date.now() });
  }

  // ---- wear log -------------------------------------------------------------
  /** Log a look as worn on a day (today by default). Returns the new entry. */
  async logWear(itemIds: string[], opts: { date?: string; outfitId?: string } = {}): Promise<Wear | undefined> {
    const ids = [...new Set(itemIds)];
    if (!ids.length) return undefined;
    const wear: Wear = {
      id: newWearId(),
      date: opts.date ?? localDate(),
      itemIds: ids,
      outfitId: opts.outfitId ?? '',
      createdAt: new Date().toISOString(),
    };
    await this.enqueue({ kind: 'wear-upsert', wear, at: Date.now() });
    return wear;
  }

  async saveWear(wear: Wear) {
    await this.enqueue({ kind: 'wear-upsert', wear, at: Date.now() });
  }

  async deleteWear(id: string) {
    await this.enqueue({ kind: 'wear-delete', id, at: Date.now() });
  }

  /**
   * Ask Claude to classify a saved garment again from its photos (up to 3),
   * with what you wrote as a hint. Returns the suggestion; nothing is saved.
   */
  async reclassify(item: Item, signal?: AbortSignal) {
    const { anthropicKey, model } = this.state.config;
    if (!anthropicKey) throw new Error('Add an Anthropic API key in Settings first.');
    const images: Blob[] = [];
    for (const ref of allPhotos(item).slice(0, 3)) {
      const url = await this.imageUrl(ref.photo);
      if (!url) continue;
      const blob = await (await fetch(url)).blob();
      images.push((await processPhoto(blob)).aiImage);
    }
    if (!images.length) throw new Error('This garment has no photo to look at.');
    const others = this.state.items.filter((i) => i.id !== item.id);
    const hint = [
      `name: ${item.name}`,
      item.brand && `brand: ${item.brand}`,
      item.size && `size: ${item.size}`,
      item.material && `material: ${item.material}`,
      item.subcategory && `type: ${item.subcategory}`,
      item.notes && `notes: ${item.notes}`,
    ]
      .filter(Boolean)
      .join('\n');
    const { tagPhoto } = await import('../lib/tagger');
    return tagPhoto(images, {
      apiKey: anthropicKey,
      model,
      signal,
      link: item.link,
      hint,
      knownTypes: typesInUse(others).map((t) => t.type),
      knownTags: tagsByUse(others),
    });
  }

  /** Save several garments at once (tidy-up, renaming a tag). They sync in as few commits as possible. */
  async saveItems(items: Item[]) {
    if (!items.length) return;
    const at = Date.now();
    const updatedAt = new Date().toISOString();
    this.outbox = [...this.outbox, ...items.map((item): PendingOp => ({ kind: 'upsert', item: { ...item, updatedAt }, at }))];
    this.recompute();
    await saveOutbox(this.outbox);
    this.scheduleSync(1500);
  }

  async deleteItem(item: Item) {
    await this.enqueue({
      kind: 'delete',
      id: item.id,
      paths: allPhotos(item).flatMap((p) => [p.photo, p.thumb]),
      at: Date.now(),
    });
  }

  async saveBag(bag: Bag) {
    await this.enqueue({ kind: 'bag-upsert', bag: { ...bag, updatedAt: new Date().toISOString() }, at: Date.now() });
  }

  async deleteBag(bag: Bag) {
    await this.enqueue({ kind: 'bag-delete', id: bag.id, at: Date.now() });
  }

  async saveOutfit(outfit: Outfit, files?: Record<string, Blob>, removed?: string[]) {
    const updated = { ...outfit, updatedAt: new Date().toISOString() };
    await this.enqueue({ kind: 'outfit-upsert', outfit: updated, files, removed, at: Date.now() });
  }

  async deleteOutfit(outfit: Outfit) {
    await this.enqueue({
      kind: 'outfit-delete',
      id: outfit.id,
      paths: outfit.photos.flatMap((p) => [p.photo, p.thumb]),
      at: Date.now(),
    });
  }

  /** Resize photos for an existing item; returns the refs and the files to upload. */
  async preparePhotos(itemId: string, blobs: Blob[]) {
    const refs: PhotoRef[] = [];
    const files: Record<string, Blob> = {};
    for (const blob of blobs) {
      const { photo, thumb } = await processPhoto(blob);
      const ref = newPhotoRef(itemId);
      refs.push(ref);
      files[ref.photo] = photo;
      files[ref.thumb] = thumb;
    }
    return { refs, files };
  }

  // ---- sync ---------------------------------------------------------------
  scheduleSync(delayMs: number) {
    clearTimeout(this.syncTimer);
    this.syncTimer = setTimeout(() => void this.sync(), delayMs);
  }

  async sync() {
    if (this.state.syncing || !this.outbox.length || !this.store) return;
    if (!this.state.snapshot) return; // wait for the initial load
    const batch = this.outbox.slice(0, MAX_OPS_PER_COMMIT);
    this.inFlight = batch.length;
    this.set({ syncing: true });
    try {
      const before = this.state.snapshot;
      const snapshot = await this.store.commit(
        commitMessage(batch, before),
        (d) => applyOps(d, batch),
        filesForOps(batch),
      );
      // Ops in the batch are never removed or reordered while syncing (see
      // enqueue), so the batch is still at the front.
      this.inFlight = 0;
      this.outbox = this.outbox.slice(batch.length);
      await saveOutbox(this.outbox);
      this.syncBackoff = 0;
      this.recompute({ snapshot, syncing: false, syncError: undefined });
      if (this.outbox.length) this.scheduleSync(0);
    } catch (e) {
      this.syncBackoff = Math.min(300, this.syncBackoff ? this.syncBackoff * 2 : 15);
      const wait =
        e instanceof GitHubError && e.retryAfterSeconds ? e.retryAfterSeconds : this.syncBackoff;
      this.inFlight = 0;
      this.set({ syncing: false, syncError: describeGitHubError(e) });
      if (!(e instanceof GitHubError && e.status === 401)) this.scheduleSync(wait * 1000);
    }
  }

  // ---- scanning -----------------------------------------------------------
  private setDrafts(drafts: Draft[]) {
    this.set({ drafts });
    void saveDrafts(drafts);
  }

  private patchDraft(id: string, fn: (d: Draft) => Draft) {
    this.setDrafts(this.state.drafts.map((d) => (d.id === id ? fn(d) : d)));
  }

  getDraft(id: string) {
    return this.state.drafts.find((d) => d.id === id);
  }

  /**
   * Add photos from the camera, gallery or the web. Returns the new draft ids.
   * Throws if none of the images could be read.
   */
  async addPhotos(files: Blob[], opts: { link?: string; fromWeb?: boolean; wish?: boolean } = {}): Promise<string[]> {
    const ids: string[] = [];
    this.set({ processing: this.state.processing + files.length });
    for (const file of files) {
      try {
        const { photo, thumb, aiImage } = await processPhoto(file);
        const id = newItemId();
        const item: Item = { ...blankItem(id), link: opts.link?.trim() ?? '' };
        const draft: Draft = {
          id,
          item,
          fromWeb: opts.fromWeb || Boolean(opts.link),
          ...(opts.wish ? { wish: true } : {}),
          files: { [item.photo]: photo, [item.thumb]: thumb },
          aiImages: { [item.photo]: aiImage },
          tagStatus: this.state.config.anthropicKey ? 'pending' : 'skipped',
          touched: [],
          createdAt: Date.now(),
        };
        ids.push(id);
        this.setDrafts([...this.state.drafts, draft]);
      } catch (e) {
        console.error('Could not process photo', e);
      } finally {
        this.set({ processing: this.state.processing - 1 });
      }
    }
    this.pumpTagging();
    if (files.length && !ids.length) throw new Error('That image could not be read. Try another one.');
    return ids;
  }

  /**
   * One new item from several photos of it (e.g. a cut-out plus the original).
   * The first is the main photo and the one Claude looks at. Returns the draft id.
   */
  async addPhotoSet(main: Blob, extras: Blob[]): Promise<string> {
    this.set({ processing: this.state.processing + 1 });
    try {
      const first = await processPhoto(main);
      const id = newItemId();
      const item: Item = blankItem(id);
      const files: Record<string, Blob> = { [item.photo]: first.photo, [item.thumb]: first.thumb };
      for (const blob of extras) {
        try {
          const { photo, thumb } = await processPhoto(blob);
          const ref = newPhotoRef(id);
          files[ref.photo] = photo;
          files[ref.thumb] = thumb;
          item.extraPhotos.push(ref);
        } catch (e) {
          console.error('Could not process photo', e);
        }
      }
      this.setDrafts([
        ...this.state.drafts,
        {
          id,
          item,
          files,
          aiImages: { [item.photo]: first.aiImage },
          tagStatus: this.state.config.anthropicKey ? 'pending' : 'skipped',
          touched: [],
          createdAt: Date.now(),
        },
      ]);
      this.pumpTagging();
      return id;
    } catch (e) {
      console.error('Could not process photo', e);
      throw new Error('That image could not be read. Try another one.');
    } finally {
      this.set({ processing: this.state.processing - 1 });
    }
  }

  /** Put a cut-out in front of a draft's photos (the original stays as an extra photo). */
  async addDraftCutout(id: string, blob: Blob) {
    const p = await processPhoto(blob);
    const ref = newPhotoRef(id);
    this.patchDraft(id, (d) => {
      const withNew = { ...d.item, extraPhotos: [...d.item.extraPhotos, ref] };
      return {
        ...d,
        files: { ...d.files, [ref.photo]: p.photo, [ref.thumb]: p.thumb },
        aiImages: { ...d.aiImages, [ref.photo]: p.aiImage },
        item: withMainPhoto(withNew, allPhotos(withNew).length - 1),
      };
    });
  }

  /** Swap a draft's photo for an edited copy. */
  async replaceDraftPhoto(id: string, index: number, blob: Blob) {
    const p = await processPhoto(blob);
    const ref = newPhotoRef(id);
    this.patchDraft(id, (d) => {
      const { item, replaced } = withReplacedPhoto(d.item, index, ref);
      if (!replaced) return d;
      const files = { ...d.files, [ref.photo]: p.photo, [ref.thumb]: p.thumb };
      const aiImages = { ...d.aiImages, [ref.photo]: p.aiImage };
      delete files[replaced.photo];
      delete files[replaced.thumb];
      delete aiImages[replaced.photo];
      return { ...d, item, files, aiImages };
    });
  }

  updateDraft(id: string, item: Item, touchedField?: string) {
    this.patchDraft(id, (d) => ({
      ...d,
      item,
      touched: touchedField && !d.touched.includes(touchedField) ? [...d.touched, touchedField] : d.touched,
    }));
  }

  /** Add more photos (back, label, details) to a draft, then re-analyse. */
  async addDraftPhotos(id: string, blobs: Blob[]) {
    const processed: { ref: PhotoRef; photo: Blob; thumb: Blob; aiImage: Blob }[] = [];
    this.set({ processing: this.state.processing + blobs.length });
    for (const blob of blobs) {
      try {
        processed.push({ ref: newPhotoRef(id), ...(await processPhoto(blob)) });
      } catch (e) {
        console.error('Could not process photo', e);
      } finally {
        this.set({ processing: this.state.processing - 1 });
      }
    }
    if (!processed.length) throw new Error('That image could not be read. Try another one.');
    this.patchDraft(id, (d) => {
      const files = { ...d.files };
      const aiImages = { ...d.aiImages };
      const extra: PhotoRef[] = [];
      processed.forEach((p, i) => {
        // An imported draft may have no photo yet: the first one becomes the main photo.
        const ref = i === 0 && !hasMainPhoto(d) ? { photo: d.item.photo, thumb: d.item.thumb } : p.ref;
        if (ref === p.ref) extra.push(ref);
        files[ref.photo] = p.photo;
        files[ref.thumb] = p.thumb;
        aiImages[ref.photo] = p.aiImage;
      });
      const busy = d.tagStatus === 'pending' || d.tagStatus === 'running';
      // New angles (e.g. the care label) can fill in brand, material and size.
      // Imported drafts already have their details, so they are not re-analysed.
      const retag = Boolean(this.state.config.anthropicKey) && !d.imported;
      return {
        ...d,
        files,
        aiImages,
        item: { ...d.item, extraPhotos: [...d.item.extraPhotos, ...extra] },
        tagStatus: retag && !busy ? 'pending' : d.tagStatus,
        tagError: retag && !busy ? undefined : d.tagError,
        retagQueued: retag && busy,
      };
    });
    this.pumpTagging();
  }

  /** Create drafts from a "Paste from Claude" block. You add the photos on the review screen. */
  importDrafts(imported: ImportedItem[]): string[] {
    const drafts: Draft[] = imported.map((imp) => {
      const id = newItemId();
      return {
        id,
        item: itemFromImport(id, imp.fields),
        files: {},
        aiImages: {},
        tagStatus: 'skipped',
        touched: [],
        imported: true,
        fromWeb: true,
        createdAt: Date.now(),
      };
    });
    this.setDrafts([...this.state.drafts, ...drafts]);
    return drafts.map((d) => d.id);
  }

  removeDraftPhoto(id: string, index: number) {
    this.patchDraft(id, (d) => {
      const { item, removed } = withoutPhoto(d.item, index);
      if (!removed) return d;
      const files = { ...d.files };
      const aiImages = { ...d.aiImages };
      delete files[removed.photo];
      delete files[removed.thumb];
      delete aiImages[removed.photo];
      return { ...d, item, files, aiImages };
    });
  }

  setDraftMainPhoto(id: string, index: number) {
    this.patchDraft(id, (d) => ({ ...d, item: withMainPhoto(d.item, index) }));
  }

  discardDraft(id: string) {
    this.setDrafts(this.state.drafts.filter((d) => d.id !== id));
  }

  retag(id: string) {
    this.patchDraft(id, (d) => ({ ...d, tagStatus: 'pending', tagError: undefined }));
    this.pumpTagging();
  }

  async saveDraft(id: string) {
    const d = this.getDraft(id);
    if (!d) return;
    if (!hasMainPhoto(d)) throw new Error('Add a photo first.');
    const item: Item = {
      ...d.item,
      name: d.item.name.trim() || 'Untitled item',
      needsReview: false,
      status: d.wish ? 'wish' : d.item.status,
    };
    await this.saveItem(item, d.files);
    this.discardDraft(id);
  }

  /** Save every draft that is not still being analysed. Returns the count. */
  async saveAllDrafts(): Promise<number> {
    const ready = this.state.drafts.filter(isDraftReady);
    for (const d of ready) {
      // Imported details came from you (via Claude chat), so they are not flagged for review.
      const item: Item = { ...d.item, name: d.item.name.trim() || 'Untitled item', needsReview: !d.imported };
      this.outbox.push({ kind: 'upsert', item, files: d.files, at: Date.now() });
    }
    await saveOutbox(this.outbox);
    const done = new Set(ready.map((d) => d.id));
    this.setDrafts(this.state.drafts.filter((d) => !done.has(d.id)));
    this.recompute();
    this.scheduleSync(500);
    return ready.length;
  }

  private pumpTagging() {
    const { anthropicKey, model } = this.state.config;
    if (!anthropicKey) return;
    const CONCURRENCY = 3;
    for (const d of this.state.drafts) {
      if (this.tagging.size >= CONCURRENCY) break;
      if (d.tagStatus !== 'pending' && !(d.tagStatus === 'running' && !this.tagging.has(d.id))) continue;
      if (this.tagging.has(d.id)) continue;
      this.tagging.add(d.id);
      this.patchDraft(d.id, (x) => ({ ...x, tagStatus: 'running' }));
      // The Anthropic SDK is loaded lazily to keep the first load small.
      import('../lib/tagger')
        .then(async ({ tagPhoto, applyTags }) => {
          const images = allPhotos(d.item)
            .map((r) => d.aiImages[r.photo])
            .filter((b): b is Blob => !!b)
            .slice(0, 5);
          const tags = await tagPhoto(images, {
            apiKey: anthropicKey,
            model,
            link: d.item.link,
            fromWeb: d.fromWeb,
            knownTypes: typesInUse(this.state.items).map((t) => t.type),
            knownTags: tagsByUse(this.state.items),
          });
          this.patchDraft(d.id, (x) => ({
            ...x,
            item: applyTags(x.item, tags, x.touched),
            tagStatus: 'done',
            tagError: tags.isGarment ? undefined : 'This does not look like a garment.',
          }));
        })
        .catch(async (e) => {
          const { describeTagError } = await import('../lib/tagger');
          this.patchDraft(d.id, (x) => ({ ...x, tagStatus: 'error', tagError: describeTagError(e) }));
        })
        .finally(() => {
          this.tagging.delete(d.id);
          // Photos were added while Claude was looking: run again with all of them.
          if (this.getDraft(d.id)?.retagQueued)
            this.patchDraft(d.id, (x) => ({ ...x, retagQueued: false, tagStatus: 'pending', tagError: undefined }));
          this.pumpTagging();
        });
    }
  }
}

export const hasMainPhoto = (d: Draft) => Boolean(d.files[d.item.photo]);

/** A draft that can be saved: has a photo and is not being analysed. */
export const isDraftReady = (d: Draft) =>
  hasMainPhoto(d) && d.tagStatus !== 'pending' && d.tagStatus !== 'running';

export const app = new App();
