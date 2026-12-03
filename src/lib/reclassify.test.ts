import { describe, expect, it } from 'vitest';
import { blankItem, type Item } from './types';
import type { TagResult } from './tagger';
import { applySuggestion, diffSuggestion, estimateCost } from './reclassify';

const item: Item = {
  ...blankItem('x'),
  name: 'My green chinos',
  category: 'bottom',
  subcategory: 'Khakis',
  colors: ['green'],
  brand: 'Dockers',
  size: 'M',
  seasons: ['autumn', 'spring'],
  tags: ['basic'],
  formality: 3,
};
const t: TagResult = {
  isGarment: true,
  name: 'Olive chinos',
  category: 'bottom',
  subcategory: 'chinos',
  colors: ['olive'],
  pattern: 'solid',
  material: 'cotton',
  brand: '',
  fit: 'regular',
  seasons: ['spring', 'autumn'],
  occasions: ['casual', 'work'],
  formality: 3,
  warmth: 3,
  tags: ['classic', 'everyday'],
  size: '',
};

describe('diffSuggestion', () => {
  const d = diffSuggestion(item, t);
  const by = (f: string) => d.find((c) => c.field === f);
  it('lists real changes, ticking all but the name', () => {
    expect(by('subcategory')).toMatchObject({ from: 'Khakis', to: 'chinos', suggested: true });
    expect(by('colors')).toMatchObject({ from: 'green', to: 'olive', suggested: true });
    expect(by('name')).toMatchObject({ to: 'Olive chinos', suggested: false });
  });
  it('skips unchanged fields (in any order) and never blanks what you wrote', () => {
    expect(by('seasons')).toBeUndefined();
    expect(by('formality')).toBeUndefined();
    expect(by('brand')).toBeUndefined();
    expect(by('size')).toBeUndefined();
  });
});

describe('applySuggestion', () => {
  it('takes only the accepted fields', () => {
    const next = applySuggestion(item, t, ['subcategory', 'tags']);
    expect([next.subcategory, next.tags, next.name, next.colors]).toEqual([
      'chinos',
      ['classic', 'everyday'],
      'My green chinos',
      ['green'],
    ]);
  });
});

it('estimates the cost by model', () => {
  expect(estimateCost([2, 3], 'claude-opus-5-5')).toBeCloseTo(0.078, 3);
  expect(estimateCost([2], 'claude-haiku-5-5')).toBeLessThan(0.001);
});
