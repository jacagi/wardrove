import { describe, expect, it } from 'vitest';
import { blankBag, blankItem, type Bag, type Item } from './types';
import { addToBag, checkPlan, dayLabel, lookGaps, newDay, tripDays, updateLook, withDays } from './tripPlan';

const item = (id: string, category: Item['category'], subcategory = ''): Item => ({
  ...blankItem(id),
  name: id,
  category,
  subcategory,
});
const tee = item('tee', 'top', 't-shirt');
const tee2 = item('tee2', 'top', 't-shirt');
const jeans = item('jeans', 'bottom', 'jeans');
const shoes = item('shoes', 'shoes', 'sneakers');
const dress = item('dress', 'dress', 'dress');
const byId = new Map([tee, tee2, jeans, shoes, dress].map((i) => [i.id, i]));

const bagWith = (patch: Partial<Bag> = {}): Bag => ({ ...blankBag('bag-1'), name: 'Trip', ...patch });

describe('days', () => {
  it('counts days from the dates, both ends included', () => {
    expect(tripDays({ startDate: '2026-12-12', endDate: '2026-12-15' })).toBe(4);
    expect(tripDays({ startDate: '2026-12-12', endDate: '' })).toBe(1);
    expect(tripDays({ startDate: '', endDate: '' })).toBe(0);
    expect(tripDays({ startDate: '2026-12-15', endDate: '2026-12-12' })).toBe(1);
  });
  it('labels days with their date when the trip has one', () => {
    expect(dayLabel({ startDate: '' }, 0)).toBe('Day 1');
    expect(dayLabel({ startDate: '2026-12-12' }, 1, 'en-GB')).toBe('Day 2 · Sun 13 Dec');
  });
  it('adds days without dropping plans', () => {
    const b = withDays(bagWith(), 3);
    expect(b.days).toHaveLength(3);
    const planned = updateLook(b, b.days[0].id, b.days[0].looks[0].id, (l) => ({ ...l, itemIds: ['tee'] }));
    const more = withDays(planned, 5);
    expect(more.days).toHaveLength(5);
    expect(more.days[0].looks[0].itemIds).toEqual(['tee']);
    expect(withDays(more, 2).days).toHaveLength(5);
  });
});

describe('lookGaps', () => {
  it('needs a top, bottoms and shoes; a dress covers top and bottoms', () => {
    expect(lookGaps([tee, jeans, shoes])).toEqual([]);
    expect(lookGaps([tee, jeans])).toEqual(['shoes']);
    expect(lookGaps([dress])).toEqual(['shoes']);
    expect(lookGaps([shoes])).toEqual(['top', 'bottoms']);
    expect(lookGaps([])).toEqual([]);
  });
});

describe('checkPlan', () => {
  const plan = (looks: string[][]): Bag => {
    const days = looks.map((ids) => {
      const d = newDay();
      return { ...d, looks: [{ ...d.looks[0], itemIds: ids }] };
    });
    return bagWith({
      days,
      entries: [
        { itemId: 'tee', qty: 1, packed: false },
        { itemId: 'tee2', qty: 1, packed: false },
      ],
    });
  };
  it('finds planned clothes not in the bag, spares, gaps and empty days', () => {
    const c = checkPlan(plan([['tee', 'jeans', 'shoes'], ['tee', 'jeans'], []]), byId);
    expect(c.plannedDays).toBe(2);
    expect(c.worn.get('tee')).toEqual([1, 2]);
    expect(c.notInBag.sort()).toEqual(['jeans', 'shoes']);
    expect(c.unplanned).toEqual(['tee2']);
    expect(c.gaps).toEqual([{ day: 2, look: '', missing: ['shoes'] }]);
    expect(c.emptyDays).toEqual([3]);
  });
  it('counts clothes chosen in requirement slots as in the bag', () => {
    const b = {
      ...plan([['jeans']]),
      requirements: [
        {
          id: 'q',
          label: 'Trousers',
          category: 'bottom' as const,
          match: '',
          slots: [{ itemId: 'jeans', packed: false }],
        },
      ],
    };
    expect(checkPlan(b, byId).notInBag).toEqual([]);
  });
});

describe('addToBag', () => {
  it('fills a matching empty requirement slot first, then the clothes list', () => {
    const b = bagWith({
      requirements: [
        { id: 'q', label: 'T-shirts', category: 'top', match: 'tshirt', slots: [{ itemId: null, packed: false }] },
      ],
    });
    const out = addToBag(b, ['tee', 'tee2', 'jeans', 'tee'], byId);
    expect(out.requirements[0].slots).toEqual([{ itemId: 'tee', packed: false }]);
    expect(out.entries.map((e) => e.itemId)).toEqual(['tee2', 'jeans']);
  });
  it('leaves reminders alone and skips what is already packed', () => {
    const b = bagWith({
      requirements: [
        {
          id: 'q',
          label: 'T-shirts',
          category: 'top',
          match: '',
          slots: [{ itemId: null, packed: false }],
          soft: true,
          packed: false,
        },
      ],
      entries: [{ itemId: 'jeans', qty: 1, packed: true }],
    });
    const out = addToBag(b, ['tee', 'jeans'], byId);
    expect(out.requirements).toEqual(b.requirements);
    expect(out.entries).toEqual([...b.entries, { itemId: 'tee', qty: 1, packed: false }]);
  });
});
