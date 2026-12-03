import { describe, expect, it } from 'vitest';
import { blankItem, type Item, type Wear } from './types';
import { computeStats, costPerWear, findGaps, periodStart } from './stats';
import { formatMoney, parsePrice } from './money';

const item = (id: string, patch: Partial<Item> = {}): Item => ({ ...blankItem(id), name: id, ...patch });
const wear = (date: string, itemIds: string[]): Wear => ({
  id: `${date}-${itemIds.join()}`,
  date,
  itemIds,
  outfitId: '',
  createdAt: date,
});

describe('money', () => {
  it('reads prices written in different ways', () => {
    expect(parsePrice('39,95')).toBe(39.95);
    expect(parsePrice('€39.95')).toBe(39.95);
    expect(parsePrice('1.299,00 €')).toBe(1299);
    expect(parsePrice('1,299.00')).toBe(1299);
    expect(parsePrice('1.299')).toBe(1299);
    expect(parsePrice('abc')).toBe(0);
    expect(parsePrice(-3)).toBe(0);
  });
  it('formats with the currency', () => {
    expect(formatMoney(39.95, 'EUR', 'en-GB')).toBe('€39.95');
    expect(formatMoney(1299, 'USD', 'en-US')).toBe('$1,299');
    expect(formatMoney(8, 'GBP', 'en-GB')).toBe('£8');
  });
});

describe('periods and cost per wear', () => {
  it('starts periods on the right day', () => {
    expect(periodStart('month', '2026-12-03')).toBe('2026-12-01');
    expect(periodStart('year', '2026-12-03')).toBe('2026-01-01');
    expect(periodStart('3m', '2026-12-03')).toBe('2026-09-04');
    expect(periodStart('all', '2026-12-03')).toBe('');
  });
  it('divides what you paid by the days worn (never worn = the full price)', () => {
    const jeans = item('jeans', { price: 80 });
    expect(costPerWear(jeans, { count: 10, first: '', last: '' })).toBe(8);
    expect(costPerWear(jeans, undefined)).toBe(80);
    expect(costPerWear(item('socks', { price: 5, quantity: 4 }), { count: 2, first: '', last: '' })).toBe(10);
    expect(costPerWear(item('x'), undefined)).toBeUndefined();
  });
});

describe('computeStats', () => {
  const tee = item('tee', { category: 'top', colors: ['white'], price: 20 });
  const jeans = item('jeans', { category: 'bottom', colors: ['blue'], price: 80 });
  const coat = item('coat', { category: 'outerwear', colors: ['navy'], price: 200, warmth: 5 });
  const old = item('old', { category: 'top', colors: ['white'], status: 'archived', price: 10 });
  const wears = [wear('2026-12-01', ['tee', 'jeans']), wear('2026-12-02', ['tee']), wear('2026-06-01', ['jeans'])];
  const s = computeStats([tee, jeans, coat, old], wears, '2026-12-03', 'month');

  it('counts what you own and its value, without archived clothes', () => {
    expect([s.garments, s.pieces, s.value, s.unpriced]).toEqual([3, 3, 300, 0]);
  });
  it('counts wears in the period, cost per wear over all time', () => {
    expect(s.daysLogged).toBe(2);
    expect(s.wornCount).toBe(2);
    expect(s.mostWorn.map((r) => [r.item.id, r.count])).toEqual([
      ['tee', 2],
      ['jeans', 1],
    ]);
    expect(s.neverWorn.map((i) => i.id)).toEqual(['coat']);
    expect(s.neverWornValue).toBe(200);
    expect(s.bestValue.map((x) => [x.item.id, x.cpw])).toEqual([
      ['tee', 10],
      ['jeans', 40],
    ]);
    expect(s.worstValue.map((x) => [x.item.id, x.cpw, x.wears])).toEqual([['coat', 200, 0]]);
  });
  it('splits by category and main colour', () => {
    expect(s.byCategory.find((c) => c.category === 'top')).toEqual({ category: 'top', total: 1, worn: 1 });
    expect(s.byColour.map((c) => c.colour).sort()).toEqual(['blue', 'navy', 'white']);
  });
});

describe('findGaps', () => {
  it('points out missing basics', () => {
    const gaps = findGaps([item('t', { category: 'top' }), item('s', { category: 'shoes', formality: 2 })]);
    expect(gaps).toContain('No trousers, jeans or skirts yet.');
    expect(gaps).toContain('No smart shoes (for work, a dinner or an event).');
    expect(gaps).toContain('No warm coat for cold days.');
    expect(gaps).toContain('No rain jacket.');
  });
});
