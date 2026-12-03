import { useMemo, useState } from 'react';
import { sortByLayer, type Item, type Outfit, type Wear } from '../lib/types';
import { addDays, ago, localDate, monthGrid, wearStats, wearsByDate, wornLine } from '../lib/wears';
import { app } from '../state/app';
import { formatMoney } from '../lib/money';
import { ItemPicker } from './ItemPicker';
import { ItemImage } from './ItemThumb';
import { OutfitPicker } from './Luggage';
import { go, useApp } from './hooks';
import { Icon } from './Icon';
import { useUndo } from './useUndo';

const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

function formatDay(date: string) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

/**
 * "Worn today" for one garment or outfit, with how often and when it was
 * last worn, another day, and Undo.
 */
export function WornButton(props: {
  itemIds: string[];
  outfitId?: string;
  label?: string;
  /** What it cost (all units): shows the cost per wear. */
  price?: number;
}) {
  const { wears } = useApp();
  const today = localDate();
  const { notify, bar } = useUndo();
  const [otherDay, setOtherDay] = useState(false);
  const [otherDate, setOtherDate] = useState(() => addDays(today, -1));
  const key = props.outfitId ?? props.itemIds[0];
  const stat = useMemo(
    () => wearStats(wears, props.outfitId ? 'outfit' : 'item').get(key),
    [wears, key, props.outfitId],
  );
  const wornToday = stat?.last === today;
  // Today's looks logged from this button (same garments / same outfit): tapping again removes them.
  const mine = wears.filter(
    (w) =>
      w.date === today &&
      (props.outfitId ? w.outfitId === props.outfitId : !w.outfitId && w.itemIds.join() === props.itemIds.join()),
  );
  const unlog = () => {
    for (const w of mine) void app.deleteWear(w.id);
    notify('No longer marked as worn today', () => mine.forEach((w) => void app.saveWear(w)));
  };

  const log = async (date: string) => {
    const w = await app.logWear(props.itemIds, { date, outfitId: props.outfitId });
    setOtherDay(false);
    if (w)
      notify(
        date === today ? 'Logged as worn today' : `Logged as worn on ${formatDay(date)}`,
        () => void app.deleteWear(w.id),
      );
  };

  return (
    <div className="worn-row">
      <div className="worn-text">
        <span className="worn-line">{wornLine(stat?.count ?? 0, stat?.last)}</span>
        {props.price ? (
          <span className="worn-cpw">
            {formatMoney(props.price / Math.max(1, stat?.count ?? 0))} per wear
            {stat?.count ? '' : ' so far'}
          </span>
        ) : null}
        {otherDay ? (
          <span className="worn-other">
            <input
              type="date"
              className="input worn-date"
              aria-label="Day worn"
              max={today}
              value={otherDate}
              onChange={(e) => setOtherDate(e.target.value)}
            />
            <button
              className="btn small"
              disabled={!otherDate || otherDate > today}
              onClick={() => void log(otherDate)}
            >
              Log
            </button>
          </span>
        ) : (
          <button className="link small-link" onClick={() => setOtherDay(true)}>
            Another day…
          </button>
        )}
      </div>
      <button
        className={`btn ${wornToday ? '' : 'primary'}`}
        onClick={() => (wornToday ? unlog() : void log(today))}
        disabled={!props.itemIds.length || (wornToday && !mine.length)}
        title={wornToday && !mine.length ? 'Worn today as part of a look: change it in the Worn tab' : undefined}
      >
        <Icon name={wornToday ? 'check' : 'calendar'} /> {wornToday ? 'Worn today' : (props.label ?? 'Wear today')}
      </button>
      {bar}
    </div>
  );
}

/** The wear diary: a month calendar of what you wore, and logging for any day. */
export function WornDiary() {
  const { wears, items, outfits } = useApp();
  const today = localDate();
  const [month, setMonth] = useState(() => {
    const [y, m] = today.split('-').map(Number);
    return { y, m: m - 1 };
  });
  const [day, setDay] = useState(today);
  const [picking, setPicking] = useState<'items' | 'outfit'>();
  const { notify, bar } = useUndo();
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const outfitById = useMemo(() => new Map(outfits.map((o) => [o.id, o])), [outfits]);
  const byDate = useMemo(() => wearsByDate(wears), [wears]);
  const stats = useMemo(() => wearStats(wears), [wears]);
  const weeks = monthGrid(month.y, month.m);
  const monthKey = `${month.y}-${String(month.m + 1).padStart(2, '0')}`;
  const inMonth = wears.filter((w) => w.date.startsWith(monthKey));
  const daysLogged = new Set(inMonth.map((w) => w.date)).size;
  const active = items.filter((i) => i.status === 'active');
  const neverWorn = active.filter((i) => !stats.has(i.id)).length;
  const dayWears = byDate.get(day) ?? [];

  const shift = (n: number) =>
    setMonth(({ y, m }) => {
      const t = m + n;
      return { y: y + Math.floor(t / 12), m: ((t % 12) + 12) % 12 };
    });

  const remove = (w: Wear) => {
    void app.deleteWear(w.id);
    notify('Removed from the diary', () => void app.saveWear(w));
  };

  return (
    <div className="worn-diary">
      <section className="card calendar" aria-label="Calendar">
        <header className="cal-head">
          <button className="icon-btn" aria-label="Previous month" onClick={() => shift(-1)}>
            <Icon name="back" />
          </button>
          <h2>
            {MONTHS[month.m]} {month.y}
          </h2>
          <button
            className="icon-btn flip-x"
            aria-label="Next month"
            onClick={() => shift(1)}
            disabled={monthKey >= today.slice(0, 7)}
          >
            <Icon name="back" />
          </button>
        </header>
        <div className="cal-grid" role="grid">
          {WEEKDAYS.map((d) => (
            <span key={d} className="cal-weekday" aria-hidden>
              {d.slice(0, 1)}
            </span>
          ))}
          {weeks.flat().map((date, i) => {
            if (!date) return <span key={`x${i}`} />;
            const ws = byDate.get(date) ?? [];
            const first =
              ws[0] && sortByLayer(ws[0].itemIds.map((id) => byId.get(id)).filter((x): x is Item => !!x))[0];
            return (
              <button
                key={date}
                role="gridcell"
                className={`cal-day ${date === day ? 'on' : ''} ${date === today ? 'today' : ''} ${ws.length ? 'has' : ''}`}
                aria-label={`${formatDay(date)}${ws.length ? `, ${ws.length} look${ws.length > 1 ? 's' : ''}` : ''}`}
                aria-selected={date === day}
                disabled={date > today}
                onClick={() => setDay(date)}
              >
                {first ? <ItemImage item={first} /> : null}
                <span className="cal-num">{Number(date.slice(8))}</span>
                {ws.length > 1 && <span className="cal-more">+{ws.length - 1}</span>}
              </button>
            );
          })}
        </div>
        <p className="hint-block cal-summary">
          {daysLogged
            ? `${daysLogged} day${daysLogged > 1 ? 's' : ''} logged in ${MONTHS[month.m]}.`
            : 'Nothing logged this month yet.'}
          {neverWorn > 0 && (
            <>
              {' '}
              <button
                className="link small-link"
                onClick={() => {
                  try {
                    const f = JSON.parse(sessionStorage.getItem('wardrove.filters') ?? '{}');
                    sessionStorage.setItem(
                      'wardrove.filters',
                      JSON.stringify({ ...f, worn: 'never', archived: false }),
                    );
                  } catch {
                    /* ignore */
                  }
                  go('/', true);
                }}
              >
                {neverWorn} garment{neverWorn > 1 ? 's' : ''} never worn →
              </button>
            </>
          )}
        </p>
      </section>

      <section className="card worn-day" aria-label={formatDay(day)}>
        <h2>{day === today ? 'Today' : formatDay(day)}</h2>
        {dayWears.length === 0 && <p className="hint-block">Nothing logged{day === today ? ' yet' : ''}.</p>}
        {dayWears.map((w) => (
          <WearRow key={w.id} wear={w} byId={byId} outfit={outfitById.get(w.outfitId)} onRemove={() => remove(w)} />
        ))}
        <div className="btn-row">
          <button className="btn primary" onClick={() => setPicking('items')}>
            <Icon name="hanger" /> Log clothes
          </button>
          <button className="btn" onClick={() => setPicking('outfit')} disabled={!outfits.length}>
            <Icon name="layers" /> Log an outfit
          </button>
        </div>
      </section>

      {bar}

      {picking === 'items' && (
        <ItemPicker
          title={day === today ? 'What did you wear today?' : `Worn on ${formatDay(day)}`}
          suggest
          selected={[]}
          note={(i) => {
            const s = stats.get(i.id);
            return s ? `Last worn ${ago(s.last)}` : undefined;
          }}
          onCancel={() => setPicking(undefined)}
          onDone={(ids) => {
            void app.logWear(ids, { date: day });
            setPicking(undefined);
          }}
        />
      )}
      {picking === 'outfit' && (
        <OutfitPicker
          replace
          title="Which outfit?"
          hint="Logs all the outfit’s pieces as worn that day."
          have={new Set()}
          byId={byId}
          onCancel={() => setPicking(undefined)}
          onPick={(o: Outfit) => {
            void app.logWear(
              o.itemIds.filter((i) => byId.has(i)),
              { date: day, outfitId: o.id },
            );
            setPicking(undefined);
          }}
        />
      )}
    </div>
  );
}

function WearRow(props: { wear: Wear; byId: Map<string, Item>; outfit?: Outfit; onRemove: () => void }) {
  const pieces = sortByLayer(props.wear.itemIds.map((id) => props.byId.get(id)).filter((x): x is Item => !!x));
  return (
    <div className="wear-row">
      <div className="wear-row-head">
        <span className="wear-row-title">
          {props.outfit ? props.outfit.name || 'Outfit' : `${pieces.length} piece${pieces.length === 1 ? '' : 's'}`}
        </span>
        <button className="icon-btn" aria-label="Remove this look" onClick={props.onRemove}>
          <Icon name="trash" size={16} />
        </button>
      </div>
      <div className="look-pieces">
        {pieces.map((it) => (
          <button
            key={it.id}
            className="look-piece"
            aria-label={it.name}
            title={it.name}
            onClick={() => go(`/item/${encodeURIComponent(it.id)}`)}
          >
            <ItemImage item={it} />
          </button>
        ))}
      </div>
    </div>
  );
}
