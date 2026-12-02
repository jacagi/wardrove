import { useEffect, useMemo, useState } from 'react';
import { CATEGORIES, CATEGORY_LABELS, LAYER_ORDER, type Category, type Item } from '../lib/types';
import { ItemImage } from './ItemThumb';
import { fitsWithAll, isGoodMatch } from '../lib/goesWith';
import { useApp } from './hooks';
import { Icon } from './Icon';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

// ---------------------------------------------------------------------------
// Picking pieces from the wardrobe

/** Full-screen multi-select of wardrobe items (search + category tabs). */
export function ItemPicker(props: {
  title: string;
  /** Mark pieces that go with what is already picked (outfit builder). */
  suggest?: boolean;
  /** Only show matching pieces at first (with a "Show all clothes" switch). */
  filter?: (i: Item) => boolean;
  /** What the filter shows, e.g. "T-shirts". */
  filterLabel?: string;
  /** Pick exactly one: tapping a piece finishes. */
  single?: boolean;
  /** Most pieces that can be picked. */
  max?: number;
  /** Small note under a piece's name (e.g. "1 of 1 already in the bag"). */
  note?: (i: Item) => string | undefined;
  selected: string[];
  onDone: (ids: string[]) => void;
  onCancel: () => void;
}) {
  const { items, outfits } = useApp();
  const [sel, setSel] = useState(props.selected);
  const [cat, setCat] = useState<Category | 'all'>('all');
  const [q, setQ] = useState('');
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const { filter } = props;
  const filtered = Boolean(filter) && !showAll;
  const pool = useMemo(
    () =>
      items
        .filter((i) => i.status === 'active' || props.selected.includes(i.id))
        .filter((i) => !filtered || !filter || filter(i))
        // head-to-toe order, newest first within a category
        .sort(
          (a, b) =>
            LAYER_ORDER.indexOf(a.category) - LAYER_ORDER.indexOf(b.category) ||
            b.createdAt.localeCompare(a.createdAt),
        ),
    [items, props.selected, filtered, filter],
  );
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matchesQ = (i: Item) => {
    const hay = [i.name, i.subcategory, i.brand, ...i.colors, ...i.tags].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const counts = new Map<string, number>();
  for (const i of pool) if (matchesQ(i)) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  // Outfit builder: how each piece goes with the ones picked so far.
  const picked = props.suggest ? sel.map((id) => items.find((i) => i.id === id)).filter((i): i is Item => !!i) : [];
  const fit = new Map(
    props.suggest && picked.length ? pool.map((i) => [i.id, fitsWithAll(i, picked, outfits)] as const) : [],
  );
  // Picked and matching pieces first, clashing ones last (within each category).
  const rank = (i: Item) =>
    sel.includes(i.id) || isGoodMatch(fit.get(i.id)) ? 0 : fit.get(i.id) === null ? 2 : 1;
  const visible = pool
    .filter((i) => (cat === 'all' || i.category === cat) && matchesQ(i))
    .sort((a, b) => LAYER_ORDER.indexOf(a.category) - LAYER_ORDER.indexOf(b.category) || rank(a) - rank(b));

  return (
    <div className="picker" role="dialog" aria-label={props.title}>
      <header className="picker-bar">
        <button className="link" onClick={props.onCancel}>
          Cancel
        </button>
        <h1>{props.title}</h1>
        {props.single ? (
          <span />
        ) : (
          <button className="btn primary small" onClick={() => props.onDone(sel)}>
            Done{sel.length ? ` (${sel.length}${props.max ? `/${props.max}` : ''})` : ''}
          </button>
        )}
      </header>
      <div className="picker-body">
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Search your clothes…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
        {filter && (
          <div className="chips picker-filter">
            <button className={`chip ${!showAll ? 'on' : ''}`} onClick={() => setShowAll(false)}>
              Only {props.filterLabel ?? 'matching'}
            </button>
            <button className={`chip ${showAll ? 'on' : ''}`} onClick={() => setShowAll(true)}>
              Show all clothes
            </button>
          </div>
        )}
        <nav className="cats" aria-label="Categories">
          {(['all', ...CATEGORIES] as const)
            .filter((c) => c === 'all' || counts.get(c))
            .map((c) => (
              <button key={c} className={`cat ${cat === c ? 'on' : ''}`} onClick={() => setCat(c)}>
                {c === 'all' ? 'All' : CATEGORY_LABELS[c]}
              </button>
            ))}
        </nav>
        {visible.length ? (
          <div className="grid">
            {visible.map((i) => {
              const on = sel.includes(i.id);
              return (
                <button
                  key={i.id}
                  className={`tile pick ${on ? 'picked' : ''} ${!on && fit.get(i.id) === null ? 'clash' : ''}`}
                  aria-pressed={on}
                  aria-label={i.name}
                  onClick={() => {
                    if (props.single) return props.onDone([i.id]);
                    if (on) setSel(sel.filter((x) => x !== i.id));
                    else if (!props.max || sel.length < props.max) setSel([...sel, i.id]);
                  }}
                >
                  <div className="tile-img">
                    <ItemImage item={i} />
                    <span className="pick-check">{on && <Icon name="check" size={16} />}</span>
                    {!on && isGoodMatch(fit.get(i.id)) && (
                      <span className="match-star" title="Goes with your picks">
                        ★
                      </span>
                    )}
                  </div>
                  <div className="tile-meta">
                    <div className="tile-name">{i.name || cap(i.category)}</div>
                    {props.note?.(i) && <div className="tile-note">{props.note(i)}</div>}
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="empty small">
            {!items.length ? (
              'Your wardrobe is empty.'
            ) : filtered ? (
              <>
                No {props.filterLabel?.toLowerCase() ?? 'matching clothes'} in your wardrobe.{' '}
                <button className="link" onClick={() => setShowAll(true)}>
                  Show all clothes
                </button>
              </>
            ) : (
              'Nothing matches.'
            )}
          </div>
        )}
      </div>
    </div>
  );
}
