import { describe, expect, it } from 'vitest';
import { blankItem, type Item } from './types';
import { dressMe, seasonFor, swapPiece, warmthFor, type DressOptions } from './dressMe';
import type { WearStat } from './wears';

const item = (id: string, patch: Partial<Item>): Item => ({
  ...blankItem(id),
  name: id,
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  occasions: ['casual'],
  formality: 2,
  colors: ['navy'],
  ...patch,
});

const tee = item('tee', { category: 'top', subcategory: 't-shirt', warmth: 2, colors: ['white'] });
const tee2 = item('tee2', { category: 'top', subcategory: 't-shirt', warmth: 2, colors: ['grey'] });
const jumper = item('jumper', { category: 'top', subcategory: 'sweater', warmth: 2, colors: ['navy'] });
const chinos = item('chinos', { category: 'bottom', subcategory: 'chinos', warmth: 2, colors: ['beige'] });
const jeans = item('jeans', { category: 'bottom', subcategory: 'jeans', warmth: 3, colors: ['blue'] });
const sneakers = item('sneakers', { category: 'shoes', subcategory: 'sneakers', warmth: 2, colors: ['white'] });
const puffer = item('puffer', { category: 'outerwear', subcategory: 'puffer jacket', warmth: 5, colors: ['black'] });
const rain = item('rain', {
  category: 'outerwear',
  subcategory: 'rain jacket',
  warmth: 2,
  colors: ['olive'],
  tags: ['waterproof'],
});
const all = [tee, tee2, jumper, chinos, jeans, sneakers, puffer, rain];

const opts = (patch: Partial<DressOptions> = {}): DressOptions => ({
  items: all,
  season: 'autumn',
  today: '2026-12-03',
  occasion: 'casual',
  ...patch,
});
const ids = (o: DressOptions) => dressMe(o)[0].pieces.map((p) => p.id);

describe('weather', () => {
  it('picks the season by month and hemisphere', () => {
    expect(seasonFor('2026-12-03')).toBe('winter');
    expect(seasonFor('2026-07-10')).toBe('summer');
    expect(seasonFor('2026-12-03', true)).toBe('summer');
  });
  it('wants a coat when cold, a jacket when mild or rainy, nothing when hot', () => {
    expect(warmthFor({ high: 6, low: 0, rain: 0, season: 'winter' }, 'winter').outer).toBe('warm');
    expect(warmthFor({ high: 17, low: 10, rain: 0, season: 'autumn' }, 'autumn').outer).toBe('light');
    expect(warmthFor({ high: 30, low: 20, rain: 0, season: 'summer' }, 'summer').outer).toBe('none');
  });
});

describe('dressMe', () => {
  it('builds top + bottoms + shoes, with a coat when it is cold', () => {
    const cold = ids(opts({ climate: { high: 5, low: -1, rain: 0, season: 'winter' } }));
    expect(cold).toContain('puffer');
    expect(cold).toContain('sneakers');
    expect(cold.filter((i) => ['tee', 'tee2', 'jumper'].includes(i))).toHaveLength(1);
  });
  it('no coat and no knits on a hot day', () => {
    const hot = ids(opts({ climate: { high: 32, low: 22, rain: 0, season: 'summer' } }));
    expect(hot).not.toContain('puffer');
    expect(hot).not.toContain('jumper');
  });
  it('a waterproof jacket when it will rain', () => {
    expect(ids(opts({ climate: { high: 17, low: 11, rain: 80, season: 'autumn' } }))).toContain('rain');
  });
  it('keeps locked pieces and avoids what you wore yesterday', () => {
    expect(ids(opts({ locked: ['jeans'], seed: 7 }))).toContain('jeans');
    const wear = new Map<string, WearStat>([['chinos', { count: 3, first: '2026-11-01', last: '2026-12-02' }]]);
    expect(ids(opts({ wear, climate: { high: 22, low: 14, rain: 0, season: 'autumn' } }))).toContain('jeans');
  });
  it('gives different suggestions, and nothing for an occasion nothing fits', () => {
    const s = dressMe(opts({ count: 3 }));
    expect(s.length).toBeGreaterThan(1);
    expect(s[0].pieces.map((p) => p.id).join()).not.toBe(s[1].pieces.map((p) => p.id).join());
    expect(dressMe(opts({ items: [tee, sneakers] }))).toEqual([]);
  });
  it('leaves out clothes that need repair or are being let go', () => {
    const broken = { ...jeans, condition: 'needs-repair' as const };
    const sold = { ...chinos, letGo: 'sell' as const };
    expect(dressMe(opts({ items: [tee, broken, sold, sneakers] }))).toEqual([]);
  });
  it('swaps one piece for another that goes with the rest', () => {
    const current = dressMe(opts({ climate: { high: 22, low: 14, rain: 0, season: 'autumn' } }))[0].pieces;
    const top = current.find((p) => p.category === 'top')!;
    const next = swapPiece(current, top, opts({ climate: { high: 22, low: 14, rain: 0, season: 'autumn' } }));
    expect(next).toHaveLength(1);
    expect(next[0].category).toBe('top');
    expect(next[0].id).not.toBe(top.id);
  });
});
