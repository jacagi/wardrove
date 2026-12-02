import { describe, expect, it } from 'vitest';
import { allPhotos, blankItem, normalizeItem, withMainPhoto, withoutPhoto } from './types';
import { filesForOps } from './ops';
import { normalizeTag, tagsByUse } from './tags';

const item = {
  ...blankItem('x'),
  extraPhotos: [
    { photo: 'photos/x-b.jpg', thumb: 'thumbs/x-b.jpg' },
    { photo: 'photos/x-c.jpg', thumb: 'thumbs/x-c.jpg' },
  ],
};

describe('multiple photos', () => {
  it('lists the main photo first', () => {
    expect(allPhotos(item).map((p) => p.photo)).toEqual(['photos/x.jpg', 'photos/x-b.jpg', 'photos/x-c.jpg']);
  });

  it('makes another photo the main one', () => {
    const next = withMainPhoto(item, 2);
    expect(next.photo).toBe('photos/x-c.jpg');
    expect(next.thumb).toBe('thumbs/x-c.jpg');
    expect(allPhotos(next).map((p) => p.photo)).toEqual(['photos/x-c.jpg', 'photos/x.jpg', 'photos/x-b.jpg']);
  });

  it('removes a photo but never the last one', () => {
    const { item: next, removed } = withoutPhoto(item, 0);
    expect(removed?.photo).toBe('photos/x.jpg');
    expect(next.photo).toBe('photos/x-b.jpg');
    expect(next.extraPhotos).toHaveLength(1);
    const single = blankItem('y');
    expect(withoutPhoto(single, 0).removed).toBeUndefined();
  });

  it('reads extra photos from JSON and drops malformed entries', () => {
    const n = normalizeItem({ id: 'z', extraPhotos: [{ photo: 'a.jpg', thumb: 'b.jpg' }, { photo: 1 }, null] });
    expect(n?.extraPhotos).toEqual([{ photo: 'a.jpg', thumb: 'b.jpg' }]);
    expect(normalizeItem({ id: 'old' })?.extraPhotos).toEqual([]);
  });

  it('uploads new photos and deletes removed ones in the commit', () => {
    const blob = new Blob(['x']);
    const files = filesForOps([
      { kind: 'upsert', item, files: { 'photos/x-c.jpg': blob }, removed: ['photos/x-old.jpg'], at: 1 },
    ]);
    expect(files['photos/x-c.jpg']).toBe(blob);
    expect(files['photos/x-old.jpg']).toBeNull();
  });
});

describe('tags', () => {
  it('normalises and ranks tags by use', () => {
    expect(normalizeTag('  Smart   Casual ')).toBe('smart casual');
    expect(tagsByUse([{ tags: ['b', 'a'] }, { tags: ['a'] }, { tags: ['c'] }])).toEqual(['a', 'b', 'c']);
  });
});

describe('bags', () => {
  it('normalises hand-edited bags and counts progress', async () => {
    const { normalizeBag, bagProgress } = await import('./types');
    const bag = normalizeBag({
      id: 'b',
      name: 'Trip',
      startDate: '2026-12-20',
      endDate: 'next week',
      entries: [
        { itemId: 'a', qty: 0, packed: true },
        { itemId: 'a', qty: 2 },
        { itemId: 'b', qty: 3.6 },
        { nope: 1 },
      ],
      extras: [{ text: ' Charger ', packed: false }, { text: '' }],
    })!;
    expect(bag.startDate).toBe('2026-12-20');
    expect(bag.endDate).toBe('');
    expect(bag.entries).toEqual([
      { itemId: 'a', qty: 1, packed: true },
      { itemId: 'b', qty: 4, packed: false },
    ]);
    expect(bag.extras.map((e) => e.text)).toEqual(['Charger']);
    expect(bagProgress(bag)).toEqual({ packed: 1, total: 3, toChoose: 0 });
  });
});

describe('condition', () => {
  it('defaults to good and keeps what needs fixing', () => {
    expect(normalizeItem({ id: 'a' })).toMatchObject({ condition: 'good', damage: '' });
    expect(normalizeItem({ id: 'b', condition: 'needs-repair', damage: 'Missing button' })).toMatchObject({
      condition: 'needs-repair',
      damage: 'Missing button',
    });
    expect(normalizeItem({ id: 'c', condition: 'shredded' })?.condition).toBe('good');
  });
});

describe('let go', () => {
  it('defaults to keep and accepts only known plans', () => {
    expect(normalizeItem({ id: 'a' })?.letGo).toBe('');
    expect(normalizeItem({ id: 'b', letGo: 'sell' })?.letGo).toBe('sell');
    expect(normalizeItem({ id: 'c', letGo: 'burn' })?.letGo).toBe('');
  });
});

describe('quantity', () => {
  it('defaults to 1 and stays between 1 and 99', async () => {
    const { parseImport } = await import('./importText');
    expect(normalizeItem({ id: 'a' })?.quantity).toBe(1);
    expect(normalizeItem({ id: 'b', quantity: 5 })?.quantity).toBe(5);
    expect(normalizeItem({ id: 'c', quantity: 0 })?.quantity).toBe(1);
    expect(normalizeItem({ id: 'd', quantity: 500 })?.quantity).toBe(99);
    expect(parseImport('{"name": "Black socks", "category": "accessory", "quantity": 5}')[0].fields.quantity).toBe(5);
  });
});
