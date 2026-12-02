import { describe, expect, it } from 'vitest';
import { blankItem, type Item } from './types';
import {
  cleanSuggestion,
  cleanTags,
  closest,
  editDistance,
  fixTag,
  fixType,
  renameTag,
  renameType,
  tagGroup,
  tagGuide,
  tidyItem,
  typesInUse,
} from './vocab';

const item = (patch: Partial<Item>): Item => ({ ...blankItem('2026-12-01-aaaaaaaa'), ...patch });

describe('fixType', () => {
  it('maps synonyms to one name', () => {
    expect(fixType('Khakis', 'bottom').type).toBe('chinos');
    expect(fixType('chino trousers', 'bottom').type).toBe('chinos');
    expect(fixType('Casual sneakers', 'shoes').type).toBe('sneakers');
    expect(fixType('Puffer', 'outerwear').type).toBe('puffer jacket');
    expect(fixType('jumper', 'top').type).toBe('sweater');
    expect(fixType('tee', 'top').type).toBe('t-shirt');
  });
  it('fixes spelling', () => {
    expect(fixType('T-Shrit', 'top')).toMatchObject({ type: 't-shirt', reason: 'spelling' });
    expect(fixType('Log-sleaved Polo', 'top').type).toBe('long-sleeve polo');
  });
  it('splits details into tags and drops colours', () => {
    expect(fixType('Embroidered T-Shirt', 'top')).toEqual({
      type: 't-shirt',
      tags: ['embroidered'],
      reason: 'detail moved to tags',
    });
    expect(fixType('navy wool sweater', 'top')).toMatchObject({ type: 'sweater', tags: [] });
  });
  it('keeps known names and unknown words', () => {
    expect(fixType('oxford shirt', 'top')).toEqual({ type: 'oxford shirt', tags: [], reason: '' });
    expect(fixType('kimono', 'top').type).toBe('kimono');
    // A name from another category is not forced into this one.
    expect(fixType('vest', 'top').type).toBe('vest');
  });
});

describe('fixTag / cleanTags', () => {
  it('keeps vocabulary and own tags', () => {
    expect(fixTag('minimal').kind).toBe('keep');
    expect(fixTag('gift')).toEqual({ kind: 'keep', tag: 'gift' });
  });
  it('renames synonyms and typos', () => {
    expect(fixTag('Cosy')).toMatchObject({ kind: 'rename', to: 'cozy' });
    expect(fixTag('streetwaer')).toMatchObject({ kind: 'rename', to: 'streetwear', reason: 'spelling' });
  });
  it('moves field words to their field, drops colours', () => {
    expect(fixTag('smart casual')).toMatchObject({ kind: 'move', to: { occasions: ['smart', 'casual'] } });
    expect(fixTag('summer')).toMatchObject({ kind: 'move', to: { seasons: ['summer'] } });
    expect(fixTag('navy').kind).toBe('drop');
    expect(cleanTags(['casual', 'basic', 'basics', 'Minimalist', 'navy'])).toEqual({
      tags: ['basic', 'minimal'],
      moves: [{ occasions: ['casual'] }],
    });
  });
  it('groups tags', () => {
    expect(tagGroup('preppy')).toBe('style');
    expect(tagGroup('quilted')).toBe('details');
    expect(tagGroup('gift')).toBe('own');
  });
});

describe('tidyItem', () => {
  it('fixes type and tags and fills occasions', () => {
    const fix = tidyItem(
      item({
        category: 'top',
        subcategory: 'Embroidered T-Shirt',
        tags: ['basic', 'smart casual'],
        occasions: ['casual'],
      }),
    )!;
    expect(fix.item.subcategory).toBe('t-shirt');
    expect(fix.item.tags).toEqual(['basic', 'embroidered']);
    expect(fix.item.occasions).toEqual(['casual', 'smart']);
    expect(fix.changes).toEqual([
      'Type “Embroidered T-Shirt” → “t-shirt” (“embroidered” becomes a tag)',
      'Tag “smart casual” removed: already covered by Occasions',
      'Occasion “smart” added',
    ]);
  });
  it('returns null for a clean garment', () => {
    expect(tidyItem(item({ category: 'top', subcategory: 't-shirt', tags: ['basic'] }))).toBeNull();
  });
  it('cleans Claude suggestions the same way, capped', () => {
    const s = cleanSuggestion(
      {
        category: 'shoes' as const,
        subcategory: 'trainers',
        tags: ['casual', 'sporty', 'minimal', 'classic', 'cozy', 'soft', 'basic'],
        occasions: [],
        seasons: [],
      },
      5,
    );
    expect(s.subcategory).toBe('sneakers');
    expect(s.tags).toHaveLength(5);
    expect(s.occasions).toEqual(['casual']);
  });
});

describe('rename / merge across the wardrobe', () => {
  const items = [
    item({ id: 'a', tags: ['cosy', 'basic'], subcategory: 'khakis' }),
    item({ id: 'b', tags: ['cozy'], subcategory: 'chinos' }),
    item({ id: 'c', tags: [], subcategory: 'jeans' }),
  ];
  it('merges a tag into another and deletes one', () => {
    expect(renameTag(items, 'cosy', 'cozy').map((i) => [i.id, i.tags])).toEqual([['a', ['cozy', 'basic']]]);
    expect(renameTag(items, 'basic', '').map((i) => i.tags)).toEqual([['cosy']]);
  });
  it('merges a type', () => {
    expect(renameType(items, 'khakis', 'Chinos').map((i) => [i.id, i.subcategory])).toEqual([['a', 'chinos']]);
    expect(typesInUse(items).map((t) => t.type)).toEqual(['chinos', 'jeans', 'khakis']);
  });
});

describe('spelling helpers', () => {
  it('counts swapped letters as one edit', () => {
    expect(editDistance('shrit', 'shirt')).toBe(1);
    expect(closest('sweter', ['sweater', 'shorts'])).toBe('sweater');
    expect(closest('cap', ['cat'])).toBeUndefined(); // too short to guess
  });
});

it('tag guide lists the groups and the wardrobe’s own tags', () => {
  const g = tagGuide(['gift', 'minimal']);
  expect(g).toContain('Style (the look): classic');
  expect(g).toContain('Also used in this wardrobe: gift');
  expect(g).not.toContain('wardrobe: gift, minimal');
});
