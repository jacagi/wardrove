import { describe, expect, it } from 'vitest';
import { REQUIREMENT_PRESETS, fillSlots, fitsRequirement, newRequirement, resizeSlots, unitsInBag } from './requirements';
import { applyOps } from './ops';
import { bagProgress, blankBag, blankItem, normalizeBag, type Item } from './types';

const preset = (label: string) => REQUIREMENT_PRESETS.find((p) => p.label === label)!;
const item = (id: string, patch: Partial<Item>): Item => ({ ...blankItem(id), ...patch });

describe('requirements', () => {
  it('matches garments by category and type', () => {
    const tees = newRequirement(preset('T-shirts'), 5);
    expect(tees.slots).toHaveLength(5);
    expect(fitsRequirement(item('a', { category: 'top', subcategory: 'T-Shirt' }), tees)).toBe(true);
    expect(fitsRequirement(item('b', { category: 'top', name: 'Navy tee' }), tees)).toBe(true);
    expect(fitsRequirement(item('c', { category: 'top', subcategory: 'oxford shirt' }), tees)).toBe(false);
    expect(fitsRequirement(item('c', { category: 'top', subcategory: 'oxford shirt' }), newRequirement(preset('Shirts'), 1))).toBe(true);
    expect(fitsRequirement(item('d', { category: 'bottom', subcategory: 'jeans' }), newRequirement(preset('Trousers & jeans'), 1))).toBe(true);
    expect(fitsRequirement(item('e', { category: 'accessory', name: 'Blue socks' }), newRequirement(preset('Socks'), 1))).toBe(true);
  });

  it('fills empty slots and resizes without losing chosen items', () => {
    let r = fillSlots(newRequirement(preset('T-shirts'), 3), ['x', 'y']);
    expect(r.slots.map((s) => s.itemId)).toEqual(['x', 'y', null]);
    r = resizeSlots(r, 2);
    expect(r.slots.map((s) => s.itemId)).toEqual(['x', 'y']);
    r = resizeSlots(r, 4);
    expect(r.slots.map((s) => s.itemId)).toEqual(['x', 'y', null, null]);
  });

  it('counts slots in progress and units in the bag', () => {
    const req = { ...newRequirement(preset('T-shirts'), 3), slots: [{ itemId: 'x', packed: true }, { itemId: 'x', packed: false }, { itemId: null, packed: false }] };
    const bag = { ...blankBag('b'), requirements: [req], entries: [{ itemId: 'x', qty: 1, packed: false }] };
    // Chosen slots and the clothes-list entry are packable; the empty slot is still to choose.
    expect(bagProgress(bag)).toEqual({ packed: 1, total: 3, toChoose: 1 });
    expect(unitsInBag(bag).get('x')).toBe(3);
  });

  it('survives a JSON round trip and frees slots of deleted garments', () => {
    const req = fillSlots(newRequirement(preset('Shoes'), 2), ['boots', 'sneakers']);
    const bag = normalizeBag(JSON.parse(JSON.stringify({ ...blankBag('b'), requirements: [req, { label: 'Empty', slots: [] }] })))!;
    expect(bag.requirements).toHaveLength(1);
    expect(bag.requirements[0]).toMatchObject({ label: 'Shoes', category: 'shoes', match: '' });
    const after = applyOps(
      { wardrobe: { version: 1, items: [] }, outfits: { version: 1, outfits: [] }, luggage: { version: 1, bags: [bag] } },
      [{ kind: 'delete', id: 'boots', paths: [], at: 1 }],
    );
    expect(after.luggage.bags[0].requirements[0].slots.map((s) => s.itemId)).toEqual([null, 'sneakers']);
  });
});

describe('reminders', () => {
  it('count as one line and switch to slots and back', async () => {
    const { setSoft } = await import('./requirements');
    const socks = newRequirement(preset('Socks'), 7, true);
    expect(socks).toMatchObject({ soft: true, packed: false });
    expect(socks.slots).toHaveLength(7);
    const bag = { ...blankBag('b'), requirements: [{ ...socks, packed: true }] };
    expect(bagProgress(bag)).toEqual({ packed: 1, total: 1, toChoose: 0 });
    const picked = setSoft(socks, false);
    expect(picked.soft).toBeUndefined();
    expect(bagProgress({ ...bag, requirements: [picked] })).toEqual({ packed: 0, total: 0, toChoose: 7 });
    const back = normalizeBag(JSON.parse(JSON.stringify({ ...bag, requirements: [setSoft(fillSlots(picked, ['x']), true)] })))!;
    expect(back.requirements[0]).toMatchObject({ soft: true, packed: false });
    expect(back.requirements[0].slots.every((s) => s.itemId === null)).toBe(true);
  });
});

describe('pack all / unpack all', () => {
  it('ticks everything going in the bag and can be undone', async () => {
    const { setAllPacked, restorePacked } = await import('./types');
    const tees = { ...fillSlots(newRequirement(preset('T-shirts'), 3), ['x']), id: 'tees' };
    const socks = { ...newRequirement(preset('Socks'), 5, true), id: 'socks' };
    const bag = {
      ...blankBag('b'),
      requirements: [tees, socks],
      entries: [{ itemId: 'y', qty: 1, packed: false }],
      extras: [{ id: 'c', text: 'Charger', packed: true }],
    };
    const all = setAllPacked(bag, true);
    expect(bagProgress(all)).toEqual({ packed: 4, total: 4, toChoose: 2 });
    expect(all.requirements[0].slots.map((s) => s.packed)).toEqual([true, false, false]);
    expect(bagProgress(setAllPacked(bag, false))).toMatchObject({ packed: 0 });
    expect(restorePacked(all, bag)).toEqual(bag);
  });
});
