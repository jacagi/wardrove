import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  CATEGORIES,
  CATEGORY_LABELS,
  COLOR_NAMES,
  CONDITIONS,
  CONDITION_LABELS,
  LET_GO_LABELS,
  needsFixing,
  OCCASIONS,
  SEASONS,
  type Category,
  type ColorName,
  type Condition,
  type Item,
  type Occasion,
  type Season,
} from '../lib/types';
import { CaptureInputs, type CaptureHandle } from './Capture';
import { Chips, Swatch } from './ItemForm';
import { go, useApp, useRepoImage } from './hooks';
import { Icon } from './Icon';
import { TopBar } from './TopBar';
import { pasteNewItem, usePasteToAdd } from './usePaste';
import { tagsByUse } from '../lib/tags';

interface Filters {
  q: string;
  category: Category | 'all';
  colors: ColorName[];
  seasons: Season[];
  occasions: Occasion[];
  tags: string[];
  conditions: Condition[];
  letGo: boolean;
  favorites: boolean;
  review: boolean;
  archived: boolean;
}

const NO_FILTERS: Filters = {
  q: '',
  category: 'all',
  colors: [],
  seasons: [],
  occasions: [],
  tags: [],
  conditions: [],
  letGo: false,
  favorites: false,
  review: false,
  archived: false,
};

function loadFilters(): Filters {
  try {
    return { ...NO_FILTERS, ...JSON.parse(sessionStorage.getItem('wardrove.filters') ?? '{}') };
  } catch {
    return NO_FILTERS;
  }
}

function matches(i: Item, f: Filters, ignoreCategory = false) {
  if ((i.status === 'archived') !== f.archived) return false;
  if (!ignoreCategory && f.category !== 'all' && i.category !== f.category) return false;
  if (f.colors.length && !f.colors.some((c) => i.colors.includes(c))) return false;
  if (f.seasons.length && !f.seasons.some((s) => i.seasons.includes(s))) return false;
  if (f.occasions.length && !f.occasions.some((o) => i.occasions.includes(o))) return false;
  if (f.tags.length && !f.tags.some((t) => i.tags.includes(t))) return false;
  if (f.conditions.length && !f.conditions.includes(i.condition)) return false;
  if (f.letGo && !i.letGo) return false;
  if (f.favorites && !i.favorite) return false;
  if (f.review && !i.needsReview) return false;
  if (f.q) {
    const hay = [i.name, i.subcategory, i.brand, i.material, i.notes, ...i.tags, ...i.colors]
      .join(' ')
      .toLowerCase();
    if (!f.q.toLowerCase().split(/\s+/).every((w) => hay.includes(w))) return false;
  }
  return true;
}

export function Home() {
  const { items, status, loadError, drafts, pendingIds } = useApp();
  const [f, setF] = useState<Filters>(loadFilters);
  const [showFilters, setShowFilters] = useState(false);
  const [menu, setMenu] = useState(false);
  const capture = useRef<CaptureHandle>(null);
  usePasteToAdd();

  // Keep the grid scroll position when coming back from an item.
  useLayoutEffect(() => {
    const y = Number(sessionStorage.getItem('wardrove.homeScroll') ?? 0);
    if (y) window.scrollTo(0, y);
    const save = () => sessionStorage.setItem('wardrove.homeScroll', String(window.scrollY));
    window.addEventListener('scroll', save, { passive: true });
    return () => window.removeEventListener('scroll', save);
  }, []);

  const update = (patch: Partial<Filters>) => {
    const next = { ...f, ...patch };
    setF(next);
    try {
      sessionStorage.setItem('wardrove.filters', JSON.stringify(next));
    } catch {
      /* ignore */
    }
  };

  const counts = useMemo(() => {
    const c = new Map<string, number>();
    for (const i of items) {
      if (!matches(i, f, true)) continue;
      c.set(i.category, (c.get(i.category) ?? 0) + 1);
      c.set('all', (c.get('all') ?? 0) + 1);
    }
    return c;
  }, [items, f]);

  const visible = useMemo(
    () =>
      items
        .filter((i) => matches(i, f))
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    [items, f],
  );
  const allTags = useMemo(() => {
    const used = tagsByUse(items);
    // Keep selected tags visible even if rare.
    return [...f.tags.filter((t) => !used.slice(0, 24).includes(t)), ...used];
  }, [items, f.tags]);
  const conditionCounts = useMemo(() => {
    const c: Partial<Record<Condition, number>> = {};
    for (const i of items) if (i.status === 'active') c[i.condition] = (c[i.condition] ?? 0) + 1;
    return c;
  }, [items]);
  const toFix = (conditionCounts['needs-repair'] ?? 0) + (conditionCounts['at-repair'] ?? 0);
  const letGoCount = items.filter((i) => i.letGo && i.status === 'active').length;
  const reviewCount = items.filter((i) => i.needsReview && i.status === 'active').length;
  const active = items.filter((i) => i.status === 'active');
  const activeCount = active.length;
  const pieceCount = active.reduce((n, i) => n + i.quantity, 0);
  const extraFilters =
    f.colors.length + f.seasons.length + f.occasions.length + f.tags.length + f.conditions.length + (f.letGo ? 1 : 0) + (f.favorites ? 1 : 0) + (f.review ? 1 : 0) + (f.archived ? 1 : 0);

  return (
    <div className="page home">
      <TopBar
        section="clothes"
        subtitle={`${activeCount} item${activeCount === 1 ? '' : 's'}${
          pieceCount > activeCount ? ` · ${pieceCount} pieces` : ''
        }`}
      />

      {loadError && (
        <div className="banner error">
          <Icon name="alert" /> {loadError}
        </div>
      )}

      {drafts.length > 0 && (
        <button className="banner info" onClick={() => go('/scan')}>
          <Icon name="sparkle" /> {drafts.length} scanned photo{drafts.length > 1 ? 's' : ''} waiting
          for review →
        </button>
      )}

      {toFix > 0 && !f.conditions.length && (
        <button
          className="banner warn"
          onClick={() => update({ conditions: ['needs-repair', 'at-repair'], archived: false })}
        >
          <Icon name="wrench" /> {toFix} item{toFix > 1 ? 's' : ''} to fix or at the tailor →
        </button>
      )}

      {letGoCount > 0 && !f.letGo && !f.archived && (
        <button className="banner letgo-banner" onClick={() => update({ letGo: true, archived: false })}>
          <Icon name="tag" /> {letGoCount} item{letGoCount > 1 ? 's' : ''} to sell, donate or throw away →
        </button>
      )}

      <div className="searchrow">
        <label className="search">
          <Icon name="search" size={18} />
          <input
            type="search"
            placeholder="Search name, brand, tag…"
            value={f.q}
            onChange={(e) => update({ q: e.target.value })}
          />
        </label>
        <button
          className={`icon-btn filter-btn ${extraFilters ? 'active' : ''}`}
          aria-label="Filters"
          onClick={() => setShowFilters((s) => !s)}
        >
          <Icon name="filter" />
          {extraFilters > 0 && <span className="badge">{extraFilters}</span>}
        </button>
      </div>

      <nav className="cats" aria-label="Categories">
        {(['all', ...CATEGORIES] as const)
          .filter((c) => c === 'all' || counts.get(c) || f.category === c)
          .map((c) => (
            <button
              key={c}
              className={`cat ${f.category === c ? 'on' : ''}`}
              onClick={() => update({ category: c })}
            >
              {c === 'all' ? 'All' : CATEGORY_LABELS[c]}
              <span className="count">{counts.get(c) ?? 0}</span>
            </button>
          ))}
      </nav>

      {showFilters && (
        <section className="filters card">
          <div className="field-label">Colours</div>
          <div className="chips">
            {COLOR_NAMES.map((c) => (
              <button
                key={c}
                className={`chip color-chip ${f.colors.includes(c) ? 'on' : ''}`}
                onClick={() =>
                  update({
                    colors: f.colors.includes(c) ? f.colors.filter((x) => x !== c) : [...f.colors, c],
                  })
                }
              >
                <Swatch color={c} size={14} /> {c}
              </button>
            ))}
          </div>
          <div className="field-label">Seasons</div>
          <Chips options={SEASONS} value={f.seasons} onChange={(seasons) => update({ seasons })} />
          <div className="field-label">Occasions</div>
          <Chips options={OCCASIONS} value={f.occasions} onChange={(occasions) => update({ occasions })} />
          <div className="field-label">Condition</div>
          <Chips
            options={CONDITIONS}
            value={f.conditions}
            label={(c) => `${CONDITION_LABELS[c]}${conditionCounts[c] ? ` (${conditionCounts[c]})` : ''}`}
            onChange={(conditions) => update({ conditions })}
          />
          {allTags.length > 0 && (
            <>
              <div className="field-label">
                Tags{' '}
                <button className="link small-link" onClick={() => go('/tags')}>
                  Manage
                </button>
              </div>
              <Chips
                options={allTags.slice(0, 24)}
                value={f.tags}
                label={(t) => t}
                onChange={(tags) => update({ tags })}
              />
            </>
          )}
          <div className="chips">
            <button className={`chip ${f.favorites ? 'on' : ''}`} onClick={() => update({ favorites: !f.favorites })}>
              ♥ Favourites
            </button>
            <button className={`chip ${f.review ? 'on' : ''}`} onClick={() => update({ review: !f.review })}>
              Needs review{reviewCount ? ` (${reviewCount})` : ''}
            </button>
            <button className={`chip ${f.letGo ? 'on' : ''}`} onClick={() => update({ letGo: !f.letGo })}>
              To let go{letGoCount ? ` (${letGoCount})` : ''}
            </button>
            <button className={`chip ${f.archived ? 'on' : ''}`} onClick={() => update({ archived: !f.archived })}>
              Archived
            </button>
          </div>
          <button className="link" onClick={() => update({ ...NO_FILTERS, category: f.category })}>
            Clear filters
          </button>
        </section>
      )}

      {status === 'loading' && items.length === 0 ? (
        <div className="grid">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="tile skeleton" />
          ))}
        </div>
      ) : visible.length ? (
        <div className="grid">
          {visible.map((i) => (
            <Tile key={i.id} item={i} pending={pendingIds.has(i.id)} />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="empty">
          <div className="empty-art">
            <Icon name="camera" size={40} />
          </div>
          <h2>Scan your first garment</h2>
          <p>
            Hang it or lay it flat on a plain background, then take a photo.
            {` `}Claude fills in the details and you confirm them.
          </p>
          <button className="btn primary big" onClick={() => capture.current?.openCamera()}>
            <Icon name="camera" /> Take photo
          </button>
          <button className="btn big" onClick={() => capture.current?.openGallery()}>
            <Icon name="images" /> Pick several from gallery
          </button>
          <button className="btn big" onClick={() => void pasteNewItem()}>
            <Icon name="clipboard" /> Paste a copied photo
          </button>
          <button className="btn big" onClick={() => go('/add')}>
            <Icon name="globe" /> Add from a shop website
          </button>
        </div>
      ) : (
        <div className="empty small">Nothing matches these filters.</div>
      )}

      <CaptureInputs ref={capture} />
      {menu && <button className="scrim" aria-label="Close menu" onClick={() => setMenu(false)} />}
      <div className="fab-wrap">
        {menu && (
          <div className="fab-menu" role="menu">
            <button
              role="menuitem"
              onClick={() => {
                setMenu(false);
                void pasteNewItem();
              }}
            >
              <Icon name="clipboard" /> Paste from clipboard
            </button>
            <button
              role="menuitem"
              onClick={() => {
                setMenu(false);
                capture.current?.openGallery();
              }}
            >
              <Icon name="images" /> From gallery
            </button>
            <button role="menuitem" onClick={() => go('/add')}>
              <Icon name="globe" /> From a shop website
            </button>
            <button role="menuitem" onClick={() => go('/import')}>
              <Icon name="sparkle" /> Paste from Claude chat
            </button>
          </div>
        )}
        <button
          className={`fab-secondary ${menu ? 'open' : ''}`}
          aria-label="More ways to add"
          aria-expanded={menu}
          onClick={() => setMenu((m) => !m)}
        >
          <Icon name="plus" />
        </button>
        <button className="fab" aria-label="Scan garment" onClick={() => capture.current?.openCamera()}>
          <Icon name="camera" size={26} />
        </button>
      </div>
    </div>
  );
}

function Tile({ item, pending }: { item: Item; pending: boolean }) {
  const url = useRepoImage(item.thumb, item.updatedAt);
  return (
    <button className="tile" onClick={() => go(`/item/${encodeURIComponent(item.id)}`)}>
      <div className="tile-img">
        {url ? <img src={url} alt="" loading="lazy" /> : <div className="skeleton fill" />}
        {item.favorite && <span className="tile-fav">♥</span>}
        {pending && (
          <span className="tile-badge" title="Waiting to sync">
            <Icon name="cloud" size={14} />
          </span>
        )}
        {item.needsReview && !pending && <span className="tile-badge review" title="Needs review">?</span>}
        {item.letGo && item.status === 'active' && (
          <span className="tile-letgo">{LET_GO_LABELS[item.letGo]}</span>
        )}
        {needsFixing(item.condition) && (
          <span className="tile-badge repair" title={CONDITION_LABELS[item.condition]}>
            <Icon name="wrench" size={14} />
          </span>
        )}
      </div>
      <div className="tile-meta">
        <div className="tile-name">
          {item.name || 'Untitled'}
          {item.quantity > 1 && <span className="tile-qty"> ×{item.quantity}</span>}
        </div>
        <div className="tile-colors">
          {item.colors.slice(0, 3).map((c) => (
            <Swatch key={c} color={c} size={10} />
          ))}
          <span>{item.subcategory || item.category}</span>
        </div>
      </div>
    </button>
  );
}
