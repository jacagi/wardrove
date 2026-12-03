import { useMemo, useState } from 'react';
import { CATEGORY_LABELS, COLORS, type Item } from '../lib/types';
import { formatMoney } from '../lib/money';
import { PERIODS, computeStats, type Period } from '../lib/stats';
import { localDate } from '../lib/wears';
import { ItemImage } from './ItemThumb';
import { PageBar } from './ItemPage';
import { go, useApp } from './hooks';
import { Icon } from './Icon';

const PERIOD_KEY = 'wardrove.statsPeriod';

function loadPeriod(): Period {
  try {
    const p = sessionStorage.getItem(PERIOD_KEY);
    return PERIODS.some((x) => x.id === p) ? (p as Period) : 'month';
  } catch {
    return 'month';
  }
}

/** Open the wardrobe with the "Never worn" filter on. */
function showNeverWorn() {
  try {
    const f = JSON.parse(sessionStorage.getItem('wardrove.filters') ?? '{}');
    sessionStorage.setItem('wardrove.filters', JSON.stringify({ ...f, worn: 'never', archived: false }));
  } catch {
    /* ignore */
  }
  go('/', true);
}

/** Wardrobe stats: what you own, what you wear, and what it costs per wear. */
export function StatsPage() {
  const { items, wears } = useApp();
  const [period, setPeriodState] = useState<Period>(loadPeriod);
  const today = localDate();
  const s = useMemo(() => computeStats(items, wears, today, period), [items, wears, today, period]);
  const periodLabel = PERIODS.find((p) => p.id === period)!.label.toLowerCase();
  const setPeriod = (p: Period) => {
    setPeriodState(p);
    try {
      sessionStorage.setItem(PERIOD_KEY, p);
    } catch {
      /* ignore */
    }
  };
  const maxWorn = s.mostWorn[0]?.count ?? 1;
  const maxCat = Math.max(1, ...s.byCategory.map((c) => c.total));
  const maxColour = Math.max(1, ...s.byColour.map((c) => c.count));
  const wornPct = s.garments ? Math.round((100 * s.wornCount) / s.garments) : 0;

  return (
    <div className="page stats-page">
      <PageBar title="Stats" />

      <div className="chip-scroll" role="radiogroup" aria-label="Period">
        {PERIODS.map((p) => (
          <button
            key={p.id}
            role="radio"
            aria-checked={period === p.id}
            className={`chip ${period === p.id ? 'on' : ''}`}
            onClick={() => setPeriod(p.id)}
          >
            {p.label}
          </button>
        ))}
      </div>

      <section className="kpis" aria-label="Overview">
        <Kpi
          label="Garments"
          value={String(s.garments)}
          sub={s.pieces > s.garments ? `${s.pieces} pieces` : undefined}
        />
        <Kpi
          label="Wardrobe value"
          value={s.value ? formatMoney(s.value) : '–'}
          sub={s.unpriced ? `${s.unpriced} without a price` : undefined}
        />
        <Kpi label="Days logged" value={String(s.daysLogged)} sub={periodLabel} />
        <Kpi label="Worn" value={`${wornPct}%`} sub={`${s.wornCount} of ${s.garments} garments`} />
      </section>

      <section className="card stats-card" aria-label="Most worn">
        <h2>Most worn · {periodLabel}</h2>
        {s.mostWorn.length ? (
          <ul className="bars">
            {s.mostWorn.map((r) => (
              <BarRow
                key={r.item.id}
                item={r.item}
                label={r.item.name}
                value={r.count}
                max={maxWorn}
                text={`${r.count} day${r.count === 1 ? '' : 's'}`}
              />
            ))}
          </ul>
        ) : (
          <p className="hint-block">
            Nothing logged {period === 'all' ? 'yet' : periodLabel}. Tap <b>Wear today</b> on a garment or use the{' '}
            <button className="link small-link" onClick={() => go('/today')}>
              Today
            </button>{' '}
            tab.
          </p>
        )}
      </section>

      <section className="card stats-card" aria-label="Never worn">
        <h2>Never worn</h2>
        {s.neverWorn.length ? (
          <>
            <p className="stats-lead">
              <strong>{s.neverWorn.length}</strong> garment{s.neverWorn.length === 1 ? '' : 's'}
              {s.neverWornValue ? (
                <>
                  {' '}
                  · <strong>{formatMoney(s.neverWornValue)}</strong> of clothes
                </>
              ) : null}{' '}
              you haven&rsquo;t worn since you started logging.
            </p>
            <div className="look-pieces small">
              {s.neverWorn.slice(0, 12).map((i) => (
                <button
                  key={i.id}
                  className="look-piece"
                  aria-label={i.name}
                  title={i.name}
                  onClick={() => go(`/item/${encodeURIComponent(i.id)}`)}
                >
                  <ItemImage item={i} />
                </button>
              ))}
            </div>
            <button className="link small-link" onClick={showNeverWorn}>
              See them all in the wardrobe →
            </button>
          </>
        ) : (
          <p className="hint-block">
            <Icon name="check" size={14} /> You&rsquo;ve worn everything at least once.
          </p>
        )}
      </section>

      <section className="card stats-card" aria-label="Cost per wear">
        <h2>Cost per wear</h2>
        {s.bestValue.length || s.worstValue.length ? (
          <>
            <p className="hint-block">What you paid divided by the days you wore it (all time).</p>
            {s.bestValue.length > 0 && (
              <>
                <h3>Best value</h3>
                <ul className="cpw-list">
                  {s.bestValue.map((x) => (
                    <CpwRow key={x.item.id} {...x} />
                  ))}
                </ul>
              </>
            )}
            {s.worstValue.length > 0 && (
              <>
                <h3>Costing the most per wear</h3>
                <ul className="cpw-list">
                  {s.worstValue.map((x) => (
                    <CpwRow key={x.item.id} {...x} />
                  ))}
                </ul>
              </>
            )}
          </>
        ) : (
          <p className="hint-block">
            Add what you paid (<b>Price</b> on a garment&rsquo;s page) to see what each wear costs you.
          </p>
        )}
      </section>

      <section className="card stats-card" aria-label="By category">
        <h2>By category</h2>
        <p className="legend" aria-hidden>
          <span className="key worn" /> Worn {periodLabel} <span className="key total" /> Not worn
        </p>
        <ul className="bars">
          {s.byCategory.map((c) => (
            <li key={c.category} className="bar-row">
              <span className="bar-label">{CATEGORY_LABELS[c.category]}</span>
              <span className="bar-track" aria-hidden>
                <span className="bar-total" style={{ width: `${(100 * c.total) / maxCat}%` }}>
                  <span
                    className={`bar-worn ${c.worn < c.total ? 'gap' : ''}`}
                    style={{ width: `${(100 * c.worn) / c.total}%` }}
                  />
                </span>
              </span>
              <span className="bar-value">
                {c.worn}/{c.total}
              </span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stats-card" aria-label="Colours">
        <h2>Main colours</h2>
        <ul className="bars">
          {s.byColour.map((c) => (
            <li key={c.colour} className="bar-row">
              <span className="bar-label">
                <span className="swatch" style={{ background: COLORS[c.colour] }} aria-hidden /> {c.colour}
              </span>
              <span className="bar-track" aria-hidden>
                <span className="bar-fill" style={{ width: `${(100 * c.count) / maxColour}%` }} />
              </span>
              <span className="bar-value">{c.count}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card stats-card" aria-label="Gaps">
        <h2>Gaps</h2>
        {s.gaps.length ? (
          <ul className="gaps">
            {s.gaps.map((g) => (
              <li key={g}>{g}</li>
            ))}
          </ul>
        ) : (
          <p className="hint-block">
            <Icon name="check" size={14} /> No obvious gaps: tops, bottoms, smart shoes, a warm coat and a rain jacket
            are all there.
          </p>
        )}
      </section>
    </div>
  );
}

function Kpi({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="kpi">
      <span className="kpi-label">{label}</span>
      <span className="kpi-value">{value}</span>
      {sub && <span className="kpi-sub">{sub}</span>}
    </div>
  );
}

function BarRow(props: { item: Item; label: string; value: number; max: number; text: string }) {
  return (
    <li className="bar-row with-thumb">
      <button
        className="bar-thumb"
        aria-label={`Open ${props.label}`}
        onClick={() => go(`/item/${encodeURIComponent(props.item.id)}`)}
      >
        <ItemImage item={props.item} />
      </button>
      <span className="bar-main">
        <span className="bar-label">{props.label}</span>
        <span className="bar-track" aria-hidden>
          <span className="bar-fill" style={{ width: `${(100 * props.value) / props.max}%` }} />
        </span>
      </span>
      <span className="bar-value">{props.text}</span>
    </li>
  );
}

function CpwRow({ item, cpw, wears }: { item: Item; cpw: number; wears: number }) {
  return (
    <li>
      <button className="cpw-row" onClick={() => go(`/item/${encodeURIComponent(item.id)}`)}>
        <span className="bar-thumb">
          <ItemImage item={item} />
        </span>
        <span className="cpw-text">
          <span className="cpw-name">{item.name}</span>
          <span className="sub">
            {formatMoney(item.price * item.quantity)} · {wears ? `worn ${wears}×` : 'never worn'}
          </span>
        </span>
        <span className="cpw-value">{formatMoney(cpw)}</span>
      </button>
    </li>
  );
}
