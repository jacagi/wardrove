// Wardrobe data model. This is the schema of `wardrobe.json` in the data repo,
// so keep changes backwards compatible (normalizeItem fills in anything missing).

export const CATEGORIES = [
  'top',
  'bottom',
  'outerwear',
  'dress',
  'suit',
  'shoes',
  'bag',
  'accessory',
  'activewear',
  'sleepwear',
  'swimwear',
  'underwear',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const CATEGORY_LABELS: Record<Category, string> = {
  top: 'Tops',
  bottom: 'Bottoms',
  outerwear: 'Outerwear',
  dress: 'Dresses',
  suit: 'Suits',
  shoes: 'Shoes',
  bag: 'Bags',
  accessory: 'Accessories',
  activewear: 'Activewear',
  sleepwear: 'Sleepwear',
  swimwear: 'Swimwear',
  underwear: 'Underwear',
};

/** Fixed colour vocabulary so filtering and outfit matching stay consistent. */
export const COLORS = {
  black: '#111111',
  white: '#f7f7f5',
  grey: '#8f8f8f',
  charcoal: '#3a3a3c',
  navy: '#1f2a4d',
  blue: '#2f6fd6',
  'light blue': '#9cc3ee',
  teal: '#1f8a8a',
  green: '#3d8b4f',
  olive: '#6b6b2e',
  khaki: '#b9a77a',
  beige: '#ddcfb4',
  cream: '#f2ead3',
  brown: '#6e4b2f',
  tan: '#c19a6b',
  red: '#c8312f',
  burgundy: '#6d1f2e',
  pink: '#ee9cb8',
  purple: '#6f4a9e',
  yellow: '#f0cc3f',
  orange: '#e9792f',
  gold: '#c9a227',
  silver: '#c0c4c8',
  multicolor: 'conic-gradient(#e44 0 25%, #fc3 0 50%, #3b5 0 75%, #36d 0)',
} as const;
export type ColorName = keyof typeof COLORS;
export const COLOR_NAMES = Object.keys(COLORS) as ColorName[];

export const PATTERNS = [
  'solid',
  'striped',
  'checked',
  'plaid',
  'dotted',
  'floral',
  'graphic',
  'logo',
  'camo',
  'animal',
  'textured',
  'other',
] as const;
export type Pattern = (typeof PATTERNS)[number];

export const SEASONS = ['spring', 'summer', 'autumn', 'winter'] as const;
export type Season = (typeof SEASONS)[number];

export const OCCASIONS = [
  'casual',
  'work',
  'smart',
  'formal',
  'sport',
  'outdoor',
  'party',
  'lounge',
  'travel',
] as const;
export type Occasion = (typeof OCCASIONS)[number];

export const FITS = ['', 'slim', 'regular', 'relaxed', 'oversized'] as const;
export type Fit = (typeof FITS)[number];

/** active = in the wardrobe; archived = gone; wish = on the wishlist (not bought yet). */
export type ItemStatus = 'active' | 'archived' | 'wish';

/** Physical state of a garment. */
export const CONDITIONS = ['good', 'worn', 'needs-repair', 'at-repair'] as const;
export type Condition = (typeof CONDITIONS)[number];
export const CONDITION_LABELS: Record<Condition, string> = {
  good: 'Good',
  worn: 'Worn',
  'needs-repair': 'Needs repair',
  'at-repair': 'At the tailor',
};
/** Plans to get rid of a garment ('' = keep it). */
export const LAUNDRY = ['', 'wash', 'cleaner', 'lent'] as const;
export type Laundry = (typeof LAUNDRY)[number];
export const LAUNDRY_LABELS: Record<Laundry, string> = {
  '': 'Clean',
  wash: 'In the wash',
  cleaner: 'At the cleaner’s',
  lent: 'Lent',
};
/** Can it be worn or packed right now? */
export const isAvailable = (i: { laundry: Laundry }) => !i.laundry;

export const LET_GO = ['', 'sell', 'donate', 'discard'] as const;
export type LetGo = (typeof LET_GO)[number];
export const LET_GO_LABELS: Record<LetGo, string> = {
  '': 'Keep',
  sell: 'To sell',
  donate: 'To donate',
  discard: 'To throw away',
};

/** Conditions where the garment can't be worn right now. */
export const needsFixing = (c: Condition) => c === 'needs-repair' || c === 'at-repair';

export interface Item {
  id: string;
  name: string;
  category: Category;
  /** Free text, e.g. "oxford shirt", "chelsea boots". */
  subcategory: string;
  /** Dominant colour first. */
  colors: ColorName[];
  pattern: Pattern;
  material: string;
  brand: string;
  size: string;
  fit: Fit;
  /** How many identical units you own (a 5-pack of socks = 5). */
  quantity: number;
  seasons: Season[];
  occasions: Occasion[];
  /** 1 = very casual … 5 = black tie. */
  formality: number;
  /** 1 = very light (summer) … 5 = very warm (heavy winter). */
  warmth: number;
  tags: string[];
  notes: string;
  /** Product page where it was bought (optional). */
  link: string;
  /** What one unit cost (in the currency set in Settings); 0 = not known. */
  price: number;
  /** When it was bought, YYYY-MM (optional). */
  bought: string;
  /** Where it is if not in the wardrobe: in the wash, at the dry cleaner's, lent to someone. */
  laundry: Laundry;
  /** Since when (YYYY-MM-DD), and who it's lent to. */
  laundrySince: string;
  laundryNote: string;
  favorite: boolean;
  status: ItemStatus;
  condition: Condition;
  /** What is broken / needs fixing (when not in good condition). */
  damage: string;
  /** Planning to sell / donate / throw it away. Archive it once it's gone. */
  letGo: LetGo;
  /** Main photo + thumbnail (paths inside the data repo). */
  photo: string;
  thumb: string;
  /** More photos of the same item: back, label, details… */
  extraPhotos: PhotoRef[];
  /** True when the details came from AI and nobody has reviewed them yet. */
  needsReview: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PhotoRef {
  photo: string;
  thumb: string;
}

export interface Wardrobe {
  version: 1;
  items: Item[];
}

export const emptyWardrobe = (): Wardrobe => ({ version: 1, items: [] });

export function newItemId(now = new Date()): string {
  const date = now.toISOString().slice(0, 10);
  const rand = crypto.getRandomValues(new Uint8Array(4));
  return `${date}-${Array.from(rand, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}

export function photoPath(id: string) {
  return `photos/${id}.jpg`;
}
export function thumbPath(id: string) {
  return `thumbs/${id}.jpg`;
}

/** Paths for an additional photo of an item. */
export function newPhotoRef(itemId: string): PhotoRef {
  const rand = Array.from(crypto.getRandomValues(new Uint8Array(3)), (b) => b.toString(16).padStart(2, '0')).join('');
  return { photo: `photos/${itemId}-${rand}.jpg`, thumb: `thumbs/${itemId}-${rand}.jpg` };
}

/** All photos of an item, main first. */
export function allPhotos(item: Item): PhotoRef[] {
  return [{ photo: item.photo, thumb: item.thumb }, ...item.extraPhotos];
}

/** Remove the photo at `index` (an item always keeps at least one photo). */
export function withoutPhoto(item: Item, index: number): { item: Item; removed?: PhotoRef } {
  const list = allPhotos(item);
  if (list.length < 2 || index < 0 || index >= list.length) return { item };
  const [removed] = list.splice(index, 1);
  const [main, ...rest] = list;
  return { item: { ...item, photo: main.photo, thumb: main.thumb, extraPhotos: rest }, removed };
}

/** Swap the photo at `index` for another (e.g. an edited copy), keeping its place. */
export function withReplacedPhoto(item: Item, index: number, ref: PhotoRef): { item: Item; replaced?: PhotoRef } {
  const list = allPhotos(item);
  if (index < 0 || index >= list.length) return { item };
  const replaced = list[index];
  list[index] = ref;
  const [main, ...rest] = list;
  return { item: { ...item, photo: main.photo, thumb: main.thumb, extraPhotos: rest }, replaced };
}

/** Put the photo at `index` first (main photo). */
export function withMainPhoto(item: Item, index: number): Item {
  const list = allPhotos(item);
  if (index <= 0 || index >= list.length) return item;
  const [main] = list.splice(index, 1);
  return { ...item, photo: main.photo, thumb: main.thumb, extraPhotos: list };
}

export function blankItem(id: string, now = new Date().toISOString()): Item {
  return {
    id,
    name: '',
    category: 'top',
    subcategory: '',
    colors: [],
    pattern: 'solid',
    material: '',
    brand: '',
    size: '',
    fit: '',
    quantity: 1,
    seasons: [],
    occasions: [],
    formality: 2,
    warmth: 3,
    tags: [],
    notes: '',
    link: '',
    price: 0,
    bought: '',
    laundry: '',
    laundrySince: '',
    laundryNote: '',
    favorite: false,
    status: 'active',
    condition: 'good',
    damage: '',
    letGo: '',
    photo: photoPath(id),
    thumb: thumbPath(id),
    extraPhotos: [],
    needsReview: false,
    createdAt: now,
    updatedAt: now,
  };
}

const str = (v: unknown, fallback = '') => (typeof v === 'string' ? v : fallback);
const oneOf = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
  typeof v === 'string' && (allowed as readonly string[]).includes(v) ? (v as T) : fallback;
const manyOf = <T extends string>(v: unknown, allowed: readonly T[]): T[] =>
  Array.isArray(v) ? [...new Set(v.filter((x): x is T => (allowed as readonly string[]).includes(x as string)))] : [];
const clampInt = (v: unknown, lo: number, hi: number, fallback: number) =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : fallback;

/** Coerce anything (e.g. a hand-edited JSON entry) into a valid Item. */
export function normalizeItem(raw: unknown): Item | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  if (!id) return null;
  const base = blankItem(id, str(r.createdAt, new Date(0).toISOString()));
  return {
    ...base,
    name: str(r.name),
    category: oneOf(r.category, CATEGORIES, 'top'),
    subcategory: str(r.subcategory),
    colors: manyOf(r.colors, COLOR_NAMES),
    pattern: oneOf(r.pattern, PATTERNS, 'solid'),
    material: str(r.material),
    brand: str(r.brand),
    size: str(r.size),
    fit: oneOf(r.fit, FITS, ''),
    quantity: clampInt(r.quantity, 1, 99, 1),
    seasons: manyOf(r.seasons, SEASONS),
    occasions: manyOf(r.occasions, OCCASIONS),
    formality: clampInt(r.formality, 1, 5, base.formality),
    warmth: clampInt(r.warmth, 1, 5, base.warmth),
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === 'string') : [],
    notes: str(r.notes),
    link: str(r.link),
    price: typeof r.price === 'number' && Number.isFinite(r.price) && r.price > 0 ? Math.round(r.price * 100) / 100 : 0,
    bought: typeof r.bought === 'string' && /^\d{4}-\d{2}$/.test(r.bought) ? r.bought : '',
    laundry: oneOf(r.laundry, LAUNDRY, ''),
    laundrySince: r.laundry ? isoDate(r.laundrySince) : '',
    laundryNote: r.laundry === 'lent' ? str(r.laundryNote) : '',
    favorite: r.favorite === true,
    status: r.status === 'archived' || r.status === 'wish' ? r.status : 'active',
    condition: oneOf(r.condition, CONDITIONS, 'good'),
    damage: str(r.damage),
    letGo: oneOf(r.letGo, LET_GO, ''),
    photo: str(r.photo, base.photo),
    thumb: str(r.thumb, base.thumb),
    extraPhotos: Array.isArray(r.extraPhotos)
      ? r.extraPhotos
          .filter((x): x is PhotoRef => !!x && typeof x.photo === 'string' && typeof x.thumb === 'string')
          .map((x) => ({ photo: x.photo, thumb: x.thumb }))
      : [],
    needsReview: r.needsReview === true,
    updatedAt: str(r.updatedAt, base.createdAt),
  };
}

export function parseWardrobe(text: string): Wardrobe {
  const data = JSON.parse(text) as unknown;
  const rawItems =
    data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)
      ? (data as { items: unknown[] }).items
      : [];
  return {
    version: 1,
    items: rawItems.map(normalizeItem).filter((i): i is Item => i !== null),
  };
}

/** Stable, diff-friendly serialisation (sorted by creation date). */
export function serializeWardrobe(w: Wardrobe): string {
  const items = [...w.items].sort((a, b) => a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id));
  return JSON.stringify({ version: 1, items }, null, 2) + '\n';
}

// ---------------------------------------------------------------------------
// Outfits: combinations of items, stored in `outfits.json`.

export interface Outfit {
  id: string;
  name: string;
  /** Item ids, in the order they were added. */
  itemIds: string[];
  seasons: Season[];
  occasions: Occasion[];
  tags: string[];
  notes: string;
  favorite: boolean;
  /** Optional photos of the outfit being worn. */
  photos: PhotoRef[];
  createdAt: string;
  updatedAt: string;
}

export interface OutfitBook {
  version: 1;
  outfits: Outfit[];
}

export const emptyOutfits = (): OutfitBook => ({ version: 1, outfits: [] });

/** Everything stored in the data repo (besides images). */
export interface Data {
  wardrobe: Wardrobe;
  outfits: OutfitBook;
  luggage: Luggage;
  wears: WearLog;
}

export function newOutfitId(now = new Date()): string {
  return `fit-${newItemId(now)}`;
}

export function blankOutfit(id: string, now = new Date().toISOString()): Outfit {
  return {
    id,
    name: '',
    itemIds: [],
    seasons: [],
    occasions: [],
    tags: [],
    notes: '',
    favorite: false,
    photos: [],
    createdAt: now,
    updatedAt: now,
  };
}

const photoRefs = (v: unknown): PhotoRef[] =>
  Array.isArray(v)
    ? v
        .filter((x): x is PhotoRef => !!x && typeof x.photo === 'string' && typeof x.thumb === 'string')
        .map((x) => ({ photo: x.photo, thumb: x.thumb }))
    : [];

export function normalizeOutfit(raw: unknown): Outfit | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  if (!id) return null;
  const base = blankOutfit(id, str(r.createdAt, new Date(0).toISOString()));
  return {
    ...base,
    name: str(r.name),
    itemIds: Array.isArray(r.itemIds) ? [...new Set(r.itemIds.filter((x): x is string => typeof x === 'string'))] : [],
    seasons: manyOf(r.seasons, SEASONS),
    occasions: manyOf(r.occasions, OCCASIONS),
    tags: Array.isArray(r.tags) ? r.tags.filter((t): t is string => typeof t === 'string') : [],
    notes: str(r.notes),
    favorite: r.favorite === true,
    photos: photoRefs(r.photos),
    updatedAt: str(r.updatedAt, base.createdAt),
  };
}

export function parseOutfits(text: string): OutfitBook {
  const data = JSON.parse(text) as unknown;
  const raw =
    data && typeof data === 'object' && Array.isArray((data as { outfits?: unknown }).outfits)
      ? (data as { outfits: unknown[] }).outfits
      : [];
  return { version: 1, outfits: raw.map(normalizeOutfit).filter((o): o is Outfit => o !== null) };
}

export function serializeOutfits(b: OutfitBook): string {
  const outfits = [...b.outfits].sort((a, z) => a.createdAt.localeCompare(z.createdAt) || a.id.localeCompare(z.id));
  return JSON.stringify({ version: 1, outfits }, null, 2) + '\n';
}

/** Order for showing an outfit's pieces, head to toe. */
export const LAYER_ORDER: Category[] = [
  'outerwear',
  'suit',
  'dress',
  'top',
  'bottom',
  'activewear',
  'swimwear',
  'sleepwear',
  'underwear',
  'shoes',
  'bag',
  'accessory',
];

export function sortByLayer<T extends { category: Category }>(items: T[]): T[] {
  return [...items].sort((a, b) => LAYER_ORDER.indexOf(a.category) - LAYER_ORDER.indexOf(b.category));
}

/** Seasons/occasions an outfit suits, guessed from its items. */
export function suggestFromItems(items: Item[]): { seasons: Season[]; occasions: Occasion[] } {
  const common = <T extends string>(lists: T[][], all: readonly T[]): T[] => {
    const nonEmpty = lists.filter((l) => l.length);
    if (!nonEmpty.length) return [];
    const shared = all.filter((v) => nonEmpty.every((l) => l.includes(v)));
    return shared;
  };
  return {
    seasons: common(
      items.map((i) => i.seasons),
      SEASONS,
    ),
    occasions: common(
      items.map((i) => i.occasions),
      OCCASIONS,
    ),
  };
}

// ---------------------------------------------------------------------------
// Luggage: packing lists, stored in `luggage.json`.

export interface BagEntry {
  itemId: string;
  qty: number;
  packed: boolean;
}

/** Something to pack that is not a garment (charger, passport…). */
export interface BagExtra {
  id: string;
  text: string;
  packed: boolean;
}

/** One garment to pack for a requirement ("one of the 5 t-shirts"). */
export interface BagSlot {
  itemId: string | null;
  packed: boolean;
}

/** "I need 5 t-shirts": a label, what counts, and one slot per unit. */
export interface BagRequirement {
  id: string;
  label: string;
  /** Category the garment must be in ('' = any). */
  category: Category | '';
  /** Word the garment's type must contain, e.g. "tshirt" ('' = whole category). */
  match: string;
  /** One slot per unit; for a reminder, only the number of slots matters. */
  slots: BagSlot[];
  /** Just a reminder ("7 × Socks"): no specific garments, one tick for the whole line. */
  soft?: boolean;
  /** Packed state of a reminder. */
  packed?: boolean;
}

/** What you'll wear at one point of a trip day ("Daytime", "Dinner"). */
export interface BagLook {
  id: string;
  label: string;
  itemIds: string[];
}

/** One day of the trip: a note and one or more looks. Day N is startDate + N-1 when dates are set. */
export interface BagDay {
  id: string;
  note: string;
  looks: BagLook[];
}

export interface Bag {
  id: string;
  name: string;
  /** Optional trip dates, YYYY-MM-DD. */
  startDate: string;
  endDate: string;
  notes: string;
  /** "5 × T-shirts"-style needs, each with slots to fill. */
  requirements: BagRequirement[];
  entries: BagEntry[];
  extras: BagExtra[];
  /** Day-by-day plan of what to wear (optional). */
  days: BagDay[];
  createdAt: string;
  updatedAt: string;
}

export interface Luggage {
  version: 1;
  bags: Bag[];
}

export const emptyLuggage = (): Luggage => ({ version: 1, bags: [] });

export function newBagId(now = new Date()): string {
  return `bag-${newItemId(now)}`;
}

export function blankBag(id: string, now = new Date().toISOString()): Bag {
  return {
    id,
    name: '',
    startDate: '',
    endDate: '',
    notes: '',
    requirements: [],
    entries: [],
    extras: [],
    days: [],
    createdAt: now,
    updatedAt: now,
  };
}

const isoDate = (v: unknown) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : '');

export function normalizeBag(raw: unknown): Bag | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  if (!id) return null;
  const base = blankBag(id, str(r.createdAt, new Date(0).toISOString()));
  const seen = new Set<string>();
  const entries: BagEntry[] = [];
  for (const e of Array.isArray(r.entries) ? r.entries : []) {
    if (!e || typeof e !== 'object') continue;
    const x = e as Record<string, unknown>;
    const itemId = str(x.itemId);
    if (!itemId || seen.has(itemId)) continue;
    seen.add(itemId);
    entries.push({ itemId, qty: clampInt(x.qty, 1, 99, 1), packed: x.packed === true });
  }
  const requirements: BagRequirement[] = [];
  for (const q of Array.isArray(r.requirements) ? r.requirements : []) {
    if (!q || typeof q !== 'object') continue;
    const x = q as Record<string, unknown>;
    const slots: BagSlot[] = (Array.isArray(x.slots) ? x.slots : []).slice(0, 50).map((sl) => {
      const y = (sl && typeof sl === 'object' ? sl : {}) as Record<string, unknown>;
      const itemId = str(y.itemId) || null;
      return { itemId, packed: itemId !== null && y.packed === true };
    });
    if (!slots.length) continue;
    requirements.push({
      id: str(x.id) || newItemId(),
      label: str(x.label).trim() || 'Clothes',
      category: x.category === '' ? '' : oneOf(x.category, CATEGORIES, 'top'),
      match: str(x.match).trim().toLowerCase(),
      slots: x.soft === true ? slots.map(() => ({ itemId: null, packed: false })) : slots,
      ...(x.soft === true ? { soft: true, packed: x.packed === true } : {}),
    });
  }
  const extras: BagExtra[] = [];
  for (const e of Array.isArray(r.extras) ? r.extras : []) {
    if (!e || typeof e !== 'object') continue;
    const x = e as Record<string, unknown>;
    const text = str(x.text).trim();
    if (text) extras.push({ id: str(x.id) || newItemId(), text, packed: x.packed === true });
  }
  const days: BagDay[] = [];
  for (const d of (Array.isArray(r.days) ? r.days : []).slice(0, 60)) {
    if (!d || typeof d !== 'object') continue;
    const x = d as Record<string, unknown>;
    const looks: BagLook[] = [];
    for (const l of Array.isArray(x.looks) ? x.looks : []) {
      if (!l || typeof l !== 'object') continue;
      const y = l as Record<string, unknown>;
      const itemIds = [
        ...new Set(
          (Array.isArray(y.itemIds) ? y.itemIds : []).filter((i): i is string => typeof i === 'string' && !!i),
        ),
      ];
      looks.push({ id: str(y.id) || newItemId(), label: str(y.label).trim(), itemIds });
    }
    days.push({
      id: str(x.id) || newItemId(),
      note: str(x.note),
      looks: looks.length ? looks : [{ id: newItemId(), label: '', itemIds: [] }],
    });
  }
  return {
    ...base,
    name: str(r.name),
    startDate: isoDate(r.startDate),
    endDate: isoDate(r.endDate),
    notes: str(r.notes),
    entries,
    extras,
    requirements,
    days,
    updatedAt: str(r.updatedAt, base.createdAt),
  };
}

export function parseLuggage(text: string): Luggage {
  const data = JSON.parse(text) as unknown;
  const raw =
    data && typeof data === 'object' && Array.isArray((data as { bags?: unknown }).bags)
      ? (data as { bags: unknown[] }).bags
      : [];
  return { version: 1, bags: raw.map(normalizeBag).filter((b): b is Bag => b !== null) };
}

export function serializeLuggage(l: Luggage): string {
  const bags = [...l.bags].sort((a, z) => a.createdAt.localeCompare(z.createdAt) || a.id.localeCompare(z.id));
  return JSON.stringify({ version: 1, bags }, null, 2) + '\n';
}

/** Packed / total counts (quantities count once per line). */
/**
 * Packing progress. "total" is what is actually going in the bag (chosen
 * garments, reminders, other clothes and other things); empty requirement
 * slots are not packable yet and are counted separately as "toChoose".
 */
export function bagProgress(bag: Bag): { packed: number; total: number; toChoose: number } {
  const lines: { packed: boolean }[] = [...bag.entries, ...bag.extras];
  let toChoose = 0;
  for (const q of bag.requirements) {
    if (q.soft) lines.push({ packed: q.packed === true });
    else
      for (const sl of q.slots) {
        if (sl.itemId) lines.push(sl);
        else toChoose++;
      }
  }
  return { packed: lines.filter((l) => l.packed).length, total: lines.length, toChoose };
}

/** Mark everything that is going in the bag as packed (or not). Empty slots stay empty. */
export function setAllPacked(bag: Bag, packed: boolean): Bag {
  return {
    ...bag,
    requirements: bag.requirements.map((q) =>
      q.soft ? { ...q, packed } : { ...q, slots: q.slots.map((sl) => (sl.itemId ? { ...sl, packed } : sl)) },
    ),
    entries: bag.entries.map((e) => ({ ...e, packed })),
    extras: bag.extras.map((x) => ({ ...x, packed })),
  };
}

/** Put back the packed ticks of an earlier version of the bag (for Undo). */
export function restorePacked(bag: Bag, before: Bag): Bag {
  const reqs = new Map(before.requirements.map((q) => [q.id, q]));
  const entries = new Map(before.entries.map((e) => [e.itemId, e.packed]));
  const extras = new Map(before.extras.map((x) => [x.id, x.packed]));
  return {
    ...bag,
    requirements: bag.requirements.map((q) => {
      const old = reqs.get(q.id);
      if (!old) return q;
      if (q.soft) return { ...q, packed: old.packed === true };
      return {
        ...q,
        slots: q.slots.map((sl, i) =>
          sl.itemId && old.slots[i]?.itemId === sl.itemId ? { ...sl, packed: old.slots[i].packed } : sl,
        ),
      };
    }),
    entries: bag.entries.map((e) => ({ ...e, packed: entries.get(e.itemId) ?? e.packed })),
    extras: bag.extras.map((x) => ({ ...x, packed: extras.get(x.id) ?? x.packed })),
  };
}

// ---- wear log (wears.json) -------------------------------------------------------

/** One look worn on one day: the garments, and the outfit if it was a saved one. */
export interface Wear {
  id: string;
  /** Local date, YYYY-MM-DD. */
  date: string;
  itemIds: string[];
  /** The saved outfit worn, if any. */
  outfitId: string;
  createdAt: string;
}

export interface WearLog {
  version: 1;
  wears: Wear[];
}

export const emptyWears = (): WearLog => ({ version: 1, wears: [] });

export function newWearId(): string {
  return `wear-${newItemId()}`;
}

export function normalizeWear(raw: unknown): Wear | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  const id = str(r.id);
  const date = isoDate(r.date);
  if (!id || !date) return null;
  const itemIds = [...new Set((Array.isArray(r.itemIds) ? r.itemIds : []).filter((i): i is string => typeof i === 'string' && !!i))];
  if (!itemIds.length) return null;
  return { id, date, itemIds, outfitId: str(r.outfitId), createdAt: str(r.createdAt, new Date(0).toISOString()) };
}

export function parseWears(text: string): WearLog {
  const data = JSON.parse(text) as unknown;
  const raw =
    data && typeof data === 'object' && Array.isArray((data as { wears?: unknown }).wears)
      ? (data as { wears: unknown[] }).wears
      : [];
  return { version: 1, wears: raw.map(normalizeWear).filter((w): w is Wear => w !== null) };
}

/** Oldest first, so new days append at the end of the file (small diffs). */
export function serializeWears(l: WearLog): string {
  const wears = [...l.wears].sort(
    (a, b) => a.date.localeCompare(b.date) || a.createdAt.localeCompare(b.createdAt) || a.id.localeCompare(b.id),
  );
  return JSON.stringify({ version: 1, wears }, null, 2) + '\n';
}

/** "Navy shirt + Olive chinos + White sneakers" */
export function autoOutfitName(pieces: Item[]): string {
  const names = pieces.map((i) => i.name).filter(Boolean);
  if (!names.length) return '';
  return names.length <= 3 ? names.join(' + ') : `${names.slice(0, 3).join(' + ')} +${names.length - 3}`;
}
