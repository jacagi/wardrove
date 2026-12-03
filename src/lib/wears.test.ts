import { describe, expect, it } from 'vitest';
import { blankBag, blankItem, normalizeWear, parseWears, serializeWears, type Data, type Wear } from './types';
import { addDays, ago, daysBetween, localDate, monthGrid, wearStats, wearsByDate } from './wears';
import { applyOps, commitMessage } from './ops';

const wear = (id: string, date: string, itemIds: string[], outfitId = ''): Wear => ({
  id,
  date,
  itemIds,
  outfitId,
  createdAt: `${date}T10:00:00.000Z`,
});

describe('dates', () => {
  it('uses the local calendar day', () => {
    expect(localDate(new Date(2026, 11, 3, 0, 30))).toBe('2026-12-03');
  });
  it('counts and adds days across months and years', () => {
    expect(daysBetween('2026-12-30', '2027-01-02')).toBe(3);
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('says how long ago', () => {
    const t = '2026-12-03';
    expect(ago('2026-12-03', t)).toBe('today');
    expect(ago('2026-12-02', t)).toBe('yesterday');
    expect(ago('2026-11-28', t)).toBe('5 days ago');
    expect(ago('2026-11-05', t)).toBe('4 weeks ago');
    expect(ago('2026-06-01', t)).toBe('6 months ago');
    expect(ago('2025-01-01', t)).toBe('over a year ago');
  });
});

describe('wearStats', () => {
  const log = [
    wear('w1', '2026-11-01', ['tee', 'jeans'], 'fit-1'),
    wear('w2', '2026-11-01', ['tee', 'jacket']), // evening, same day: tee counts once
    wear('w3', '2026-11-20', ['jeans'], 'fit-1'),
  ];
  it('counts days worn and the last and first day per garment', () => {
    const s = wearStats(log);
    expect(s.get('tee')).toEqual({ count: 1, first: '2026-11-01', last: '2026-11-01' });
    expect(s.get('jeans')).toEqual({ count: 2, first: '2026-11-01', last: '2026-11-20' });
    expect(s.has('shoes')).toBe(false);
  });
  it('counts outfits too', () => {
    expect(wearStats(log, 'outfit').get('fit-1')?.count).toBe(2);
  });
  it('groups looks by date', () => {
    expect(
      wearsByDate(log)
        .get('2026-11-01')
        ?.map((w) => w.id),
    ).toEqual(['w1', 'w2']);
  });
});

describe('monthGrid', () => {
  it('lays out a month in Monday-first weeks', () => {
    const g = monthGrid(2026, 11); // December 2026 starts on a Tuesday
    expect(g[0]).toEqual([null, '2026-12-01', '2026-12-02', '2026-12-03', '2026-12-04', '2026-12-05', '2026-12-06']);
    expect(g.flat().filter(Boolean)).toHaveLength(31);
    expect(g.every((w) => w.length === 7)).toBe(true);
  });
});

describe('wears.json', () => {
  it('drops broken entries and keeps the file sorted oldest first', () => {
    expect(normalizeWear({ id: 'x', date: 'yesterday', itemIds: ['a'] })).toBeNull();
    expect(normalizeWear({ id: 'x', date: '2026-12-01', itemIds: [] })).toBeNull();
    const text = serializeWears({
      version: 1,
      wears: [wear('b', '2026-12-02', ['a']), wear('a', '2026-12-01', ['a', 'a'])],
    });
    const back = parseWears(text);
    expect(back.wears.map((w) => w.id)).toEqual(['a', 'b']);
    expect(back.wears[0].itemIds).toEqual(['a']);
  });

  it('logs, removes, and forgets deleted garments', () => {
    const before: Data = {
      wardrobe: { version: 1, items: [blankItem('tee'), blankItem('jeans')] },
      outfits: { version: 1, outfits: [] },
      luggage: { version: 1, bags: [blankBag('b')] },
      wears: { version: 1, wears: [wear('w1', '2026-11-01', ['tee', 'jeans']), wear('w2', '2026-11-02', ['tee'])] },
    };
    const after = applyOps(before, [
      { kind: 'wear-upsert', wear: wear('w3', '2026-12-03', ['jeans']), at: 1 },
      { kind: 'wear-delete', id: 'w1', at: 2 },
      { kind: 'delete', id: 'tee', paths: [], at: 3 },
    ]);
    expect(after.wears.wears.map((w) => [w.id, w.itemIds])).toEqual([['w3', ['jeans']]]);
    expect(commitMessage([{ kind: 'wear-upsert', wear: wear('w3', '2026-12-03', ['jeans']), at: 1 }], before)).toBe(
      'Log worn 2026-12-03',
    );
    // Logged and undone before syncing: nothing to mention.
    expect(
      commitMessage(
        [
          { kind: 'wear-upsert', wear: wear('w4', '2026-12-03', ['jeans']), at: 1 },
          { kind: 'wear-delete', id: 'w4', at: 2 },
          { kind: 'wear-delete', id: 'w2', at: 3 },
        ],
        before,
      ),
    ).toBe('Remove 1 worn look');
  });
});
