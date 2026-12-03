// "Paste from Claude": turn a structured text block (written by Claude in a
// chat, from a product link or photo) into new items. No API key needed.

import {
  CATEGORIES,
  COLOR_NAMES,
  FITS,
  OCCASIONS,
  PATTERNS,
  SEASONS,
  blankItem,
  normalizeItem,
  type Item,
} from './types';
import { parsePrice } from './money';
import { FORMALITY_GUIDE, WARMTH_GUIDE, cleanSuggestion, tagGuide, typeGuide } from './vocab';

export interface ImportedItem {
  /** Item details (without id, photos, dates). Photos are added by hand in the app. */
  fields: Omit<Item, 'id' | 'photo' | 'thumb' | 'extraPhotos' | 'createdAt' | 'updatedAt'>;
}

export class ImportError extends Error {}

const COLOR_SYNONYMS: Record<string, string> = {
  gray: 'grey',
  'light grey': 'grey',
  'light gray': 'grey',
  'dark grey': 'charcoal',
  'dark gray': 'charcoal',
  anthracite: 'charcoal',
  'navy blue': 'navy',
  'dark blue': 'navy',
  'light-blue': 'light blue',
  lightblue: 'light blue',
  'sky blue': 'light blue',
  'baby blue': 'light blue',
  denim: 'blue',
  turquoise: 'teal',
  'olive green': 'olive',
  'khaki green': 'olive',
  'dark green': 'green',
  sand: 'beige',
  stone: 'beige',
  camel: 'tan',
  ecru: 'cream',
  'off white': 'cream',
  'off-white': 'cream',
  ivory: 'cream',
  maroon: 'burgundy',
  wine: 'burgundy',
  lilac: 'purple',
  violet: 'purple',
  mustard: 'yellow',
  rust: 'orange',
  multi: 'multicolor',
  multicolour: 'multicolor',
  'multi-colour': 'multicolor',
  'multi-color': 'multicolor',
};
const SEASON_SYNONYMS: Record<string, string> = { fall: 'autumn' };

const lower = (v: unknown) => (typeof v === 'string' ? v.trim().toLowerCase() : v);
const list = (v: unknown, synonyms: Record<string, string> = {}) =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,/]/) : [])
    .map(lower)
    .map((x) => (typeof x === 'string' ? (synonyms[x] ?? x) : x));

/** Find the JSON in a pasted answer (code fences, text around it…). */
function extractJson(text: string): unknown {
  const fenced = text.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = (fenced ? fenced[1] : text).trim();
  const start = candidate.search(/[[{]/);
  if (start < 0) throw new ImportError('No item details found in the pasted text.');
  const open = candidate[start];
  const close = open === '{' ? '}' : ']';
  const end = candidate.lastIndexOf(close);
  if (end <= start) throw new ImportError('The pasted text is incomplete. Copy the whole answer.');
  const slice = candidate
    .slice(start, end + 1)
    // Typographic quotes from some keyboards / notes apps.
    .replace(/[“”]/g, '"');
  try {
    return JSON.parse(slice);
  } catch {
    throw new ImportError('The pasted text is not valid. Ask Claude for "only the JSON block" and try again.');
  }
}

/** True when the text looks like an import block (used to route clipboard pastes). */
export function looksLikeImport(text: string | undefined): boolean {
  if (!text) return false;
  return /"(?:wardrove|items)"\s*:/.test(text) || (/"name"\s*:/.test(text) && /"category"\s*:/.test(text));
}

export function parseImport(text: string): ImportedItem[] {
  const data = extractJson(text);
  const rawItems: unknown[] = Array.isArray(data)
    ? data
    : data && typeof data === 'object' && Array.isArray((data as { items?: unknown }).items)
      ? (data as { items: unknown[] }).items
      : [data];

  const out: ImportedItem[] = [];
  for (const raw of rawItems) {
    if (!raw || typeof raw !== 'object') continue;
    const r = raw as Record<string, unknown>;
    const item = normalizeItem({
      ...r,
      id: 'import',
      category: lower(r.category),
      pattern: lower(r.pattern),
      fit: lower(r.fit),
      colors: list(r.colors ?? r.colours ?? r.color ?? r.colour, COLOR_SYNONYMS),
      seasons: list(r.seasons ?? r.season, SEASON_SYNONYMS),
      occasions: list(r.occasions ?? r.occasion),
      tags: list(r.tags).filter((t): t is string => typeof t === 'string' && !!t),
      quantity: Number(r.quantity) || undefined,
      formality: Number(r.formality) || undefined,
      warmth: Number(r.warmth) || undefined,
      link: typeof r.link === 'string' ? r.link : typeof r.url === 'string' ? r.url : '',
      price: parsePrice(r.price),
    });
    if (!item) continue;
    const { id: _id, photo: _p, thumb: _t, extraPhotos: _e, createdAt: _c, updatedAt: _u, ...fields } = item;
    if (!fields.name && !fields.subcategory && !fields.link) continue;
    // Same clean-up rules as Claude's tagging in the app (canonical type, clean tags).
    out.push({ fields: cleanSuggestion({ ...fields, needsReview: false }, 5) });
  }
  if (!out.length) throw new ImportError('No items found in the pasted text.');
  return out;
}

/** Build a new item from imported fields. */
export function itemFromImport(id: string, fields: ImportedItem['fields']): Item {
  return { ...blankItem(id), ...fields };
}

const oneOf = (xs: readonly string[]) => xs.filter(Boolean).join(' | ');

/** Instructions for Claude (chat) to produce an import block. */
export const IMPORT_PROMPT = `You help me catalogue my clothes for my wardrobe app, Wardrove.
For every product link, product photo or screenshot I send you, reply with ONLY one JSON code block in exactly this format (put several items in the "items" list if I send several):

\`\`\`json
{"wardrove": 1, "items": [{
  "name": "Short catalogue name, 2-5 words, e.g. Navy oxford shirt",
  "category": "${oneOf(CATEGORIES)}",
  "subcategory": "garment type in lowercase, no colour or details, e.g. oxford shirt, chelsea boots",
  "colors": ["1-3 of: ${COLOR_NAMES.join(', ')} (dominant first)"],
  "pattern": "${oneOf(PATTERNS)}",
  "material": "main material, e.g. cotton, or empty",
  "brand": "brand name or empty",
  "size": "only if I tell you, else empty",
  "quantity": number of identical units, e.g. 5 for a 5-pack of socks (default 1),
  "fit": "${oneOf(FITS)} or empty",
  "seasons": ["any of: ${SEASONS.join(', ')}"],
  "occasions": ["any of: ${OCCASIONS.join(', ')}"],
  "formality": 1-5 (scale below),
  "warmth": 1-5 (scale below),
  "tags": ["2-4 tags from the list below"],
  "notes": "",
  "price": the price on the product page as a number, e.g. 39.95 (0 if unknown),
  "link": "the product page URL, or empty"
}]}
\`\`\`

Rules: open the product page if you can and use its title, description, composition and photos (I add the photos to the app myself, so don't include image links). Use only the allowed values for category, colors, pattern, fit, seasons and occasions. If a photo shows a model wearing a whole outfit, describe only the product being sold. If you cannot open a link, use what the URL and my message say and leave unknown fields empty ("" or []). If I send a photo or screenshot instead of a link, describe the garment in it.

${typeGuide()}

${tagGuide()}

${FORMALITY_GUIDE}

${WARMTH_GUIDE}`;
