// Laundry status: garments in the wash, at the dry cleaner's or lent out are
// not suggested, and bags warn about them.
import { type Item, type Laundry } from './types';

/** The garment with a new status ("" = clean and back in the wardrobe). */
export function withLaundry(item: Item, laundry: Laundry, today: string, note = ''): Item {
  if (!laundry) return { ...item, laundry: '', laundrySince: '', laundryNote: '' };
  const same = item.laundry === laundry;
  return {
    ...item,
    laundry,
    laundrySince: same && item.laundrySince ? item.laundrySince : today,
    laundryNote: laundry === 'lent' ? note.trim() : '',
  };
}

/** Everything in the wash back to clean (not dry cleaning or lent things). Returns the changed garments. */
export function washDone(items: readonly Item[], today: string): Item[] {
  return items.filter((i) => i.laundry === 'wash').map((i) => withLaundry(i, '', today));
}

/** Garments that are away, by status, longest away first. */
export function basket(items: readonly Item[]): Record<Exclude<Laundry, ''>, Item[]> {
  const away = items
    .filter((i) => i.status === 'active' && i.laundry)
    .sort((a, b) => a.laundrySince.localeCompare(b.laundrySince) || a.name.localeCompare(b.name));
  return {
    wash: away.filter((i) => i.laundry === 'wash'),
    cleaner: away.filter((i) => i.laundry === 'cleaner'),
    lent: away.filter((i) => i.laundry === 'lent'),
  };
}
