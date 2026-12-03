import { useMemo, useState } from 'react';
import {
  CATEGORY_LABELS,
  CONDITION_LABELS,
  LAUNDRY_LABELS,
  LAYER_ORDER,
  LET_GO_LABELS,
  needsFixing,
  bagProgress,
  blankBag,
  restorePacked,
  setAllPacked,
  newBagId,
  newItemId,
  sortByLayer,
  type Bag,
  type BagEntry,
  type Item,
  type Outfit,
} from '../lib/types';
import { app } from '../state/app';
import { ItemPicker } from './ItemPicker';
import { ItemImage } from './ItemThumb';
import { PageBar } from './ItemPage';
import { Collage } from './Outfits';
import { Requirements } from './Requirements';
import { TripPlan } from './TripPlan';
import { useUndo } from './useUndo';
import { unitsInBag } from '../lib/requirements';
import { TopBar } from './TopBar';
import { SyncPill } from './SyncPill';
import { go, useApp, useScrollLock } from './hooks';
import { Icon } from './Icon';

function useItemsById() {
  const { items } = useApp();
  return useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
}

function parseDate(s: string): Date | undefined {
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return m ? new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3])) : undefined;
}

function formatDates(bag: Bag): string {
  const fmt = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });
  const a = parseDate(bag.startDate);
  const b = parseDate(bag.endDate);
  if (a && b) return `${fmt.format(a)} – ${fmt.format(b)}`;
  if (a) return `From ${fmt.format(a)}`;
  if (b) return `Until ${fmt.format(b)}`;
  return '';
}

function Progress({ bag, detailed = false }: { bag: Bag; detailed?: boolean }) {
  const { packed, total, toChoose } = bagProgress(bag);
  const pct = total ? Math.round((packed / total) * 100) : 0;
  const label =
    total === 0 ? 'Nothing to pack yet' : packed === total ? `All ${total} packed` : `${packed} of ${total} packed`;
  return (
    <div className="progress-wrap">
      <div className="progress" aria-label={label}>
        <div className="progress-bar">
          <span style={{ width: `${pct}%` }} />
        </div>
        <span className={`progress-text ${total && packed === total ? 'done' : ''}`}>{label}</span>
      </div>
      {toChoose > 0 && (
        <div className="to-choose">
          {toChoose} still to choose{detailed && ' in What to pack'}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// List of bags

export function LuggagePage() {
  const { bags, status, pendingIds } = useApp();
  const byId = useItemsById();
  const sorted = [...bags].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const n = bags.length;

  return (
    <div className="page">
      <TopBar section="luggage" subtitle={`${n} bag${n === 1 ? '' : 's'}`} />
      {status === 'loading' && n === 0 ? (
        <div className="bag-list">
          <div className="bag-card skeleton" />
        </div>
      ) : n === 0 ? (
        <div className="empty">
          <div className="empty-art">
            <Icon name="suitcase" size={40} />
          </div>
          <h2>Pack your first bag</h2>
          <p>Make a bag for a trip, add clothes from your wardrobe, and tick them off as you pack.</p>
          <button className="btn primary big" onClick={() => go('/bag/new')}>
            <Icon name="plus" /> New bag
          </button>
        </div>
      ) : (
        <div className="bag-list">
          {sorted.map((b) => {
            // Garments in requirement slots and in the free clothes list (each once).
            const ids = [
              ...new Set([
                ...b.requirements.flatMap((q) => q.slots.map((sl) => sl.itemId).filter((x): x is string => !!x)),
                ...b.entries.map((e) => e.itemId),
              ]),
            ];
            const pieces = sortByLayer(ids.map((id) => byId.get(id)).filter((i): i is Item => !!i));
            const units = [...unitsInBag(b).values()].reduce((n, x) => n + x, 0);
            const dates = formatDates(b);
            return (
              <button key={b.id} className="bag-card" onClick={() => go(`/bag/${encodeURIComponent(b.id)}`)}>
                <div className="bag-card-head">
                  <div>
                    <div className="bag-name">{b.name || 'Bag'}</div>
                    <div className="sub">
                      {[dates, `${units} clothes`, b.extras.length ? `${b.extras.length} other` : '']
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  {pendingIds.has(b.id) && <Icon name="cloud" size={16} />}
                </div>
                {pieces.length > 0 && (
                  <div className="bag-thumbs">
                    {pieces.slice(0, 6).map((i) => (
                      <span key={i.id} className="bag-thumb">
                        <ItemImage item={i} />
                      </span>
                    ))}
                    {pieces.length > 6 && <span className="bag-thumb more">+{pieces.length - 6}</span>}
                  </div>
                )}
                <Progress bag={b} />
              </button>
            );
          })}
        </div>
      )}

      <div className="fab-wrap">
        <button className="fab" aria-label="New bag" onClick={() => go('/bag/new')}>
          <Icon name="plus" size={28} />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// One bag

export function BagPage({ id }: { id: string }) {
  const { bags, status } = useApp();
  if (id === 'new') return <NewBag />;
  const bag = bags.find((b) => b.id === id);
  if (!bag) {
    return (
      <div className="page">
        <PageBar title="" />
        <div className="empty small">{status === 'loading' ? 'Loading…' : 'This bag no longer exists.'}</div>
      </div>
    );
  }
  return <BagView bag={bag} />;
}

function NewBag() {
  const { bags } = useApp();
  const [name, setName] = useState('');
  const [startDate, setStart] = useState('');
  const [endDate, setEnd] = useState('');
  const [copyFrom, setCopyFrom] = useState('');

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    const source = bags.find((b) => b.id === copyFrom);
    const bag: Bag = {
      ...blankBag(newBagId()),
      name: name.trim() || 'Trip',
      startDate,
      endDate,
      // Re-use a previous bag's list, everything unpacked.
      requirements: source
        ? source.requirements.map((q) => ({
            ...q,
            id: newItemId(),
            slots: q.slots.map((sl) => ({ ...sl, packed: false })),
          }))
        : [],
      entries: source ? source.entries.map((x) => ({ ...x, packed: false })) : [],
      extras: source ? source.extras.map((x) => ({ ...x, id: newItemId(), packed: false })) : [],
    };
    await app.saveBag(bag);
    go(`/bag/${encodeURIComponent(bag.id)}`, true);
  };

  return (
    <div className="page">
      <PageBar title="New bag" />
      <form className="form card" onSubmit={create}>
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            autoFocus
            value={name}
            placeholder="e.g. Lisbon weekend, Ski trip"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        <div className="row2">
          <label className="field">
            <span className="field-label">From</span>
            <input className="input" type="date" value={startDate} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label className="field">
            <span className="field-label">To</span>
            <input
              className="input"
              type="date"
              value={endDate}
              min={startDate}
              onChange={(e) => setEnd(e.target.value)}
            />
          </label>
        </div>
        {bags.length > 0 && (
          <label className="field">
            <span className="field-label">Start from</span>
            <select className="input" value={copyFrom} onChange={(e) => setCopyFrom(e.target.value)}>
              <option value="">An empty bag</option>
              {bags.map((b) => (
                <option key={b.id} value={b.id}>
                  A copy of “{b.name || 'Bag'}”
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="btn primary big">
          <Icon name="suitcase" /> Create bag
        </button>
      </form>
    </div>
  );
}

function BagView({ bag }: { bag: Bag }) {
  const byId = useItemsById();
  const { outfits } = useApp();
  const [picking, setPicking] = useState<'items' | 'outfit' | null>(null);
  const [hidePacked, setHidePacked] = useState(false);
  const [extra, setExtra] = useState('');
  // Packing list or day-by-day plan; remembered per bag while the app is open.
  const viewKey = `wardrove.bagView.${bag.id}`;
  const [view, setViewState] = useState<'pack' | 'days'>(() => {
    try {
      return sessionStorage.getItem(viewKey) === 'days' ? 'days' : 'pack';
    } catch {
      return 'pack';
    }
  });
  const setView = (v: 'pack' | 'days') => {
    setViewState(v);
    try {
      sessionStorage.setItem(viewKey, v);
    } catch {
      /* private mode */
    }
  };

  // Always build on the latest version (several quick taps in a row).
  const update = (fn: (b: Bag) => Bag) => {
    const cur = app.getState().bags.find((b) => b.id === bag.id);
    if (cur) void app.saveBag(fn(cur));
  };
  const setEntry = (itemId: string, patch: Partial<BagEntry> | null) =>
    update((b) => ({
      ...b,
      entries:
        patch === null
          ? b.entries.filter((e) => e.itemId !== itemId)
          : b.entries.map((e) => (e.itemId === itemId ? { ...e, ...patch } : e)),
    }));

  const rows = bag.entries
    .map((e) => ({ e, item: byId.get(e.itemId) }))
    .filter((r): r is { e: BagEntry; item: Item } => !!r.item);
  const missing = bag.entries.length - rows.length;
  const groups = LAYER_ORDER.map((cat) => ({
    cat,
    rows: rows.filter((r) => r.item.category === cat && !(hidePacked && r.e.packed)),
  })).filter((g) => g.rows.length);
  const extras = bag.extras.filter((x) => !(hidePacked && x.packed));
  const { packed, total } = bagProgress(bag);
  const { notify, bar } = useUndo();

  return (
    <div className="page bag-page">
      <PageBar
        title={bag.name || 'Bag'}
        right={
          <>
            <SyncPill />
            <button
              className="icon-btn"
              aria-label="Delete bag"
              onClick={async () => {
                if (!confirm(`Delete the bag "${bag.name}"? Your clothes stay in your wardrobe.`)) return;
                await app.deleteBag(bag);
                go('/luggage', true);
              }}
            >
              <Icon name="trash" />
            </button>
          </>
        }
      />

      <section className="card bag-head">
        <BagDetails bag={bag} onChange={(patch) => update((b) => ({ ...b, ...patch }))} />
        <Progress bag={bag} detailed />
        {total > 0 && (
          <div className="btn-row">
            {packed < total && (
              <button
                className="chip pack-all"
                onClick={() => {
                  const before = bag;
                  update((b) => setAllPacked(b, true));
                  notify('Everything marked as packed', () => update((b) => restorePacked(b, before)));
                }}
              >
                <Icon name="check" size={16} /> Pack all
              </button>
            )}
            {packed > 0 && (
              <button
                className="chip"
                onClick={() => {
                  const before = bag;
                  update((b) => setAllPacked(b, false));
                  notify('Everything marked as not packed', () => update((b) => restorePacked(b, before)));
                }}
              >
                Unpack all
              </button>
            )}
            <button className={`chip ${hidePacked ? 'on' : ''}`} onClick={() => setHidePacked(!hidePacked)}>
              Hide packed
            </button>
          </div>
        )}
      </section>

      <div className="seg two bag-tabs" role="tablist" aria-label="Bag view">
        <button
          role="tab"
          aria-selected={view === 'pack'}
          className={view === 'pack' ? 'on' : ''}
          onClick={() => setView('pack')}
        >
          <Icon name="suitcase" size={16} /> Packing list
        </button>
        <button
          role="tab"
          aria-selected={view === 'days'}
          className={view === 'days' ? 'on' : ''}
          onClick={() => setView('days')}
        >
          <Icon name="calendar" size={16} /> Days{bag.days.length ? ` (${bag.days.length})` : ''}
        </button>
      </div>

      {view === 'days' && <TripPlan bag={bag} byId={byId} update={update} notify={notify} />}

      {view === 'pack' && (
        <>
          <Requirements bag={bag} byId={byId} update={update} notify={notify} />

          <h2 className="section">
            {bag.requirements.length ? 'Other clothes' : 'Clothes'}{' '}
            <span className="count">({bag.entries.length})</span>
          </h2>
          {groups.map((g) => (
            <div key={g.cat} className="bag-group">
              <h3>{CATEGORY_LABELS[g.cat]}</h3>
              <ul className="bag-rows">
                {g.rows.map(({ e, item }) => (
                  <li key={item.id} className={`bag-row ${e.packed ? 'packed' : ''}`}>
                    <button
                      className="pack-check"
                      aria-pressed={e.packed}
                      aria-label={`Packed: ${item.name}`}
                      onClick={() => setEntry(item.id, { packed: !e.packed })}
                    >
                      {e.packed && <Icon name="check" size={18} />}
                    </button>
                    <button className="bag-row-main" onClick={() => go(`/item/${encodeURIComponent(item.id)}`)}>
                      <span className="bag-thumb">
                        <ItemImage item={item} />
                      </span>
                      <span className="bag-row-text">
                        <span className="bag-row-name">{item.name || item.category}</span>
                        {needsFixing(item.condition) ? (
                          <span className="sub text-warn">
                            {CONDITION_LABELS[item.condition]}
                            {item.damage ? `: ${item.damage}` : ''}
                          </span>
                        ) : item.laundry ? (
                          <span className="sub text-warn">{LAUNDRY_LABELS[item.laundry]}</span>
                        ) : e.qty > item.quantity ? (
                          <span className="sub text-warn">You have {item.quantity}</span>
                        ) : item.letGo ? (
                          <span className="sub text-warn">{LET_GO_LABELS[item.letGo]}</span>
                        ) : (
                          <span className="sub">{item.subcategory}</span>
                        )}
                      </span>
                    </button>
                    <span className="qty">
                      <button
                        aria-label={e.qty > 1 ? `Fewer ${item.name}` : `Remove ${item.name}`}
                        onClick={() => setEntry(item.id, e.qty > 1 ? { qty: e.qty - 1 } : null)}
                      >
                        <Icon name={e.qty > 1 ? 'minus' : 'x'} size={16} />
                      </button>
                      <span aria-label="Quantity">{e.qty}</span>
                      <button
                        aria-label={`More ${item.name}`}
                        onClick={() => setEntry(item.id, { qty: Math.min(99, e.qty + 1) })}
                      >
                        <Icon name="plus" size={16} />
                      </button>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {hidePacked && rows.length > 0 && groups.length === 0 && (
            <p className="hint-block">All clothes are packed.</p>
          )}
          {missing > 0 && (
            <p className="hint-block">
              {missing} piece{missing > 1 ? 's are' : ' is'} no longer in your wardrobe.
            </p>
          )}
          <div className="btn-row add-row">
            <button className="btn primary" onClick={() => setPicking('items')}>
              <Icon name="search" /> Add clothes
            </button>
            <button className="btn" onClick={() => setPicking('outfit')} disabled={!outfits.length}>
              <Icon name="layers" /> Add an outfit
            </button>
          </div>

          <h2 className="section">
            Other things <span className="count">({bag.extras.length})</span>
          </h2>
          <ul className="bag-rows">
            {extras.map((x) => (
              <li key={x.id} className={`bag-row extra ${x.packed ? 'packed' : ''}`}>
                <button
                  className="pack-check"
                  aria-pressed={x.packed}
                  aria-label={`Packed: ${x.text}`}
                  onClick={() =>
                    update((b) => ({
                      ...b,
                      extras: b.extras.map((y) => (y.id === x.id ? { ...y, packed: !y.packed } : y)),
                    }))
                  }
                >
                  {x.packed && <Icon name="check" size={18} />}
                </button>
                <span className="bag-row-name">{x.text}</span>
                <button
                  className="icon-btn"
                  aria-label={`Remove ${x.text}`}
                  onClick={() => update((b) => ({ ...b, extras: b.extras.filter((y) => y.id !== x.id) }))}
                >
                  <Icon name="x" size={16} />
                </button>
              </li>
            ))}
          </ul>
          <form
            className="tag-entry extra-entry"
            onSubmit={(e) => {
              e.preventDefault();
              const text = extra.trim();
              if (!text) return;
              update((b) => ({ ...b, extras: [...b.extras, { id: newItemId(), text, packed: false }] }));
              setExtra('');
            }}
          >
            <input
              className="input"
              aria-label="Add something else"
              placeholder="Charger, passport, toiletries…"
              enterKeyHint="done"
              value={extra}
              onChange={(e) => setExtra(e.target.value)}
            />
            <button className="btn" disabled={!extra.trim()}>
              Add
            </button>
          </form>

          <BagNotes bag={bag} onSave={(notes) => update((b) => ({ ...b, notes }))} />
        </>
      )}

      {bar}

      {picking === 'items' && (
        <ItemPicker
          title="Add clothes"
          selected={bag.entries.map((e) => e.itemId)}
          onCancel={() => setPicking(null)}
          onDone={(ids) => {
            update((b) => {
              const keep = b.entries.filter((e) => ids.includes(e.itemId));
              const known = new Set(keep.map((e) => e.itemId));
              const added = ids.filter((i) => !known.has(i)).map((itemId) => ({ itemId, qty: 1, packed: false }));
              return { ...b, entries: [...keep, ...added] };
            });
            setPicking(null);
          }}
        />
      )}
      {picking === 'outfit' && (
        <OutfitPicker
          have={new Set(bag.entries.map((e) => e.itemId))}
          byId={byId}
          onCancel={() => setPicking(null)}
          onPick={(o) => {
            update((b) => {
              const have = new Set(b.entries.map((e) => e.itemId));
              const added = o.itemIds
                .filter((i) => !have.has(i) && byId.has(i))
                .map((itemId) => ({ itemId, qty: 1, packed: false }));
              return { ...b, entries: [...b.entries, ...added] };
            });
            setPicking(null);
          }}
        />
      )}
    </div>
  );
}

/** Name and dates, saved when you leave the field. */
function BagDetails({ bag, onChange }: { bag: Bag; onChange: (patch: Partial<Bag>) => void }) {
  const [name, setName] = useState(bag.name);
  const dates = formatDates(bag);
  return (
    <div className="bag-details">
      <input
        className="input bag-title"
        aria-label="Bag name"
        value={name}
        placeholder="Name this bag"
        onChange={(e) => setName(e.target.value)}
        onBlur={() => name.trim() !== bag.name && onChange({ name: name.trim() || 'Trip' })}
        onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
      />
      <div className="row2">
        <label className="field">
          <span className="field-label">From</span>
          <input
            className="input"
            type="date"
            value={bag.startDate}
            onChange={(e) => onChange({ startDate: e.target.value })}
          />
        </label>
        <label className="field">
          <span className="field-label">To</span>
          <input
            className="input"
            type="date"
            value={bag.endDate}
            min={bag.startDate}
            onChange={(e) => onChange({ endDate: e.target.value })}
          />
        </label>
      </div>
      {dates && <span className="sr-only">{dates}</span>}
    </div>
  );
}

function BagNotes({ bag, onSave }: { bag: Bag; onSave: (notes: string) => void }) {
  const [notes, setNotes] = useState(bag.notes);
  const [saved, setSaved] = useState(bag.notes);
  if (saved !== bag.notes) {
    // Changed elsewhere (another device): show the new notes.
    setSaved(bag.notes);
    setNotes(bag.notes);
  }
  return (
    <label className="field bag-notes">
      <span className="field-label">Notes</span>
      <textarea
        className="input"
        rows={2}
        value={notes}
        placeholder="Check the weather, dress code for the dinner…"
        onChange={(e) => setNotes(e.target.value)}
        onBlur={() => notes !== bag.notes && onSave(notes)}
      />
    </label>
  );
}

/**
 * Pick a saved outfit. By default (adding to a bag) outfits whose pieces are
 * all in `have` already are disabled; `replace` lists them all.
 */
export function OutfitPicker(props: {
  have: Set<string>;
  byId: Map<string, Item>;
  onPick: (o: Outfit) => void;
  onCancel: () => void;
  title?: string;
  hint?: string;
  replace?: boolean;
}) {
  const { outfits } = useApp();
  useScrollLock();
  const inBag = props.have;
  const title = props.title ?? 'Add an outfit';
  return (
    <div className="picker" role="dialog" aria-label={title}>
      <header className="picker-bar">
        <button className="link" onClick={props.onCancel}>
          Cancel
        </button>
        <h1>{title}</h1>
        <span />
      </header>
      <div className="picker-body">
        <p className="hint-block">{props.hint ?? 'Adds the outfit’s pieces that are not in the bag yet.'}</p>
        <ul className="outfit-pick-list">
          {outfits.map((o) => {
            const pieces = sortByLayer(o.itemIds.map((i) => props.byId.get(i)).filter((i): i is Item => !!i));
            const newOnes = pieces.filter((p) => !inBag.has(p.id)).length;
            return (
              <li key={o.id}>
                <button
                  className="outfit-pick"
                  onClick={() => props.onPick(o)}
                  disabled={!props.replace && newOnes === 0}
                >
                  <span className="outfit-pick-visual">
                    <Collage pieces={pieces} />
                  </span>
                  <span className="bag-row-text">
                    <span className="bag-row-name">{o.name || 'Outfit'}</span>
                    <span className="sub">
                      {props.replace
                        ? `${pieces.length} piece${pieces.length === 1 ? '' : 's'}${newOnes ? ` · ${newOnes} not in the bag` : ''}`
                        : newOnes === 0
                          ? 'Already in the bag'
                          : `Adds ${newOnes} piece${newOnes > 1 ? 's' : ''}`}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}
