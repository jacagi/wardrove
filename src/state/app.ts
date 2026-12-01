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
import { blankItem, newItemId, type Item } from '../lib/types';

export type LoadStatus = 'unconfigured' | 'loading' | 'ready' | 'error';

export interface AppState {
  config: Config;
  status: LoadStatus;
  loadError?: string;
  snapshot?: Snapshot;
  /** Remote wardrobe with pending local changes applied. */
  items: Item[];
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
  private tagging = new Set<string>();
  private objectUrls = new Map<string, string>();

  constructor() {
    const config = loadConfig();
    this.state = {
      config,
      status: isConfigured(config) ? 'loading' : 'unconfigured',
      items: [],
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
    const items = base ? applyOps(base.wardrobe, this.outbox).items : [];
    const pendingIds = new Set(
      this.outbox.map((o) => (o.kind === 'upsert' ? o.item.id : o.id)),
    );
    this.set({ ...extra, items, pendingIds, outboxSize: this.outbox.length });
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
      if (op.kind !== 'upsert') continue;
      const blob = op.item.photo === path ? op.photo : op.item.thumb === path ? op.thumb : undefined;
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
    this.outbox = [...this.outbox, op];
    await saveOutbox(this.outbox);
    this.recompute();
    this.scheduleSync(1500);
  }

  async saveItem(item: Item, images?: { photo: Blob; thumb: Blob }) {
    const updated = { ...item, updatedAt: new Date().toISOString() };
    await this.enqueue({ kind: 'upsert', item: updated, ...images, at: Date.now() });
  }

  async deleteItem(item: Item) {
    await this.enqueue({
      kind: 'delete',
      id: item.id,
      paths: [item.photo, item.thumb],
      at: Date.now(),
    });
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
    this.set({ syncing: true });
    try {
      const before = this.state.snapshot.wardrobe;
      const snapshot = await this.store.commit(
        commitMessage(batch, before),
        (w) => applyOps(w, batch),
        filesForOps(batch),
      );
      // Only appends happen while syncing, so the batch is still at the front.
      this.outbox = this.outbox.slice(batch.length);
      await saveOutbox(this.outbox);
      this.syncBackoff = 0;
      this.recompute({ snapshot, syncing: false, syncError: undefined });
      if (this.outbox.length) this.scheduleSync(0);
    } catch (e) {
      this.syncBackoff = Math.min(300, this.syncBackoff ? this.syncBackoff * 2 : 15);
      const wait =
        e instanceof GitHubError && e.retryAfterSeconds ? e.retryAfterSeconds : this.syncBackoff;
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
  async addPhotos(files: Blob[], opts: { link?: string; fromWeb?: boolean } = {}): Promise<string[]> {
    const ids: string[] = [];
    this.set({ processing: this.state.processing + files.length });
    for (const file of files) {
      try {
        const { photo, thumb, aiImage } = await processPhoto(file);
        const id = newItemId();
        const draft: Draft = {
          id,
          item: { ...blankItem(id), link: opts.link?.trim() ?? '' },
          fromWeb: opts.fromWeb || Boolean(opts.link),
          photo,
          thumb,
          aiImage,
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

  updateDraft(id: string, item: Item, touchedField?: string) {
    this.patchDraft(id, (d) => ({
      ...d,
      item,
      touched: touchedField && !d.touched.includes(touchedField) ? [...d.touched, touchedField] : d.touched,
    }));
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
    const item: Item = { ...d.item, name: d.item.name.trim() || 'Untitled item', needsReview: false };
    await this.saveItem(item, { photo: d.photo, thumb: d.thumb });
    this.discardDraft(id);
  }

  /** Save every draft that is not still being analysed. Returns the count. */
  async saveAllDrafts(): Promise<number> {
    const ready = this.state.drafts.filter((d) => d.tagStatus !== 'pending' && d.tagStatus !== 'running');
    for (const d of ready) {
      const item: Item = { ...d.item, name: d.item.name.trim() || 'Untitled item' };
      this.outbox.push({ kind: 'upsert', item, photo: d.photo, thumb: d.thumb, at: Date.now() });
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
          const tags = await tagPhoto(d.aiImage, {
            apiKey: anthropicKey,
            model,
            link: d.item.link,
            fromWeb: d.fromWeb,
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
          this.pumpTagging();
        });
    }
  }
}

export const app = new App();
