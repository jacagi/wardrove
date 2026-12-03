// Day-by-day trip plans: what you'll wear each day of a bag's trip, and the
// checks that tell you whether you're really missing something.
import { fitsRequirement, unitsInBag } from './requirements';
import { newItemId, type Bag, type BagDay, type BagLook, type Category, type Item } from './types';

export const MAX_DAYS = 31;

const parse = (s: string) => {
  const [y, m, d] = s.split('-').map(Number);
  return y ? new Date(Date.UTC(y, m - 1, d)) : undefined;
};

/** Number of days from the trip dates (both ends included), or 0 without dates. */
export function tripDays(bag: Pick<Bag, 'startDate' | 'endDate'>): number {
  const a = parse(bag.startDate);
  const b = parse(bag.endDate || bag.startDate);
  if (!a || !b || b < a) return a ? 1 : 0;
  return Math.min(MAX_DAYS, Math.round((b.getTime() - a.getTime()) / 86400000) + 1);
}

/** "Day 2 · Sat 13 Dec" (the date only when the trip has a start date). */
export function dayLabel(bag: Pick<Bag, 'startDate'>, index: number, locale?: string): string {
  const start = parse(bag.startDate);
  if (!start) return `Day ${index + 1}`;
  const d = new Date(start.getTime() + index * 86400000);
  const date = d.toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });
  return `Day ${index + 1} · ${date}`;
}

export const newLook = (label = ''): BagLook => ({ id: newItemId(), label, itemIds: [] });
export const newDay = (): BagDay => ({ id: newItemId(), note: '', looks: [newLook()] });

/** Add empty days up to `count` (existing plans are never dropped). */
export function withDays(bag: Bag, count: number): Bag {
  const days = [...bag.days];
  while (days.length < Math.min(MAX_DAYS, count)) days.push(newDay());
  return { ...bag, days };
}

/** Change one day (by id). */
export function updateDay(bag: Bag, dayId: string, fn: (d: BagDay) => BagDay): Bag {
  return { ...bag, days: bag.days.map((d) => (d.id === dayId ? fn(d) : d)) };
}

/** Change one look (by id) in one day. */
export function updateLook(bag: Bag, dayId: string, lookId: string, fn: (l: BagLook) => BagLook): Bag {
  return updateDay(bag, dayId, (d) => ({ ...d, looks: d.looks.map((l) => (l.id === lookId ? fn(l) : l)) }));
}

// ---- checks -------------------------------------------------------------------

/** What a look needs to be complete. A dress or suit counts as top and bottom. */
const ESSENTIALS: { label: string; ok: (cats: Set<Category>) => boolean }[] = [
  {
    label: 'top',
    ok: (c) => c.has('top') || c.has('dress') || c.has('suit') || c.has('activewear') || c.has('sleepwear'),
  },
  {
    label: 'bottoms',
    ok: (c) =>
      c.has('bottom') ||
      c.has('dress') ||
      c.has('suit') ||
      c.has('activewear') ||
      c.has('sleepwear') ||
      c.has('swimwear'),
  },
  { label: 'shoes', ok: (c) => c.has('shoes') || c.has('sleepwear') || c.has('swimwear') },
];

/** Essentials missing from a look ("shoes"), or [] when it's complete or still empty. */
export function lookGaps(items: readonly Item[]): string[] {
  if (!items.length) return [];
  const cats = new Set(items.map((i) => i.category));
  return ESSENTIALS.filter((e) => !e.ok(cats)).map((e) => e.label);
}

export interface PlanCheck {
  /** Days with at least one garment. */
  plannedDays: number;
  /** Garments worn in the plan, with the days (1-based) they're worn. */
  worn: Map<string, number[]>;
  /** Planned garments that aren't in the bag. */
  notInBag: string[];
  /** Planned garments that are in the wash, at the cleaner's or lent. */
  away: string[];
  /** Garments in the bag that no day uses (spares, or forgotten in the plan). */
  unplanned: string[];
  /** Days (1-based) whose looks are missing an essential, with what's missing. */
  gaps: { day: number; look: string; missing: string[] }[];
  /** Days (1-based) with nothing planned yet. */
  emptyDays: number[];
}

/** Compare the day-by-day plan with what's in the bag. */
export function checkPlan(bag: Bag, byId: ReadonlyMap<string, Item>): PlanCheck {
  const worn = new Map<string, number[]>();
  const gaps: PlanCheck['gaps'] = [];
  const emptyDays: number[] = [];
  let plannedDays = 0;
  bag.days.forEach((d, i) => {
    let any = false;
    d.looks.forEach((l, li) => {
      const items = l.itemIds.map((id) => byId.get(id)).filter((x): x is Item => !!x);
      if (items.length) any = true;
      for (const it of items) {
        const days = worn.get(it.id) ?? [];
        if (!days.includes(i + 1)) days.push(i + 1);
        worn.set(it.id, days);
      }
      const missing = lookGaps(items);
      // An unnamed look in a day with several is the daytime one (the first) or "look N".
      const look = l.label || (d.looks.length > 1 ? (li === 0 ? 'daytime' : `look ${li + 1}`) : '');
      if (missing.length) gaps.push({ day: i + 1, look, missing });
    });
    if (any) plannedDays++;
    else emptyDays.push(i + 1);
  });
  const inBag = unitsInBag(bag);
  return {
    plannedDays,
    worn,
    notInBag: [...worn.keys()].filter((id) => !inBag.has(id)),
    away: [...worn.keys()].filter((id) => !!byId.get(id)?.laundry),
    unplanned: [...inBag.keys()].filter((id) => byId.has(id) && !worn.has(id)),
    gaps,
    emptyDays,
  };
}

/**
 * Put garments in the bag: into an empty slot of a matching requirement when
 * there is one ("5 × T-shirts"), otherwise on the clothes list.
 */
export function addToBag(bag: Bag, itemIds: readonly string[], byId: ReadonlyMap<string, Item>): Bag {
  const inBag = unitsInBag(bag);
  let requirements = bag.requirements;
  const entries = [...bag.entries];
  for (const id of itemIds) {
    const item = byId.get(id);
    if (!item || inBag.has(id)) continue;
    inBag.set(id, 1);
    const qi = requirements.findIndex((q) => !q.soft && fitsRequirement(item, q) && q.slots.some((s) => !s.itemId));
    if (qi >= 0) {
      requirements = requirements.map((q, i) => {
        if (i !== qi) return q;
        const at = q.slots.findIndex((s) => !s.itemId);
        return { ...q, slots: q.slots.map((s, j) => (j === at ? { itemId: id, packed: false } : s)) };
      });
    } else entries.push({ itemId: id, qty: 1, packed: false });
  }
  return { ...bag, requirements, entries };
}
