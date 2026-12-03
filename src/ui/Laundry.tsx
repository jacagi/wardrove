import { useMemo, useState } from 'react';
import { basket, washDone, withLaundry } from '../lib/laundry';
import { LAUNDRY, LAUNDRY_LABELS, type Item, type Laundry } from '../lib/types';
import { ago, localDate } from '../lib/wears';
import { app } from '../state/app';
import { ItemImage } from './ItemThumb';
import { go, useApp } from './hooks';
import { Icon } from './Icon';
import { useUndo } from './useUndo';

const SHORT: Record<Laundry, string> = { '': 'Clean', wash: 'Wash', cleaner: 'Cleaner', lent: 'Lent' };

/** On a garment's page: clean / in the wash / at the cleaner's / lent (saved right away). */
export function LaundryControl({ item, onSave }: { item: Item; onSave: (patch: Partial<Item>) => void }) {
  const today = localDate();
  const set = (l: Laundry, note = item.laundryNote) => {
    const next = withLaundry(item, l, today, note);
    onSave({ laundry: next.laundry, laundrySince: next.laundrySince, laundryNote: next.laundryNote });
  };
  return (
    <div className="laundry-control">
      <div className="laundry-head">
        <span className="field-label">Laundry</span>
        {item.laundry && item.laundrySince && (
          <span className="hint">
            {LAUNDRY_LABELS[item.laundry]} since {ago(item.laundrySince)}
          </span>
        )}
      </div>
      <div className="seg laundry-seg" role="radiogroup" aria-label="Laundry">
        {LAUNDRY.map((l) => (
          <button
            key={l || 'clean'}
            role="radio"
            aria-checked={item.laundry === l}
            className={item.laundry === l ? 'on' : ''}
            onClick={() => item.laundry !== l && set(l)}
          >
            {SHORT[l]}
          </button>
        ))}
      </div>
      {item.laundry === 'lent' && (
        <input
          className="input"
          aria-label="Lent to"
          placeholder="Lent to…"
          defaultValue={item.laundryNote}
          onBlur={(e) => e.target.value.trim() !== item.laundryNote && set('lent', e.target.value)}
        />
      )}
    </div>
  );
}

/** Today tab: the laundry basket, "All clean", and putting today's clothes in the wash. */
export function LaundryCard() {
  const { items, wears } = useApp();
  const today = localDate();
  const { notify, bar } = useUndo();
  const [lentOpen, setLentOpen] = useState(false);
  const away = useMemo(() => basket(items), [items]);
  const byId = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const wornToday = useMemo(() => {
    const ids = new Set(wears.filter((w) => w.date === today).flatMap((w) => w.itemIds));
    return [...ids].map((id) => byId.get(id)).filter((i): i is Item => !!i && i.status === 'active' && !i.laundry);
  }, [wears, byId, today]);

  const saveWithUndo = (changed: Item[], text: string) => {
    if (!changed.length) return;
    const before = changed.map((c) => byId.get(c.id)!);
    void app.saveItems(changed);
    notify(text, () => void app.saveItems(before));
  };

  const total = away.wash.length + away.cleaner.length + away.lent.length;
  if (!total && !wornToday.length) return null;

  return (
    <section className="card laundry-card" aria-label="Laundry">
      <h2>
        <Icon name="wash" size={18} /> Laundry
      </h2>
      {wornToday.length > 0 && (
        <button
          className="btn small"
          onClick={() =>
            saveWithUndo(
              wornToday.map((i) => withLaundry(i, 'wash', today)),
              `${wornToday.length} put in the wash`,
            )
          }
        >
          <Icon name="wash" size={16} /> Put today&rsquo;s clothes in the wash ({wornToday.length})
        </button>
      )}
      {away.wash.length > 0 && (
        <div className="laundry-group">
          <div className="laundry-group-head">
            <span>
              <strong>In the wash</strong> · {away.wash.length}
            </span>
            <button
              className="btn small primary"
              onClick={() => saveWithUndo(washDone(items, today), `${away.wash.length} back in the wardrobe`)}
            >
              <Icon name="check" size={16} /> All clean
            </button>
          </div>
          <div className="look-pieces small">
            {away.wash.map((i) => (
              <AwayPiece key={i.id} item={i} />
            ))}
          </div>
        </div>
      )}
      {[...away.cleaner, ...(lentOpen || away.lent.length <= 3 ? away.lent : [])].map((i) => (
        <div key={i.id} className="laundry-row">
          <button
            className="bar-thumb"
            aria-label={`Open ${i.name}`}
            onClick={() => go(`/item/${encodeURIComponent(i.id)}`)}
          >
            <ItemImage item={i} />
          </button>
          <span className="laundry-row-text">
            <span className="cpw-name">{i.name}</span>
            <span className="sub">
              {i.laundry === 'lent' ? `Lent${i.laundryNote ? ` to ${i.laundryNote}` : ''}` : 'At the cleaner’s'}
              {i.laundrySince ? ` · ${ago(i.laundrySince)}` : ''}
            </span>
          </span>
          <button className="btn small" onClick={() => saveWithUndo([withLaundry(i, '', today)], `${i.name} is back`)}>
            Back
          </button>
        </div>
      ))}
      {away.lent.length > 3 && !lentOpen && (
        <button className="link small-link" onClick={() => setLentOpen(true)}>
          Show {away.lent.length} lent things
        </button>
      )}
      {bar}
    </section>
  );
}

function AwayPiece({ item }: { item: Item }) {
  return (
    <button
      className="look-piece"
      aria-label={`${item.name} (${LAUNDRY_LABELS[item.laundry]})`}
      title={item.name}
      onClick={() => go(`/item/${encodeURIComponent(item.id)}`)}
    >
      <ItemImage item={item} />
    </button>
  );
}
