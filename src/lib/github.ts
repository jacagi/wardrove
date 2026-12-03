// Stores the wardrobe in a GitHub repository using the Git Data API.
//
// Layout of the data repo:
//   wardrobe.json        all item metadata (see types.ts)
//   outfits.json         outfits (combinations of items)
//   luggage.json         packing lists
//   wears.json           wear log (what was worn on which day)
//   photos/<id>.jpg      full photo (~1600px)
//   thumbs/<id>.jpg      grid thumbnail (~400px)
//   README.md
//
// Every save is ONE commit (blobs -> tree -> commit -> fast-forward ref), so a
// batch of scanned items costs few API calls, and a concurrent change from
// another device is detected and retried instead of overwritten.

import { base64ToBytes, blobToBase64 } from './bytes';
import {
  emptyLuggage,
  emptyWears,
  emptyOutfits,
  emptyWardrobe,
  parseLuggage,
  parseWears,
  parseOutfits,
  parseWardrobe,
  serializeLuggage,
  serializeWears,
  serializeOutfits,
  serializeWardrobe,
  type Data,
  type Luggage,
  type OutfitBook,
  type Wardrobe,
  type WearLog,
} from './types';

export const WARDROBE_PATH = 'wardrobe.json';
export const OUTFITS_PATH = 'outfits.json';
export const LUGGAGE_PATH = 'luggage.json';
export const WEARS_PATH = 'wears.json';
const API = 'https://api.github.com';

export class GitHubError extends Error {
  readonly status: number;
  readonly retryAfterSeconds?: number;
  constructor(message: string, status: number, retryAfterSeconds?: number) {
    super(message);
    this.name = 'GitHubError';
    this.status = status;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

export interface Snapshot {
  branch: string;
  headSha: string;
  treeSha: string;
  /** path -> blob sha, for every file in the repo. */
  paths: Map<string, string>;
  wardrobe: Wardrobe;
  outfits: OutfitBook;
  luggage: Luggage;
  wears: WearLog;
}

export interface RepoInfo {
  defaultBranch: string;
  private: boolean;
  canPush: boolean;
  fullName: string;
}

export interface StoreOptions {
  owner: string;
  repo: string;
  token: string;
  branch?: string;
  fetch?: typeof fetch;
  /** Optional cache for immutable blobs (keyed by git sha). */
  blobCache?: {
    get(sha: string): Promise<Blob | undefined>;
    set(sha: string, blob: Blob): Promise<void>;
  };
}

/** Files to write (Blob or text) or delete (null) in a commit. */
export type FileChanges = Record<string, Blob | string | null>;

const README = `# Wardrobe data

This repository is managed by the **Wardrove** app. Each scan adds a commit.

- \`wardrobe.json\`: every garment and its details (category, colours, seasons, ...)
- \`outfits.json\`: saved outfits (which garments go together)
- \`luggage.json\`: packing lists
- \`wears.json\`: what was worn on which day
- \`photos/<id>.jpg\`: full-size photo
- \`thumbs/<id>.jpg\`: thumbnail

You can edit \`wardrobe.json\` by hand. The app tolerates unknown or missing fields.
`;

export class GitHubStore {
  private readonly f: typeof fetch;
  private branch: string | undefined;
  private snapshot: Snapshot | undefined;

  private readonly opts: StoreOptions;

  constructor(opts: StoreOptions) {
    this.opts = opts;
    this.f = opts.fetch ?? globalThis.fetch.bind(globalThis);
    this.branch = opts.branch || undefined;
  }

  get current(): Snapshot | undefined {
    return this.snapshot;
  }

  private async api<T>(
    path: string,
    init: { method?: string; body?: unknown; noStore?: boolean } = {},
  ): Promise<T> {
    const { owner, repo, token } = this.opts;
    const url = path.startsWith('/user')
      ? `${API}${path}`
      : `${API}/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}${path}`;
    let res: Response;
    try {
      res = await this.f(url, {
        method: init.method ?? 'GET',
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${token}`,
          'X-GitHub-Api-Version': '2022-11-28',
          ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
        },
        body: init.body !== undefined ? JSON.stringify(init.body) : undefined,
        cache: init.noStore || init.method ? 'no-store' : 'default',
      });
    } catch (e) {
      throw new GitHubError(`Network error talking to GitHub: ${(e as Error).message}`, 0);
    }
    if (!res.ok) {
      let message = res.statusText;
      try {
        const body = (await res.json()) as { message?: string };
        if (body.message) message = body.message;
      } catch {
        /* not JSON */
      }
      const retryAfter = Number(res.headers.get('retry-after')) || undefined;
      throw new GitHubError(message, res.status, retryAfter);
    }
    if (res.status === 204) return undefined as T;
    return (await res.json()) as T;
  }

  async repoInfo(): Promise<RepoInfo> {
    const r = await this.api<{
      default_branch: string;
      private: boolean;
      full_name: string;
      permissions?: { push?: boolean };
    }>('', { noStore: true });
    return {
      defaultBranch: r.default_branch,
      private: r.private,
      canPush: r.permissions?.push ?? false,
      fullName: r.full_name,
    };
  }

  private async getBranch(): Promise<string> {
    if (!this.branch) this.branch = (await this.repoInfo()).defaultBranch || 'main';
    return this.branch;
  }

  private async headSha(branch: string): Promise<string | null> {
    try {
      const ref = await this.api<{ object: { sha: string } }>(
        `/git/ref/heads/${encodeURIComponent(branch)}`,
        { noStore: true },
      );
      return ref.object.sha;
    } catch (e) {
      // 409 "Git Repository is empty", 404 branch missing.
      if (e instanceof GitHubError && (e.status === 409 || e.status === 404)) return null;
      throw e;
    }
  }

  /** First run on an empty repo: create the README + empty wardrobe. */
  private async initialize(branch: string): Promise<void> {
    // The Contents API is the only write API that works on an empty repo.
    await this.api(`/contents/README.md`, {
      method: 'PUT',
      body: {
        message: 'Initialize wardrobe',
        content: btoa(README),
        branch,
      },
    });
  }

  /** Read the latest state of the wardrobe from GitHub. */
  async load(): Promise<Snapshot> {
    const branch = await this.getBranch();
    let head = await this.headSha(branch);
    if (!head) {
      await this.initialize(branch);
      head = await this.headSha(branch);
      if (!head) throw new GitHubError(`Branch "${branch}" not found`, 404);
    }
    return this.loadAt(branch, head);
  }

  private async loadAt(branch: string, headSha: string): Promise<Snapshot> {
    const commit = await this.api<{ tree: { sha: string } }>(`/git/commits/${headSha}`);
    const tree = await this.api<{
      tree: { path: string; type: string; sha: string }[];
      truncated: boolean;
    }>(`/git/trees/${commit.tree.sha}?recursive=1`);
    const paths = new Map<string, string>();
    for (const e of tree.tree) if (e.type === 'blob') paths.set(e.path, e.sha);

    const text = async (path: string) => {
      const sha = paths.get(path);
      return sha ? new TextDecoder().decode(await this.blobBytes(sha)) : undefined;
    };
    const [wText, oText, lText, rText] = await Promise.all([
      text(WARDROBE_PATH),
      text(OUTFITS_PATH),
      text(LUGGAGE_PATH),
      text(WEARS_PATH),
    ]);
    const wardrobe = wText ? parseWardrobe(wText) : emptyWardrobe();
    const outfits = oText ? parseOutfits(oText) : emptyOutfits();
    const luggage = lText ? parseLuggage(lText) : emptyLuggage();
    const wears = rText ? parseWears(rText) : emptyWears();

    this.snapshot = { branch, headSha, treeSha: commit.tree.sha, paths, wardrobe, outfits, luggage, wears };
    return this.snapshot;
  }

  private async blobBytes(sha: string): Promise<Uint8Array<ArrayBuffer>> {
    const b = await this.api<{ content: string; encoding: string }>(`/git/blobs/${sha}`);
    return b.encoding === 'base64'
      ? base64ToBytes(b.content)
      : new TextEncoder().encode(b.content);
  }

  /** Fetch an image (or any file) by blob sha, using the local cache when possible. */
  async readBlob(sha: string, type = 'image/jpeg'): Promise<Blob> {
    const cached = await this.opts.blobCache?.get(sha).catch(() => undefined);
    if (cached) return cached;
    const blob = new Blob([await this.blobBytes(sha)], { type });
    await this.opts.blobCache?.set(sha, blob).catch(() => undefined);
    return blob;
  }

  private async createBlob(content: Blob | string): Promise<string> {
    const body =
      typeof content === 'string'
        ? { content, encoding: 'utf-8' }
        : { content: await blobToBase64(content), encoding: 'base64' };
    const r = await this.api<{ sha: string }>(`/git/blobs`, { method: 'POST', body });
    if (typeof content !== 'string') {
      await this.opts.blobCache?.set(r.sha, content).catch(() => undefined);
    }
    return r.sha;
  }

  /**
   * Apply `mutate` to the latest data and commit it together with `files`.
   * Only files that actually change are written. If someone else pushed in
   * between, reload and re-apply (up to 4 tries).
   */
  async commit(
    message: string,
    mutate: (d: Data) => Data,
    files: FileChanges = {},
  ): Promise<Snapshot> {
    // Upload binary blobs once; they are content-addressed so retries reuse them.
    const uploaded = new Map<string, string | null>();
    for (const [path, content] of Object.entries(files)) {
      uploaded.set(path, content === null ? null : await this.createBlob(content));
    }

    let lastError: unknown;
    for (let attempt = 0; attempt < 4; attempt++) {
      const branch = await this.getBranch();
      let head = await this.headSha(branch);
      if (!head) {
        await this.load();
        head = this.snapshot!.headSha;
      }
      const snap =
        this.snapshot && this.snapshot.headSha === head && this.snapshot.branch === branch
          ? this.snapshot
          : await this.loadAt(branch, head);

      const next = mutate(
        structuredClone({ wardrobe: snap.wardrobe, outfits: snap.outfits, luggage: snap.luggage, wears: snap.wears }),
      );

      const changes = new Map(uploaded);
      const wText = serializeWardrobe(next.wardrobe);
      if (wText !== serializeWardrobe(snap.wardrobe) || !snap.paths.has(WARDROBE_PATH))
        changes.set(WARDROBE_PATH, await this.createBlob(wText));
      const oText = serializeOutfits(next.outfits);
      if (oText !== serializeOutfits(snap.outfits) && (next.outfits.outfits.length || snap.paths.has(OUTFITS_PATH)))
        changes.set(OUTFITS_PATH, await this.createBlob(oText));
      const lText = serializeLuggage(next.luggage);
      if (lText !== serializeLuggage(snap.luggage) && (next.luggage.bags.length || snap.paths.has(LUGGAGE_PATH)))
        changes.set(LUGGAGE_PATH, await this.createBlob(lText));
      const rText = serializeWears(next.wears);
      if (rText !== serializeWears(snap.wears) && (next.wears.wears.length || snap.paths.has(WEARS_PATH)))
        changes.set(WEARS_PATH, await this.createBlob(rText));

      const entries: { path: string; mode: '100644'; type: 'blob'; sha: string | null }[] = [];
      for (const [path, sha] of changes) {
        if (sha === null && !snap.paths.has(path)) continue; // nothing to delete
        entries.push({ path, mode: '100644', type: 'blob', sha });
      }
      if (!entries.length) return snap; // nothing to commit

      const tree = await this.api<{ sha: string }>(`/git/trees`, {
        method: 'POST',
        body: { base_tree: snap.treeSha, tree: entries },
      });
      const commit = await this.api<{ sha: string }>(`/git/commits`, {
        method: 'POST',
        body: { message, tree: tree.sha, parents: [snap.headSha] },
      });
      try {
        await this.api(`/git/refs/heads/${encodeURIComponent(branch)}`, {
          method: 'PATCH',
          body: { sha: commit.sha, force: false },
        });
      } catch (e) {
        // 422 = not a fast-forward: another device committed. Retry on top of it.
        if (e instanceof GitHubError && (e.status === 422 || e.status === 409)) {
          lastError = e;
          this.snapshot = undefined;
          continue;
        }
        throw e;
      }

      const paths = new Map(snap.paths);
      for (const [path, sha] of changes) {
        if (sha === null) paths.delete(path);
        else paths.set(path, sha);
      }
      this.snapshot = {
        branch,
        headSha: commit.sha,
        treeSha: tree.sha,
        paths,
        wardrobe: next.wardrobe,
        outfits: next.outfits,
        luggage: next.luggage,
        wears: next.wears,
      };
      return this.snapshot;
    }
    throw lastError instanceof Error ? lastError : new GitHubError('Could not save', 409);
  }
}

export function describeGitHubError(e: unknown): string {
  if (e instanceof GitHubError) {
    if (e.status === 401) return 'GitHub rejected the token (expired or wrong). Update it in Settings.';
    if (e.status === 403 && e.retryAfterSeconds)
      return `GitHub rate limit hit, retrying in ${e.retryAfterSeconds}s.`;
    if (e.status === 403)
      return 'The token has no write access to the data repo. It needs "Contents: Read and write".';
    if (e.status === 404)
      return 'Repository not found. Check the owner/repo name and that the token can access it.';
    if (e.status === 0) return 'You are offline. Changes will sync when you are back online.';
    return `GitHub error ${e.status}: ${e.message}`;
  }
  return (e as Error)?.message ?? String(e);
}
