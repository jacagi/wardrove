import { describe, expect, it } from 'vitest';
import { findSimilar, words } from './similar';
import { blankItem, type Item } from './types';

const item = (id: string, patch: Partial<Item>): Item => ({ ...blankItem(id), ...patch });

const wardrobe = [
  item('navy-tee', { name: 'Navy crew-neck T-shirt', category: 'top', subcategory: 't-shirt', colors: ['navy'] }),
  item('navy-tee-2', { name: 'Navy pocket tee', category: 'top', subcategory: 'tee', colors: ['navy', 'white'] }),
  item('white-tee', { name: 'White T-shirt', category: 'top', subcategory: 't-shirt', colors: ['white'] }),
  item('navy-jumper', { name: 'Navy jumper', category: 'top', subcategory: 'jumper', colors: ['navy'] }),
  item('navy-chinos', { name: 'Navy chinos', category: 'bottom', subcategory: 'chinos', colors: ['navy'] }),
  item('old-tee', { name: 'Navy crew-neck T-shirt', category: 'top', subcategory: 't-shirt', colors: ['navy'], status: 'archived' }),
];

describe('words', () => {
  it('normalises spelling and synonyms', () => {
    expect(words('Navy Crew-neck T-Shirts')).toEqual(['navy', 'crew', 'neck', 'tshirt']);
    expect(words('Grey trainers')).toEqual(['grey', 'sneakers']);
    expect(words('Wool pullover')).toEqual(['wool', 'sweater']);
  });
});

describe('findSimilar', () => {
  it('finds the same garment and similar ones, never other colours or categories', () => {
    const scan = item('new', { name: 'Navy crew neck tshirt', category: 'top', subcategory: 'T-Shirt', colors: ['navy'] });
    const r = findSimilar(scan, wardrobe);
    expect(r.same.map((i) => i.id)).toEqual(['navy-tee']);
    expect(r.similar.map((i) => i.id)).toEqual(['navy-tee-2']);
  });

  it('treats a different brand or pattern as similar, not the same', () => {
    const striped = item('new', { name: 'Navy crew-neck T-shirt', category: 'top', subcategory: 't-shirt', colors: ['navy'], pattern: 'striped' });
    expect(findSimilar(striped, wardrobe).same).toEqual([]);
    expect(findSimilar(striped, wardrobe).similar.map((i) => i.id)).toContain('navy-tee');
  });

  it('treats another size as a separate garment', () => {
    const m = item('m', { name: 'Basic T-Shirt', category: 'top', subcategory: 't-shirt', colors: ['white'], brand: 'Sepiia', size: 'M' });
    const l = item('l', { ...m, id: 'l', size: 'L' });
    expect(findSimilar(l, [m]).same).toEqual([]);
    expect(findSimilar(l, [m]).similar.map((i) => i.id)).toEqual(['m']);
    expect(findSimilar({ ...l, size: '' }, [m]).same.map((i) => i.id)).toEqual(['m']);
  });

  it('works without colours (e.g. details pasted from Claude)', () => {
    const r = findSimilar(item('new', { name: 'White T-shirt', category: 'top', subcategory: 't-shirt' }), wardrobe);
    expect(r.same.map((i) => i.id)).toEqual(['white-tee']);
  });

  it('ignores the item itself', () => {
    expect(findSimilar(wardrobe[0], wardrobe).same).toEqual([]);
  });
});
