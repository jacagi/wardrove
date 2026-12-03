import { describe, expect, it } from 'vitest';
import { blankItem, isAvailable, normalizeItem, type Item } from './types';
import { basket, washDone, withLaundry } from './laundry';
import { dressMe } from './dressMe';
import { checkPlan, newDay } from './tripPlan';
import { blankBag } from './types';

const item = (id: string, patch: Partial<Item> = {}): Item => ({ ...blankItem(id), name: id, ...patch });

describe('laundry', () => {
  it('sets and clears the status with the date and who it is lent to', () => {
    const tee = item('tee');
    const washing = withLaundry(tee, 'wash', '2026-12-03');
    expect([washing.laundry, washing.laundrySince, washing.laundryNote]).toEqual(['wash', '2026-12-03', '']);
    expect(withLaundry(washing, 'wash', '2026-12-05').laundrySince).toBe('2026-12-03');
    expect(withLaundry(tee, 'lent', '2026-12-03', ' Ana ').laundryNote).toBe('Ana');
    expect(withLaundry(washing, '', '2026-12-04')).toMatchObject({ laundry: '', laundrySince: '', laundryNote: '' });
    expect(isAvailable(washing)).toBe(false);
  });
  it('“All clean” only brings back the wash, and the basket groups what is away', () => {
    const a = withLaundry(item('a'), 'wash', '2026-12-02');
    const b = withLaundry(item('b'), 'cleaner', '2026-12-01');
    const c = withLaundry(item('c'), 'wash', '2026-12-01');
    expect(washDone([a, b, c], '2026-12-03').map((i) => [i.id, i.laundry])).toEqual([
      ['a', ''],
      ['c', ''],
    ]);
    const bk = basket([a, b, c, item('d')]);
    expect(bk.wash.map((i) => i.id)).toEqual(['c', 'a']);
    expect(bk.cleaner.map((i) => i.id)).toEqual(['b']);
    expect(bk.lent).toEqual([]);
  });
  it('reads old garments without a status as clean, drops unknown values', () => {
    expect(normalizeItem({ id: 'x' })!.laundry).toBe('');
    expect(normalizeItem({ id: 'x', laundry: 'dirty' })!.laundry).toBe('');
    expect(normalizeItem({ id: 'x', laundry: 'lent', laundryNote: 'Ana', laundrySince: '2026-12-01' })).toMatchObject({
      laundry: 'lent',
      laundryNote: 'Ana',
      laundrySince: '2026-12-01',
    });
  });
  it('suggestions skip clothes in the wash; trip plans flag them', () => {
    const tee = item('tee', { category: 'top', occasions: ['casual'] });
    const jeans = withLaundry(item('jeans', { category: 'bottom', occasions: ['casual'] }), 'wash', '2026-12-03');
    const shoes = item('shoes', { category: 'shoes', occasions: ['casual'] });
    expect(dressMe({ items: [tee, jeans, shoes], season: 'autumn', today: '2026-12-03' })).toEqual([]);
    expect(
      dressMe({ items: [tee, jeans, shoes], season: 'autumn', today: '2026-12-03', locked: ['jeans'] })[0].pieces.map(
        (p) => p.id,
      ),
    ).toContain('jeans');
    const d = newDay();
    const bag = { ...blankBag('b'), days: [{ ...d, looks: [{ ...d.looks[0], itemIds: ['tee', 'jeans'] }] }] };
    expect(checkPlan(bag, new Map([tee, jeans, shoes].map((i) => [i.id, i]))).away).toEqual(['jeans']);
  });
});
