import { describe, expect, it } from 'vitest';
import { blankItem, type Item } from './types';
import { readAnswer, readBuyAnswer, wardrobeLines } from './stylist';

const item = (id: string, patch: Partial<Item> = {}): Item => ({ ...blankItem(id), name: id, ...patch });
const tee = item('tee', { category: 'top', subcategory: 't-shirt', colors: ['white'] });
const jeans = item('jeans', { category: 'bottom', subcategory: 'jeans', laundry: 'wash' });
const boots = item('boots', { category: 'shoes', subcategory: 'boots', condition: 'needs-repair' });
const old = item('old', { status: 'archived' });

describe('wardrobeLines', () => {
  it('lists active garments with what Claude needs, flagging what can’t be worn', () => {
    const text = wardrobeLines(
      [tee, jeans, boots, old],
      new Map([['tee', { count: 2, first: '2026-11-01', last: '2026-12-01' }]]),
      '2026-12-03',
    );
    expect(text).toContain('tee | tee | top/t-shirt | white');
    expect(text).toContain('worn 2x, last 2026-12-01');
    expect(text).toMatch(/jeans .*AWAY: in the wash/);
    expect(text).toMatch(/boots .*NEEDS REPAIR/);
    expect(text).not.toContain('old');
    expect(text).toContain('(Today is 2026-12-03.)');
  });
});

describe('readAnswer', () => {
  it('keeps real garments, drops made-up ones and outfits that fall apart', () => {
    const a = readAnswer(
      {
        outfits: [
          { title: 'Easy Sunday', item_ids: ['jeans', 'tee', 'tee', 'ghost'], why: 'Relaxed.' },
          { title: 'Broken', item_ids: ['ghost2', 'boots'], why: '' },
        ],
        note: 'You could use a rain jacket.',
      },
      [tee, jeans, boots],
    );
    expect(a.outfits).toHaveLength(1);
    expect(a.outfits[0].pieces.map((p) => p.id)).toEqual(['tee', 'jeans']); // head to toe
    expect(a.unknown).toEqual(['ghost', 'ghost2']);
    expect(a.note).toBe('You could use a rain jacket.');
  });
  it('survives a malformed answer', () => {
    expect(readAnswer(null, [tee])).toEqual({ outfits: [], note: '', unknown: [] });
  });
});

describe('readBuyAnswer', () => {
  it('keeps outfits that include the wish and are made of real garments', () => {
    const wish = { ...blankItem('wish'), name: 'Rain jacket', category: 'outerwear' as const, status: 'wish' as const };
    const a = readBuyAnswer(
      {
        verdict: 'buy',
        summary: 'Fills a gap.',
        reasons: ['No rain jacket yet', 1],
        outfits: [
          { title: 'Rainy day', item_ids: ['wish', 'tee', 'jeans'], why: 'Easy.' },
          { title: 'Without it', item_ids: ['tee', 'jeans'], why: '' },
        ],
        instead: '',
      },
      wish,
      [tee, jeans],
    );
    expect(a.verdict).toBe('buy');
    expect(a.reasons).toEqual(['No rain jacket yet']);
    expect(a.outfits.map((o) => o.title)).toEqual(['Rainy day']);
    expect(readBuyAnswer({ verdict: 'definitely' }, wish, []).verdict).toBe('maybe');
  });
});
