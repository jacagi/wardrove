// The wardrobe's vocabulary: garment types and tags.
//
// Types ("t-shirt", "chinos") say WHAT a garment is; tags say what it's LIKE
// (style, role, feel, details). Neither should repeat another field: colours,
// patterns, seasons, occasions, fit and warmth have their own.
//
// Everything here is pure, so the tidy-up rules can be unit tested and used
// both on the phone and when cleaning the data repo.
import {
  CATEGORIES,
  COLOR_NAMES,
  FITS,
  OCCASIONS,
  PATTERNS,
  SEASONS,
  type Category,
  type Item,
  type Occasion,
  type Season,
} from './types';
import { normalizeTag } from './tags';

// ---- tags -------------------------------------------------------------------

export interface TagGroup {
  id: string;
  label: string;
  hint: string;
  tags: readonly string[];
}

export const TAG_GROUPS: readonly TagGroup[] = [
  {
    id: 'style',
    label: 'Style',
    hint: 'the look',
    tags: [
      'classic',
      'minimal',
      'preppy',
      'streetwear',
      'sporty',
      'elegant',
      'rugged',
      'workwear',
      'vintage',
      'nautical',
      'bohemian',
      'edgy',
      'techwear',
    ],
  },
  {
    id: 'role',
    label: 'Role',
    hint: 'how you use it',
    tags: ['basic', 'statement', 'layering', 'everyday', 'special occasion'],
  },
  {
    id: 'feel',
    label: 'Feel',
    hint: 'how it wears',
    tags: ['cozy', 'lightweight', 'soft', 'structured', 'stretchy', 'waterproof', 'breathable'],
  },
  {
    id: 'details',
    label: 'Details',
    hint: 'what stands out',
    tags: [
      'embroidered',
      'ribbed',
      'quilted',
      'hooded',
      'zip-up',
      'collared',
      'distressed',
      'cropped',
      'pleated',
      'faded',
    ],
  },
];

export const VOCAB_TAGS: readonly string[] = TAG_GROUPS.flatMap((g) => g.tags);

/** Group of a tag ('own' for the wardrobe's own words). */
export const tagGroup = (tag: string) => TAG_GROUPS.find((g) => g.tags.includes(tag))?.id ?? 'own';

/** Other spellings and near-synonyms of vocabulary tags. */
const TAG_SYNONYMS: Record<string, string> = {
  cosy: 'cozy',
  comfy: 'cozy',
  comfortable: 'cozy',
  minimalist: 'minimal',
  minimalistic: 'minimal',
  clean: 'minimal',
  basics: 'basic',
  essential: 'basic',
  essentials: 'basic',
  staple: 'basic',
  'wardrobe staple': 'basic',
  timeless: 'classic',
  traditional: 'classic',
  athletic: 'sporty',
  athleisure: 'sporty',
  sportswear: 'sporty',
  street: 'streetwear',
  urban: 'streetwear',
  retro: 'vintage',
  boho: 'bohemian',
  light: 'lightweight',
  'light weight': 'lightweight',
  stretch: 'stretchy',
  'water resistant': 'waterproof',
  'water-resistant': 'waterproof',
  'rain proof': 'waterproof',
  zip: 'zip-up',
  zipped: 'zip-up',
  'zip up': 'zip-up',
  'full zip': 'zip-up',
  hood: 'hooded',
  embroidery: 'embroidered',
  quilt: 'quilted',
  ribbing: 'ribbed',
  collar: 'collared',
  ripped: 'distressed',
  'statement piece': 'statement',
  layer: 'layering',
  'everyday wear': 'everyday',
  'daily wear': 'everyday',
  dressy: 'elegant',
  smart: 'elegant',
  sailor: 'nautical',
  outdoorsy: 'rugged',
};

/**
 * What a tag that repeats another field should become instead. Tags like
 * "casual" or "summer" are dropped from tags and set on that field.
 */
export interface FieldMove {
  occasions?: Occasion[];
  seasons?: Season[];
  formality?: number;
}

const FIELD_TAGS: Record<string, FieldMove> = {
  'smart casual': { occasions: ['smart', 'casual'] },
  'business casual': { occasions: ['work', 'smart'] },
  business: { occasions: ['work'] },
  office: { occasions: ['work'] },
  'work wear': { occasions: ['work'] },
  dressy: {},
  sport: { occasions: ['sport'] },
  sports: { occasions: ['sport'] },
  gym: { occasions: ['sport'] },
  loungewear: { occasions: ['lounge'] },
  'all season': { seasons: ['spring', 'summer', 'autumn', 'winter'] },
  'all-season': { seasons: ['spring', 'summer', 'autumn', 'winter'] },
  fall: { seasons: ['autumn'] },
  'winter wear': { seasons: ['winter'] },
  'summer wear': { seasons: ['summer'] },
};
for (const o of OCCASIONS) FIELD_TAGS[o] ??= { occasions: [o] };
for (const s of SEASONS) FIELD_TAGS[s] ??= { seasons: [s] };

/** Words that belong to another field and say nothing new as a tag. */
const COVERED = new Set<string>([
  ...COLOR_NAMES,
  ...PATTERNS,
  ...FITS.filter(Boolean),
  'warm',
  'cold weather',
  'oversized',
  'slim fit',
  'regular fit',
]);

export type TagFix =
  | { kind: 'keep'; tag: string }
  | { kind: 'rename'; tag: string; to: string; reason: string }
  | { kind: 'move'; tag: string; to: FieldMove; reason: string }
  | { kind: 'drop'; tag: string; reason: string };

/** How a single tag should be cleaned up. */
export function fixTag(raw: string): TagFix {
  const tag = normalizeTag(raw);
  if (VOCAB_TAGS.includes(tag)) return { kind: 'keep', tag };
  if (TAG_SYNONYMS[tag]) return { kind: 'rename', tag, to: TAG_SYNONYMS[tag], reason: 'same meaning' };
  const field = FIELD_TAGS[tag];
  if (field) {
    const what = field.occasions ? 'Occasions' : field.seasons ? 'Seasons' : 'another field';
    return { kind: 'move', tag, to: field, reason: `already covered by ${what}` };
  }
  if (COVERED.has(tag)) return { kind: 'drop', tag, reason: 'already covered by colour, pattern or fit' };
  const typo = closest(tag, VOCAB_TAGS);
  if (typo) return { kind: 'rename', tag, to: typo, reason: 'spelling' };
  return { kind: 'keep', tag };
}

/** Clean a list of tags: synonyms and typos renamed, field words removed, no duplicates. */
export function cleanTags(tags: readonly string[]): { tags: string[]; moves: FieldMove[] } {
  const out: string[] = [];
  const moves: FieldMove[] = [];
  for (const t of tags) {
    const f = fixTag(t);
    if (f.kind === 'keep' && f.tag && !out.includes(f.tag)) out.push(f.tag);
    if (f.kind === 'rename' && !out.includes(f.to)) out.push(f.to);
    if (f.kind === 'move') moves.push(f.to);
  }
  return { tags: out, moves };
}

// ---- types ------------------------------------------------------------------

/** Canonical garment types per category, with other names people use. */
export const TYPES: Record<Category, Record<string, readonly string[]>> = {
  top: {
    't-shirt': [
      'tee',
      't shirt',
      'tshirt',
      'tee shirt',
      'crew neck t-shirt',
      'crew-neck t-shirt',
      'short-sleeve t-shirt',
    ],
    'long-sleeve t-shirt': ['long sleeve t-shirt', 'long-sleeve tee', 'long sleeve tee', 'longsleeve'],
    'polo shirt': ['polo', 'short-sleeve polo'],
    'long-sleeve polo': ['long sleeve polo', 'long-sleeved polo', 'rugby shirt', 'rugby polo'],
    shirt: ['button-up shirt', 'button-down shirt', 'dress shirt'],
    'oxford shirt': ['oxford'],
    'flannel shirt': ['flannel', 'check shirt'],
    'linen shirt': [],
    overshirt: ['shacket', 'shirt jacket'],
    sweater: ['jumper', 'pullover', 'knit', 'knitted sweater', 'crewneck sweater', 'crew-neck sweater', 'knit sweater'],
    cardigan: [],
    'quarter-zip': ['half-zip', 'half zip', 'quarter zip', '1/4 zip'],
    turtleneck: ['roll neck', 'rollneck', 'polo neck'],
    sweatshirt: ['crewneck sweatshirt', 'crewneck', 'sweat'],
    hoodie: ['hooded sweatshirt', 'pullover hoodie', 'hoody'],
    'zip hoodie': ['zip-up hoodie', 'zip up hoodie', 'hooded jacket'],
    'tank top': ['vest top', 'singlet', 'tank'],
    blouse: [],
  },
  bottom: {
    jeans: ['denim', 'denim jeans', 'denim trousers'],
    chinos: ['chino', 'chino trousers', 'chino pants', 'khakis', 'khaki trousers'],
    trousers: ['pants', 'slacks', 'casual trousers'],
    'dress trousers': ['suit trousers', 'tailored trousers', 'formal trousers'],
    'cargo trousers': ['cargo pants', 'cargos'],
    sweatpants: ['joggers', 'track pants', 'tracksuit bottoms', 'sweat pants', 'jogging bottoms'],
    shorts: [],
    skirt: [],
  },
  outerwear: {
    'puffer jacket': ['puffer', 'down jacket', 'quilted jacket', 'padded jacket'],
    'rain jacket': ['raincoat', 'rain coat', 'shell jacket'],
    jacket: [],
    'denim jacket': ['jean jacket'],
    'leather jacket': [],
    'bomber jacket': ['bomber'],
    'field jacket': ['utility jacket'],
    coat: [],
    overcoat: ['wool coat', 'topcoat'],
    'trench coat': ['trench', 'mac'],
    parka: [],
    blazer: ['sport coat', 'suit jacket'],
    gilet: ['vest', 'body warmer', 'puffer vest'],
    fleece: ['fleece jacket'],
  },
  dress: { dress: [], 'shirt dress': [], 'maxi dress': [], 'midi dress': [] },
  suit: { suit: [], 'two-piece suit': [], tuxedo: [] },
  shoes: {
    sneakers: ['trainers', 'casual sneakers', 'sneaker', 'casual shoes', 'low-top sneakers', 'low top sneakers'],
    'running shoes': ['runners', 'running trainers'],
    boots: ['ankle boots'],
    'chelsea boots': ['chelsea'],
    'hiking boots': ['walking boots'],
    loafers: ['loafer', 'penny loafers'],
    'derby shoes': ['derbies', 'derby'],
    'oxford shoes': ['oxfords'],
    'boat shoes': ['deck shoes'],
    sandals: [],
    slippers: [],
  },
  bag: { backpack: [], 'tote bag': ['tote'], 'messenger bag': [], 'duffel bag': ['weekender'] },
  accessory: {
    belt: ['leather belt'],
    socks: ['sock', 'dress socks'],
    cap: ['baseball cap'],
    beanie: ['knit hat', 'woolly hat'],
    scarf: [],
    gloves: [],
    tie: [],
    watch: [],
    sunglasses: [],
  },
  activewear: { 'sports t-shirt': ['training t-shirt'], 'running shorts': [], leggings: [], 'track jacket': [] },
  sleepwear: { pyjamas: ['pajamas', 'pjs'], 'pyjama top': [], 'pyjama bottoms': ['pajama pants', 'lounge pants'] },
  swimwear: { 'swim shorts': ['swimming shorts', 'board shorts'], swimsuit: [], bikini: [] },
  underwear: { boxers: ['boxer shorts'], briefs: [], undershirt: [] },
};

const canonByName = new Map<string, { type: string; category: Category }>();
for (const category of CATEGORIES)
  for (const [type, others] of Object.entries(TYPES[category])) {
    canonByName.set(type, { type, category });
    for (const o of others) if (!canonByName.has(o)) canonByName.set(o, { type, category });
  }

/** Canonical types for a category, for suggestions. */
export const typesFor = (category: Category) => Object.keys(TYPES[category]);

export interface TypeFix {
  /** The type to use. */
  type: string;
  /** Words split off the type that make good tags ("embroidered t-shirt" → "embroidered"). */
  tags: string[];
  /** Why it changed, or '' if it didn't. */
  reason: string;
}

const cleanTypeText = (s: string) =>
  s
    .trim()
    .toLowerCase()
    .replace(/[_]/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\bt ?shirts?\b/g, 't-shirt');

/**
 * Canonical form of a garment type: synonyms ("khakis" → "chinos"), spelling
 * ("t-shrit" → "t-shirt"), and extra words split off ("embroidered t-shirt" →
 * "t-shirt" + tag "embroidered"; "casual sneakers" → "sneakers").
 * Types it doesn't know are kept as written.
 */
export function fixType(raw: string, category?: Category): TypeFix {
  const text = cleanTypeText(raw);
  if (!text) return { type: '', tags: [], reason: '' };
  const direct = lookup(text, category);
  if (direct) return { type: direct, tags: [], reason: direct === text ? '' : 'same thing' };

  // Leading words that are tags, colours, occasions or fits, before a known type.
  const words = text.split(' ');
  for (let i = 1; i < words.length; i++) {
    const rest = words.slice(i).join(' ');
    const type = lookup(rest, category);
    if (!type) continue;
    const extra = words.slice(0, i);
    if (!extra.every(isModifier)) continue;
    const tags = cleanTags(extra.map((w) => TAG_SYNONYMS[w] ?? w).filter((w) => VOCAB_TAGS.includes(w))).tags;
    return { type, tags, reason: tags.length ? 'detail moved to tags' : 'extra words' };
  }

  // Spelling mistakes ("t-shrit", "log-sleaved polo").
  const pool = category ? [...canonByName.entries()].filter(([, v]) => v.category === category) : [...canonByName];
  const typo = closest(
    text,
    pool.map(([k]) => k),
  );
  if (typo) return { type: canonByName.get(typo)!.type, tags: [], reason: 'spelling' };
  return { type: text, tags: [], reason: text === raw ? '' : 'spelling' };
}

function lookup(text: string, category?: Category) {
  const hit = canonByName.get(text) ?? canonByName.get(text.replace(/s$/, ''));
  if (!hit) return undefined;
  // A known type from another category (e.g. "vest") is still a fine name, keep it as is.
  return !category || hit.category === category ? hit.type : undefined;
}

const MODIFIERS = new Set<string>([
  ...VOCAB_TAGS,
  ...Object.keys(TAG_SYNONYMS),
  ...OCCASIONS,
  ...SEASONS,
  ...COLOR_NAMES,
  ...PATTERNS,
  ...FITS.filter(Boolean),
  'basic',
  'plain',
  'classic',
  'cotton',
  'wool',
  'linen',
  'knit',
  'knitted',
  'men',
  "men's",
  'mens',
  'women',
  "women's",
  'womens',
  'everyday',
  'smart',
  'heavy',
  'thick',
  'thin',
]);
const isModifier = (w: string) => MODIFIERS.has(w);

// ---- shared -------------------------------------------------------------------

/** Damerau–Levenshtein distance (transpositions count as one edit). */
export function editDistance(a: string, b: string): number {
  const d: number[][] = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1])
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  return d[a.length][b.length];
}

/** The candidate within a small spelling distance (1 edit, 2 for longer words), if exactly one is closest. */
export function closest(word: string, candidates: readonly string[]): string | undefined {
  if (word.length < 4) return undefined;
  const max = word.length >= 8 ? 2 : 1;
  let best: string | undefined;
  let bestD = max + 1;
  let tie = false;
  for (const c of candidates) {
    if (Math.abs(c.length - word.length) > max) continue;
    const dist = editDistance(word, c);
    if (dist < bestD) {
      best = c;
      bestD = dist;
      tie = false;
    } else if (dist === bestD) tie = true;
  }
  return best && !tie && bestD > 0 ? best : undefined;
}

// ---- whole items ----------------------------------------------------------------

export interface ItemFix {
  item: Item;
  changes: string[];
}

/** Apply every tidy-up rule to one garment, with a readable list of changes. Null if nothing changes. */
export function tidyItem(item: Item): ItemFix | null {
  const next = cleanSuggestion(item);
  const changes: string[] = [];
  if (next.subcategory !== item.subcategory) {
    const t = fixType(item.subcategory, item.category);
    changes.push(
      `Type “${item.subcategory}” → “${next.subcategory}”${t.tags.length ? ` (“${t.tags.join(', ')}” becomes a tag)` : ''}`,
    );
  }
  for (const raw of item.tags) {
    const f = fixTag(raw);
    if (f.kind === 'rename') changes.push(`Tag “${f.tag}” → “${f.to}” (${f.reason})`);
    else if (f.kind !== 'keep') changes.push(`Tag “${f.tag}” removed: ${f.reason}`);
  }
  for (const o of next.occasions) if (!item.occasions.includes(o)) changes.push(`Occasion “${o}” added`);
  for (const s of next.seasons) if (!item.seasons.includes(s)) changes.push(`Season “${s}” added`);
  if (!changes.length && next.tags.join() === item.tags.join()) return null;
  if (!changes.length) changes.push('Duplicate tags removed');
  return { item: next, changes };
}

/** Rename or merge a tag across garments (to = '' deletes it). Returns the changed garments. */
export function renameTag(items: readonly Item[], from: string, to: string): Item[] {
  const target = normalizeTag(to);
  return items
    .filter((i) => i.tags.includes(from))
    .map((i) => {
      const tags = i.tags.flatMap((t) => (t === from ? (target ? [target] : []) : [t]));
      return { ...i, tags: [...new Set(tags)] };
    });
}

/** Rename or merge a garment type across garments. Returns the changed garments. */
export function renameType(items: readonly Item[], from: string, to: string): Item[] {
  const target = to.trim().toLowerCase();
  return items
    .filter((i) => i.subcategory === from && target && target !== from)
    .map((i) => ({ ...i, subcategory: target }));
}

/** Types in use, most used first, with counts. */
export function typesInUse(items: readonly Item[]) {
  const counts = new Map<string, { type: string; category: Category; count: number }>();
  for (const i of items) {
    if (!i.subcategory) continue;
    const key = `${i.category}|${i.subcategory}`;
    const e = counts.get(key) ?? { type: i.subcategory, category: i.category, count: 0 };
    e.count++;
    counts.set(key, e);
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.type.localeCompare(b.type));
}

// ---- guidance for Claude --------------------------------------------------------

export const FORMALITY_GUIDE = `Formality, 1-5:
1 = gym, lounge, sleep (sweatpants, pyjamas, flip-flops, sports kit)
2 = everyday casual (t-shirts, hoodies, sweatshirts, jeans, shorts, sneakers, puffer jackets, caps)
3 = smart casual (polo shirts, oxford or linen shirts, overshirts, knit sweaters, chinos, clean leather sneakers, boots, leather belts)
4 = business (dress shirts, blazers, dress trousers, loafers, derby shoes, wool overcoats, ties)
5 = formal (suits, tuxedos, oxford shoes, evening dresses)`;

export const WARMTH_GUIDE = `Warmth, 1-5:
1 = hot weather only (tank tops, linen, shorts, sandals, swimwear)
2 = light (t-shirts, shirts, light trousers, sneakers)
3 = mid-weight (sweatshirts, light knits, jeans, chinos, boots, light jackets)
4 = warm (thick knits, fleece, wool trousers, padded jackets)
5 = heavy winter (puffer jackets, parkas, wool coats, beanies, gloves)`;

/** Tag instructions shared by the tagger and "Paste from Claude". */
export function tagGuide(ownTags: readonly string[] = []) {
  const own = ownTags.filter((t) => !VOCAB_TAGS.includes(t)).slice(0, 30);
  return `Tags say what the item is LIKE, not what it is. Pick 2-4, from these groups:
${TAG_GROUPS.map((g) => `- ${g.label} (${g.hint}): ${g.tags.join(', ')}`).join('\n')}${
    own.length ? `\n- Also used in this wardrobe: ${own.join(', ')}` : ''
  }
Use your own word only if nothing above fits. Never use occasion, season, colour, pattern or fit words as tags (casual, smart casual, work, summer, navy, striped, slim…): they have their own fields. Use "basic" only for plain staples with no notable details.`;
}

/** Type instructions: reuse the wardrobe's own names, keep details out of the type. */
export function typeGuide(ownTypes: readonly string[] = []) {
  const own = [...new Set(ownTypes)].slice(0, 60);
  return `The type (subcategory) is a short lowercase garment name with no colour, material or details ("t-shirt", not "embroidered navy t-shirt"; details go in tags).${
    own.length ? ` Reuse one of the names already in this wardrobe when it fits: ${own.join(', ')}.` : ''
  } Otherwise prefer a common name such as: ${CATEGORIES.map((c) => typesFor(c).slice(0, 6).join(', ')).join(', ')}.`;
}

/**
 * Clean up suggested fields (from Claude or an import) with the same rules as
 * the tidy-up: canonical type, clean tags, field words moved to their field.
 */
export function cleanSuggestion<
  T extends { category: Category; subcategory: string; tags: string[]; occasions: Occasion[]; seasons: Season[] },
>(t: T, maxTags = Infinity): T {
  const type = fixType(t.subcategory, t.category);
  const cleaned = cleanTags([...t.tags, ...type.tags]);
  const occasions = [...t.occasions];
  const seasons = [...t.seasons];
  for (const m of cleaned.moves) {
    for (const o of m.occasions ?? []) if (!occasions.includes(o)) occasions.push(o);
    for (const s of m.seasons ?? []) if (!seasons.includes(s)) seasons.push(s);
  }
  return { ...t, subcategory: type.type, tags: cleaned.tags.slice(0, maxTags), occasions, seasons };
}
