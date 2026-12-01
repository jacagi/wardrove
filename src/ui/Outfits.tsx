import { useEffect, useMemo, useState } from 'react';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  LAYER_ORDER,
  OCCASIONS,
  SEASONS,
  blankOutfit,
  newOutfitId,
  sortByLayer,
  suggestFromItems,
  type Category,
  type Item,
  type Occasion,
  type Outfit,
  type Season,
} from '../lib/types';
import { tagsByUse } from '../lib/tags';
import { app } from '../state/app';
import { Chips } from './ItemForm';
import { ItemImage } from './ItemThumb';
import { PageBar } from './ItemPage';
import { PhotoGallery } from './Photos';
import { TagInput } from './TagInput';
import { TopBar } from './TopBar';
import { back, go, useApp, useRepoImage } from './hooks';
import { Icon } from './Icon';

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function useItemsById() {
  const { items } = useApp();
  return useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
}

function piecesOf(outfit: Outfit, byId: Map<string, Item>): Item[] {
  return sortByLayer(outfit.itemIds.map((id) => byId.get(id)).filter((i): i is Item => !!i));
}

/** "Navy shirt + Olive chinos + White sneakers" */
function autoOutfitName(pieces: Item[]): string {
  const names = pieces.map((i) => i.name).filter(Boolean);
  if (!names.length) return '';
  return names.length <= 3 ? names.join(' + ') : `${names.slice(0, 3).join(' + ')} +${names.length - 3}`;
}

// ---------------------------------------------------------------------------
// List

export function OutfitsPage() {
  const { outfits, status, pendingIds } = useApp();
  const byId = useItemsById();
  const [q, setQ] = useState('');
  const [occasions, setOccasions] = useState<Occasion[]>([]);
  const [seasons, setSeasons] = useState<Season[]>([]);
  const [favorites, setFavorites] = useState(false);

  const visible = useMemo(() => {
    const words = q.toLowerCase().split(/\s+/).filter(Boolean);
    return outfits
      .filter((o) => {
        if (favorites && !o.favorite) return false;
        if (occasions.length && !occasions.some((x) => o.occasions.includes(x))) return false;
        if (seasons.length && !seasons.some((x) => o.seasons.includes(x))) return false;
        if (words.length) {
          const hay = [o.name, o.notes, ...o.tags, ...piecesOf(o, byId).map((i) => i.name)]
            .join(' ')
            .toLowerCase();
          if (!words.every((w) => hay.includes(w))) return false;
        }
        return true;
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  }, [outfits, byId, q, occasions, seasons, favorites]);

  const n = outfits.length;
  return (
    <div className="page">
      <TopBar section="outfits" subtitle={`${n} outfit${n === 1 ? '' : 's'}`} />

      {n > 0 && (
        <>
          <div className="searchrow">
            <label className="search">
              <Icon name="search" size={18} />
              <input
                type="search"
                placeholder="Search outfits or pieces…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
          </div>
          <div className="chip-scroll">
            <button className={`chip ${favorites ? 'on' : ''}`} onClick={() => setFavorites(!favorites)}>
              ♥ Favourites
            </button>
            {SEASONS.map((s) => (
              <button
                key={s}
                className={`chip ${seasons.includes(s) ? 'on' : ''}`}
                onClick={() => setSeasons(seasons.includes(s) ? seasons.filter((x) => x !== s) : [...seasons, s])}
              >
                {cap(s)}
              </button>
            ))}
            {OCCASIONS.map((o) => (
              <button
                key={o}
                className={`chip ${occasions.includes(o) ? 'on' : ''}`}
                onClick={() =>
                  setOccasions(occasions.includes(o) ? occasions.filter((x) => x !== o) : [...occasions, o])
                }
              >
                {cap(o)}
              </button>
            ))}
          </div>
        </>
      )}

      {status === 'loading' && n === 0 ? (
        <div className="outfit-grid">
          {Array.from({ length: 4 }, (_, i) => (
            <div key={i} className="outfit-card skeleton" />
          ))}
        </div>
      ) : visible.length ? (
        <div className="outfit-grid">
          {visible.map((o) => (
            <OutfitCard key={o.id} outfit={o} byId={byId} pending={pendingIds.has(o.id)} />
          ))}
        </div>
      ) : n === 0 ? (
        <div className="empty">
          <div className="empty-art">
            <Icon name="layers" size={40} />
          </div>
          <h2>Save your first outfit</h2>
          <p>Pick the pieces that go together from your wardrobe. Add a photo of you wearing it if you like.</p>
          <button className="btn primary big" onClick={() => go('/outfit/new')}>
            <Icon name="plus" /> New outfit
          </button>
        </div>
      ) : (
        <div className="empty small">No outfits match.</div>
      )}

      <div className="fab-wrap">
        <button className="fab" aria-label="New outfit" onClick={() => go('/outfit/new')}>
          <Icon name="plus" size={28} />
        </button>
      </div>
    </div>
  );
}

function OutfitPhoto({ path }: { path: string }) {
  const url = useRepoImage(path);
  return url ? <img src={url} alt="" loading="lazy" /> : <span className="skeleton fill" />;
}

/** Up to four pieces arranged as a collage. */
export function Collage({ pieces }: { pieces: Item[] }) {
  const shown = pieces.slice(0, 4);
  const extra = pieces.length - shown.length;
  return (
    <div className={`collage n${Math.max(1, shown.length)}`}>
      {shown.length === 0 && (
        <div className="collage-cell empty-cell">
          <Icon name="layers" size={28} />
        </div>
      )}
      {shown.map((i, idx) => (
        <div key={i.id} className="collage-cell">
          <ItemImage item={i} />
          {extra > 0 && idx === shown.length - 1 && <span className="collage-more">+{extra}</span>}
        </div>
      ))}
    </div>
  );
}

function OutfitCard({ outfit, byId, pending }: { outfit: Outfit; byId: Map<string, Item>; pending: boolean }) {
  const pieces = piecesOf(outfit, byId);
  const meta = [`${pieces.length} piece${pieces.length === 1 ? '' : 's'}`, ...outfit.occasions.slice(0, 2)];
  return (
    <button className="outfit-card" onClick={() => go(`/outfit/${encodeURIComponent(outfit.id)}`)}>
      <div className="outfit-visual">
        {outfit.photos[0] ? (
          <div className="collage n1">
            <div className="collage-cell">
              <OutfitPhoto path={outfit.photos[0].thumb} />
            </div>
          </div>
        ) : (
          <Collage pieces={pieces} />
        )}
        {outfit.favorite && <span className="tile-fav">♥</span>}
        {pending && (
          <span className="tile-badge" title="Waiting to sync">
            <Icon name="cloud" size={14} />
          </span>
        )}
      </div>
      <div className="tile-meta">
        <div className="tile-name">{outfit.name || autoOutfitName(pieces) || 'Outfit'}</div>
        <div className="tile-colors">
          <span>{meta.join(' · ')}</span>
        </div>
      </div>
    </button>
  );
}

/** Small list of outfits (used on an item's page). */
export function OutfitList({ outfits }: { outfits: Outfit[] }) {
  const byId = useItemsById();
  return (
    <div className="outfit-grid compact">
      {outfits.map((o) => (
        <OutfitCard key={o.id} outfit={o} byId={byId} pending={false} />
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Editor

export function OutfitEditorPage({ id, withItem }: { id: string; withItem?: string }) {
  const { outfits, status } = useApp();
  const isNew = id === 'new';
  const stored = isNew ? undefined : outfits.find((o) => o.id === id);
  if (!isNew && !stored) {
    return (
      <div className="page">
        <PageBar title="" />
        <div className="empty small">{status === 'loading' ? 'Loading…' : 'This outfit no longer exists.'}</div>
      </div>
    );
  }
  return <OutfitEditor key={stored ? stored.id + stored.updatedAt : 'new'} stored={stored} withItem={withItem} />;
}

function OutfitEditor({ stored, withItem }: { stored?: Outfit; withItem?: string }) {
  const { items, outfits } = useApp();
  const byId = useItemsById();
  const [outfit, setOutfit] = useState<Outfit>(() => {
    if (stored) return stored;
    const fresh = blankOutfit(newOutfitId());
    const first = withItem ? byId.get(withItem) : undefined;
    return first ? { ...fresh, itemIds: [first.id], ...suggestFromItems([first]) } : fresh;
  });
  // Seasons/occasions follow the pieces until the user picks them by hand.
  const [touched, setTouched] = useState<string[]>(stored ? ['seasons', 'occasions'] : []);
  const [newFiles, setNewFiles] = useState<Record<string, Blob>>({});
  const [removed, setRemoved] = useState<string[]>([]);
  const [picking, setPicking] = useState(false);
  const knownTags = useMemo(() => tagsByUse(outfits), [outfits]);

  const pieces = piecesOf(outfit, byId);
  const missing = outfit.itemIds.length - pieces.length;
  const suggestedName = autoOutfitName(pieces);
  const dirty = stored
    ? JSON.stringify(outfit) !== JSON.stringify(stored) || removed.length > 0
    : outfit.itemIds.length > 0;

  const setPieces = (ids: string[]) => {
    const next = { ...outfit, itemIds: ids };
    const s = suggestFromItems(ids.map((i) => byId.get(i)).filter((i): i is Item => !!i));
    if (!touched.includes('seasons')) next.seasons = s.seasons;
    if (!touched.includes('occasions')) next.occasions = s.occasions;
    setOutfit(next);
  };
  const set = <K extends keyof Outfit>(k: K, v: Outfit[K]) => {
    setOutfit((o) => ({ ...o, [k]: v }));
    setTouched((t) => (t.includes(k) ? t : [...t, k]));
  };

  const save = async () => {
    await app.saveOutfit({ ...outfit, name: outfit.name.trim() || suggestedName || 'Outfit' }, newFiles, removed);
    if (stored) back();
    else go('/outfits', true);
  };

  return (
    <div className="page with-actions">
      <PageBar
        title={stored ? stored.name || 'Outfit' : 'New outfit'}
        right={
          stored && (
            <button
              className="icon-btn"
              aria-label="Delete outfit"
              onClick={async () => {
                if (!confirm(`Delete the outfit "${stored.name}"? The clothes stay in your wardrobe.`)) return;
                await app.deleteOutfit(stored);
                go('/outfits', true);
              }}
            >
              <Icon name="trash" />
            </button>
          )
        }
      />

      <section className="pieces" aria-label="Pieces">
        <h2 className="section">
          Pieces {pieces.length > 0 && <span className="count">({pieces.length})</span>}
        </h2>
        <div className="piece-grid">
          {pieces.map((i) => (
            <div key={i.id} className="piece">
              <button className="piece-open" onClick={() => go(`/item/${encodeURIComponent(i.id)}`)}>
                <div className="tile-img">
                  <ItemImage item={i} />
                  {i.status === 'archived' && <span className="piece-flag">archived</span>}
                </div>
                <span className="piece-name">{i.name || cap(i.category)}</span>
              </button>
              <button
                className="piece-remove"
                aria-label={`Remove ${i.name}`}
                onClick={() => setPieces(outfit.itemIds.filter((x) => x !== i.id))}
              >
                <Icon name="x" size={14} />
              </button>
            </div>
          ))}
          <button className="piece-add" onClick={() => setPicking(true)}>
            <Icon name="plus" size={24} />
            <span>{pieces.length ? 'Add pieces' : 'Choose pieces'}</span>
          </button>
        </div>
        {missing > 0 && (
          <p className="hint-block">
            {missing} piece{missing > 1 ? 's are' : ' is'} no longer in your wardrobe.
          </p>
        )}
        {items.length === 0 && <p className="hint-block">Scan some clothes first, then come back to combine them.</p>}
      </section>

      <div className="form">
        <label className="field">
          <span className="field-label">Name</span>
          <input
            className="input"
            value={outfit.name}
            placeholder={suggestedName || 'e.g. Friday office, Summer wedding'}
            onChange={(e) => set('name', e.target.value)}
          />
        </label>

        <div className="field" role="group" aria-label="Seasons">
          <span className="field-label">
            Seasons {!touched.includes('seasons') && pieces.length > 0 && <span className="hint">· from the pieces</span>}
          </span>
          <Chips options={SEASONS} value={outfit.seasons} onChange={(v) => set('seasons', v)} />
        </div>

        <div className="field" role="group" aria-label="Occasions">
          <span className="field-label">
            Occasions{' '}
            {!touched.includes('occasions') && pieces.length > 0 && <span className="hint">· from the pieces</span>}
          </span>
          <Chips options={OCCASIONS} value={outfit.occasions} onChange={(v) => set('occasions', v)} />
        </div>

        <div className="field" role="group" aria-label="Outfit photos">
          <span className="field-label">
            Photos <span className="hint">· optional</span>
          </span>
          <PhotoGallery
            optional
            emptyText="Add a photo of you wearing it"
            photos={outfit.photos}
            local={newFiles}
            version={stored?.updatedAt}
            onAdd={async (blobs) => {
              const { refs, files } = await app.preparePhotos(outfit.id, blobs);
              setNewFiles((f) => ({ ...f, ...files }));
              setOutfit((o) => ({ ...o, photos: [...o.photos, ...refs] }));
            }}
            onRemove={(i) => {
              const gone = outfit.photos[i];
              if (!gone) return;
              setOutfit((o) => ({ ...o, photos: o.photos.filter((_, j) => j !== i) }));
              if (newFiles[gone.photo]) {
                setNewFiles((f) => {
                  const copy = { ...f };
                  delete copy[gone.photo];
                  delete copy[gone.thumb];
                  return copy;
                });
              } else {
                setRemoved((r) => [...r, gone.photo, gone.thumb]);
              }
            }}
            onMakeMain={(i) =>
              setOutfit((o) => {
                const photos = [...o.photos];
                const [main] = photos.splice(i, 1);
                return { ...o, photos: [main, ...photos] };
              })
            }
          />
        </div>

        <div className="field" role="group" aria-label="Tags">
          <span className="field-label">Tags</span>
          <TagInput value={outfit.tags} known={knownTags} onChange={(v) => set('tags', v)} />
        </div>

        <label className="field">
          <span className="field-label">Notes</span>
          <textarea
            className="input"
            rows={2}
            value={outfit.notes}
            placeholder="Swap the sneakers for loafers if it's smart…"
            onChange={(e) => set('notes', e.target.value)}
          />
        </label>

        <label className="toggle">
          <input type="checkbox" checked={outfit.favorite} onChange={(e) => set('favorite', e.target.checked)} />
          <span>Favourite</span>
        </label>
      </div>

      <div className="actions">
        <button className="btn" onClick={() => back()}>
          {dirty ? 'Cancel' : 'Close'}
        </button>
        <button className="btn primary" disabled={!dirty || pieces.length === 0} onClick={save}>
          <Icon name="check" /> {stored ? 'Save changes' : 'Save outfit'}
        </button>
      </div>

      {picking && (
        <ItemPicker
          selected={outfit.itemIds}
          onCancel={() => setPicking(false)}
          onDone={(ids) => {
            setPieces(ids);
            setPicking(false);
          }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Picking pieces from the wardrobe

function ItemPicker(props: { selected: string[]; onDone: (ids: string[]) => void; onCancel: () => void }) {
  const { items } = useApp();
  const [sel, setSel] = useState(props.selected);
  const [cat, setCat] = useState<Category | 'all'>('all');
  const [q, setQ] = useState('');

  useEffect(() => {
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prev;
    };
  }, []);

  const pool = useMemo(
    () =>
      items
        .filter((i) => i.status === 'active' || props.selected.includes(i.id))
        // head-to-toe order, newest first within a category
        .sort(
          (a, b) =>
            LAYER_ORDER.indexOf(a.category) - LAYER_ORDER.indexOf(b.category) ||
            b.createdAt.localeCompare(a.createdAt),
        ),
    [items, props.selected],
  );
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const matchesQ = (i: Item) => {
    const hay = [i.name, i.subcategory, i.brand, ...i.colors, ...i.tags].join(' ').toLowerCase();
    return words.every((w) => hay.includes(w));
  };
  const counts = new Map<string, number>();
  for (const i of pool) if (matchesQ(i)) counts.set(i.category, (counts.get(i.category) ?? 0) + 1);
  const visible = pool.filter((i) => (cat === 'all' || i.category === cat) && matchesQ(i));

  return (
    <div className="picker" role="dialog" aria-label="Choose pieces">
      <header className="picker-bar">
        <button className="link" onClick={props.onCancel}>
          Cancel
        </button>
        <h1>Choose pieces</h1>
        <button className="btn primary small" onClick={() => props.onDone(sel)}>
          Done{sel.length ? ` (${sel.length})` : ''}
        </button>
      </header>
      <div className="picker-body">
        <label className="search">
          <Icon name="search" size={18} />
          <input type="search" placeholder="Search your clothes…" value={q} onChange={(e) => setQ(e.target.value)} />
        </label>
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
                  className={`tile pick ${on ? 'picked' : ''}`}
                  aria-pressed={on}
                  aria-label={i.name}
                  onClick={() => setSel(on ? sel.filter((x) => x !== i.id) : [...sel, i.id])}
                >
                  <div className="tile-img">
                    <ItemImage item={i} />
                    <span className="pick-check">{on && <Icon name="check" size={16} />}</span>
                  </div>
                  <div className="tile-meta">
                    <div className="tile-name">{i.name || cap(i.category)}</div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="empty small">{items.length ? 'Nothing matches.' : 'Your wardrobe is empty.'}</div>
        )}
      </div>
    </div>
  );
}
