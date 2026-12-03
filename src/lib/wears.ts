// Wear log helpers: local dates, per-garment stats, and the month calendar.
import type { Wear } from './types';

const pad = (n: number) => String(n).padStart(2, '0');

/** A date as YYYY-MM-DD in the phone's own time zone (not UTC: 1 am is still "today"). */
export function localDate(d = new Date()): string {
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

/** Days between two YYYY-MM-DD dates (b - a). */
export function daysBetween(a: string, b: string): number {
  const t = (s: string) => {
    const [y, m, d] = s.split('-').map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((t(b) - t(a)) / 86400000);
}

export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const x = new Date(Date.UTC(y, m - 1, d + n));
  return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
}

/** "today", "yesterday", "3 days ago", "2 weeks ago", "5 months ago", "over a year ago". */
export function ago(date: string, today = localDate()): string {
  const n = daysBetween(date, today);
  if (n <= 0) return n === 0 ? 'today' : 'in the future';
  if (n === 1) return 'yesterday';
  if (n < 14) return `${n} days ago`;
  if (n < 60) return `${Math.round(n / 7)} weeks ago`;
  if (n < 365) return `${Math.round(n / 30)} months ago`;
  return 'over a year ago';
}

export interface WearStat {
  count: number;
  /** Most recent date worn. */
  last: string;
  first: string;
}

/** How often and when each garment (or outfit) was worn. Several looks on one day count once. */
export function wearStats(wears: readonly Wear[], key: 'item' | 'outfit' = 'item'): Map<string, WearStat> {
  const days = new Map<string, Set<string>>();
  for (const w of wears) {
    const ids = key === 'item' ? w.itemIds : w.outfitId ? [w.outfitId] : [];
    for (const id of ids) {
      const s = days.get(id) ?? new Set<string>();
      s.add(w.date);
      days.set(id, s);
    }
  }
  const out = new Map<string, WearStat>();
  for (const [id, s] of days) {
    const sorted = [...s].sort();
    out.set(id, { count: sorted.length, first: sorted[0], last: sorted[sorted.length - 1] });
  }
  return out;
}

/** Looks worn on each date. */
export function wearsByDate(wears: readonly Wear[]): Map<string, Wear[]> {
  const m = new Map<string, Wear[]>();
  for (const w of wears) m.set(w.date, [...(m.get(w.date) ?? []), w]);
  return m;
}

/**
 * The weeks of a month for a calendar (Monday first). Days outside the
 * month are null.
 */
export function monthGrid(year: number, month: number): (string | null)[][] {
  const first = new Date(Date.UTC(year, month, 1));
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  const lead = (first.getUTCDay() + 6) % 7; // Monday = 0
  const cells: (string | null)[] = Array(lead).fill(null);
  for (let d = 1; d <= days; d++) cells.push(`${year}-${pad(month + 1)}-${pad(d)}`);
  while (cells.length % 7) cells.push(null);
  const weeks: (string | null)[][] = [];
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7));
  return weeks;
}

/** "Worn 5 times · last 3 days ago" for a garment or outfit. */
export function wornLine(count: number, last?: string, today = localDate()) {
  if (!count || !last) return 'Not worn yet';
  return `Worn ${count === 1 ? 'once' : `${count} times`} · last ${ago(last, today)}`;
}
