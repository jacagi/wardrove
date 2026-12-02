// Packing requirements for bags: "5 × T-shirts", with matching rules.

import { words } from './similar';
import { newItemId, type Bag, type BagRequirement, type Category, type Item } from './types';

export interface RequirementPreset {
  label: string;
  category: Category | '';
  /** Word the garment type must contain ('' = the whole category). */
  match: string;
}

export const REQUIREMENT_PRESETS: RequirementPreset[] = [
  { label: 'T-shirts', category: 'top', match: 'tshirt' },
  { label: 'Shirts', category: 'top', match: 'shirt' },
  { label: 'Polos', category: 'top', match: 'polo' },
  { label: 'Sweaters', category: 'top', match: 'sweater' },
  { label: 'Hoodies', category: 'top', match: 'hoodie' },
  { label: 'Tops', category: 'top', match: '' },
  { label: 'Trousers & jeans', category: 'bottom', match: '' },
  { label: 'Shorts', category: 'bottom', match: 'short' },
  { label: 'Jackets & coats', category: 'outerwear', match: '' },
  { label: 'Shoes', category: 'shoes', match: '' },
  { label: 'Socks', category: 'accessory', match: 'socks' },
  { label: 'Underwear', category: 'underwear', match: '' },
  { label: 'Pyjamas', category: 'sleepwear', match: '' },
  { label: 'Swimwear', category: 'swimwear', match: '' },
  { label: 'Sportswear', category: 'activewear', match: '' },
  { label: 'Accessories', category: 'accessory', match: '' },
];

export function newRequirement(preset: RequirementPreset, count: number, soft = false): BagRequirement {
  return {
    id: newItemId(),
    label: preset.label,
    category: preset.category,
    match: preset.match,
    slots: Array.from({ length: Math.max(1, Math.min(50, count)) }, () => ({ itemId: null, packed: false })),
    ...(soft ? { soft: true, packed: false } : {}),
  };
}

/** Switch between "pick each one" and "just a reminder" (keeps the number). */
export function setSoft(req: BagRequirement, soft: boolean): BagRequirement {
  if (soft) return { ...req, soft: true, packed: false, slots: req.slots.map(() => ({ itemId: null, packed: false })) };
  const { soft: _soft, packed: _packed, ...rest } = req;
  return rest;
}

/** Does this garment count for the requirement? */
export function fitsRequirement(item: Item, req: BagRequirement): boolean {
  if (req.category && item.category !== req.category) return false;
  if (!req.match) return true;
  return words(`${item.subcategory} ${item.name}`).includes(req.match);
}

/** Change the number of slots: adds empty ones, or removes empty ones first. */
export function resizeSlots(req: BagRequirement, count: number): BagRequirement {
  const n = Math.max(1, Math.min(50, count));
  let slots = [...req.slots];
  while (slots.length < n) slots.push({ itemId: null, packed: false });
  while (slots.length > n) {
    const emptyIdx = slots.map((sl) => sl.itemId).lastIndexOf(null);
    slots.splice(emptyIdx >= 0 ? emptyIdx : slots.length - 1, 1);
  }
  return { ...req, slots };
}

/** Fill the empty slots, in order, with these items. */
export function fillSlots(req: BagRequirement, itemIds: string[]): BagRequirement {
  const queue = [...itemIds];
  return {
    ...req,
    slots: req.slots.map((sl) => (sl.itemId || !queue.length ? sl : { itemId: queue.shift()!, packed: false })),
  };
}

/** How many units of each garment the bag uses (slots + clothes list). */
export function unitsInBag(bag: Bag): Map<string, number> {
  const n = new Map<string, number>();
  for (const q of bag.requirements)
    for (const sl of q.slots) if (sl.itemId) n.set(sl.itemId, (n.get(sl.itemId) ?? 0) + 1);
  for (const e of bag.entries) n.set(e.itemId, (n.get(e.itemId) ?? 0) + e.qty);
  return n;
}
