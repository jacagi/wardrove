// Re-classifying existing garments with Claude: compare Claude's suggestion
// with what's saved, field by field, and apply only what you accept.
import type { TagResult } from './tagger';
import type { Item } from './types';

export const RETAG_FIELDS = [
  ['name', 'Name'],
  ['category', 'Category'],
  ['subcategory', 'Type'],
  ['colors', 'Colours'],
  ['pattern', 'Pattern'],
  ['material', 'Material'],
  ['brand', 'Brand'],
  ['size', 'Size'],
  ['fit', 'Fit'],
  ['seasons', 'Seasons'],
  ['occasions', 'Occasions'],
  ['formality', 'Formality'],
  ['warmth', 'Warmth'],
  ['tags', 'Tags'],
] as const;

export type RetagField = (typeof RETAG_FIELDS)[number][0];

export interface FieldChange {
  field: RetagField;
  label: string;
  from: string;
  to: string;
  /** Ticked by default: a real change that doesn't throw away what you wrote. */
  suggested: boolean;
}

const show = (v: unknown) => (Array.isArray(v) ? v.join(', ') : String(v ?? ''));
const same = (a: unknown, b: unknown) =>
  Array.isArray(a) && Array.isArray(b) ? [...a].sort().join() === [...b].sort().join() : a === b;

/** What Claude would change. Names are never ticked by default (they're yours), and nothing is ever blanked. */
export function diffSuggestion(item: Item, t: TagResult): FieldChange[] {
  const out: FieldChange[] = [];
  for (const [field, label] of RETAG_FIELDS) {
    const from = item[field];
    const to = t[field];
    if (same(from, to)) continue;
    const toEmpty = Array.isArray(to) ? !to.length : to === '' || to === undefined;
    const fromEmpty = Array.isArray(from) ? !from.length : from === '' || from === undefined;
    if (toEmpty && !fromEmpty) continue; // Claude couldn't tell: keep yours
    out.push({ field, label, from: show(from), to: show(to), suggested: field !== 'name' });
  }
  return out;
}

/** The garment with the accepted fields taken from Claude's suggestion. */
export function applySuggestion(item: Item, t: TagResult, fields: readonly RetagField[]): Item {
  const next = { ...item } as Record<string, unknown>;
  for (const f of fields) next[f] = Array.isArray(t[f]) ? [...(t[f] as unknown[])] : t[f];
  return { ...(next as unknown as Item), needsReview: false };
}

/** $ per million tokens (input, output) for the models offered in Settings. */
const RATES: Record<string, [number, number]> = {
  'claude-opus-5-5': [4, 20],
  'claude-sonnet-5-5': [2, 10],
  'claude-haiku-5-5': [0.1, 0.5],
};

/**
 * Rough cost of re-classifying garments: about 1,100 tokens per photo (1024 px),
 * ~2,000 for the instructions, ~1,000 out (with low-effort thinking).
 */
export function estimateCost(photoCounts: readonly number[], model: string): number {
  const [inRate, outRate] = RATES[model] ?? RATES['claude-opus-5-5'];
  return photoCounts.reduce((s, n) => s + ((2000 + 1100 * n) * inRate + 1000 * outRate) / 1e6, 0);
}
