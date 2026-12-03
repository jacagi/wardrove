import { describe, expect, it } from 'vitest';
import { blankItem, type Item } from './types';
import { shouldBuy } from './shouldBuy';

const item = (id: string, patch: Partial<Item>): Item => ({
  ...blankItem(id),
  name: id,
  seasons: ['spring', 'summer', 'autumn', 'winter'],
  occasions: ['casual'],
  formality: 2,
  ...patch,
});
const wardrobe = [
  item('white tee', { category: 'top', subcategory: 't-shirt', colors: ['white'] }),
  item('grey tee', { category: 'top', subcategory: 't-shirt', colors: ['grey'] }),
  item('jeans', { category: 'bottom', subcategory: 'jeans', colors: ['blue'] }),
  item('chinos', { category: 'bottom', subcategory: 'chinos', colors: ['beige'] }),
  item('sneakers', { category: 'shoes', subcategory: 'sneakers', colors: ['white'] }),
];

describe('shouldBuy', () => {
  it('likes a piece that goes with a lot and fills a gap', () => {
    const coat = item('rain jacket', {
      category: 'outerwear',
      subcategory: 'rain jacket',
      colors: ['navy'],
      warmth: 2,
      tags: ['waterproof'],
      status: 'wish',
      price: 120,
    });
    const c = shouldBuy(coat, wardrobe);
    expect(c.verdict).toBe('buy');
    expect(c.fills).toContain('No rain jacket.');
    expect(c.outfits).toBe(4); // 2 tops x 2 bottoms x 1 shoes
    expect(c.points.some((p) => p.text.startsWith('Worn twice a month'))).toBe(true);
  });
  it('warns about something you already own', () => {
    const again = item('white tee 2', { category: 'top', subcategory: 't-shirt', colors: ['white'], status: 'wish' });
    const c = shouldBuy(again, wardrobe);
    expect(c.same.map((i) => i.name)).toEqual(['white tee']);
    expect(c.verdict).not.toBe('buy');
    expect(c.points[0]).toMatchObject({ good: false });
  });
  it('another top does not "fill" the too-many-tops gap', () => {
    const tops = Array.from({ length: 4 }, (_, n) =>
      item(`top${n}`, {
        category: 'top',
        subcategory: 'shirt',
        colors: [(['red', 'pink', 'teal', 'green'] as const)[n]],
      }),
    );
    const owned = [...tops, item('jeans', { category: 'bottom', subcategory: 'jeans', colors: ['blue'] })];
    const extra = item('new top', { category: 'top', subcategory: 'polo shirt', colors: ['yellow'], status: 'wish' });
    expect(shouldBuy(extra, owned).fills).toEqual([]);
  });
  it('flags a piece that goes with nothing', () => {
    const gown = item('ball gown', {
      category: 'dress',
      subcategory: 'dress',
      colors: ['gold'],
      formality: 5,
      occasions: ['formal'],
      status: 'wish',
    });
    const c = shouldBuy(gown, wardrobe);
    expect(c.verdict).toBe('skip');
    expect(c.outfits).toBe(0);
  });
});
