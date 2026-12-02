// Find garments in the wardrobe that look like a given one (duplicate warning).

import type { Item } from './types';

/** Garment types that mean the same thing, mapped to one word. */
const TYPE_SYNONYMS: Record<string, string> = {
  tee: 'tshirt',
  tshirt: 'tshirt',
  teeshirt: 'tshirt',
  jumper: 'sweater',
  pullover: 'sweater',
  sweater: 'sweater',
  knit: 'sweater',
  trouser: 'trousers',
  trousers: 'trousers',
  pant: 'trousers',
  pants: 'trousers',
  chino: 'chinos',
  chinos: 'chinos',
  khaki: 'chinos',
  khakis: 'chinos',
  jean: 'jeans',
  jeans: 'jeans',
  denim: 'jeans',
  sneaker: 'sneakers',
  sneakers: 'sneakers',
  trainer: 'sneakers',
  trainers: 'sneakers',
  hoody: 'hoodie',
  hoodie: 'hoodie',
  hoodies: 'hoodie',
  puffer: 'puffer',
  down: 'puffer',
  sock: 'socks',
  socks: 'socks',
};

const STOP = new Set(['the', 'a', 'and', 'with', 'of', 'in', 'fit', 'regular', 'basic', 'new']);

/** Normalised words of a free-text name/type: "Navy Crew-neck T-Shirts" → ["navy", "crew", "neck", "tshirt"]. */
export function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/t-?\s?shirts?\b/g, 'tshirt')
    .replace(/[-/]/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .split(/\s+/)
    .filter((w) => w && !STOP.has(w))
    .map((w) => TYPE_SYNONYMS[w] ?? TYPE_SYNONYMS[w.replace(/s$/, '')] ?? w.replace(/(?<!s)s$/, ''));
}

/** The garment type, from the subcategory or (if empty) the name. */
function garmentType(i: Item): Set<string> {
  const fromSub = words(i.subcategory);
  return new Set(fromSub.length ? fromSub : words(i.name));
}

const overlap = (a: Set<string>, b: Set<string>) => [...a].filter((x) => b.has(x)).length;

export interface SimilarItems {
  /** Probably the very same garment (offer to count one more instead). */
  same: Item[];
  /** Same kind of garment in the same main colour. */
  similar: Item[];
}

/** Garments in `items` that look like `item` (active ones only, most alike first). */
export function findSimilar(item: Item, items: readonly Item[]): SimilarItems {
  const type = garmentType(item);
  const nameWords = new Set(words(item.name));
  const main = item.colors[0];
  const scored: { other: Item; score: number; same: boolean }[] = [];

  for (const other of items) {
    if (other.id === item.id || other.status !== 'active' || other.category !== item.category) continue;
    const otherType = garmentType(other);
    const sameType = type.size > 0 && overlap(type, otherType) > 0;
    const otherName = new Set(words(other.name));
    const nameUnion = new Set([...nameWords, ...otherName]).size;
    const nameSimilarity = nameUnion ? overlap(nameWords, otherName) / nameUnion : 0;
    const sameMainColour = !main || !other.colors[0] ? null : main === other.colors[0];
    if (sameMainColour === false) continue; // a different colour is a different garment
    if (!sameType && nameSimilarity < 0.5) continue;

    const sameBrand = !item.brand || !other.brand || item.brand.toLowerCase() === other.brand.toLowerCase();
    // The same shirt in another size is a separate garment (e.g. M and L), not one more unit.
    const sameSize = !item.size || !other.size || item.size.trim().toLowerCase() === other.size.trim().toLowerCase();
    const same =
      sameBrand &&
      sameSize &&
      item.pattern === other.pattern &&
      (nameSimilarity >= 0.75 || (sameType && sameMainColour === true && nameSimilarity >= 0.5));
    const score =
      (sameType ? 3 : 0) + nameSimilarity * 3 + (sameMainColour ? 2 : 0) + (item.pattern === other.pattern ? 1 : 0);
    scored.push({ other, score, same });
  }

  scored.sort((a, b) => b.score - a.score);
  return {
    same: scored.filter((s) => s.same).map((s) => s.other),
    similar: scored.filter((s) => !s.same).map((s) => s.other),
  };
}
