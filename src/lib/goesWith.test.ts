import { describe, expect, it } from 'vitest';
import { fitsWithAll, goesWith, pairScore } from './goesWith';
import { blankItem, blankOutfit, type Item } from './types';

const item = (id: string, patch: Partial<Item>): Item => ({
  ...blankItem(id),
  seasons: ['spring', 'summer', 'autumn'],
  occasions: ['casual'],
  formality: 2,
  ...patch,
});

const navyTee = item('navy-tee', { name: 'Navy tee', category: 'top', subcategory: 't-shirt', colors: ['navy'] });
const jeans = item('jeans', { name: 'Blue jeans', category: 'bottom', subcategory: 'jeans', colors: ['blue'] });
const redTee = item('red-tee', { name: 'Red tee', category: 'top', subcategory: 't-shirt', colors: ['red'] });
const pinkShorts = item('pink', { name: 'Pink shorts', category: 'bottom', subcategory: 'shorts', colors: ['pink'] });
const suitTrousers = item('suit', { name: 'Suit trousers', category: 'bottom', colors: ['charcoal'], formality: 5, occasions: ['formal'] });
const winterCoat = item('coat', { name: 'Wool coat', category: 'outerwear', colors: ['brown'], seasons: ['winter'] });
const linenShorts = item('linen', { name: 'Linen shorts', category: 'bottom', colors: ['beige'], seasons: ['summer'] });
const stripedShirt = item('stripes', { name: 'Striped shirt', category: 'top', colors: ['white', 'blue'], pattern: 'striped' });
const checkTrousers = item('checks', { name: 'Check trousers', category: 'bottom', colors: ['grey'], pattern: 'checked' });
const sneakers = item('sneakers', { name: 'White sneakers', category: 'shoes', colors: ['white'] });
const brokenShoes = item('broken', { name: 'Old boots', category: 'shoes', colors: ['brown'], condition: 'needs-repair' });
const otherTee = item('tee2', { name: 'White tee', category: 'top', colors: ['white'] });

describe('pairScore', () => {
  it('likes neutrals and denim', () => {
    expect(pairScore(navyTee, jeans)).toBeGreaterThanOrEqual(2);
    expect(pairScore(redTee, jeans)).toBeGreaterThanOrEqual(2);
  });

  it('rejects clashing colours, far-apart formality, other seasons and same-category pieces', () => {
    expect(pairScore(redTee, pinkShorts)).toBeNull();
    expect(pairScore(navyTee, suitTrousers)).toBeNull();
    expect(pairScore(winterCoat, linenShorts)).toBeNull();
    expect(pairScore(navyTee, otherTee)).toBeNull();
  });

  it('penalises two busy patterns', () => {
    expect(pairScore(stripedShirt, checkTrousers)!).toBeLessThan(pairScore(stripedShirt, jeans)!);
  });

  it('trusts outfits you saved', () => {
    const outfit = { ...blankOutfit('o'), itemIds: ['red-tee', 'pink'] };
    expect(pairScore(redTee, pinkShorts, [outfit])).not.toBeNull();
  });

  it('lets sneakers go with smarter trousers', () => {
    const chinos = item('chinos', { name: 'Chinos', category: 'bottom', colors: ['beige'], formality: 4 });
    expect(pairScore({ ...sneakers, formality: 1 }, chinos)).not.toBeNull();
  });
});

describe('goesWith', () => {
  it('groups matches by category and skips broken or let-go pieces', () => {
    const groups = goesWith(navyTee, [navyTee, jeans, sneakers, brokenShoes, otherTee, suitTrousers, { ...linenShorts, letGo: 'sell' }]);
    expect(groups.map((g) => g.category)).toEqual(['bottom', 'shoes']);
    expect(groups[0].matches.map((m) => m.item.id)).toEqual(['jeans']);
    expect(groups[1].matches.map((m) => m.item.id)).toEqual(['sneakers']);
  });
});

describe('fitsWithAll', () => {
  it('needs to go with every picked piece it pairs with', () => {
    expect(fitsWithAll(sneakers, [navyTee, jeans])).toBeGreaterThanOrEqual(2);
    expect(fitsWithAll(pinkShorts, [navyTee, redTee])).toBeNull();
    expect(fitsWithAll(otherTee, [navyTee])).toBeUndefined(); // nothing to compare with
  });
});
