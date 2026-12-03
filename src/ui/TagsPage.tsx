import { useMemo, useState } from 'react';
import { CATEGORY_LABELS, type Item } from '../lib/types';
import { tagsByUse } from '../lib/tags';
import { TAG_GROUPS, fixType, renameTag, renameType, tagGroup, tidyItem, typesFor, typesInUse } from '../lib/vocab';
import { app } from '../state/app';
import { ItemImage } from './ItemThumb';
import { PageBar } from './ItemPage';
import { go, useApp } from './hooks';
import { Icon } from './Icon';
import { useUndo } from './useUndo';

/**
 * Tags and types: tidy up the whole wardrobe in one go, and rename, merge or
 * delete a tag or a type everywhere it's used.
 */
export function TagsPage() {
  const { items } = useApp();
  const undo = useUndo(8000);

  /** Save changed garments, with Undo restoring the previous versions. */
  const saveWithUndo = (changed: Item[], text: string) => {
    if (!changed.length) return;
    const before = changed.map((c) => items.find((i) => i.id === c.id)!).filter(Boolean);
    void app.saveItems(changed);
    undo.notify(text, () => void app.saveItems(before));
  };

  return (
    <div className="page tags-page">
      <PageBar title="Tags and types" />
      <p className="lead">
        Types say what a garment is (t-shirt, chinos); tags say what it&rsquo;s like (preppy, cozy, quilted). Keeping
        them consistent makes search, filters, the duplicate warning and &ldquo;Goes with&rdquo; work better.
      </p>
      <button className="btn retag-link" onClick={() => go('/reclassify')}>
        <Icon name="sparkle" /> Re-classify garments with Claude
      </button>
      <TidyCard items={items} save={saveWithUndo} />
      <TagsCard items={items} save={saveWithUndo} />
      <TypesCard items={items} save={saveWithUndo} />
      {undo.bar}
    </div>
  );
}

type Save = (changed: Item[], text: string) => void;

function TidyCard({ items, save }: { items: Item[]; save: Save }) {
  const fixes = useMemo(() => items.map(tidyItem).filter((f) => f !== null), [items]);
  const [skipped, setSkipped] = useState<string[]>([]);
  const shown = fixes.filter((f) => !skipped.includes(f.item.id));
  return (
    <section className="card tidy" aria-label="Tidy up">
      <h2>
        <Icon name="sparkle" size={18} /> Tidy up
      </h2>
      {!shown.length ? (
        <p className="hint-block">
          <Icon name="check" size={14} /> Everything is consistent.
        </p>
      ) : (
        <>
          <p className="hint-block">
            {shown.length} garment{shown.length > 1 ? 's' : ''} with misspelt or duplicate types, or tags that repeat
            another field.
          </p>
          <button
            className="btn primary"
            onClick={() =>
              save(
                shown.map((f) => f.item),
                `Tidied ${shown.length} garment${shown.length > 1 ? 's' : ''}`,
              )
            }
          >
            <Icon name="check" /> Apply all ({shown.length})
          </button>
          <ul className="tidy-list">
            {shown.map((f) => (
              <li key={f.item.id} className="tidy-row">
                <button
                  className="tidy-thumb"
                  aria-label={`Open ${f.item.name}`}
                  onClick={() => go(`/item/${f.item.id}`)}
                >
                  <ItemImage item={items.find((i) => i.id === f.item.id) ?? f.item} />
                </button>
                <div className="tidy-body">
                  <strong>{f.item.name || f.item.id}</strong>
                  <ul>
                    {f.changes.map((c) => (
                      <li key={c}>{c}</li>
                    ))}
                  </ul>
                  <div className="btn-row">
                    <button className="btn small" onClick={() => save([f.item], `Tidied ${f.item.name}`)}>
                      Apply
                    </button>
                    <button className="btn small" onClick={() => setSkipped((s) => [...s, f.item.id])}>
                      Skip
                    </button>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
    </section>
  );
}

function TagsCard({ items, save }: { items: Item[]; save: Save }) {
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const i of items) for (const t of i.tags) m.set(t, (m.get(t) ?? 0) + 1);
    return m;
  }, [items]);
  const used = useMemo(() => tagsByUse(items), [items]);
  const [open, setOpen] = useState<string>();
  const groups = [
    ...TAG_GROUPS.map((g) => ({
      ...g,
      tags: g.tags.filter((t) => counts.has(t)),
      unused: g.tags.filter((t) => !counts.has(t)),
    })),
    {
      id: 'own',
      label: 'Your own tags',
      hint: 'not in the standard list',
      tags: used.filter((t) => tagGroup(t) === 'own'),
      unused: [],
    },
  ];

  return (
    <section className="card" aria-label="Tags">
      <h2>Tags</h2>
      <p className="hint-block">Tap a tag to rename it, merge it into another, or remove it from every garment.</p>
      {groups.map((g) => (
        <div key={g.id} className="tag-group" role="group" aria-label={g.label}>
          <span className="tag-group-label">
            {g.label} <span className="hint">· {g.hint}</span>
          </span>
          <div className="chips">
            {g.tags.map((t) => (
              <button
                key={t}
                className={`chip ${open === t ? 'on' : ''}`}
                aria-expanded={open === t}
                onClick={() => setOpen(open === t ? undefined : t)}
              >
                {t} <span className="chip-count">{counts.get(t)}</span>
              </button>
            ))}
            {!g.tags.length && <span className="hint">None used yet</span>}
          </div>
          {g.tags.includes(open ?? '') && (
            <RenameRow
              key={open}
              what="tag"
              name={open!}
              count={counts.get(open!) ?? 0}
              options={used.filter((t) => t !== open)}
              onRename={(to) => {
                save(renameTag(items, open!, to), to ? `“${open}” → “${to}”` : `Removed “${open}”`);
                setOpen(undefined);
              }}
              allowDelete
            />
          )}
          {g.unused.length > 0 && <p className="hint tag-unused">Also available: {g.unused.join(', ')}</p>}
        </div>
      ))}
    </section>
  );
}

function TypesCard({ items, save }: { items: Item[]; save: Save }) {
  const inUse = useMemo(() => typesInUse(items), [items]);
  const [open, setOpen] = useState<string>();
  const byCategory = Object.entries(CATEGORY_LABELS)
    .map(([c, label]) => ({ c: c as Item['category'], label, types: inUse.filter((t) => t.category === c) }))
    .filter((g) => g.types.length);

  return (
    <section className="card" aria-label="Types">
      <h2>Types</h2>
      <p className="hint-block">Tap a type to rename it or merge it into another one.</p>
      {byCategory.map((g) => (
        <div key={g.c} className="tag-group" role="group" aria-label={g.label}>
          <span className="tag-group-label">{g.label}</span>
          <div className="chips">
            {g.types.map((t) => {
              const key = `${g.c}|${t.type}`;
              const odd = fixType(t.type, g.c).type !== t.type;
              return (
                <button
                  key={key}
                  className={`chip ${open === key ? 'on' : ''} ${odd ? 'odd' : ''}`}
                  aria-expanded={open === key}
                  onClick={() => setOpen(open === key ? undefined : key)}
                >
                  {odd && <Icon name="alert" size={14} />} {t.type} <span className="chip-count">{t.count}</span>
                </button>
              );
            })}
          </div>
          {open?.startsWith(`${g.c}|`) && (
            <RenameRow
              key={open}
              what="type"
              name={open.slice(g.c.length + 1)}
              count={g.types.find((t) => `${g.c}|${t.type}` === open)?.count ?? 0}
              suggestion={fixType(open.slice(g.c.length + 1), g.c).type}
              options={[...new Set([...g.types.map((t) => t.type), ...typesFor(g.c)])].filter(
                (t) => t !== open.slice(g.c.length + 1),
              )}
              onRename={(to) => {
                const from = open.slice(g.c.length + 1);
                save(
                  renameType(
                    items.filter((i) => i.category === g.c),
                    from,
                    to,
                  ),
                  `“${from}” → “${to}”`,
                );
                setOpen(undefined);
              }}
            />
          )}
        </div>
      ))}
    </section>
  );
}

/** Inline editor under a chip: rename / merge into another (and delete for tags). */
function RenameRow(props: {
  what: 'tag' | 'type';
  name: string;
  count: number;
  options: string[];
  suggestion?: string;
  allowDelete?: boolean;
  onRename: (to: string) => void;
}) {
  const [to, setTo] = useState(props.suggestion && props.suggestion !== props.name ? props.suggestion : props.name);
  const target = to.trim().toLowerCase();
  const merge = props.options.includes(target);
  const listId = `rename-${props.what}-options`;
  return (
    <div className="rename-row">
      <span className="hint">
        Used on {props.count} garment{props.count === 1 ? '' : 's'}.
      </span>
      <div className="tag-entry">
        <input
          className="input"
          aria-label={`New name for ${props.what} ${props.name}`}
          value={to}
          list={listId}
          autoCapitalize="off"
          onChange={(e) => setTo(e.target.value)}
        />
        <datalist id={listId}>
          {props.options.map((o) => (
            <option key={o} value={o} />
          ))}
        </datalist>
        <button className="btn" disabled={!target || target === props.name} onClick={() => props.onRename(target)}>
          {merge ? 'Merge' : 'Rename'}
        </button>
      </div>
      {merge && (
        <span className="hint">
          “{props.name}” will become “{target}” on every garment.
        </span>
      )}
      {props.allowDelete && (
        <button className="btn small danger" onClick={() => props.onRename('')}>
          <Icon name="trash" size={14} /> Remove from all {props.count}
        </button>
      )}
    </div>
  );
}
