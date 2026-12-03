// "Dress me": outfit suggestions from your own wardrobe for today's weather
// and occasion. Rule-based (no AI): the "Goes with" styling rules for how
// pieces pair, plus weather, occasion, and what you wore recently.
import { pairScore, wearable } from './goesWith';
import { isAvailable, type Category, type Item, type Occasion, type Outfit, type Season } from './types';
import { daysBetween, type WearStat } from './wears';

/** What the weather asks for. */
export interface Climate {
  /** Daytime high and night low, °C. */
  high: number;
  low: number;
  /** Chance of rain, 0-100. */
  rain: number;
  season: Season;
}

export interface DressOptions {
  items: readonly Item[];
  outfits?: readonly Outfit[];
  wear?: ReadonlyMap<string, WearStat>;
  climate?: Climate;
  /** Fallback season when there's no weather. */
  season: Season;
  occasion?: Occasion;
  today: string;
  /** Pieces that must stay (locked by you). */
  locked?: readonly string[];
  /** Pieces to leave out (swapped away). */
  avoid?: readonly string[];
  /** Different seed = a different shuffle. */
  seed?: number;
  /** Pieces just shown (before a Shuffle): they go to the back, so something new comes up. */
  shown?: readonly string[];
  /** How many suggestions. */
  count?: number;
}

export interface Suggestion {
  pieces: Item[];
  score: number;
  /** Short reasons, e.g. "Light layers for 18°", "Not worn for 3 weeks". */
  why: string[];
}

/** Slots of an outfit, in wearing order. */
type Slot = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes';

/** Season from the month (northern or southern hemisphere). */
export function seasonFor(date: string, southern = false): Season {
  const m = Number(date.slice(5, 7));
  const north: Season = m <= 2 || m === 12 ? 'winter' : m <= 5 ? 'spring' : m <= 8 ? 'summer' : 'autumn';
  if (!southern) return north;
  return ({ winter: 'summer', spring: 'autumn', summer: 'winter', autumn: 'spring' } as const)[north];
}

/** Warmth (1-5) the clothes should have, and whether a jacket or coat is needed. */
export function warmthFor(c: Climate | undefined, season: Season) {
  // Feels like the middle of the day, nudged toward the low (mornings and evenings).
  const t = c ? c.high * 0.65 + c.low * 0.35 : { summer: 26, spring: 17, autumn: 14, winter: 6 }[season];
  const target = t >= 24 ? 1.5 : t >= 19 ? 2 : t >= 14 ? 3 : t >= 8 ? 3.5 : 4.5;
  const outer: 'none' | 'light' | 'warm' = t >= 20 && (!c || c.rain < 50) ? 'none' : t >= 13 ? 'light' : 'warm';
  return { t, target, outer, rainy: (c?.rain ?? 0) >= 50 };
}

/** Deterministic random numbers (mulberry32), so a seed gives the same shuffle. */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SLOT_OF: Partial<Record<Category, Slot>> = {
  top: 'top',
  bottom: 'bottom',
  dress: 'dress',
  suit: 'dress', // a suit covers top and bottom like a dress (a shirt under it is optional)
  outerwear: 'outerwear',
  shoes: 'shoes',
};

const KNITS = /sweater|jumper|sweatshirt|hoodie|cardigan|quarter-zip|turtleneck|fleece/;

/** How well one piece suits the day on its own (higher is better). */
function pieceScore(i: Item, o: DressOptions, w: ReturnType<typeof warmthFor>): number {
  let s = 0;
  const season = o.climate?.season ?? o.season;
  if (i.seasons.length && !i.seasons.includes(season)) s -= 3;
  if (o.occasion) s += i.occasions.includes(o.occasion) ? 2 : i.occasions.length ? -3 : 0;
  const slot = SLOT_OF[i.category];
  if (slot === 'outerwear') {
    // Light jackets (warmth ≤ 3) for mild days, coats and puffers for cold ones.
    const want = w.outer === 'warm' ? 4.5 : 2.5;
    s -= Math.abs(i.warmth - want);
    if (w.rainy && i.tags.includes('waterproof')) s += 2;
  } else if (slot === 'shoes') {
    if (w.target >= 4 && i.warmth <= 1) s -= 3; // no sandals in the cold
    if (w.target <= 1.5 && i.warmth >= 4) s -= 2; // no winter boots in the heat
  } else {
    // Knits and hoodies are too warm on a hot day, whatever their weight.
    if (w.t >= 23 && KNITS.test(i.subcategory)) s -= 4;
    // Under a coat, the top can be a bit lighter.
    const target = slot === 'top' && w.outer === 'warm' ? w.target - 0.75 : w.target;
    s -= Math.abs(i.warmth - target) * 1.2;
  }
  // Rotate: what you wore in the last days goes to the back, long-forgotten pieces come forward.
  const last = o.wear?.get(i.id)?.last;
  const gap = last ? daysBetween(last, o.today) : 999;
  if (gap <= 1) s -= 4;
  else if (gap <= 3) s -= 2;
  else if (gap <= 7) s -= 0.5;
  else if (gap >= 30) s += 0.5;
  if (i.favorite) s += 0.5;
  if (o.shown?.includes(i.id)) s -= 1.5;
  return s;
}

/** Outfit suggestions, best first, each different from the others. */
export function dressMe(o: DressOptions): Suggestion[] {
  const w = warmthFor(o.climate, o.season);
  const locked = new Set(o.locked ?? []);
  const avoid = new Set(o.avoid ?? []);
  const random = rng(o.seed ?? 1);
  const pool = o.items.filter(
    (i) => ((wearable(i) && isAvailable(i)) || locked.has(i.id)) && !avoid.has(i.id) && SLOT_OF[i.category] !== undefined,
  );
  const scored = new Map(pool.map((i) => [i.id, pieceScore(i, o, w)]));

  /** Candidates for a slot: the locked one, or the best few (with a little shuffle noise). */
  const candidates = (slot: Slot, keep = 8): (Item | null)[] => {
    const all = pool.filter((i) => SLOT_OF[i.category] === slot);
    const lockedHere = all.filter((i) => locked.has(i.id));
    if (lockedHere.length) return lockedHere;
    return all
      .map((i) => ({ i, s: scored.get(i.id)! + random() * 2.5 }))
      .sort((a, b) => b.s - a.s)
      .slice(0, keep)
      .map((x) => x.i);
  };

  const lockedSlots = new Set([...locked].map((id) => SLOT_OF[o.items.find((i) => i.id === id)?.category ?? 'bag']));
  const useDress = lockedSlots.has('dress') || (!lockedSlots.has('top') && !lockedSlots.has('bottom'));
  const shoes = candidates('shoes');
  const outer: (Item | null)[] =
    w.outer === 'none' && !lockedSlots.has('outerwear') ? [null] : [...candidates('outerwear', 4)];
  // A jacket is optional when it's mild, unless it's going to rain.
  if (w.outer === 'light' && !w.rainy && !lockedSlots.has('outerwear')) outer.push(null);
  const bases: Item[][] = [];
  for (const t of candidates('top')) for (const b of candidates('bottom')) if (t && b) bases.push([t, b]);
  if (useDress) for (const d of candidates('dress', 4)) if (d) bases.push([d]);

  const combos: Suggestion[] = [];
  for (const base of bases)
    for (const sh of shoes.length ? shoes : [null])
      for (const ou of outer.length ? outer : [null]) {
        const pieces = [...base, ...(ou ? [ou] : []), ...(sh ? [sh] : [])];
        let score = 0;
        let clash = false;
        for (let a = 0; a < pieces.length && !clash; a++)
          for (let b = a + 1; b < pieces.length; b++) {
            const p = pairScore(pieces[a], pieces[b], o.outfits);
            if (p === null) {
              clash = true;
              break;
            }
            score += p;
          }
        if (clash) continue;
        const pairs = (pieces.length * (pieces.length - 1)) / 2 || 1;
        score = score / pairs + pieces.reduce((s, p) => s + scored.get(p.id)! * 1.5, 0) / pieces.length;
        if (!sh) score -= 2; // an outfit without shoes is a last resort
        if ((w.outer === 'warm' || w.rainy) && !ou) score -= 3;
        score += random() * 1.5; // a little variety, so Shuffle gives something new
        combos.push({ pieces, score, why: [] });
      }

  combos.sort((a, b) => b.score - a.score);
  // Keep suggestions different: each one changes at least two pieces from the ones before.
  const out: Suggestion[] = [];
  for (const c of combos) {
    if (out.length >= (o.count ?? 3)) break;
    const ids = new Set(c.pieces.map((p) => p.id));
    if (out.some((x) => x.pieces.filter((p) => ids.has(p.id)).length > Math.max(1, c.pieces.length - 2))) continue;
    out.push({ ...c, why: reasons(c.pieces, o, w) });
  }
  return out;
}

function reasons(pieces: Item[], o: DressOptions, w: ReturnType<typeof warmthFor>): string[] {
  const why: string[] = [];
  if (o.climate) {
    const outer = pieces.find((p) => p.category === 'outerwear');
    why.push(
      outer
        ? `${outer.warmth >= 4 ? 'Warm coat' : 'A light layer'} for ${Math.round(o.climate.low)}–${Math.round(o.climate.high)}°`
        : `Light enough for ${Math.round(o.climate.high)}°`,
    );
    if (w.rainy)
      why.push(pieces.some((p) => p.tags.includes('waterproof')) ? 'Waterproof for the rain' : 'Take an umbrella');
  }
  const together = o.outfits?.some((f) => pieces.filter((p) => f.itemIds.includes(p.id)).length >= 2);
  if (together) why.push('Pieces you’ve worn together before');
  // Only once there's a wear log to go by.
  if (o.wear?.size) {
    const never = pieces.filter((p) => !o.wear!.has(p.id));
    const stale = pieces.filter((p) => {
      const last = o.wear!.get(p.id)?.last;
      return last && daysBetween(last, o.today) >= 21;
    });
    if (never.length) why.push(`${never.length === 1 ? never[0].name : `${never.length} pieces`} never worn yet`);
    if (stale.length)
      why.push(`${stale.length === 1 ? stale[0].name : `${stale.length} pieces`} not worn for 3+ weeks`);
  }
  return why;
}

/** Best replacement for one piece, keeping the others (for the swap button). Returns the new piece(s). */
export function swapPiece(current: readonly Item[], out: Item, o: DressOptions): Item[] {
  const keep = current.filter((p) => p.id !== out.id);
  const [best] = dressMe({
    ...o,
    locked: keep.map((p) => p.id),
    avoid: [...(o.avoid ?? []), out.id],
    count: 1,
  });
  return best?.pieces.filter((p) => !keep.some((k) => k.id === p.id)) ?? [];
}
