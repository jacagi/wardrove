// "Goes with": simple styling rules (no AI) to suggest pieces that pair well.

import { words } from './similar';
import { LAYER_ORDER, needsFixing, type Category, type ColorName, type Item, type Outfit } from './types';

/** Which categories are worn together with each category. */
const PAIRS: Partial<Record<Category, Category[]>> = {
  top: ['bottom', 'outerwear', 'shoes', 'accessory', 'bag'],
  bottom: ['top', 'outerwear', 'shoes', 'accessory', 'bag'],
  outerwear: ['top', 'bottom', 'dress', 'suit', 'shoes', 'accessory', 'bag'],
  dress: ['outerwear', 'shoes', 'bag', 'accessory'],
  suit: ['top', 'outerwear', 'shoes', 'accessory', 'bag'],
  shoes: ['top', 'bottom', 'dress', 'suit', 'outerwear'],
  bag: ['top', 'bottom', 'dress', 'suit', 'outerwear', 'shoes'],
  accessory: ['top', 'bottom', 'dress', 'suit', 'outerwear', 'shoes'],
  activewear: ['activewear', 'outerwear', 'shoes'],
};

const NEUTRALS = new Set<ColorName>([
  'black',
  'white',
  'grey',
  'charcoal',
  'navy',
  'beige',
  'cream',
  'khaki',
  'tan',
  'brown',
  'olive',
  'silver',
  'gold',
]);

/** Colour pairs that are classics together. */
const CLASSIC: [ColorName[], ColorName[]][] = [
  [['blue', 'light blue'], ['brown', 'tan', 'beige', 'white', 'navy']],
  [['green', 'olive'], ['beige', 'khaki', 'cream', 'brown', 'tan', 'white', 'navy']],
  [['burgundy'], ['grey', 'navy', 'beige', 'cream', 'charcoal']],
  [['navy'], ['white', 'beige', 'grey', 'tan', 'cream', 'khaki']],
  [['black'], ['white', 'grey']],
  [['teal'], ['beige', 'cream', 'white', 'navy']],
];

/** Bright colours that fight each other. */
const CLASHES: [ColorName, ColorName][] = [
  ['red', 'pink'],
  ['red', 'orange'],
  ['orange', 'pink'],
  ['red', 'purple'],
  ['green', 'red'],
  ['orange', 'purple'],
  ['yellow', 'purple'],
  ['multicolor', 'red'],
  ['multicolor', 'orange'],
  ['multicolor', 'pink'],
  ['multicolor', 'multicolor'],
];

const BUSY_PATTERNS = new Set(['striped', 'checked', 'plaid', 'dotted', 'floral', 'graphic', 'camo', 'animal']);

const isDenim = (i: Item) => words(`${i.subcategory} ${i.name}`).includes('jeans') || i.material.toLowerCase().includes('denim');

/** Colours that count as "bold" (not neutral) for this garment. */
function boldColours(i: Item): ColorName[] {
  if (isDenim(i)) return []; // denim goes with everything
  return i.colors.filter((c) => !NEUTRALS.has(c));
}

function colourScore(a: Item, b: Item): number | null {
  if (!a.colors.length || !b.colors.length) return 0;
  const boldA = boldColours(a);
  const boldB = boldColours(b);
  for (const x of boldA)
    for (const y of boldB)
      if (CLASHES.some(([p, q]) => (p === x && q === y) || (p === y && q === x))) return null;

  let score = 0;
  if (!boldA.length || !boldB.length) score += 2; // a neutral goes with anything
  else if (boldA[0] === boldB[0]) score -= 1; // the same bright colour twice is a lot
  else score -= 1; // two different bright colours: possible, but risky
  const [ma, mb] = [a.colors[0], b.colors[0]];
  if (CLASSIC.some(([p, q]) => (p.includes(ma) && q.includes(mb)) || (p.includes(mb) && q.includes(ma)))) score += 1;
  return score;
}

/**
 * How well two garments go together (higher is better), or null when they
 * don't belong together at all.
 */
export function pairScore(a: Item, b: Item, outfits: readonly Outfit[] = []): number | null {
  if (a.id === b.id) return null;
  if (!PAIRS[a.category]?.includes(b.category)) return null;

  // Already combined in one of your outfits: a safe bet.
  const together = outfits.some((o) => o.itemIds.includes(a.id) && o.itemIds.includes(b.id));

  const minor = (c: Category) => c === 'accessory' || c === 'bag';
  const diff = Math.abs(a.formality - b.formality);
  // Shoes and accessories mix more freely (sneakers with chinos are fine).
  const isExtra = (c: Category) => minor(c) || c === 'shoes';
  const maxGap = isExtra(a.category) || isExtra(b.category) ? 3 : 2;
  if (diff > maxGap && !together) return null;
  let score = together ? 4 : 0;
  const weight = minor(a.category) || minor(b.category) ? 0.5 : 1;
  score += weight * (diff === 0 ? 2 : diff === 1 ? 1 : diff === 2 ? -1 : -3);

  if (a.seasons.length && b.seasons.length) {
    if (!a.seasons.some((s) => b.seasons.includes(s))) {
      if (!together) return null;
    } else score += 1;
  }
  if (a.occasions.length && b.occasions.length) {
    const shared = a.occasions.filter((o) => b.occasions.includes(o)).length;
    score += shared ? Math.min(2, shared) : -1;
  }
  const clothes = new Set<Category>(['top', 'bottom', 'dress']);
  if (clothes.has(a.category) && clothes.has(b.category) && Math.abs(a.warmth - b.warmth) >= 3) score -= 1;

  if (BUSY_PATTERNS.has(a.pattern) && BUSY_PATTERNS.has(b.pattern)) score -= 3;

  const colour = colourScore(a, b);
  if (colour === null) return together ? score : null;
  return score + colour;
}

/** Can this piece be suggested right now? */
export const wearable = (i: Item) => i.status === 'active' && !i.letGo && !needsFixing(i.condition);

export interface Match {
  item: Item;
  score: number;
  together: boolean;
}

const MIN_SCORE = 2;

/** Best matches for one garment, grouped by category (head-to-toe order). */
export function goesWith(
  item: Item,
  items: readonly Item[],
  outfits: readonly Outfit[] = [],
  perCategory = 6,
): { category: Category; matches: Match[] }[] {
  const byCat = new Map<Category, Match[]>();
  for (const other of items) {
    if (!wearable(other)) continue;
    const score = pairScore(item, other, outfits);
    if (score === null || score < MIN_SCORE) continue;
    const together = outfits.some((o) => o.itemIds.includes(item.id) && o.itemIds.includes(other.id));
    const list = byCat.get(other.category) ?? [];
    list.push({ item: other, score, together });
    byCat.set(other.category, list);
  }
  return LAYER_ORDER.filter((c) => byCat.has(c)).map((category) => ({
    category,
    matches: byCat
      .get(category)!
      .sort((a, b) => b.score - a.score || b.item.createdAt.localeCompare(a.item.createdAt))
      .slice(0, perCategory),
  }));
}

/**
 * For the outfit builder: how well a candidate goes with all the pieces
 * already picked. null = clashes with one of them; undefined = nothing to
 * compare with (e.g. only other tops picked).
 */
export function fitsWithAll(
  candidate: Item,
  picked: readonly Item[],
  outfits: readonly Outfit[] = [],
): number | null | undefined {
  let worst: number | undefined;
  for (const p of picked) {
    if (p.id === candidate.id) continue;
    if (!PAIRS[p.category]?.includes(candidate.category)) continue; // e.g. two tops: no opinion
    const s = pairScore(p, candidate, outfits);
    if (s === null) return null;
    worst = worst === undefined ? s : Math.min(worst, s);
  }
  return worst;
}

export const isGoodMatch = (score: number | null | undefined) => typeof score === 'number' && score >= MIN_SCORE;
