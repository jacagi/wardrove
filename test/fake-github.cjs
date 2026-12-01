// In-memory fake of the GitHub REST endpoints Wardrove uses (Git Data API +
// Contents PUT). Shared by the unit tests (vitest) and the browser e2e test.
const crypto = require('node:crypto');

const sha1 = (s) => crypto.createHash('sha1').update(s).digest('hex');

class FakeGitHub {
  constructor({ owner = 'me', repo = 'wardrove-data', token = 'tok', empty = true } = {}) {
    this.owner = owner;
    this.repo = repo;
    this.token = token;
    this.defaultBranch = 'main';
    this.blobs = new Map(); // sha -> Buffer
    this.trees = new Map(); // sha -> Map(path -> blobSha)
    this.commits = new Map(); // sha -> { tree, parents, message }
    this.refs = new Map(); // branch -> commit sha
    this.requests = [];
    /** Called before a ref update; lets tests simulate another device committing. */
    this.beforeRefUpdate = null;
    if (!empty) this.seed({ 'README.md': 'hello' });
  }

  // ---- helpers for tests --------------------------------------------------
  putBlob(buf) {
    const sha = sha1(`blob ${buf.length}\0${buf.toString('binary')}`);
    this.blobs.set(sha, buf);
    return sha;
  }
  putTree(map) {
    const sha = sha1('tree ' + JSON.stringify([...map.entries()].sort()));
    this.trees.set(sha, map);
    return sha;
  }
  putCommit(tree, parents, message) {
    const sha = sha1(`commit ${tree} ${parents.join(',')} ${message} ${Math.random()}`);
    this.commits.set(sha, { tree, parents, message });
    return sha;
  }
  headTree(branch = this.defaultBranch) {
    const head = this.refs.get(branch);
    return head ? new Map(this.trees.get(this.commits.get(head).tree)) : new Map();
  }
  /** Commit files directly (as if from another device). Values: string | Buffer | null. */
  seed(files, message = 'external change', branch = this.defaultBranch) {
    const tree = this.headTree(branch);
    for (const [p, v] of Object.entries(files)) {
      if (v === null) tree.delete(p);
      else tree.set(p, this.putBlob(Buffer.isBuffer(v) ? v : Buffer.from(v)));
    }
    const head = this.refs.get(branch);
    const c = this.putCommit(this.putTree(tree), head ? [head] : [], message);
    this.refs.set(branch, c);
    return c;
  }
  readFile(path, branch = this.defaultBranch) {
    const sha = this.headTree(branch).get(path);
    return sha ? this.blobs.get(sha) : undefined;
  }
  log(branch = this.defaultBranch) {
    const out = [];
    let c = this.refs.get(branch);
    while (c) {
      const commit = this.commits.get(c);
      out.push(commit.message);
      c = commit.parents[0];
    }
    return out;
  }
  isAncestor(anc, sha) {
    const stack = [sha];
    while (stack.length) {
      const s = stack.pop();
      if (s === anc) return true;
      const c = this.commits.get(s);
      if (c) stack.push(...c.parents);
    }
    return false;
  }

  // ---- request handling -----------------------------------------------------
  /** Returns { status, body, headers }. */
  handle(method, url, headers, bodyText) {
    const u = new URL(url);
    this.requests.push(`${method} ${u.pathname}`);
    const json = (status, body) => ({ status, body });
    if ((headers.authorization || headers.Authorization) !== `Bearer ${this.token}`)
      return json(401, { message: 'Bad credentials' });

    const prefix = `/repos/${this.owner}/${this.repo}`;
    if (!u.pathname.startsWith(prefix)) return json(404, { message: 'Not Found' });
    const path = u.pathname.slice(prefix.length);
    const body = bodyText ? JSON.parse(bodyText) : {};
    const empty = this.refs.size === 0;
    let m;

    if (method === 'GET' && path === '')
      return json(200, {
        full_name: `${this.owner}/${this.repo}`,
        default_branch: this.defaultBranch,
        private: true,
        permissions: { push: true },
      });

    if (method === 'GET' && (m = path.match(/^\/git\/ref\/heads\/(.+)$/))) {
      if (empty) return json(409, { message: 'Git Repository is empty.' });
      const sha = this.refs.get(decodeURIComponent(m[1]));
      return sha ? json(200, { object: { sha, type: 'commit' } }) : json(404, { message: 'Not Found' });
    }

    if (method === 'PUT' && (m = path.match(/^\/contents\/(.+)$/))) {
      const branch = body.branch || this.defaultBranch;
      if (!empty && !this.refs.has(branch)) return json(404, { message: 'Branch not found' });
      const c = this.seed({ [decodeURIComponent(m[1])]: Buffer.from(body.content, 'base64') }, body.message, branch);
      return json(201, { commit: { sha: c } });
    }

    if (method === 'GET' && (m = path.match(/^\/git\/commits\/([0-9a-f]+)$/))) {
      const c = this.commits.get(m[1]);
      return c
        ? json(200, { sha: m[1], tree: { sha: c.tree }, parents: c.parents.map((sha) => ({ sha })) })
        : json(404, { message: 'Not Found' });
    }

    if (method === 'GET' && (m = path.match(/^\/git\/trees\/([0-9a-f]+)$/))) {
      const t = this.trees.get(m[1]);
      if (!t) return json(404, { message: 'Not Found' });
      const dirs = new Set();
      const tree = [];
      for (const [p, sha] of t) {
        const parts = p.split('/');
        for (let i = 1; i < parts.length; i++) dirs.add(parts.slice(0, i).join('/'));
        tree.push({ path: p, mode: '100644', type: 'blob', sha, size: this.blobs.get(sha).length });
      }
      for (const d of dirs) tree.push({ path: d, mode: '040000', type: 'tree', sha: sha1(d) });
      return json(200, { sha: m[1], tree, truncated: false });
    }

    if (method === 'GET' && (m = path.match(/^\/git\/blobs\/([0-9a-f]+)$/))) {
      const b = this.blobs.get(m[1]);
      if (!b) return json(404, { message: 'Not Found' });
      // GitHub wraps base64 at 60 chars.
      const content = b.toString('base64').replace(/(.{60})/g, '$1\n');
      return json(200, { sha: m[1], size: b.length, encoding: 'base64', content });
    }

    if (method === 'POST' && path === '/git/blobs') {
      if (empty) return json(409, { message: 'Git Repository is empty.' });
      const buf = Buffer.from(body.content, body.encoding === 'base64' ? 'base64' : 'utf8');
      return json(201, { sha: this.putBlob(buf) });
    }

    if (method === 'POST' && path === '/git/trees') {
      const base = body.base_tree ? this.trees.get(body.base_tree) : new Map();
      if (!base) return json(422, { message: 'Invalid base_tree' });
      const t = new Map(base);
      for (const e of body.tree) {
        if (e.sha === null) {
          if (!t.has(e.path)) return json(422, { message: `path '${e.path}' not found` });
          t.delete(e.path);
        } else {
          if (!this.blobs.has(e.sha)) return json(422, { message: 'Invalid sha' });
          t.set(e.path, e.sha);
        }
      }
      return json(201, { sha: this.putTree(t) });
    }

    if (method === 'POST' && path === '/git/commits') {
      if (!this.trees.has(body.tree)) return json(422, { message: 'Invalid tree' });
      return json(201, { sha: this.putCommit(body.tree, body.parents, body.message) });
    }

    if (method === 'PATCH' && (m = path.match(/^\/git\/refs\/heads\/(.+)$/))) {
      const branch = decodeURIComponent(m[1]);
      if (this.beforeRefUpdate) {
        const hook = this.beforeRefUpdate;
        this.beforeRefUpdate = null;
        hook(this);
      }
      const cur = this.refs.get(branch);
      if (!cur) return json(422, { message: 'Reference does not exist' });
      if (!body.force && !this.isAncestor(cur, body.sha))
        return json(422, { message: 'Update is not a fast forward' });
      this.refs.set(branch, body.sha);
      return json(200, { object: { sha: body.sha } });
    }

    return json(404, { message: `Fake GitHub: unhandled ${method} ${path}` });
  }

  /** A fetch() implementation backed by this fake. */
  fetch = async (url, init = {}) => {
    const { status, body } = this.handle(
      (init.method || 'GET').toUpperCase(),
      String(url),
      Object.fromEntries(Object.entries(init.headers || {}).map(([k, v]) => [k.toLowerCase(), v])),
      init.body,
    );
    return new Response(JSON.stringify(body), {
      status,
      headers: { 'content-type': 'application/json' },
    });
  };
}

module.exports = { FakeGitHub };
