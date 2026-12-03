// Prices are plain numbers in one currency, chosen in Settings (per device).

export const CURRENCIES = ['EUR', 'USD', 'GBP', 'CHF', 'SEK', 'NOK', 'DKK', 'PLN', 'MXN', 'JPY'] as const;
export type Currency = (typeof CURRENCIES)[number];

const KEY = 'wardrove.currency';

export function loadCurrency(): Currency {
  try {
    const c = localStorage.getItem(KEY);
    return (CURRENCIES as readonly string[]).includes(c ?? '') ? (c as Currency) : 'EUR';
  } catch {
    return 'EUR';
  }
}

export function saveCurrency(c: Currency) {
  try {
    localStorage.setItem(KEY, c);
  } catch {
    /* private mode */
  }
}

/** "39,95 €" / "$40" in the phone's own number format. Whole amounts from 100 up. */
export function formatMoney(n: number, currency: Currency = loadCurrency(), locale?: string): string {
  const big = Math.abs(n) >= 100;
  return new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    minimumFractionDigits: big || Number.isInteger(n) ? 0 : 2,
    maximumFractionDigits: big ? 0 : 2,
  }).format(n);
}

/** A typed or pasted price: "39,95", "€39.95", "1.299,00", "1,299.00" → 39.95 / 1299. 0 if unreadable. */
export function parsePrice(v: unknown): number {
  if (typeof v === 'number') return Number.isFinite(v) && v > 0 ? Math.round(v * 100) / 100 : 0;
  if (typeof v !== 'string') return 0;
  let s = v.replace(/[^\d.,]/g, '');
  if (!s) return 0;
  const lastSep = Math.max(s.lastIndexOf(','), s.lastIndexOf('.'));
  // The last separator is decimal if 1-2 digits follow it; anything else is a thousands separator.
  if (lastSep >= 0 && s.length - lastSep - 1 <= 2)
    s = s.slice(0, lastSep).replace(/[.,]/g, '') + '.' + s.slice(lastSep + 1);
  else s = s.replace(/[.,]/g, '');
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0;
}
