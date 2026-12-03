// "Should I buy it?": a quick, free check of a wishlist item against the
// wardrobe you already have. Rule-based (the Goes with and duplicate rules),
// so it's instant and needs no AI.
import { goesWith, pairScore } from './goesWith';
import { formatMoney } from './money';
import { findSimilar } from './similar';
import { findGaps } from './stats';
import { CATEGORY_LABELS, type Category, type Item, type Outfit } from './types';

export type Verdict = 'buy' | 'maybe' | 'skip';

export interface BuyPoint {
  good: boolean;
  text: string;
}

export interface BuyCheck {
  verdict: Verdict;
  points: BuyPoint[];
  /** Pieces it goes with, by category. */
  matches: { category: Category; items: Item[] }[];
  /** How many new top + bottoms + shoes outfits it would make (capped). */
  outfits: number;
  same: Item[];
  similar: Item[];
  /** Gaps it would fill. */
  fills: string[];
}

/** What an outfit needs besides this piece, by its category. */
const NEEDS: Partial<Record<Category, Category[][]>> = {
  top: [['bottom'], ['shoes']],
  bottom: [['top'], ['shoes']],
  shoes: [['top'], ['bottom']],
  outerwear: [['top'], ['bottom'], ['shoes']],
  dress: [['shoes']],
  suit: [['shoes']],
};

const MAX_OUTFITS = 99;

/** Count outfits around the piece: one match per needed slot, all pairs compatible. */
function countOutfits(wish: Item, matches: Map<Category, Item[]>, outfits: readonly Outfit[]): number {
  const needs = NEEDS[wish.category];
  if (!needs) return [...matches.values()].reduce((s, l) => s + l.length, 0);
  let n = 0;
  const walk = (slot: number, picked: Item[]) => {
    if (n >= MAX_OUTFITS) return;
    if (slot === needs.length) {
      n++;
      return;
    }
    const pool = needs[slot].flatMap((c) => matches.get(c) ?? []);
    for (const p of pool) {
      if (picked.every((q) => q.category === p.category || pairScore(p, q, outfits) !== null))
        walk(slot + 1, [...picked, p]);
      if (n >= MAX_OUTFITS) return;
    }
  };
  walk(0, []);
  return n;
}

export function shouldBuy(wish: Item, items: readonly Item[], outfits: readonly Outfit[] = []): BuyCheck {
  const owned = items.filter((i) => i.status === 'active' && !i.letGo && i.id !== wish.id);
  const asOwned: Item = { ...wish, status: 'active' };
  const { same, similar } = findSimilar(asOwned, owned);
  const groups = goesWith(asOwned, owned, outfits, 99);
  const matchMap = new Map(groups.map((g) => [g.category, g.matches.map((m) => m.item)]));
  const total = groups.reduce((s, g) => s + g.matches.length, 0);
  const made = countOutfits(asOwned, matchMap, outfits);
  const before = findGaps(owned);
  // Compare gaps by their wording without the numbers ("6 tops but only 1 bottom" is the same gap with 7 tops).
  const gapKey = (g: string) => g.replace(/\d+/g, '#');
  const after = new Set(findGaps([...owned, asOwned]).map(gapKey));
  const fills = before.filter((g) => !after.has(gapKey(g)));
  const sameType = owned.filter(
    (i) => i.category === wish.category && i.subcategory && i.subcategory === wish.subcategory,
  );

  const points: BuyPoint[] = [];
  let score = 0;
  if (same.length) {
    score -= 4;
    points.push({ good: false, text: `Looks like something you already own: ${same.map((i) => i.name).join(', ')}.` });
  } else if (similar.length) {
    score -= similar.length >= 2 ? 2 : 1;
    points.push({
      good: false,
      text: `${similar.length} similar piece${similar.length > 1 ? 's' : ''} already: ${similar
        .slice(0, 3)
        .map((i) => i.name)
        .join(', ')}.`,
    });
  } else points.push({ good: true, text: 'Nothing like it in your wardrobe yet.' });

  if (!total) {
    score -= 3;
    points.push({ good: false, text: 'Doesn’t go with anything you own yet.' });
  } else {
    const by = groups
      .filter((g) => g.matches.length)
      .map((g) => `${g.matches.length} ${CATEGORY_LABELS[g.category].toLowerCase()}`)
      .join(', ');
    score += total >= 8 ? 2 : total >= 3 ? 1 : 0;
    points.push({ good: total >= 3, text: `Goes with ${total} of your pieces (${by}).` });
  }
  if (NEEDS[wish.category]) {
    score += made >= 10 ? 1 : made === 0 ? -1 : 0;
    points.push({
      good: made > 0,
      text: made
        ? `About ${made >= MAX_OUTFITS ? `${MAX_OUTFITS}+` : made} new outfit${made === 1 ? '' : 's'} with what you have.`
        : 'No complete outfit with what you have (missing a matching piece to wear it with).',
    });
  }
  for (const g of fills) {
    score += 2;
    points.push({ good: true, text: `Fills a gap: ${g.replace(/^No /, 'you have no ').replace(/\.$/, '')}.` });
  }
  if (sameType.length >= 4 && !same.length) {
    score -= 1;
    points.push({
      good: false,
      text: `You already have ${sameType.length} ${wish.subcategory}${/s$/.test(wish.subcategory) ? '' : 's'}.`,
    });
  }
  if (wish.price) {
    const perWear = wish.price / 24;
    points.push({ good: true, text: `Worn twice a month for a year, it would cost ${formatMoney(perWear)} per wear.` });
  }

  const verdict: Verdict = score >= 2 ? 'buy' : score >= -1 ? 'maybe' : 'skip';
  return {
    verdict,
    points,
    matches: groups.map((g) => ({ category: g.category, items: g.matches.map((m) => m.item) })),
    outfits: made,
    same,
    similar,
    fills,
  };
}

export const VERDICT_LABELS: Record<Verdict, string> = {
  buy: 'Good buy',
  maybe: 'Think it over',
  skip: 'Probably skip',
};
