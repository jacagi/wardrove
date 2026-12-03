// Wardrobe statistics: what you own, what you wear, what it costs per wear.
import { type Category, type ColorName, type Item, type Wear } from './types';
import { addDays, wearStats, type WearStat } from './wears';

export type Period = 'month' | '3m' | 'year' | 'all';

export const PERIODS: { id: Period; label: string }[] = [
  { id: 'month', label: 'This month' },
  { id: '3m', label: '3 months' },
  { id: 'year', label: 'This year' },
  { id: 'all', label: 'All time' },
];

/** First day of the period (inclusive), or '' for all time. */
export function periodStart(p: Period, today: string): string {
  if (p === 'month') return `${today.slice(0, 7)}-01`;
  if (p === 'year') return `${today.slice(0, 4)}-01-01`;
  if (p === '3m') return addDays(today, -90);
  return '';
}

/** What one garment costs per wear, from all-time wears. undefined without a price. */
export function costPerWear(item: Item, stat: WearStat | undefined): number | undefined {
  if (!item.price) return undefined;
  return (item.price * item.quantity) / Math.max(1, stat?.count ?? 0);
}

export interface Ranked {
  item: Item;
  count: number;
}

export interface Stats {
  garments: number;
  pieces: number;
  value: number;
  unpriced: number;
  daysLogged: number;
  /** Garments worn at least once in the period. */
  wornCount: number;
  mostWorn: Ranked[];
  /** Never worn (all time). */
  neverWorn: Item[];
  neverWornValue: number;
  /** Lowest cost per wear first, among priced garments worn at least once. */
  bestValue: { item: Item; cpw: number; wears: number }[];
  /** Highest cost per wear first, among priced garments (never worn = full price). */
  worstValue: { item: Item; cpw: number; wears: number }[];
  byCategory: { category: Category; total: number; worn: number }[];
  byColour: { colour: ColorName; count: number }[];
  gaps: string[];
}

export function computeStats(items: readonly Item[], wears: readonly Wear[], today: string, period: Period): Stats {
  const active = items.filter((i) => i.status === 'active');
  const start = periodStart(period, today);
  const inPeriod = wears.filter((w) => w.date >= start && w.date <= today);
  const periodStats = wearStats(inPeriod);
  const allStats = wearStats(wears);

  const priced = active.filter((i) => i.price > 0);
  const neverWorn = active.filter((i) => !allStats.has(i.id));
  const cpw = priced.map((item) => ({
    item,
    cpw: costPerWear(item, allStats.get(item.id))!,
    wears: allStats.get(item.id)?.count ?? 0,
  }));

  const bestValue = cpw
    .filter((x) => x.wears > 0)
    .sort((a, b) => a.cpw - b.cpw)
    .slice(0, 3);

  const cats = new Map<Category, { total: number; worn: number }>();
  for (const i of active) {
    const c = cats.get(i.category) ?? { total: 0, worn: 0 };
    c.total += 1;
    if (periodStats.has(i.id)) c.worn += 1;
    cats.set(i.category, c);
  }
  const colours = new Map<ColorName, number>();
  for (const i of active) if (i.colors[0]) colours.set(i.colors[0], (colours.get(i.colors[0]) ?? 0) + 1);

  return {
    garments: active.length,
    pieces: active.reduce((s, i) => s + i.quantity, 0),
    value: priced.reduce((s, i) => s + i.price * i.quantity, 0),
    unpriced: active.length - priced.length,
    daysLogged: new Set(inPeriod.map((w) => w.date)).size,
    wornCount: active.filter((i) => periodStats.has(i.id)).length,
    mostWorn: active
      .filter((i) => periodStats.has(i.id))
      .map((item) => ({ item, count: periodStats.get(item.id)!.count }))
      .sort((a, b) => b.count - a.count || a.item.name.localeCompare(b.item.name))
      .slice(0, 5),
    neverWorn,
    neverWornValue: neverWorn.reduce((s, i) => s + i.price * i.quantity, 0),
    bestValue,
    // The other end, without repeating the best ones.
    worstValue: [...cpw]
      .sort((a, b) => b.cpw - a.cpw)
      .filter((x) => !bestValue.some((y) => y.item.id === x.item.id))
      .slice(0, 3),
    byCategory: [...cats.entries()].map(([category, c]) => ({ category, ...c })).sort((a, b) => b.total - a.total),
    byColour: [...colours.entries()]
      .map(([colour, count]) => ({ colour, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8),
    gaps: findGaps(active),
  };
}

/** Simple wardrobe gaps: things most wardrobes need that this one lacks. */
export function findGaps(active: readonly Item[]): string[] {
  const usable = active.filter((i) => !i.letGo);
  const of = (c: Category) => usable.filter((i) => i.category === c);
  const gaps: string[] = [];
  const tops = of('top').length;
  const bottoms = of('bottom').length + of('dress').length;
  const shoes = of('shoes');
  const outer = of('outerwear');
  if (!tops) gaps.push('No tops yet.');
  if (!bottoms) gaps.push('No trousers, jeans or skirts yet.');
  if (!shoes.length) gaps.push('No shoes yet.');
  else if (!shoes.some((s) => s.formality >= 3)) gaps.push('No smart shoes (for work, a dinner or an event).');
  if (!outer.some((o) => o.warmth >= 4)) gaps.push('No warm coat for cold days.');
  if (!outer.some((o) => o.tags.includes('waterproof') || /rain|trench|parka|shell/.test(o.subcategory)))
    gaps.push('No rain jacket.');
  if (bottoms && tops / bottoms >= 4)
    gaps.push(
      `${tops} tops but only ${bottoms} bottom${bottoms === 1 ? '' : 's'}: another pair of trousers would make many more outfits.`,
    );
  if (shoes.length === 1 && tops + bottoms >= 8) gaps.push('Only one pair of shoes for the whole wardrobe.');
  return gaps;
}
