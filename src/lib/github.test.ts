import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
import { GitHubStore, GitHubError } from './github';
import { applyOps, commitMessage, filesForOps } from './ops';
import {
  blankItem,
  blankBag,
  blankOutfit,
  emptyOutfits,
  parseOutfits,
  parseWardrobe,
  serializeWardrobe,
  type Data,
} from './types';
import type { PendingOp } from './local';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { FakeGitHub } = require('../../test/fake-github.cjs');

function setup(opts: { empty?: boolean } = {}) {
  const gh = new FakeGitHub({ empty: opts.empty ?? true });
  const store = new GitHubStore({ owner: 'me', repo: 'wardrove-data', token: 'tok', fetch: gh.fetch });
  return { gh, store };
}

const jpeg = (label: string) => new Blob([`fake-jpeg-${label}`], { type: 'image/jpeg' });

const addItem = (name: string): ((d: Data) => Data) => (d) => ({
  ...d,
  wardrobe: { ...d.wardrobe, items: [...d.wardrobe.items, { ...blankItem(name.toLowerCase()), name }] },
});

describe('GitHubStore', () => {
  it('initialises an empty repository on first load', async () => {
    const { gh, store } = setup();
    const snap = await store.load();
    expect(snap.wardrobe.items).toEqual([]);
    expect(snap.branch).toBe('main');
    expect(gh.readFile('README.md')?.toString()).toContain('Wardrove');
  });

  it('commits items and photos in a single commit', async () => {
    const { gh, store } = setup();
    await store.load();
    const snap = await store.commit('Add shirt', addItem('Shirt'), {
      'photos/shirt.jpg': jpeg('photo'),
      'thumbs/shirt.jpg': jpeg('thumb'),
    });
    expect(snap.wardrobe.items.map((i) => i.name)).toEqual(['Shirt']);
    expect(gh.log()).toEqual(['Add shirt', 'Initialize wardrobe']);
    expect(gh.readFile('photos/shirt.jpg')?.toString()).toBe('fake-jpeg-photo');
    const stored = parseWardrobe(gh.readFile('wardrobe.json')!.toString());
    expect(stored.items[0].name).toBe('Shirt');

    // A fresh client (another device) sees the same data and can read photos.
    const other = new GitHubStore({ owner: 'me', repo: 'wardrove-data', token: 'tok', fetch: gh.fetch });
    const s2 = await other.load();
    expect(s2.wardrobe.items).toHaveLength(1);
    const blob = await other.readBlob(s2.paths.get('photos/shirt.jpg')!);
    expect(await blob.text()).toBe('fake-jpeg-photo');
  });

  it('re-applies the change on top of a concurrent commit instead of overwriting it', async () => {
    const { gh, store } = setup();
    await store.load();
    await store.commit('Add shirt', addItem('Shirt'));

    // Another device adds an item right before our ref update.
    gh.beforeRefUpdate = (g: InstanceType<typeof FakeGitHub>) => {
      const w = parseWardrobe(g.readFile('wardrobe.json').toString());
      w.items.push({ ...blankItem('jeans'), name: 'Jeans' });
      g.seed({ 'wardrobe.json': serializeWardrobe(w) }, 'Add jeans (phone 2)');
    };
    const snap = await store.commit('Add coat', addItem('Coat'));
    expect(snap.wardrobe.items.map((i) => i.name).sort()).toEqual(['Coat', 'Jeans', 'Shirt']);
    expect(gh.log().slice(0, 3)).toEqual(['Add coat', 'Add jeans (phone 2)', 'Add shirt']);
  });

  it('deletes files and skips paths that do not exist', async () => {
    const { gh, store } = setup();
    await store.load();
    await store.commit('Add', addItem('Shirt'), { 'photos/shirt.jpg': jpeg('p') });
    await store.commit('Remove', (d) => ({ ...d, wardrobe: { version: 1, items: [] } }), {
      'photos/shirt.jpg': null,
      'thumbs/never-existed.jpg': null,
    });
    expect(gh.readFile('photos/shirt.jpg')).toBeUndefined();
    expect(parseWardrobe(gh.readFile('wardrobe.json')!.toString()).items).toEqual([]);
  });

  it('stores outfits in outfits.json and only writes files that changed', async () => {
    const { gh, store } = setup();
    await store.load();
    await store.commit('Add shirt', addItem('Shirt'));
    expect(gh.readFile('outfits.json')).toBeUndefined(); // not created until needed
    const wardrobeBefore = gh.readFile('wardrobe.json')!.toString();
    await store.commit('Add outfit', (d) => ({
      ...d,
      outfits: { version: 1, outfits: [{ ...blankOutfit('fit-a'), name: 'Work look', itemIds: ['shirt'] }] },
    }));
    expect(parseOutfits(gh.readFile('outfits.json')!.toString()).outfits[0].name).toBe('Work look');
    expect(gh.readFile('wardrobe.json')!.toString()).toBe(wardrobeBefore);

    const other = new GitHubStore({ owner: 'me', repo: 'wardrove-data', token: 'tok', fetch: gh.fetch });
    const snap = await other.load();
    expect(snap.outfits.outfits[0].itemIds).toEqual(['shirt']);
    // A no-op save makes no commit.
    const commits = gh.log().length;
    await other.commit('noop', (d) => d);
    expect(gh.log().length).toBe(commits);
    expect(emptyOutfits().outfits).toEqual([]);
  });

  it('stores bags in luggage.json', async () => {
    const { gh, store } = setup();
    await store.load();
    await store.commit('Add bag', (d) => ({
      ...d,
      luggage: { version: 1, bags: [{ ...blankBag('bag-a'), name: 'Lisbon', entries: [{ itemId: 'x', qty: 3, packed: true }] }] },
    }));
    const other = new GitHubStore({ owner: 'me', repo: 'wardrove-data', token: 'tok', fetch: gh.fetch });
    const snap = await other.load();
    expect(snap.luggage.bags[0]).toMatchObject({ name: 'Lisbon', entries: [{ itemId: 'x', qty: 3, packed: true }] });
  });

  it('reports bad tokens as 401', async () => {
    const gh = new FakeGitHub();
    const store = new GitHubStore({ owner: 'me', repo: 'wardrove-data', token: 'wrong', fetch: gh.fetch });
    await expect(store.load()).rejects.toMatchObject({ status: 401 });
    await expect(store.load()).rejects.toBeInstanceOf(GitHubError);
  });

  it('loads a repo with a hand-edited wardrobe.json', async () => {
    const { gh, store } = setup({ empty: false });
    gh.seed({
      'wardrobe.json': JSON.stringify({
        items: [{ id: 'x', name: 'Scarf', category: 'accessory', colors: ['red', 'not-a-colour'], formality: 9 }, { nope: 1 }],
      }),
    });
    const snap = await store.load();
    expect(snap.wardrobe.items).toHaveLength(1);
    expect(snap.wardrobe.items[0]).toMatchObject({ name: 'Scarf', colors: ['red'], formality: 5, seasons: [] });
  });
});

describe('outbox ops', () => {
  const shirt = { ...blankItem('s1'), name: 'Shirt' };
  const ops: PendingOp[] = [
    { kind: 'upsert', item: shirt, photo: jpeg('a'), thumb: jpeg('b'), at: 1 },
    { kind: 'upsert', item: { ...shirt, name: 'Blue shirt' }, at: 2 },
    { kind: 'delete', id: 'old', paths: ['photos/old.jpg', 'thumbs/old.jpg'], at: 3 },
  ];
  const before: Data = {
    wardrobe: { version: 1, items: [{ ...blankItem('old'), name: 'Old' }] },
    outfits: { version: 1, outfits: [{ ...blankOutfit('fit-1'), name: 'Look', itemIds: ['old', 's1'] }] },
    luggage: {
      version: 1,
      bags: [
        {
          ...blankBag('bag-1'),
          name: 'Trip',
          entries: [
            { itemId: 'old', qty: 1, packed: false },
            { itemId: 's1', qty: 2, packed: true },
          ],
          days: [{ id: 'd1', note: '', looks: [{ id: 'l1', label: '', itemIds: ['old', 's1'] }] }],
        },
      ],
    },
  };

  it('removes a deleted item from the bags that held it', () => {
    expect(applyOps(before, ops).luggage.bags[0].entries.map((e) => e.itemId)).toEqual(['s1']);
    expect(applyOps(before, ops).luggage.bags[0].days[0].looks[0].itemIds).toEqual(['s1']);
  });

  it('adds and deletes bags', () => {
    const bag = { ...blankBag('bag-2'), name: 'Ski' };
    const after = applyOps(before, [
      { kind: 'bag-upsert', bag, at: 1 },
      { kind: 'bag-delete', id: 'bag-1', at: 2 },
    ]);
    expect(after.luggage.bags.map((b) => b.name)).toEqual(['Ski']);
    expect(commitMessage([{ kind: 'bag-upsert', bag, at: 1 }], before)).toBe('Update luggage "Ski"');
  });

  it('applies upserts and deletes in order', () => {
    expect(applyOps(before, ops).wardrobe.items.map((i) => i.name)).toEqual(['Blue shirt']);
  });

  it('removes a deleted item from the outfits that used it', () => {
    expect(applyOps(before, ops).outfits.outfits[0].itemIds).toEqual(['s1']);
  });

  it('adds and deletes outfits', () => {
    const outfit = { ...blankOutfit('fit-2'), name: 'Date night', itemIds: ['s1'] };
    const after = applyOps(before, [
      { kind: 'outfit-upsert', outfit, at: 1 },
      { kind: 'outfit-delete', id: 'fit-1', paths: [], at: 2 },
    ]);
    expect(after.outfits.outfits.map((o) => o.name)).toEqual(['Date night']);
    expect(commitMessage([{ kind: 'outfit-upsert', outfit, at: 1 }], before)).toBe('Add outfit "Date night"');
  });

  it('collects file writes and deletions', () => {
    const files = filesForOps(ops);
    expect(Object.keys(files).sort()).toEqual([
      'photos/old.jpg',
      'photos/s1.jpg',
      'thumbs/old.jpg',
      'thumbs/s1.jpg',
    ]);
    expect(files['photos/old.jpg']).toBeNull();
  });

  it('writes a readable commit message', () => {
    expect(commitMessage(ops.slice(0, 1), before)).toBe('Add Shirt');
    expect(commitMessage(ops.slice(2), before)).toBe('Remove 1 item');
  });
});
